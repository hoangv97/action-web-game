import { PLAYER_IDS, type GestureEvent, type GestureId, type PlayerId } from '../core/input';
import { replay, type Cue, type MoveKind, type Recording } from '../vision/recording';

/** Gestures scored by a trial. */
export const TRIAL_GESTURES: GestureId[] = ['punch', 'kick', 'guard'];
export const CUE_GAP_MS = 2400;
/** A move counts for a cue if it is seen within this time. */
export const CUE_WINDOW_MS = 2200;

const PUNCHES: MoveKind[] = ['jab', 'cross', 'hook', 'uppercut', 'body'];

/** The M1 gate from docs/01-build-plan.md. Shares, so shorter trials can be judged too. */
export const GATE = { detected: 0.9, rightType: 0.8, kicks: 0.9, falseTriggers: 5 } as const;

/**
 * The scripted session: 100 punches and 50 kicks, split between the players,
 * who take turns so that one player's rest also tests for false triggers.
 */
export function planTrial(players: readonly PlayerId[] = PLAYER_IDS, share = 1): Omit<Cue, 'timeMs'>[] {
  const each = (count: number) => Math.max(1, Math.round((count * share) / players.length));
  const block = (move: MoveKind, count: number) =>
    Array.from({ length: each(count) }, () => players.map((player) => ({ player, move }))).flat();
  return [...PUNCHES.flatMap((move) => block(move, 20)), ...block('kick', 50)];
}

export interface Tally {
  asked: number;
  detected: number;
  rightType: number;
}

export interface TrialReport {
  moves: Partial<Record<MoveKind, Tally>>;
  punches: Tally;
  kicks: Tally;
  falseTriggers: number;
  passed: boolean;
}

export type SeenEvent = { player: PlayerId; event: GestureEvent };

/** Compares what was asked with what was detected. */
export function scoreTrial(cues: Cue[], seen: SeenEvent[]): TrialReport {
  const moves: TrialReport['moves'] = {};
  const used = new Set<SeenEvent>();
  for (const cue of cues) {
    const tally = (moves[cue.move] ??= { asked: 0, detected: 0, rightType: 0 });
    tally.asked++;
    const kind = cue.move === 'kick' ? 'kick' : 'punch';
    const match = seen.find(
      (item) =>
        !used.has(item) &&
        item.player === cue.player &&
        item.event.type === kind &&
        item.event.timeMs >= cue.timeMs &&
        item.event.timeMs <= cue.timeMs + CUE_WINDOW_MS,
    );
    if (!match) continue;
    used.add(match);
    tally.detected++;
    if (isRightType(cue.move, match.event)) tally.rightType++;
  }

  const total = (kinds: MoveKind[]) =>
    kinds.reduce<Tally>(
      (sum, kind) => {
        const { asked = 0, detected = 0, rightType = 0 } = moves[kind] ?? {};
        return { asked: sum.asked + asked, detected: sum.detected + detected, rightType: sum.rightType + rightType };
      },
      { asked: 0, detected: 0, rightType: 0 },
    );
  const punches = total(PUNCHES);
  const kicks = total(['kick']);
  const falseTriggers = seen.filter(
    (item) => (item.event.type === 'punch' || item.event.type === 'kick') && !used.has(item),
  ).length;
  return {
    moves,
    punches,
    kicks,
    falseTriggers,
    passed:
      punches.asked > 0 &&
      kicks.asked > 0 &&
      punches.detected >= punches.asked * GATE.detected &&
      punches.rightType >= punches.detected * GATE.rightType &&
      kicks.detected >= kicks.asked * GATE.kicks &&
      falseTriggers <= GATE.falseTriggers,
  };
}

/** `body` accepts any punch type, as long as it lands low. */
function isRightType(move: MoveKind, event: GestureEvent): boolean {
  if (event.type === 'kick') return move === 'kick';
  if (event.type !== 'punch') return false;
  return move === 'body' ? event.target === 'body' : event.punch === move && event.target === 'head';
}

/** Scores a recorded trial with the detectors as they are now. */
export function scoreRecording(recording: Recording): TrialReport {
  const seen: SeenEvent[] = [];
  for (const { players } of replay(recording, TRIAL_GESTURES)) {
    for (const { id, events } of players) seen.push(...events.map((event) => ({ player: id, event })));
  }
  return scoreTrial(recording.cues, seen);
}
