# The shape of the game

What lets this game move to Unity without rewriting its tools. `npm run port:check` looks after it.

```ts
// src/core/game.ts: pure rules. No Phaser, web page, clock, Math.random, nothing imported from outside src/core
export const PORT = { version: 1, mode: 'turn' as 'turn' | 'realtime', stepMs: 0 };
// A move that costs the player coins: add `paid: ['type of the action']`. The rules never ask for coins; the scene does, before input()
export function createGame(level: Level, seed: number): RulesGame;
export interface RulesGame {
  readonly status: 'playing' | 'won' | 'lost';
  actions(): Action[];                  // every move allowed now, plain JSON, always in the same order; empty after the end
  input(action: Action): GameEvent[];   // one move. Not allowed: nothing changes, the answer is [{ type: 'refused' }]
  step?(): GameEvent[];                 // real-time games only: exactly one tick of stepMs
  snapshot(): Snapshot;                 // plain JSON, a copy, everything the rules know, the state of the dice too
}
```

- An action is allowed when `actions()` lists it, and only then. A game with free aiming offers a grid of aims.
- An event is `{ type: '...', ... }` and says all the view needs to show it. List every event in `type GameEvent`.
- Chance comes from `random.ts`, seeded by `createGame`. The view plays each level with `LEVEL_SEED`, and that is the one proven winnable.
- `src/core/tuning.ts`: every balance number of the rules. `src/view/` and `src/scenes/`: pictures, sound, input. They call `input()` and play the events; they never decide who wins.
- `src/levels/<id>.json`, `order.json` (playing order), `schema.json` (what a level may hold: type, required, properties, additionalProperties, enum, pattern, minimum, maximum, minItems, maxItems, minProperties).
- `src/economy.ts`: prices, coins, rewards. Unity never takes them: it asks a person what each move in `PORT.paid` costs, and takes the coins only when the rules accept the move. Do the same here: too few coins, and `input()` is not called; a refused move costs nothing.

A level needs proof that it can be won. The search finds most. For a level it is too weak for, one of:

- `src/levels/wins/<id>.json`: `{ "play": [action, action, ...] }`, a win somebody played. In `npm run dev` the last win is in `window.lastWin`. In a real-time game each entry is `["input", action]` or `["step"]`.
- `src/core/solve.ts`: `export function solve(level: Level, seed: number): Action[] | null`.

| Command | What |
|---|---|
| `npm run port:check` | Everything above, played through. `-- --static`: only what can be seen without playing. `-- --seconds 60`: search longer |
| `npm run port:levels` | How hard each level is |
| `npm run port:trace` | Writes plays down for Unity's rules to repeat |
