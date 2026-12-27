# Merge Lane: notes for coding agents

A 3D superhero game for the browser, in TypeScript with Babylon.js and Vite. There is no server. [README.md](README.md) explains the game itself: heroes, jobs, modes, difficulty and controls. This file covers what you need to change it safely.

## Commands

```
npm install
npm run dev          # play locally
npm run typecheck    # src and the .ts tests, about a second
npm test             # everything, about a minute
npm run build        # type check, then build to dist/
npm run sweep        # bots play whole runs and count who wins, about a minute
```

While working, run the test file for what you changed, or everything except the full bot runs (about 12 seconds):

```
npx vitest run tests/combat.test.ts
npx vitest run --testTimeout=30000 --exclude 'tests/playthrough*' --exclude 'tests/coop.soak*'
```

Run `npm test` and `npm run build` before calling a change finished. There is no linter or formatter.

**Pushing to `main` publishes the game.** GitHub Actions tests, builds and deploys it to GitHub Pages.

**`npm run sounds` can spend money.** It asks ElevenLabs for any recording missing from `audio-src/`, and for any you name. Do not run it unless asked.

## Layout

| Path | What it holds |
|---|---|
| `src/main.ts` | Entry point: title, play, pause and end states, the frame loop, starting co-op |
| `src/sim/` | The whole game, with no graphics, sound or browser APIs |
| `src/sim/world.ts` | `createWorld` and `step`, which calls every other system in a fixed order |
| `src/sim/types.ts` | `World`, `InputFrame`, and every entity and event type |
| `src/sim/crimes/` | Jobs. `crimes.ts` starts and steps them; the bigger ones have their own file |
| `src/sim/city.ts`, `mainland.ts`, `area.ts` | The two maps, and `areaOf(w)` for whichever one the run is in |
| `src/sim/ruin.ts` | Buildings that can be knocked down: how strong they are, which never fall, and what falls with them |
| `src/config/tuning.ts` | `T`: speeds, damage, timers and other balance numbers |
| `src/render/`, `src/ui/`, `src/audio/` | Draw, describe and play what the simulation did |
| `src/net/` | Co-op. `coop.ts` keeps two simulations in step; `peer.ts` is the connection |
| `src/meta.ts` | Saves and settings, in `localStorage` |
| `tests/bot.ts` | The bot that plays full runs in the tests and the sweep |

## Rules that are easy to break

### The simulation must be deterministic

Co-op runs the same simulation in both browsers and sends only inputs, so the same world and inputs must always give the same result.

- Inside `step`, never use `Math.random`, `Date`, `performance.now` or anything from the browser. Use `nextRandom`, `range` and `pick` from `src/sim/rng.ts`, and `w.time` or `w.tick`.
- `src/sim` may import from `src/config`, but never from `render`, `ui`, `audio`, `input` or `net`.
- Keep all state that changes during a run on `World`, never in module variables. (The one in `movers.ts` is only a cache.) The guest steps two copies of the world, and replays steps on one of them.
- `World` is sent as JSON and copied by `clone` in `coop.ts`, so it can only hold plain objects, arrays, strings, booleans and finite numbers. No `Map`, `Set`, `Date` or class instances, and no `Infinity` or `NaN` left over at the end of a step.
- Co-op drops any message containing `<` or `\u`, so keep those out of strings stored on `World`.
- Rendering, UI and audio only read the world. `Math.random` is fine there.

### The same seed must bring the same run

Jobs, upgrade offers, bosses and the like must not depend on how someone fights. Those decisions draw from `stream(w.seed, WHAT, n)`, not from `w.rng`, which fighting uses up. A new kind of decision needs its own constant at the end of `rng.ts`.

### Run codes and saves outlive a release

- `RULES` in `surcharge.ts`, and `LOCKED` in `upgrades.ts`, are stored in run codes by position. Only add to the end.
- `MODES` in `modes.ts` is part of the code's check letters. The same applies.
- A code has room for one more single-rank rule and at most 15 locked upgrades. Beyond that the format in `code.ts` has to change.
- Give new save fields a default in `meta.ts`, so `upgrade` can still load old saves.

### Input from the other player is checked

`tidy` in `coop.ts` is the only gate for remote input. If you add a button, blueprint, upgrade choice or `InputFrame` field, or make the map bigger, update its limits too, or the new input is silently dropped in co-op. If you add important world state, consider adding it to `fingerprint`, which is how the two sides notice they have drifted apart.

### Buildings can be gone

`w.walls` holds the strength left in each damaged building, by its place in the current area's list, and 0 means it is down. `CITY` and `WEST` never change, so anything new that reads them, or `Near`, has to skip fallen ones (`fallen` in `ruin.ts`). A job that needs a particular building must either protect it in `safe` or put it back with `rebuild`, so that the same seed still brings the same jobs.

### Buildings keep their order

`Near` finds nearby buildings through a grid, but must return them in their original order, because being pushed out of two walls depends on which comes first. `tests/near.test.ts` compares it with the slow way.

## How things connect

- The simulation runs at 60 steps a second. Bodies keep their last position in `px`, `py`, `pz` so drawing can be smoothed between steps. When you teleport something, set those too.
- Use the `dt` you are given. `step` passes a slowed one (`edt`) to everything that perfect dodges should slow down.
- While `w.offer` is set, `step` only waits for a pick, and `w.time` stands still.
- The simulation reports what happened with `emit(w, kind, x, y, z, n, s)`. `events()` in `view.ts`, `hud.ts` and `audio.ts` turn that into effects, words and sound. A new event goes in `EventKind` first.
- Co-op has one or two entries in `w.players`. Do not assume `w.players[0]` is the person at this screen: rendering uses `view.me`, the HUD uses `hud.self(world)`, and the simulation uses `nearestHero` or `anyHero`.
- Models are built in code in `src/render/models.ts`, and are listed in `MODELS`. The only image is `public/merge-lane.jpg`, for link previews.
- `src/audio/clips.ts` and the `.mp3` files are written by `scripts/sounds.mjs`. Do not edit them by hand. An event without a recording can use a synthesised sound in `audio.ts`.

### Adding a job

There is no single registry, so search for an existing one, such as `'breakin'`, and follow it through:

1. `CrimeKind` in `types.ts`, and its numbers in `T.crimes`.
2. Starting, stepping and ending it in `crimes.ts`, with a file of its own in `crimes/` if it is large.
3. The job list in `crimes.ts` for the port, or `bagWest` in `bridge.ts` for the mainland.
4. `combat.ts`, if heroes have to hit parts of it.
5. Drawing in `view.ts`; its name, objective, markers and tip in `hud.ts`.
6. `tests/bot.ts`, or the bots will get stuck on it, and a test of its own.

## Tests

- Tests run in Node with no DOM, and mostly drive `step` directly. `tests/helpers.ts` has `run`, `quiet` (a world with no jobs or loose objects), `place`, `input`, `atBridge` and `across`.
- `src/meta.ts` reads `localStorage` as it loads. To test it, set up a stand-in and then import it dynamically, as `tests/seeds.test.ts` does.
- The `playthrough` tests have bots finish whole runs. If one fails after a balance or map change, find out whether the bot got stuck or the game got too hard before touching the test. `VITE_VERBOSE=1` prints a summary of many of these runs.
- After changing balance, run `npm run sweep`. Bots should always win on Relaxed, at least 80% on Standard, 30 to 60% on Hard and under 10% on Brutal. To choose what it plays: `npm run sweep -- "relaxed brutal" 4,5,6`.
- Tests cannot see the screen. For anything visual, play it with `npm run dev`, and check a phone-sized window too, since the HUD has its own compact layout for touch.
- In dev builds, `window.ml` has the live `world`, `view`, `hud`, `input`, `T` and `step`. For example, `ml.world.tokens = 500` pays for the next few upgrades at a cart.

## Style

- Match the code around you: compact, with short names and long lines, and few abstractions.
- Comments are plain sentences that say why, or what a number means. Units are metres, seconds and hit points.
- Put balance numbers in `tuning.ts` instead of in the logic.
- Import Babylon.js from its deep paths (`@babylonjs/core/Meshes/mesh`), not the package root, to keep the download small.
- Text for players is short, plain and a little playful. Phones often get a shorter version.
- Commit subjects are short and imperative, such as "Stop walls and cars blocking the view". The body says what changes for the player and why.
- When what players see or how the project is run changes, update the README in the same commit.
