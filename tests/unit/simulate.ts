import type { GestureId, Hand } from '../../src/core/input';
import { Pipeline, type PipelineResult } from '../../src/vision/pipeline';
import { SimulatedPlayer } from '../../src/vision/simulator/simulatedPlayer';
import { simulateFrame } from '../../src/vision/simulator/simulatorSource';
import type { Landmark, PoseFrame } from '../../src/vision/types';
import type { SeenEvent } from '../../src/lab/trial';

/** Repeatable random numbers, 0..1. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Shakes every point by up to `metres`, twice that in depth, like a real detector. */
export function shake(frame: PoseFrame, metres: number, random: () => number): PoseFrame {
  const wobble = (size: number) => (random() + random() - 1) * size;
  const move = (points: Landmark[], size: number) =>
    points.map((p) => ({ ...p, x: p.x + wobble(size), y: p.y + wobble(size), z: p.z + wobble(size * 2) }));
  return {
    ...frame,
    people: frame.people.map(({ image, world }) => ({ image: move(image, metres / 3), world: move(world, metres) })),
  };
}

interface SetupOptions {
  gestures?: GestureId[];
  leads?: Hand[];
  sizes?: number[];
  fps?: number;
  noise?: number;
  seed?: number;
}

/** Simulated players in front of the real tracking and detection code, already calibrated. */
export function setup({ gestures = ['punch'], leads = ['left', 'left'], sizes = [1, 0.9], fps = 30, noise = 0, seed = 1 }: SetupOptions = {}) {
  const places = leads.length === 1 ? [0.5] : [0.7, 0.3];
  const players = leads.map((lead, i) => new SimulatedPlayer({ standX: places[i]!, size: sizes[i] ?? 1, lead }));
  const pipeline = new Pipeline({ players: leads.length as 1 | 2, gestures });
  const random = seededRandom(seed);
  const step = 1000 / fps;
  let timeMs = 0;
  let last!: PipelineResult;

  const run = (ms: number, alter: (frame: PoseFrame) => PoseFrame = (frame) => frame) => {
    const seen: SeenEvent[] = [];
    for (const end = timeMs + ms; timeMs < end; ) {
      timeMs += step;
      const frame = simulateFrame(players, timeMs, step);
      last = pipeline.process(alter(noise ? shake(frame, noise, random) : frame));
      for (const { id, events } of last.players) seen.push(...events.map((event) => ({ player: id, event })));
    }
    return seen;
  };
  run(2600);
  return { players, pipeline, run, result: () => last, now: () => timeMs };
}
