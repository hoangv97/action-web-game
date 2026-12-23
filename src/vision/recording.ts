import type { GestureId, PlayerId, PunchType } from '../core/input';
import { Pipeline, type Calibrations, type PipelineResult } from './pipeline';
import { LANDMARK_COUNT, LM, type Landmark, type PoseFrame, type PoseSource, type RawPose } from './types';

/** What a player was asked to do, and when. */
export type MoveKind = Exclude<PunchType, 'straight'> | 'body' | 'kick';
export interface Cue {
  timeMs: number;
  player: PlayerId;
  move: MoveKind;
}

/** Body points only. Never pictures. */
export interface Recording {
  version: 1;
  players: 1 | 2;
  aspect: number;
  calibrations: Calibrations;
  cues: Cue[];
  /** When the last cue's window closed. */
  endMs: number;
  frames: { t: number; people: PackedPose[] }[];
}

/** x, y, z, visibility for each point in `KEPT`, one after another. */
interface PackedPose {
  image: number[];
  world: number[];
}

const KEPT = Object.values(LM);

const round = (value: number, places: number) => Number(value.toFixed(places));
const pack = (points: Landmark[], places: number) =>
  KEPT.flatMap((index) => {
    const { x, y, z, visibility } = points[index]!;
    return [round(x, places), round(y, places), round(z, places), round(visibility, 2)];
  });

function unpack(numbers: number[]): Landmark[] {
  const points = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  KEPT.forEach((index, i) => {
    const [x = 0, y = 0, z = 0, visibility = 0] = numbers.slice(i * 4, i * 4 + 4);
    points[index] = { x, y, z, visibility };
  });
  return points;
}

export class Recorder {
  readonly cues: Cue[] = [];
  private readonly frames: Recording['frames'] = [];
  private aspect = 1;

  constructor(
    private readonly players: 1 | 2,
    private readonly calibrations: Calibrations,
  ) {}

  add({ timeMs, people, aspect }: PoseFrame): void {
    this.aspect = aspect;
    this.frames.push({
      t: round(timeMs, 1),
      people: people.map(({ image, world }) => ({ image: pack(image, 4), world: pack(world, 3) })),
    });
  }

  finish(): Recording {
    return {
      version: 1,
      players: this.players,
      aspect: this.aspect,
      calibrations: this.calibrations,
      cues: [...this.cues],
      endMs: this.frames.at(-1)?.t ?? 0,
      frames: this.frames,
    };
  }
}

export function parseRecording(text: string): Recording {
  const data = JSON.parse(text) as Partial<Recording> | null;
  if (data?.version !== 1 || !Array.isArray(data.frames) || !Array.isArray(data.cues) || !data.calibrations) {
    throw new Error('This is not a recording made by this app.');
  }
  return data as Recording;
}

export function* recordedFrames({ frames, aspect }: Recording): Generator<PoseFrame> {
  for (const { t, people } of frames) {
    const poses: RawPose[] = people.map((p) => ({ image: unpack(p.image), world: unpack(p.world) }));
    yield { timeMs: t, people: poses, aspect };
  }
}

/** Runs a whole recording through the current detectors, without waiting. */
export function* replay(recording: Recording, gestures: GestureId[]): Generator<PipelineResult> {
  const { players, calibrations } = recording;
  const pipeline = new Pipeline({ players, gestures, calibrations });
  for (const frame of recordedFrames(recording)) yield pipeline.process(frame);
}

/** Plays a recording at its original speed, then stops. */
export class RecordingSource implements PoseSource {
  private readonly listeners: ((frame: PoseFrame) => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly recording: Recording,
    private readonly onEnd: () => void = () => {},
  ) {}

  async start(): Promise<void> {
    const frames = recordedFrames(this.recording);
    const firstMs = this.recording.frames[0]?.t ?? 0;
    const startedMs = performance.now();
    const step = () => {
      const { value: frame, done } = frames.next();
      if (done || !frame) return this.onEnd();
      const wait = frame.timeMs - firstMs - (performance.now() - startedMs);
      this.timer = setTimeout(() => {
        for (const listener of this.listeners) listener(frame);
        step();
      }, Math.max(0, wait));
    };
    step();
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  onFrame(listener: (frame: PoseFrame) => void): void {
    this.listeners.push(listener);
  }
}
