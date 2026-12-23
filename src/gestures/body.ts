import { HANDS, type GestureEvent, type Hand, type Vec2 } from '../core/input';
import { length, type Vec3 } from '../core/vec';
import { clamp, type Signals } from './signals';
import { THRESHOLDS } from './thresholds';

/** Both hands held up by the face. A state, not an event. */
export class GuardDetector {
  active = false;
  private sinceMs: number | null = null;

  update({ arm, timeMs }: Signals): boolean {
    const { enter, exit, holdMs } = THRESHOLDS.guard;
    const limit = this.active ? exit : enter;
    const up = HANDS.every((hand) => {
      const { seen, reach, fromNose } = arm[hand];
      // Depth counts for half, because it is the least reliable direction.
      return seen && reach.y < 0.05 && Math.hypot(fromNose.x, fromNose.y, fromNose.z * 0.5) < limit;
    });
    if (!up) this.sinceMs = null;
    else this.sinceMs ??= timeMs;
    this.active = this.sinceMs !== null && (this.active || timeMs - this.sinceMs >= holdMs);
    return this.active;
  }
}

/** Moving the head and shoulders aside, or ducking. */
export class DodgeDetector {
  private current: 'left' | 'right' | 'down' | null = null;

  update({ nose, shoulders, timeMs }: Signals): GestureEvent | null {
    const { side, shoulderSide, down, release } = THRESHOLDS.dodge;
    const sideways = Math.abs(nose.x) / side;
    const drop = nose.y / down;
    if (this.current) {
      if (Math.max(sideways, drop) < release) this.current = null;
      return null;
    }
    const follows = shoulders.x * Math.sign(nose.x) > shoulderSide;
    if (drop >= 1 && drop >= sideways) this.current = 'down';
    else if (sideways >= 1 && follows) this.current = nose.x > 0 ? 'left' : 'right';
    return this.current && { type: 'dodge', timeMs, direction: this.current };
  }
}

/** -1..1, right and up positive. */
export function leanOf({ nose }: Signals): Vec2 {
  const { fullLean } = THRESHOLDS.dodge;
  return { x: clamp(-nose.x / fullLean, -1, 1), y: clamp(-nose.y / fullLean, -1, 1) };
}

/** A foot swung forwards. */
export class KickDetector {
  private state: 'ready' | 'swinging' | 'recovering' = 'ready';
  private sinceMs = 0;
  private peak = 0;

  constructor(private readonly foot: Hand) {}

  update(signals: Signals): GestureEvent | null {
    const T = THRESHOLDS.kick;
    const { seen, offset, speed } = signals.foot[this.foot];
    const { timeMs } = signals;
    if (!seen) {
      this.state = 'ready';
      return null;
    }
    if (this.state === 'recovering') {
      const home = length(offset) < T.releaseTravel;
      if (timeMs - this.sinceMs >= T.cooldownMs && home) this.state = 'ready';
      return null;
    }
    // The backswing is fast too, so only movement in front of the body counts.
    const forward = offset.z < -T.forward && length(offset) > T.travel;
    if (this.state === 'ready') {
      if (speed < T.startSpeed) return null;
      this.state = 'swinging';
      this.sinceMs = timeMs;
      this.peak = 0;
    }
    this.peak = Math.max(this.peak, speed);
    if (forward && speed < this.peak * T.endShare) {
      this.state = 'recovering';
      this.sinceMs = timeMs;
      return {
        type: 'kick',
        timeMs,
        foot: this.foot,
        aim: { x: clamp(-offset.x / T.aimSide, -1, 1), y: clamp(-offset.y / T.aimHeight, 0, 1) },
        power: clamp((this.peak - T.startSpeed) / (T.fullPowerSpeed - T.startSpeed), 0, 1),
      };
    }
    if (timeMs - this.sinceMs > T.maxMs) this.state = 'ready';
    return null;
  }
}

/** A goalkeeper's dive or quick reach. */
export class DiveDetector {
  private active = false;

  update(signals: Signals): GestureEvent | null {
    const T = THRESHOLDS.dive;
    const { arm, nose, hips, timeMs } = signals;
    const shift = Math.max(Math.abs(nose.x), Math.abs(hips.x));
    const reaching = HANDS.some((hand) => {
      const { seen, speed, reach } = arm[hand];
      return seen && speed > T.handSpeed && aside(reach) > T.handReach;
    });
    const stretched = HANDS.some((hand) => aside(arm[hand].reach) > T.handReach);
    if (this.active) {
      if (shift < T.release && !stretched) this.active = false;
      return null;
    }
    if (shift < T.shift && !reaching) return null;
    this.active = true;
    return { type: 'dive', timeMs, reach: diveReach(signals) };
  }
}

/** Reach sideways or up, ignoring reach towards the camera. */
const aside = ({ x, y }: Vec3): number => Math.hypot(x, Math.min(y, 0));

/** The furthest hand from the body's neutral place, -1..1. */
function diveReach({ arm, shoulders }: Signals): Vec2 {
  const { fullReachX, fullReachY } = THRESHOLDS.dive;
  const places = HANDS.map((hand) => ({
    x: arm[hand].reach.x + shoulders.x,
    y: arm[hand].reach.y + shoulders.y,
  }));
  const furthest = places.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a));
  return { x: clamp(-furthest.x / fullReachX, -1, 1), y: clamp(-furthest.y / fullReachY, -1, 1) };
}
