import { T } from '../../config/tuning';
import { WHEEL } from '../city';
import { emit, score } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { pick } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, EnemyKind, World } from '../types';

const W = T.crimes.wheel;
const RIDERS = 4;

/** Where a seat is once the wheel has turned this far. Seats are a twelfth of a turn apart. */
export const seat = (turn: number, i: number) => ({ y: WHEEL.y + WHEEL.r * Math.sin((i * Math.PI) / 6 - turn), z: WHEEL.z + WHEEL.r * Math.cos((i * Math.PI) / 6 - turn) });

/**
 * The Levy has jammed the throttle on the big wheel. The first four `spots` are riders going round with it, and the rest,
 * which have `hp`, are the motors driving it. `gauge` is how close it is to coming off its axle, from 0 to 100.
 */
export function jam(c: Crime, tough: number) {
  c.x = WHEEL.x - 7; c.z = WHEEL.z; c.limit = W.limit; c.hp = c.max = RIDERS; c.speed = W.slow;
  for (let k = 0; k < RIDERS; k++) c.spots.push({ x: WHEEL.x, ...seat(0, k * 3), done: false });
  for (const s of [-1, 1]) c.spots.push({ x: WHEEL.x + s * 6.5, y: 0, z: WHEEL.z, done: false, hp: W.motor * tough });
}

export function minders(w: World, c: Crime) {
  const kinds: EnemyKind[] = w.solved < 2 ? ['attendant'] : ['attendant', 'attendant', 'booter', 'barrier'], n = 2 + w.players.length + Math.min(2, Math.floor(w.solved / 3)) + moreCrew(w);
  for (let k = 0; k < n; k++) spawnEnemy(w, k === 0 && w.solved >= 4 ? 'bruiser' : pick(w, kinds), WHEEL.x - 12 + (k * 10) / (n - 1), WHEEL.z + (k % 2 ? 3 : -3), c.id);
}

export const riders = (c: Crime) => c.spots.filter((s) => s.hp === undefined && !s.done);
export const motors = (c: Crime) => c.spots.filter((s) => s.hp !== undefined && !s.done);

/** Carry the riders round. It turns gently while the call is still waiting for somebody. */
export function turnWheel(c: Crime, dt: number) {
  c.angle += c.speed * dt;
  c.spots.forEach((s, k) => { if (s.hp === undefined) Object.assign(s, seat(c.angle, k * 3)); });
}

export function stepWheel(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  const left = motors(c).length, was = c.gauge;
  c.gauge = left ? c.gauge + (100 / (c.limit * W.share)) * (left > 1 ? 1 : 0.45) * dt : Math.max(0, c.gauge - W.settle * dt);
  c.speed += (W.slow + (W.fast - W.slow) * (c.gauge / 100) - c.speed) * Math.min(1, dt * 1.5);
  turnWheel(c, dt);
  if (c.gauge > 75 && Math.floor(was / 5) < Math.floor(c.gauge / 5)) emit(w, 'creak', WHEEL.x, 8, WHEEL.z, 1);
  for (const s of riders(c)) {
    // It takes a hop, or wings: nobody gets lifted down by a hero with both feet on the pier.
    const p = w.players.find((q) => q.ko <= 0 && q.rider < 0 && q.y > 0.4 && Math.abs(q.x - s.x) < W.reach && Math.abs(q.z - s.z) < W.reach && Math.abs(q.y + 1 - s.y) < W.grab);
    if (!p) continue;
    s.done = true; score(w, 250); w.style = Math.min(100, w.style + 10);
    w.civs.push({ id: w.nextId++, x: WHEEL.x - 3, y: 0, z: WHEEL.z - 3 + riders(c).length * 2, crime: c.id, t: 0, safe: true });
    emit(w, 'rescue', s.x, s.y + 1, s.z);
  }
  c.hp = riders(c).length;
  if (!c.hp) return 'won';
  if (c.gauge >= 100 || c.t > c.limit) { emit(w, 'crash', WHEEL.x, 6, WHEEL.z, 2); emit(w, 'splash', WHEEL.x, 0, WHEEL.z + 9, 4); return 'lost'; }
}
