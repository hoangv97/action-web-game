import { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { RawPose } from '../types';

export type ModelName = 'lite' | 'full' | 'heavy';
export type Delegate = 'GPU' | 'CPU';

export interface DetectorOptions {
  model: ModelName;
  delegate: Delegate;
  people: number;
}

/** Loads MediaPipe from this app's own files. Falls back to the CPU if the GPU fails. */
export async function createDetector(
  options: DetectorOptions,
  place: 'worker' | 'page',
): Promise<{ detector: Detector; delegate: Delegate }> {
  const { origin } = globalThis.location;
  // Module workers cannot use the classic loader script, and pages need it.
  const loader = place === 'worker' ? 'vision_wasm_module_internal' : 'vision_wasm_internal';
  const files = {
    wasmLoaderPath: `${origin}/mediapipe/${loader}.js`,
    wasmBinaryPath: `${origin}/mediapipe/${loader}.wasm`,
  };
  const create = (delegate: Delegate) =>
    PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${origin}/mediapipe/pose_landmarker_${options.model}.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: options.people,
    });
  try {
    return { detector: new Detector(await create(options.delegate)), delegate: options.delegate };
  } catch (error) {
    if (options.delegate === 'CPU') throw error;
    console.warn('Pose detection on the GPU failed. Using the CPU.', error);
    return { detector: new Detector(await create('CPU')), delegate: 'CPU' };
  }
}

export class Detector {
  constructor(private readonly landmarker: PoseLandmarker) {}

  detect(picture: ImageBitmap, timeMs: number): RawPose[] {
    const { landmarks, worldLandmarks } = this.landmarker.detectForVideo(picture, timeMs);
    return landmarks.map((points, i) => ({
      image: points.map(({ x, y, z, visibility }) => ({ x, y, z, visibility })),
      world: worldLandmarks[i]!.map(({ x, y, z, visibility }) => ({ x, y, z, visibility })),
    }));
  }

  close(): void {
    this.landmarker.close();
  }
}
