import type { GestureEvent, Hand, PunchType } from '../core/input';
import { length } from '../core/vec';
import { clamp, ramp, sideOf, type ArmSignal, type Signals } from './signals';
import { THRESHOLDS } from './thresholds';

type Shape = 'straight' | 'hook' | 'uppercut';
export type PunchScores = Record<Shape, number>;

export interface PunchDecision {
  hand: Hand;
  punch: PunchType | null;
  scores: PunchScores;
  reason: string;
}

interface PathPoint {
  timeMs: number;
  arm: ArmSignal;
  /** Wrist height below the shoulder's neutral height, in arm lengths. */
  depth: number;
}

type State =
  | { name: 'ready' }
  | { name: 'striking'; startMs: number; movingMs: number; peak: number; best: PunchScores; end: Record<Shape, PathPoint> }
  | { name: 'recovering'; sinceMs: number };

const T = THRESHOLDS.punch;

/** Finds punches from one hand and names their type. */
export class PunchDetector {
  /** The latest decision, for the debug panel. */
  lastDecision: PunchDecision | null = null;
  private state: State = { name: 'ready' };
  private path: PathPoint[] = [];

  constructor(private readonly hand: Hand) {}

  update(signals: Signals): GestureEvent | null {
    const arm = signals.arm[this.hand];
    if (!arm.seen) {
      this.state = { name: 'ready' };
      this.path = [];
      return null;
    }
    // A crouch lowers the target, so add how far the shoulders have dropped.
    const point = { timeMs: signals.timeMs, arm, depth: arm.reach.y + Math.max(0, signals.shoulders.y) };
    this.path.push(point);

    if (this.state.name === 'recovering') {
      const rested = signals.timeMs - this.state.sinceMs >= T.cooldownMs;
      if (rested && arm.speed < T.releaseSpeed) this.state = { name: 'ready' };
    }
    if (this.state.name === 'ready') {
      this.path = this.path.filter(({ timeMs }) => signals.timeMs - timeMs <= T.lookBackMs);
      if (arm.speed < T.startSpeed) return null;
      this.state = {
        name: 'striking',
        startMs: signals.timeMs,
        movingMs: signals.timeMs,
        peak: 0,
        best: { straight: 0, hook: 0, uppercut: 0 },
        end: { straight: point, hook: point, uppercut: point },
      };
    }
    return this.state.name === 'striking' ? this.strike(this.state, point, signals) : null;
  }

  private strike(
    state: State & { name: 'striking' },
    point: PathPoint,
    signals: Signals,
  ): GestureEvent | null {
    const { arm, timeMs } = point;
    state.peak = Math.max(state.peak, arm.speed);
    if (arm.speed >= T.releaseSpeed) state.movingMs = timeMs;

    const scores = scoreShapes(this.path, this.hand);
    // Both hands rising together is a guard going up.
    if (this.bothRising(signals)) scores.uppercut = 0;
    let improving = false;
    for (const shape of ['straight', 'hook', 'uppercut'] as const) {
      if (scores[shape] > state.best[shape]) {
        state.best[shape] = scores[shape];
        state.end[shape] = point;
        improving ||= scores[shape] < 1;
      }
    }

    const ranked = (Object.entries(state.best) as [Shape, number][]).sort((a, b) => b[1] - a[1]);
    const [shape, score] = ranked[0]!;
    const lead = score - ranked[1]![1];
    const slowing = arm.speed < state.peak * T.endShare;
    // The hand also slows for a moment as a wind-up turns into the strike.
    const ended = timeMs - state.startMs >= T.maxMs || timeMs - state.movingMs >= T.restMs;

    if (score >= T.minScore && ((slowing && !improving) || ended)) {
      const clear = lead >= T.minLead;
      const punch = !clear ? 'straight' : shape !== 'straight' ? shape : this.hand === signals.lead ? 'jab' : 'cross';
      return this.fire(state, state.end[shape], punch, clear ? `${shape} path` : 'two types too close');
    }
    if (ended) {
      const gained = length(arm.reach) - Math.min(...this.path.map((p) => length(p.arm.reach)));
      if (gained >= T.fallbackReach) return this.fire(state, point, 'straight', 'no type fits');
      this.lastDecision = { hand: this.hand, punch: null, scores: state.best, reason: 'not a punch' };
      this.state = { name: 'ready' };
      this.path = [];
    }
    return null;
  }

  private fire(
    state: State & { name: 'striking' },
    end: PathPoint,
    punch: PunchType,
    reason: string,
  ): GestureEvent {
    const { timeMs } = this.path.at(-1)!;
    this.lastDecision = { hand: this.hand, punch, scores: state.best, reason };
    this.state = { name: 'recovering', sinceMs: timeMs };
    this.path = [];
    return {
      type: 'punch',
      timeMs,
      hand: this.hand,
      punch,
      target: end.depth > T.bodyDepth ? 'body' : 'head',
      power: clamp((state.peak - T.startSpeed) / (T.fullPowerSpeed - T.startSpeed), 0, 1),
    };
  }

  private readonly otherHeights: { timeMs: number; y: number }[] = [];

  private bothRising(signals: Signals): boolean {
    const other = signals.arm[this.hand === 'left' ? 'right' : 'left'];
    this.otherHeights.push({ timeMs: signals.timeMs, y: other.reach.y });
    while (signals.timeMs - this.otherHeights[0]!.timeMs > T.maxMs) this.otherHeights.shift();
    return Math.max(...this.otherHeights.map(({ y }) => y)) - other.reach.y > 0.3;
  }
}

/** How well the path so far fits each kind of punch, 0..1. */
export function scoreShapes(path: PathPoint[], hand: Hand): PunchScores {
  const now = path.at(-1)!.arm;
  const s = sideOf(hand);
  const outward = path.map(({ arm }) => arm.reach.x * s);
  const inward = Math.max(...outward) - now.reach.x * s;
  const heights = path.map(({ arm }) => arm.reach.y);
  const lowest = Math.max(...heights);
  const rise = lowest - now.reach.y;
  const gained = length(now.reach) - Math.min(...path.map(({ arm }) => length(arm.reach)));

  const bent = ramp(now.elbow, 145, 125);
  return {
    straight: ramp(now.elbow, 120, 145) * ramp(gained, 0.12, 0.32),
    hook: bent * ramp(inward, 0.3, 0.6) * ramp(rise / Math.max(inward, 0.01), 1.4, 0.7),
    uppercut: bent * ramp(rise, 0.15, 0.4) * ramp(lowest, 0.35, 0.55) * ramp(inward / Math.max(rise, 0.01), 1.4, 0.7),
  };
}
