import type { Vec2 } from '../core/input';
import { LM, type Landmark, type RawPose } from './types';

/** Picture position in picture heights, so x and y have the same scale. */
const flat = (point: Landmark, aspect: number): Vec2 => ({ x: point.x * aspect, y: point.y });
const middle = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface PictureBody {
  nose: Vec2;
  shoulders: Vec2;
  hips: Vec2;
  /** Shoulders to hips. */
  torso: number;
}

export function measurePicture({ image }: RawPose, aspect: number): PictureBody {
  const at = (index: number) => flat(image[index]!, aspect);
  const shoulders = middle(at(LM.leftShoulder), at(LM.rightShoulder));
  const hips = middle(at(LM.leftHip), at(LM.rightHip));
  return {
    nose: at(LM.nose),
    shoulders,
    hips,
    torso: Math.max(Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y), 0.02),
  };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}
