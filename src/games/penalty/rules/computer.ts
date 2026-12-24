import type { GestureEvent, PlayerInput } from '../../../core/input';
import { Puppet } from '../../../core/puppet';
import type { ShootoutRules } from './shootout';

export type Level = 'easy' | 'medium' | 'hard';

const HABITS: Record<Level, { readsShot: number; reaction: number; corner: number; power: [number, number] }> = {
  easy: { readsShot: 0.3, reaction: 0.5, corner: 0.5, power: [0.1, 0.4] },
  medium: { readsShot: 0.5, reaction: 0.4, corner: 0.75, power: [0.3, 0.6] },
  hard: { readsShot: 0.7, reaction: 0.3, corner: 0.9, power: [0.5, 0.8] },
};

const KICK_AFTER: [number, number] = [1.2, 3];
/** The kick animation starts this long before the ball leaves, in seconds. */
const RUN_UP = 0.38;

/** Plays the kicker or the keeper, whichever P2 is. */
export class ComputerFootballer {
  readonly puppet = new Puppet(1, 'left');
  private plan: { at: number; aim: number; height: number; started: boolean } | null = null;
  private diveAt: { at: number; x: number; y: number } | null = null;
  private standLeft = 0;

  constructor(
    private readonly level: Level,
    private readonly rng: () => number,
  ) {
    this.puppet.rest = 'relaxed';
  }

  update(dt: number, rules: ShootoutRules): PlayerInput {
    const events: GestureEvent[] = [];
    const kicking = rules.kicker === 'p2';
    this.puppet.rest = kicking ? 'relaxed' : 'keeper';
    if (kicking) this.kick(dt, rules, events);
    else this.keep(dt, rules, events);
    this.puppet.step(dt * 1000);
    const { puppet } = this;
    return {
      id: 'p2',
      present: true,
      pose: puppet.bodyPose(),
      lead: puppet.lead,
      guard: false,
      lean: puppet.lean,
      hands: { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } },
      events,
    };
  }

  private kick(dt: number, { phase }: ShootoutRules, events: GestureEvent[]): void {
    this.diveAt = null;
    this.puppet.dodge = null;
    if (phase !== 'aiming') {
      this.plan = null;
      return;
    }
    const { corner, power } = HABITS[this.level];
    this.plan ??= {
      at: KICK_AFTER[0] + this.rng() * (KICK_AFTER[1] - KICK_AFTER[0]),
      aim: (this.rng() < 0.5 ? -1 : 1) * corner * (0.6 + 0.4 * this.rng()),
      height: this.rng() * 0.9,
      started: false,
    };
    const { plan } = this;
    plan.at -= dt;
    if (!plan.started && plan.at <= RUN_UP) {
      plan.started = true;
      this.puppet.perform({ kind: 'kick', foot: 'right', aimX: -plan.aim });
    }
    if (plan.at > 0) return;
    events.push({
      type: 'kick',
      timeMs: 0,
      foot: 'right',
      aim: { x: plan.aim, y: plan.height },
      power: power[0] + this.rng() * (power[1] - power[0]),
    });
    this.plan = null;
  }

  private keep(dt: number, rules: ShootoutRules, events: GestureEvent[]): void {
    const { shot, phase, dive } = rules;
    if (phase !== 'flight') {
      this.diveAt = null;
      this.standLeft -= dt;
      if (this.standLeft <= 0) this.puppet.dodge = null;
      return;
    }
    if (dive) return;
    if (!this.diveAt) {
      const { readsShot, reaction } = HABITS[this.level];
      const reads = this.rng() < readsShot;
      const { x, y } = shot!.target;
      this.diveAt = {
        at: reaction,
        x: reads ? x / 4.4 : (this.rng() - 0.5) * 1.6,
        y: reads ? (y - 1.25) / 1.5 : this.rng() - 0.6,
      };
    }
    this.diveAt.at -= dt;
    if (this.diveAt.at > 0) return;
    const { x, y } = this.diveAt;
    this.puppet.dodge = x < 0 ? 'left' : 'right';
    this.standLeft = 1.5;
    events.push({ type: 'dive', timeMs: 0, reach: { x, y } });
  }
}
