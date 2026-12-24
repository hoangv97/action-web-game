import type { PlayerId } from '../core/input';
import { InputBuffer } from '../core/inputBuffer';
import type { GestureId, Hand } from '../core/input';
import type { Settings } from '../core/storage';
import { Pipeline, type Calibrations } from './pipeline';
import { checkSetup } from './setupCheck';
import { connectKeyboard, KeyboardPlayer, P1_KEYS, P2_KEYS } from './simulator/keyboard';
import { SimulatedPlayer } from './simulator/simulatedPlayer';
import { SimulatorSource } from './simulator/simulatorSource';
import type { TrackedPlayer } from './tracker';
import type { PoseFrame, PoseSource } from './types';
import { WebcamSource } from './webcam/webcamSource';

export interface SessionNeeds {
  players: 1 | 2;
  body: 'upper' | 'full';
  gestures: GestureId[];
}

export type SessionPhase = 'starting' | 'placing' | 'calibrating' | 'ready' | 'lost';

/** The setup check must hold for this long before calibration starts. */
const SETTLE_MS = 600;
const MIN_POSES_PER_SECOND = 18;

/** Runs one input source for the platform, from finding the players to their moves. */
export class Session {
  readonly input = new InputBuffer();
  phase: SessionPhase = 'starting';
  /** What the players should do next. */
  advice = '';
  progress = 0;
  frame: PoseFrame | null = null;
  tracked: TrackedPlayer[] = [];
  posesPerSecond = 0;

  private source: PoseSource | null = null;
  private sourceKey = '';
  private disconnectKeys: (() => void) | null = null;
  private pipeline: Pipeline | null = null;
  private needs: SessionNeeds | null = null;
  private lead: Partial<Record<PlayerId, Hand>> = {};
  private measured: { calibrations: Calibrations; players: 1 | 2; body: 'upper' | 'full'; lead: string } | null = null;
  private okSinceMs: number | null = null;
  private times: number[] = [];

  constructor(private readonly onProblem: (error: unknown) => void) {}

  get video(): HTMLVideoElement | null {
    return this.source instanceof WebcamSource ? this.source.video : null;
  }

  /** Seconds between a movement and the app knowing about it. */
  get delay(): number {
    // The camera's own delay is not included in the picture's age.
    return this.source instanceof WebcamSource ? Math.min(0.4, this.source.timing.ageMs / 1000 + 0.04) : 0;
  }

  /** Starts or reuses the input. Players who were already measured are not measured again. */
  async open(needs: SessionNeeds, settings: Settings): Promise<void> {
    this.needs = needs;
    this.lead = {};
    for (const id of ['p1', 'p2'] as const) {
      const stance = settings.stance[id];
      if (stance !== 'auto') this.lead[id] = stance;
    }
    const { input, model, delegate, resolution } = settings;
    const key = JSON.stringify(input === 'camera' ? [input, needs.players, model, delegate, resolution] : [input, needs.players]);
    if (key === this.sourceKey && this.source) {
      this.prepare();
      return;
    }
    this.close();
    this.phase = 'starting';
    this.prepare();
    const source = input === 'camera' ? this.openCamera(needs.players, settings) : this.openKeyboard(needs.players);
    this.source = source;
    this.sourceKey = key;
    source.onFrame((frame) => {
      if (this.source === source) this.onFrame(frame);
    });
    try {
      await source.start();
    } catch (error) {
      if (this.source !== source) return;
      this.close();
      throw error;
    }
  }

  close(): void {
    this.source?.stop();
    this.source = null;
    this.sourceKey = '';
    this.disconnectKeys?.();
    this.disconnectKeys = null;
    this.measured = null;
    this.frame = null;
    this.tracked = [];
    this.times = [];
  }

  /** Measures the players again, for example after someone new steps in. */
  remeasure(): void {
    this.measured = null;
    this.prepare();
  }

  private prepare(): void {
    const { players, body, gestures } = this.needs!;
    const known = this.measured;
    const lead = JSON.stringify(this.lead);
    const reuse =
      known && known.players === players && known.lead === lead && (body === 'upper' || known.body === 'full');
    this.pipeline = new Pipeline({ players, gestures, lead: this.lead, ...(reuse && { calibrations: known.calibrations }) });
    this.okSinceMs = null;
    this.progress = 0;
    this.advice = '';
    if (this.phase !== 'starting') this.phase = 'placing';
    this.input.dropEvents();
  }

  private openCamera(people: 1 | 2, { model, delegate, resolution }: Settings): PoseSource {
    const source = new WebcamSource({ people, model, delegate, height: resolution }, (error) => {
      if (this.source !== source) return;
      this.close();
      this.onProblem(error);
    });
    return source;
  }

  private openKeyboard(count: 1 | 2): PoseSource {
    const places = count === 1 ? [0.5] : [0.7, 0.3];
    const players = places.map((standX, i) => new SimulatedPlayer({ standX, size: i === 0 ? 1 : 0.92, lead: 'left' }));
    this.disconnectKeys = connectKeyboard(
      players.map((player, i) => new KeyboardPlayer(player, i === 0 ? P1_KEYS : P2_KEYS)),
    );
    return new SimulatorSource(players);
  }

  private onFrame(frame: PoseFrame): void {
    const needs = this.needs!;
    this.frame = frame;
    this.times = [...this.times.filter((t) => frame.timeMs - t < 2000), frame.timeMs];
    const span = frame.timeMs - this.times[0]!;
    this.posesPerSecond = span > 0 ? ((this.times.length - 1) * 1000) / span : 0;

    if (this.okSinceMs === null || frame.timeMs - this.okSinceMs < SETTLE_MS) {
      const check = checkSetup(frame, needs.players, needs.body);
      if (!check.ok) this.okSinceMs = null;
      else this.okSinceMs ??= frame.timeMs;
      this.phase = 'placing';
      this.advice = check.advice;
      return;
    }

    const pipeline = this.pipeline!;
    const { phase, players, tracked } = pipeline.process(frame);
    this.tracked = tracked;
    if (phase === 'waiting' || phase === 'calibrating') {
      this.phase = 'calibrating';
      const ids = (['p1', 'p2'] as const).slice(0, needs.players);
      this.progress = Math.min(...ids.map((id) => pipeline.calibrationProgress(id)));
      const check = checkSetup(frame, needs.players, needs.body);
      this.advice = check.ok ? 'Stand still in your fighting stance.' : check.advice;
      if (needs.body === 'full' && check.ok) this.advice = 'Stand still, facing the screen.';
      return;
    }
    this.phase = phase;
    this.advice = phase === 'lost' ? 'Step back into view.' : '';
    this.progress = 1;
    this.measured ??= {
      calibrations: pipeline.calibrations,
      players: needs.players,
      body: needs.body,
      lead: JSON.stringify(this.lead),
    };
    this.input.push(players);
  }

  /** The stance found for each player, to show during setup. */
  get stances(): { id: PlayerId; lead: Hand }[] {
    return Object.entries(this.pipeline?.calibrations ?? {}).map(([id, { lead }]) => ({ id: id as PlayerId, lead }));
  }

  get tooSlow(): boolean {
    return this.source instanceof WebcamSource && this.times.length > 8 && this.posesPerSecond < MIN_POSES_PER_SECOND;
  }
}
