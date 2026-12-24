import { measurePicture } from './measure';
import { LM, type PoseFrame, type RawPose } from './types';

const UPPER = [LM.nose, LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip, LM.leftElbow, LM.rightElbow];
const FULL = [...UPPER, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle];
const MIN_VISIBILITY = 0.4;
/** Between the two players' hips, in torso lengths. About an arm's length plus a gap. */
export const MIN_SPACING = 1.7;

export interface SetupCheck {
  ok: boolean;
  /** What the players should do, if anything. */
  advice: string;
}

/** Are the right people standing in the right places? */
export function checkSetup(frame: PoseFrame, players: 1 | 2, body: 'upper' | 'full'): SetupCheck {
  const { people, aspect } = frame;
  if (people.length < players) {
    if (players === 1) return fix('Step into view.');
    return fix(people.length === 0 ? 'Both players, step into view.' : 'Waiting for the second player. Stand side by side.');
  }
  if (!people.slice(0, players).every((pose) => inView(pose, body))) {
    return fix(body === 'full' ? 'Step back until your feet are in view.' : 'Step back until your hips are in view.');
  }
  if (players === 2) {
    const [a, b] = people.map((pose) => measurePicture(pose, aspect));
    const gap = Math.abs(a!.hips.x - b!.hips.x) / Math.max(a!.torso, b!.torso);
    if (gap < MIN_SPACING) return fix('Move further apart, so you cannot hit each other.');
  }
  return { ok: true, advice: '' };
}

const fix = (advice: string): SetupCheck => ({ ok: false, advice });

function inView({ image }: RawPose, body: 'upper' | 'full'): boolean {
  return (body === 'full' ? FULL : UPPER).every((index) => {
    const { x, y, visibility } = image[index]!;
    return visibility >= MIN_VISIBILITY && x > 0 && x < 1 && y > 0 && y < 1;
  });
}
