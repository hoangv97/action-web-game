import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { otherHand } from '../../src/core/input';
import { CUE_GAP_MS, planTrial, scoreRecording, scoreTrial, TRIAL_GESTURES } from '../../src/lab/trial';
import { parseRecording, Recorder, type MoveKind } from '../../src/vision/recording';
import type { SimMove, SimulatedPlayer } from '../../src/vision/simulator/simulatedPlayer';
import { setup } from './simulate';

function moveFor(move: MoveKind, { body }: SimulatedPlayer): SimMove {
  if (move === 'kick') return { kind: 'kick', foot: 'right', aimX: 0 };
  if (move === 'body') return { kind: 'punch', punch: 'jab', hand: body.lead, target: 'body' };
  const hand = move === 'jab' ? body.lead : otherHand(body.lead);
  return { kind: 'punch', punch: move, hand, target: 'head' };
}

function recordTrial(share: number, noise: number) {
  const { players, pipeline, run, now } = setup({ gestures: TRIAL_GESTURES, leads: ['left', 'right'], noise });
  const recorder = new Recorder(2, pipeline.calibrations);
  const live = [];
  for (const cue of planTrial(undefined, share)) {
    recorder.cues.push({ ...cue, timeMs: now() });
    const player = players[cue.player === 'p1' ? 0 : 1]!;
    player.perform(moveFor(cue.move, player));
    live.push(...run(CUE_GAP_MS, (frame) => (recorder.add(frame), frame)));
  }
  return { recording: recorder.finish(), live };
}

describe('trial', () => {
  it('asks for 100 punches and 50 kicks, shared equally', () => {
    const plan = planTrial();
    expect(plan.filter(({ move }) => move !== 'kick')).toHaveLength(100);
    expect(plan.filter(({ move }) => move === 'kick')).toHaveLength(50);
    expect(plan.filter(({ player }) => player === 'p1')).toHaveLength(75);
  });

  it('passes for clean simulated players, live and replayed from a saved recording', () => {
    const { recording, live } = recordTrial(0.2, 0.01);
    const report = scoreTrial(recording.cues, live);
    expect(report).toMatchObject({ passed: true, falseTriggers: 0 });
    expect(scoreRecording(parseRecording(JSON.stringify(recording)))).toMatchObject({ passed: true, falseTriggers: 0 });
  });

  it('fails when nothing is detected, and counts extra moves as false triggers', () => {
    const cues = [{ timeMs: 0, player: 'p1', move: 'jab' } as const, { timeMs: 0, player: 'p1', move: 'kick' } as const];
    expect(scoreTrial(cues, []).passed).toBe(false);
    const jab = (timeMs: number) => ({
      player: 'p1' as const,
      event: { type: 'punch', timeMs, hand: 'left', punch: 'jab', target: 'head', power: 1 } as const,
    });
    expect(scoreTrial(cues, [jab(100), jab(300)])).toMatchObject({
      punches: { asked: 1, detected: 1, rightType: 1 },
      falseTriggers: 1,
    });
  });

  it('refuses files that are not recordings', () => {
    expect(() => parseRecording('{"hello":1}')).toThrow('not a recording');
  });
});

// Recordings of real people, saved from the tracking lab.
const folder = 'tests/fixtures';
const files = readdirSync(folder).filter((name) => name.endsWith('.json'));
describe.skipIf(files.length === 0)('recorded people', () => {
  it.each(files)('%s passes the M1 gate', (file) => {
    const report = scoreRecording(parseRecording(readFileSync(`${folder}/${file}`, 'utf8')));
    expect(report.passed, JSON.stringify(report, null, 2)).toBe(true);
  });
});
