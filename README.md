# Merge Lane

A free 3D superhero game that runs in the browser, on computers and phones. Two original heroes protect the bay city of Port Meridian, and can fuse into one.

- **Quickstep**, a courier who builds momentum, runs up walls and skims across water
- **Tonnage**, a dockworker who flies, throws cars and drops like an anvil
- **Freight Train**, the two of them merged, for 20 seconds at a time
- **The Drafting Glove**, hidden somewhere in the city, which builds ramps, walls, cannons and hammers out of light

Stop ten crimes by the Levy, a gang that charges for everything, and the Toll Collector comes out to settle up.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD | Left stick | Left thumb |
| Attack, grab, throw | Left click or J | X | Hit (drag to aim) |
| Special | Right click or K | Y | Slip / Drop / Stop |
| Jump, fly up / down | Space / Ctrl or C | A / B | Jump / Down |
| Swap hero | Q | Left bumper | Swap |
| Merge | E | Right bumper | Merge |
| Draft / choose blueprint | F / 1 to 4 | Right / left trigger | Draft / tap one |
| Pause | Esc or P | Start | II |

## Development

```
npm install
npm run dev      # play locally
npm test         # simulation tests, including a bot that finishes full runs
npm run build    # type check and build to dist/
```

- `src/config/tuning.ts` holds every speed, damage and timer value.
- `src/sim` is the whole game with no graphics. It runs in fixed steps from one `InputFrame` per player, and the same seed and inputs always give the same result.
- `src/render`, `src/ui`, `src/audio` and `src/input` draw it, play it and feed it.
- `src/net/transport.ts` is where co-op will plug in. The simulation already supports two players, including the shared merge.

All art is built in code and all sound is synthesised, so there are no asset files.

## Deployment

Pushing to `main` runs the tests and publishes to GitHub Pages. In the repository settings, set Pages to deploy from GitHub Actions first.
