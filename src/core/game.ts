import type { PerspectiveCamera, Scene } from 'three';
import type { AudioPlayer } from './audio';
import type { GestureId, PlayerId, PlayerInput } from './input';
import type { GameStorage } from './storage';

export type GameModeId = string;
export type Quality = 'high' | 'medium' | 'low';

/** Something to pick after the mode, such as a lesson or a difficulty. */
export interface ModeOption {
  id: string;
  title: string;
  detail?: string;
  /** 0..3. Leave out if this option is not scored. */
  stars?: number;
}

export interface GameMode {
  id: GameModeId;
  title: string;
  players: { min: 1 | 2; max: 1 | 2 };
  optionsTitle?: string;
  options?: (storage: GameStorage) => ModeOption[];
}

export interface GameDefinition {
  id: string;
  title: string;
  summary: string;
  players: { min: number; max: number };
  /** Drives the camera setup check. */
  body: 'upper' | 'full';
  /** Only these detectors run. */
  gestures: GestureId[];
  /** Shown in the menu. */
  modes: GameMode[];
  /** Offered once, before a new player's first match. */
  firstTime?: { text: string; mode: GameModeId; option: string };
  /** `option` is the id of the chosen `ModeOption`, if the mode has any. */
  create(ctx: GameContext, mode: GameModeId, option?: string): Game;
}

export interface Game {
  /** `players` holds the real people. `dt` is in seconds. */
  update(dt: number, players: PlayerInput[]): void;
  /** `alpha` is how far time has moved towards the next update, 0..1. */
  render(alpha: number): void;
  /** Null while still playing. */
  result(): GameResult | null;
  dispose(): void;
}

export interface GameContext {
  /** Owned by this game. */
  scene: Scene;
  camera: PerspectiveCamera;
  audio: AudioPlayer;
  hud: Hud;
  rng: () => number;
  /** Saved on this device, separate for each game. */
  storage: GameStorage;
  /** How far behind the camera is, in seconds. Allow for it in reaction times. */
  inputDelay: () => number;
  quality: Quality;
  reducedMotion: boolean;
}

export interface GameResult {
  winner: PlayerId | 'draw' | null;
  scores: Partial<Record<PlayerId, number>>;
  headline: string;
  details?: string[];
  stars?: number;
}

export interface Bar {
  label: string;
  /** 0..1 */
  value: number;
}

/** Text over the 3D view. Setting the same thing again costs nothing. */
export interface Hud {
  /** The panel at a player's side of the screen. */
  player(id: PlayerId, panel: { name: string; score?: string; bars?: Bar[]; note?: string }): void;
  /** A short message by a player's panel, which fades. */
  callout(id: PlayerId, text: string, tone?: 'plain' | 'good' | 'bad'): void;
  /** Top centre: a clock or a score. */
  centre(text: string): void;
  /** Large text in the middle. Empty clears it. */
  announce(text: string): void;
  /** What to do now, with an optional row of steps. */
  task(text: string, steps?: { text: string; done: boolean }[]): void;
}
