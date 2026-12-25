import { T } from '../../config/tuning';
import { SHIP } from '../collision';
import { emit } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { pick, range } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, EnemyKind, World } from '../types';

const S = T.crimes.ship;

/** A smuggler's freighter at the quay. Three engines on deck; it leaves when it is ready, and slower with every one you break. */
export function moor(c: Crime, tough: number) {
  c.x = SHIP.x; c.z = SHIP.z; c.angle = Math.PI; c.limit = S.limit;
  c.spots = [9, 0.5, -8].map((u) => ({ x: SHIP.x, y: SHIP.top, z: SHIP.z + u, done: false, hp: S.engine * tough }));
  c.hp = c.max = S.engine * tough * c.spots.length;
}

/** Hands on deck, and loaders on the quay right under the crane. */
export function boardCrew(w: World, c: Crime) {
  const extra = moreCrew(w), deck = 2 + w.players.length + Math.min(2, Math.floor(w.solved / 3)) + extra;
  const kinds: EnemyKind[] = w.solved < 2 ? ['attendant', 'booter'] : ['attendant', 'attendant', 'booter', 'barrier', 'repo', 'charger'];
  for (let n = 0; n < deck; n++) spawnEnemy(w, n === 0 && w.solved >= 4 ? 'bruiser' : pick(w, kinds), c.x + range(w, -3, 3), c.z + 10 - n * (20 / deck), c.id, SHIP.top);
  for (let n = 0; n < 3; n++) spawnEnemy(w, 'attendant', c.x - 3 + n * 3, -72, c.id);
}

export const aboard = (c: { x: number; z: number }, o: { x: number; y: number; z: number }, pad = 0.5) => Math.abs(o.x - c.x) < SHIP.wid / 2 + pad && Math.abs(o.z - c.z) < SHIP.len / 2 + pad && o.y > SHIP.top - 0.5 && o.y < SHIP.top + 0.6;

/** Everything standing on deck goes where the deck goes. */
function sail(w: World, c: Crime, dz: number) {
  for (const p of w.players) if (p.ground && aboard(c, p)) p.z += dz;
  for (const e of w.enemies) if (e.ground && e.state !== 'held' && aboard(c, e)) e.z += dz;
  for (const o of w.props) if (o.state === 'rest' && aboard(c, o)) o.z += dz;
  for (const k of w.pickups) if (aboard(c, k, 2)) k.z += dz;
  for (const s of c.spots) s.z += dz;
  c.z += dz;
}

const working = (c: Crime) => c.spots.filter((s) => !s.done).length;
/** Speed with this many engines left, chosen so that all three get it out of the bay exactly on time. */
const pace = (c: Crime) => ((S.run / (c.limit * (1 - S.moored))) * working(c)) / c.spots.length;
export const castingOff = (c: Crime) => Math.max(0, c.limit * S.moored - c.t);
export const timeLeft = (c: Crime) => castingOff(c) + (S.run - (SHIP.z - c.z)) / Math.max(0.05, pace(c));

export function stepShip(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  c.hp = c.spots.reduce((n, s) => n + Math.max(0, s.hp ?? 0), 0);
  if (!working(c)) return 'won';
  if (!castingOff(c)) {
    if (castingOff({ ...c, t: c.t - dt })) emit(w, 'horn', c.x, 6, c.z);
    c.speed += (pace(c) - c.speed) * Math.min(1, dt * 0.8);
    sail(w, c, -c.speed * dt);
    if (SHIP.z - c.z >= S.run) return 'lost';
  }
  // The crew stays at its post. Being knocked overboard is another matter.
  for (const e of w.enemies) if (e.crime === c.id && (e.state === 'chase' || e.state === 'windup' || e.state === 'recover') && aboard(c, e, 1)) {
    e.x = Math.max(c.x - SHIP.wid / 2 + 0.7, Math.min(c.x + SHIP.wid / 2 - 0.7, e.x)); e.z = Math.max(c.z - SHIP.len / 2 + 0.7, Math.min(c.z + SHIP.len / 2 - 0.7, e.z));
  }
}

/** Afterwards it slips away, or lies dead in the water until everybody has stepped off. */
export function afterShip(w: World, c: Crime, dt: number) {
  if (c.state === 'lost') sail(w, c, -2 * dt); else if (w.players.some((p) => aboard(c, p))) c.after = Math.min(c.after, 2.9);
  if (c.after > 2.9) for (const o of w.props) if (o.state === 'rest' && aboard(c, o)) { o.state = 'flying'; o.vy = 0; }
}
