import { HANDS, PLAYER_IDS, type Hand, type PlayerId, type PlayerInput } from '../../../core/input';
import {
  BODY_SHOT,
  COMBO_GAP,
  COMBOS,
  DefenceReader,
  PUNCHES,
  resolvePunch,
  type ComboStep,
  type Defence,
  type Outcome,
  type PunchEvent,
} from './moves';

export const MATCH = {
  rounds: 3,
  roundSeconds: 60,
  restSeconds: 20,
  health: 100,
  stamina: 100,
  /** Per second. */
  recovery: 12,
  guardRecovery: 20,
  /** Seconds after a punch before stamina recovers. */
  recoveryPause: 0.5,
  /** Seconds between a punch being thrown and arriving. */
  travel: 0.28,
} as const;

export interface Fighter {
  id: PlayerId;
  health: number;
  stamina: number;
  /** Total damage dealt. Decides a match without a knockout. */
  dealt: number;
  landed: number;
  thrown: number;
  defence: Defence;
}

export type MatchEvent =
  | { type: 'throw'; by: PlayerId; punch: PunchEvent }
  | { type: 'arrive'; by: PlayerId; to: PlayerId; punch: PunchEvent; outcome: Outcome; damage: number }
  | { type: 'combo'; by: PlayerId; name: string; bonus: number }
  | { type: 'bell'; phase: MatchPhase; round: number }
  | { type: 'knockout'; winner: PlayerId };

export type MatchPhase = 'fighting' | 'resting' | 'over';

interface Flying {
  by: PlayerId;
  punch: PunchEvent;
  strength: number;
  left: number;
}

interface Corner extends Fighter {
  reader: DefenceReader;
  sincePunch: number;
  recovering: Record<Hand, number>;
  chain: { step: ComboStep; at: number }[];
}

const other = (id: PlayerId): PlayerId => (id === 'p1' ? 'p2' : 'p1');

/** The rules of a boxing match. Knows nothing about people, computers or pictures. */
export class MatchRules {
  phase: MatchPhase = 'fighting';
  round = 1;
  clock: number = MATCH.roundSeconds;
  winner: PlayerId | 'draw' | null = null;
  private readonly corners: Record<PlayerId, Corner> = { p1: newCorner('p1'), p2: newCorner('p2') };
  private flying: Flying[] = [];
  private events: MatchEvent[] = [];
  private time = 0;

  /** `delay` is how late each player's movement is seen, in seconds. Defenders get that much longer. */
  constructor(private readonly delay: (defender: PlayerId) => number = () => 0) {}

  get fighters(): Record<PlayerId, Readonly<Fighter>> {
    return this.corners;
  }

  /** Everything that happened since the last call. */
  takeEvents(): MatchEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  /** Punches on their way to a fighter, which is all a computer may react to. */
  incoming(to: PlayerId): PunchEvent | null {
    return this.flying.find(({ by }) => by !== to)?.punch ?? null;
  }

  step(dt: number, inputs: PlayerInput[]): void {
    if (this.phase === 'over') return;
    this.time += dt;
    this.clock -= dt;
    for (const input of inputs) {
      const corner = this.corners[input.id];
      corner.defence = corner.reader.update(dt, input);
      this.recover(corner, dt);
      if (this.phase !== 'fighting') continue;
      for (const event of input.events) if (event.type === 'punch') this.throwPunch(corner, event);
    }
    if (this.phase === 'fighting') this.land(dt);
    if (this.clock <= 0 && !this.isOver()) this.nextPhase();
  }

  private isOver(): boolean {
    return this.phase === 'over';
  }

  private recover(corner: Corner, dt: number): void {
    corner.sincePunch += dt;
    for (const hand of HANDS) corner.recovering[hand] -= dt;
    if (corner.sincePunch < MATCH.recoveryPause) return;
    const rate = this.phase === 'resting' ? 30 : corner.defence.guard ? MATCH.guardRecovery : MATCH.recovery;
    corner.stamina = Math.min(MATCH.stamina, corner.stamina + rate * dt);
  }

  private throwPunch(corner: Corner, punch: PunchEvent): void {
    const { stamina, recovery } = PUNCHES[punch.punch];
    // A tired or rushed punch still counts, at half strength.
    const strength = corner.stamina < stamina || corner.recovering[punch.hand] > 0 ? 0.5 : 1;
    corner.stamina = Math.max(0, corner.stamina - stamina);
    corner.sincePunch = 0;
    corner.recovering[punch.hand] = recovery;
    corner.thrown++;
    this.flying.push({ by: corner.id, punch, strength, left: MATCH.travel + this.delay(other(corner.id)) });
    this.events.push({ type: 'throw', by: corner.id, punch });
  }

  private land(dt: number): void {
    for (const item of this.flying) item.left -= dt;
    const arrived = this.flying.filter(({ left }) => left <= 0);
    this.flying = this.flying.filter(({ left }) => left > 0);
    for (const { by, punch, strength } of arrived) {
      if (this.isOver()) return;
      const attacker = this.corners[by];
      const defender = this.corners[other(by)];
      const outcome = resolvePunch(punch, defender.defence);
      const { damage: base, throughGuard } = PUNCHES[punch.punch];
      let damage = 0;
      if (outcome !== 'dodged') {
        damage = base * (0.7 + 0.6 * punch.power) * strength;
        if (punch.target === 'body') {
          damage *= BODY_SHOT.damage;
          defender.stamina = Math.max(0, defender.stamina - BODY_SHOT.staminaTaken);
        }
        if (outcome === 'blocked') damage *= throughGuard;
      }
      this.events.push({ type: 'arrive', by, to: defender.id, punch, outcome, damage });
      if (outcome === 'hit') {
        attacker.landed++;
        damage += this.combo(attacker, punch);
      } else {
        attacker.chain = [];
      }
      attacker.dealt += Math.min(damage, defender.health);
      defender.health = Math.max(0, defender.health - damage);
      if (defender.health === 0) {
        this.events.push({ type: 'knockout', winner: by });
        this.end(by);
      }
    }
  }

  /** Adds a landed punch to the chain, and returns any bonus. */
  private combo(attacker: Corner, punch: PunchEvent): number {
    const last = attacker.chain.at(-1);
    if (last && this.time - last.at > COMBO_GAP) attacker.chain = [];
    attacker.chain.push({ step: punch.target === 'body' ? 'body' : punch.punch, at: this.time });
    const steps = attacker.chain.map(({ step }) => step);
    const combo = COMBOS.find(({ steps: wanted }) => wanted.every((step, i) => steps[steps.length - wanted.length + i] === step));
    if (!combo) return 0;
    this.events.push({ type: 'combo', by: attacker.id, name: combo.name, bonus: combo.bonus });
    return combo.bonus;
  }

  private nextPhase(): void {
    this.flying = [];
    if (this.phase === 'resting') {
      this.phase = 'fighting';
      this.round++;
      this.clock = MATCH.roundSeconds;
    } else if (this.round < MATCH.rounds) {
      this.phase = 'resting';
      this.clock = MATCH.restSeconds;
    } else {
      const [a, b] = PLAYER_IDS.map((id) => this.corners[id].dealt) as [number, number];
      this.end(Math.abs(a - b) < 0.5 ? 'draw' : a > b ? 'p1' : 'p2');
      return;
    }
    this.events.push({ type: 'bell', phase: this.phase, round: this.round });
  }

  private end(winner: PlayerId | 'draw'): void {
    this.phase = 'over';
    this.winner = winner;
    this.clock = Math.max(0, this.clock);
    this.events.push({ type: 'bell', phase: 'over', round: this.round });
  }
}

function newCorner(id: PlayerId): Corner {
  return {
    id,
    health: MATCH.health,
    stamina: MATCH.stamina,
    dealt: 0,
    landed: 0,
    thrown: 0,
    defence: { guard: false, dodging: null },
    reader: new DefenceReader(),
    sincePunch: 10,
    recovering: { left: 0, right: 0 },
    chain: [],
  };
}
