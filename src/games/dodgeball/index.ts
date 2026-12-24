import { Color, CylinderGeometry, IcosahedronGeometry, Vector3, type Mesh } from 'three';
import type { Game, GameContext, GameDefinition, GameResult } from '../../core/game';
import type { PlayerId, PlayerInput } from '../../core/input';
import { Avatar } from '../../render/avatar';
import { Effects } from '../../render/effects';
import { addLights, box, freeAll, part, solid } from '../../render/kit';
import { OUTFITS, PALETTE } from '../../render/palette';
import { DODGEBALL, DodgeballRules, type Ball, type Side } from './rules';

const CAMERA = new Vector3(0, 2.1, 6.2);
const START_Z = -11;
/** Where a ball passes, from the middle of a player. */
const PLACE: Record<Side, [number, number]> = { left: [-0.26, 1.3], right: [0.26, 1.3], high: [0, 1.45] };

class DodgeballGame implements Game {
  private rules: DodgeballRules | null = null;
  private readonly effects: Effects;
  private readonly avatars = new Map<PlayerId, { avatar: Avatar; x: number; input: PlayerInput }>();
  private readonly balls = new Map<string, Mesh>();
  private pending = 0;
  private ending = 0;

  constructor(private readonly ctx: GameContext) {
    const { scene, camera, quality } = ctx;
    scene.background = new Color(0x3b2f52);
    camera.position.copy(CAMERA);
    camera.lookAt(0, 1, -1);
    addLights(scene, quality, { from: [2, 7, 5], reach: 4 });
    scene.add(
      solid([
        ...Array.from({ length: 8 }, (_, i) => box(i % 2 ? 0x55477a : 0x63548c, [9, 0.2, 2], [0, -0.12, 2 - i * 2])),
        box(0x2c2340, [9, 5, 0.3], [0, 2.3, START_Z - 1]),
        ...[-1.5, 0, 1.5].map((x) => part(new CylinderGeometry(0.45, 0.6, 0.5, 8), PALETTE.highlight, { at: [x, 1.35, START_Z - 0.7], turn: [Math.PI / 2, 0, 0] })),
      ]),
    );
    this.effects = new Effects(scene, ctx.reducedMotion);
  }

  update(dt: number, players: PlayerInput[]): void {
    if (players.length === 0) return;
    const rules = (this.rules ??= this.begin(players));
    this.pending += dt;
    for (const input of players) this.avatars.get(input.id)!.input = input;
    rules.step(dt, players);
    const { audio, hud } = this.ctx;
    for (const event of rules.takeEvents()) {
      if (event.type === 'throw') audio.play('swing');
      else if (event.type === 'dodged') audio.play('good', 0.4);
      else {
        const [x, y] = PLACE[event.side];
        this.effects.burst(new Vector3(this.avatars.get(event.player)!.x + x, y, 0.2), PALETTE.highlight, 0.8);
        this.effects.shake(0.5);
        audio.play('hit');
        hud.callout(event.player, event.side === 'high' ? 'Duck under the bars' : 'Lean away from the ball', 'bad');
      }
    }
    for (const { id, lives, dodged } of rules.dodgers) {
      hud.player(id, { name: id.toUpperCase(), score: String(dodged), note: '♥ '.repeat(lives).trim() || 'Out' });
    }
    hud.task('Lean away from balls. Duck under bars.');
    if (rules.over) this.ending += dt;
  }

  render(): void {
    const dt = this.pending;
    this.pending = 0;
    for (const { avatar, input } of this.avatars.values()) {
      avatar.show(input.pose, { centred: true, planted: { crouch: Math.max(0, -input.lean.y), lead: input.lead } });
    }
    this.showBalls();
    this.effects.update(dt);
    this.ctx.camera.position.copy(CAMERA);
    this.effects.shakeCamera(this.ctx.camera);
  }

  result(): GameResult | null {
    const { rules, ctx } = this;
    if (!rules?.over || this.ending < 1.5) return null;
    const scores = Object.fromEntries(rules.dodgers.map(({ id, dodged }) => [id, dodged]));
    if (rules.dodgers.length === 1) {
      const dodged = rules.dodgers[0]!.dodged;
      const best = ctx.storage.get('best', 0);
      ctx.storage.set('best', Math.max(best, dodged));
      return { winner: null, scores, headline: `You dodged ${dodged}`, details: [dodged > best ? 'A new best!' : `Your best is ${best}`] };
    }
    const { winner } = rules;
    return {
      winner: winner ?? 'draw',
      scores,
      headline: winner ? `${winner.toUpperCase()} wins` : 'A draw',
      details: rules.dodgers.map(({ id, dodged, lives }) => `${id.toUpperCase()}: ${dodged} dodged, ${lives} of ${DODGEBALL.lives} lives left`),
    };
  }

  dispose(): void {}

  private begin(players: PlayerInput[]): DodgeballRules {
    players.forEach((input) => {
      const avatar = new Avatar(OUTFITS[input.id], { handWear: 'bare', quality: this.ctx.quality });
      const x = players.length === 1 ? 0 : input.id === 'p1' ? -1.3 : 1.3;
      avatar.root.position.x = x;
      this.ctx.scene.add(avatar.root);
      this.avatars.set(input.id, { avatar, x, input });
    });
    return new DodgeballRules(players.map(({ id }) => id), this.ctx.rng, this.ctx.inputDelay);
  }

  /** Each ball is drawn once for every player still in. */
  private showBalls(): void {
    const seen = new Set<string>();
    for (const ball of this.rules?.balls ?? []) {
      for (const { id, lives } of this.rules!.dodgers) {
        if (lives === 0) continue;
        const key = `${ball.id}:${id}`;
        seen.add(key);
        this.placeBall(key, ball, this.avatars.get(id)!.x);
      }
    }
    for (const [key, mesh] of this.balls) {
      if (seen.has(key)) continue;
      mesh.removeFromParent();
      freeAll(mesh);
      this.balls.delete(key);
    }
  }

  private placeBall(key: string, { side, progress }: Ball, playerX: number): void {
    let mesh = this.balls.get(key);
    if (!mesh) {
      mesh = solid([side === 'high' ? box(PALETTE.p1.main, [1.5, 0.2, 0.2], [0, 0, 0]) : part(new IcosahedronGeometry(0.22, 0), PALETTE.highlight)]);
      this.ctx.scene.add(mesh);
      this.balls.set(key, mesh);
    }
    const [x, y] = PLACE[side];
    mesh.position.set(playerX + x * progress, y + Math.sin(Math.PI * progress) * 0.5, START_Z + (0.2 - START_Z) * progress);
    mesh.rotation.x = side === 'high' ? 0 : progress * 9;
  }
}

export const dodgeball: GameDefinition = {
  id: 'dodgeball',
  title: 'Dodge Ball',
  summary: 'Lean and duck. Three hits and you are out.',
  players: { min: 1, max: 2 },
  body: 'upper',
  gestures: ['dodge'],
  modes: [
    { id: 'versus', title: '2 players', players: { min: 2, max: 2 } },
    { id: 'solo', title: '1 player', players: { min: 1, max: 1 } },
  ],
  create: (ctx) => new DodgeballGame(ctx),
};
