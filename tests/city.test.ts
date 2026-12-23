import { describe, expect, it } from 'vitest';
import { createWorld } from '../src/sim/world';
import { canDrive, chalkTrail, CITY, FIGHT_SPOTS, GLOVE_SPOTS, isOpen, isWater, LAND, OUTPOSTS, PLAZA, ROADS_X, ROADS_Z, SHOPS, TRIALS } from '../src/sim/city';

const open = (s: { x: number; z: number }, pad: number, what: string) => expect(isOpen(s.x, s.z, pad), `${what} ${JSON.stringify(s)}`).toBe(true);

describe('city layout', () => {
  it('keeps every activity on clear, dry ground', () => {
    open(PLAZA, 8, 'plaza');
    FIGHT_SPOTS.forEach((s) => open(s, 4, 'fight')); OUTPOSTS.forEach((s) => open(s, 4, 'outpost')); SHOPS.forEach((s) => open(s, 2, 'shop'));
    GLOVE_SPOTS.forEach((s) => open(s, 1.5, 'glove')); TRIALS.forEach((s) => open(s, 1.5, s.name));
    for (const p of createWorld(3).props) open(p, 0.4, p.kind);
    GLOVE_SPOTS.forEach((_, i) => { for (const m of chalkTrail(i)) open(m, 0.5, `trail ${i}`); });
    for (const t of TRIALS) for (const g of t.gates) expect(CITY.some((b) => g.x > b.x0 && g.x < b.x1 && g.z > b.z0 && g.z < b.z1 && g.y + 1 < b.top && g.y + 1 > b.base), `${t.name} ${JSON.stringify(g)}`).toBe(false);
  });
  it('has no building standing in water or across a street', () => {
    for (const b of CITY) {
      if (b.kind === 'ship' || b.base > 0 || b.z1 < -76) continue;
      for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) expect(isWater(x, z), JSON.stringify(b)).toBe(false);
    }
    ROADS_X.forEach((x, i) => ROADS_Z.forEach((z, j) => {
      for (const [a, c] of [[i + 1, j], [i, j + 1]]) {
        if (a >= ROADS_X.length || c >= ROADS_Z.length || !canDrive(i, j, a, c)) continue;
        for (let k = 0; k <= 1; k += 0.1) expect(isOpen(x + (ROADS_X[a] - x) * k, z + (ROADS_Z[c] - z) * k, 2), `road ${i},${j} to ${a},${c}`).toBe(true);
      }
    }));
  });
  it('lets a van drive on from every junction without reversing', () => {
    ROADS_X.forEach((_, i) => ROADS_Z.forEach((_, j) => {
      const exits = [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([a, c]) => ROADS_X[a] !== undefined && ROADS_Z[c] !== undefined && canDrive(i, j, a, c));
      if (exits.length) expect(exits.length, `${i},${j}`).toBeGreaterThan(1);
    }));
    expect(LAND.length).toBeGreaterThan(4);
  });
});
