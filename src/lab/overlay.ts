import type { PlayerId } from '../core/input';
import type { TrackedPlayer } from '../vision/tracker';
import { LM, type PoseFrame, type RawPose } from '../vision/types';

const BONES: [number, number][] = [
  [LM.leftShoulder, LM.rightShoulder],
  [LM.leftShoulder, LM.leftElbow],
  [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow],
  [LM.rightElbow, LM.rightWrist],
  [LM.leftShoulder, LM.leftHip],
  [LM.rightShoulder, LM.rightHip],
  [LM.leftHip, LM.rightHip],
  [LM.leftHip, LM.leftKnee],
  [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee],
  [LM.rightKnee, LM.rightAnkle],
];
const COLOURS: Record<PlayerId, string> = { p1: '#ff6b3d', p2: '#2fa8e0' };

/** Draws the mirrored camera picture with a skeleton on each player. */
export function drawOverlay(
  canvas: HTMLCanvasElement,
  frame: PoseFrame,
  tracked: TrackedPlayer[],
  video: HTMLVideoElement | null,
): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width } = canvas;
  const height = Math.round(width / frame.aspect);
  if (canvas.height !== height) canvas.height = height;

  context.fillStyle = '#171a26';
  context.fillRect(0, 0, width, height);
  if (video && video.readyState >= 2) {
    context.save();
    context.scale(-1, 1);
    context.drawImage(video, -width, 0, width, height);
    context.restore();
  }

  // Only the picture is flipped. Text is not.
  const place = (pose: RawPose, index: number) => {
    const { x, y, visibility } = pose.image[index]!;
    return { x: (1 - x) * width, y: y * height, visibility };
  };
  const skeleton = (pose: RawPose, colour: string) => {
    context.strokeStyle = colour;
    context.lineWidth = 3;
    for (const [from, to] of BONES) {
      const a = place(pose, from);
      const b = place(pose, to);
      context.globalAlpha = Math.max(0.15, Math.min(a.visibility, b.visibility));
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    context.globalAlpha = 1;
  };

  // Anyone who is not a player is drawn in grey.
  const known = new Set(tracked.map(({ pose }) => pose));
  for (const person of frame.people) if (!known.has(person)) skeleton(person, '#8d93a1');
  context.font = '700 16px system-ui, sans-serif';
  context.textAlign = 'center';
  for (const { id, pose } of tracked) {
    if (!pose) continue;
    skeleton(pose, COLOURS[id]);
    const head = place(pose, LM.nose);
    context.fillStyle = COLOURS[id];
    context.fillText(id.toUpperCase(), head.x, Math.max(16, head.y - 22));
  }
}
