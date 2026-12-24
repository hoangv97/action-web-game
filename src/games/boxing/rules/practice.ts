import type { GestureEvent, Hand, PlayerId, PlayerInput } from '../../../core/input';
import type { Lesson, LessonStep } from '../lessons/lesson';
import { DefenceReader, isAttack, moveName, readAttack, resolvePunch, type Attack, type AttackId, type MoveId, type PunchEvent } from './moves';

export const PRACTICE = {
  demoSeconds: 4,
  /** How long a player who has finished waits for the other. */
  waitForOther: 10,
  /** Longest time for one own-pace step, so a move the camera cannot see never blocks a lesson. */
  stepLimit: 90,
  /** Seconds of warning before the coach attacks. */
  attackWarning: 1.2,
  attackGap: 1.3,
  attackTravel: 0.28,
  betweenSteps: 1.2,
  /** Share of correct moves for two and three stars. */
  twoStars: 0.7,
  threeStars: 0.9,
} as const;

export interface Pupil {
  id: PlayerId;
  correct: number;
  wrong: number;
  /** Moves done in the current step, out of `wanted`. */
  done: number;
  wanted: number;
  /** Place in the current sequence. */
  place: number;
  finished: boolean;
}

export type PracticeEvent =
  | { type: 'step'; step: LessonStep }
  | { type: 'demo'; move: MoveId }
  | { type: 'right'; player: PlayerId; move: MoveId; event: PunchEvent | null }
  | { type: 'wrong'; player: PlayerId; tip: string; event: PunchEvent | null }
  | { type: 'call'; sequence: MoveId[] }
  | { type: 'coach-attack'; attack: Attack }
  | { type: 'finished' };

interface Seat extends Pupil {
  lead: Hand;
  reader: DefenceReader;
  held: number;
  guardWas: boolean;
}

/** Runs one lesson for one or two pupils. */
export class PracticeRules {
  stepIndex = 0;
  over = false;
  /** The moves being asked for now. */
  sequence: MoveId[] = [];
  /** The coach's next attack, and the seconds until it is thrown. */
  attack: { attack: Attack; left: number } | null = null;
  /** Seconds left in a timed step. */
  clock: number | null = null;

  private readonly seats: Seat[];
  private events: PracticeEvent[] = [];
  private age = 0;
  private pause = 0;
  private sinceFirst = 0;
  private attacksThrown = 0;
  private flying: { attack: Attack; left: number } | null = null;
  private callLeft = 0;

  constructor(
    readonly lesson: Lesson,
    players: PlayerId[],
    private readonly rng: () => number,
    /** Seconds between a movement and the game knowing. */
    private readonly delay: () => number = () => 0,
  ) {
    this.seats = players.map((id) => ({
      id,
      correct: 0,
      wrong: 0,
      done: 0,
      wanted: 0,
      place: 0,
      finished: false,
      lead: 'left',
      reader: new DefenceReader(),
      held: 0,
      guardWas: false,
    }));
    this.begin();
  }

  get pupils(): readonly Readonly<Pupil>[] {
    return this.seats;
  }

  get step(): LessonStep {
    return this.lesson.steps[this.stepIndex]!;
  }

  takeEvents(): PracticeEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  stars(id: PlayerId): number {
    const seat = this.seats.find((item) => item.id === id)!;
    const total = seat.correct + seat.wrong;
    const share = total ? seat.correct / total : 1;
    return share >= PRACTICE.threeStars ? 3 : share >= PRACTICE.twoStars ? 2 : 1;
  }

  update(dt: number, inputs: PlayerInput[]): void {
    if (this.over) return;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) this.begin();
      return;
    }
    this.age += dt;
    const { step } = this;
    for (const seat of this.seats) {
      const input = inputs.find(({ id }) => id === seat.id);
      if (input) this.read(seat, input, dt);
    }
    if (step.kind === 'react') this.coachAttacks(dt, step.attacks, step.reps);
    if (step.kind === 'timed') this.callMoves(dt, step);
    if (step.kind === 'demo' && this.age >= PRACTICE.demoSeconds) this.nextStep();
    if (step.kind === 'repeat' || step.kind === 'hold') this.waitForAll(dt);
  }

  private begin(): void {
    const { step } = this;
    this.age = 0;
    this.sinceFirst = 0;
    this.attacksThrown = 0;
    this.flying = null;
    this.attack = null;
    this.clock = null;
    this.callLeft = 0;
    this.sequence = step.kind === 'repeat' ? step.sequence : step.kind === 'demo' || step.kind === 'hold' ? [step.move] : [];
    const wanted = step.kind === 'repeat' ? step.reps * step.sequence.length : step.kind === 'react' ? step.reps : step.kind === 'hold' ? 1 : 0;
    for (const seat of this.seats) Object.assign(seat, { done: 0, wanted, place: 0, finished: false, held: 0 });
    this.events.push({ type: 'step', step });
    if (step.kind === 'demo') this.events.push({ type: 'demo', move: step.move });
  }

  private nextStep(): void {
    if (this.stepIndex + 1 >= this.lesson.steps.length) {
      this.over = true;
      this.sequence = [];
      this.events.push({ type: 'finished' });
      return;
    }
    this.stepIndex++;
    this.sequence = [];
    this.pause = PRACTICE.betweenSteps;
  }

  private read(seat: Seat, input: PlayerInput, dt: number): void {
    const { step } = this;
    seat.lead = input.lead;
    const guardRaised = input.guard && !seat.guardWas;
    seat.guardWas = input.guard;

    if (step.kind === 'hold' && !seat.finished) {
      const steady = Math.abs(input.lean.x) < 0.4 && input.lean.y > -0.4;
      const holding = step.move === 'guard' ? input.guard : steady && input.events.length === 0;
      if (holding) seat.held += dt;
      if (seat.held >= step.seconds) {
        this.right(seat, step.move, null);
        seat.finished = true;
      }
    }
    if (step.kind === 'react') {
      const defence = seat.reader.update(dt, input);
      if (this.flying && this.flying.left - dt <= 0) {
        const { attack } = this.flying;
        if (resolvePunch(attack, defence) === 'hit') this.miss(seat, defenceTip(attack), null);
        else this.right(seat, 'guard', null);
      }
    }
    if ((step.kind === 'repeat' || step.kind === 'timed') && !seat.finished && this.sequence.length > 0) {
      const wanted = this.sequence[seat.place]!;
      if (wanted === 'guard' ? guardRaised || (input.guard && seat.place > 0) : false) this.advance(seat, wanted, null);
      else for (const event of input.events) this.judge(seat, event);
    }
  }

  /** Compares one move with the one that was asked for. */
  private judge(seat: Seat, event: GestureEvent): void {
    const wanted = this.sequence[seat.place];
    if (!wanted || seat.finished) return;
    if (event.type === 'dodge' && wanted === `dodge-${event.direction}`) return this.advance(seat, wanted, null);
    if (event.type !== 'punch') return;
    const tip = isAttack(wanted) ? punchTip(event, readAttack(wanted, seat.lead)) : `Now: ${moveName(wanted).toLowerCase()}.`;
    if (tip === null) this.advance(seat, wanted, event);
    else {
      seat.place = 0;
      this.miss(seat, tip, event);
    }
  }

  private advance(seat: Seat, move: MoveId, event: PunchEvent | null): void {
    this.right(seat, move, event);
    seat.place++;
    if (seat.place < this.sequence.length) return;
    seat.place = 0;
    if (this.step.kind === 'timed' || seat.done >= seat.wanted) seat.finished = true;
  }

  private right(seat: Seat, move: MoveId, event: PunchEvent | null): void {
    seat.correct++;
    seat.done++;
    this.events.push({ type: 'right', player: seat.id, move, event });
  }

  private miss(seat: Seat, tip: string, event: PunchEvent | null): void {
    seat.wrong++;
    // A broken sequence starts again, so its earlier moves are asked for again.
    if (this.step.kind === 'repeat') seat.done -= seat.done % this.sequence.length;
    this.events.push({ type: 'wrong', player: seat.id, tip, event });
  }

  private waitForAll(dt: number): void {
    const waiting = this.seats.filter(({ finished }) => !finished);
    if (waiting.length === 0) return this.nextStep();
    if (waiting.length < this.seats.length) this.sinceFirst += dt;
    if (this.sinceFirst < PRACTICE.waitForOther && this.age < PRACTICE.stepLimit) return;
    for (const seat of waiting) seat.wrong += seat.wanted - seat.done;
    this.nextStep();
  }

  private coachAttacks(dt: number, attacks: AttackId[], reps: number): void {
    if (this.flying) {
      this.flying.left -= dt;
      if (this.flying.left <= 0) this.flying = null;
      return;
    }
    if (this.attack) {
      this.attack.left -= dt;
      if (this.attack.left > 0) return;
      const { attack } = this.attack;
      this.attack = null;
      this.flying = { attack, left: PRACTICE.attackTravel + this.delay() };
      this.attacksThrown++;
      this.age = 0;
      this.events.push({ type: 'coach-attack', attack });
      return;
    }
    if (this.age < PRACTICE.attackGap) return;
    if (this.attacksThrown >= reps) return this.nextStep();
    // The coach has a left lead, like most boxers.
    this.attack = { attack: readAttack(attacks[this.attacksThrown % attacks.length]!, 'left'), left: PRACTICE.attackWarning };
  }

  private callMoves(dt: number, step: LessonStep & { kind: 'timed' }): void {
    this.clock = Math.max(0, step.seconds - this.age);
    this.callLeft -= dt;
    if (this.callLeft > 0) return;
    for (const seat of this.seats) {
      if (this.sequence.length === 0 || seat.finished) continue;
      seat.wrong += this.sequence.length - seat.place;
      this.events.push({ type: 'wrong', player: seat.id, tip: 'Too slow.', event: null });
    }
    if (this.clock <= 0) return this.nextStep();
    this.sequence = step.pool[Math.floor(this.rng() * step.pool.length)]!;
    this.callLeft = step.paceMs / 1000 + this.delay();
    for (const seat of this.seats) Object.assign(seat, { place: 0, finished: false });
    this.events.push({ type: 'call', sequence: this.sequence });
  }
}

/** Null if the punch is right. Otherwise one thing to change. */
export function punchTip(seen: PunchEvent, wanted: Attack): string | null {
  const straight = wanted.punch === 'jab' || wanted.punch === 'cross';
  if (seen.hand !== wanted.hand) {
    const which = wanted.punch === 'jab' ? 'front' : wanted.punch === 'cross' ? 'back' : wanted.hand;
    const was = seen.punch === 'straight' ? 'the other hand' : `a ${seen.hand} ${seen.punch}`;
    return `That was ${was}. Use your ${which} hand.`;
  }
  // Unclear tracking must not punish the player.
  if (seen.punch !== wanted.punch && !(straight && seen.punch === 'straight')) {
    const was = seen.punch === 'straight' ? 'a straight punch' : `a ${seen.punch}`.replace('a uppercut', 'an uppercut');
    if (wanted.punch === 'hook') return `That was ${was}. Bend your elbow and swing across.`;
    if (wanted.punch === 'uppercut') return `That was ${was}. Drop your hand, then drive it up.`;
    return `That was ${was}. Punch straight out.`;
  }
  if (seen.target !== wanted.target) return wanted.target === 'body' ? 'Aim lower and bend your knees.' : 'Aim higher, at head height.';
  return null;
}

function defenceTip({ punch, target }: Attack): string {
  if (target === 'body') return 'Lean aside from body shots.';
  return punch === 'hook' ? 'Guard or duck under a hook.' : 'Guard, or lean aside.';
}
