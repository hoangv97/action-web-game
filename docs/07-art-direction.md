# Art direction: low-poly 3D

[Back to README](../README.md)

## Style rules

1. **Facets are visible.** Flat shading everywhere, with no smoothing.
2. **Solid colours only.** No photo textures, and no gradients on objects.
3. **One palette.** Every game uses the shared colours, so they look like one set.
4. **Chunky shapes.** Exaggerate what matters: heads, gloves, boots, the ball.
5. **Readable from 3 m.** If a move cannot be understood from across the room, simplify it.

## Palette

Starting colours, defined once in `src/render/`:

| Use | Colour |
|---|---|
| P1 main / dark | `#FF6B3D` / `#B83A1B` |
| P2 main / dark | `#2FA8E0` / `#17618C` |
| Neutral light / mid / dark | `#F4EFE6` / `#8D93A1` / `#232838` |
| Grass light / dark | `#7CC45A` / `#5FA847` |
| Ring canvas | `#E8DCC0` |
| Highlight (combos, stars) | `#FFD23F` |

P1 is warm and P2 is cool. Kits also differ by pattern, stripes for P1 and a solid block with a chest band for P2, so colour is never the only cue. Skin tone and hair are varied from a small set.

## Characters

Characters are made of separate faceted parts: head, torso, hips, upper and lower arms, upper and lower legs, hands and feet. Each part follows the tracked joints.

- No skinned mesh, so noisy tracking cannot stretch the body
- Fixed bone lengths: tracking sets the angles, the character keeps its proportions
- Feet stay on the ground unless the player kicks or dives
- Oversized gloves in boxing; boots and keeper gloves in football
- Joints hidden from the camera ease back to a neutral pose
- In boxing, the player's movement is turned to face the opponent, and a recognised punch adds a clear strike animation on top

The practice coach uses the same parts with neutral colours and two large pads.

## Scenes

| Scene | Elements |
|---|---|
| Menu | Slowly turning low-poly island with a small ring and a small goal |
| Boxing ring | Canvas, ropes, corner posts, overhead lights, blocky crowd in shadow |
| Practice gym | The ring without a crowd, punch bags, coach |
| Penalty pitch | Two-tone grass strips, goal with a net that reacts, faceted ball, stands, trees |

## Effects

| Moment | Effect |
|---|---|
| Jab, cross | Short straight trail |
| Hook | Curved sideways trail |
| Uppercut | Rising trail |
| Hit | Polygon shards, small camera shake |
| Blocked | Grey shards, dull sound |
| Combo | Yellow burst and combo name |
| Goal | Polygon confetti, net bulge |

A reduced-motion setting turns off camera shake and bright flashes. No effect flashes more than three times per second.

## Lighting

One main light with shadows, plus soft ambient light. Boxing is darker with a bright ring. Football is in daylight.

## Budgets

Starting targets that leave graphics time for body tracking. Adjust them after measuring on the laptop.

| Item | Target |
|---|---|
| Character | 3,000 triangles |
| Whole scene | 50,000 triangles |
| Draw calls | Under 100, shadow pass included |
| Shadow map | 1024 px, one light |

Crowds and trees use instancing. A character's parts are many small meshes, so they share materials and are counted against the draw-call budget.

| Quality | Changes |
|---|---|
| High | Shadows, full crowd, full resolution |
| Medium | Shadows for characters only, half crowd |
| Low | Simple blob shadows, no crowd, reduced resolution, lite pose model |

## Assets

Everything is first built in code from simple shapes, so there are no files to license. CC0 glTF models can replace parts later through a shared loader, if they follow the style rules. Any model added is listed with its source and licence.
