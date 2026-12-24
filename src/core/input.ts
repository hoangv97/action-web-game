import type { Vec3 } from './vec';

/**
 * What a game knows about its players. Directions are as seen on the mirrored
 * screen: x is positive to the player's right, y is positive upwards.
 */
export type PlayerId = 'p1' | 'p2';
export const PLAYER_IDS: readonly PlayerId[] = ['p1', 'p2'];

/** The player's own left and right. */
export type Hand = 'left' | 'right';
export const HANDS: readonly Hand[] = ['left', 'right'];
export const otherHand = (hand: Hand): Hand => (hand === 'left' ? 'right' : 'left');

export type GestureId = 'punch' | 'guard' | 'dodge' | 'kick' | 'dive';

/** `straight` is a real punch whose type was unclear. */
export type PunchType = 'jab' | 'cross' | 'hook' | 'uppercut' | 'straight';

export interface Vec2 {
  x: number;
  y: number;
}

export type GestureEvent =
  | { type: 'punch'; timeMs: number; hand: Hand; punch: PunchType; target: 'head' | 'body'; power: number }
  | { type: 'dodge'; timeMs: number; direction: 'left' | 'right' | 'down' }
  | { type: 'kick'; timeMs: number; foot: Hand; aim: Vec2; power: number }
  | { type: 'dive'; timeMs: number; reach: Vec2 };

export type Joint =
  | 'head'
  | `${Hand}${'Shoulder' | 'Elbow' | 'Wrist' | 'Hip' | 'Knee' | 'Ankle' | 'Foot'}`;

/** Metres. The floor is y = 0, the middle of the picture x = 0, and z points out of the screen. */
export type BodyPose = Record<Joint, Vec3>;

export interface PlayerInput {
  id: PlayerId;
  /** False while tracking is lost. */
  present: boolean;
  /** Smoothed joints, for the avatar. */
  pose: BodyPose;
  /** The front hand, which throws the jab. */
  lead: Hand;
  guard: boolean;
  /** -1..1 from neutral. */
  lean: Vec2;
  /** From each shoulder, in arm lengths. */
  hands: Record<Hand, Vec2>;
  /** New since the last update. */
  events: GestureEvent[];
}
