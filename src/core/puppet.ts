import { HANDS, type BodyPose, type Hand, type Joint, type Vec2 } from './input';
import { add, lerp, scale, solveLimb, vec, type Vec3 } from './vec';

export type Dodge = 'left' | 'right' | 'down';
export type PuppetPunch = 'jab' | 'cross' | 'hook' | 'uppercut';

export type PuppetMove =
  | { kind: 'punch'; punch: PuppetPunch; hand: Hand; target: 'head' | 'body' }
  /** `aimX` is positive to the puppet's left. */
  | { kind: 'kick'; foot: Hand; aimX: number };

/** How the arms are held between moves. */
export type Rest = 'boxing' | 'pads' | 'keeper' | 'relaxed';

export const PUNCH_MS = 460;
export const KICK_MS = 700;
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

/** Left is +x, because the puppet faces the camera. */
const sideOf = (hand: Hand) => (hand === 'left' ? 1 : -1);

/** Wrist from the shoulder, in arm lengths. */
const RESTS: Record<Rest, (s: number) => Vec3> = {
  boxing: (s) => vec(-s * 0.1, 0.3, -0.5),
  pads: (s) => vec(s * 0.1, -0.1, -0.7),
  keeper: (s) => vec(s * 0.55, 0.35, -0.45),
  relaxed: (s) => vec(s * 0.15, 0.9, -0.1),
};

/** Wrist path from the shoulder, in arm lengths. `s` is the hand's side. */
function punchPath(move: PuppetMove & { kind: 'punch' }, rest: Vec3): Keyframe[] {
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
 * A moving body made from code. The simulator uses it in place of a person,
 * and games use it for computer opponents, the coach and strike animations.
 */
export class Puppet {
  guard = false;
  dodge: Dodge | null = null;
  rest: Rest = 'boxing';

  private readonly active: { move: PuppetMove; startMs: number }[] = [];
  private timeMs = 0;
  private guardAmount = 0;
  private leanAmount = 0;
  private crouch = 0;

  constructor(
    /** 1 is an adult of about 1.75 m. */
    readonly size = 1,
    /** The front hand. Left for most right-handed people. */
    readonly lead: Hand = 'left',
  ) {}

  /**
   * Starts a move, `skip` of the way through. Returns false if that arm is
   * busy, or if the puppet is kicking.
   */
  perform(move: PuppetMove, skip = 0): boolean {
    const busy = this.active.some(({ move: other }) =>
      other.kind === 'punch' && move.kind === 'punch' ? other.hand === move.hand : true,
    );
    if (busy) return false;
    this.active.push({ move, startMs: this.timeMs - skip * durationOf(move) });
    return true;
  }

  step(dtMs: number): void {
    this.timeMs += dtMs;
    const ease = 1 - Math.exp(-Math.min(dtMs, MAX_STEP_MS) / HOLD_EASE_MS);
    const leanGoal = this.dodge === 'left' ? 1 : this.dodge === 'right' ? -1 : 0;
    this.guardAmount += ((this.guard ? 1 : 0) - this.guardAmount) * ease;
    this.leanAmount += (leanGoal - this.leanAmount) * ease;
    this.crouch += ((this.dodge === 'down' ? 1 : 0) - this.crouch) * ease;
    for (let i = this.active.length - 1; i >= 0; i--) {
      if (this.progress(this.active[i]!) >= 1) this.active.splice(i, 1);
    }
  }

  /** How strongly a move is showing right now, 0..1. */
  get effort(): number {
    return Math.max(0, ...this.active.map((item) => swell(this.progress(item))));
  }

  /** As in `PlayerInput`: right and up are positive. */
  get lean(): Vec2 {
    return { x: -this.leanAmount, y: -this.crouch };
  }

  get hipHeight(): number {
    return (LEG * 0.97 - this.crouch * 0.28) * this.size;
  }

  /** The pose for an avatar, mirrored like a player's own. */
  bodyPose(): BodyPose {
    const pose = {} as BodyPose;
    for (const [joint, { x, y, z }] of this.joints()) pose[joint] = vec(-x, this.hipHeight - y, -z);
    return pose;
  }

  /** Metres from the middle of the hips, in camera axes: x to the puppet's left, y down, z away. */
  joints(): Map<Joint, Vec3> {
    const punches = new Map<Hand, { move: PuppetMove & { kind: 'punch' }; t: number }>();
    let kick: { move: PuppetMove & { kind: 'kick' }; t: number } | null = null;
    for (const item of this.active) {
      const t = this.progress(item);
      if (item.move.kind === 'punch') punches.set(item.move.hand, { move: item.move, t });
      else kick = { move: item.move, t };
    }

    // Turning the shoulders brings the punching side forward.
    let yaw = sideOf(this.lead) * (this.rest === 'boxing' ? 0.2 : 0);
    for (const [hand, { move, t }] of punches) {
      const turn = move.punch === 'jab' ? 0.15 : move.punch === 'cross' ? 0.6 : 0.4;
      yaw += sideOf(hand) * turn * swell(t);
    }

    const joints = new Map<Joint, Vec3>();
    const lean = this.leanAmount;
    const chest = vec(lean * 0.3, -TORSO + Math.abs(lean) * 0.08, -this.crouch * 0.08);
    joints.set('head', add(chest, vec(lean * 0.08, -0.25, -0.1)));

    for (const hand of HANDS) {
      const s = sideOf(hand);
      const shoulder = add(
        chest,
        vec(s * SHOULDER_HALF * Math.cos(yaw), 0, -s * SHOULDER_HALF * Math.sin(yaw)),
      );
      const rest = lerp(RESTS[this.rest](s), vec(-s * 0.2, -0.4, -0.3), this.guardAmount);
      const punch = punches.get(hand);
      const reach = punch ? sample(punchPath(punch.move, rest), punch.t) : rest;
      const elbowOut = punch?.move.punch === 'hook' ? vec(s, -0.1, 0) : vec(s * 0.4, 1, 0);
      const arm = solveLimb(shoulder, add(shoulder, scale(reach, ARM)), UPPER_ARM, FOREARM, elbowOut);
      joints.set(`${hand}Shoulder`, shoulder);
      joints.set(`${hand}Elbow`, arm.middle);
      joints.set(`${hand}Wrist`, arm.end);

      const hip = vec(s * HIP_HALF, 0, 0);
      const forward = this.rest !== 'boxing' ? 0 : hand === this.lead ? -0.12 : 0.12;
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
      joints.set(`${hand}Hip`, hip);
      joints.set(`${hand}Knee`, leg.middle);
      joints.set(`${hand}Ankle`, leg.end);
      joints.set(`${hand}Foot`, add(leg.end, vec(0, 0.05, -0.15)));
    }

    for (const [joint, place] of joints) joints.set(joint, scale(place, this.size));
    return joints;
  }

  private progress({ move, startMs }: { move: PuppetMove; startMs: number }): number {
    return (this.timeMs - startMs) / durationOf(move);
  }
}

const durationOf = (move: PuppetMove): number => (move.kind === 'punch' ? PUNCH_MS : KICK_MS);
