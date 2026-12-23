import { LANDMARK_COUNT, LM, type Landmark, type RawPose } from '../types';
import { add, lerp, scale, solveLimb, sub, vec, type Vec3 } from '../../core/vec';

import type { Hand } from '../../core/input';
export type Dodge = 'left' | 'right' | 'down';
export type SimPunch = 'jab' | 'cross' | 'hook' | 'uppercut';

export type SimMove =
  | { kind: 'punch'; punch: SimPunch; hand: Hand; target: 'head' | 'body' }
  | { kind: 'kick'; foot: Hand; aimX: number };

export interface SimBody {
  /** Where the player stands across the unmirrored picture, 0..1. */
  standX: number;
  /** 1 is an adult of about 1.75 m. */
  size: number;
  /** The front hand. Left for most right-handed people. */
  lead: Hand;
}

/** The area the simulated camera sees at the players' distance, in metres. */
export const VIEW = { width: 3.7, height: 2.08, floorY: 1.95 } as const;

const PUNCH_MS = 460;
const KICK_MS = 700;
/** How quickly held poses (guard, dodge) are reached. */
const HOLD_EASE_MS = 60;
const MAX_STEP_MS = 100;

const SHOULDER_HALF = 0.19;
const HIP_HALF = 0.11;
const TORSO = 0.5;
const UPPER_ARM = 0.28;
const FOREARM = 0.25;
const ARM = UPPER_ARM + FOREARM;
const THIGH = 0.42;
const SHIN = 0.42;
const LEG = THIGH + SHIN;

interface Keyframe {
  at: number;
  value: Vec3;
}

function sample(frames: Keyframe[], t: number): Vec3 {
  for (let i = 1; i < frames.length; i++) {
    const from = frames[i - 1]!;
    const to = frames[i]!;
    if (t <= to.at) {
      const local = (t - from.at) / (to.at - from.at);
      return lerp(from.value, to.value, local * local * (3 - 2 * local));
    }
  }
  return frames.at(-1)!.value;
}

/** Left is +x in the unmirrored picture, because the player faces the camera. */
const sideOf = (hand: Hand) => (hand === 'left' ? 1 : -1);

/** Wrist path from the shoulder, in arm lengths. `s` is the hand's side. */
function punchPath(move: SimMove & { kind: 'punch' }, rest: Vec3): Keyframe[] {
  const s = sideOf(move.hand);
  const low = move.target === 'body';
  const start = { at: 0, value: rest };
  const end = { at: 1, value: rest };
  switch (move.punch) {
    case 'jab':
    case 'cross':
      return [start, { at: 0.4, value: low ? vec(-s * 0.2, 0.55, -0.79) : vec(-s * 0.2, -0.12, -0.96) }, end];
    case 'hook': {
      const y = low ? 0.55 : -0.1;
      return [
        start,
        { at: 0.22, value: vec(s * 0.45, y, -0.4) },
        { at: 0.5, value: vec(-s * 0.35, y, -0.6) },
        end,
      ];
    }
    case 'uppercut':
      return [
        start,
        { at: 0.22, value: vec(-s * 0.1, 0.85, -0.2) },
        { at: 0.5, value: vec(-s * 0.25, low ? 0.45 : -0.4, -0.5) },
        end,
      ];
  }
}

/** 0 at both ends of a move, 1 in the middle. */
const swell = (t: number) => Math.sin(Math.PI * Math.min(Math.max(t, 0), 1));

/**
 * A fake player that produces body points, not finished gestures, so the
 * tracker and gesture detectors can be tested without a camera.
 */
export class SimulatedPlayer {
  guard = false;
  dodge: Dodge | null = null;

  private readonly active: { move: SimMove; startMs: number }[] = [];
  private timeMs = 0;
  private guardAmount = 0;
  private lean = 0;
  private crouch = 0;

  constructor(readonly body: SimBody) {}

  /** Starts a move. Returns false if that arm is busy, or if the player is kicking. */
  perform(move: SimMove): boolean {
    const busy = this.active.some(({ move: other }) =>
      other.kind === 'punch' && move.kind === 'punch' ? other.hand === move.hand : true,
    );
    if (busy) return false;
    this.active.push({ move, startMs: this.timeMs });
    return true;
  }

  update(dtMs: number): RawPose {
    this.timeMs += dtMs;
    const ease = 1 - Math.exp(-Math.min(dtMs, MAX_STEP_MS) / HOLD_EASE_MS);
    const leanGoal = this.dodge === 'left' ? 1 : this.dodge === 'right' ? -1 : 0;
    this.guardAmount += ((this.guard ? 1 : 0) - this.guardAmount) * ease;
    this.lean += (leanGoal - this.lean) * ease;
    this.crouch += ((this.dodge === 'down' ? 1 : 0) - this.crouch) * ease;
    return this.pose();
  }

  private pose(): RawPose {
    const joints = this.joints();
    const { standX, size } = this.body;
    const hipHeight = LEG * 0.97 - this.crouch * 0.28;
    const hips = vec(standX * VIEW.width, VIEW.floorY - hipHeight * size, 0);

    const world: Landmark[] = [];
    const image: Landmark[] = [];
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      // Points this simulator does not model sit at the nose, marked as unseen.
      const joint = joints.get(i);
      const local = scale(joint ?? joints.get(LM.nose)!, size);
      const visibility = joint ? 1 : 0;
      const placed = add(hips, local);
      world.push({ ...local, visibility });
      image.push({
        x: placed.x / VIEW.width,
        y: placed.y / VIEW.height,
        z: local.z / VIEW.width,
        visibility,
      });
    }
    return { image, world };
  }

  /** Joint positions in metres from the middle of the hips, before body size. */
  private joints(): Map<number, Vec3> {
    const punches = new Map<Hand, { move: SimMove & { kind: 'punch' }; t: number }>();
    let kick: { move: SimMove & { kind: 'kick' }; t: number } | null = null;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const { move, startMs } = this.active[i]!;
      const t = (this.timeMs - startMs) / (move.kind === 'punch' ? PUNCH_MS : KICK_MS);
      if (t >= 1) this.active.splice(i, 1);
      else if (move.kind === 'punch') punches.set(move.hand, { move, t });
      else kick = { move, t };
    }

    // Turning the shoulders brings the punching side forward.
    let yaw = sideOf(this.body.lead) * 0.2;
    for (const [hand, { move, t }] of punches) {
      const turn = move.punch === 'jab' ? 0.15 : move.punch === 'cross' ? 0.6 : 0.4;
      yaw += sideOf(hand) * turn * swell(t);
    }

    const joints = new Map<number, Vec3>();
    const chest = vec(this.lean * 0.3, -TORSO + Math.abs(this.lean) * 0.08, -this.crouch * 0.08);
    joints.set(LM.nose, add(chest, vec(this.lean * 0.08, -0.25, -0.1)));

    for (const hand of ['left', 'right'] as const) {
      const s = sideOf(hand);
      const left = hand === 'left';

      const shoulder = add(
        chest,
        vec(s * SHOULDER_HALF * Math.cos(yaw), 0, -s * SHOULDER_HALF * Math.sin(yaw)),
      );
      const rest = lerp(vec(-s * 0.1, 0.3, -0.5), vec(-s * 0.2, -0.4, -0.3), this.guardAmount);
      const punch = punches.get(hand);
      const reach = punch ? sample(punchPath(punch.move, rest), punch.t) : rest;
      const elbowOut = punch?.move.punch === 'hook' ? vec(s, -0.1, 0) : vec(s * 0.4, 1, 0);
      const arm = solveLimb(shoulder, add(shoulder, scale(reach, ARM)), UPPER_ARM, FOREARM, elbowOut);
      joints.set(left ? LM.leftShoulder : LM.rightShoulder, shoulder);
      joints.set(left ? LM.leftElbow : LM.rightElbow, arm.middle);
      joints.set(left ? LM.leftWrist : LM.rightWrist, arm.end);

      const hip = vec(s * HIP_HALF, 0, 0);
      const forward = hand === this.body.lead ? -0.12 : 0.12;
      const floor = LEG * 0.97 - this.crouch * 0.28;
      let foot = vec(s * 0.17, floor, forward);
      if (kick?.move.foot === hand) {
        const path = [
          { at: 0, value: foot },
          { at: 0.3, value: vec(s * 0.15, floor * 0.88, 0.35) },
          { at: 0.55, value: vec(s * 0.1 + kick.move.aimX * 0.3, floor * 0.75, -0.5) },
          { at: 1, value: foot },
        ];
        foot = sample(path, kick.t);
      }
      const leg = solveLimb(hip, foot, THIGH, SHIN, vec(s * 0.15, 0, -1));
      joints.set(left ? LM.leftHip : LM.rightHip, hip);
      joints.set(left ? LM.leftKnee : LM.rightKnee, leg.middle);
      joints.set(left ? LM.leftAnkle : LM.rightAnkle, leg.end);
      joints.set(left ? LM.leftFoot : LM.rightFoot, add(leg.end, vec(0, 0.05, -0.15)));
    }

    const hipCentre = scale(add(joints.get(LM.leftHip)!, joints.get(LM.rightHip)!), 0.5);
    for (const [index, joint] of joints) joints.set(index, sub(joint, hipCentre));
    return joints;
  }
}
