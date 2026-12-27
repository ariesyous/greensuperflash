import { T } from '../../config/tuning';
import { ROOFS } from '../city';
import { dropTokens, emit } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { nextRandom, pick } from '../rng';
import { fallen, ROOF_BOX } from '../ruin';
import { nearestHero } from '../who';
import type { Crime, World } from '../types';

const C = T.crimes.chase;

/** A cat burglar on the rooftops of the Canal Quarter. `fromI` and `toI` are the roofs being leapt between, `waves` the catches still to make, `cd` how long they cannot be touched. */
export function hide(s: { rng: number }, c: Crime, lead: { x: number; z: number }, tough: number) {
  const all = ROOFS.map((_, i) => i), d = (i: number) => Math.hypot(ROOFS[i].x - lead.x, ROOFS[i].z - lead.z), far = all.filter((i) => d(i) > 45 && d(i) < 130);
  c.fromI = c.fromJ = pick(s, far.length ? far : all); c.toI = c.fromI;
  const r = ROOFS[c.fromI]; c.x = r.x; c.y = r.y; c.z = r.z;
  c.hp = c.max = C.hp * tough; c.limit = C.limit; c.waves = C.catches;
}

/** Off to whichever roof takes them furthest from the nearest hero, without doubling straight back. */
function choose(w: World, c: Crime) {
  const p = nearestHero(w, c), up = (i: number) => !fallen(w, ROOF_BOX[i]); let best = -Infinity, to = c.toI;
  // With every roof nearby gone, it is one enormous leap to any that is left.
  for (const i of ROOFS[c.toI].near.some(up) ? ROOFS[c.toI].near.filter(up) : ROOFS.map((_, n) => n).filter((n) => up(n) && n !== c.toI)) {
    const r = ROOFS[i], s = Math.hypot(r.x - p.x, r.z - p.z) + nextRandom(w) * 12 - (i === c.fromI ? 14 : 0);
    if (s > best) { best = s; to = i; }
  }
  c.fromI = c.toI; c.toI = to;
}

/** Height along the way between two roofs: flat to the edge, a leap across the gap, flat again. */
function heightAt(a: (typeof ROOFS)[number], b: (typeof ROOFS)[number], s: number): { y: number; air: boolean } {
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = Math.abs(b.x - a.x) / L, uz = Math.abs(b.z - a.z) / L, edge = (r: typeof a) => Math.min(r.hw / (ux + 1e-6), r.hd / (uz + 1e-6)), off = edge(a), on = L - edge(b);
  if (s <= off || on <= off) return { y: s <= off ? a.y : b.y, air: false };
  if (s >= on) return { y: b.y, air: false };
  const k = (s - off) / (on - off); return { y: a.y + (b.y - a.y) * k + 4 * k * (1 - k) * (0.8 + (on - off) * 0.17), air: true };
}

export function stepChase(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  if (c.hp <= 0) {
    c.waves--; dropTokens(w, c.x, c.y, c.z, 6);
    if (!c.waves) {
      const e = spawnEnemy(w, 'attendant', c.x, c.z, -1, c.y); e.bag = true; e.state = 'down'; e.t = 0; e.vy = 11; e.vx = Math.sin(c.angle) * 5; e.vz = Math.cos(c.angle) * 5;
      return 'won';
    }
    c.hp = c.max; c.cd = C.slip; c.stall = 0; emit(w, 'giveslip', c.x, c.y + 1, c.z, c.waves);
  }
  if (c.t > c.limit) return 'lost';
  c.cd -= dt; c.stall -= dt; c.idle -= dt;
  const p = nearestHero(w, c), d = Math.hypot(p.x - c.x, p.z - c.z), a = ROOFS[c.fromI], b = ROOFS[c.toI];
  const s = Math.hypot(c.x - a.x, c.z - a.z), { air } = heightAt(a, b, s);
  // Far ahead, they stop to gloat. In mid-leap nobody can stop.
  const want = c.cd > 0 ? C.dash : air ? C.speed : c.stall > 0 || d > C.gloat ? 0 : C.speed;
  c.speed = air ? Math.max(9, want) : c.speed + (want - c.speed) * Math.min(1, dt * 12);
  const L = Math.hypot(b.x - a.x, b.z - a.z), n = s + c.speed * dt;
  if (n >= L || !L) { c.x = b.x; c.z = b.z; c.y = b.y; if (want) choose(w, c); }
  else { c.x = a.x + ((b.x - a.x) * n) / L; c.z = a.z + ((b.z - a.z) * n) / L; c.y = heightAt(a, b, n).y; c.angle = Math.atan2(b.x - a.x, b.z - a.z); }
  if (c.idle <= 0 && c.cd <= 0 && c.stall <= 0 && p.ko <= 0 && d > 5 && d < 24) { // something from the loot bag, over the shoulder
    c.idle = C.every; const t = Math.max(0.3, d / 20), y = c.y + 1.6;
    w.shots.push({ id: w.nextId++, kind: 'clamp', x: c.x, y, z: c.z, px: c.x, py: y, pz: c.z, vx: (p.x + p.vx * t * 0.4 - c.x) / t, vz: (p.z + p.vz * t * 0.4 - c.z) / t, vy: (p.y + 1 - y) / t + 7 * t, dmg: C.dmg, t: 0, by: c.id });
    emit(w, 'throw', c.x, y, c.z);
  }
}
