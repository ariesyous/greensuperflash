import { T } from '../../config/tuning';
import { isOpen, MARCH } from '../city';
import { emit } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { nextRandom, pick } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, EnemyKind, World } from '../types';

const M = T.crimes.march;
/** How far along, in percent, the Levy sends another crew. */
const AMBUSH = [0, 22, 48, 74];

/** A protest on its way through the Gardens. `gauge` is how far it has got in percent, `hp` its nerve, and `spots` the barricades across the path. */
export function muster(w: World, c: Crime, tough: number) {
  c.x = MARCH.from; c.z = MARCH.z; c.angle = Math.PI / 2; c.limit = M.limit; c.hp = c.max = 100; c.waves = AMBUSH.length;
  c.spots = MARCH.blocks.map((x) => ({ x, y: 0, z: MARCH.z, done: false, hp: M.block * tough }));
  for (let k = 0; k < 9; k++) w.civs.push({ id: w.nextId++, ...rank(c, k), y: 0, crime: c.id, t: k * 0.3, safe: false });
}
/** Three abreast, three deep. */
const rank = (c: Crime, k: number) => ({ x: c.x - Math.floor(k / 3) * 1.7, z: c.z + ((k % 3) - 1) * 1.5 });

function ambush(w: World, c: Crime) {
  const kinds: EnemyKind[] = w.solved < 2 ? ['attendant'] : ['attendant', 'attendant', 'barrier', 'booter', 'charger'];
  const n = 2 + w.players.length + (w.solved >= 3 ? 1 : 0) + moreCrew(w);
  for (let k = 0, tries = 0; k < n && tries < 60; tries++) {
    const x = Math.min(MARCH.to + 1, c.x + 12 + nextRandom(w) * 6), z = c.z + (tries % 2 ? 1 : -1) * (1 + nextRandom(w) * 7);
    if (!isOpen(x, z, 1)) continue;
    spawnEnemy(w, k === 0 && w.solved >= 4 ? 'bruiser' : pick(w, kinds), x, z, c.id); k++;
  }
  if (c.t > 1) emit(w, 'backup', c.x + 14, 3, c.z);
}

const awake = (w: World, c: Crime) => w.enemies.filter((e) => e.crime === c.id && (e.state === 'chase' || e.state === 'windup' || e.state === 'recover'));
/** What is holding the march up right now, if anything. */
export function heldBy(w: World, c: Crime): '' | 'crooks' | 'barricade' {
  if (c.spots.some((s) => !s.done && s.x - c.x > 0 && s.x - c.x < 2.6)) return 'barricade';
  return awake(w, c).some((e) => e.x - c.x > -1 && e.x - c.x < 5.5 && Math.abs(e.z - c.z) < 4) ? 'crooks' : '';
}

export function stepMarch(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  if (c.waves && c.gauge >= AMBUSH[AMBUSH.length - c.waves]) { c.waves--; ambush(w, c); }
  const near = awake(w, c).filter((e) => Math.hypot(e.x - c.x, e.z - c.z) < 5.5).length;
  c.hp = Math.min(100, c.hp - Math.min(4, near) * M.drain * dt + (near ? 0 : 3 * dt));
  if (near) c.hurt = 0.1;
  const led = w.players.some((p) => p.ko <= 0 && Math.hypot(p.x - c.x, p.z - c.z) < M.lead);
  const want = heldBy(w, c) ? 0 : led ? M.led : M.walk;
  c.speed += (want - c.speed) * Math.min(1, dt * 4);
  const was = c.x; c.x += c.speed * dt; c.gauge = Math.min(100, ((c.x - MARCH.from) / (MARCH.to - MARCH.from)) * 100);
  if (c.speed > 0.5 && Math.floor(was / 9) !== Math.floor(c.x / 9)) emit(w, 'chant', c.x, 2.5, c.z);
  w.civs.filter((v) => v.crime === c.id && !v.safe).forEach((v, k) => Object.assign(v, rank(c, k)));
  if (c.x >= MARCH.to) return 'won';
  if (c.hp <= 0 || c.t > c.limit) return 'lost';
}
