import type { GestureEvent, Hand, PunchType } from '../../../core/input';
import type { PuppetMove, PuppetPunch } from '../../../core/puppet';

export type PunchEvent = Extract<GestureEvent, { type: 'punch' }>;
export type Target = 'head' | 'body';
export type DodgeDirection = 'left' | 'right' | 'down';

interface PunchStats {
  damage: number;
  stamina: number;
  /** Seconds before this hand is at full strength again. */
  recovery: number;
  /** Share of damage that gets through a guard. */
  throughGuard: number;
  dodgedBy: DodgeDirection[];
}

/** Every number about punches. A new type starts with a row here. */
export const PUNCHES: Record<PunchType, PunchStats> = {
  jab: { damage: 4, stamina: 4, recovery: 0.25, throughGuard: 0.25, dodgedBy: ['left', 'right', 'down'] },
  cross: { damage: 8, stamina: 8, recovery: 0.45, throughGuard: 0.25, dodgedBy: ['left', 'right', 'down'] },
  hook: { damage: 10, stamina: 11, recovery: 0.55, throughGuard: 0.6, dodgedBy: ['down'] },
  uppercut: { damage: 13, stamina: 15, recovery: 0.7, throughGuard: 0.25, dodgedBy: ['left', 'right'] },
  straight: { damage: 5, stamina: 6, recovery: 0.35, throughGuard: 0.25, dodgedBy: ['left', 'right', 'down'] },
};

export const BODY_SHOT = { damage: 0.7, staminaTaken: 8 } as const;

export type ComboStep = PunchType | 'body';
/** Longest first: the first match counts. */
export const COMBOS: { name: string; steps: ComboStep[]; bonus: number }[] = [
  { name: 'Jab, cross, hook', steps: ['jab', 'cross', 'hook'], bonus: 7 },
  { name: 'Body, uppercut', steps: ['body', 'uppercut'], bonus: 6 },
  { name: 'Jab, cross', steps: ['jab', 'cross'], bonus: 3 },
];
/** Seconds allowed between the punches of a combo. */
export const COMBO_GAP = 0.8;

export interface Defence {
  guard: boolean;
  dodging: DodgeDirection | null;
}

export type Outcome = 'hit' | 'blocked' | 'dodged';

/** What happens when a punch arrives. */
export function resolvePunch({ punch, target }: Pick<PunchEvent, 'punch' | 'target'>, defence: Defence): Outcome {
  const { dodgedBy } = PUNCHES[punch];
  // Ducking puts the body where the head was.
  const avoids = defence.dodging && dodgedBy.includes(defence.dodging) && !(defence.dodging === 'down' && target === 'body');
  if (avoids) return 'dodged';
  return defence.guard && target === 'head' ? 'blocked' : 'hit';
}

/** How long a dodge protects after it is seen, in seconds. */
export const DODGE_TIME = 0.55;

/** Turns input into a defence: a fresh dodge, or still leaning away. */
export class DefenceReader {
  private direction: DodgeDirection | null = null;
  private left = 0;

  update(dt: number, input: { guard: boolean; lean: { x: number; y: number }; events: GestureEvent[] }): Defence {
    this.left -= dt;
    for (const event of input.events) {
      if (event.type !== 'dodge') continue;
      this.direction = event.direction;
      this.left = DODGE_TIME;
    }
    const { x, y } = input.lean;
    const holding: DodgeDirection | null = y < -0.45 ? 'down' : x < -0.5 ? 'left' : x > 0.5 ? 'right' : null;
    return { guard: input.guard, dodging: holding ?? (this.left > 0 ? this.direction : null) };
  }
}

// Moves as lessons and computer boxers name them

export type PunchMove = 'jab' | 'cross' | `${'hook' | 'uppercut'}-${Hand}`;
export type AttackId = PunchMove | `${PunchMove}-body`;
export type MoveId = 'stance' | 'guard' | 'dodge-left' | 'dodge-right' | 'dodge-down' | AttackId;

export const PUNCH_MOVES: PunchMove[] = ['jab', 'cross', 'hook-left', 'hook-right', 'uppercut-left', 'uppercut-right'];
export const ATTACKS: AttackId[] = [...PUNCH_MOVES, ...PUNCH_MOVES.map((move) => `${move}-body` as const)];
export const MOVES: MoveId[] = ['stance', 'guard', 'dodge-left', 'dodge-right', 'dodge-down', ...ATTACKS];

export interface Attack {
  punch: PuppetPunch;
  hand: Hand;
  target: Target;
}

export function isAttack(move: MoveId): move is AttackId {
  return (ATTACKS as MoveId[]).includes(move);
}

export function readAttack(id: AttackId, lead: Hand): Attack {
  const parts = id.split('-');
  const punch = parts[0] as PuppetPunch;
  const rear: Hand = lead === 'left' ? 'right' : 'left';
  const hand = punch === 'jab' ? lead : punch === 'cross' ? rear : (parts[1] as Hand);
  return { punch, hand, target: parts.at(-1) === 'body' ? 'body' : 'head' };
}

export const attackMove = (attack: Attack): PuppetMove => ({ kind: 'punch', ...attack });

export function moveName(move: MoveId): string {
  const fixed: Partial<Record<MoveId, string>> = {
    stance: 'Stance',
    guard: 'Guard',
    'dodge-left': 'Lean left',
    'dodge-right': 'Lean right',
    'dodge-down': 'Duck',
  };
  if (fixed[move]) return fixed[move];
  const { punch, hand, target } = readAttack(move as AttackId, 'left');
  const name = punch === 'jab' || punch === 'cross' ? punch : `${hand} ${punch}`;
  return capital(target === 'body' ? `${name} to body` : name);
}

export function punchName({ hand, punch, target }: PunchEvent): string {
  const name = punch === 'jab' || punch === 'cross' ? punch : `${hand} ${punch}`;
  return capital(target === 'body' ? `${name} to body` : name);
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
