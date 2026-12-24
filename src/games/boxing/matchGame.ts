import { Vector3 } from 'three';
import type { Game, GameContext, GameResult } from '../../core/game';
import { PLAYER_IDS, type PlayerId, type PlayerInput } from '../../core/input';
import { Effects } from '../../render/effects';
import type { Crowd } from '../../render/kit';
import { OUTFITS, PALETTE } from '../../render/palette';
import { ComputerBoxer, type Level } from './rules/computer';
import { MATCH, MatchRules, type MatchEvent } from './rules/match';
import { punchName } from './rules/moves';
import { Boxer } from './view/boxer';
import { buildArena } from './view/places';

/** Time to enjoy the ending before the results. */
const ENDING_SECONDS = 3;
const CAMERA = new Vector3(0, 1.75, 5);

/** A boxing match for two people, or one person and the computer. */
export class MatchGame implements Game {
  private readonly rules: MatchRules;
  private readonly computer: ComputerBoxer | null;
  private readonly effects: Effects;
  private readonly crowd: Crowd;
  private readonly boxers: Record<PlayerId, Boxer>;
  private readonly names: Record<PlayerId, string>;
  private ending = 0;
  private pending = 0;
  private message = { text: 'Fight!', left: 1.2 };

  constructor(
    private readonly ctx: GameContext,
    level: Level | null,
  ) {
    this.computer = level && new ComputerBoxer(level, ctx.rng);
    this.names = { p1: 'P1', p2: this.computer ? 'Computer' : 'P2' };
    this.rules = new MatchRules((defender) => (defender === 'p2' && this.computer ? 0 : ctx.inputDelay()));
    this.crowd = buildArena(ctx);
    this.effects = new Effects(ctx.scene, ctx.reducedMotion);
    this.boxers = {
      p1: new Boxer(ctx, OUTFITS.p1, { x: -0.62, turn: Math.PI / 2 }, this.effects, PALETTE.p1.main),
      p2: new Boxer(ctx, OUTFITS.p2, { x: 0.62, turn: -Math.PI / 2 }, this.effects, PALETTE.p2.main),
    };
    ctx.audio.play('bell');
    this.showHud();
  }

  update(dt: number, players: PlayerInput[]): void {
    const { rules, computer } = this;
    this.pending += dt;
    const inputs = [...players];
    if (computer) inputs.push(computer.update(dt, rules.incoming('p2'), rules.phase === 'fighting'));
    for (const input of inputs) this.boxers[input.id].follow(input);
    this.boxers.p2.avatar.highlight(computer?.warning?.attack.hand ?? null, computer?.warning ? 1 - computer.warning.left : 0);
    rules.step(dt, inputs);
    for (const event of rules.takeEvents()) this.show(event);
    if (rules.phase === 'over') this.ending += dt;
    this.message.left -= dt;
    this.showHud();
  }

  render(): void {
    const dt = this.pending;
    this.pending = 0;
    for (const id of PLAYER_IDS) this.boxers[id].update(dt);
    this.crowd.update(dt);
    this.effects.update(dt);
    this.ctx.camera.position.copy(CAMERA);
    this.effects.shakeCamera(this.ctx.camera);
  }

  result(): GameResult | null {
    const { winner, fighters } = this.rules;
    if (!winner || this.ending < ENDING_SECONDS) return null;
    const { p1, p2 } = fighters;
    const line = (id: PlayerId) => {
      const { dealt, landed, thrown } = fighters[id];
      return `${this.names[id]}: ${Math.round(dealt)} damage, ${landed} of ${thrown} punches landed`;
    };
    const how = p1.health === 0 || p2.health === 0 ? 'by knockout' : 'on points';
    return {
      winner,
      scores: { p1: Math.round(p1.dealt), p2: Math.round(p2.dealt) },
      headline: winner === 'draw' ? 'A draw' : `${this.names[winner]} wins ${how}`,
      details: PLAYER_IDS.map(line),
    };
  }

  dispose(): void {}

  private show(event: MatchEvent): void {
    const { audio, hud } = this.ctx;
    switch (event.type) {
      case 'throw':
        this.boxers[event.by].throwPunch(event.punch);
        audio.play('swing', event.punch.power);
        break;
      case 'arrive': {
        const { by, to, punch, outcome, damage } = event;
        const strength = Math.min(1, damage / 14);
        const target = this.boxers[to];
        if (outcome === 'dodged') {
          hud.callout(to, 'Dodged', 'good');
        } else if (outcome === 'blocked') {
          target.hit(0.1);
          this.effects.burst(target.place(punch.target), PALETTE.mid, 0.2);
          audio.play('block');
          hud.callout(to, 'Blocked', 'good');
        } else {
          target.hit(strength);
          this.effects.burst(target.place(punch.target), PALETTE.light, strength);
          this.effects.shake(strength);
          audio.play('hit', strength);
          this.crowd.cheer(0.3 + strength * 0.5);
          hud.callout(by, punchName(punch));
        }
        break;
      }
      case 'combo':
        hud.callout(event.by, `${event.name}! +${event.bonus}`, 'good');
        this.effects.burst(this.boxers[event.by === 'p1' ? 'p2' : 'p1'].place('head'), PALETTE.highlight, 1);
        audio.play('combo');
        break;
      case 'bell':
        audio.play('bell');
        this.message = {
          text: event.phase === 'resting' ? `End of round ${event.round}` : event.phase === 'fighting' ? `Round ${event.round}` : '',
          left: 2,
        };
        break;
      case 'knockout': {
        this.boxers[event.winner === 'p1' ? 'p2' : 'p1'].knockDown();
        this.message = { text: 'Knockout!', left: ENDING_SECONDS };
        this.crowd.cheer();
        audio.play('cheer');
        break;
      }
    }
  }

  private showHud(): void {
    const { hud } = this.ctx;
    const { fighters, phase, round, clock } = this.rules;
    for (const id of PLAYER_IDS) {
      const { health, stamina, defence } = fighters[id];
      hud.player(id, {
        name: this.names[id],
        bars: [
          { label: 'Health', value: health / MATCH.health },
          { label: 'Stamina', value: stamina / MATCH.stamina },
        ],
        note: defence.guard ? 'Guard up' : '',
      });
    }
    const seconds = Math.ceil(clock);
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    hud.centre(phase === 'resting' ? `Rest ${time}` : `Round ${round} of ${MATCH.rounds}   ${time}`);
    hud.announce(this.message.left > 0 ? this.message.text : '');
  }
}
