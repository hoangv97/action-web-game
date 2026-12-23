import type { RawPose } from '../types';
import { createDetector, type Delegate, type Detector, type DetectorOptions } from './detector';
import { blockOtherSites } from './networkGuard';

export type ToWorker =
  | { type: 'start'; options: DetectorOptions }
  | { type: 'frame'; picture: ImageBitmap; timeMs: number }
  | { type: 'stop' };

export type FromWorker =
  | { type: 'ready'; delegate: Delegate }
  | { type: 'poses'; timeMs: number; people: RawPose[]; detectMs: number }
  | { type: 'error'; message: string };

blockOtherSites(self);

let detector: Detector | undefined;
const send = (message: FromWorker) => self.postMessage(message);

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'start') {
      const created = await createDetector(data.options, 'worker');
      detector = created.detector;
      send({ type: 'ready', delegate: created.delegate });
    } else if (data.type === 'frame') {
      const started = performance.now();
      const people = detector?.detect(data.picture, data.timeMs) ?? [];
      data.picture.close();
      send({ type: 'poses', timeMs: data.timeMs, people, detectMs: performance.now() - started });
    } else {
      detector?.close();
      detector = undefined;
    }
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
