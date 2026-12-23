import type { PlayerId } from '../core/input';
import type { Cue, MoveKind } from '../vision/recording';
import { CUE_GAP_MS } from './trial';

/** Time to read the first instruction, and extra time when the move changes. */
const LEAD_IN_MS = 4000;

export interface Prompt {
  player: PlayerId;
  move: MoveKind;
  /** False while the player should get ready. */
  go: boolean;
  done: number;
  total: number;
}

/** Works out what to ask for at each moment, from the times of the frames. */
export class TrialRunner {
  readonly cues: Cue[] = [];
  private nextMs: number;

  constructor(
    private readonly plan: Omit<Cue, 'timeMs'>[],
    startMs: number,
  ) {
    this.nextMs = startMs + LEAD_IN_MS;
  }

  /** Null when the trial is over. */
  update(timeMs: number): Prompt | null {
    const { plan, cues } = this;
    if (timeMs >= this.nextMs) {
      const step = plan[cues.length];
      if (!step) return null;
      cues.push({ ...step, timeMs });
      const after = plan[cues.length];
      this.nextMs = timeMs + CUE_GAP_MS + (after && after.move !== step.move ? LEAD_IN_MS : 0);
    }
    const total = plan.length;
    const current = cues.at(-1);
    if (current && timeMs - current.timeMs < CUE_GAP_MS) {
      return { player: current.player, move: current.move, go: true, done: cues.length, total };
    }
    const next = plan[cues.length];
    return next ? { ...next, go: false, done: cues.length, total } : null;
  }
}
