import { PLAYER_IDS, type GestureEvent, type GestureId, type PlayerId } from '../core/input';
import { CylinderGeometry } from 'three';
import { Avatar } from '../render/avatar';
import { addLights, part, solid } from '../render/kit';
import { OUTFITS, PALETTE } from '../render/palette';
import { newView, Stage } from '../render/stage';
import { problemText } from '../ui/app';
import { Pipeline, type PipelineResult } from '../vision/pipeline';
import { parseRecording, Recorder, RecordingSource, type MoveKind, type Recording } from '../vision/recording';
import { connectKeyboard, KeyboardPlayer, P1_KEYS, P2_KEYS } from '../vision/simulator/keyboard';
import { SimulatedPlayer } from '../vision/simulator/simulatedPlayer';
import { SimulatorSource } from '../vision/simulator/simulatorSource';
import type { PoseFrame, PoseSource } from '../vision/types';
import { WebcamSource, type WebcamOptions } from '../vision/webcam/webcamSource';
import { drawOverlay } from './overlay';
import {
  GATE,
  planTrial,
  scoreRecording,
  scoreTrial,
  TRIAL_GESTURES,
  type SeenEvent,
  type Tally,
  type TrialReport,
} from './trial';
import { TrialRunner } from './trialRunner';

const LAB_GESTURES: GestureId[] = ['punch', 'guard', 'dodge', 'kick'];
/** Fast punches fall between the frames below this many poses per second. */
const MIN_RATE = 18;
const MOVE_NAMES: Record<MoveKind, string> = {
  jab: 'Jab (front hand)',
  cross: 'Cross (back hand)',
  hook: 'Hook',
  uppercut: 'Uppercut',
  body: 'Body shot',
  kick: 'Kick',
};

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}
const choice = (id: string) => element<HTMLSelectElement>(id).value;

function setText(id: string, text: string): void {
  const target = element(id);
  if (target.textContent !== text) target.textContent = text;
}

function describe(event: GestureEvent): string {
  switch (event.type) {
    case 'punch':
      return `${event.hand} ${event.punch}${event.target === 'body' ? ' to body' : ''}`;
    case 'kick':
      return `${event.foot} kick`;
    case 'dodge':
      return event.direction === 'down' ? 'duck' : `dodge ${event.direction}`;
    case 'dive':
      return 'dive';
  }
}

/** The M1 screen: shows what tracking sees, records it, and scores the scripted trial. */
export class Lab {
  private readonly figures = {
    p1: new Avatar(OUTFITS.p1, { handWear: 'gloves', quality: 'high' }),
    p2: new Avatar(OUTFITS.p2, { handWear: 'gloves', quality: 'high' }),
  };
  private readonly canvas: HTMLCanvasElement;

  private source: PoseSource | null = null;
  private disconnectKeys: (() => void) | null = null;
  private players: 1 | 2 = 2;
  private pipeline: Pipeline;
  private lastFrameMs = 0;
  private frameTimes: number[] = [];
  private lostCount = 0;
  private lastPhase: PipelineResult['phase'] = 'waiting';

  private recorder: Recorder | null = null;
  private trial: { runner: TrialRunner; seen: SeenEvent[] } | null = null;

  constructor(root: HTMLElement) {
    root.className = 'lab';
    root.append(element<HTMLTemplateElement>('lab-template').content);
    this.canvas = element<HTMLCanvasElement>('overlay');
    this.pipeline = this.newPipeline();
    const view = newView();
    view.camera.position.set(0, 1.5, 4.6);
    view.camera.lookAt(0, 0.9, 0);
    addLights(view.scene, 'high', { from: [2, 5, 4], reach: 3 });
    const floor = solid([part(new CylinderGeometry(2.4, 2.6, 0.2, 10), PALETTE.mid, { at: [0, -0.1, 0] })]);
    view.scene.add(floor, this.figures.p1.root, this.figures.p2.root);
    new Stage(element('stage'), 'high').show(view, () => {});
    const on = (id: string, action: () => void | Promise<void>) =>
      element(id).addEventListener('click', () => {
        // Give the keyboard back to the simulated players.
        (document.activeElement as HTMLElement | null)?.blur();
        Promise.resolve()
          .then(action)
          .catch((error: unknown) => this.showProblem(error));
      });
    on('use-camera', () => this.useCamera());
    on('use-simulator', () => this.useSimulator());
    on('calibrate', () => this.recalibrate());
    on('record', () => (this.recorder ? this.saveRecording('recording') : this.startRecording()));
    on('trial', () => (this.trial ? this.endTrial() : this.startTrial()));
    const file = element<HTMLInputElement>('file');
    on('load', () => file.click());
    file.addEventListener('change', () => {
      const chosen = file.files?.[0];
      file.value = '';
      chosen
        ?.text()
        .then((text) => this.useRecording(parseRecording(text)))
        .catch((error: unknown) => this.showProblem(error));
    });
    window.addEventListener('keydown', ({ code }) => {
      if (code === 'Backquote') element('panel').hidden = !element('panel').hidden;
    });
  }

  async start(): Promise<void> {
    await this.useSimulator();
  }

  private newPipeline(recording?: Recording): Pipeline {
    const lead: Partial<Record<PlayerId, 'left' | 'right'>> = {};
    for (const id of PLAYER_IDS) {
      const chosen = choice(`${id}-stance`);
      if (chosen === 'left' || chosen === 'right') lead[id] = chosen;
    }
    return new Pipeline({
      players: this.players,
      gestures: LAB_GESTURES,
      lead,
      ...(recording && { calibrations: recording.calibrations }),
    });
  }

  // Where body points come from

  private async useSimulator(): Promise<void> {
    const players = [
      new SimulatedPlayer({ standX: 0.7, size: 1, lead: 'left' }),
      new SimulatedPlayer({ standX: 0.3, size: 0.92, lead: 'left' }),
    ];
    await this.use(new SimulatorSource(players), 2, 'Simulated players. No camera in use.');
    this.disconnectKeys = connectKeyboard([
      new KeyboardPlayer(players[0]!, P1_KEYS),
      new KeyboardPlayer(players[1]!, P2_KEYS),
    ]);
    document.body.classList.add('simulated');
  }

  private async useCamera(): Promise<void> {
    const players = choice('players') === '1' ? 1 : 2;
    const options: WebcamOptions = {
      people: players,
      model: choice('model') as WebcamOptions['model'],
      delegate: choice('delegate') as WebcamOptions['delegate'],
      height: choice('resolution') === '480' ? 480 : 720,
    };
    const source = new WebcamSource(options, (error) => {
      if (this.source !== source) return;
      this.release();
      this.showProblem(error);
    });
    await this.use(source, players, 'Starting the camera…');
    if (this.source !== source || !source.info) return;
    const { width, height, delegate, place } = source.info;
    setText(
      'mode',
      `Camera ${width} × ${height}, ${options.model} model on the ${delegate}, in ${place === 'worker' ? 'a worker' : 'the page'}. Pictures stay on this device.`,
    );
  }

  private async useRecording(recording: Recording): Promise<void> {
    const source = new RecordingSource(recording, () => {
      if (this.source === source) setText('mode', 'The recording has ended.');
    });
    await this.use(source, recording.players, 'Playing a recording.', recording);
    if (recording.cues.length > 0) this.showReport(scoreRecording(recording), 'Recorded trial, scored again');
  }

  private async use(source: PoseSource, players: 1 | 2, label: string, recording?: Recording): Promise<void> {
    this.release();
    this.players = players;
    this.pipeline = this.newPipeline(recording);
    this.source = source;
    element('error').hidden = true;
    element('report').hidden = true;
    setText('mode', label);
    source.onFrame((frame) => {
      if (this.source === source) this.onFrame(frame);
    });
    try {
      await source.start();
    } catch (error) {
      if (this.source !== source) return;
      this.release();
      throw error;
    }
  }

  private release(): void {
    this.source?.stop();
    this.source = null;
    this.disconnectKeys?.();
    this.disconnectKeys = null;
    this.cancelTrial();
    this.stopRecording();
    this.frameTimes = [];
    this.lostCount = 0;
    this.lastPhase = 'waiting';
    document.body.classList.remove('simulated');
    document.body.dataset.phase = 'waiting';
    for (const id of PLAYER_IDS) {
      this.figures[id].root.visible = false;
      setText(`${id}-move`, '');
      setText(`${id}-state`, '');
    }
    element<HTMLButtonElement>('record').disabled = true;
    element<HTMLButtonElement>('trial').disabled = true;
    setText('phase', '');
    setText('mode', 'Nothing is running.');
  }

  private recalibrate(): void {
    this.cancelTrial();
    this.stopRecording();
    this.pipeline = this.newPipeline();
  }

  // Every frame

  private onFrame(frame: PoseFrame): void {
    this.lastFrameMs = frame.timeMs;
    this.frameTimes = [...this.frameTimes.filter((t) => frame.timeMs - t < 2000), frame.timeMs];
    this.recorder?.add(frame);
    const result = this.pipeline.process(frame);
    if (result.phase === 'lost' && this.lastPhase === 'ready') this.lostCount++;
    this.lastPhase = result.phase;

    const video = this.source instanceof WebcamSource ? this.source.video : null;
    drawOverlay(this.canvas, frame, result.tracked, video);
    for (const player of result.players) {
      const figure = this.figures[player.id];
      figure.root.visible = player.present;
      figure.show(player.pose);
      for (const event of player.events) {
        setText(`${player.id}-move`, describe(event));
        this.log(player.id, event);
        this.trial?.seen.push({ player: player.id, event });
      }
      setText(`${player.id}-state`, player.guard ? 'Guard up' : '');
    }
    this.showStatus(result);
    if (this.trial) this.stepTrial(frame.timeMs);
  }

  private showStatus({ phase }: PipelineResult): void {
    const active = PLAYER_IDS.slice(0, this.players);
    const progress = Math.min(...active.map((id) => this.pipeline.calibrationProgress(id)));
    const messages: Record<typeof phase, string> = {
      waiting:
        this.players === 2
          ? 'Waiting for two people. Stand side by side, whole body in view.'
          : 'Waiting for one person. Stand with your whole body in view.',
      calibrating: `Stand still in your fighting stance… ${Math.round(progress * 100)}%`,
      ready: '',
      lost: 'A player is out of view. Step back in.',
    };
    if (!this.trial) setText('phase', messages[phase]);
    document.body.dataset.phase = phase;
    element<HTMLButtonElement>('record').disabled = !this.recorder && phase !== 'ready';
    element<HTMLButtonElement>('trial').disabled = !this.trial && phase !== 'ready';

    const times = this.frameTimes;
    const rate = times.length > 1 ? ((times.length - 1) * 1000) / (times.at(-1)! - times[0]!) : 0;
    const facts = [`${rate.toFixed(0)} poses/s`, `lost ${this.lostCount}×`];
    if (this.source instanceof WebcamSource) {
      const { detectMs, ageMs } = this.source.timing;
      facts.push(`detection ${detectMs.toFixed(0)} ms`, `picture age ${ageMs.toFixed(0)} ms`);
      if (rate > 0 && rate < MIN_RATE) facts.push('too slow to recognise moves: try the lite model or 480p');
    }
    for (const id of active) {
      const calibration = this.pipeline.calibrations[id];
      if (calibration) facts.push(`${id.toUpperCase()} ${calibration.lead} hand leads (${calibration.leadFrom})`);
    }
    setText('stats', facts.join(' · '));
  }

  private log(id: PlayerId, event: GestureEvent): void {
    let text = `${id.toUpperCase()} ${describe(event)}`;
    if (event.type === 'punch' || event.type === 'kick') text += `, power ${event.power.toFixed(2)}`;
    if (event.type === 'punch') {
      const decision = this.pipeline.lastPunch(id, event.hand);
      if (decision) {
        const { straight, hook, uppercut } = decision.scores;
        text += ` (${decision.reason}: straight ${straight.toFixed(2)}, hook ${hook.toFixed(2)}, uppercut ${uppercut.toFixed(2)})`;
      }
    }
    const list = element('log');
    list.prepend(Object.assign(document.createElement('li'), { textContent: text }));
    while (list.childElementCount > 40) list.lastElementChild!.remove();
  }

  // Recording and trial

  private startRecording(): void {
    this.recorder = new Recorder(this.players, this.pipeline.calibrations);
    setText('record', 'Stop and save');
  }

  private stopRecording(): Recording | null {
    const recording = this.recorder?.finish() ?? null;
    this.recorder = null;
    setText('record', 'Record');
    return recording;
  }

  private saveRecording(name: string): void {
    const recording = this.stopRecording();
    if (!recording) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(recording)], { type: 'application/json' }));
    link.download = `${name}-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  private startTrial(): void {
    const plan = planTrial(PLAYER_IDS.slice(0, this.players), Number(choice('trial-length')));
    this.stopRecording();
    this.startRecording();
    element('report').hidden = true;
    this.trial = { runner: new TrialRunner(plan, this.lastFrameMs), seen: [] };
    setText('trial', 'Stop trial');
  }

  private stepTrial(timeMs: number): void {
    const prompt = this.trial!.runner.update(timeMs);
    if (!prompt) return this.endTrial();
    const { player, move, go, done, total } = prompt;
    setText('phase', `${player.toUpperCase()}: ${MOVE_NAMES[move]}${go ? ' now!' : ' next, wait…'} (${done}/${total})`);
  }

  private endTrial(): void {
    const { runner, seen } = this.trial!;
    this.cancelTrial();
    if (runner.cues.length === 0) {
      this.stopRecording();
      return;
    }
    this.recorder?.cues.push(...runner.cues);
    const scored = seen.filter(({ event }) => TRIAL_GESTURES.includes(event.type));
    this.showReport(scoreTrial(runner.cues, scored), 'Trial result');
    this.saveRecording('trial');
  }

  private cancelTrial(): void {
    this.trial = null;
    setText('trial', 'Start trial');
  }

  private showReport(report: TrialReport, title: string): void {
    const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
    const row = (name: string, { asked, detected, rightType }: Tally) => [
      name,
      `${detected}/${asked} (${percent(detected, asked)})`,
      `${rightType}/${detected} (${percent(rightType, detected)})`,
    ];
    const rows = [
      ...Object.entries(report.moves).map(([move, tally]) => row(MOVE_NAMES[move as MoveKind], tally)),
      row('All punches', report.punches),
    ];
    element('report-rows').replaceChildren(
      ...rows.map((cells) => {
        const line = document.createElement('tr');
        line.append(...cells.map((cell) => Object.assign(document.createElement('td'), { textContent: cell })));
        return line;
      }),
    );
    setText('report-title', `${title}: ${report.passed ? 'passes' : 'does not pass'}`);
    setText(
      'report-note',
      `False triggers: ${report.falseTriggers} (at most ${GATE.falseTriggers}). ` +
        `Needs ${GATE.detected * 100}% of punches and ${GATE.kicks * 100}% of kicks seen, ` +
        `and ${GATE.rightType * 100}% of seen punches named correctly.`,
    );
    element('report').hidden = false;
  }

  private showProblem(error: unknown): void {
    console.warn(error);
    setText('error', problemText(error));
    element('error').hidden = false;
  }
}
