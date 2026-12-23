# Motion Games

A browser game for two people, controlled by body movement through one webcam. Both players stand side by side in front of the same screen. The first two games are **boxing** (matches and practice lessons) and a **football penalty shootout**, in a low-poly 3D style.

**Status:** M1, the tracking prototype, is built and passes its tests with simulated players. It still has to pass the [M1 gate](docs/01-build-plan.md#m1-gate) with two real people on the laptop. There is no game yet.

## Run it

Needs Node 24 or newer, pnpm, and Chrome.

```
pnpm install
pnpm dev        # downloads the pose models the first time (46 MB), then open the address it prints
pnpm check      # type check, lint, unit and browser tests, all at once
```

The app opens the tracking lab with two players driven by the keyboard. The keys are shown on screen. Press **Use camera** to track real people, and the key left of `1` to hide the panel. See [running the M1 trial](docs/06-testing.md#running-the-m1-trial). To run the browser tests in Edge, set `PW_CHANNEL=msedge`.

## Docs

| Doc | Read it for |
|---|---|
| [Build plan](docs/01-build-plan.md) | Scope, milestones, finish lines, risks |
| [Architecture](docs/02-architecture.md) | Modules, data flow, shared types |
| [Motion detection](docs/03-motion-detection.md) | Tracking two people, calibration, gesture rules |
| [Game designs](docs/04-game-designs.md) | Boxing, practice lessons, penalty shootout |
| [Adding a game or lesson](docs/05-adding-a-game.md) | How to extend the project |
| [Testing](docs/06-testing.md) | Automated tests and the camera play-test checklist |
| [Art direction](docs/07-art-direction.md) | Low-poly rules, palette, scenes, budgets |

## What you need to play

- A laptop or PC with a webcam, a GPU and a current desktop browser
- About 2.5 to 3 m between the players and the camera, with clear space around each player
- Even lighting from the front, not a bright window behind the players

Camera video is processed on the device. It is never uploaded or saved. MediaPipe, the tracking library, tries to send usage statistics to Google; the app blocks that.
