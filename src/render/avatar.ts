import {
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import type { Quality } from '../core/game';
import { HANDS, type BodyPose, type Hand, type Joint } from '../core/input';
import { box, facets, part, solid } from './kit';
import { PALETTE, type Outfit } from './palette';

export type HandWear = 'gloves' | 'bare' | 'keeper' | 'pads';

/** Metres. Fixed, so noisy tracking can bend the body but never stretch it. */
const SIZE = {
  torso: 0.5,
  shoulder: 0.22,
  hip: 0.11,
  upperArm: 0.27,
  forearm: 0.24,
  thigh: 0.4,
  shin: 0.4,
  ankle: 0.09,
} as const;

const UP = new Vector3(0, 1, 0);

export interface ShowOptions {
  /** Tracked poses are mirrored. Turn that off when the avatar is not facing its player. */
  mirrored?: boolean;
  /** Leave the hips where the avatar's root is, ignoring where the player stands. */
  centred?: boolean;
  /** Stand in a fixed stance instead of following the legs, for games that only see the upper body. */
  planted?: { crouch: number; lead: Hand };
}

/** A chunky faceted character that follows a body pose. */
export class Avatar {
  readonly root = new Group();
  readonly hands: Record<Hand, Mesh>;
  private readonly material: MeshStandardMaterial = facets();
  private readonly torso: Mesh;
  private readonly hips: Mesh;
  private readonly head: Mesh;
  private readonly limbs: Record<Hand, { upperArm: Mesh; forearm: Mesh; thigh: Mesh; shin: Mesh; foot: Mesh }>;
  private readonly glow: Record<Hand, Mesh>;

  constructor(outfit: Outfit, { handWear, quality }: { handWear: HandWear; quality: Quality }) {
    const mesh = (parts: BufferGeometry[]) => {
      const made = solid(parts, this.material);
      made.receiveShadow = false;
      this.root.add(made);
      return made;
    };
    const bone = (top: number, bottom: number, length: number, colour: number) =>
      part(new CylinderGeometry(top, bottom, length, 6), colour);

    this.torso = mesh([bone(0.2, 0.15, SIZE.torso * 0.94, outfit.main), ...kit(outfit)]);
    this.hips = mesh([part(new CylinderGeometry(0.155, 0.17, 0.2, 6), outfit.dark)]);
    this.head = mesh([
      part(new CylinderGeometry(0.06, 0.07, 0.12, 5), outfit.skin, { at: [0, -0.16, 0] }),
      part(new IcosahedronGeometry(0.155, 1), outfit.skin),
      part(new IcosahedronGeometry(0.165, 1), outfit.hair, { at: [0, 0.045, -0.03], size: [1, 0.85, 1] }),
      part(new ConeGeometry(0.03, 0.06, 4), outfit.skin, { at: [0, -0.02, 0.16], turn: [Math.PI / 2, 0, 0] }),
      box(PALETTE.dark, [0.03, 0.035, 0.02], [-0.055, 0.015, 0.142]),
      box(PALETTE.dark, [0.03, 0.035, 0.02], [0.055, 0.015, 0.142]),
    ]);
    const side = () => ({
      upperArm: mesh([bone(0.062, 0.05, SIZE.upperArm, outfit.skin), part(new CylinderGeometry(0.075, 0.07, 0.12, 6), outfit.main, { at: [0, 0.08, 0] })]),
      forearm: mesh([bone(0.05, 0.042, SIZE.forearm, outfit.skin)]),
      thigh: mesh([bone(0.085, 0.065, SIZE.thigh, outfit.skin), part(new CylinderGeometry(0.1, 0.095, 0.22, 6), outfit.dark, { at: [0, 0.1, 0] })]),
      shin: mesh([bone(0.065, 0.045, SIZE.shin, outfit.skin), part(new CylinderGeometry(0.066, 0.055, 0.2, 6), outfit.main, { at: [0, -0.1, 0] })]),
      foot: mesh([box(outfit.dark, [0.12, 0.1, 0.27], [0, -0.03, 0.06])]),
    });
    this.limbs = { left: side(), right: side() };
    this.hands = { left: mesh(handShape(handWear, outfit)), right: mesh(handShape(handWear, outfit)) };

    const halo = () => {
      const made = new Mesh(
        new IcosahedronGeometry(handWear === 'pads' ? 0.26 : 0.19, 0),
        new MeshBasicMaterial({ color: PALETTE.highlight, transparent: true, opacity: 0.55, depthWrite: false }),
      );
      made.visible = false;
      this.root.add(made);
      return made;
    };
    this.glow = { left: halo(), right: halo() };

    if (quality === 'low') {
      const shadow = new Mesh(new CircleGeometry(0.36, 10), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3 }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.012;
      this.root.add(shadow);
    }
  }

  /** Lights up one hand, to show what is coming or what to use. */
  highlight(hand: Hand | null, strength = 1): void {
    for (const side of HANDS) {
      this.glow[side].visible = side === hand;
      this.glow[side].scale.setScalar(0.8 + 0.4 * strength);
    }
  }

  show(pose: BodyPose, { mirrored = true, centred = false, planted }: ShowOptions = {}): void {
    const flip = mirrored ? 1 : -1;
    const at = (joint: Joint) => new Vector3(pose[joint].x * flip, pose[joint].y, pose[joint].z);
    const between = (a: Joint, b: Joint) => at(a).lerp(at(b), 0.5);
    const toward = (from: Joint, to: Joint, fallback: Vector3) => {
      const direction = at(to).sub(at(from));
      return direction.lengthSq() > 1e-6 ? direction.normalize() : fallback.clone();
    };

    const hipsAt = between('leftHip', 'rightHip');
    const spine = between('leftShoulder', 'rightShoulder').sub(hipsAt).normalize();
    // From the screen's left to its right, whichever hand that is.
    const [screenLeft, screenRight]: [Hand, Hand] = mirrored ? ['left', 'right'] : ['right', 'left'];
    const across = toward(`${screenLeft}Shoulder`, `${screenRight}Shoulder`, new Vector3(1, 0, 0));
    const hipLine = toward(`${screenLeft}Hip`, `${screenRight}Hip`, new Vector3(1, 0, 0)).setY(0).normalize();
    const sideways = (hand: Hand) => (hand === screenRight ? 1 : -1);

    // Build everything around hips at zero, then stand it on the ground.
    const hips = new Vector3();
    const chest = spine.clone().multiplyScalar(SIZE.torso);
    const legs = {} as Record<Hand, { hip: Vector3; knee: Vector3; ankle: Vector3 }>;
    let ground: number;
    if (planted) {
      ground = -(SIZE.thigh + SIZE.shin) * (0.96 - 0.34 * planted.crouch);
      for (const hand of HANDS) {
        const hip = hipLine.clone().multiplyScalar(sideways(hand) * SIZE.hip);
        const ankle = new Vector3(sideways(hand) * 0.17, ground, hand === planted.lead ? 0.16 : -0.16);
        legs[hand] = { hip, ankle, knee: bendKnee(hip, ankle) };
      }
    } else {
      for (const hand of HANDS) {
        const hip = hipLine.clone().multiplyScalar(sideways(hand) * SIZE.hip);
        const down = UP.clone().negate();
        const knee = hip.clone().addScaledVector(toward(`${hand}Hip`, `${hand}Knee`, down), SIZE.thigh);
        legs[hand] = { hip, knee, ankle: knee.clone().addScaledVector(toward(`${hand}Knee`, `${hand}Ankle`, down), SIZE.shin) };
      }
      ground = Math.min(legs.left.ankle.y, legs.right.ankle.y);
    }

    const base = new Vector3(centred ? 0 : hipsAt.x, SIZE.ankle - ground, 0);
    const front = across.clone().cross(spine).normalize();
    const body = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(spine.clone().cross(front).normalize(), spine, front));
    this.torso.position.copy(chest).multiplyScalar(0.52).add(base);
    this.torso.quaternion.copy(body);
    this.hips.position.copy(hips).add(base);
    this.hips.quaternion.setFromUnitVectors(UP, spine);

    const facing = Math.atan2(front.x, front.z);
    const tilt = toward(screenLeft === 'left' ? 'leftShoulder' : 'rightShoulder', 'head', UP);
    this.head.position.copy(chest).addScaledVector(spine, 0.14).add(new Vector3(0, 0.12, 0)).add(base);
    this.head.quaternion.setFromAxisAngle(UP, facing * 0.5);
    this.head.position.x += tilt.x * 0.01;

    for (const hand of HANDS) {
      const limb = this.limbs[hand];
      const { hip, knee, ankle } = legs[hand];
      place(limb.thigh, hip, knee, base);
      place(limb.shin, knee, ankle, base);
      limb.foot.position.copy(ankle).add(base);
      const flat = planted ? 0 : Math.max(0, ankle.y - ground);
      limb.foot.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -Math.min(0.9, flat * 2));

      const shoulder = chest.clone().addScaledVector(across, sideways(hand) * SIZE.shoulder);
      const elbow = shoulder.clone().addScaledVector(toward(`${hand}Shoulder`, `${hand}Elbow`, UP.clone().negate()), SIZE.upperArm);
      const wrist = elbow.clone().addScaledVector(toward(`${hand}Elbow`, `${hand}Wrist`, UP.clone().negate()), SIZE.forearm);
      place(limb.upperArm, shoulder, elbow, base);
      place(limb.forearm, elbow, wrist, base);
      const reach = wrist.clone().sub(elbow).normalize();
      this.hands[hand].position.copy(wrist).addScaledVector(reach, 0.06).add(base);
      this.hands[hand].quaternion.setFromUnitVectors(UP, reach);
      this.glow[hand].position.copy(this.hands[hand].position);
    }
  }
}

/** Puts a bone that points along y between two joints. */
function place(mesh: Mesh, from: Vector3, to: Vector3, base: Vector3): void {
  mesh.position.copy(from).lerp(to, 0.5).add(base);
  mesh.quaternion.setFromUnitVectors(UP, from.clone().sub(to).normalize());
}

/** Knees bend forwards. */
function bendKnee(hip: Vector3, ankle: Vector3): Vector3 {
  const line = ankle.clone().sub(hip);
  const reach = Math.min(line.length(), SIZE.thigh + SIZE.shin - 1e-3);
  const height = Math.sqrt(Math.max(0, SIZE.thigh ** 2 - (reach / 2) ** 2));
  const direction = line.normalize();
  const forward = new Vector3(0, 0, 1).addScaledVector(direction, -direction.z).normalize();
  return hip.clone().addScaledVector(direction, reach / 2).addScaledVector(forward, height);
}

function kit({ dark, pattern }: Outfit): BufferGeometry[] {
  if (pattern === 'stripes') return [-0.09, 0.09].map((x) => box(dark, [0.055, 0.42, 0.36], [x, 0, 0]));
  if (pattern === 'band') return [part(new CylinderGeometry(0.2, 0.193, 0.11, 6), PALETTE.light, { at: [0, 0.08, 0], size: [1.03, 1, 1.03] })];
  return [];
}

function handShape(wear: HandWear, outfit: Outfit): BufferGeometry[] {
  switch (wear) {
    case 'gloves':
      return [
        part(new IcosahedronGeometry(0.125, 1), outfit.main, { size: [1, 1.1, 1] }),
        part(new CylinderGeometry(0.07, 0.075, 0.08, 6), PALETTE.light, { at: [0, -0.12, 0] }),
      ];
    case 'keeper':
      return [box(outfit.dark, [0.17, 0.2, 0.08], [0, 0.03, 0]), box(PALETTE.highlight, [0.12, 0.12, 0.09], [0, 0.04, 0])];
    case 'pads':
      return [
        part(new CylinderGeometry(0.19, 0.19, 0.09, 8), PALETTE.dark, { at: [0, 0.04, 0] }),
        part(new CylinderGeometry(0.09, 0.09, 0.1, 8), PALETTE.light, { at: [0, 0.045, 0] }),
      ];
    case 'bare':
      return [part(new IcosahedronGeometry(0.065, 0), outfit.skin)];
  }
}
