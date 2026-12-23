import {
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type BufferGeometry,
} from 'three';
import type { BodyPose, Joint } from '../core/input';
import { PALETTE } from './palette';

const UP = new Vector3(0, 1, 0);

type Bone = [from: Joint, to: Joint, radius: number];
const LIMBS: Bone[] = [
  ['leftShoulder', 'leftElbow', 0.055],
  ['leftElbow', 'leftWrist', 0.045],
  ['rightShoulder', 'rightElbow', 0.055],
  ['rightElbow', 'rightWrist', 0.045],
  ['leftHip', 'leftKnee', 0.075],
  ['leftKnee', 'leftAnkle', 0.055],
  ['rightHip', 'rightKnee', 0.075],
  ['rightKnee', 'rightAnkle', 0.055],
];
const BALLS: [joint: Joint, radius: number][] = [
  ['leftWrist', 0.11],
  ['rightWrist', 0.11],
  ['leftFoot', 0.08],
  ['rightFoot', 0.08],
];

/** A simple low-poly test figure that follows body points. Real avatars replace it in M2. */
export class Figure {
  readonly root = new Group();
  private readonly limbs: Mesh[];
  private readonly balls: Mesh[];
  private readonly torso: Mesh;
  private readonly head: Mesh;

  constructor(colours: { main: number; dark: number }) {
    const main = new MeshStandardMaterial({ color: colours.main, flatShading: true });
    const dark = new MeshStandardMaterial({ color: colours.dark, flatShading: true });
    const skin = new MeshStandardMaterial({ color: PALETTE.light, flatShading: true });
    const part = (geometry: BufferGeometry, material: MeshStandardMaterial) => {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    this.limbs = LIMBS.map(([, , radius]) => part(new CylinderGeometry(radius, radius * 0.85, 1, 6), skin));
    this.balls = BALLS.map(([, radius]) => part(new IcosahedronGeometry(radius, 0), dark));
    this.torso = part(new CylinderGeometry(0.15, 0.22, 1, 6), main);
    this.head = part(new IcosahedronGeometry(0.15, 1), skin);
  }

  show(pose: BodyPose): void {
    const at = (joint: Joint) => new Vector3(pose[joint].x, pose[joint].y, pose[joint].z);

    LIMBS.forEach(([from, to], i) => stretch(this.limbs[i]!, at(from), at(to)));
    BALLS.forEach(([joint], i) => this.balls[i]!.position.copy(at(joint)));
    const hips = at('leftHip').lerp(at('rightHip'), 0.5);
    const neck = at('leftShoulder').lerp(at('rightShoulder'), 0.5);
    stretch(this.torso, neck.setY(neck.y + 0.03), hips.setY(hips.y - 0.05));
    this.head.position.copy(at('head')).add(new Vector3(0, 0.02, -0.08));
  }
}

/** Places a unit-length cylinder so its top is at `from` and its bottom at `to`. */
function stretch(mesh: Mesh, from: Vector3, to: Vector3): void {
  const direction = from.clone().sub(to);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.scale.y = Math.max(direction.length(), 1e-3);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
}
