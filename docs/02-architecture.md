# Architecture

[Back to README](../README.md)

## Data flow

```
webcam | recording | simulator     PoseSource (interchangeable)
        |  PoseFrame: 0-2 unlabelled people
        v
player tracker                     stable P1/P2, smoothing, calibration
        |
        v
gesture detectors                  punch, guard, dodge, kick, dive
        |  PlayerInput[]           <- the only thing a game sees
        v
active game rules                  fixed-step logic, no 3D code
        |
        v
game view                          Three.js scene, HUD, audio
```

With the webcam, pose detection runs in a web worker. MediaPipe's detection call blocks the thread it runs on, so running it on the main thread would make rendering stutter.

## Technology

| Need | Choice | Why |
|---|---|---|
| Language and build | TypeScript, Vite, pnpm, one package | Fast to start; no monorepo overhead |
| 3D | Three.js | Mature, and well suited to low-poly scenes built in code |
| Body tracking | MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`) | 33 points per person, more than one person, runs in the browser |
| Menus and HUD | Plain HTML and CSS | Few screens; a UI framework is not needed |
| Unit tests | Vitest | Shares the Vite setup |
| Browser tests | Playwright | Can play full games with simulated input |

Exact versions are pinned in the lockfile. TypeScript stays on 6.0 until `typescript-eslint` supports version 7. The pose model and WASM files are served by the app, not a CDN, so it works offline and cannot change unexpectedly.

## Folders

```
src/
  core/       game and input types, game loop, input buffer, puppet, audio, storage
  vision/     PoseSource implementations, worker, tracker, calibration, setup check, session
  gestures/   pure detectors, plus thresholds
  lab/        tracking lab: overlay, recorder, scored trial
  render/     Three.js setup, low-poly palette and materials, avatar parts, effects
  ui/         the app and its screen flow, HUD, settings
  games/
    registry.ts
    boxing/   rules, view, punch table, lessons/
    penalty/  rules, view
    dodgeball/
public/       pose model and WASM files
tests/        unit, recorded fixtures, e2e
```

## Rules

1. **Games never import from `vision/`.** They receive `PlayerInput` and nothing else. A lint rule enforces this.
2. **Rules and view are separate.** Rules are plain TypeScript with no Three.js, so matches can be tested without a browser.
3. **Detectors are pure.** The same pose history always gives the same result, so recordings make reliable tests.
4. **Randomness comes from `ctx.rng`.** A seeded match can be replayed exactly.
5. **Computer opponents produce `PlayerInput` too.** Game rules cannot tell a person from the computer.

The `Puppet` in `core/` is a body moved by code. The simulator, computer opponents and the boxing coach all use it, so a move looks the same everywhere.

## Shared types

These are the reference definitions. Other docs use the same names.

### Input

```ts
type PlayerId = 'p1' | 'p2';
type Hand = 'left' | 'right';            // the player's own left and right
type GestureId = 'punch' | 'guard' | 'dodge' | 'kick' | 'dive';

interface PoseFrame { timeMs: number; people: RawPose[]; aspect: number; }
interface RawPose { image: Landmark[]; world: Landmark[]; }   // 33 points each
interface Landmark { x: number; y: number; z: number; visibility: number; }

interface PoseSource {
  start(): Promise<void>;
  stop(): void;
  onFrame(listener: (frame: PoseFrame) => void): void;
}

interface PlayerInput {
  id: PlayerId;
  present: boolean;                      // false while tracking is lost
  pose: BodyPose;                        // smoothed joints, drives the avatar
  lead: Hand;                            // the front hand, which throws the jab
  guard: boolean;
  lean: { x: number; y: number };        // -1..1 from neutral
  hands: Record<Hand, { x: number; y: number }>;  // relative to shoulders, in arm lengths
  events: GestureEvent[];                // new since the last update
}

type GestureEvent =
  | { type: 'punch'; timeMs: number; hand: Hand; punch: PunchType;
      target: 'head' | 'body'; power: number }
  | { type: 'dodge'; timeMs: number; direction: 'left' | 'right' | 'down' }
  | { type: 'kick'; timeMs: number; foot: Hand; aim: { x: number; y: number }; power: number }
  | { type: 'dive'; timeMs: number; reach: { x: number; y: number } };

type PunchType = 'jab' | 'cross' | 'hook' | 'uppercut' | 'straight';
```

`straight` is the fallback for a real punch whose type is unclear. `power` is 0 to 1. `BodyPose` maps joint names to 3D positions. Guard is a held state, not an event.

Directions in `PlayerInput` are as seen on the mirrored screen: x is positive to the player's right and y is positive upwards.

### Games

```ts
type GameModeId = string;                // 'versus', 'solo', 'practice', ...
interface GameMode {
  id: GameModeId;
  title: string;
  players: { min: 1 | 2; max: 1 | 2 };
  optionsTitle?: string;
  options?: (storage: GameStorage) => ModeOption[];   // e.g. lessons or difficulty levels
}
interface ModeOption { id: string; title: string; detail?: string; stars?: number; }

interface GameDefinition {
  id: string;
  title: string;
  summary: string;
  players: { min: number; max: number };
  body: 'upper' | 'full';                // drives the camera setup check
  gestures: GestureId[];                 // only these detectors run
  modes: GameMode[];                     // shown in the menu
  firstTime?: { text: string; mode: GameModeId; option: string };  // offered once to new players
  create(ctx: GameContext, mode: GameModeId, option?: string): Game;
}

interface Game {
  update(dt: number, players: PlayerInput[]): void;
  render(alpha: number): void;
  result(): GameResult | null;           // null while still playing
  dispose(): void;
}

interface GameContext {
  scene: Scene;                          // Three.js scene owned by this game
  camera: PerspectiveCamera;
  audio: AudioPlayer;
  hud: Hud;
  rng: () => number;
  storage: GameStorage;                  // saved on this device, separate per game
  inputDelay: () => number;              // how far behind the camera is, in seconds
  quality: Quality;                      // 'high' | 'medium' | 'low'
  reducedMotion: boolean;
}

interface GameResult {
  winner: PlayerId | 'draw' | null;
  scores: Partial<Record<PlayerId, number>>;
  headline: string;
  details?: string[];
  stars?: number;
}
```

## Timing

- Game rules step at a fixed 60 updates per second. Rendering runs at the display rate and blends between steps (`alpha`).
- Poses arrive more slowly than either. Avatars interpolate between poses, and each gesture event is delivered to exactly one update.
- If detection falls behind, old camera frames are dropped. The newest frame always wins.

## Screen flow

```
Menu -> game and mode -> safety + camera setup -> calibration -> countdown -> play -> results
                                                                    ^            |
                                                                    +-- pause <--+  player lost
```

Calibration is kept between rematches. **New players** on the results screen and **Measure players again** on the pause screen repeat it.

The tracking lab is a separate page at `/#lab`.

## Privacy

Camera frames stay in memory and are discarded after detection. Recordings for testing contain body points only. The app sends nothing to other sites.

MediaPipe has no setting to turn off its usage statistics, so the app blocks them in two ways: a Content-Security-Policy limits connections to the app's own server, and the worker refuses requests to other sites. Any server that hosts the app should send the same policy header as `vite.config.ts`.
