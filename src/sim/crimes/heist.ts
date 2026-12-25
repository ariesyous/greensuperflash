import { T } from '../../config/tuning';
import { BANK } from '../city';
import { dropTokens, emit } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { pick } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, EnemyKind, World } from '../types';

const H = T.crimes.heist;

/** A bank job in two halves. While `waves` is 1 a crew drills the vault, `gauge` being how far they have got. Then the van goes, with whatever they managed to load. */
export function caseJoint(c: Crime) {
  // Parked across the street, nose toward the junction it will leave by.
  c.x = BANK.x; c.z = -34; c.fromI = 4; c.fromJ = c.toJ = 1; c.toI = 3; c.angle = -Math.PI / 2;
  c.limit = H.limit; c.hp = c.max = 100; c.waves = 1; c.gauge = 0;
}

/** Is this a van on the move, whichever job it belongs to? */
export const rolling = (c: Crime) => c.kind === 'van' || (c.kind === 'heist' && !c.waves);

export function robbers(w: World, c: Crime) {
  const kinds: EnemyKind[] = w.solved < 2 ? ['attendant', 'booter'] : ['attendant', 'booter', 'barrier', 'repo', 'charger'], n = 3 + w.players.length + Math.min(2, Math.floor(w.solved / 3)) + moreCrew(w);
  for (let k = 0; k < n; k++) spawnEnemy(w, k === 0 && w.solved >= 2 ? 'bruiser' : k < 3 ? 'attendant' : pick(w, kinds), BANK.x - 4 + (k * 8) / (n - 1), BANK.z - 2 - (k % 2) * 1.6, c.id);
  emit(w, 'alarm', BANK.x, 4, BANK.z);
}

const left = (w: World, c: Crime) => w.enemies.filter((e) => e.crime === c.id && e.state !== 'down').length;

/** Runs until the vault gives or the crew is down. Either way the driver has seen enough. */
export function stepBank(w: World, c: Crime, tough: number, dt: number) {
  const at = w.enemies.filter((e) => e.crime === c.id && (e.state === 'chase' || e.state === 'windup' || e.state === 'recover') && Math.hypot(e.x - BANK.x, e.z - BANK.z) < H.near).length;
  c.gauge = Math.min(100, c.gauge + (at ? H.drill * (0.6 + at * 0.1) : 0) * (H.limit / c.limit) * dt);
  c.hp = 100 - c.gauge;
  if (c.gauge < 100 && left(w, c)) return;
  if (!left(w, c)) dropTokens(w, BANK.x, 0, BANK.z - 3, Math.round((100 - c.gauge) / 8)); // what they never got to load
  c.waves = 0; c.t = 0; c.speed = 0; c.stall = 0.5;
  c.hp = c.max = H.van * tough * (0.6 + 0.4 * (c.gauge / 100));
  emit(w, 'getaway', c.x, 2, c.z, c.gauge >= 100 ? 1 : 0);
}
