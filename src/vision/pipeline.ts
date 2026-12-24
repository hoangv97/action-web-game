import {
  HANDS,
  PLAYER_IDS,
  type BodyPose,
  type GestureEvent,
  type GestureId,
  type Hand,
  type PlayerId,
  type PlayerInput,
} from '../core/input';
import { DiveDetector, DodgeDetector, GuardDetector, KickDetector, leanOf } from '../gestures/body';
import { PunchDetector, type PunchDecision } from '../gestures/punch';
import { SignalReader } from '../gestures/signals';
import { BodyPoseReader } from './bodyPose';
import { Calibrator, type Calibration } from './calibration';
import { PlayerTracker, type TrackedPlayer } from './tracker';
import type { PoseFrame, RawPose } from './types';

export type Phase =
  /** Not enough people in the picture yet. */
  | 'waiting'
  | 'calibrating'
  | 'ready'
  /** Calibrated, but someone has been out of sight for a second. */
  | 'lost';

export type Calibrations = Partial<Record<PlayerId, Calibration>>;

export interface PipelineOptions {
  players: 1 | 2;
  gestures: GestureId[];
  /** Skips calibration, for replaying a recording. */
  calibrations?: Calibrations;
  /** Overrides the stance found by calibration. */
  lead?: Partial<Record<PlayerId, Hand>>;
}

export interface PipelineResult {
  phase: Phase;
  /** One per calibrated player. */
  players: PlayerInput[];
  tracked: TrackedPlayer[];
}

/** Body points in, player input out. The same frames always give the same result. */
export class Pipeline {
  private readonly tracker: PlayerTracker;
  private readonly readers = new Map<PlayerId, PlayerReader>();
  private readonly calibrators = new Map<PlayerId, Calibrator>();

  constructor(private readonly options: PipelineOptions) {
    this.tracker = new PlayerTracker(options.players);
    for (const id of PLAYER_IDS) {
      const calibration = options.calibrations?.[id];
      if (calibration) this.readers.set(id, new PlayerReader(id, calibration, options.gestures));
    }
  }

  get calibrations(): Calibrations {
    return Object.fromEntries([...this.readers].map(([id, reader]) => [id, reader.calibration]));
  }

  calibrationProgress(id: PlayerId): number {
    return this.readers.has(id) ? 1 : (this.calibrators.get(id)?.progress ?? 0);
  }

  lastPunch(id: PlayerId, hand: Hand): PunchDecision | null {
    return this.readers.get(id)?.punch[hand].lastDecision ?? null;
  }

  /** Forgets the players and measures them again. */
  recalibrate(): void {
    this.tracker.reset();
    this.readers.clear();
    this.calibrators.clear();
  }

  process(frame: PoseFrame): PipelineResult {
    const tracked = this.tracker.update(frame);
    const players: PlayerInput[] = [];
    for (const { id, pose, present } of tracked) {
      if (pose && !this.readers.has(id)) this.calibrate(id, pose, frame);
      const reader = this.readers.get(id);
      const input = reader?.read(pose, present, frame);
      if (input) players.push(input);
    }
    return { phase: this.phase(tracked), players, tracked };
  }

  private calibrate(id: PlayerId, pose: RawPose, { aspect, timeMs }: PoseFrame): void {
    const calibrator = this.calibrators.get(id) ?? new Calibrator();
    this.calibrators.set(id, calibrator);
    const calibration = calibrator.add(pose, aspect, timeMs);
    if (!calibration) return;
    const lead = this.options.lead?.[id];
    const result: Calibration = lead ? { ...calibration, lead, leadFrom: 'chosen' } : calibration;
    this.readers.set(id, new PlayerReader(id, result, this.options.gestures));
  }

  private phase(tracked: TrackedPlayer[]): Phase {
    if (!this.tracker.locked) return 'waiting';
    if (this.readers.size < this.options.players) return 'calibrating';
    return tracked.every(({ present }) => present) ? 'ready' : 'lost';
  }
}

/** Everything the platform remembers about one calibrated player. */
class PlayerReader {
  readonly punch: Record<Hand, PunchDetector>;
  private signals: SignalReader;
  private bodyPose: BodyPoseReader;
  private guard = new GuardDetector();
  private dodge = new DodgeDetector();
  private dive = new DiveDetector();
  private kick: Record<Hand, KickDetector>;
  private pose: BodyPose | null = null;
  private lastSeenMs: number | null = null;

  constructor(
    readonly id: PlayerId,
    readonly calibration: Calibration,
    private readonly gestures: GestureId[],
  ) {
    this.signals = new SignalReader(calibration);
    this.bodyPose = new BodyPoseReader(calibration);
    this.punch = { left: new PunchDetector('left'), right: new PunchDetector('right') };
    this.kick = { left: new KickDetector('left'), right: new KickDetector('right') };
  }

  read(raw: RawPose | null, present: boolean, { aspect, timeMs }: PoseFrame): PlayerInput | null {
    const { lead } = this.calibration;
    const still = { id: this.id, present, lead, guard: this.guard.active && present, lean: { x: 0, y: 0 }, events: [] };
    const hands = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
    if (!raw) return this.pose && { ...still, hands, pose: this.pose };

    // After a gap the old movement history would look like one huge, fast move.
    if (this.lastSeenMs !== null && timeMs - this.lastSeenMs > 300) this.signals = new SignalReader(this.calibration);
    this.lastSeenMs = timeMs;

    const signals = this.signals.read(raw, aspect, timeMs);
    this.pose = this.bodyPose.read(raw, aspect, timeMs);
    const uses = (gesture: GestureId) => this.gestures.includes(gesture);
    const events: (GestureEvent | null)[] = [];
    if (uses('punch')) events.push(...HANDS.map((hand) => this.punch[hand].update(signals)));
    if (uses('kick')) events.push(...HANDS.map((foot) => this.kick[foot].update(signals)));
    if (uses('dodge')) events.push(this.dodge.update(signals));
    if (uses('dive')) events.push(this.dive.update(signals));
    for (const hand of HANDS) {
      const { reach } = signals.arm[hand];
      hands[hand] = { x: -reach.x, y: -reach.y };
    }
    return {
      id: this.id,
      present,
      pose: this.pose,
      lead,
      guard: uses('guard') && this.guard.update(signals),
      lean: leanOf(signals),
      hands,
      events: events.filter((event) => event !== null),
    };
  }
}
