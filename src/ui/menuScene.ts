import { ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry } from 'three';
import type { Quality } from '../core/game';
import { addLights, box, part, solid } from '../render/kit';
import { PALETTE } from '../render/palette';
import { newView, type View } from '../render/stage';

/** A small turning island with a ring and a goal. */
export function menuView(quality: Quality, reducedMotion: boolean): { view: View; update(dt: number): void } {
  const view = newView(PALETTE.night);
  const { scene, camera } = view;
  camera.position.set(0, 3.4, 9);
  camera.lookAt(-2.6, 0.2, 0);
  addLights(scene, quality, { from: [4, 7, 5], reach: 5 });

  const tree = (x: number, z: number, size: number) => [
    part(new CylinderGeometry(0.07, 0.09, 0.4, 5), PALETTE.wood, { at: [x, 0.2 * size, z], size: [size, size, size] }),
    part(new ConeGeometry(0.4, 0.8, 6), PALETTE.grassDark, { at: [x, 0.75 * size, z], size: [size, size, size] }),
    part(new ConeGeometry(0.3, 0.6, 6), PALETTE.grassLight, { at: [x, 1.15 * size, z], size: [size, size, size] }),
  ];
  const posts = [-1, 1].flatMap((x) => [-1, 1].map((z) => ({ x: -1.1 + x * 0.7, z: z * 0.7 })));
  const island = new Group();
  island.add(
    solid([
      part(new CylinderGeometry(3, 2.6, 0.5, 11), PALETTE.grassLight, { at: [0, -0.25, 0] }),
      part(new ConeGeometry(2.6, 2.4, 11), PALETTE.wood, { at: [0, -1.7, 0], turn: [Math.PI, 0, 0] }),
      // Ring
      box(PALETTE.dark, [1.8, 0.24, 1.8], [-1.1, 0.12, 0]),
      box(PALETTE.canvas, [1.6, 0.04, 1.6], [-1.1, 0.26, 0]),
      ...posts.map(({ x, z }, i) => box(i % 2 ? PALETTE.p1.main : PALETTE.p2.main, [0.1, 0.75, 0.1], [x, 0.6, z])),
      ...[0.5, 0.7, 0.88].flatMap((y) => [
        box(PALETTE.light, [1.4, 0.03, 0.03], [-1.1, y, 0.7]),
        box(PALETTE.light, [1.4, 0.03, 0.03], [-1.1, y, -0.7]),
        box(PALETTE.light, [0.03, 0.03, 1.4], [-1.8, y, 0]),
        box(PALETTE.light, [0.03, 0.03, 1.4], [-0.4, y, 0]),
      ]),
      // Goal and ball
      box(PALETTE.light, [0.06, 0.9, 0.06], [1, 0.45, -1]),
      box(PALETTE.light, [0.06, 0.9, 0.06], [2.3, 0.45, -0.4]),
      box(PALETTE.light, [1.48, 0.06, 0.06], [1.65, 0.9, -0.7], [0, -0.432, 0]),
      part(new IcosahedronGeometry(0.16, 0), PALETTE.light, { at: [1.2, 0.16, 0.7] }),
      ...tree(0.3, -2.1, 1.1),
      ...tree(-0.6, 2.2, 0.8),
      ...tree(2.2, 1.1, 0.9),
    ]),
  );
  island.rotation.y = 0.35;
  scene.add(island);
  return {
    view,
    update(dt) {
      if (!reducedMotion) island.rotation.y += dt * 0.12;
    },
  };
}
