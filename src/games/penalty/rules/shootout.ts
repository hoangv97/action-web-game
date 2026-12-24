import { PLAYER_IDS, type GestureEvent, type PlayerId, type PlayerInput, type Vec2 } from '../../../core/input';

/** Metres. The middle of the goal line is x = 0, y = 0. */
export const GOAL = { half: 3.66, height: 2.44, distance: 11 } as const;

export const SHOOTOUT = {
  kicksEach: 5,
  rolesSeconds: 2.4,
  /** The whistle comes after a random wait in this range. */
  whistle: [0.8, 1.8],
  kickWithin: 8,
  flightSeconds: 0.9,
  outcomeSeconds: 2.6,
  retakeSeconds: 1.6,
  /** How far a keeper's hands stop the ball, for a weak and a powerful shot. */
  reach: { weak: 0.95, strong: 0.65 },
  /** How far a powerful shot can stray. */
  spread: { weak: 0.12, strong: 0.75 },
  postWidth: 0.12,
  /** Seconds for a dive to reach its place. */
  diveSeconds: 0.4,
  /** The dive still follows the hands for this long. */
  diveSteer: 0.35,
} as const;

export type KickResult = 'goal' | 'save' | 'post' | 'miss' | 'late';
export type ShootoutPhase = 'roles' | 'waiting' | 'aiming' | 'flight' | 'outcome' | 'retake' | 'over';

export type ShootoutEvent =
  | { type: 'roles'; kicker: PlayerId; keeper: PlayerId }
  | { type: 'whistle' }
  | { type: 'early' }
  | { type: 'kick'; kicker: PlayerId; foot: 'left' | 'right'; aim: number; power: number }
  | { type: 'dive'; keeper: PlayerId }
  | { type: 'outcome'; result: KickResult; kicker: PlayerId; keeper: PlayerId };

export interface Shot {
  /** Where the ball crosses the line. */
  target: Vec2;
  power: number;
  result: KickResult;
  /** 0 at the kick, 1 at the line. */
  progress: number;
}

const other = (id: PlayerId): PlayerId => (id === 'p1' ? 'p2' : 'p1');
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The rules of a penalty shootout. Knows nothing about people, computers or pictures. */
export class ShootoutRules {
  phase: ShootoutPhase = 'roles';
  kicker: PlayerId = 'p1';
  shot: Shot | null = null;
  winner: PlayerId | null = null;
  readonly kicks: Record<PlayerId, KickResult[]> = { p1: [], p2: [] };
  /** Where the keeper's hands are going, and how far along they are. */
  dive: { to: Vec2; progress: number; age: number } | null = null;

  private left: number = SHOOTOUT.rolesSeconds;
  private events: ShootoutEvent[] = [];

  constructor(
    private readonly rng: () => number,
    /** Seconds between the keeper's movement and the game knowing. */
    private readonly delay: (keeper: PlayerId) => number = () => 0,
  ) {
    this.announceRoles();
  }

  get keeper(): PlayerId {
    return other(this.kicker);
  }

  get secondsLeft(): number {
    return Math.max(0, this.left);
  }

  goals(id: PlayerId): number {
    return this.kicks[id].filter((result) => result === 'goal').length;
  }

  get suddenDeath(): boolean {
    return PLAYER_IDS.every((id) => this.kicks[id].length >= SHOOTOUT.kicksEach);
  }

  takeEvents(): ShootoutEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  step(dt: number, inputs: PlayerInput[]): void {
    if (this.phase === 'over') return;
    this.left -= dt;
    const kick = find(inputs, this.kicker, 'kick');
    this.moveKeeper(dt, inputs);

    switch (this.phase) {
      case 'roles':
      case 'retake':
        if (this.left <= 0) this.enter('waiting', mix(SHOOTOUT.whistle[0], SHOOTOUT.whistle[1], this.rng()));
        break;
      case 'waiting':
        if (kick) {
          this.dive = null;
          this.events.push({ type: 'early' });
          this.enter('retake', SHOOTOUT.retakeSeconds);
        } else if (this.left <= 0) {
          this.events.push({ type: 'whistle' });
          this.enter('aiming', SHOOTOUT.kickWithin);
        }
        break;
      case 'aiming':
        if (kick) this.shoot(kick);
        else if (this.left <= 0) this.settle('late');
        break;
      case 'flight': {
        const shot = this.shot!;
        shot.progress = clamp(1 - this.left / this.flightTime(), 0, 1);
        if (this.left <= 0) {
          if (shot.result === 'goal' && this.saves(shot)) shot.result = 'save';
          this.settle(shot.result);
        }
        break;
      }
      case 'outcome':
        if (this.left <= 0) this.next();
        break;
    }
  }

  /** Where the keeper's hands are now. */
  keeperHands(): Vec2 {
    const middle = { x: 0, y: 1.2 };
    if (!this.dive) return middle;
    const { to, progress } = this.dive;
    return { x: mix(middle.x, to.x, progress), y: mix(middle.y, to.y, progress) };
  }

  private flightTime(): number {
    return SHOOTOUT.flightSeconds + this.delay(this.keeper);
  }

  private enter(phase: ShootoutPhase, seconds: number): void {
    this.phase = phase;
    this.left = seconds;
  }

  private announceRoles(): void {
    this.events.push({ type: 'roles', kicker: this.kicker, keeper: this.keeper });
  }

  private shoot({ aim, power, foot }: Extract<GestureEvent, { type: 'kick' }>): void {
    const spread = mix(SHOOTOUT.spread.weak, SHOOTOUT.spread.strong, power ** 2);
    const stray = () => (this.rng() + this.rng() - 1) * spread;
    const target = {
      x: aim.x * (GOAL.half - 0.35) + stray(),
      // A full swing aims just under the bar, so power decides whether it goes over.
      y: Math.max(0.12, 0.3 + aim.y * (GOAL.height - 0.55) + stray() * 0.7),
    };
    this.shot = { target, power, result: whereItGoes(target), progress: 0 };
    this.events.push({ type: 'kick', kicker: this.kicker, foot, aim: aim.x, power });
    this.enter('flight', this.flightTime());
  }

  /** One dive per kick. Diving before the kick is a guess that cannot be taken back. */
  private moveKeeper(dt: number, inputs: PlayerInput[]): void {
    if (this.phase !== 'aiming' && this.phase !== 'flight') return;
    const keeper = inputs.find(({ id }) => id === this.keeper);
    if (this.dive) {
      this.dive.age += dt;
      this.dive.progress = Math.min(1, this.dive.progress + dt / SHOOTOUT.diveSeconds);
      if (keeper && this.dive.age < SHOOTOUT.diveSteer) this.dive.to = further(this.dive.to, handsInGoal(keeper));
      return;
    }
    const event = keeper?.events.find(({ type }) => type === 'dive');
    if (event?.type !== 'dive') return;
    this.dive = { to: reachInGoal(event.reach), progress: 0, age: 0 };
    this.events.push({ type: 'dive', keeper: this.keeper });
  }

  private saves({ target, power }: Shot): boolean {
    const hands = this.keeperHands();
    const reach = mix(SHOOTOUT.reach.weak, SHOOTOUT.reach.strong, power);
    // The body stretches from the feet to the hands, so check the whole line.
    const feet = { x: hands.x * 0.35, y: 0.4 };
    return distanceToLine(target, feet, hands) < reach;
  }

  private settle(result: KickResult): void {
    this.kicks[this.kicker].push(result);
    this.events.push({ type: 'outcome', result, kicker: this.kicker, keeper: this.keeper });
    this.enter('outcome', SHOOTOUT.outcomeSeconds);
  }

  private next(): void {
    this.winner = decide(this.kicks);
    if (this.winner) {
      this.phase = 'over';
      return;
    }
    this.kicker = other(this.kicker);
    this.shot = null;
    this.dive = null;
    this.enter('roles', SHOOTOUT.rolesSeconds);
    this.announceRoles();
  }
}

function find<T extends GestureEvent['type']>(inputs: PlayerInput[], id: PlayerId, type: T) {
  const event = inputs.find((input) => input.id === id)?.events.find((item) => item.type === type);
  return event as Extract<GestureEvent, { type: T }> | undefined;
}

function whereItGoes({ x, y }: Vec2): KickResult {
  const side = Math.abs(x);
  const { half, height } = GOAL;
  const w = SHOOTOUT.postWidth;
  if (side > half + w || y > height + w) return 'miss';
  return side > half - w || y > height - w ? 'post' : 'goal';
}

/** -1..1 from the dive gesture, to metres in the goal. */
const reachInGoal = ({ x, y }: Vec2): Vec2 => ({
  x: clamp(x * 1.35, -1, 1) * (GOAL.half - 0.4),
  y: clamp(1.25 + y * 1.5, 0.3, GOAL.height - 0.1),
});

function handsInGoal({ hands, lean }: PlayerInput): Vec2 {
  const places = [hands.left, hands.right].map((hand) => ({ x: (hand.x + lean.x * 0.7) / 2.2, y: (hand.y + Math.min(0, lean.y)) / 1.6 }));
  return reachInGoal(places.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a)));
}

const further = (a: Vec2, b: Vec2): Vec2 => (Math.abs(b.x) > Math.abs(a.x) && a.x * b.x >= 0 ? b : a);

function distanceToLine(point: Vec2, from: Vec2, to: Vec2): number {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const along = clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(point.x - from.x - dx * along, point.y - from.y - dy * along);
}

/** The winner, as soon as the other player cannot catch up. */
export function decide(kicks: Record<PlayerId, KickResult[]>): PlayerId | null {
  const goals = (id: PlayerId) => kicks[id].filter((result) => result === 'goal').length;
  const [taken1, taken2] = [kicks.p1.length, kicks.p2.length];
  const [goals1, goals2] = [goals('p1'), goals('p2')];
  if (Math.min(taken1, taken2) >= SHOOTOUT.kicksEach) {
    if (taken1 !== taken2 || goals1 === goals2) return null;
    return goals1 > goals2 ? 'p1' : 'p2';
  }
  const left = (taken: number) => Math.max(0, SHOOTOUT.kicksEach - taken);
  if (goals1 > goals2 + left(taken2)) return 'p1';
  if (goals2 > goals1 + left(taken1)) return 'p2';
  return null;
}
