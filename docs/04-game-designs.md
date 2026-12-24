# Game designs

[Back to README](../README.md) · Gesture rules are in [motion detection](03-motion-detection.md)

Numbers are starting values for balancing.

## Shared rules

- Text and icons must be readable from 3 m.
- Every detected move gets instant feedback: a sound, an effect and its name on the HUD.
- Losing a player pauses the game, and it resumes with a countdown.
- A safety screen appears first: clear the floor, stay in your zone, keep an arm's length plus a gap between you.
- Menus use mouse and keyboard in v1.

# Boxing

| Mode | Players |
|---|---|
| Versus | 2 |
| Solo, against the computer | 1 |
| Practice | 1 or 2 |

Needs the upper body in view. Both players face the screen and punch towards it, **never towards each other**. On screen their fighters face each other in the ring, seen from the side.

## Match

- Three rounds of 60 seconds, 20 seconds of rest between them
- 100 health and 100 stamina each
- Win by knockout at 0 health, otherwise by total damage dealt. Equal damage is a draw
- Stamina recovers when not punching, faster in guard. A punch without enough stamina, or thrown before that hand has recovered, does half damage

## Punches

| Punch | Damage | Stamina cost | Recovery | Strength |
|---|---|---|---|---|
| Jab | 4 | 4 | 0.25 s | Quick; starts combos |
| Cross | 8 | 8 | 0.45 s | Strong straight punch |
| Hook | 10 | 11 | 0.55 s | Goes around a guard: guard blocks only half as much |
| Uppercut | 13 | 15 | 0.70 s | Beats a ducking opponent; costly if missed |
| Straight (type unclear) | 5 | 6 | 0.35 s | Fallback, so a real punch is never ignored |

- Damage is scaled from 0.7 to 1.3 by power.
- **Body shots:** any punch aimed low does 70% damage, also removes 8 stamina, and gets under a high guard.
- These values live in one punch table. A new type, such as an overhand, needs a table row, a classifier rule and an animation.

## Defence

| Action | Effect |
|---|---|
| Guard | Head punches do 25% damage; hooks do 60% |
| Dodge left or right | Avoids straight punches and uppercuts |
| Dodge down | Avoids jabs, crosses, straights and hooks to the head; uppercuts still land |

Each punch takes 0.28 seconds to arrive, plus the measured camera delay, so the other player can react. Guard does not protect the body. The computer shows a warning before each of its punches.

## Combos

Each punch must follow the previous one within 0.8 seconds, and every punch must land.

| Combo | Bonus damage |
|---|---|
| Jab, cross | +3 |
| Jab, cross, hook | +7 |
| Body shot, uppercut | +6 |

The longest matching combo counts. Combos are a data table too.

## Computer opponent

Three levels that differ in reaction time, guard habit and combo use. It produces the same input as a person, so it follows the same rules.

## Practice mode

Pick a lesson from a list and train with a low-poly coach holding pads. One player, or two side by side doing the same lesson with separate scores. There is no health and no knockout.

| # | Lesson | Teaches |
|---|---|---|
| 1 | Stance and guard | Neutral stance, hands up, holding the guard |
| 2 | Jab | Lead straight, returning to guard |
| 3 | Cross | Rear straight with a shoulder turn |
| 4 | Jab-cross | First combo and its timing |
| 5 | Hooks | Left and right hook |
| 6 | Uppercuts | Left and right uppercut |
| 7 | Body shots | Aiming low, coming back to guard |
| 8 | Defence | Guard and dodge when the coach attacks |
| 9 | Combos | Jab-cross-hook, body shot-uppercut |
| 10 | Pad work | 60 seconds of random calls, mixing everything |
| 11 | Low then high | Body shot, then head |

**Flow:** the coach demonstrates, the player copies at their own pace, then a timed drill, then the result. Lessons may leave out parts that do not fit; lesson 1 has holds in place of a timed drill, for example.

**Feedback:** name the move that was seen and give one tip, such as "That was a cross. Use your front hand." A `straight` is accepted as a jab or cross if the correct hand was used, so unclear tracking does not punish the player.

**Stars:** the score is the share of correct moves. Timed steps also need the move inside the time window.

| Stars | Correct |
|---|---|
| 1 | Lesson finished |
| 2 | 70% |
| 3 | 90% |

**Two players:** each step moves on when both are done, or 10 seconds after the first finishes. The moves that were left count as mistakes.

**Stuck:** a step also ends after 90 seconds, so a move the camera cannot see never blocks a lesson.

**Progress:** best stars per lesson are saved on the device for the machine as a whole, since there are no accounts. All lessons are open from the start. Before the first match, new players are offered lesson 1.

Lessons are data files. See [adding a lesson](05-adding-a-game.md#adding-a-boxing-lesson).

# Penalty shootout

| Mode | Players |
|---|---|
| Versus | 2 |
| Solo, against the computer | 1 |

Needs the full body in view, feet included. Players stay on their own side of the room and never kick towards each other. Only the roles swap.

## One kick

1. Roles are shown: kicker and keeper.
2. The whistle blows. A kick before it does not count and is retaken.
3. The kicker kicks within 8 seconds, or the kick counts as missed.
4. The ball flies for 0.9 seconds, plus the measured camera delay.
5. The keeper dives while the ball is in flight. A dive before the kick is locked in, so guessing early is a gamble.
6. Goal, save, post or miss is shown, then the roles swap.

| Kick | Effect |
|---|---|
| Swing direction | Left or right aim |
| Foot height at the finish | Shot height |
| Speed | Shot power. A strong kick is harder to save, but aim spreads more and very high shots can miss |

A shot is saved if the keeper's hands or body are close enough to the ball when it reaches the line. The save area is slightly smaller for powerful shots.

## Winning

Five kicks each. It ends early if one player cannot catch up. If level, sudden death continues in pairs until one scores and the other does not.

## View

The camera sits behind the kicker, looking at the goal. The keeper player's avatar is seen from the front, and moves to the same side of the screen as the player does.

## Solo

The player alternates between kicking against a computer keeper and saving shots from a computer kicker. Three difficulty levels.

# Dodge Ball

| Mode | Players |
|---|---|
| Versus | 2 |
| Solo | 1 |

Needs the upper body in view. Balls fly at every player at the same moment. Lean away from a ball at one side, and duck under a bar. Three hits and you are out. The balls get faster and more frequent for 75 seconds.

With two players, the last one standing wins; if both go out on the same ball, it is a draw. Alone, the number of dodges is the score, and the best is saved.
