import { Vector3 } from 'three';
import type { Game, GameContext, GameResult } from '../../core/game';
import type { PlayerId, PlayerInput } from '../../core/input';
import { Puppet } from '../../core/puppet';
import { Effects } from '../../render/effects';
import { OUTFITS, PALETTE } from '../../render/palette';
import type { Lesson } from './lessons/lesson';
import { attackMove, isAttack, moveName, readAttack, type MoveId } from './rules/moves';
import { PracticeRules, type PracticeEvent } from './rules/practice';
import { Boxer } from './view/boxer';
import { buildGym } from './view/places';

const CAMERA = new Vector3(0, 1.7, 5.2);
/** Seconds between repeats while the coach demonstrates. */
const DEMO_GAP = 1.25;

export const starsKey = (lesson: Lesson) => `stars:${lesson.id}`;

/** One lesson with the coach, for one or two people. */
export class PracticeGame implements Game {
  private rules: PracticeRules | null = null;
  private readonly coach: Boxer;
  private readonly coachBody = new Puppet();
  private readonly effects: Effects;
  private readonly pupils = new Map<PlayerId, Boxer>();
  private demo: { move: MoveId; next: number } | null = null;
  private pending = 0;
  private ending = 0;

  constructor(
    private readonly ctx: GameContext,
    private readonly lesson: Lesson,
  ) {
    buildGym(ctx);
    this.effects = new Effects(ctx.scene, ctx.reducedMotion);
    this.coach = new Boxer(ctx, OUTFITS.coach, { x: 0, z: -0.7, turn: 0, handWear: 'pads' }, this.effects, PALETTE.highlight);
    ctx.hud.announce(lesson.title);
    this.moveCoach(0);
  }

  update(dt: number, players: PlayerInput[]): void {
    if (players.length === 0) return;
    // Who is playing is known from the first input.
    const rules = (this.rules ??= this.begin(players));
    this.pending += dt;
    for (const player of players) this.pupils.get(player.id)?.follow(player);
    rules.update(dt, players);
    for (const event of rules.takeEvents()) this.show(event);
    this.moveCoach(dt);
    this.showHud(rules);
    if (rules.over) this.ending += dt;
  }

  render(): void {
    const dt = this.pending;
    this.pending = 0;
    this.coach.update(dt);
    for (const pupil of this.pupils.values()) pupil.update(dt);
    this.effects.update(dt);
    this.ctx.camera.position.copy(CAMERA);
    this.effects.shakeCamera(this.ctx.camera);
  }

  result(): GameResult | null {
    const { rules, ctx, lesson } = this;
    if (!rules?.over || this.ending < 1.5) return null;
    const best = Math.max(...rules.pupils.map(({ id }) => rules.stars(id)));
    const key = starsKey(lesson);
    ctx.storage.set(key, Math.max(best, ctx.storage.get(key, 0)));
    const two = rules.pupils.length === 2;
    return {
      winner: null,
      scores: Object.fromEntries(rules.pupils.map(({ id, correct }) => [id, correct])),
      headline: `${lesson.title} finished`,
      stars: best,
      details: rules.pupils.map(({ id, correct, wrong }) => {
        const share = `${correct} of ${correct + wrong} moves correct`;
        return two ? `${id.toUpperCase()}: ${share}, ${rules.stars(id)} of 3 stars` : share;
      }),
    };
  }

  dispose(): void {}

  private begin(players: PlayerInput[]): PracticeRules {
    this.ctx.hud.announce('');
    players.forEach(({ id }) => {
      const x = id === 'p1' ? -1.45 : 1.45;
      this.pupils.set(id, new Boxer(this.ctx, OUTFITS[id], { x, z: 0.3, turn: 0 }, this.effects, PALETTE[id].main));
    });
    return new PracticeRules(this.lesson, players.map(({ id }) => id), this.ctx.rng, this.ctx.inputDelay);
  }

  private show(event: PracticeEvent): void {
    const { audio, hud } = this.ctx;
    switch (event.type) {
      case 'step':
        this.demo = null;
        audio.play('go', 0.4);
        break;
      case 'demo':
        this.demo = { move: event.move, next: 0.4 };
        break;
      case 'call':
        audio.play('tick');
        break;
      case 'right':
        if (event.event) {
          this.pupils.get(event.player)?.throwPunch(event.event);
          this.effects.burst(this.coach.place(event.event.target), PALETTE.highlight, 0.4);
          audio.play('hit', 0.4 + event.event.power * 0.6);
        } else audio.play('good');
        hud.callout(event.player, event.move === 'guard' && this.rules?.step.kind === 'react' ? 'Safe' : moveName(event.move), 'good');
        break;
      case 'wrong':
        if (event.event) this.pupils.get(event.player)?.throwPunch(event.event);
        audio.play('bad');
        hud.callout(event.player, event.tip, 'bad');
        break;
      case 'coach-attack':
        this.coachBody.perform(attackMove(event.attack), 0.1);
        audio.play('swing');
        break;
      case 'finished':
        this.effects.confetti(new Vector3(0, 1.6, 0), 3);
        audio.play('cheer');
        break;
    }
  }

  private moveCoach(dt: number): void {
    const body = this.coachBody;
    const step = this.rules?.over === false ? this.rules.step : null;
    const showing = step?.kind === 'demo';
    body.rest = showing || step?.kind === 'react' || step?.kind === 'hold' ? 'boxing' : 'pads';
    body.guard = step?.kind === 'hold' && step.move === 'guard';
    body.dodge = null;
    if (this.demo) {
      const { move } = this.demo;
      this.demo.next -= dt;
      const active = this.demo.next < DEMO_GAP * 0.5;
      if (move === 'guard') body.guard = active;
      if (move.startsWith('dodge-') && active) body.dodge = move.slice(6) as 'left' | 'right' | 'down';
      if (this.demo.next <= 0) {
        if (isAttack(move)) body.perform(attackMove(readAttack(move, 'left')));
        this.demo.next = DEMO_GAP;
      }
    }
    const threat = this.rules?.attack;
    const shown = this.demo && isAttack(this.demo.move) ? readAttack(this.demo.move, 'left').hand : null;
    this.coach.avatar.highlight(threat ? threat.attack.hand : shown, threat ? 1 - threat.left : 0.4);
    body.step(dt * 1000);
    this.coach.follow({ pose: body.bodyPose(), lead: 'left', lean: body.lean });
  }

  private showHud(rules: PracticeRules): void {
    const { hud } = this.ctx;
    const { lesson, stepIndex, step, pupils, sequence, clock, over } = rules;
    hud.centre(clock === null ? `${lesson.title}   ${stepIndex + 1} of ${lesson.steps.length}` : `${lesson.title}   ${Math.ceil(clock)} s`);
    for (const { id, correct, wrong, done, wanted } of pupils) {
      hud.player(id, {
        name: id.toUpperCase(),
        score: correct + wrong ? `${correct} of ${correct + wrong} right` : '',
        bars: wanted > 0 ? [{ label: 'This step', value: done / wanted }] : [],
      });
    }
    if (over) return hud.task('Well done!');
    const places = pupils.map(({ place, finished }) => (finished ? sequence.length : place));
    const steps = sequence.map((move, i) => ({ text: moveName(move), done: places.every((place) => place > i) }));
    switch (step.kind) {
      case 'demo':
        return hud.task(step.text);
      case 'repeat':
        return hud.task(step.tip, steps);
      case 'hold':
        return hud.task(step.move === 'guard' ? 'Hold your guard.' : 'Hold your stance.');
      case 'react':
        return hud.task('The coach attacks. Guard, lean or duck!');
      case 'timed':
        return hud.task('Follow the calls!', steps);
    }
  }
}
