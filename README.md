# Merge Lane

A free 3D superhero game that runs in the browser, on computers and phones, alone or with a friend online. Pick one of three original heroes, clean up the bay city of Port Meridian, and build a different hero every run.

- **Quickstep**, a courier who builds momentum, runs up walls and skims across water
- **Tonnage**, a dockworker who flies, throws cars and drops like an anvil
- **Plumbline**, a surveyor who hovers on a sheet of light, fires a ruled beam wherever the crosshair points and drafts giant tools as attacks
- **Freight Train**, when a full Merge meter fuses the crew for 20 seconds
- **The Drafting Glove**, hidden nearby in every run, which drafts planes, hammers, cannons, walls, ramps and springs out of light

## How a run goes

The Levy charges Port Meridian for everything, and the bar at the top shows their grip on the city. Everything you do loosens it, and when it is gone the boss comes out.

1. Break their stuff. Parking meters, cameras, billboards and toll booths can all be smashed, and wrecked cars and stunts count too.
2. Calls come in, usually two at once. Pick one by what it is and what it pays. Jobs loosen the grip most.
3. Something usually goes wrong halfway: a blackout, a rival gang, a runaway truck or falling cargo.
4. Each finished job offers three upgrades. Take one. Certain pairs fuse into a new power.
5. After three jobs, and again after six, a lieutenant of the Levy, a gang that charges for everything, calls you out. Two of three appear each run, and each holds on to a piece of the city until beaten.
6. The Adjuster crashes up to three jobs, ready for the move you use most. Beat them on the last visit to win a unique power.
7. With the grip gone, after seven to nine jobs and two lieutenants, one of two bosses arrives: the Toll Collector, or the Impounder, a car crusher that walks.

Every job decides one of six districts. Win and it is free: you heal faster there, and each free district weakens the boss. Fail, or leave a call too long, and the Levy moves back in, rebuilds and tightens its grip. Three failed jobs are a Final Notice: the boss comes early, tougher, and three knockouts end the run. Beating a lieutenant clears one notice.

Every district has its own toys and its own job. At the Docks, cranes drop their box on anyone who lingers underneath, crooks included, and a smuggler's ship has to be boarded and stopped before it leaves the bay. In the Canal Quarter, awnings and washing lines bounce you up to the roofs, where a cat burglar has to be caught three times. The Foundry has troughs of molten metal to knock crooks into, and a coin press to shut down before the pressure blows it. Downtown has traffic that does not brake for crooks, and a bank heist that turns into a van chase. On the Boardwalk, teacups fling you the way you are heading and high strikers shoot you straight up, and riders have to be caught off a runaway Ferris wheel. The Gardens have sprinklers that send crooks sprawling, two hedge mazes with tokens in the middle, and a protest march to see safely across.

Now and then the third upgrade on offer is a devil's bargain, with a lot of power and a real cost for the rest of the run.

The city reacts. People run, cheer and film, and a crowd fills your Merge meter faster. Drivers honk, panic and bail out, and wrecks explode. The city also remembers: burnt-out wrecks and scorch marks stay, and districts come to love or fear you. Nine stunts pay tokens, listed in the pause menu.

Between jobs there are pickpockets to chase, toll booths to clear, hoop races, tokens, and carts that sell extra upgrades. Runs earn reputation, which unlocks more upgrades. Winning unlocks up to five Surcharge levels, and each adds a rule of its own, from tighter deadlines to two lieutenants at once. Progress is saved in your browser.

Repeating one move makes it weaker, and mixing moves raises your style. Dodging at the last moment slows everything but you.

## Playing together

Choose **Play together**, get a code, and send your friend the link. Each of you picks a hero. You share the Merge meter and take turns choosing upgrades. With a full meter, stand close and both press Merge: whoever pressed first steers, and the other aims and attacks. If one of you leaves, the other carries on alone.

Two browsers are introduced by PeerJS's free public service and then connect to each other, so each player can see the other's internet address. Some school, office and mobile networks block this. Both players need the same version of the game.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Move | WASD | Left stick | Left thumb |
| Look | Mouse or arrow keys | Right stick | Drag on the right |
| Attack, grab, throw, hold for beam | Left click or J | X | Hit / Beam |
| Special | Right click or K | Y | Slip / Drop / Tool / Stop |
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
- `src/net/coop.ts` keeps two copies of the game in step: the host decides which inputs count for each step, and the guest runs slightly ahead so their hero answers at once. `src/net/peer.ts` is the PeerJS connection.

All in-game art is built in code. Impacts, machines, crowds and the music are recordings made with ElevenLabs, and short tunes are synthesised in code. Press N while playing to switch between those and the synthesised versions. `npm run sounds` remakes them, and needs ffmpeg and an `ELEVENLABS_API_KEY` in `.env`. The image in `public/merge-lane.jpg` is only used for link previews.

## Deployment

Pushing to `main` runs the tests and publishes to GitHub Pages. In the repository settings, set Pages to deploy from GitHub Actions first.

If you move the site, update the absolute URLs in `og:url` and `og:image` in `index.html` so shared links point to the new location.
