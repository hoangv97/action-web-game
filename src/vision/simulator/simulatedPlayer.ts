import type { Hand } from '../../core/input';
import { Puppet } from '../../core/puppet';
import { add, vec, type Vec3 } from '../../core/vec';
import { LANDMARK_COUNT, LM, type Landmark, type RawPose } from '../types';

export type { Dodge, PuppetMove as SimMove, PuppetPunch as SimPunch } from '../../core/puppet';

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

/**
 * A fake player that produces body points, not finished gestures, so the
 * tracker and gesture detectors can be tested without a camera.
 */
export class SimulatedPlayer extends Puppet {
  constructor(readonly body: SimBody) {
    super(body.size, body.lead);
  }

  update(dtMs: number): RawPose {
    this.step(dtMs);
    const joints = this.joints();
    const hips = vec(this.body.standX * VIEW.width, VIEW.floorY - this.hipHeight, 0);
    const points = new Map<number, Vec3>(
      [...joints].map(([joint, place]) => [joint === 'head' ? LM.nose : LM[joint], place]),
    );

    const world: Landmark[] = [];
    const image: Landmark[] = [];
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      // Points this simulator does not model sit at the nose, marked as unseen.
      const point = points.get(i);
      const local = point ?? points.get(LM.nose)!;
      const visibility = point ? 1 : 0;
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
}
