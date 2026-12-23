import { HANDS, type BodyPose, type Joint } from '../core/input';
import { vec, type Vec3 } from '../core/vec';
import type { Calibration } from './calibration';
import { measurePicture } from './measure';
import { OneEuro } from './oneEuro';
import { LM, type RawPose } from './types';

const JOINTS: [Joint, number][] = [
  ['head', LM.nose],
  ...HANDS.flatMap((hand): [Joint, number][] =>
    hand === 'left'
      ? [
          ['leftShoulder', LM.leftShoulder],
          ['leftElbow', LM.leftElbow],
          ['leftWrist', LM.leftWrist],
          ['leftHip', LM.leftHip],
          ['leftKnee', LM.leftKnee],
          ['leftAnkle', LM.leftAnkle],
          ['leftFoot', LM.leftFoot],
        ]
      : [
          ['rightShoulder', LM.rightShoulder],
          ['rightElbow', LM.rightElbow],
          ['rightWrist', LM.rightWrist],
          ['rightHip', LM.rightHip],
          ['rightKnee', LM.rightKnee],
          ['rightAnkle', LM.rightAnkle],
          ['rightFoot', LM.rightFoot],
        ],
  ),
];

/** Smooths body points and places them in the mirrored world the avatars use. */
export class BodyPoseReader {
  private readonly filters = new Map<Joint | 'root', [OneEuro, OneEuro, OneEuro]>();
  private lastMs: number | undefined;

  constructor(private readonly calibration: Calibration) {}

  read(pose: RawPose, aspect: number, timeMs: number): BodyPose {
    const dt = this.lastMs === undefined ? 0 : (timeMs - this.lastMs) / 1000;
    this.lastMs = timeMs;
    const { metresPerPicture, hipHeight, neutral } = this.calibration;
    const { hips } = measurePicture(pose, aspect);
    const root = this.smooth(
      'root',
      vec((aspect / 2 - hips.x) * metresPerPicture, hipHeight + (neutral.hips.y - hips.y) * metresPerPicture, 0),
      dt,
    );
    return Object.fromEntries(
      JOINTS.map(([joint, index]) => {
        const point = this.smooth(joint, pose.world[index]!, dt);
        return [joint, vec(root.x - point.x, root.y - point.y, -point.z)];
      }),
    ) as BodyPose;
  }

  private smooth(key: Joint | 'root', value: Vec3, dt: number): Vec3 {
    let filter = this.filters.get(key);
    if (!filter) {
      const make = () => new OneEuro(1.5, 4);
      filter = [make(), make(), make()];
      this.filters.set(key, filter);
    }
    return vec(filter[0].next(value.x, dt), filter[1].next(value.y, dt), filter[2].next(value.z, dt));
  }
}
