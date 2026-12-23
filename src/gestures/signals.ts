import { HANDS, type Hand, type Vec2 } from '../core/input';
import { length, scale, sub, vec, type Vec3 } from '../core/vec';
import type { Calibration } from '../vision/calibration';
import { measurePicture } from '../vision/measure';
import { OneEuro } from '../vision/oneEuro';
import { LM, type RawPose } from '../vision/types';
import { THRESHOLDS } from './thresholds';

/**
 * One frame of a player's movement, measured in their own body lengths.
 * Axes are the camera's: x positive to the player's left, y down, z negative
 * towards the camera.
 */
export interface Signals {
  timeMs: number;
  lead: Hand;
  arm: Record<Hand, ArmSignal>;
  foot: Record<Hand, FootSignal>;
  /** Movement from neutral, in torso lengths. */
  nose: Vec2;
  shoulders: Vec2;
  hips: Vec2;
}

export interface ArmSignal {
  seen: boolean;
  /** Shoulder to wrist, in arm lengths. */
  reach: Vec3;
  /** Arm lengths per second. */
  speed: number;
  /** Elbow angle in degrees. 180 is straight. */
  elbow: number;
  /** Wrist from nose, in arm lengths. */
  fromNose: Vec3;
}

export interface FootSignal {
  seen: boolean;
  /** Ankle from its usual place under the hip, in leg lengths. */
  offset: Vec3;
  /** Leg lengths per second. */
  speed: number;
}

/** +1 for the player's left, matching the x axis above. */
export const sideOf = (hand: Hand): 1 | -1 => (hand === 'left' ? 1 : -1);

class SmoothVec {
  private readonly axes = [new OneEuro(6, 0.8), new OneEuro(6, 0.8), new OneEuro(6, 0.8)] as const;
  private last: Vec3 | undefined;

  next(value: Vec3, dt: number): { value: Vec3; speed: number } {
    const smooth = vec(
      this.axes[0].next(value.x, dt),
      this.axes[1].next(value.y, dt),
      this.axes[2].next(value.z, dt),
    );
    const speed = this.last && dt > 0 ? length(sub(smooth, this.last)) / dt : 0;
    this.last = smooth;
    return { value: smooth, speed };
  }
}

/** Turns body points into signals, and slowly re-centres neutral. */
export class SignalReader {
  private readonly arms = { left: new SmoothVec(), right: new SmoothVec() };
  private readonly feet = { left: new SmoothVec(), right: new SmoothVec() };
  private readonly footRest: Partial<Record<Hand, Vec3>> = {};
  private readonly neutral: Calibration['neutral'];
  private lastMs: number | undefined;
  private lastNose: Vec2 | undefined;

  constructor(private readonly calibration: Calibration) {
    this.neutral = structuredClone(calibration.neutral);
  }

  read(pose: RawPose, aspect: number, timeMs: number): Signals {
    const dt = this.lastMs === undefined ? 0 : (timeMs - this.lastMs) / 1000;
    this.lastMs = timeMs;
    const { armLength, legLength, lead } = this.calibration;
    const { world } = pose;

    const arm = {} as Record<Hand, ArmSignal>;
    const foot = {} as Record<Hand, FootSignal>;
    for (const hand of HANDS) {
      const left = hand === 'left';
      const shoulder = world[left ? LM.leftShoulder : LM.rightShoulder]!;
      const elbow = world[left ? LM.leftElbow : LM.rightElbow]!;
      const wrist = world[left ? LM.leftWrist : LM.rightWrist]!;
      const reach = this.arms[hand].next(scale(sub(wrist, shoulder), 1 / armLength), dt);
      arm[hand] = {
        seen: Math.min(shoulder.visibility, elbow.visibility, wrist.visibility) >= THRESHOLDS.minVisibility,
        reach: reach.value,
        speed: reach.speed,
        elbow: angleAt(shoulder, elbow, wrist),
        fromNose: scale(sub(wrist, world[LM.nose]!), 1 / armLength),
      };

      const hip = world[left ? LM.leftHip : LM.rightHip]!;
      const ankle = world[left ? LM.leftAnkle : LM.rightAnkle]!;
      const step = this.feet[hand].next(scale(sub(ankle, hip), 1 / legLength), dt);
      const rest = (this.footRest[hand] ??= step.value);
      foot[hand] = {
        seen: ankle.visibility >= THRESHOLDS.minVisibility,
        offset: sub(step.value, rest),
        speed: step.speed,
      };
      // The resting place follows slowly while the foot is planted.
      if (step.speed < 0.5) this.footRest[hand] = follow3(rest, step.value, dt / 1.5);
    }

    const body = measurePicture(pose, aspect);
    const { torso } = this.neutral;
    const moved = (key: 'nose' | 'shoulders' | 'hips'): Vec2 => ({
      x: (body[key].x - this.neutral[key].x) / torso,
      y: (body[key].y - this.neutral[key].y) / torso,
    });
    const signals: Signals = {
      timeMs,
      lead,
      arm,
      foot,
      nose: moved('nose'),
      shoulders: moved('shoulders'),
      hips: moved('hips'),
    };
    this.recentre(body, signals, dt);
    return signals;
  }

  private recentre(body: ReturnType<typeof measurePicture>, { nose }: Signals, dt: number): void {
    const last = this.lastNose;
    this.lastNose = body.nose;
    if (!last || dt <= 0) return;
    const { stillSpeed, nearSeconds, awaySeconds } = THRESHOLDS.neutral;
    const speed = Math.hypot(body.nose.x - last.x, body.nose.y - last.y) / this.neutral.torso / dt;
    if (speed > stillSpeed) return;
    const near = Math.abs(nose.x) < 0.2 && Math.abs(nose.y) < 0.2;
    const blend = 1 - Math.exp(-dt / (near ? nearSeconds : awaySeconds));
    for (const key of ['nose', 'shoulders', 'hips'] as const) {
      this.neutral[key].x += (body[key].x - this.neutral[key].x) * blend;
      this.neutral[key].y += (body[key].y - this.neutral[key].y) * blend;
    }
  }
}

function follow3(from: Vec3, to: Vec3, blend: number): Vec3 {
  const k = Math.min(Math.max(blend, 0), 1);
  return vec(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, from.z + (to.z - from.z) * k);
}

function angleAt(a: Vec3, joint: Vec3, b: Vec3): number {
  const u = sub(a, joint);
  const v = sub(b, joint);
  const size = length(u) * length(v);
  if (size === 0) return 180;
  const cos = (u.x * v.x + u.y * v.y + u.z * v.z) / size;
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/** 0 at `from`, 1 at `to`. Works in either direction. */
export const ramp = (value: number, from: number, to: number): number =>
  clamp((value - from) / (to - from), 0, 1);
