import { describe, expect, it } from 'vitest';
import type { GestureEvent, Hand, PlayerId, PlayerInput, PunchType } from '../../src/core/input';
import { STEP } from '../../src/core/loop';
import { Puppet } from '../../src/core/puppet';
import { lessons } from '../../src/games/boxing/lessons';
import type { Lesson } from '../../src/games/boxing/lessons/lesson';
import { ComputerBoxer, type Level } from '../../src/games/boxing/rules/computer';
import { MATCH, MatchRules, type MatchEvent } from '../../src/games/boxing/rules/match';
import { isAttack, MOVES, readAttack, resolvePunch, type MoveId } from '../../src/games/boxing/rules/moves';
import { PracticeRules, punchTip } from '../../src/games/boxing/rules/practice';
import { seededRandom } from './simulate';

const pose = new Puppet().bodyPose();
function input(id: PlayerId, changes: Partial<PlayerInput> = {}): PlayerInput {
  const zero = { x: 0, y: 0 };
  return { id, present: true, pose, lead: 'left', guard: false, lean: zero, hands: { left: zero, right: zero }, events: [], ...changes };
}
const punch = (type: PunchType, target: 'head' | 'body' = 'head', hand: Hand = 'left', power = 0.5): GestureEvent => ({
  type: 'punch',
  timeMs: 0,
  hand,
  punch: type,
  target,
  power,
});

/** Steps a match, with P1's punches at the given seconds. */
function fight(punches: [at: number, event: GestureEvent][], defender: Partial<PlayerInput> = {}, seconds = 3, rules = new MatchRules()) {
  const events: MatchEvent[] = [];
  const waiting = [...punches];
  for (let t = 0; t < seconds; t += STEP) {
    const now = waiting.filter(([at]) => at <= t);
    waiting.splice(0, now.length);
    rules.step(STEP, [input('p1', { events: now.map(([, event]) => event) }), input('p2', defender)]);
    events.push(...rules.takeEvents());
  }
  return { rules, events, hurt: MATCH.health - rules.fighters.p2.health };
}

describe('punches and defence', () => {
  it.each([
    ['jab', 'head', { guard: true, dodging: null }, 'blocked'],
    ['jab', 'body', { guard: true, dodging: null }, 'hit'],
    ['cross', 'head', { guard: false, dodging: 'left' }, 'dodged'],
    ['hook', 'head', { guard: false, dodging: 'left' }, 'hit'],
    ['hook', 'head', { guard: false, dodging: 'down' }, 'dodged'],
    ['uppercut', 'head', { guard: false, dodging: 'down' }, 'hit'],
    ['uppercut', 'head', { guard: false, dodging: 'right' }, 'dodged'],
    ['jab', 'body', { guard: false, dodging: 'down' }, 'hit'],
  ] as const)('%s to %s against %o is %s', (type, target, defence, outcome) => {
    expect(resolvePunch({ punch: type, target }, defence)).toBe(outcome);
  });

  it('hurts most with an uppercut and least through a guard', () => {
    const open = (type: PunchType) => fight([[0, punch(type)]]).hurt;
    expect(open('jab')).toBeCloseTo(4);
    expect(open('uppercut')).toBeGreaterThan(open('hook'));
    expect(open('hook')).toBeGreaterThan(open('cross'));
    expect(fight([[0, punch('jab')]], { guard: true }).hurt).toBeCloseTo(1);
    expect(fight([[0, punch('hook')]], { guard: true }).hurt).toBeCloseTo(6);
  });

  it('takes stamina with body shots, and weakens tired or rushed punches', () => {
    const body = fight([[0, punch('jab', 'body')]], {}, 0.4);
    expect(body.rules.fighters.p2.stamina).toBeLessThan(95);
    const rushed = fight([[0, punch('cross')], [0.1, punch('cross')]]);
    expect(rushed.hurt).toBeCloseTo(8 * 1.5);
  });

  it('gives a bonus for a combo thrown in time, and none if it is slow or blocked', () => {
    const combo = [punch('jab'), punch('cross', 'head', 'right'), punch('hook')];
    const names = (gap: number, defender = {}) =>
      fight(combo.map((event, i) => [i * gap, event]), defender, 5).events.flatMap((event) => (event.type === 'combo' ? [event.name] : []));
    expect(names(0.6)).toEqual(['Jab, cross', 'Jab, cross, hook']);
    expect(names(1.2)).toEqual([]);
    expect(names(0.6, { guard: true })).toEqual([]);
  });

  it('gives a defender behind a slow camera more time', () => {
    const arrival = (delay: number) => {
      const rules = new MatchRules(() => delay);
      let time = 0;
      rules.step(STEP, [input('p1', { events: [punch('jab')] }), input('p2')]);
      while (!rules.takeEvents().some(({ type }) => type === 'arrive')) {
        rules.step(STEP, [input('p1'), input('p2')]);
        time += STEP;
      }
      return time;
    };
    expect(arrival(0.2) - arrival(0)).toBeCloseTo(0.2, 1);
  });
});

describe('matches', () => {
  it('ends in a knockout', () => {
    const { rules, events } = fight(Array.from({ length: 40 }, (_, i) => [i, punch('hook')]), {}, 40);
    expect(rules.winner).toBe('p1');
    expect(events).toContainEqual({ type: 'knockout', winner: 'p1' });
  });

  it('lasts three rounds, then goes to points or a draw', () => {
    const seconds = MATCH.rounds * MATCH.roundSeconds + 2 * MATCH.restSeconds + 1;
    const points = fight([[1, punch('jab')]], {}, seconds);
    expect(points.rules.winner).toBe('p1');
    expect(points.events.filter(({ type }) => type === 'bell')).toHaveLength(5);
    expect(fight([], {}, seconds).rules.winner).toBe('draw');
  });

  it('ignores punches between rounds', () => {
    const { rules } = fight([[MATCH.roundSeconds + 5, punch('hook')]], {}, MATCH.roundSeconds + 10);
    expect(rules.fighters.p2.health).toBe(MATCH.health);
  });

  /** A person who throws a cross every `gap` seconds and otherwise guards or not. */
  function playComputer(level: Level, seed: number, gap: number, guard: boolean) {
    const rules = new MatchRules();
    const computer = new ComputerBoxer(level, seededRandom(seed));
    let next = gap;
    for (let t = 0; rules.phase !== 'over' && t < 400; t += STEP) {
      const events = t >= next ? [punch('cross', 'head', 'right')] : [];
      if (events.length) next += gap;
      const other = computer.update(STEP, rules.incoming('p2'), rules.phase === 'fighting');
      rules.step(STEP, [input('p1', { events, guard: guard && t < next - 0.4 }), other]);
    }
    return rules;
  }

  it('finishes against every computer level, and harder ones hurt more', () => {
    // Per second, because every level knocks out someone who never punches.
    const damage = (level: Level) =>
      [1, 2, 3, 4].reduce((sum, seed) => {
        const { fighters, round, clock } = playComputer(level, seed, 1000, true);
        return sum + fighters.p2.dealt / (round * MATCH.roundSeconds - clock);
      }, 0);
    const [easy, medium, hard] = [damage('easy'), damage('medium'), damage('hard')];
    expect(easy).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(easy);
    expect(hard).toBeGreaterThan(medium);
  });

  it('can be won against the easy computer by someone who fights and guards', () => {
    const wins = [1, 2, 3, 4, 5].filter((seed) => playComputer('easy', seed, 1.8, true).winner === 'p1');
    expect(wins.length).toBeGreaterThanOrEqual(4);
  });
});

/** A pupil who does whatever is asked, unless `mistake` says otherwise. */
function study(lesson: Lesson, players: PlayerId[], act: (id: PlayerId, move: MoveId) => MoveId | null = (_, move) => move) {
  const rules = new PracticeRules(lesson, players, seededRandom(7));
  const next: Partial<Record<PlayerId, number>> = {};
  let time = 0;
  for (; !rules.over && time < 600; time += STEP) {
    const inputs = players.map((id) => {
      const seat = rules.pupils.find((pupil) => pupil.id === id)!;
      const { kind } = rules.step;
      if (kind === 'hold') return input(id, { guard: rules.sequence[0] === 'guard' });
      if (kind === 'react') return input(id, rules.attack?.attack.target === 'body' ? { lean: { x: -1, y: 0 } } : { guard: true });
      const wanted = kind === 'demo' || seat.finished ? undefined : rules.sequence[seat.place];
      if (!wanted || time < (next[id] ?? 0)) return input(id);
      next[id] = time + 0.4;
      const move = act(id, wanted);
      if (!move) return input(id);
      if (move === 'guard') return input(id, { guard: true });
      if (isAttack(move)) {
        const { punch: type, hand, target } = readAttack(move, 'left');
        return input(id, { events: [punch(type, target, hand)] });
      }
      return input(id, { events: [{ type: 'dodge', timeMs: 0, direction: move.slice(6) as 'left' }] });
    });
    rules.update(STEP, inputs);
  }
  return { rules, time };
}

describe('lessons', () => {
  it('have unique ids and places, known moves and sensible numbers', () => {
    expect(new Set(lessons.map(({ id }) => id)).size).toBe(lessons.length);
    expect(lessons.map(({ order }) => order)).toEqual(lessons.map((_, i) => i + 1));
    for (const { steps } of lessons) {
      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        const moves =
          step.kind === 'repeat' ? step.sequence : step.kind === 'timed' ? step.pool.flat() : step.kind === 'react' ? step.attacks : [step.move];
        expect(moves.length).toBeGreaterThan(0);
        for (const move of moves) expect(MOVES).toContain(move);
        if (step.kind === 'hold') expect(['stance', 'guard']).toContain(step.move);
        if ('reps' in step) expect(step.reps).toBeGreaterThan(0);
        if ('seconds' in step) expect(step.seconds).toBeGreaterThan(0);
        if (step.kind === 'timed') expect(step.paceMs).toBeGreaterThan(0);
      }
    }
  });

  it.each(lessons.map((lesson) => [lesson.title, lesson] as const))('%s can be finished with three stars, alone and in pairs', (_, lesson) => {
    for (const players of [['p1'], ['p1', 'p2']] as PlayerId[][]) {
      const { rules } = study(lesson, players);
      expect(rules.over).toBe(true);
      for (const id of players) expect(rules.stars(id)).toBe(3);
    }
  });

  it('gives fewer stars for mistakes, and still finishes', () => {
    let count = 0;
    const { rules } = study(lessons[1]!, ['p1'], (_, move) => (count++ % 2 ? move : 'cross'));
    expect(rules.over).toBe(true);
    expect(rules.stars('p1')).toBeLessThan(3);
  });

  it('moves on when a move is never seen', () => {
    const { rules } = study(lessons[1]!, ['p1'], () => null);
    expect(rules.over).toBe(true);
    expect(rules.stars('p1')).toBe(1);
  });

  it('does not wait forever for a second player', () => {
    const { rules, time } = study(lessons[1]!, ['p1', 'p2'], (id, move) => (id === 'p2' ? null : move));
    expect(rules.over).toBe(true);
    expect(time).toBeLessThan(120);
    expect([rules.stars('p1'), rules.stars('p2')]).toEqual([3, 1]);
  });

  it('gives one useful tip', () => {
    const jab = readAttack('jab', 'left');
    const seen = (type: PunchType, hand: Hand, target: 'head' | 'body' = 'head') => punchTip(punch(type, target, hand) as never, jab);
    expect(seen('jab', 'left')).toBeNull();
    expect(seen('straight', 'left')).toBeNull();
    expect(seen('cross', 'right')).toBe('That was a right cross. Use your front hand.');
    expect(seen('uppercut', 'left')).toBe('That was an uppercut. Punch straight out.');
    expect(seen('jab', 'left', 'body')).toContain('Aim higher');
  });
});
