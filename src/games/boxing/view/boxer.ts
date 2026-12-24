import { Vector3 } from 'three';
import type { GameContext } from '../../../core/game';
import type { BodyPose, Hand, Joint, PlayerInput } from '../../../core/input';
import { Puppet } from '../../../core/puppet';
import { lerp, sub } from '../../../core/vec';
import { Avatar, type HandWear } from '../../../render/avatar';
import type { Effects } from '../../../render/effects';
import type { Outfit } from '../../../render/palette';
import { attackMove, type PunchEvent } from '../rules/moves';

const ARMS: Joint[] = ['leftShoulder', 'rightShoulder', 'leftElbow', 'rightElbow', 'leftWrist', 'rightWrist'];

interface BoxerOptions {
  /** Metres. */
  x: number;
  z?: number;
  /** Radians. 0 faces the player, like a mirror. */
  turn: number;
  handWear?: HandWear;
}

/** A boxer on screen: the tracked pose, with a clear strike on top of each recognised punch. */
export class Boxer {
  readonly avatar: Avatar;
  private readonly strike = new Puppet();
  private pose: BodyPose | null = null;
  private lead: Hand = 'left';
  private crouch = 0;
  private push = 0;
  private fall = 0;
  private fallen = false;
  private readonly home: Vector3;
  private readonly forward: Vector3;
  private readonly mirrored: boolean;

  constructor(
    { scene, quality }: GameContext,
    outfit: Outfit,
    { x, z = 0, turn, handWear = 'gloves' }: BoxerOptions,
    private readonly effects: Effects,
    private readonly trailColour: number,
  ) {
    this.avatar = new Avatar(outfit, { handWear, quality });
    this.home = new Vector3(x, 0, z);
    this.forward = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    this.mirrored = turn === 0;
    this.avatar.root.position.copy(this.home);
    this.avatar.root.rotation.y = turn;
    scene.add(this.avatar.root);
  }

  follow({ pose, lead, lean }: Pick<PlayerInput, 'pose' | 'lead' | 'lean'>): void {
    this.pose = pose;
    this.lead = lead;
    this.crouch = Math.max(0, -lean.y);
  }

  throwPunch({ punch, hand, target }: Pick<PunchEvent, 'punch' | 'hand' | 'target'>): void {
    this.strike.perform(attackMove({ punch: punch === 'straight' ? 'jab' : punch, hand, target }), 0.12);
  }

  /** Knocks the boxer back a little. */
  hit(strength: number): void {
    this.push = Math.min(0.35, this.push + 0.12 + 0.2 * strength);
  }

  knockDown(): void {
    this.fallen = true;
  }

  /** Where a punch lands, in the scene. */
  place(target: 'head' | 'body'): Vector3 {
    return this.avatar.root.position.clone().add(new Vector3(0, target === 'head' ? 1.5 : 1.1, 0)).addScaledVector(this.forward, 0.15);
  }

  update(dt: number): void {
    this.strike.step(dt * 1000);
    this.push *= Math.exp(-dt * 7);
    if (this.fallen) this.fall = Math.min(1, this.fall + dt * 1.6);
    if (!this.pose) return;

    const effort = Math.min(1, this.strike.effort * 1.6);
    this.avatar.show(effort > 0.01 ? withArms(this.pose, this.strike.bodyPose(), effort) : this.pose, {
      mirrored: this.mirrored,
      centred: true,
      planted: { crouch: this.crouch, lead: this.lead },
    });
    const { root } = this.avatar;
    const step = this.mirrored ? 0 : 0.2 * effort - this.push;
    root.position.copy(this.home).addScaledVector(this.forward, step - this.fall * 0.5);
    root.rotation.x = 0;
    if (this.fall > 0) {
      const eased = this.fall * this.fall;
      root.rotation.z = Math.sign(this.forward.x || 1) * eased * 1.45;
      root.position.y = 0.12 * eased;
    }
    if (this.strike.effort > 0.35) {
      root.updateMatrixWorld();
      for (const hand of ['left', 'right'] as const) {
        if (this.reaching(hand)) this.effects.trail([this.avatar.hands[hand].getWorldPosition(new Vector3())], this.trailColour);
      }
    }
  }

  private reaching(hand: Hand): boolean {
    const pose = this.strike.bodyPose();
    const { x, y, z } = sub(pose[`${hand}Wrist`], pose[`${hand}Shoulder`]);
    const other = hand === 'left' ? 'right' : 'left';
    const rest = sub(pose[`${other}Wrist`], pose[`${other}Shoulder`]);
    return Math.hypot(x + rest.x, y - rest.y, z - rest.z) > 0.12;
  }
}

/** The tracked body with another pose's arms. */
function withArms(body: BodyPose, arms: BodyPose, amount: number): BodyPose {
  const mixed = { ...body };
  const chest = lerp(body.leftShoulder, body.rightShoulder, 0.5);
  const from = lerp(arms.leftShoulder, arms.rightShoulder, 0.5);
  for (const joint of ARMS) {
    const { x, y, z } = sub(arms[joint], from);
    mixed[joint] = lerp(body[joint], { x: chest.x + x, y: chest.y + y, z: chest.z + z }, amount);
  }
  return mixed;
}
