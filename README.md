# Merge Lane

A free 3D superhero game that runs in the browser, on computers and phones. Pick one of two original heroes, clean up the bay city of Port Meridian, and build a different hero every run.

- **Quickstep**, a courier who builds momentum, runs up walls and skims across water
- **Tonnage**, a dockworker who flies, throws cars and drops like an anvil
- **Freight Train**, when a full Merge meter brings your partner in for 20 seconds
- **The Drafting Glove**, hidden nearby in every run, which drafts planes, hammers, cannons, walls, ramps and springs out of light

## How a run goes

1. Calls come in, usually two at once. Pick one by what it is and what it pays.
2. Each finished job offers three upgrades. Take one.
3. After four jobs a lieutenant of the Levy, a gang that charges for everything, calls you out.
4. After twelve jobs and two lieutenants, the Toll Collector comes to settle up.

Between jobs there are toll booths to clear, hoop races, tokens, and carts that sell extra upgrades. Runs earn reputation, which unlocks more upgrades. Winning unlocks harder Surcharge levels. Progress is saved in your browser.

Repeating one move makes it weaker, and mixing moves raises your style. Dodging at the last moment slows everything but you.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD | Left stick | Left thumb |
| Look | Mouse or arrow keys | Right stick | Drag on the right |
| Attack, grab, throw | Left click or J | X | Hit |
| Special | Right click or K | Y | Slip / Drop / Stop |
| Jump, fly up / down | Space / C | A / Left bumper | Jump / Down |
| Dodge | Shift | B | Dodge |
| Merge | E | Right bumper | Merge |
| Draft / choose blueprint | F / 1 to 6, Q, R or wheel | Right / left trigger | Draft / tap one |
| Pause, switch hero | Esc or P | Start | II |

## Development

```
npm install
npm run dev      # play locally
npm test         # simulation tests, including bots that finish full runs
npm run build    # type check and build to dist/
```

- `src/config/tuning.ts` holds the speeds, damage and timers. `src/sim/upgrades.ts` lists the upgrades.
- `src/sim` is the whole game with no graphics. It runs in fixed steps from one `InputFrame` per player, and the same seed and inputs always give the same result.
- `src/render` draws a small picture and scales it up with hard pixels. `camera.ts` is the behind-the-hero camera, `city.ts` the buildings and streets.
- `src/net/transport.ts` is where co-op will plug in. The simulation already supports two players, including the shared merge.

All in-game art is built in code and all sound is synthesised. The image in `public/merge-lane.jpg` is only used for link previews.

## Deployment

Pushing to `main` runs the tests and publishes to GitHub Pages. In the repository settings, set Pages to deploy from GitHub Actions first.

If you move the site, update the absolute URLs in `og:url` and `og:image` in `index.html` so shared links point to the new location.
