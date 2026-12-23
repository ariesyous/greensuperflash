import { createWorld, step } from '../src/sim/world';
import { NO_INPUT, type GameEvent, type InputFrame, type World } from '../src/sim/types';

export const input = (o: Partial<InputFrame> = {}): InputFrame => ({ ...NO_INPUT, ...o });

/** Run the world for a number of seconds, collecting events. The callback supplies inputs per step. */
export function run(w: World, seconds: number, f: (w: World, n: number) => InputFrame | InputFrame[] = () => input(), stop?: (w: World) => boolean) {
  const seen: GameEvent[] = [];
  for (let n = 0; n < Math.round(seconds * 60); n++) {
    const i = f(w, n);
    step(w, Array.isArray(i) ? i : [i]);
    seen.push(...w.events);
    if (stop?.(w)) break;
  }
  return seen;
}

/** A world with no crimes scheduled and no loose props, for focused checks. */
export function quiet(players = 1, seed = 1): World {
  const w = createWorld(seed, players);
  w.crimeT = 1e9; w.props = [];
  return w;
}
export function place(w: World, x: number, z: number, y = 0, n = 0) {
  const p = w.players[n];
  p.x = p.px = p.safeX = x; p.z = p.pz = p.safeZ = z; p.y = p.py = y; p.vx = p.vy = p.vz = 0; p.ground = y === 0;
  return p;
}
