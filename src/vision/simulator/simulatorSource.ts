import type { PoseFrame, PoseSource, RawPose } from '../types';
import { VIEW, type SimulatedPlayer } from './simulatedPlayer';

const ASPECT = VIEW.width / VIEW.height;
/** After a longer pause than this, skip ahead instead of catching up. */
const MAX_CATCH_UP_MS = 1000;

/** The players' next frame, `stepMs` later. */
export function simulateFrame(players: SimulatedPlayer[], timeMs: number, stepMs: number): PoseFrame {
  const people: RawPose[] = players.map((player) => player.update(stepMs));
  return { timeMs, people, aspect: ASPECT };
}

/** Delivers simulated players at camera speed, in place of the webcam. */
export class SimulatorSource implements PoseSource {
  private readonly listeners: ((frame: PoseFrame) => void)[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly players: SimulatedPlayer[],
    private readonly fps = 30,
  ) {}

  async start(): Promise<void> {
    if (this.timer !== undefined) return;
    const step = 1000 / this.fps;
    let next = performance.now();
    // Even steps, however unevenly the timer fires, so a busy computer cannot
    // turn a clean punch into a jumpy one.
    this.timer = setInterval(() => {
      const now = performance.now();
      if (now - next > MAX_CATCH_UP_MS) next = now;
      for (; next <= now; next += step) {
        const frame = simulateFrame(this.players, next, step);
        for (const listener of this.listeners) listener(frame);
      }
    }, step / 2);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  onFrame(listener: (frame: PoseFrame) => void): void {
    this.listeners.push(listener);
  }
}
