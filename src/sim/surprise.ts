import { T } from '../config/tuning';
import { isOpen } from './city';
import { emit, hurtEnemy, hurtPlayer } from './combat';
import { spawnEnemy } from './enemies/levy';
import { nextRandom, pick, range } from './rng';
import { arrive, rivalDue } from './rival';
import { anyHero, nearestHero } from './who';
import type { Crime, Surprise, World } from './types';

const S = T.surprise;

/** Called when a job starts. The first one is left alone so there is time to learn. */
export const surpriseIn = (w: World) => (w.solved < 1 ? -1 : rivalDue(w) ? 6 : range(w, S.min, S.max));

export function stepSurprise(w: World, dt: number) {
  w.dark = Math.max(0, w.dark - dt);
  for (const c of w.crimes) if (!c.wait && c.after <= 0 && c.surprise > 0 && (c.surprise -= dt) <= 0) { c.surprise = -1; if (rivalDue(w)) arrive(w); else happen(w, c); }
  // The Tow Crew packs up once you leave them behind.
  if (w.tick % 30 === 0) w.enemies = w.enemies.filter((e) => { if (!e.team) return true; const p = nearestHero(w, e); return Math.hypot(e.x - p.x, e.z - p.z) < 75; });
  stepTrucks(w, dt);
}

function happen(w: World, c: Crime) {
  const air = c.kind === 'roofs' || c.kind === 'blimp' || c.kind === 'parcel' || c.kind === 'van' || c.kind === 'ship' || c.kind === 'chase' || c.kind === 'heist' || c.kind === 'wheel';
  const list = (air ? ['blackout', 'spill', 'truck'] : ['blackout', 'rivals', 'truck', 'spill']) as Surprise[];
  let s = pick(w, list.filter((q) => q !== w.lastSurprise));
  if (s === 'truck' && !truck(w)) s = 'spill';
  surprise(w, s);
}

/** Make one happen around the lead hero. */
export function surprise(w: World, s: Surprise) {
  const p = anyHero(w);
  w.lastSurprise = s;
  if (s === 'blackout') w.dark = S.dark;
  if (s === 'rivals') for (let n = 0, k = 0; n < 5 && k < 60; k++) {
    const a = nextRandom(w) * 6.28, r = range(w, 10, 16), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
    if (!isOpen(x, z, 1)) continue;
    const e = spawnEnemy(w, n === 4 ? 'bruiser' : 'attendant', x, z, -60, 8); e.team = 1; e.mad = true; n++;
  }
  if (s === 'spill') for (let n = 0; n < 9; n++) {
    const foes = w.enemies.filter((e) => e.state !== 'down' && Math.hypot(e.x - p.x, e.z - p.z) < 26), e = foes.length && n % 3 ? pick(w, foes) : p, x = e.x + range(w, -4, 4), z = e.z + range(w, -4, 4), y = 20 + n * 4.5;
    if (!isOpen(x, z, 0.8)) continue;
    w.props.push({ id: w.nextId++, kind: n % 4 === 3 ? 'crate' : 'barrel', x, y, z, px: x, py: y, pz: z, vx: 0, vy: -4, vz: 0, angle: 0, color: 0, state: 'flying', hp: 2, by: -1, homeX: x, homeZ: z, homeA: 0, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0 });
  }
  emit(w, 'surprise', p.x, p.y + 2, p.z, 0, s);
}

/** A runaway tow truck needs a clear straight run through where the hero is standing. */
export function truck(w: World): boolean {
  const p = anyHero(w);
  let best = 0, bx = 0, bz = 0, bd = [0, 0], span = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let back = 0, front = 0;
    while (back < 44 && isOpen(p.x - dx * (back + 2), p.z - dz * (back + 2), 1.5)) back += 2;
    while (front < 44 && isOpen(p.x + dx * (front + 2), p.z + dz * (front + 2), 1.5)) front += 2;
    const s = back + front + nextRandom(w) * 6;
    if (back >= 16 && back + front > 34 && s > best) { best = s; bx = p.x - dx * back; bz = p.z - dz * back; bd = [dx, dz]; span = back + front; }
  }
  if (!best) return false;
  w.trucks.push({ id: w.nextId++, x: bx, z: bz, px: bx, pz: bz, dx: bd[0], dz: bd[1], t: 0, end: S.truckWarn + span / S.truckSpeed, hits: [] });
  emit(w, 'truck', bx, 1, bz);
  return true;
}

function stepTrucks(w: World, dt: number) {
  for (const t of w.trucks) {
    t.px = t.x; t.pz = t.z; t.t += dt;
    if (t.t < S.truckWarn) { if (Math.floor(t.t * 4) !== Math.floor((t.t - dt) * 4)) emit(w, 'honk', t.x, 3, t.z, 1); continue; }
    t.x += t.dx * S.truckSpeed * dt; t.z += t.dz * S.truckSpeed * dt;
    const hit = (o: { id: number; x: number; y: number; z: number }) => !t.hits.includes(o.id) && o.y < 3 && Math.abs((o.x - t.x) * t.dx + (o.z - t.z) * t.dz) < 3.4 && Math.abs((o.x - t.x) * t.dz - (o.z - t.z) * t.dx) < 2.2;
    for (const e of w.enemies) if (e.state !== 'down' && e.state !== 'held' && hit(e)) { t.hits.push(e.id); hurtEnemy(w, e, 85, t.dx, t.dz, 30, 'env'); emit(w, 'heavy', e.x, e.y + 1, e.z, 85); }
    for (const p of w.players) if (hit(p)) { t.hits.push(p.id); hurtPlayer(w, p, S.truckDmg, t.dx, t.dz, 28); }
    for (const o of w.props) if ((o.state === 'rest' || o.state === 'drive') && hit(o)) { o.state = 'flying'; o.vx = t.dx * 24 + t.dz * 6; o.vz = t.dz * 24 - t.dx * 6; o.vy = 10; emit(w, 'crash', o.x, 1, o.z); }
    if (t.t >= t.end) emit(w, 'boom', t.x, 1.5, t.z, 5);
  }
  w.trucks = w.trucks.filter((t) => t.t < t.end);
}
