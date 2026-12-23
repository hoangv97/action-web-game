import { describe, expect, it } from 'vitest';
import { HANDS, otherHand, type GestureEvent, type Hand } from '../../src/core/input';
import type { SimPunch } from '../../src/vision/simulator/simulatedPlayer';
import { setup } from './simulate';

const punches: { punch: SimPunch; target: 'head' | 'body' }[] = (['jab', 'cross', 'hook', 'uppercut'] as const).flatMap(
  (punch) => [
    { punch, target: 'head' as const },
    { punch, target: 'body' as const },
  ],
);
const summary = (event: GestureEvent) =>
  event.type === 'punch' ? `${event.hand} ${event.punch} ${event.target}` : event.type;

describe('punches', () => {
  for (const lead of HANDS) {
    for (const { punch, target } of punches) {
      it.each([
        { fps: 30, noise: 0 },
        { fps: 24, noise: 0 },
        { fps: 30, noise: 0.012 },
      ])(`${lead} lead, ${punch} to ${target}: once, right type (%o)`, ({ fps, noise }) => {
        const hands: Hand[] = punch === 'jab' ? [lead] : punch === 'cross' ? [otherHand(lead)] : [...HANDS];
        for (const hand of hands) {
          const { players, run } = setup({ leads: [lead], fps, noise });
          players[0]!.perform({ kind: 'punch', punch, hand, target });
          expect(run(1200).map(({ event }) => summary(event))).toEqual([`${hand} ${punch} ${target}`]);
        }
      });
    }
  }

  it('works for a child-sized player', () => {
    const { players, run } = setup({ leads: ['left'], sizes: [0.65] });
    players[0]!.perform({ kind: 'punch', punch: 'hook', hand: 'left', target: 'head' });
    expect(run(1200).map(({ event }) => summary(event))).toEqual(['left hook head']);
  });

  it('sees a fast jab-cross as two punches', () => {
    const { players, run } = setup({ leads: ['left'] });
    players[0]!.perform({ kind: 'punch', punch: 'jab', hand: 'left', target: 'head' });
    const first = run(200);
    players[0]!.perform({ kind: 'punch', punch: 'cross', hand: 'right', target: 'head' });
    expect([...first, ...run(1000)].map(({ event }) => summary(event))).toEqual(['left jab head', 'right cross head']);
  });

  it('reports a punch soon after it lands', () => {
    const { players, run, now } = setup({ leads: ['left'] });
    const started = now();
    players[0]!.perform({ kind: 'punch', punch: 'jab', hand: 'left', target: 'head' });
    expect(run(1000)[0]!.event.timeMs - started).toBeLessThan(300);
  });

  it('does not mistake guarding, dodging or standing for punches', () => {
    const { players, run } = setup({ leads: ['left'], noise: 0.012 });
    const player = players[0]!;
    const seen = run(5000);
    for (let i = 0; i < 6; i++) {
      player.guard = true;
      seen.push(...run(600));
      player.guard = false;
      player.dodge = (['left', 'right', 'down'] as const)[i % 3]!;
      seen.push(...run(600));
      player.dodge = null;
      seen.push(...run(600));
    }
    expect(seen.map(({ event }) => summary(event))).toEqual([]);
  });
});

describe('guard and dodge', () => {
  it('reports guard while it is held', () => {
    const { players, run, result } = setup({ gestures: ['guard'], leads: ['left'] });
    expect(result().players[0]!.guard).toBe(false);
    players[0]!.guard = true;
    run(700);
    expect(result().players[0]!.guard).toBe(true);
    players[0]!.guard = false;
    run(700);
    expect(result().players[0]!.guard).toBe(false);
  });

  it.each(['left', 'right', 'down'] as const)('fires once for a held dodge %s, then again', (direction) => {
    const { players, run, result } = setup({ gestures: ['dodge'], leads: ['left'] });
    const dodge = () => {
      players[0]!.dodge = direction;
      const seen = run(700);
      const { lean } = result().players[0]!;
      players[0]!.dodge = null;
      seen.push(...run(700));
      return { directions: seen.map(({ event }) => event.type === 'dodge' && event.direction), lean };
    };
    const { directions, lean } = dodge();
    expect(directions).toEqual([direction]);
    if (direction === 'left') expect(lean.x).toBeLessThan(-0.5);
    if (direction === 'right') expect(lean.x).toBeGreaterThan(0.5);
    if (direction === 'down') expect(lean.y).toBeLessThan(-0.5);
    expect(dodge().directions).toEqual([direction]);
  });
});

describe('kick and dive', () => {
  it.each([
    { aimX: 1, side: 'left' },
    { aimX: 0, side: 'centre' },
    { aimX: -1, side: 'right' },
  ])('sees one kick aimed $side', ({ aimX, side }) => {
    const { players, run } = setup({ gestures: ['kick'], leads: ['left'] });
    players[0]!.perform({ kind: 'kick', foot: 'right', aimX });
    const kicks = run(1500).map(({ event }) => event);
    expect(kicks).toHaveLength(1);
    const kick = kicks[0]!;
    if (kick.type !== 'kick') throw new Error('not a kick');
    expect(kick.foot).toBe('right');
    expect(kick.power).toBeGreaterThan(0.2);
    if (side === 'left') expect(kick.aim.x).toBeLessThan(-0.35);
    if (side === 'right') expect(kick.aim.x).toBeGreaterThan(0.35);
    if (side === 'centre') expect(Math.abs(kick.aim.x)).toBeLessThan(0.35);
  });

  it('sees one dive to each side, and none for a jab', () => {
    const { players, run } = setup({ gestures: ['dive'], leads: ['left'] });
    players[0]!.perform({ kind: 'punch', punch: 'jab', hand: 'left', target: 'head' });
    expect(run(1000)).toEqual([]);
    for (const side of HANDS) {
      players[0]!.dodge = side;
      const seen = run(800);
      expect(seen).toHaveLength(1);
      const { event } = seen[0]!;
      expect(event.type === 'dive' && Math.sign(event.reach.x)).toBe(side === 'left' ? -1 : 1);
      players[0]!.dodge = null;
      run(800);
    }
  });
});
