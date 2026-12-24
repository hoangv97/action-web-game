import { describe, expect, it } from 'vitest';
import type { GestureEvent, PlayerId, PlayerInput } from '../../src/core/input';
import { InputBuffer } from '../../src/core/inputBuffer';
import { FixedSteps, STEP } from '../../src/core/loop';
import { Puppet } from '../../src/core/puppet';
import { openStorage } from '../../src/core/storage';
import { avoids, DODGEBALL, DodgeballRules } from '../../src/games/dodgeball/rules';
import { ComputerFootballer, type Level } from '../../src/games/penalty/rules/computer';
import { decide, ShootoutRules, type KickResult, type ShootoutEvent } from '../../src/games/penalty/rules/shootout';
import { checkSetup } from '../../src/vision/setupCheck';
import { SimulatedPlayer } from '../../src/vision/simulator/simulatedPlayer';
import { simulateFrame } from '../../src/vision/simulator/simulatorSource';
import { seededRandom } from './simulate';

const pose = new Puppet().bodyPose();
const zero = { x: 0, y: 0 };
const input = (id: PlayerId, changes: Partial<PlayerInput> = {}): PlayerInput => ({
  id,
  present: true,
  pose,
  lead: 'left',
  guard: false,
  lean: zero,
  hands: { left: zero, right: zero },
  events: [],
  ...changes,
});
const kick = (x: number, y: number, power: number): GestureEvent => ({ type: 'kick', timeMs: 0, foot: 'right', aim: { x, y }, power });
const dive = (x: number, y: number): GestureEvent => ({ type: 'dive', timeMs: 0, reach: { x, y } });

describe('penalty shootout', () => {
  /** Takes one kick, and returns how it ended. */
  function onePenalty(shot: GestureEvent | null, save: { event: GestureEvent; when: 'before' | 'after' } | null, seed = 1) {
    const rules = new ShootoutRules(seededRandom(seed));
    const events: ShootoutEvent[] = [];
    let kicked = false;
    let dived = false;
    let wait = 0.3;
    for (let t = 0; t < 30 && !events.some(({ type }) => type === 'outcome'); t += STEP) {
      const p1: GestureEvent[] = [];
      const p2: GestureEvent[] = [];
      if (rules.phase === 'aiming') {
        if (save?.when === 'before' && !dived) {
          dived = true;
          p2.push(save.event);
        }
        wait -= STEP;
        if (shot && !kicked && wait <= 0) {
          kicked = true;
          p1.push(shot);
        }
      } else if (rules.phase === 'flight' && save?.when === 'after' && !dived) {
        dived = true;
        p2.push(save.event);
      }
      rules.step(STEP, [input('p1', { events: p1 }), input('p2', { events: p2 })]);
      events.push(...rules.takeEvents());
    }
    const last = events.at(-1)!;
    return last.type === 'outcome' ? last.result : null;
  }

  it('scores in an open corner, and is saved by a dive to the right place', () => {
    expect(onePenalty(kick(0.8, 0.3, 0.3), null)).toBe('goal');
    expect(onePenalty(kick(0.8, 0.3, 0.3), { event: dive(0.6, -0.3), when: 'after' })).toBe('save');
    expect(onePenalty(kick(0.8, 0.3, 0.3), { event: dive(-0.6, -0.3), when: 'after' })).toBe('goal');
    expect(onePenalty(kick(0, 0.4, 0.2), null)).toBe('save');
  });

  it('locks in a dive made before the kick', () => {
    expect(onePenalty(kick(0.8, 0.3, 0.3), { event: dive(-0.7, 0), when: 'before' })).toBe('goal');
    expect(onePenalty(kick(0.8, 0.3, 0.3), { event: dive(0.6, -0.3), when: 'before' })).toBe('save');
  });

  it('counts no kick as too late', () => {
    expect(onePenalty(null, null)).toBe('late');
  });

  it('makes powerful high kicks miss sometimes, and soft ones never', () => {
    const misses = (power: number) =>
      Array.from({ length: 60 }, (_, seed) => onePenalty(kick(0.85, 1, power), null, seed)).filter((r) => r === 'miss' || r === 'post').length;
    expect(misses(0)).toBe(0);
    expect(misses(1)).toBeGreaterThan(5);
    expect(misses(1)).toBeLessThan(45);
  });

  it('has a kick before the whistle taken again', () => {
    const rules = new ShootoutRules(seededRandom(1));
    while (rules.phase !== 'waiting') rules.step(STEP, []);
    rules.step(STEP, [input('p1', { events: [kick(0, 0, 0.5)] })]);
    expect(rules.phase).toBe('retake');
    expect(rules.kicks.p1).toEqual([]);
    expect(rules.kicker).toBe('p1');
  });

  it('ends as soon as nobody can catch up, or after sudden death', () => {
    const run = (text: string) => [...text].map((c): KickResult => (c === 'g' ? 'goal' : 'miss'));
    const winner = (p1: string, p2: string) => decide({ p1: run(p1), p2: run(p2) });
    expect(winner('ggg', 'mm')).toBeNull();
    expect(winner('ggg', 'mmm')).toBe('p1');
    expect(winner('ggmmm', 'gmgg')).toBe('p2');
    expect(winner('ggggg', 'ggggg')).toBeNull();
    expect(winner('gggggg', 'ggggg')).toBeNull();
    expect(winner('gggggg', 'gggggm')).toBe('p1');
  });

  it.each(['easy', 'medium', 'hard'] as Level[])('plays to a winner against the %s computer', (level) => {
    const random = seededRandom(level.length);
    const rules = new ShootoutRules(random);
    const computer = new ComputerFootballer(level, random);
    let acted = -1;
    let time = 0;
    for (; rules.phase !== 'over' && time < 900; time += STEP) {
      const events: GestureEvent[] = [];
      const turn = rules.kicks.p1.length + rules.kicks.p2.length;
      if (acted !== turn && rules.phase === 'aiming' && rules.kicker === 'p1') {
        acted = turn;
        events.push(kick(random() * 2 - 1, random(), 0.5));
      } else if (acted !== turn && rules.phase === 'flight' && rules.kicker === 'p2') {
        acted = turn;
        events.push(dive(random() * 2 - 1, 0));
      }
      const other = computer.update(STEP, rules);
      rules.step(STEP, [input('p1', { events }), other]);
    }
    expect(rules.winner).not.toBeNull();
  });
});

describe('dodge ball', () => {
  it('needs a lean away from the ball, or a duck', () => {
    expect(avoids('left', { x: 1, y: 0 })).toBe(true);
    expect(avoids('left', { x: -1, y: 0 })).toBe(false);
    expect(avoids('high', { x: 0, y: -1 })).toBe(true);
    expect(avoids('high', { x: 1, y: 0 })).toBe(false);
  });

  it('ends when only one player is left', () => {
    const rules = new DodgeballRules(['p1', 'p2'], seededRandom(2));
    for (let t = 0; !rules.over && t < 60; t += STEP) {
      const next = [...rules.balls].sort((a, b) => b.progress - a.progress)[0]?.side;
      const lean = next === 'high' ? { x: 0, y: -1 } : { x: next === 'left' ? 1 : -1, y: 0 };
      rules.step(STEP, [input('p1', { lean }), input('p2')]);
    }
    expect(rules.winner).toBe('p1');
    expect(rules.dodgers).toEqual([
      { id: 'p1', lives: 3, dodged: DODGEBALL.lives },
      { id: 'p2', lives: 0, dodged: 0 },
    ]);
  });
});

describe('platform', () => {
  it('runs the same number of steps however pictures are drawn', () => {
    for (const fps of [24, 60, 144]) {
      const loop = new FixedSteps();
      let steps = 0;
      for (let i = 0; i < fps * 2; i++) expect(loop.advance(1 / fps, () => steps++)).toBeLessThanOrEqual(1);
      expect(Math.abs(steps - 120)).toBeLessThanOrEqual(1);
    }
  });

  it('gives each event to exactly one update', () => {
    const buffer = new InputBuffer();
    buffer.push([input('p1', { events: [kick(0, 0, 0)] })]);
    buffer.push([input('p1', { events: [kick(1, 0, 0)], guard: true })]);
    expect(buffer.take()[0]).toMatchObject({ guard: true, events: [{ aim: { x: 0 } }, { aim: { x: 1 } }] });
    expect(buffer.take()[0]!.events).toEqual([]);
    buffer.push([input('p1', { events: [kick(0, 0, 0)] })]);
    buffer.dropEvents();
    expect(buffer.take()[0]!.events).toEqual([]);
  });

  it('saves values, and copes with broken or refused storage', () => {
    const kept = new Map<string, string>();
    const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
    const storage = openStorage('boxing', store);
    storage.set('stars', 2);
    expect(storage.get('stars', 0)).toBe(2);
    expect(openStorage('penalty', store).get('stars', 0)).toBe(0);
    kept.set('motion-games:boxing:stars', '{broken');
    expect(storage.get('stars', 0)).toBe(0);
  });

  it('asks players to stand in view and apart', () => {
    const frame = (places: number[]) =>
      simulateFrame(places.map((standX) => new SimulatedPlayer({ standX, size: 1, lead: 'left' })), 0, 33);
    expect(checkSetup(frame([0.7, 0.3]), 2, 'full')).toEqual({ ok: true, advice: '' });
    expect(checkSetup(frame([0.7]), 2, 'full').advice).toContain('second player');
    expect(checkSetup(frame([0.55, 0.4]), 2, 'full').advice).toContain('further apart');
    const noFeet = frame([0.5]);
    for (const index of [27, 28]) noFeet.people[0]!.image[index]!.y = 1.1;
    expect(checkSetup(noFeet, 1, 'full').advice).toContain('feet');
    expect(checkSetup(noFeet, 1, 'upper').ok).toBe(true);
  });
});
