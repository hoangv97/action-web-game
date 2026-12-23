/** One body point. Uses MediaPipe's axes: x right in the camera picture, y down, z negative towards the camera. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

/** One detected person, 33 points in each list, indexed by `LM`. */
export interface RawPose {
  /** x and y are 0..1 across the unmirrored camera picture. */
  image: Landmark[];
  /** Metres, measured from the middle of the hips. */
  world: Landmark[];
}

/** People are in no guaranteed order. */
export interface PoseFrame {
  timeMs: number;
  people: RawPose[];
  /** Picture width divided by height. */
  aspect: number;
}

export interface PoseSource {
  start(): Promise<void>;
  stop(): void;
  onFrame(listener: (frame: PoseFrame) => void): void;
}

export const LANDMARK_COUNT = 33;

/** Pose Landmarker indices. Left and right are the person's own. */
export const LM = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftFoot: 31,
  rightFoot: 32,
} as const;
