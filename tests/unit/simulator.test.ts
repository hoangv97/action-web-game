import { describe, expect, it } from 'vitest';
import { SimulatedPlayer, type SimMove } from '../../src/vision/simulator/simulatedPlayer';
import { length, sub, type Vec3 } from '../../src/core/vec';
import { LANDMARK_COUNT, LM, type RawPose } from '../../src/vision/types';

const FRAME_MS = 1000 / 30;
const newPlayer = (size = 1) => new SimulatedPlayer({ standX: 0.7, size, lead: 'left' });

function play(player: SimulatedPlayer, frames: number): RawPose[] {
  return Array.from({ length: frames }, () => player.update(FRAME_MS));
}

function angle(a: Vec3, joint: Vec3, b: Vec3): number {
  const u = sub(a, joint);
  const v = sub(b, joint);
  const cos = (u.x * v.x + u.y * v.y + u.z * v.z) / (length(u) * length(v));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

/** The left arm in every frame of a left-handed move. */
function leftArm(move: SimMove) {
  const player = newPlayer();
  play(player, 5);
  expect(player.perform(move)).toBe(true);
  return play(player, 13).map(({ world }) => {
    const shoulder = world[LM.leftShoulder]!;
    const wrist = world[LM.leftWrist]!;
    return { reach: sub(wrist, shoulder), elbow: angle(shoulder, world[LM.leftElbow]!, wrist) };
  });
}

const punch = (type: 'jab' | 'hook' | 'uppercut', target: 'head' | 'body' = 'head'): SimMove => ({
  kind: 'punch',
  punch: type,
  hand: 'left',
  target,
});

describe('SimulatedPlayer', () => {
  it('gives all 33 points inside the picture for every move', () => {
    const moves: SimMove[] = [
      punch('jab'),
      punch('hook'),
      punch('uppercut'),
      { kind: 'kick', foot: 'right', aimX: 1 },
    ];
    for (const move of moves) {
      const player = newPlayer();
      player.perform(move);
      for (const { image, world } of play(player, 25)) {
        expect(world).toHaveLength(LANDMARK_COUNT);
        expect(image.every(({ x, y }) => x > 0 && x < 1 && y > 0 && y < 1)).toBe(true);
      }
    }
  });

  it('keeps bone lengths fixed and scaled to body size', () => {
    for (const size of [0.7, 1]) {
      const player = newPlayer(size);
      player.perform(punch('hook'));
      for (const { world } of play(player, 14)) {
        expect(length(sub(world[LM.leftElbow]!, world[LM.leftShoulder]!))).toBeCloseTo(0.28 * size);
        expect(length(sub(world[LM.leftKnee]!, world[LM.leftHip]!))).toBeCloseTo(0.42 * size);
      }
    }
  });

  it('straightens the arm towards the camera for a jab', () => {
    const arm = leftArm(punch('jab'));
    expect(Math.max(...arm.map(({ elbow }) => elbow))).toBeGreaterThan(140);
    expect(Math.min(...arm.map(({ reach }) => reach.z))).toBeLessThan(-0.45);
  });

  it('swings a hook across the body with a bent, raised elbow', () => {
    const arm = leftArm(punch('hook'));
    const across = arm.map(({ reach }) => reach.x);
    const end = across.indexOf(Math.min(...across));
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.35);
    expect(arm[end]!.elbow).toBeGreaterThan(60);
    expect(arm[end]!.elbow).toBeLessThan(120);
  });

  it('drops then lifts the hand for an uppercut with a bent elbow', () => {
    const arm = leftArm(punch('uppercut'));
    const heights = arm.map(({ reach }) => reach.y);
    const top = heights.indexOf(Math.min(...heights));
    const bottom = heights.indexOf(Math.max(...heights));
    expect(bottom).toBeLessThan(top);
    expect(arm[top]!.elbow).toBeGreaterThan(50);
    expect(arm[top]!.elbow).toBeLessThan(110);
  });

  it('finishes body shots lower than head shots', () => {
    const extended = (target: 'head' | 'body') =>
      leftArm(punch('jab', target)).reduce((a, b) => (b.elbow > a.elbow ? b : a)).reach.y;
    expect(extended('body')).toBeGreaterThan(extended('head') + 0.25);
  });

  it('raises both hands to the face to guard', () => {
    const player = newPlayer();
    player.guard = true;
    const { world } = play(player, 20).at(-1)!;
    for (const wrist of [LM.leftWrist, LM.rightWrist]) {
      expect(length(sub(world[wrist]!, world[LM.nose]!))).toBeLessThan(0.4 * 0.53);
    }
  });

  it("dodges to the player's own side, down, and back to neutral", () => {
    const player = newPlayer();
    const nose = () => play(player, 20).at(-1)!.image[LM.nose]!;
    const neutral = nose();
    player.dodge = 'left';
    expect(nose().x).toBeGreaterThan(neutral.x + 0.04);
    player.dodge = 'right';
    expect(nose().x).toBeLessThan(neutral.x - 0.04);
    player.dodge = 'down';
    expect(nose().y).toBeGreaterThan(neutral.y + 0.08);
    player.dodge = null;
    expect(nose().x).toBeCloseTo(neutral.x, 2);
  });

  it('allows both arms at once, but one move per arm', () => {
    const player = newPlayer();
    expect(player.perform(punch('jab'))).toBe(true);
    expect(player.perform(punch('hook'))).toBe(false);
    expect(player.perform({ kind: 'punch', punch: 'cross', hand: 'right', target: 'head' })).toBe(true);
    play(player, 20);
    expect(player.perform(punch('hook'))).toBe(true);
  });
});
