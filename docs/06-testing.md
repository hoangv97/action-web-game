# Testing

[Back to README](../README.md)

## What can be checked where

| Check | Development VM | Laptop with webcam |
|---|---|---|
| Game rules, lessons, detectors, tracker | Yes | Yes |
| Full games with simulated players | Yes | Yes |
| Real tracking accuracy | No | **Yes** |
| Delay and frame rate | No | **Yes** |
| Whether it is fun | No | **Yes** |

Passing tests on the VM do not show that camera play works. Only the laptop can show that.

## Input without a camera

**Simulator:** produces body poses, not finished gestures, so the tracker and detectors are tested too. The keyboard drives it for development, and scripts drive it for tests.

| Action | P1 | P2 |
|---|---|---|
| Lead / rear punch | F / G | K / L |
| Hold for hook / uppercut / body | Q / E / C | U / O / M |
| Guard | S | Down arrow |
| Dodge left / right / down | A / D / X | Left / Right / Right Shift |
| Kick | R | P |

In the penalty game, the dodge keys aim the kick or choose the dive.

**Recordings:** real body-point sequences captured on the laptop and replayed anywhere.

## Automated tests

| Layer | Tool | Examples |
|---|---|---|
| Rules | Vitest | Hook against guard, uppercut against a duck, combo timing, sudden death |
| Lessons | Vitest | Every lesson is valid and can be finished |
| Tracker | Vitest | People cross over, one disappears, detection order flips |
| Detectors | Vitest | Each move fires once with the right type; returning to guard does not fire |
| Full games | Playwright | Menu to results in every mode, with simulated players |
| Boundaries | Lint | Games do not import from `vision/`; rules do not import Three.js |

`pnpm check` runs type checking, lint, unit tests and browser tests at the same time, since they do not depend on each other. It fails if any of them fails. Playwright's worker count is capped so the machine is not overloaded.

### Recorded fixtures

Trial recordings from M1 live in `tests/fixtures/`. `pnpm test` scores every one with the current detectors, and fails if one drops below the [M1 gate](01-build-plan.md#m1-gate). There are none yet. Record at least two people of different heights, one of them left-handed if possible. Keep some recordings out of tuning, so that the results are honest.

## Running the M1 trial

On the laptop, in the project folder:

1. Run `pnpm install`, then `pnpm dev`, and open the `localhost` address it prints. If the model download is blocked, copy `public/mediapipe/` from a machine that has it.
2. Press **Use camera** and allow it. Stand side by side, about 2.5 to 3 m away, with your whole bodies in view.
3. Stand still in your fighting stance until the message disappears. Check that the lab shows the correct leading hand for each player. If not, set it and press **Calibrate again**.
4. Note the poses per second. Below 24, try the `lite` model, then 480p.
5. Move around for 2 minutes and count how often the P1 and P2 labels swap.
6. Press **Start trial** and do each move when the screen says "now!". The player who is not named stands still.
7. The report appears at the end and the recording downloads. It contains body points, not pictures. Put it in `tests/fixtures/`.

A failed trial is still useful: its recording shows exactly what to tune.

## Play-test checklist

Run on the laptop at M1, M3a, M3b, M4 and M5. Write down the numbers, not just pass or fail.

**Before starting**
- [ ] Laptop model, processor, graphics chip, webcam and browser noted
- [ ] Floor clear, players an arm's length plus a gap apart
- [ ] App opened on `localhost` or HTTPS, camera allowed

**Tracking (M1)**
- [ ] Two people move for 2 minutes: pose rate and number of P1/P2 swaps
- [ ] One person leaves and returns: correct identity afterwards
- [ ] Each person throws 10 each of jab, cross, hook, uppercut and body shot (100 in total): detected, correct type
- [ ] Each person kicks 25 times: detected
- [ ] False triggers counted throughout
- [ ] Delay measured from a phone video showing the player and the screen
- [ ] Repeated in dimmer light

**Boxing match (M3a)**
- [ ] Full match, two players, then solo at each level
- [ ] Guard and every dodge work when used in time
- [ ] A left-handed player gets the correct jab and cross

**Boxing practice (M3b)**
- [ ] All lessons finished by one player, and at least three by two players
- [ ] Tips match what the player did wrong
- [ ] Stars are still there after a reload

**Penalty (M4)**
- [ ] Full shootout, two players, then solo
- [ ] Aim matches the kick; saves feel possible but not easy
- [ ] Roles swap correctly while players stay in place

**Performance (M5)**
- [ ] 50+ fps in the production build with two players tracked, measured over 10 minutes
- [ ] Works with the network disconnected after loading
