/** Game rules always move in steps of this many seconds. */
export const STEP = 1 / 60;
/** After a longer pause than this, time is skipped instead of caught up. */
const MAX_CATCH_UP = 5;

/** Runs fixed steps, however unevenly pictures are drawn. */
export class FixedSteps {
  private spare = 0;

  /** Calls `step` as often as needed, and returns how far it is to the next one, 0..1. */
  advance(seconds: number, step: () => void): number {
    this.spare += Math.min(seconds, MAX_CATCH_UP);
    // The small allowance stops rounding from delaying a step by a whole picture.
    while (this.spare >= STEP - 1e-9) {
      this.spare -= STEP;
      step();
    }
    return Math.min(1, Math.max(0, this.spare / STEP));
  }

  reset(): void {
    this.spare = 0;
  }
}
