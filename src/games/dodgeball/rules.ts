import type { PlayerId, PlayerInput } from '../../core/input';

/** `left` and `right` are the player's own sides. `high` is a wide beam to duck under. */
export type Side = 'left' | 'right' | 'high';

export const DODGEBALL = {
  lives: 3,
  firstFlight: 1.9,
  fastestFlight: 0.95,
  firstGap: 2.2,
  shortestGap: 0.75,
  /** Seconds until the balls are fastest. */
  rampSeconds: 75,
  /** How far to lean or duck, out of 1. */
  lean: 0.4,
} as const;

export interface Ball {
  id: number;
  side: Side;
  /** 0 when thrown, 1 when it arrives. */
  progress: number;
  flight: number;
}

export interface Dodger {
  id: PlayerId;
  lives: number;
  dodged: number;
}

export type DodgeballEvent = { type: 'throw' } | { type: 'dodged' | 'hit'; player: PlayerId; side: Side };

/** The same balls fly at every player, so the game is fair. */
export class DodgeballRules {
  readonly balls: Ball[] = [];
  readonly dodgers: Dodger[];
  over = false;
  private events: DodgeballEvent[] = [];
  private time = 0;
  private wait = 1.5;
  private nextId = 0;

  constructor(
    players: PlayerId[],
    private readonly rng: () => number,
    private readonly delay: () => number = () => 0,
  ) {
    this.dodgers = players.map((id) => ({ id, lives: DODGEBALL.lives, dodged: 0 }));
  }

  /** Null for a draw, or when playing alone. */
  get winner(): PlayerId | null {
    const alive = this.dodgers.filter(({ lives }) => lives > 0);
    return this.dodgers.length === 2 && alive.length === 1 ? alive[0]!.id : null;
  }

  takeEvents(): DodgeballEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  step(dt: number, inputs: PlayerInput[]): void {
    if (this.over) return;
    this.time += dt;
    this.wait -= dt;
    const ramp = Math.min(1, this.time / DODGEBALL.rampSeconds);
    const mix = (from: number, to: number) => from + (to - from) * ramp;
    if (this.wait <= 0) {
      const side = (['left', 'right', 'high'] as const)[Math.floor(this.rng() * 3)]!;
      const flight = mix(DODGEBALL.firstFlight, DODGEBALL.fastestFlight) + this.delay();
      this.balls.push({ id: this.nextId++, side, progress: 0, flight });
      this.events.push({ type: 'throw' });
      this.wait = mix(DODGEBALL.firstGap, DODGEBALL.shortestGap);
    }
    for (const ball of this.balls) {
      ball.progress += dt / ball.flight;
      if (ball.progress < 1) continue;
      for (const dodger of this.dodgers) {
        const input = inputs.find(({ id }) => id === dodger.id);
        if (dodger.lives === 0 || !input) continue;
        const safe = avoids(ball.side, input.lean);
        if (safe) dodger.dodged++;
        else dodger.lives--;
        this.events.push({ type: safe ? 'dodged' : 'hit', player: dodger.id, side: ball.side });
      }
    }
    this.balls.splice(0, this.balls.length, ...this.balls.filter(({ progress }) => progress < 1));
    const alive = this.dodgers.filter(({ lives }) => lives > 0).length;
    this.over = alive < this.dodgers.length && (alive === 0 || this.dodgers.length === 2);
  }
}

/** Lean away from a ball at one side. Duck under a high one. */
export function avoids(side: Side, { x, y }: { x: number; y: number }): boolean {
  if (side === 'high') return y < -DODGEBALL.lean;
  return side === 'left' ? x > DODGEBALL.lean : x < -DODGEBALL.lean;
}
