import { T } from '../config/tuning';
import { isOpen } from './city';
import { dropTokens, emit } from './combat';
import { spawnEnemy } from './enemies/levy';
import { nextRandom } from './rng';
import { rule } from './surcharge';
import { anyHero, nearestHero } from './who';
import type { Tag, World } from './types';

const R = T.rival;
const here = (w: World) => w.enemies.find((e) => e.kind === 'lieutenant' && e.variant === 2 && e.state !== 'down');

/** The Adjuster assesses heroes for a living. They turn up three times, ready for whatever you lean on most. */
export const rivalDue = (w: World) => !w.rival.beaten && w.rival.seen < 3 && !here(w) && w.solved >= R.jobs[w.rival.seen];
/** The last visit has to be settled before the boss comes out. Someone who wins fast enough to miss it gets it now. */
export function rivalSettled(w: World): boolean {
  if (w.rival.beaten) return true;
  if (w.rival.seen < 3 && !here(w)) { w.rival.seen = 2; arrive(w); }
  return false;
}

const STUDY: Tag[] = ['dash', 'air', 'slip', 'throw', 'punch', 'slam', 'charge', 'beam', 'tool', 'draft', 'heavy'];
export const favourite = (w: World): Tag => STUDY.reduce((a, b) => ((w.used[b] ?? 0) > (w.used[a] ?? 0) ? b : a), STUDY[0]);

export function arrive(w: World) {
  const p = anyHero(w), r = w.rival;
  let x = p.x, z = p.z;
  // Close by if there is room. With a hero out at sea, on the nearest bit of shore.
  for (let n = 0; n < 90; n++) { const a = nextRandom(w) * 6.28, r = 13 + Math.max(0, n - 40) * 1.5; x = p.x + Math.sin(a) * r; z = p.z + Math.cos(a) * r; if (isOpen(x, z, 1.6)) break; }
  if (!isOpen(x, z, 1.6)) return;
  r.seen++; r.guard = favourite(w); r.t = 0;
  const e = spawnEnemy(w, 'lieutenant', x, z, -70, 14);
  e.variant = 2; e.mad = true; e.hp = e.max = R.hp * (1 + (r.seen - 1) * 0.3) * (1 + rule(w, 'skin') * T.surcharge.hp);
  emit(w, 'rival', x, 3, z, r.seen, r.guard);
}

export function stepRival(w: World, dt: number) {
  const e = here(w), r = w.rival;
  if (!e) {
    if (!r.beaten && w.enemies.some((q) => q.variant === 2 && q.kind === 'lieutenant' && q.state === 'down')) {
      r.beaten = true; w.up.loophole = 1; emit(w, 'rivalDown', w.players[0].x, w.players[0].y + 2, w.players[0].z, 0, r.guard);
    }
    return;
  }
  r.t += dt;
  const p = nearestHero(w, e), last = r.seen === 3;
  if ((!last && (e.hp <= e.max * R.flee + 0.01 || r.t > R.stay)) || w.phase !== 'city') {
    const hurt = e.hp <= e.max * R.flee + 0.01;
    if (hurt) { dropTokens(w, e.x, e.y, e.z, 12); w.meter = Math.min(100, w.meter + 25); }
    w.enemies = w.enemies.filter((q) => q !== e);
    emit(w, 'rivalFled', e.x, e.y + 1.5, e.z, hurt ? 1 : 0);
  } else if (Math.hypot(e.x - p.x, e.z - p.z) > 60) { // never far behind
    for (let n = 0; n < 30; n++) { const a = nextRandom(w) * 6.28, x = p.x + Math.sin(a) * 15, z = p.z + Math.cos(a) * 15; if (isOpen(x, z, 1.6)) { e.x = e.px = x; e.z = e.pz = z; e.y = e.py = 12; break; } }
  }
}
