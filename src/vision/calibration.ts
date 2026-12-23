import type { Hand, Vec2 } from '../core/input';
import { length, sub } from '../core/vec';
import { measurePicture, median, type PictureBody } from './measure';
import { LM, type RawPose } from './types';

export interface Calibration {
  /** Metres. */
  armLength: number;
  legLength: number;
  torso: number;
  hipHeight: number;
  /** Metres for one picture height, at this player's distance. */
  metresPerPicture: number;
  /** Neutral places in the picture, in picture heights. */
  neutral: { nose: Vec2; shoulders: Vec2; hips: Vec2; torso: number };
  /** The front hand, which throws the jab. */
  lead: Hand;
  leadFrom: 'feet' | 'default' | 'chosen';
}

const HOLD_MS = 2000;
/** Movement that restarts the hold, in torso lengths. */
const MAX_MOVE = 0.18;
/** How much nearer the front foot must be, in metres. */
const STANCE_DEPTH = 0.08;
const MIN_SAMPLES = 10;

interface Sample {
  timeMs: number;
  pose: RawPose;
  body: PictureBody;
}

/** Measures one player while they stand still for two seconds. */
export class Calibrator {
  private samples: Sample[] = [];

  /** 0..1 */
  get progress(): number {
    const first = this.samples[0];
    return first ? Math.min(1, (this.samples.at(-1)!.timeMs - first.timeMs) / HOLD_MS) : 0;
  }

  /** Returns the result once the player has stood still for long enough. */
  add(pose: RawPose, aspect: number, timeMs: number): Calibration | null {
    const body = measurePicture(pose, aspect);
    const first = this.samples[0]?.body;
    if (first && (moved(first.nose, body.nose) || moved(first.hips, body.hips))) this.samples = [];
    this.samples.push({ timeMs, pose, body });
    if (this.progress < 1 || this.samples.length < MIN_SAMPLES) return null;
    return summarise(this.samples);

    function moved(a: Vec2, b: Vec2): boolean {
      return Math.hypot(a.x - b.x, a.y - b.y) > MAX_MOVE * body.torso;
    }
  }
}

function summarise(samples: Sample[]): Calibration {
  const mid = (read: (sample: Sample) => number) => median(samples.map(read));
  const bone = (from: number, to: number) =>
    mid(({ pose }) => length(sub(pose.world[from]!, pose.world[to]!)));
  const place = (key: 'nose' | 'shoulders' | 'hips'): Vec2 => ({
    x: mid(({ body }) => body[key].x),
    y: mid(({ body }) => body[key].y),
  });

  const armLength =
    (bone(LM.leftShoulder, LM.leftElbow) +
      bone(LM.leftElbow, LM.leftWrist) +
      bone(LM.rightShoulder, LM.rightElbow) +
      bone(LM.rightElbow, LM.rightWrist)) /
    2;
  const legLength =
    (bone(LM.leftHip, LM.leftKnee) +
      bone(LM.leftKnee, LM.leftAnkle) +
      bone(LM.rightHip, LM.rightKnee) +
      bone(LM.rightKnee, LM.rightAnkle)) /
    2;
  const torso = (bone(LM.leftShoulder, LM.leftHip) + bone(LM.rightShoulder, LM.rightHip)) / 2;
  const pictureTorso = mid(({ body }) => body.torso);

  const feetSeen = mid(({ pose }) =>
    Math.min(pose.image[LM.leftAnkle]!.visibility, pose.image[LM.rightAnkle]!.visibility),
  );
  const leftNearer = mid(({ pose }) => pose.world[LM.rightAnkle]!.z - pose.world[LM.leftAnkle]!.z);
  const stanceClear = feetSeen > 0.6 && Math.abs(leftNearer) > STANCE_DEPTH;

  return {
    armLength: Math.max(armLength, 0.1),
    legLength: Math.max(legLength, 0.1),
    torso,
    hipHeight: legLength + 0.02,
    metresPerPicture: torso / pictureTorso,
    neutral: { nose: place('nose'), shoulders: place('shoulders'), hips: place('hips'), torso: pictureTorso },
    lead: stanceClear && leftNearer < 0 ? 'right' : 'left',
    leadFrom: stanceClear ? 'feet' : 'default',
  };
}
