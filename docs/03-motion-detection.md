# Motion detection

[Back to README](../README.md) · Types are defined in [architecture](02-architecture.md#shared-types)

All numbers here are **starting values**. They live in `src/gestures/thresholds.ts`. So far they have only been checked against simulated players, and real recordings will change them.

## Camera setup

| Item | Starting value |
|---|---|
| Resolution | 1280 x 720 at 30 fps; 640 x 480 on low quality |
| Distance | 2.5 to 3 m |
| Pose model | "Full", with "lite" and "heavy" as options |
| People tracked | 2 (1 in solo) |

The setup screen shows two outlines to stand in. It checks that the needed body parts are visible (`upper` or `full`), that the players are far enough apart, and that the camera delivers enough frames.

The preview is mirrored, like a mirror. Only the picture is flipped: `left` and `right` always mean the player's own left and right.

## Telling the players apart

MediaPipe does not promise to return people in the same order each frame, so order is never used as identity.

1. At setup, the person on the left of the mirrored picture is P1 and the other is P2.
2. For each new frame, predict where each player's hips should be from recent movement.
3. Choose the pairing with the lowest total distance, with a penalty for a changed body size.
4. Reject a match that jumps too far. Treat that player as missing instead.
5. If a player is missing for 1 second, pause and show where to stand. Resume with a countdown.

Bystanders are ignored once both players are locked. The setup screen asks others to stay out of view.

## Calibration

Players hold a neutral pose for 2 seconds. The game stores shoulder width, torso length, arm length, neutral head and hip position, and stance.

- Distances are measured in body units (arm or torso lengths), so children and adults use the same rules.
- **Stance** decides which hand is the jab and which is the cross. It is read from the feet when they are visible. Otherwise the player picks left- or right-handed on the setup screen. The detected stance is always shown and can be changed.
- If a player moves too much while calibrating, it restarts.

## Smoothing

| Use | Filter |
|---|---|
| Avatars | One Euro filter: steady at rest, quick when moving |
| Gesture speed | Light filter only, because smoothing adds delay |
| Low-visibility joints | Hold the last good position briefly, then relax to neutral |

## Gesture events

Every detector follows the same cycle, so one movement gives one event:

```
ready -> (passes start threshold) -> active -> fire once -> (passes release threshold) -> cooldown -> ready
```

### Punch

A punch starts when a wrist leaves the guard area faster than 2.5 arm lengths per second. It fires when the wrist slows after a strike, and at the latest 480 ms after it started. The hand also slows briefly between a wind-up and the strike, so slowing only counts once the path looks like a punch or the hand has rested for 100 ms. Power comes from peak speed.

The type is chosen from the path between start and finish:

| Type | Hand | Path | Elbow at finish |
|---|---|---|---|
| Jab | Lead | Mostly straight | Opens past about 140° |
| Cross | Rear | Mostly straight, shoulders rotate | Opens past about 140° |
| Hook | Either | Curves sideways across the body | Bent, about 60° to 120°, near shoulder height |
| Uppercut | Either | Starts below the chest and rises | Bent, about 50° to 110° |

- **Target** is `body` when the wrist finishes below chest height, otherwise `head`. A body shot is therefore any type with a low target, not a separate type.
- Each type gets a score. If the best score is low, or the top two are close, the result is `straight`.
- An arm returning to guard never counts as a punch.

**Hardest case:** a punch straight at the camera hardly moves in the picture, and depth from one camera is noisy. The detector uses two clues: estimated 3D arm extension and elbow angle. A third, the forearm appearing shorter in the picture, will be added if the laptop trial shows it is needed. M1 tests this first. If it stays weak, players will be asked to stand turned slightly inwards, which makes straight punches easier to see.

### Guard and dodge

| Gesture | Rule |
|---|---|
| Guard | Both wrists within 0.4 arm lengths of the head and above the shoulders, held for 100 ms |
| Dodge left or right | Head moves sideways more than 0.35 torso lengths from neutral, with the shoulders following |
| Dodge down | Head drops more than 0.3 torso lengths |

### Kick and dive

| Gesture | Rule |
|---|---|
| Kick | Ankle speed relative to the hip passes 3 leg lengths per second, then peaks. Fires at the peak |
| Kick aim | Sideways from the swing direction, height from how high the foot finishes |
| Dive | Hips shift or torso leans more than 0.3 torso lengths, or a hand reaches out quickly |
| Dive reach | The furthest hand position, mapped to a point in the goal |

Neutral position drifts slowly while a player stands still, so stepping a little sideways during a game does not become a permanent dodge.

## Delay

Total delay is camera, detection, gesture confirmation and display added together. M1 measures it by filming the player and the screen together with a phone. Until then the design assumes about 150 to 250 ms. Keeper and dodge timing windows are widened by the measured value.

## Debug overlay and recorder

Built in M1 and kept in the app behind a key:

- Skeletons with P1/P2 labels, joint visibility (faint when unsure), detection rate and picture age
- Live gesture scores and the reason a type was chosen
- Record and replay of body points as JSON
- A scripted trial that asks for each move, scores the answers and saves a labelled recording

Labelled recordings become [test fixtures](06-testing.md#recorded-fixtures), so changing a threshold shows immediately what improved and what broke.
