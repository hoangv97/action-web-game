import {
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { PALETTE } from './palette';

interface Piece {
  at: Vector3;
  speed: Vector3;
  gravity: number;
  age: number;
  life: number;
  size: number;
  spin: number;
}

const LIMIT = 260;
const CONFETTI = [PALETTE.p1.main, PALETTE.p2.main, PALETTE.highlight, PALETTE.light, PALETTE.grassLight];

/** Polygon shards, trails and confetti in one draw call, plus camera shake. */
export class Effects {
  private readonly mesh = new InstancedMesh(new TetrahedronGeometry(1, 0), new MeshBasicMaterial(), LIMIT);
  private readonly pieces: (Piece | undefined)[] = Array.from({ length: LIMIT });
  private next = 0;
  private shaking = 0;
  private readonly offset = new Vector3();

  constructor(
    scene: Scene,
    private readonly reducedMotion: boolean,
  ) {
    this.mesh.frustumCulled = false;
    for (let i = 0; i < LIMIT; i++) this.mesh.setColorAt(i, new Color(0xffffff));
    scene.add(this.mesh);
    this.update(0);
  }

  burst(at: Vector3, colour: number, strength = 1): void {
    const count = Math.round(8 + 14 * strength);
    for (let i = 0; i < count; i++) {
      const speed = randomDirection().multiplyScalar((1 + Math.random() * 2) * (0.6 + strength));
      this.add({ at: at.clone(), speed, gravity: 4, life: 0.35 + Math.random() * 0.3, size: 0.03 + Math.random() * 0.05 * (0.6 + strength), spin: 12 }, colour);
    }
  }

  /** A line of shards along the given points. */
  trail(points: Vector3[], colour: number): void {
    points.forEach((at, i) => {
      const along = (i + 1) / points.length;
      this.add({ at: at.clone(), speed: new Vector3(), gravity: 0, life: 0.12 + 0.2 * along, size: 0.02 + 0.06 * along, spin: 3 }, colour);
    });
  }

  confetti(at: Vector3, width = 2): void {
    const count = this.reducedMotion ? 30 : 90;
    for (let i = 0; i < count; i++) {
      const from = at.clone().add(new Vector3((Math.random() - 0.5) * width, Math.random() * 0.6, 0));
      const speed = new Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.3) * 2);
      this.add({ at: from, speed, gravity: 4, life: 1.2 + Math.random(), size: 0.04 + Math.random() * 0.04, spin: 8 }, CONFETTI[i % CONFETTI.length]!);
    }
  }

  shake(strength: number): void {
    if (!this.reducedMotion) this.shaking = Math.min(1, Math.max(this.shaking, strength));
  }

  update(dt: number): void {
    const matrix = new Matrix4();
    const hidden = new Matrix4().makeScale(0, 0, 0);
    this.pieces.forEach((piece, i) => {
      if (!piece) return this.mesh.setMatrixAt(i, hidden);
      piece.age += dt;
      if (piece.age >= piece.life) {
        this.pieces[i] = undefined;
        return this.mesh.setMatrixAt(i, hidden);
      }
      piece.speed.y -= piece.gravity * dt;
      piece.at.addScaledVector(piece.speed, dt);
      const turn = new Quaternion().setFromEuler(new Euler(piece.age * piece.spin, i, piece.age * piece.spin * 0.7));
      const size = piece.size * (1 - piece.age / piece.life);
      this.mesh.setMatrixAt(i, matrix.compose(piece.at, turn, new Vector3(size, size, size)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shaking = Math.max(0, this.shaking - dt * 4);
  }

  /** Call after placing the camera, once per picture. */
  shakeCamera(camera: PerspectiveCamera): void {
    this.offset.set(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(this.shaking * 0.12);
    camera.position.add(this.offset);
  }

  private add(piece: Omit<Piece, 'age'>, colour: number): void {
    this.pieces[this.next] = { ...piece, age: 0 };
    this.mesh.setColorAt(this.next, new Color(colour));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.next = (this.next + 1) % LIMIT;
  }
}

function randomDirection(): Vector3 {
  return new Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize();
}
