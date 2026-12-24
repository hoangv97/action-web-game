import { stance } from './01-stance';
import { jab } from './02-jab';
import { cross } from './03-cross';
import { jabCross } from './04-jab-cross';
import { hooks } from './05-hooks';
import { uppercuts } from './06-uppercuts';
import { bodyShots } from './07-body-shots';
import { defence } from './08-defence';
import { combos } from './09-combos';
import { padWork } from './10-pad-work';
import { lowHigh } from './11-low-high';
import type { Lesson } from './lesson';

/** Every lesson in practice mode. To add one, write its file and add it here. */
export const lessons: Lesson[] = [
  stance,
  jab,
  cross,
  jabCross,
  hooks,
  uppercuts,
  bodyShots,
  defence,
  combos,
  padWork,
  lowHigh,
].sort((a, b) => a.order - b.order);
