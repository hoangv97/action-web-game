import type { GestureEvent, PlayerInput } from '../../../core/input';
import { Puppet } from '../../../core/puppet';
import { attackMove, PUNCHES, readAttack, type Attack, type AttackId, type DodgeDirection, type PunchEvent } from './moves';

export type Level = 'easy' | 'medium' | 'hard';

interface Habits {
  /** Seconds of warning before each punch. */
  warning: number;
  /** Seconds between attacks. */
  rest: [number, number];
  /** Chance of holding a guard between attacks. */
  guard: number;
  /** Chance and speed of avoiding a punch it sees coming. */
  react: number;
  reaction: number;
  power: number;
  attacks: AttackId[][];
}

export const HABITS: Record<Level, Habits> = {
  easy: {
    warning: 1,
    rest: [1.8, 3],
    guard: 0.25,
    react: 0.12,
    reaction: 0.2,
    power: 0.2,
    attacks: [['jab'], ['jab'], ['cross'], ['hook-left']],
  },
  medium: {
    warning: 0.8,
    rest: [1.2, 2.2],
    guard: 0.45,
    react: 0.3,
    reaction: 0.18,
    power: 0.45,
    attacks: [['jab'], ['jab', 'cross'], ['cross'], ['hook-left'], ['hook-right'], ['jab-body'], ['uppercut-right']],
  },
  hard: {
    warning: 0.62,
    rest: [0.7, 1.5],
    guard: 0.6,
    react: 0.5,
    reaction: 0.14,
    power: 0.7,
    attacks: [
      ['jab', 'cross'],
      ['jab', 'cross', 'hook-left'],
      ['hook-right'],
      ['jab-body', 'uppercut-right'],
      ['cross-body'],
      ['uppercut-left'],
    ],
  },
};

/** Later punches of a combo come this quickly, in seconds. */
const FOLLOW_UP = 0.42;

/** A computer boxer. It makes the same input as a person, so the rules treat both alike. */
export class ComputerBoxer {
  readonly puppet = new Puppet(1, 'left');
  /** The punch it is about to throw. Shown to the player as a warning. */
  warning: { attack: Attack; left: number } | null = null;

  private readonly habits: Habits;
  private queue: Attack[] = [];
  private wait: number;
  private guarding = false;
  private dodgeLeft = 0;
  private seen: PunchEvent | null = null;
  private reaction: { left: number; guard: boolean; dodge: DodgeDirection | null } | null = null;

  constructor(
    level: Level,
    private readonly rng: () => number,
  ) {
    this.habits = HABITS[level];
    this.wait = 1.5;
  }

  /** `fighting` is false between rounds. */
  update(dt: number, incoming: PunchEvent | null, fighting: boolean): PlayerInput {
    const events: GestureEvent[] = [];
    if (!fighting) {
      this.queue = [];
      this.warning = null;
      this.guarding = false;
      this.wait = Math.max(this.wait, 1);
    } else {
      this.react(dt, incoming, events);
      this.attack(dt, events);
    }
    const { puppet } = this;
    puppet.guard = this.guarding && !this.warning;
    this.dodgeLeft -= dt;
    if (this.dodgeLeft <= 0) puppet.dodge = null;
    puppet.step(dt * 1000);
    return {
      id: 'p2',
      present: true,
      pose: puppet.bodyPose(),
      lead: puppet.lead,
      guard: puppet.guard,
      lean: puppet.lean,
      hands: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } },
      events,
    };
  }

  private react(dt: number, incoming: PunchEvent | null, events: GestureEvent[]): void {
    const { react, reaction } = this.habits;
    if (incoming && incoming !== this.seen) {
      this.seen = incoming;
      if (!this.reaction && this.rng() < react) {
        const { dodgedBy } = PUNCHES[incoming.punch];
        const dodge = this.rng() < 0.5 && incoming.target === 'head' ? dodgedBy[Math.floor(this.rng() * dodgedBy.length)]! : null;
        this.reaction = { left: reaction, guard: !dodge, dodge };
      }
    }
    if (!this.reaction) return;
    this.reaction.left -= dt;
    if (this.reaction.left > 0) return;
    const { guard, dodge } = this.reaction;
    this.reaction = null;
    if (guard) this.guarding = true;
    if (dodge) {
      this.puppet.dodge = dodge;
      this.dodgeLeft = 0.5;
      events.push({ type: 'dodge', timeMs: 0, direction: dodge });
    }
  }

  private attack(dt: number, events: GestureEvent[]): void {
    const { warning, rest, attacks, power, guard } = this.habits;
    if (this.warning) {
      this.warning.left -= dt;
      if (this.warning.left > 0) return;
      const { attack } = this.warning;
      this.puppet.perform(attackMove(attack), 0.12);
      events.push({ type: 'punch', timeMs: 0, ...attack, power: clamp01(power + (this.rng() - 0.5) * 0.3) });
      const next = this.queue.shift();
      this.warning = next ? { attack: next, left: FOLLOW_UP } : null;
      if (!next) {
        this.wait = rest[0] + this.rng() * (rest[1] - rest[0]);
        this.guarding = this.rng() < guard;
      }
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    const [first, ...others] = attacks[Math.floor(this.rng() * attacks.length)]!.map((id) => readAttack(id, this.puppet.lead));
    this.queue = others;
    this.warning = { attack: first!, left: warning };
  }
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
