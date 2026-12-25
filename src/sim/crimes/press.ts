import { T } from '../../config/tuning';
import { PRESS } from '../city';
import { dropTokens, emit, hurtEnemy, hurtPlayer } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { pick } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, Enemy, EnemyKind, World } from '../types';

const P = T.crimes.press;

/**
 * The Levy's coin press, running far too hot. `gauge` is the pressure, from 0 to 100, and `waves` how many more loads of
 * stokers are coming. `stall` runs through one stroke of the ram: up with the furnace open, a shudder, then down.
 */
export function fire(c: Crime, tough: number) {
  c.x = PRESS.x; c.z = PRESS.front - 1; c.limit = P.limit; c.hp = c.max = P.hp * tough; c.waves = 2; c.gauge = 0;
}

/** Stokers come up out of the yard on either side, never in the metal. */
export function stokers(w: World, c: Crime) {
  const kinds: EnemyKind[] = w.solved < 2 ? ['attendant'] : ['attendant', 'attendant', 'barrier', 'booter', 'charger'], n = 3 + w.players.length + moreCrew(w);
  for (let k = 0; k < n; k++) spawnEnemy(w, k === 0 && w.solved >= 4 ? 'bruiser' : k < 2 ? 'attendant' : pick(w, kinds), PRESS.x - 4.5 + (k * 9) / (n - 1), PRESS.front - 4 - (k % 2) * 2.5, c.id);
}

export const furnaceOpen = (c: Crime) => c.stall < P.open + P.warn;
export const ramShaking = (c: Crime) => c.stall >= P.open && furnaceOpen(c);
const feeding = (e: Enemy, c: Crime) => e.crime === c.id && (e.state === 'chase' || e.state === 'windup' || e.state === 'recover') && Math.hypot(e.x - c.x, e.z - c.z) < P.near;
export const stoking = (w: World, c: Crime) => w.enemies.filter((e) => feeding(e, c)).length;

export function stepPress(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  if (c.hp <= 0) { emit(w, 'steam', c.x, 5, c.z, 0); dropTokens(w, c.x, 0, c.z - 2, P.coins); return 'won'; }
  // Every third of the way it blows off steam, which buys time and brings more stokers.
  if (c.waves && c.hp < (c.max * c.waves) / 3) {
    c.waves--; c.gauge = Math.max(0, c.gauge - P.relief); emit(w, 'steam', c.x, 5, c.z, c.waves + 1);
    stokers(w, c);
  }
  const was = c.gauge;
  c.gauge += (100 / c.limit) * (1 + stoking(w, c) * P.stoke) * dt;
  if (c.gauge > 75 && Math.floor(was / 5) !== Math.floor(c.gauge / 5)) emit(w, 'creak', c.x, 6, c.z, 1);
  if (c.gauge >= 100) {
    emit(w, 'boom', c.x, 2, c.z, 14);
    for (const p of w.players) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < P.blast) hurtPlayer(w, p, P.blastHurt, dx / (d + 0.1), dz / (d + 0.1), 26); }
    return 'lost';
  }
  const open = furnaceOpen(c);
  c.stall += dt;
  if (open && !furnaceOpen(c)) stamp(w, c);
  if (c.stall > P.open + P.warn + P.shut) c.stall = 0;
}

/** Down comes the ram, and the floor jumps. It throws crooks about as gladly as heroes. */
function stamp(w: World, c: Crime) {
  emit(w, 'press', c.x, 0.4, c.z, P.r);
  for (const e of w.enemies) {
    const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz);
    if (e.state !== 'down' && e.state !== 'held' && e.kind !== 'drone' && e.y < 0.8 && d < P.r) hurtEnemy(w, e, P.dmg, dx / (d + 0.1), dz / (d + 0.1), 15);
  }
  for (const p of w.players) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
    if (p.y < 0.8 && d < P.r) hurtPlayer(w, p, P.hurt, dx / (d + 0.1), dz / (d + 0.1), 15);
  }
}
