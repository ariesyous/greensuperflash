import { describe, expect, it } from 'vitest';
import { AREAS, type AreaId } from '../src/sim/area';
import { blocked, collide, floorAt, raycast, STEP } from '../src/sim/collision';
import type { Box } from '../src/sim/city';
import { range } from '../src/sim/rng';
import type { World } from '../src/sim/types';
import { createWorld } from '../src/sim/world';

/** The plain way of doing it, looking at every building there is. The quick way has to give the very same answers. */
const floorSlow = (list: Box[], x: number, z: number, y: number, r: number) => list.reduce((best, b) => (b.top > best && y >= b.top - STEP && x > b.x0 - r * 0.5 && x < b.x1 + r * 0.5 && z > b.z0 - r * 0.5 && z < b.z1 + r * 0.5 ? b.top : best), 0);
function pushSlow(list: Box[], p: { x: number; y: number; z: number }, r: number) {
  for (const b of list) {
    if (p.y >= b.top - STEP || p.y < b.base - 2.4) continue;
    const cx = Math.min(b.x1, Math.max(b.x0, p.x)), cz = Math.min(b.z1, Math.max(b.z0, p.z)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; continue; }
    const l = p.x - b.x0, rr = b.x1 - p.x, n = p.z - b.z0, t = b.z1 - p.z, m = Math.min(l, rr, n, t);
    if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === n) p.z = b.z0 - r; else p.z = b.z1 + r;
  }
}
function raySlow(list: Box[], o: number[], d: number[], max: number) {
  let best = d[1] < 0 && o[1] > 0 ? Math.min(max, -o[1] / d[1]) : max;
  for (const b of list) {
    let t0 = -1e9, t1 = best;
    [[b.x0, b.x1], [b.base, b.top], [b.z0, b.z1]].forEach(([lo, hi], i) => { const a = (lo - o[i]) / d[i], c = (hi - o[i]) / d[i]; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); });
    if (t0 <= t1 && t0 > 0) best = t0;
  }
  return best;
}

describe('looking up nearby buildings', () => {
  for (const id of ['port', 'mainland'] as AreaId[]) it(`matches looking at every building, in the ${id}`, () => {
    // Nothing in the way but buildings: ramps, trains and jobs have tests of their own.
    const w = createWorld(1) as World, r = { rng: 77 }, { bounds, near, slopes } = AREAS[id], list = near.boxes; w.area = id; w.time = -1e6; w.crimes = []; w.builds = [];
    const clear = (x: number, z: number) => slopes.every((s) => Math.hypot(s.x - x, s.z - z) > 30) && (id === 'port' || (z > -55 && Math.abs(z - 56) > 12));
    let hits = 0;
    for (let n = 0; n < 20000; n++) {
      const b = list[Math.floor(range(r, 0, list.length))], close = n % 3 > 0, x = close ? range(r, b.x0 - 3, b.x1 + 3) : range(r, bounds.x0, bounds.x1), z = close ? range(r, b.z0 - 3, b.z1 + 3) : range(r, bounds.z0, bounds.z1), y = range(r, 0, 26), rad = range(r, 0.35, 1.7);
      if (!clear(x, z)) continue;
      expect(floorAt(w, x, z, y, rad)).toBe(floorSlow(list, x, z, y, rad));
      expect(blocked(w, x, y, z)).toBe(list.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 && y < q.top && y > q.base));
      const p = { x, y, z }, q = { x, y, z }; if (collide(w, p, rad).hit) hits++;
      pushSlow(list, q, rad); if (clear(q.x, q.z)) expect(p).toEqual({ x: Math.min(bounds.x1, Math.max(bounds.x0, q.x)), y, z: Math.min(bounds.z1, Math.max(bounds.z0, q.z)) });
      const a = range(r, 0, 6.28), up = range(r, -0.6, 0.6), d = [Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)];
      expect(raycast(w, x, y, z, d[0], d[1], d[2], 60)).toBe(raySlow(list, [x, y, z], d, 60));
    }
    expect(hits).toBeGreaterThan(1000);
  });
});
