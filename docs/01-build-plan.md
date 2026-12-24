# Build plan

[Back to README](../README.md)

## Goal

Two people play motion-controlled games together using one ordinary webcam. The platform must make a third, fourth and fifth game cheap to add.

## Decisions

| Topic | Decision | Consequence |
|---|---|---|
| Players | Two people, one webcam, one screen | No server or networking |
| Play device | A physical laptop or PC with a webcam | The development VM has no camera or GPU, so camera results are only measured on the laptop |
| Art style | Low-poly 3D everywhere | See [art direction](07-art-direction.md) |
| Football | Penalty shootout | Kicker against goalkeeper, then swap |
| Boxing | Several punch types, plus practice mode | Punch classification is a main technical risk |

## In scope for v1

- Boxing: versus, solo and practice modes
- Penalty shootout: versus and solo modes
- Dodge Ball, a small game that proves new games are cheap to add
- Camera setup, calibration and automatic pause when a player is lost
- Simulated input, so everything can be developed without a camera

## Out of scope for v1

Online play, phones and tablets, accounts, more than two players, gesture-controlled menus, commissioned character art and realistic textures.

## Milestones

Each milestone ends with something that can be run and checked.

**Status: M0 to M6 are built and pass their tests with simulated players.** The parts that need a camera, a GPU or real people are still open: the M1 gate, balancing (M3a, M3b, M4) and 50+ fps (M5).

| # | Deliverable | Done when |
|---|---|---|
| M0 | Project scaffold, checks, simulated input | The app opens and the keyboard drives two fake players |
| M1 | **Tracking prototype** with debug overlay and recorder | The [M1 gate](#m1-gate) passes on the laptop |
| M2 | Platform: menu, setup, calibration, game registry, low-poly art kit, avatars | Both avatars mirror their players; losing a player pauses the game |
| M3a | Boxing match | A full match can be played by two people and solo |
| M3b | Boxing practice mode | All 10 lessons can be completed by one or two players; an 11th is added with only a data file and its index line |
| M4 | Penalty shootout | A full shootout can be played by two people and solo |
| M5 | Polish: sound, effects, quality settings, packaging | The production build runs at 50+ fps on the laptop with two players tracked |
| M6 | Extension check: one tiny third game | It is added without changing `src/core/` or `src/vision/` |

M3b depends on M3a. M4 depends only on M2, so it can be done before or alongside boxing.

### M1 gate

**Status: built, waiting for a run on the laptop.** The [trial](06-testing.md#running-the-m1-trial) measures everything here except swaps, which someone has to watch for.

Everything depends on tracking quality, so this was planned as a go/no-go point before any game work. It was decided to build the games first and run the gate afterwards. If the gate fails, the detectors and the balance numbers change; the games should not have to.

| Measure | Target |
|---|---|
| Pose updates with two people in view | 24 or more per second |
| P1/P2 swaps in 2 minutes of movement | 0 |
| Punches detected, out of 100 scripted (20 each: jab, cross, hook, uppercut, body shot) | 90 or more |
| Detected punches given the right type | 80% or more |
| Kicks detected, out of 50 scripted | 45 or more |
| False triggers across the whole session | 5 or fewer |

If it misses, try these in order and measure again after each:

1. Switch pose model: lighter if too slow, heavier if inaccurate
2. Lower the camera resolution
3. Run one image crop per player
4. Merge the punch types that are confused most often

## Risks

| Risk | Response |
|---|---|
| Tracking two people is too slow on the laptop | M1 gate, web worker, quality settings, CPU/GPU option |
| Punch types are confused, mainly jab with cross and straight with hook | Per-type accuracy measured in M1; practice lessons; unclear moves become a basic straight |
| Players overlap or swap identity | Marked standing zones, motion-based matching, automatic pause |
| MediaPipe fails inside a worker or on some GPUs | Test in M1; fall back to the main thread or CPU |
| Movement feels delayed | Measure delay in M1; allow for it in keeper and dodge timing |
| Players hit each other or furniture | Spacing check and safety screen before every session |
| Camera is blocked on the laptop | Browsers allow cameras only on `localhost` or HTTPS; run locally or host with HTTPS |

## Needed from you

- The laptop's processor, graphics chip and webcam model
- Two people for about an hour, following [testing on the camera machine](06-testing.md#testing-on-the-camera-machine)
