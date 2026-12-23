import type { PoseFrame, PoseSource, RawPose } from '../types';
import { createDetector, type Delegate, type DetectorOptions } from './detector';
import { blockOtherSites } from './networkGuard';
import type { FromWorker, ToWorker } from './poseWorker';

export interface WebcamOptions extends DetectorOptions {
  height: 480 | 720;
}

/** Finds people in one picture. Only one picture is worked on at a time. */
interface Engine {
  delegate: Delegate;
  place: 'worker' | 'page';
  detect(picture: ImageBitmap, timeMs: number): Promise<{ people: RawPose[]; detectMs: number }>;
  close(): void;
}

export interface WebcamInfo {
  delegate: Delegate;
  place: 'worker' | 'page';
  width: number;
  height: number;
}

/** Reads the webcam and finds people in it. Pictures stay in memory and are dropped after use. */
export class WebcamSource implements PoseSource {
  /** Show this for a live preview. */
  readonly video = document.createElement('video');
  /** The latest frame's detection time, and how old its picture was when it finished. */
  timing = { detectMs: 0, ageMs: 0 };
  info: WebcamInfo | null = null;

  private readonly listeners: ((frame: PoseFrame) => void)[] = [];
  private stream: MediaStream | undefined;
  private engine: Engine | undefined;
  private stopped = false;
  private lastMs = 0;

  constructor(
    private readonly options: WebcamOptions,
    private readonly onProblem: (error: Error) => void = () => {},
  ) {
    this.video.muted = true;
    this.video.playsInline = true;
  }

  async start(): Promise<void> {
    if (!navigator.mediaDevices) {
      throw new Error('The camera only works on localhost or over HTTPS. Open the app that way.');
    }
    const height = this.options.height;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: height === 720 ? 1280 : 640 }, height: { ideal: height }, frameRate: { ideal: 30 } },
    });
    if (this.stopped) return this.stop();
    this.stream.getVideoTracks()[0]?.addEventListener('ended', () => this.onProblem(new Error('The camera was disconnected.')));
    this.video.srcObject = this.stream;
    await this.video.play();
    this.engine = await startEngine(this.options);
    if (this.stopped) return this.stop();
    const { delegate, place } = this.engine;
    this.info = { delegate, place, width: this.video.videoWidth, height: this.video.videoHeight };
    this.watch();
  }

  stop(): void {
    this.stopped = true;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.video.srcObject = null;
    this.engine?.close();
    this.engine = undefined;
  }

  onFrame(listener: (frame: PoseFrame) => void): void {
    this.listeners.push(listener);
  }

  /** Waits for each result before taking the newest picture, so delay cannot build up. */
  private watch(): void {
    this.video.requestVideoFrameCallback(async (now, { captureTime }) => {
      if (this.stopped || !this.engine) return;
      // Some cameras repeat a time, and MediaPipe needs every one to be later.
      const timeMs = Math.max(captureTime ?? now, this.lastMs + 1);
      this.lastMs = timeMs;
      try {
        const aspect = this.video.videoWidth / this.video.videoHeight;
        const { people, detectMs } = await this.engine.detect(await createImageBitmap(this.video), timeMs);
        if (this.stopped) return;
        this.timing = { detectMs, ageMs: performance.now() - timeMs };
        for (const listener of this.listeners) listener({ timeMs, people, aspect });
      } catch (error) {
        if (this.stopped) return;
        this.stop();
        this.onProblem(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      this.watch();
    });
  }
}

async function startEngine(options: DetectorOptions): Promise<Engine> {
  try {
    return await startWorker(options);
  } catch (error) {
    console.warn('Pose detection could not run in a worker. Using the page instead.', error);
    blockOtherSites(window);
    const { detector, delegate } = await createDetector(options, 'page');
    return {
      delegate,
      place: 'page',
      close: () => detector.close(),
      async detect(picture, timeMs) {
        const started = performance.now();
        const people = detector.detect(picture, timeMs);
        picture.close();
        return { people, detectMs: performance.now() - started };
      },
    };
  }
}

async function startWorker(options: DetectorOptions): Promise<Engine> {
  const worker = new Worker(new URL('./poseWorker.ts', import.meta.url), { type: 'module' });
  const ask = (message: ToWorker, transfer: Transferable[] = []) =>
    new Promise<FromWorker>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) =>
        data.type === 'error' ? reject(new Error(data.message)) : resolve(data);
      worker.onerror = (event) => reject(new Error(event.message || 'The worker failed to load.'));
      worker.postMessage(message, transfer);
    });
  try {
    const ready = await ask({ type: 'start', options });
    if (ready.type !== 'ready') throw new Error('Unexpected answer from the worker.');
    return {
      delegate: ready.delegate,
      place: 'worker',
      close: () => worker.terminate(),
      async detect(picture, timeMs) {
        const answer = await ask({ type: 'frame', picture, timeMs }, [picture]);
        if (answer.type !== 'poses') throw new Error('Unexpected answer from the worker.');
        return answer;
      },
    };
  } catch (error) {
    worker.terminate();
    throw error;
  }
}
