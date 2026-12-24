import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  Color,
  DirectionalLight,
  Euler,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Quality } from '../core/game';

/** The one material for solid low-poly parts. Colours come from the geometry. */
export const facets = (): MeshStandardMaterial =>
  new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 });

interface Placement {
  at?: [number, number, number];
  turn?: [number, number, number];
  size?: [number, number, number];
}

/** Colours a shape and puts it in place, ready to be joined with others. */
export function part(geometry: BufferGeometry, colour: number, { at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1] }: Placement = {}): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  const { r, g, b } = new Color(colour);
  const count = flat.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3);
  flat.setAttribute('color', new BufferAttribute(colours, 3));
  flat.applyMatrix4(
    new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size)),
  );
  return flat;
}

export const box = (colour: number, size: [number, number, number], at: [number, number, number], turn?: [number, number, number]) =>
  part(new BoxGeometry(...size), colour, { at, ...(turn && { turn }) });

/** Joins parts into one mesh, so a whole scene costs one draw call. */
export function solid(parts: BufferGeometry[], material: Material = facets()): Mesh {
  const mesh = new Mesh(mergeGeometries(parts), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function addLights(
  scene: Scene,
  quality: Quality,
  { sun = 2.6, ambient = 1.1, from = [2, 6, 4], reach = 4 }: { sun?: number; ambient?: number; from?: [number, number, number]; reach?: number } = {},
): void {
  const light = new DirectionalLight(0xffffff, sun);
  light.position.set(...from);
  if (quality !== 'low') {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.002;
    Object.assign(light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 20 });
  }
  scene.add(light, light.target, new AmbientLight(0xffffff, ambient));
}

const CROWD_COLOURS = [0x5b6478, 0x6d5a6e, 0x4d6b6a, 0x75654f, 0x59607d];

/** Blocky spectators in one draw call. `cheer` makes them jump. */
export class Crowd {
  readonly mesh: InstancedMesh;
  private excitement = 0;
  private time = 0;
  private readonly places: { x: number; y: number; z: number; beat: number }[];

  constructor(places: [number, number, number][], quality: Quality, rng: () => number, brightness = 1) {
    const kept = quality === 'high' ? places : quality === 'medium' ? places.filter((_, i) => i % 2 === 0) : [];
    this.places = kept.map(([x, y, z]) => ({ x: x + (rng() - 0.5) * 0.2, y, z, beat: rng() * 6 }));
    const body = mergeGeometries([
      part(new BoxGeometry(0.42, 0.5, 0.3), 0xffffff, { at: [0, 0.25, 0] }),
      part(new BoxGeometry(0.24, 0.26, 0.24), 0xe8d5c0, { at: [0, 0.65, 0] }),
    ]);
    this.mesh = new InstancedMesh(body, facets(), kept.length);
    this.mesh.frustumCulled = false;
    this.places.forEach((_, i) =>
      this.mesh.setColorAt(i, new Color(CROWD_COLOURS[Math.floor(rng() * CROWD_COLOURS.length)]!).multiplyScalar(brightness)),
    );
    this.update(0);
  }

  cheer(amount = 1): void {
    this.excitement = Math.max(this.excitement, amount);
  }

  update(dt: number): void {
    this.time += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.5);
    const matrix = new Matrix4();
    this.places.forEach(({ x, y, z, beat }, i) => {
      const hop = Math.abs(Math.sin(this.time * 7 + beat)) * 0.3 * this.excitement;
      this.mesh.setMatrixAt(i, matrix.makeTranslation(x, y + hop, z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Frees everything under `root` on the graphics card. */
export function freeAll(root: Object3D): void {
  root.traverse((item) => {
    if (!(item instanceof Mesh)) return;
    item.geometry.dispose();
    for (const material of [item.material].flat() as Material[]) material.dispose();
    if (item instanceof InstancedMesh) item.dispose();
  });
}
