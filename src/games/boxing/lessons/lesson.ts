import type { AttackId, MoveId } from '../rules/moves';

export interface Lesson {
  /** Unique and permanent: saved stars use it. */
  id: string;
  title: string;
  summary: string;
  /** Position in the list. */
  order: number;
  steps: LessonStep[];
}

export type LessonStep =
  /** The coach shows a move. */
  | { kind: 'demo'; move: MoveId; text: string }
  /** The player copies, at their own pace. */
  | { kind: 'repeat'; sequence: MoveId[]; reps: number; tip: string }
  /** Hold `stance` or `guard`. */
  | { kind: 'hold'; move: MoveId; seconds: number }
  /** The coach attacks. Any defence that works in a match counts. */
  | { kind: 'react'; attacks: AttackId[]; reps: number }
  /** Random calls against the clock. */
  | { kind: 'timed'; pool: MoveId[][]; seconds: number; paceMs: number };
