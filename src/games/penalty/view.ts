import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  LineBasicMaterial,
  LineSegments,
  Vector3,
  type Mesh,
} from 'three';
import type { GameContext } from '../../core/game';
import { PLAYER_IDS, type PlayerId, type PlayerInput } from '../../core/input';
import { Avatar } from '../../render/avatar';
import { Effects } from '../../render/effects';
import { addLights, box, Crowd, part, solid } from '../../render/kit';
import { OUTFITS, PALETTE } from '../../render/palette';
import { GOAL, type KickResult, type ShootoutRules } from './rules/shootout';

const BALL = 0.17;
const SPOT = new Vector3(0, BALL, 0);
const KICKER = new Vector3(-0.75, 0, 0.75);
const KEEPER_Z = -GOAL.distance + 0.35;
const CAMERA = new Vector3(0.35, 2.9, 8.6);

/** The pitch, the players and the ball. */
export class PenaltyView {
  readonly effects: Effects;
  readonly crowd: Crowd;
  private readonly kickers: Record<PlayerId, Avatar>;
  private readonly keepers: Record<PlayerId, Avatar>;
  private readonly ball: Mesh;
  private readonly net: Net;
  private readonly poses = new Map<PlayerId, PlayerInput>();
  private after: { result: KickResult; age: number; from: Vector3; side: number } | null = null;
  private spin = 0;

  constructor(private readonly ctx: GameContext) {
    const { scene, camera, quality, rng } = ctx;
    scene.background = new Color(PALETTE.sky);
    camera.fov = 32;
    camera.position.copy(CAMERA);
    camera.lookAt(0, 0.1, -GOAL.distance);
    addLights(scene, quality, { sun: 2.8, ambient: 1.3, from: [-5, 9, 2], reach: 9 });
    scene.add(buildPitch());
    this.net = new Net();
    scene.add(this.net.lines);
    const seats = [0, 1, 2].flatMap((row) =>
      Array.from({ length: 22 }, (_, i): [number, number, number] => [(i - 10.5) * 0.8, 1 + row * 0.75, -17.2 - row * 1.1]),
    );
    this.crowd = new Crowd(seats, quality, rng);
    scene.add(this.crowd.mesh);
    this.effects = new Effects(scene, ctx.reducedMotion);

    this.ball = solid([
      part(new IcosahedronGeometry(BALL, 1), PALETTE.light),
      ...[
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ].map(([x, y, z]) =>
        part(new IcosahedronGeometry(0.055, 0), PALETTE.dark, { at: [x! * BALL * 0.82, y! * BALL * 0.82, z! * BALL * 0.82] }),
      ),
    ]);
    scene.add(this.ball);

    const make = (handWear: 'bare' | 'keeper', turn: number) =>
      Object.fromEntries(
        PLAYER_IDS.map((id) => {
          const avatar = new Avatar(OUTFITS[id], { handWear, quality });
          avatar.root.rotation.order = 'YXZ';
          avatar.root.rotation.y = turn;
          scene.add(avatar.root);
          return [id, avatar];
        }),
      ) as Record<PlayerId, Avatar>;
    this.kickers = make('bare', Math.PI);
    this.keepers = make('keeper', 0);
    for (const id of PLAYER_IDS) {
      this.kickers[id].root.position.copy(KICKER);
      this.keepers[id].root.position.set(0, 0, KEEPER_Z);
    }
  }

  follow(inputs: PlayerInput[]): void {
    for (const input of inputs) this.poses.set(input.id, input);
  }

  outcome(result: KickResult): void {
    this.after = { result, age: 0, from: this.ball.position.clone(), side: Math.sign(this.ball.position.x) || 1 };
    if (result === 'goal') {
      this.net.hit(this.ball.position.x, this.ball.position.y);
      this.effects.confetti(new Vector3(0, 1.4, -GOAL.distance + 1), 6);
      this.crowd.cheer();
    }
    if (result === 'save' || result === 'post') this.effects.burst(this.ball.position, PALETTE.light, 0.7);
  }

  render(dt: number, rules: ShootoutRules): void {
    const { kicker, keeper, shot } = rules;
    for (const id of PLAYER_IDS) {
      this.kickers[id].root.visible = id === kicker;
      this.keepers[id].root.visible = id === keeper;
    }
    const kicking = this.poses.get(kicker);
    // Seen from behind, the player's left is on the left without mirroring.
    if (kicking) this.kickers[kicker].show(kicking.pose, { mirrored: false, centred: true });
    const keeping = this.poses.get(keeper);
    if (keeping) this.showKeeper(this.keepers[keeper], keeping, rules);

    if (!shot) {
      this.after = null;
      this.ball.position.copy(SPOT);
    } else if (this.after) this.moveAfter(dt, this.after);
    else {
      const t = shot.progress;
      this.ball.position.set(shot.target.x * t, BALL + (shot.target.y - BALL) * t + Math.sin(Math.PI * t) * 0.35, -GOAL.distance * t);
      this.spin += dt * (8 + shot.power * 14);
    }
    this.ball.rotation.set(-this.spin, this.spin * 0.3, 0);
    this.net.update(dt);
    this.crowd.update(dt);
    this.effects.update(dt);
    this.ctx.camera.position.copy(CAMERA);
    this.effects.shakeCamera(this.ctx.camera);
  }

  private showKeeper(avatar: Avatar, { pose, lean }: PlayerInput, rules: ShootoutRules): void {
    avatar.show(pose, { centred: true, planted: { crouch: Math.max(0.15, -lean.y), lead: 'left' } });
    const { root } = avatar;
    const hands = rules.keeperHands();
    const far = Math.min(1, Math.abs(hands.x) / 3);
    root.position.set(hands.x * 0.62, far * Math.max(0, hands.y - 0.5) * 0.45, KEEPER_Z);
    root.rotation.z = -Math.sign(hands.x) * far * 1.15;
  }

  private moveAfter(dt: number, after: NonNullable<PenaltyView['after']>): void {
    after.age += dt;
    const { result, age, from, side } = after;
    const { position } = this.ball;
    const fall = (start: number, up: number) => Math.max(BALL, start + up * age - 4.9 * age * age);
    this.spin += dt * 5 * Math.max(0, 1 - age);
    switch (result) {
      case 'goal':
        position.set(from.x, fall(from.y, 0.3), Math.max(-GOAL.distance - 1.2, from.z - age * 9));
        break;
      case 'save':
        position.set(from.x + side * age * 2.2, fall(from.y, 1.5), from.z + age * 3.2);
        break;
      case 'post':
        position.set(from.x + side * age * 1.2, fall(from.y, 1), from.z + age * 5);
        break;
      case 'miss':
        position.set(from.x * (1 + age * 0.5), Math.max(BALL, from.y + age - 2 * age * age), Math.max(-GOAL.distance - 5, from.z - age * 11));
        break;
      case 'late':
        break;
    }
  }
}

function buildPitch(): Mesh {
  const { half, height, distance } = GOAL;
  const line = (size: [number, number], at: [number, number]) => box(PALETTE.light, [size[0], 0.01, size[1]], [at[0], 0.005, at[1]]);
  const tree = (x: number, z: number, size: number) => [
    part(new CylinderGeometry(0.2, 0.28, 1.4, 5), PALETTE.wood, { at: [x, 0.7 * size, z], size: [size, size, size] }),
    part(new ConeGeometry(1.3, 2.6, 6), PALETTE.grassDark, { at: [x, 2.5 * size, z], size: [size, size, size] }),
    part(new ConeGeometry(0.95, 2, 6), PALETTE.grassLight, { at: [x, 3.8 * size, z], size: [size, size, size] }),
  ];
  return solid([
    ...Array.from({ length: 14 }, (_, i) =>
      box(i % 2 ? PALETTE.grassDark : PALETTE.grassLight, [60, 0.2, 2.75], [0, -0.1, 8.25 - i * 2.75]),
    ),
    // Lines
    line([18, 0.12], [0, -distance]),
    line([0.12, 5.5], [-6, -distance + 2.75]),
    line([0.12, 5.5], [6, -distance + 2.75]),
    line([12.12, 0.12], [0, -distance + 5.5]),
    line([0.24, 0.24], [0, 0]),
    // Goal
    part(new CylinderGeometry(0.08, 0.08, height, 6), PALETTE.light, { at: [-half, height / 2, -distance] }),
    part(new CylinderGeometry(0.08, 0.08, height, 6), PALETTE.light, { at: [half, height / 2, -distance] }),
    part(new CylinderGeometry(0.08, 0.08, half * 2 + 0.16, 6), PALETTE.light, { at: [0, height, -distance], turn: [0, 0, Math.PI / 2] }),
    // Stand and boards
    ...[0, 1, 2].map((row) => box(PALETTE.mid, [19, 0.75, 1.1], [0, 0.6 + row * 0.75, -17.2 - row * 1.1])),
    ...Array.from({ length: 6 }, (_, i) =>
      box([PALETTE.p1.main, PALETTE.light, PALETTE.p2.main][i % 3]!, [3.1, 0.7, 0.1], [(i - 2.5) * 3.15, 0.35, -15.8]),
    ),
    ...tree(-12.5, -17, 1.1),
    ...tree(-15.5, -20, 1.4),
    ...tree(12.8, -17.5, 1.2),
    ...tree(16, -20.5, 1.35),
    ...tree(-11, -23, 1.5),
    ...tree(11.4, -23, 1.6),
  ]);
}

/** The goal net, which bulges where the ball hits it. */
class Net {
  readonly lines: LineSegments;
  private readonly rest: Float32Array;
  private bulge: { x: number; y: number; age: number } | null = null;

  constructor() {
    const { half, height, distance } = GOAL;
    const [columns, rows] = [24, 9];
    const back = -distance - 1.5;
    const point = (c: number, r: number) => [(c / columns - 0.5) * half * 2, (r / rows) * height, back + 0.5 * (r / rows)] as const;
    const numbers: number[] = [];
    for (let c = 0; c <= columns; c++) {
      for (let r = 0; r <= rows; r++) {
        if (c < columns) numbers.push(...point(c, r), ...point(c + 1, r));
        if (r < rows) numbers.push(...point(c, r), ...point(c, r + 1));
      }
      numbers.push(...point(c, rows), point(c, rows)[0], height, -distance);
    }
    for (const x of [-half, half]) {
      for (let r = 0; r <= rows; r++) {
        const [, y, z] = point(0, r);
        numbers.push(x, y, z, x, y, -distance);
      }
    }
    this.rest = new Float32Array(numbers);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.rest.slice(), 3));
    this.lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    this.lines.frustumCulled = false;
  }

  hit(x: number, y: number): void {
    this.bulge = { x, y, age: 0 };
  }

  update(dt: number): void {
    if (!this.bulge) return;
    this.bulge.age += dt;
    const { x, y, age } = this.bulge;
    const depth = 0.8 * Math.exp(-age * 2.2) * Math.min(1, age * 12) * (0.75 + 0.25 * Math.cos(age * 14));
    const places = this.lines.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < places.count; i++) {
      const [px, py, pz] = [this.rest[i * 3]!, this.rest[i * 3 + 1]!, this.rest[i * 3 + 2]!];
      // Only the back of the net moves. The front is tied to the posts.
      const loose = Math.min(1, Math.max(0, -GOAL.distance - pz));
      places.setZ(i, pz - depth * loose * Math.exp(-((px - x) ** 2 + (py - y) ** 2) * 0.8));
    }
    places.needsUpdate = true;
    if (age > 3) this.bulge = null;
  }
}
