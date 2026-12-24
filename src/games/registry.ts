import type { GameDefinition } from '../core/game';
import { boxing } from './boxing';
import { dodgeball } from './dodgeball';
import { penalty } from './penalty';

/** Every game in the menu, in order. */
export const games: GameDefinition[] = [boxing, penalty, dodgeball];
