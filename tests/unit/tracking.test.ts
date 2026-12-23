import { describe, expect, it } from 'vitest';
import { PlayerTracker } from '../../src/vision/tracker';
import { SimulatedPlayer } from '../../src/vision/simulator/simulatedPlayer';
import { simulateFrame } from '../../src/vision/simulator/simulatorSource';
import type { PoseFrame, RawPose } from '../../src/vision/types';
import { seededRandom, setup } from './simulate';

const STEP = 1000 / 30;

/** One pose standing at a place across the raw picture. */
function personAt(standX: number, size = 1): RawPose {
  const player = new SimulatedPlayer({ standX, size, lead: 'left' });
  return simulateFrame([player], 0, STEP).people[0]!;
}
const frame = (timeMs: number, people: RawPose[]): PoseFrame => ({ timeMs, people, aspect: 1.78 });

describe('PlayerTracker', () => {
  it('waits for both people, then makes P1 the one on the left of the mirrored picture', () => {
    const tracker = new PlayerTracker(2);
    expect(tracker.update(frame(0, [personAt(0.3)]))).toEqual([]);
    const [left, right] = [personAt(0.7), personAt(0.3)];
    const tracked = tracker.update(frame(STEP, [right, left]));
    expect(tracked.map(({ id, pose }) => [id, pose === left])).toEqual([
      ['p1', true],
      ['p2', false],
    ]);
  });

  it('is not fooled by a changing detection order', () => {
    const tracker = new PlayerTracker(2);
    const random = seededRandom(3);
    for (let i = 0; i < 300; i++) {
      const p1 = personAt(0.68 + 0.05 * Math.sin(i / 7));
      const p2 = personAt(0.32 + 0.05 * Math.cos(i / 9));
      const tracked = tracker.update(frame(i * STEP, random() < 0.5 ? [p1, p2] : [p2, p1]));
      expect(tracked[0]!.pose).toBe(p1);
      expect(tracked[1]!.pose).toBe(p2);
    }
  });

  it('keeps identity when the players swap sides, even if one is hidden while crossing', () => {
    const tracker = new PlayerTracker(2);
    for (let i = 0; i <= 60; i++) {
      const p1 = personAt(0.7 - (0.4 * i) / 60, 1);
      const p2 = personAt(0.3 + (0.4 * i) / 60, 0.85);
      const crossing = i > 26 && i < 34;
      const tracked = tracker.update(frame(i * STEP, crossing ? [p1] : [p2, p1]));
      if (i > 40) expect(tracked.map(({ pose }) => pose)).toEqual([p1, p2]);
    }
  });

  it('never gives a missing player the other one, and reports them lost after a second', () => {
    const tracker = new PlayerTracker(2);
    const [p1, p2] = [personAt(0.7), personAt(0.3)];
    tracker.update(frame(0, [p1, p2]));
    for (let t = STEP; t < 3000; t += STEP) {
      const [first, second] = tracker.update(frame(t, [p1]));
      expect(first!.pose).toBe(p1);
      expect(second!.pose).toBeNull();
      expect(second!.present).toBe(t < 1000);
    }
    expect(tracker.update(frame(3000, [p1, p2]))[1]).toMatchObject({ pose: p2, present: true });
  });

  it('ignores one person reported twice', () => {
    const tracker = new PlayerTracker(2);
    expect(tracker.update(frame(0, [personAt(0.5), personAt(0.505)]))).toEqual([]);
  });
});

describe('Pipeline', () => {
  it('goes from waiting to calibrating to ready, then lost and back', () => {
    const { run, result } = setup();
    expect(result().phase).toBe('ready');
    run(1500, (f) => ({ ...f, people: f.people.slice(0, 1) }));
    expect(result().phase).toBe('lost');
    expect(result().players.map(({ present }) => present)).toEqual([true, false]);
    run(200);
    expect(result().phase).toBe('ready');
  });

  it('measures each body and finds the stance from the feet', () => {
    const { pipeline } = setup({ leads: ['left', 'right'], sizes: [1, 0.8] });
    const { p1, p2 } = pipeline.calibrations;
    expect(p1).toMatchObject({ lead: 'left', leadFrom: 'feet' });
    expect(p2).toMatchObject({ lead: 'right', leadFrom: 'feet' });
    expect(p1!.armLength).toBeCloseTo(0.53, 1);
    expect(p2!.armLength / p1!.armLength).toBeCloseTo(0.8, 1);
  });

  it('starts calibration again if the player moves', () => {
    const { pipeline, players, run } = setup({ leads: ['left'] });
    pipeline.recalibrate();
    run(1500);
    expect(pipeline.calibrationProgress('p1')).toBeGreaterThan(0.5);
    players[0]!.dodge = 'left';
    run(300);
    expect(pipeline.calibrationProgress('p1')).toBeLessThan(0.3);
  });

  it('puts avatars on the floor, on the right side of the mirrored screen', () => {
    const { result } = setup();
    const [p1, p2] = result().players;
    expect(p1!.pose.head.x).toBeLessThan(-0.4);
    expect(p2!.pose.head.x).toBeGreaterThan(0.4);
    expect(Math.abs(p1!.pose.leftAnkle.y)).toBeLessThan(0.08);
    // The player's left hand is on the left of a mirror.
    expect(p1!.pose.leftShoulder.x).toBeLessThan(p1!.pose.rightShoulder.x);
  });

  it('sends nobody a punch for the time they were out of view', () => {
    const { players, run } = setup();
    run(400, (f) => ({ ...f, people: f.people.slice(0, 1) }));
    players[1]!.guard = true;
    run(400, (f) => ({ ...f, people: f.people.slice(0, 1) }));
    expect(run(1000)).toEqual([]);
  });
});
