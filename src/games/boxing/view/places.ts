import { Color, CylinderGeometry, IcosahedronGeometry } from 'three';
import type { GameContext } from '../../../core/game';
import { addLights, box, Crowd, part, solid } from '../../../render/kit';
import { PALETTE } from '../../../render/palette';

const FLOOR = -0.02;

/** The ring floor, ropes and posts. The near side stays open so nothing hides the boxers. */
function ring(half: number) {
  const corners = [
    [-half, -half, PALETTE.p1.main],
    [half, -half, PALETTE.p2.main],
    [-half, half, PALETTE.light],
    [half, half, PALETTE.light],
  ] as const;
  return [
    box(PALETTE.dark, [half * 2 + 0.7, 0.6, half * 2 + 0.7], [0, FLOOR - 0.32, 0]),
    box(PALETTE.canvas, [half * 2 + 0.5, 0.04, half * 2 + 0.5], [0, FLOOR - 0.01, 0]),
    ...corners.filter(([, z]) => z < 0).map(([x, z, colour]) => box(colour, [0.16, 1.5, 0.16], [x, 0.72, z])),
    ...[0.55, 0.95, 1.35].flatMap((y, i) => {
      const colour = i === 1 ? PALETTE.p1.main : PALETTE.light;
      return [
        box(colour, [half * 2, 0.045, 0.045], [0, y, -half]),
        box(colour, [0.045, 0.045, half * 1.4], [-half, y, -half * 0.3]),
        box(colour, [0.045, 0.045, half * 1.4], [half, y, -half * 0.3]),
      ];
    }),
  ];
}

export function buildArena({ scene, camera, quality, rng }: GameContext): Crowd {
  scene.background = new Color(PALETTE.night);
  camera.position.set(0, 1.75, 5);
  camera.lookAt(0, 0.95, 0);
  addLights(scene, quality, { sun: 3.2, ambient: 0.75, from: [1.5, 6, 3.5], reach: 3 });
  scene.add(
    solid([
      ...ring(2.3),
      box(PALETTE.night, [30, 0.1, 20], [0, -1, -4]),
      // Lamps
      box(PALETTE.dark, [4.4, 0.1, 0.1], [0, 3.3, -1.5]),
      ...[-1.6, 0, 1.6].map((x) => part(new CylinderGeometry(0.14, 0.26, 0.24, 6), PALETTE.highlight, { at: [x, 3.15, -1.5] })),
    ]),
  );
  const rows = [0, 1, 2, 3].flatMap((row) =>
    Array.from({ length: 17 }, (_, i): [number, number, number] => [(i - 8) * 0.62 + (row % 2) * 0.3, -0.5 + row * 0.42, -4 - row * 0.8]),
  );
  const crowd = new Crowd(rows, quality, rng, 0.75);
  scene.add(crowd.mesh);
  return crowd;
}

export function buildGym({ scene, camera, quality }: GameContext): void {
  scene.background = new Color(0x3a4258);
  camera.position.set(0, 1.7, 5.2);
  camera.lookAt(0, 0.95, 0);
  addLights(scene, quality, { from: [-2, 6, 4], reach: 3.2 });
  const bag = (x: number, z: number) => [
    part(new CylinderGeometry(0.26, 0.26, 1, 8), PALETTE.p1.dark, { at: [x, 1.45, z] }),
    box(PALETTE.light, [0.56, 0.08, 0.56], [x, 1.7, z]),
    box(PALETTE.mid, [0.03, 1.4, 0.03], [x, 2.6, z]),
  ];
  scene.add(
    solid([
      box(0x5a6178, [14, 0.1, 8], [0, FLOOR - 0.05, 0]),
      part(new CylinderGeometry(2.7, 2.7, 0.03, 12), PALETTE.p2.dark, { at: [0, FLOOR + 0.005, -0.1] }),
      box(0x4a5269, [14, 5, 0.2], [0, 2.4, -3.2]),
      box(PALETTE.highlight, [14, 0.12, 0.05], [0, 1.1, -3.08]),
      ...bag(-3, -2),
      ...bag(3, -2),
      box(PALETTE.wood, [1.6, 0.08, 0.4], [-1.9, 0.42, -2.8]),
      box(PALETTE.dark, [0.08, 0.42, 0.4], [-2.6, 0.2, -2.8]),
      box(PALETTE.dark, [0.08, 0.42, 0.4], [-1.2, 0.2, -2.8]),
      part(new IcosahedronGeometry(0.17, 0), PALETTE.light, { at: [2, 0.15, -2.5] }),
    ]),
  );
}
