# Adding a game or a lesson

[Back to README](../README.md) · Types are defined in [architecture](02-architecture.md#shared-types)

This describes the intended extension points. M3b and M6 prove that they work.

## Adding a game

1. Create `src/games/<id>/` with `rules.ts`, `view.ts` and `index.ts`.
2. Write the rules first, using only `PlayerInput`. Test them with simulated players.
3. Build the view with the shared low-poly parts in `src/render/`.
4. Export a `GameDefinition` and add it to `src/games/registry.ts`.

The menu, camera setup, calibration, pause, results screen and player tracking come from the platform.

### Example: Dodge Ball

Balls fly at the players, who lean or duck out of the way. The last player standing wins.

```ts
// src/games/dodgeball/index.ts
export const dodgeball: GameDefinition = {
  id: 'dodgeball',
  title: 'Dodge Ball',
  players: { min: 1, max: 2 },
  body: 'upper',
  gestures: ['dodge'],
  modes: [
    { id: 'versus', title: '2 players', players: { min: 2, max: 2 } },
    { id: 'solo', title: 'Survival', players: { min: 1, max: 1 } },
  ],
  create: (ctx, mode) => new DodgeballGame(ctx, mode),
};
```

```ts
// src/games/dodgeball/game.ts
class DodgeballGame implements Game {
  private rules: DodgeballRules;
  private view: DodgeballView;

  constructor(ctx: GameContext, mode: GameModeId) {
    this.rules = new DodgeballRules(ctx.rng, mode);
    this.view = new DodgeballView(ctx);
  }
  update(dt: number, players: PlayerInput[]) { this.rules.step(dt, players); }
  render(alpha: number) { this.view.draw(this.rules.state, alpha); }
  result() { return this.rules.result; }
  dispose() { this.view.dispose(); }
}
```

```ts
// src/games/registry.ts
export const games: GameDefinition[] = [boxing, penalty, dodgeball];
```

### If the game needs a new gesture

Add a detector in `src/gestures/`, its name to `GestureId`, its event to `GestureEvent`, and labelled recordings to the test fixtures. This is the only case where shared code changes. `src/core/` and `src/vision/` stay untouched.

### Checklist

- [ ] Rules do not import Three.js or anything from `vision/`
- [ ] `body` matches what the game really needs to see
- [ ] Randomness uses `ctx.rng`
- [ ] `dispose()` frees everything the view created
- [ ] A simulated match reaches a result in tests
- [ ] The scene is inside the [low-poly budget](07-art-direction.md#budgets)
- [ ] Players never need to move towards each other

## Adding a boxing lesson

A lesson is one data file in `src/games/boxing/lessons/` plus one line in that folder's `index.ts`. Lessons that use existing moves need no engine change.

```ts
interface Lesson {
  id: string;                  // unique and permanent: saved stars use it
  title: string;
  summary: string;
  order: number;               // position in the list
  steps: LessonStep[];
}

type LessonStep =
  | { kind: 'demo'; move: MoveId; text: string }                          // coach shows it
  | { kind: 'repeat'; sequence: MoveId[]; reps: number; tip: string }     // own pace
  | { kind: 'hold'; move: MoveId; seconds: number }                       // stance or guard
  | { kind: 'react'; attacks: AttackId[]; reps: number }                  // coach attacks
  | { kind: 'timed'; pool: MoveId[][]; seconds: number; paceMs: number }; // random calls

type PunchMove = 'jab' | 'cross'
  | 'hook-left' | 'hook-right' | 'uppercut-left' | 'uppercut-right';
type AttackId = PunchMove | `${PunchMove}-body`;
type MoveId = 'stance' | 'guard' | 'dodge-left' | 'dodge-right' | 'dodge-down' | AttackId;
```

In a `react` step, the coach attacks and any defence that works in a real match counts.

### Example: lesson 11

```ts
// src/games/boxing/lessons/11-body-head.ts
export const bodyHead: Lesson = {
  id: 'body-head',
  title: 'Low then high',
  summary: 'Draw the guard down, then go over the top.',
  order: 11,
  steps: [
    { kind: 'demo', move: 'jab-body', text: 'Bend your knees and jab to the body.' },
    { kind: 'repeat', sequence: ['jab-body'], reps: 6, tip: 'Finish below chest height.' },
    { kind: 'repeat', sequence: ['jab-body', 'cross'], reps: 6, tip: 'Come up as you throw the cross.' },
    { kind: 'timed', pool: [['jab-body', 'cross'], ['cross-body', 'hook-left']], seconds: 30, paceMs: 2500 },
  ],
};
```

```ts
// src/games/boxing/lessons/index.ts
export const lessons: Lesson[] = [/* lessons 1 to 10 */ bodyHead];
```

### What the tests check for every lesson

- The id and order are unique
- Every move exists, and `hold` uses only `stance` or `guard`
- Reps, seconds and pace are above zero
- A simulated player can finish it with three stars

A lesson that needs a new kind of step means adding to `LessonStep` and to the lesson player once. After that, any lesson can use it.
