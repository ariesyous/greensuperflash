import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import {
  BANK, blockRect, MOLTEN, PRESS, RIDES, SPRINKLERS, WHEEL, type Bouncer, BOUNCERS, type Box, CANALS, CRANES, chalkTrail, CITY, DECK, type District, districtOf, hasRoad, isOpen, isWater, LAND, PIERS, ROADS_X, ROADS_Z, SEA, SLOPES, TRAM_END, TRAM_START, WEST,
} from '../sim/city';
import { HIGH_ROAD, HQ, LAND_WEST, LINES, LOW_ROAD, ROADS_WX, ROADS_WZ, hasRoadWest, SEA_WEST, SLOPES_WEST, TABLES, VAULT, YARD } from '../sim/mainland';
import { Geo } from './geo';
import { flat, type Materials } from './materials';
import { Rubble, type Slot, Tile } from './rubble';

type Pt = [number, number];
const SUN = { x: 0.42 / 0.78, z: 0.46 / 0.78 };
const mix = (a: number, b: number, k: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s;
  return f(16) | f(8) | f(0);
};
const noise = (seed: number) => (n: number) => { const s = Math.sin(seed * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); };

/** Convex hull, used for building shadows. */
function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]) => {
    const h: Pt[] = [];
    for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

/** Keep the part of a convex polygon where axis `k` is below (or above) `at`. */
function cut(p: Pt[], k: 0 | 1, at: number, below: boolean): Pt[] {
  const inside = (q: Pt) => (below ? q[k] <= at : q[k] >= at), out: Pt[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) { const t = (at - a[k]) / (b[k] - a[k]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out;
}
/** Canal stretches between the bridges. */
const WET: { x0: number; x1: number; z0: number; z1: number }[] = [];
for (const [i, c] of CANALS.entries()) {
  const lo = i ? c.x0 : c.z0, hi = i ? c.x1 : c.z1; let from = lo;
  for (const r of [...(i ? ROADS_X : ROADS_Z).filter((v) => v + 5.6 > lo && v - 5.6 < hi), 1e9]) {
    const to = Math.min(hi, r - 5.6);
    if (to > from) WET.push(i ? { x0: from, x1: to, z0: c.z0, z1: c.z1 } : { x0: c.x0, x1: c.x1, z0: from, z1: to });
    from = Math.max(from, r + 5.6);
  }
}
function dry(poly: Pt[]): Pt[][] {
  let list = [poly];
  for (const w of WET) list = list.flatMap((p) => {
    const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
    if (Math.max(...xs) <= w.x0 || Math.min(...xs) >= w.x1 || Math.max(...zs) <= w.z0 || Math.min(...zs) >= w.z1) return [p];
    const mid = cut(cut(p, 0, w.x0, false), 0, w.x1, true);
    return [cut(p, 0, w.x0, true), cut(p, 0, w.x1, false), cut(mid, 1, w.z0, true), cut(mid, 1, w.z1, false)].filter((q) => q.length > 2);
  });
  return list;
}
const rect = (x0: number, x1: number, z0: number, z1: number): Pt[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

const PAVE: Record<District, number> = { downtown: 0xd8d0c0, docks: 0xb9b2a4, boardwalk: 0xe6c79a, oldtown: 0xd9b79a, foundry: 0xa9a49c, gardens: 0x8fbf6a, interchange: 0xc4bdb0, railyard: 0x9d9488, heights: 0xd9cfd6 };

export interface CityView { wheel: Mesh; rubble: Rubble; setTrail(spot: number, visible: boolean): void }

export function buildCityView(scene: Scene, m: Materials): CityView {
  // Everything is baked into 48 m tiles, so whatever is behind you or lost in haze costs nothing.
  const tiles = new Map<string, Geo>();
  const at = (x: number, z: number) => { const k = `${Math.floor(x / 48)},${Math.floor(z / 48)}`; let g = tiles.get(k); if (!g) tiles.set(k, (g = new Geo(0.06))); return g; };
  const finish = (mesh: Mesh) => { mesh.material = m.city; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true; return mesh; };

  // Ground.
  const land = new Geo(0), tone = { city: 0x5b6072, plank: 0xc99d6c, sand: 0xf1dba6, grass: 0x86b562, rock: 0x9a9488 }, low = { city: 0, plank: -0.01, sand: -0.05, grass: -0.04, rock: -0.06 };
  for (const l of LAND) for (const p of dry(l.pts)) land.plate(p, low[l.kind], tone[l.kind], 2.4, l.kind === 'sand' ? 0xd8bd85 : 0x8b8577);
  for (const p of PIERS) land.plate(rect(p.x0, p.x1, p.z0, p.z1), 0.02, 0xb08b63, 0.7, 0x80603f);
  const area = (x0: number, x1: number, z0: number, z1: number, y: number, c: number) => { for (const p of dry(rect(x0, x1, z0, z1))) land.plate(p, y, c); };
  for (let i = 0; i < ROADS_X.length - 1; i++) for (let j = 0; j < ROADS_Z.length - 1; j++) {
    const b = blockRect(i, j), zone = districtOf(i, j);
    if (zone === 'gardens') continue;
    area(b.x0 - 0.25, b.x1 + 0.25, b.z0 - 0.25, b.z1 + 0.25, 0.03, 0x77736c);
    area(b.x0, b.x1, b.z0, b.z1, 0.05, PAVE[zone]);
    if (i === 5 && j === 1) area(b.x0 + 1.5, b.x1 - 1.5, b.z0 + 1.5, b.z1 - 1.5, 0.07, 0x8fbf6a);
    if (i === 4 && j === 2) for (let u = 0; u < 6; u++) for (let v = 0; v < 6; v++) if ((u + v) % 2) area(b.x0 + u * 4, b.x0 + u * 4 + 4, b.z0 + v * 4, b.z0 + v * 4 + 4, 0.07, 0xc6b595);
    if (zone === 'oldtown') area(b.x0 + 8, b.x1 - 8, b.z0 + 8, b.z1 - 8, 0.07, 0x9cb87a);
  }
  area(-46, 46, 77, 145, 0.04, 0x8fbf6a); area(-3, 3, 77, 145, 0.06, 0xe6d9b8); area(-46, 46, 111, 115, 0.06, 0xe6d9b8);
  area(-176, -170.5, -76, 163, 0.05, 0xc9c0b0); area(-160, 127, 155.5, 163, 0.05, 0xc9c0b0); area(-176, 127, -76, -73.5, 0.05, 0xc9c0b0);
  const line = 0xf4e7b4, white = 0xece6d8, busy = (v: number, list: number[]) => list.some((r) => Math.abs(v - r) < 7.5);
  ROADS_X.forEach((x, i) => { for (let j = 0; j < ROADS_Z.length - 1; j++) if (hasRoad(i, j, i, j + 1)) for (let z = ROADS_Z[j]; z < ROADS_Z[j + 1]; z += 4) if (!busy(z, ROADS_Z)) area(x - 0.13, x + 0.13, z, z + 2, 0.03, line); });
  ROADS_Z.forEach((z, j) => { if (z) for (let i = 0; i < ROADS_X.length - 1; i++) if (hasRoad(i, j, i + 1, j)) for (let x = ROADS_X[i]; x < ROADS_X[i + 1]; x += 4) if (!busy(x, ROADS_X)) area(x, x + 2, z - 0.13, z + 0.13, 0.03, line); });
  ROADS_X.forEach((x, i) => ROADS_Z.forEach((z, j) => {
    const arms: [number, number, boolean][] = [[0, 1, j < 6 && hasRoad(i, j, i, j + 1)], [0, -1, j > 0 && hasRoad(i, j - 1, i, j)], [1, 0, i < 8 && hasRoad(i, j, i + 1, j)], [-1, 0, i > 0 && hasRoad(i - 1, j, i, j)]];
    for (const [u, v, on] of arms) if (on) for (let k = -4; k <= 4; k += 1.6) area(x + u * 6 + v * k - (u ? 0.8 : 0.4), x + u * 6 + v * k + (u ? 0.8 : 0.4), z + v * 6 + u * k - (v ? 0.8 : 0.4), z + v * 6 + u * k + (v ? 0.8 : 0.4), 0.035, white);
  }));
  for (const z of [-0.8, 0.8]) area(TRAM_START - 4, TRAM_END + 4, z - 0.1, z + 0.1, 0.045, 0xc7ccd6);
  for (let x = TRAM_START - 3; x < TRAM_END + 4; x += 1.8) area(x, x + 0.45, -1.3, 1.3, 0.04, 0x474b5b);
  for (let z = -66; z < 156; z += 2) land.slab(128, 142, z, z + 0.14, 0.01, 0x9b7248);
  for (const p of PIERS) for (let z = p.z0; z < p.z1; z += 1.8) land.slab(p.x0, p.x1, z, z + 0.14, 0.04, 0x80603f);
  mainlandGround(land, area);
  const ground = finish(land.build('ground', scene)); ground.alwaysSelectAsActiveMesh = true;

  const water = new Geo(0).slab(-800, 400, -340, 410, -0.9, 0xffffff).build('water', scene);
  water.material = m.water; water.freezeWorldMatrix(); water.alwaysSelectAsActiveMesh = true;

  // Each building, and each awning, remembers its place in its tile, so that it can be knocked out of it.
  const baked = new Map<Geo, Tile>(), tile = (g: Geo) => { let t = baked.get(g); if (!t) baked.set(g, (t = new Tile(g))); return t; };
  const slot = (g: Geo, draw: () => void): Slot => { const from = g.count; draw(); return { tile: tile(g), from, to: g.count }; };
  const slots = [...CITY.map((b, i) => [b, i] as const), ...WEST.map((b, i) => [b, i + 500] as const)].map(([b, i]) => { const g = at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); return slot(g, () => building(g, b, i)); });
  furniture(at); mainlandFurniture(at);
  const cloth = BOUNCERS.map((b, i) => { const g = at(b.x, b.z); return slot(g, () => hang(g, b, i)); });
  for (const [k, g] of tiles) if (!g.empty) finish(tile(g).bake('tile' + k, scene));

  // Soft-edged shadows would cost too much, so each building gets one flat printed shadow.
  const sh = new Geo(0);
  const printed = [...CITY, ...WEST].map((b) => slot(sh, () => {
    if (b.kind === 'ship') return;
    const pts: Pt[] = [];
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of [b.base, b.top]) pts.push([x + SUN.x * y, z + SUN.z * y]);
    sh.poly(hull(pts), 0.09);
  }));
  const shadow = tile(sh).bake('shadows', scene);
  shadow.material = flat(scene, 0.12, 0.1, 0.3, 0.4, true); shadow.freezeWorldMatrix(); shadow.alwaysSelectAsActiveMesh = true;

  // The big wheel on the fun pier turns.
  const w = new Geo(0.08);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.2832, s = Math.sin(a), c = Math.cos(a);
    w.box(0, s * 5.5, c * 5.5, 0.3, 0.3, 11, 0xf6f1e4, { rx: -a, ink: 0.05 }).box(0, Math.sin(a + 0.26) * 10.6, Math.cos(a + 0.26) * 10.6, 0.5, 0.5, 5.8, 0xd95d39, { rx: Math.PI / 2 - a - 0.26 });
    w.ball(0, s * 11, c * 11, 1, 1, 1, [0xf6bf26, 0x4fb8c4, 0xe85d75, 0x9b7fd1][i % 4], { n: 6 });
  }
  const wheel = w.cyl(0, 0, 0, 1.2, 1.2, 1.6, 8, 0xf6bf26, { rz: Math.PI / 2 }).build('wheel', scene);
  wheel.material = m.city; wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z);

  let trail: Mesh | null = null, shown = -1;
  const chalk = flat(scene, 0.62, 0.36, 1, 0.95);
  return {
    wheel, rubble: new Rubble(scene, m, slots, printed, cloth),
    setTrail(spot, visible) {
      if (spot !== shown) {
        trail?.dispose(); shown = spot;
        const c = new Geo(0);
        for (const a of chalkTrail(spot)) {
          const s = Math.sin(a.a), k = Math.cos(a.a), p = (u: number, v: number): Pt => [a.x + s * u + k * v, a.z + k * u - s * v];
          for (const v of [-1, 1]) c.poly([p(1.6, 0), p(0.9, 0), p(-0.8, v * 1.3), p(-0.2, v * 1.4)], 0.1);
          c.poly([p(-0.2, 0.18), p(-0.2, -0.18), p(-2, -0.18), p(-2, 0.18)], 0.1);
        }
        trail = c.build('chalk', scene); trail.material = chalk; trail.alwaysSelectAsActiveMesh = true;
      }
      trail!.setEnabled(visible);
    },
  };
}

function furniture(at: (x: number, z: number) => Geo) {
  const tree = (x: number, z: number, s: number, c = 0x6aa84f) => at(x, z).cyl(x, 0.9 * s, z, 0.2, 0.16, 1.8 * s, 6, 0x7a5638).ball(x, 2.7 * s, z, 1.25 * s, 1.3 * s, 1.25 * s, c, { n: 6 }).ball(x + 0.5 * s, 3.6 * s, z + 0.3, 0.8 * s, 0.8 * s, 0.8 * s, mix(c, 0xffff90, 0.25), { n: 6 });
  const lamp = (x: number, z: number, c = 0x3c4658) => at(x, z).cyl(x, 2.4, z, 0.1, 0.07, 4.8, 5, c).box(x, 4.9, z, 0.5, 0.5, 0.5, 0xfff0b8, { glow: true, taper: 0.7 });
  const bench = (x: number, z: number, along: boolean) => at(x, z).box(x, 0.5, z, along ? 0.55 : 2, 0.12, along ? 2 : 0.55, 0xa0623a).box(x, 0.25, z, along ? 0.4 : 1.6, 0.4, along ? 1.6 : 0.4, 0x3c4658, { ink: 0 });
  for (let i = 0; i < ROADS_X.length - 1; i++) for (let j = 0; j < ROADS_Z.length - 1; j++) {
    const b = blockRect(i, j), zone = districtOf(i, j), r = noise(i * 9 + j);
    if (zone === 'gardens') continue;
    let n = 0;
    const kerb = (x: number, z: number, along: boolean) => {
      const k = r(n++);
      if (isWater(x, z) || isWater(x + 1, z) || isWater(x, z + 1) || (z > DECK.z0 - 3 && z < DECK.z1 + 3) || (Math.abs(x - BANK.x) < 6 && Math.abs(z - BANK.z) < 3)) return;
      if (n % 3 === 1) { lamp(x, z, zone === 'oldtown' ? 0x2f5a4a : 0x3c4658); return; }
      const g = at(x, z);
      if (zone === 'foundry' || zone === 'docks') { if (k < 0.5) g.cyl(x, 0.45, z, 0.28, 0.24, 0.9, 6, 0xe3a72f).cyl(x, 0.95, z, 0.34, 0.34, 0.16, 6, 0x3c4658); return; }
      if (k < 0.34) tree(x, z, 0.95 + k, zone === 'oldtown' ? 0xd98a4a : zone === 'boardwalk' ? 0x57b08a : 0x6aa84f);
      else if (k < 0.5) bench(x, z, along);
      else if (k < 0.62) g.cyl(x, 0.4, z, 0.2, 0.18, 0.8, 6, 0xd3423a).ball(x, 0.85, z, 0.2, 0.18, 0.2, 0xd3423a, { n: 6 });
      else if (k < 0.74) g.box(x, 0.55, z, 0.7, 1.1, 0.7, 0x2f7f86).box(x, 1.15, z, 0.8, 0.12, 0.8, 0x3c4658);
      else if (k < 0.86) g.cyl(x, 1.4, z, 0.05, 0.05, 2.8, 4, 0x8b97a3).box(x, 2.6, z, along ? 0.1 : 1, 0.7, along ? 1 : 0.1, 0x1f9e9a);
    };
    for (let x = b.x0 + 2; x < b.x1 - 1; x += 7) { kerb(x, b.z0 + 0.8, false); kerb(x + 1.5, b.z1 - 0.8, false); }
    for (let z = b.z0 + 5; z < b.z1 - 4; z += 7) { kerb(b.x0 + 0.8, z, true); kerb(b.x1 - 0.8, z, true); }
  }
  // Parks.
  for (const [x, z, s] of [[26, -26, 1.3], [30, -9, 1.1], [42, -26, 1.2], [27, -15, 1], [35, -27, 0.9], [-11, 6, 1], [11, 6, 1], [-11, 28, 1], [11, 28, 1]]) tree(x, z, s);
  const r = noise(77);
  for (let k = 0; k < 46; k++) { const x = -44 + r(k) * 88, z = 79 + r(k + 99) * 64; if (Math.abs(x) > 5 && Math.abs(z - 113) > 4 && Math.hypot(x, z - 98) > 15 && isOpen(x, z, 2)) tree(x, z, 1 + r(k + 200) * 0.7, k % 5 ? 0x6aa84f : 0xe59aa8); }
  for (let k = 0; k < 40; k++) { const x = -44 + r(k + 300) * 88, z = 79 + r(k + 400) * 64; if (isOpen(x, z, 0.5) && Math.abs(x) > 3.5) at(x, z).ball(x, 0.2, z, 0.35, 0.3, 0.35, [0xe85d75, 0xf6bf26, 0xf6f1e4, 0x9b7fd1][k % 4], { n: 6, ink: 0.03 }); }
  // Plaza fountain is drawn low so nobody trips on it.
  at(0, 17).cyl(0, 0.12, 17, 4.2, 4.2, 0.24, 12, 0xb9c1c9).cyl(0, 0.16, 17, 3.7, 3.7, 0.24, 12, 0x4fb8c4, { ink: 0 });
  // Boardwalk: benches, palms, striped tents and strings of bulbs.
  for (let z = -60; z < 152; z += 11) {
    if (z > 52 && z < 74) continue;
    if (!RIDES.some((r) => Math.abs(r.z - z) < 4)) bench(140.5, z, true);
    if ((z + 60) % 22 === 0) { const g = at(141, z + 5); g.cyl(141, 2.6, z + 5, 0.26, 0.16, 5.2, 6, 0x9a7048); for (let a = 0; a < 6; a++) g.box(141 + Math.sin(a * 1.05) * 1.2, 5.2, z + 5 + Math.cos(a * 1.05) * 1.2, 0.6, 0.12, 2.4, 0x57b08a, { ry: a * 1.05, rx: 0.35 }); }
    const g = at(129, z); g.cyl(129.4, 2, z, 0.08, 0.08, 4, 4, 0xf6f1e4); for (let u = 0; u < 5; u++) g.box(129.4, 3.9 - Math.sin((u / 5) * 3.14) * 0.6, z + u * 2.2, 0.22, 0.22, 0.22, [0xffd34d, 0xff7a5a, 0x7fe0d8][u % 3], { glow: true, ink: 0 });
  }
  for (let z = -48; z < 146; z += 24) { const x = 147 + (z % 5); if (isWater(x, z)) continue; at(x, z).cyl(x, 1.2, z, 0.06, 0.06, 2.4, 4, 0xf6f1e4).cyl(x, 2.5, z, 1.7, 0.1, 0.7, 8, [0xe85d75, 0x4fb8c4, 0xf2a03d][Math.abs(z) % 3]).box(x + 1.8, 0.1, z, 0.9, 0.1, 2.2, 0x4fb8c4); }
  // Wheel legs, lighthouse, dock cranes.
  for (const x of [158.4, 161.6]) for (const s of [-1, 1]) at(160, 64).box(x, 7, 64 + s * 2.6, 0.5, 14.6, 0.5, 0x3c4658, { rx: s * 0.36 });
  const L = at(172, -95);
  for (let k = 0; k < 6; k++) L.cyl(172, 1.4 + k * 2.6, -95, 2.6 - k * 0.24, 2.4 - k * 0.24, 2.6, 9, k % 2 ? 0xf6f1e4 : 0xd3423a);
  L.cyl(172, 17, -95, 1.9, 1.9, 0.5, 9, 0x3c4658).cyl(172, 18.3, -95, 1.1, 1.1, 2.2, 8, 0xffe08a, { glow: true }).cyl(172, 20, -95, 1.6, 0.1, 1.3, 9, 0xd3423a);
  for (const { x, z } of CRANES) {
    const g = at(x, z);
    for (const s of [-1, 1]) g.box(x + s * 2.6, 7, z - 0.6, 0.7, 14, 0.7, 0xe3a72f).box(x + s * 2.6, 7, z + 1.2, 0.5, 14.4, 0.5, 0xe3a72f, { rx: -0.12 }).box(x + s * 2.6, 0.5, z + 0.3, 1.1, 1, 3.2, 0x3c4658);
    g.box(x - 0.9, 14.4, z, 0.5, 1, 27, 0xe3a72f).box(x + 0.9, 14.4, z, 0.5, 1, 27, 0xe3a72f).box(x, 14, z, 6, 0.6, 0.8, 0xe3a72f).box(x + 3.9, 12.6, z, 2, 2.2, 2.4, 0x3c4658).box(x + 3.9, 12.8, z + 1.22, 1.6, 1.2, 0.1, 0xffe39a, { ink: 0, glow: true });
    for (const s of [-1, 1]) g.box(x, 14.4, z + s * 13.4, 2.4, 1.2, 0.5, 0xd3423a);
    for (let k = -8; k <= 8; k += 4) g.slab(x - 1.6, x + 1.6, z + 6.5 + k * 0.25 - 0.18, z + 6.5 + k * 0.25 + 0.18, 0.05, 0xe3a72f); // hatching where the box comes down
  }
  // The Foundry's troughs: a glowing slab with a low lip, so the edge is easy to read.
  for (const m of MOLTEN) {
    const x = (m.x0 + m.x1) / 2, z = (m.z0 + m.z1) / 2, w = m.x1 - m.x0, d = m.z1 - m.z0, g = at(x, z), r = noise(Math.round(x * 7));
    g.box(x, 0.06, z, w, 0.1, d, 0xff7a24, { ink: 0, glow: true });
    for (let k = 0; k < (w * d) / 3; k++) g.box(m.x0 + 0.5 + r(k) * (w - 1), 0.12, m.z0 + 0.5 + r(k + 50) * (d - 1), 0.4 + r(k + 90), 0.02, 0.3 + r(k + 130) * 0.8, k % 3 ? 0xffc14a : 0xa8321e, { ink: 0, glow: k % 3 > 0 });
    for (const s of [-1, 1]) g.box(x + s * (w / 2 + 0.15), 0.14, z, 0.3, 0.28, d + 0.6, 0x3c4658, { ink: 0.04 }).box(x, 0.14, z + s * (d / 2 + 0.15), w, 0.28, 0.3, 0x3c4658, { ink: 0.04 });
  }
  for (let k = 0; k < 7; k++) at(PRESS.x, -24).slab(PRESS.x - 4.4 + k * 1.4, PRESS.x - 3.8 + k * 1.4, -27.4, -26.8, 0.07, 0xe3a72f);
  // The bank's front: steps, columns, a pediment and a sign. The vault door itself is drawn live.
  const B = at(BANK.x, BANK.z);
  B.box(BANK.x, 0.12, BANK.z - 0.7, 9, 0.24, 1.4, 0xd8d0c0, { ink: 0.04 }).box(BANK.x, 2.3, BANK.z - 0.12, 5, 4.4, 0.2, 0x3c4658, { ink: 0.04 }).box(BANK.x, 5, BANK.z - 0.55, 9.2, 0.7, 1.2, 0xf6f1e4).box(BANK.x, 5.75, BANK.z - 0.5, 7, 0.9, 1, 0xf6f1e4, { taper: 0.6 }).cyl(BANK.x, 5.8, BANK.z - 1.05, 0.42, 0.42, 0.16, 10, 0xf6bf26, { rx: Math.PI / 2 });
  for (const s of [-4, -2.9, 2.9, 4]) B.cyl(BANK.x + s, 2.45, BANK.z - 0.7, 0.36, 0.3, 4.5, 8, 0xf6f1e4);
  for (let k = -1; k <= 1; k++) B.box(BANK.x + k * 1.5, 7.1, BANK.z - 0.3, 1, 1, 0.3, 0xf6bf26, { glow: true });
  // Boardwalk rides. The teacups themselves turn, so they are drawn live.
  for (const r of RIDES) {
    const g = at(r.x, r.z).cyl(r.x, 0.06, r.z, 2.8, 2.8, 0.12, 16, r.kind === 'cups' ? 0x9b7fd1 : 0xe85d75, { ink: 0.04 });
    if (r.kind === 'cups') continue;
    g.cyl(r.x, 0.16, r.z, 1.7, 1.5, 0.2, 12, 0xf6bf26).cyl(r.x, 0.28, r.z, 0.9, 0.9, 0.1, 10, 0xf6f1e4).box(r.x + 3.2, 4.4, r.z, 0.5, 8.8, 1.5, 0x2f7f86).cyl(r.x + 3.2, 9.4, r.z, 0.9, 0.9, 0.5, 10, 0xf6bf26, { rz: Math.PI / 2, glow: true });
    for (let k = 0; k < 7; k++) g.box(r.x + 2.92, 1 + k * 1.1, r.z, 0.08, 0.6, 1.1, [0x6cc4a1, 0xf6bf26, 0xf2a03d, 0xd3423a][k >> 1], { ink: 0, glow: true });
  }
  for (const q of SPRINKLERS) { const g = at(q.x, q.z).cyl(q.x, 0.25, q.z, 0.18, 0.12, 0.5, 6, 0x3c4658).box(q.x, 0.55, q.z, 0.8, 0.14, 0.14, 0xf6bf26, { ink: 0.03 }); for (let k = 0; k < 8; k++) g.ball(q.x + Math.sin(k * 0.785) * 5.8, 0.06, q.z + Math.cos(k * 0.785) * 5.8, 0.3, 0.08, 0.3, 0x5f9a48, { n: 5, ink: 0 }); }
  // Closed bridge to the mainland.
  for (const z of [30, 34, 38]) at(-177, z).box(-177.5, 0.7, z, 1, 1.4, 3.4, z === 34 ? 0xf6f1e4 : 0xd3423a);
  for (let x = -256; x < -180; x += 19) for (const z of [29.4, 38.6]) at(x, z).box(x, 7, z, 0.9, 14, 0.9, 0xb0563f).box(x, 0.8, z, 19, 0.3, 0.3, 0xb0563f, { ink: 0 });
  // Buoys show where the current starts.
  const buoy = (x: number, z: number) => at(x, z).cyl(x, -0.3, z, 0.9, 0.7, 1.2, 7, 0xd95d39).cyl(x, 0.9, z, 0.5, 0.15, 1.4, 6, 0xf6f1e4).box(x, 1.8, z, 0.3, 0.3, 0.3, 0xffd34d, { glow: true });
  for (let x = SEA.x0; x <= SEA.x1; x += 24) { buoy(x, SEA.z0); buoy(x, SEA.z1); }
  for (let z = SEA.z0; z <= SEA.z1; z += 24) { buoy(SEA.x0, z); buoy(SEA.x1, z); }
  // Canal rails and moored rowing boats.
  for (const w of WET) {
    const up = w.x1 - w.x0 < 8, len = up ? w.z1 - w.z0 : w.x1 - w.x0;
    for (const s of [0, 1]) for (let u = 1; u < len - 1; u += 5) {
      const x = up ? (s ? w.x1 + 0.4 : w.x0 - 0.4) : w.x0 + u, z = up ? w.z0 + u : s ? w.z1 + 0.4 : w.z0 - 0.4;
      if (!isWater(x, z)) at(x, z).cyl(x, 0.4, z, 0.13, 0.13, 0.8, 5, 0x3c4658);
    }
    const x = up ? w.x0 + 1.3 : (w.x0 + w.x1) / 2, z = up ? (w.z0 + w.z1) / 2 : w.z0 + 1.3;
    if (len > 12) at(x, z).box(x, -0.75, z, up ? 1.5 : 4, 0.6, up ? 4 : 1.5, 0x9a4a38).box(x, -0.5, z, up ? 1.1 : 3.5, 0.2, up ? 3.5 : 1.1, 0xe6d5b8, { ink: 0 });
  }
  // Raised road legs and its ramps.
  for (let x = DECK.x0 + 1; x <= DECK.x1; x += 18) for (const z of [DECK.z0 + 0.6, DECK.z1 - 0.6]) at(x, z).box(x, 2.9, z, 1, 5.8, 1, 0x8b97a3).box(x, 1, z, 1.1, 0.5, 1.1, 0xf6bf26, { ink: 0 });
  for (const s of SLOPES) {
    const g = at(s.x, s.z), c = s.top > 5 ? 0x9aa1ad : 0xc08a52;
    g.wedge(s.x, 0, s.z, s.wid, s.top, s.len, c, { ry: s.angle });
    for (let u = -0.4; u < 0.45; u += 0.2) { const y = s.top * (u + 0.5) + 0.06, x = s.x + Math.sin(s.angle) * u * s.len, z = s.z + Math.cos(s.angle) * u * s.len; g.box(x, y, z, s.wid > 6 ? 0.3 : s.wid - 1, 0.06, 1.4, 0xf4e7b4, { ry: s.angle, rx: -Math.atan2(s.top, s.len), ink: 0 }); }
  }
  for (const x of [TRAM_START - 5, TRAM_END + 5]) at(x, 0).box(x, 0.8, 0, 0.8, 1.6, 3.6, 0xd95d39).box(x, 1.2, 0, 0.9, 0.4, 3.7, 0xf6f1e4);
}

/** An awning or a washing line in the Canal Quarter, all of it springy. */
function hang(g: Geo, b: Bouncer, i: number) {
  const s = Math.sin(b.a), c = Math.cos(b.a), p = (u: number, v: number): Pt => [b.x + s * u + c * v, b.z + c * u - s * v];
  if (b.kind === 'awning') {
    const tint = [0xd3423a, 0x1f9e9a, 0xe3a72f, 0x7a5c99][i % 4], n = 5, w2 = (b.wide * 2) / n;
    for (let k = 0; k < n; k++) { const [x, z] = p(0, -b.wide + w2 * (k + 0.5)); g.box(x, b.y - 0.02, z, w2, 0.14, b.long * 2, k % 2 ? 0xf6f1e4 : tint, { ry: b.a, rx: 0.16, ink: 0.04 }); const [x2, z2] = p(b.long, -b.wide + w2 * (k + 0.5)); g.box(x2, b.y - 0.42, z2, w2, 0.4, 0.08, k % 2 ? 0xf6f1e4 : tint, { ry: b.a, ink: 0.03 }); }
    for (const v of [-1, 1]) { const [x, z] = p(0.1, v * (b.wide - 0.15)); g.box(x, b.y - 0.75, z, 0.1, 0.1, 2.6, 0x3c4658, { ry: b.a, rx: -0.42, ink: 0 }); }
  } else {
    for (const v of [-0.55, 0.55]) { const [x, z] = p(0, v); g.box(x, b.y, z, 0.07, 0.07, b.long * 2 + 0.8, 0xf6f1e4, { ry: b.a, ink: 0.02 }); }
    for (let u = -b.long + 1, k = i; u < b.long - 0.6; u += 1.7, k++) { const [x, z] = p(u, k % 2 ? 0.55 : -0.55), h = [1, 1.35, 0.7][k % 3]; g.box(x, b.y - h / 2, z, 0.06, h, 1.25, [0xf6f1e4, 0xe85d75, 0x4fb8c4, 0xf2c14e, 0x9b7fd1][k % 5], { ry: b.a, ink: 0.03, taper: 0.94 }); }
  }
}

/** Ground across the bridge: land, streets, pavements and railway lines. */
function mainlandGround(land: Geo, area: (x0: number, x1: number, z0: number, z1: number, y: number, c: number) => void) {
  const tone = { city: 0x5b6072, grass: 0x86b562, rock: 0x9a9488 }, low = { city: 0, grass: -0.04, rock: -0.06 };
  for (const l of LAND_WEST) land.plate(l.pts, low[l.kind], tone[l.kind], 2.4, 0x8b8577);
  const pave = (x0: number, x1: number, z0: number, z1: number, c: number) => { area(x0 - 0.25, x1 + 0.25, z0 - 0.25, z1 + 0.25, 0.03, 0x77736c); area(x0, x1, z0, z1, 0.05, c); };
  const X = [-505, ...ROADS_WX, -262], Z = [...ROADS_WZ, 132];
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
    const west = X[i] < -368.1, x0 = X[i] + (i ? 5.5 : 0), x1 = X[i + 1] - (i < X.length - 2 ? 5.5 : 0), z0 = Z[j] + 5.5, z1 = Z[j + 1] - (j < Z.length - 2 ? 5.5 : 0);
    if ((i === 1 || i === 2) && (j === 1 || j === 2)) continue;
    pave(x0, x1, z0, z1, west ? PAVE.heights : PAVE.interchange);
  }
  // Headquarters and its square, under one floor.
  pave(-486.5, -413.5, -2.5, 72.5, PAVE.heights);
  for (let u = 0; u < 7; u++) for (let v = 0; v < 12; v++) if ((u + v) % 2) area(-444 + u * 4, -440 + u * 4, 10 + v * 4, 14 + v * 4, 0.07, 0xb58a98);
  area(-505, -262, -111, -56, 0.03, PAVE.railyard);
  for (let k = 0; k < 90; k++) { const r = noise(k + 3), x = -500 + r(1) * 232, z = -110 + r(2) * 52; area(x, x + 1 + r(3) * 3, z, z + 0.6 + r(4), 0.035, k % 2 ? 0x8a8176 : 0xaea598); }
  for (const z of [...LINES.filter((l) => l.kind === 'train').map((l) => l.z), YARD.main]) {
    for (let x = YARD.west; x < YARD.east; x += 1.8) area(x, x + 0.5, z - 1.5, z + 1.5, 0.045, z === YARD.main ? 0x7a4a38 : 0x5c4a3c);
    for (const s of [-0.85, 0.85]) area(YARD.west, YARD.east, z + s - 0.1, z + s + 0.1, 0.06, 0xc7ccd6);
  }
  const line = 0xf4e7b4, busy = (v: number, list: number[]) => list.some((r) => Math.abs(v - r) < 7.5);
  ROADS_WX.forEach((x, i) => { for (let j = 0; j < ROADS_WZ.length - 1; j++) if (hasRoadWest(i, j, i, j + 1)) for (let z = ROADS_WZ[j]; z < ROADS_WZ[j + 1]; z += 4) if (!busy(z, ROADS_WZ)) area(x - 0.13, x + 0.13, z, z + 2, 0.03, line); });
  ROADS_WZ.forEach((z, j) => { for (let i = 0; i < ROADS_WX.length - 1; i++) if (hasRoadWest(i, j, i + 1, j)) for (let x = ROADS_WX[i]; x < ROADS_WX[i + 1]; x += 4) if (!busy(x, ROADS_WX)) area(x, x + 2, z - 0.13, z + 0.13, 0.03, line); });
  for (let x = -284; x < -254; x += 4) area(x, x + 2, 33.87, 34.13, 0.03, line);
}

function mainlandFurniture(at: (x: number, z: number) => Geo) {
  const buoy = (x: number, z: number) => at(x, z).cyl(x, -0.3, z, 0.9, 0.7, 1.2, 7, 0xd95d39).cyl(x, 0.9, z, 0.5, 0.15, 1.4, 6, 0xf6f1e4).box(x, 1.8, z, 0.3, 0.3, 0.3, 0xffd34d, { glow: true }), S = SEA_WEST;
  for (let x = S.x0; x < -215; x += 24) { buoy(x, S.z0); buoy(x, S.z1); }
  for (let z = S.z0; z <= S.z1; z += 24) buoy(S.x0, z);
  // A gate over the end of the bridge.
  for (const z of [28.6, 39.4]) at(-260, z).box(-260, 4.5, z, 1.6, 9, 1.4, 0x8c2f45).box(-260, 9.4, z, 2, 0.8, 1.8, 0xf6bf26);
  at(-260, 34).box(-260, 8, 34, 1, 1.8, 10, 0x8c2f45).box(-259.4, 8, 34, 0.2, 1, 7, 0xffe39a, { ink: 0, glow: true });
  for (const s of SLOPES_WEST) {
    const g = at(s.x, s.z); g.wedge(s.x, 0, s.z, s.wid, s.top, s.len, 0x9aa1ad, { ry: s.angle });
    for (let u = -0.4; u < 0.45; u += 0.1) g.box(s.x, s.top * (u + 0.5) + 0.06, s.z + Math.cos(s.angle) * u * s.len, 0.3, 0.06, 1.3, 0xf4e7b4, { ry: s.angle, rx: -Math.atan2(s.top, s.len), ink: 0 });
  }
  for (let z = LOW_ROAD.z0 + 3; z < LOW_ROAD.z1; z += 17) if (Math.abs(z - 34) > 6) for (const x of [LOW_ROAD.x0 + 0.7, LOW_ROAD.x1 - 0.7]) at(x, z).box(x, 2.9, z, 1, 5.8, 1, 0x8b97a3).box(x, 1, z, 1.1, 0.5, 1.1, 0xf6bf26, { ink: 0 });
  for (let x = HIGH_ROAD.x0 + 20; x < HIGH_ROAD.x1; x += 14) if (Math.abs(x + 328) > 6 && Math.abs(x + 288) > 6) for (const z of [HIGH_ROAD.z0 + 0.7, HIGH_ROAD.z1 - 0.7]) at(x, z).box(x, 5.9, z, 1.2, 11.8, 1.2, 0x8b97a3).box(x, 1, z, 1.3, 0.5, 1.3, 0xf6bf26, { ink: 0 });
  // The Treasury's front.
  const V = at(VAULT.x, VAULT.z); V.box(VAULT.x, 2.3, VAULT.z - 0.1, 5, 4.6, 0.2, 0x3c4658, { ink: 0.04 }).box(VAULT.x, 5.6, VAULT.z - 0.5, 14, 0.8, 1, 0xf6f1e4).box(VAULT.x, 6.6, VAULT.z - 0.4, 10, 1.2, 0.8, 0xf6f1e4, { taper: 0.6 });
  for (const s of [-6, -4.2, 4.2, 6]) V.cyl(VAULT.x + s, 2.6, VAULT.z - 0.6, 0.42, 0.36, 5.2, 8, 0xf6f1e4);
  // Banners down the front of headquarters, and a coin the size of a house on its roof.
  for (const z of [14, 24, 44, 54]) { const g = at(HQ.x1, z); g.box(HQ.x1 + 0.12, 5, z, 0.14, 6.4, 3, 0xd3423a, { ink: 0.05 }).cyl(HQ.x1 + 0.26, 5.8, z, 0.9, 0.9, 0.1, 10, 0xf6bf26, { rz: Math.PI / 2, ink: 0.03 }); }
  for (const z of [HQ.bz0 + 0.8, HQ.bz1 - 0.8]) at(HQ.x0, z).cyl(HQ.x0 + 1, HQ.roof + 3, z, 0.18, 0.1, 6, 6, 0x3c4658).box(HQ.x0 + 2.4, HQ.roof + 5, z, 2.6, 1.6, 0.1, 0xd3423a);
  at(HQ.x0, 34).cyl(HQ.x0 - 0.6, HQ.roof + 4, 34, 4.4, 4.4, 0.8, 16, 0xf6bf26, { rz: Math.PI / 2, ink: 0.1 }).box(HQ.x0 - 0.1, HQ.roof + 4, 34, 0.3, 5, 1, 0x8c2f45, { ink: 0.04 }).box(HQ.x0 - 0.6, HQ.roof, 34, 1.4, 1.2, 3, 0x3c4658);
  for (const t of TABLES) for (let k = 0; k < 12; k++) { const a = k * 0.5236; at(t.x, t.z).box(t.x + Math.sin(a) * 6.1, 0.12, t.z + Math.cos(a) * 6.1, 1.6, 0.2, 0.5, k % 2 ? 0xf6bf26 : 0x3c4658, { ry: a, ink: 0.03 }); }
}

function building(g: Geo, b: Box, seed: number) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, h = b.top, rnd = noise(seed);
  const dark = mix(b.color, 0x20243c, 0.45), pale = mix(b.color, 0xffffff, 0.4), glass = 0x3f6f8c, lit = 0xffe39a, accent = [0xd95d39, 0x2f7f86, 0xe3a72f, 0x7a5c99][seed % 4];
  const faces = [{ x, z: b.z0, nx: 0, nz: -1, len: w }, { x, z: b.z1, nx: 0, nz: 1, len: w }, { x: b.x0, z, nx: -1, nz: 0, len: d }, { x: b.x1, z, nx: 1, nz: 0, len: d }];
  type Face = (typeof faces)[number];
  const flatOn = (f: Face, u: number, y: number, ww: number, hh: number, c: number, glow = false, out = 0.06) => g.quad(f.x + f.nz * u + f.nx * out, y, f.z - f.nx * u + f.nz * out, f.nx, f.nz, ww, hh, c, glow);
  const boxOn = (f: Face, u: number, y: number, out: number, ww: number, hh: number, dd: number, c: number, ink = 0.05) => g.box(f.x + f.nz * u + f.nx * out, y, f.z - f.nx * u + f.nz * out, f.nx ? dd : ww, hh, f.nx ? ww : dd, c, { ink });
  const body = (c = b.color) => g.box(x, (b.base + h) / 2, z, w, h - b.base, d, c, { ink: 0.09 });
  const windows = (y0: number, step: number, pitch: number, ww: number, hh: number) => {
    for (const f of faces) for (let y = y0, r = 0; y < h - 0.9; y += step, r++) {
      const n = Math.max(1, Math.floor((f.len - 0.8) / pitch));
      for (let c = 0; c < n; c++) {
        const u = ((c + 0.5) / n - 0.5) * (f.len - 0.6), on = rnd(r * 9 + c + f.len) > 0.8;
        flatOn(f, u, y, ww + 0.3, hh + 0.3, dark); flatOn(f, u, y, ww, hh, on ? lit : glass, on, 0.1);
      }
    }
  };
  const trim = (c = pale) => g.box(x, h - 0.2, z, w + 0.4, 0.44, d + 0.4, c, { ink: 0.05 });

  switch (b.kind) {
    case 'container':
      body();
      for (const f of faces) for (let y = b.base + 1.5; y < h; y += 3) for (let u = -f.len / 2 + 0.5; u < f.len / 2 - 0.3; u += 0.9) flatOn(f, u, y, 0.4, 2.5, dark);
      for (let y = b.base + 3; y < h; y += 3) g.box(x, y, z, w + 0.1, 0.18, d + 0.1, 0x20243c, { ink: 0 });
      return;
    case 'hedge':
      g.box(x, h / 2, z, w, h, d, b.color, { ink: 0.07, taper: 0.96 });
      for (const f of faces) for (let u = -f.len / 2 + 0.6; u < f.len / 2; u += 1.5) flatOn(f, u, 0.6 + rnd(u) * 0.9, 0.5, 0.4, mix(b.color, 0xffff90, 0.3));
      return;
    case 'silo':
      g.cyl(x, h / 2, z, w / 2, w / 2, h, 10, b.color, { ink: 0.09 });
      for (let y = 2; y < h; y += 3) g.cyl(x, y, z, w / 2 + 0.08, w / 2 + 0.08, 0.3, 10, dark, { ink: 0 });
      g.cyl(x, h + 0.02, z, w / 2 + 0.1, w / 2 - 0.4, 0.3, 10, pale).box(x + w / 2, h / 2, z, 0.3, h, 0.7, 0x3c4658);
      return;
    case 'stack':
      g.cyl(x, h / 2, z, w / 2, w / 2.7, h, 8, b.color, { ink: 0.09 });
      for (const y of [h - 0.8, h - 2.6]) g.cyl(x, y, z, w / 2.5, w / 2.55, 0.8, 8, y > h - 1 ? 0xd3423a : 0xf6f1e4, { ink: 0 });
      return;
    case 'dome':
      g.cyl(x, 2.7, z, w / 2, w / 2, 5.4, 12, 0xe9e2d0, { ink: 0.09 }).ball(x, 5, z, w / 2 - 0.4, 4.2, w / 2 - 0.4, 0x5fa39a, { n: 12, ink: 0.09 }).box(x, 7, z - 3.4, 1.6, 4, 5, 0x20243c, { rx: 0.6 }).cyl(x, 9, z - 4.6, 0.6, 0.8, 4.4, 8, 0xf6bf26, { rx: -0.8 });
      for (let a = 0; a < 12; a++) g.cyl(x + Math.sin(a * 0.5236) * (w / 2 + 0.7), 2.6, z + Math.cos(a * 0.5236) * (w / 2 + 0.7), 0.3, 0.3, 5.2, 6, 0xf6f1e4);
      return;
    case 'deck':
      if (d > w) { // runs north and south
        g.box(x, (b.base + h) / 2, z, w, h - b.base, d, b.color, { ink: 0 }).slab(b.x0 + 0.5, b.x1 - 0.5, b.z0, b.z1, h + 0.02, 0x5b6072);
        for (let v = b.z0 + 1; v < b.z1 - 1; v += 4) g.slab(x - 0.13, x + 0.13, v, v + 2, h + 0.04, 0xf4e7b4);
        for (const s of [b.x0 + 0.15, b.x1 - 0.15]) g.box(s, h + 0.35, z, 0.3, 0.7, d, 0xd8d0c0, { ink: 0.04 });
        return;
      }
      g.box(x, (b.base + h) / 2, z, w, h - b.base, d, b.color, { ink: 0 }).slab(b.x0, b.x1, b.z0 + 0.5, b.z1 - 0.5, h + 0.02, 0x5b6072);
      for (let u = b.x0 + 1; u < b.x1; u += 4) g.slab(u, u + 2, z - 0.13, z + 0.13, h + 0.04, 0xf4e7b4);
      for (const s of [b.z0 + 0.15, b.z1 - 0.15]) g.box(x, h + 0.35, s, w, 0.7, 0.3, 0xd8d0c0, { ink: 0.04 });
      for (const f of faces.slice(0, 2)) for (let u = -w / 2 + 1; u < w / 2; u += 3) flatOn(f, u, h - 0.6, 1.4, 0.4, 0xe3a72f);
      return;
    case 'portal': { // a tunnel mouth at each end
      body(); trim(dark);
      const lines = b.top > 15 ? [HIGH_ROAD.z0 + 5] : b.z0 < -90 ? [YARD.main] : [-66, -76], floor = b.top > 15 ? HIGH_ROAD.top : 0;
      for (const f of faces.slice(2)) for (const l of lines) { const u = (l - z) * -f.nx; boxOn(f, u, floor + 2.3, 0.05, (b.top > 15 ? 9 : 5.4), 4.8, 0.3, pale); flatOn(f, u, floor + 2, b.top > 15 ? 8 : 4.4, 4, 0x14142a, false, 0.24); }
      return;
    }
    case 'hq':
      body();
      for (const f of faces) {
        for (let y = h - 1.6; y > (h > 12 ? 10 : 2); y -= 3) { flatOn(f, 0, y, f.len - 1, 1.5, glass); for (let u = -f.len / 2 + 1; u < f.len / 2; u += 2.4) { flatOn(f, u, y, 0.3, 1.6, dark, false, 0.1); if (rnd(u + y) > 0.7) flatOn(f, u + 1.2, y, 1.5, 1.4, lit, true, 0.1); } }
        flatOn(f, 0, h - 0.4, f.len, 0.5, 0xf6bf26, false, 0.12); if (h < 12) flatOn(f, 0, 0.6, f.len, 1.2, dark);
      }
      g.slab(b.x0 + 0.6, b.x1 - 0.6, b.z0 + 0.6, b.z1 - 0.6, h + 0.03, pale); g.slab(b.x0 + 1.4, b.x1 - 1.4, b.z0 + 1.4, b.z1 - 1.4, h + 0.05, mix(b.color, 0xffffff, 0.25));
      return;
    case 'vault':
      body(); trim(0xf6bf26);
      for (const f of faces) for (let u = -f.len / 2 + 2; u < f.len / 2 - 1; u += 3) { boxOn(f, u, h / 2, 0.1, 0.8, h - 1, 0.4, pale); if (h > 12) flatOn(f, u + 1.5, h - 2.4, 1, 1.8, lit, true); }
      return;
    case 'ship':
      g.box(x, 1.2, z, w, 6.6, d, b.color, { ink: 0.12 }).box(b.x0 - 3, 1.4, z, 6, 6.4, d * 0.62, b.color, { ink: 0.12, taper: 1.2 }).box(x, 0.2, z, w + 0.1, 0.7, d + 0.1, 0xd3423a, { ink: 0 }).box(x, 4.4, z, w + 0.3, 0.3, d + 0.3, 0xf6f1e4);
      return;
    case 'press': // open at the front, with room for the ram to run
      g.box(x, 0.45, z, w, 0.9, d, b.color, { ink: 0.09 }).box(x, h / 2, b.z1 - 0.5, w, h, 1, dark, { ink: 0.09 }).box(x, h - 1.1, z, w + 0.5, 2.2, d + 0.3, 0xd3423a, { ink: 0.09 }).box(x, h - 1.1, b.z0 - 0.2, w - 1, 1.1, 0.12, 0xf6bf26, { ink: 0.04 });
      for (const s of [-1, 1]) { g.box(x + s * (w / 2 - 0.55), h / 2, z, 1.1, h, d, b.color, { ink: 0.09 }).cyl(x + s * (w / 2 + 0.35), 5, z, 1.7, 1.7, 0.4, 12, 0x3c4658, { rz: Math.PI / 2 }).cyl(x + s * (w / 2 + 0.6), 5, z, 0.4, 0.4, 0.3, 8, 0xf6bf26, { rz: Math.PI / 2 }).cyl(x + s * 2.2, h + 1.1, z + 1.2, 0.5, 0.42, 2.4, 8, 0x8b97a3); for (let y = 1.6; y < h - 2.4; y += 1) flatOn(faces[0], s * (w / 2 - 0.55), y, 0.8, 0.4, Math.round(y) % 2 ? 0xf6bf26 : 0x20243c); }
      return;
    case 'clock':
      body(); windows(4, 4.4, 3, 1.1, 2); trim();
      for (const f of faces) {
        const cx = f.x + f.nx * 0.12, cz = f.z + f.nz * 0.12;
        g.cyl(cx, h - 3.4, cz, 2.3, 2.3, 0.3, 12, 0xf6f1e4, f.nx ? { rz: Math.PI / 2 } : { rx: Math.PI / 2 });
        flatOn(f, 0, h - 2.8, 0.25, 1.6, 0x20243c, false, 0.34); flatOn(f, 0.5, h - 3.4, 1.2, 0.25, 0x20243c, false, 0.34);
      }
      return;
    case 'warehouse': case 'shed':
      body(); trim(dark);
      for (const f of faces) {
        for (let u = -f.len / 2 + 0.6; u < f.len / 2; u += 1.2) flatOn(f, u, h / 2 + 1, 0.16, h - 2.4, dark);
        for (const u of f.len > 12 ? [-f.len * 0.25, f.len * 0.25] : [0]) { flatOn(f, u, 1.8, 3.6, 3.6, dark, false, 0.09); for (let y = 0.5; y < 3.4; y += 0.7) flatOn(f, u, y, 3.2, 0.5, pale, false, 0.12); }
      }
      if (b.kind === 'shed') for (let u = b.x0 + 2; u < b.x1 - 1; u += 4) g.wedge(u, h, z, d * 0.86, 1.5, 3, 0x9fd3d6, { ry: Math.PI / 2 });
      else for (const u of [-0.25, 0.25]) g.box(x + u * w, h + 0.5, z, w * 0.2, 1, d * 0.5, 0x9fd3d6, { taper: 0.7 });
      return;
  }

  body();
  if (b.kind === 'tower') { // glass bands
    for (const f of faces) for (let y = 5; y < h - 1; y += 2.6) {
      flatOn(f, 0, y, f.len - 0.4, 1.7, glass); flatOn(f, 0, y + 0.55, f.len - 0.4, 0.35, 0x8fc4d2, false, 0.09);
      if (rnd(y) > 0.5) flatOn(f, (rnd(y + 3) - 0.5) * (f.len - 3), y, 1.7, 1.7, lit, true, 0.1);
      const n = Math.max(2, Math.floor(f.len / 2)); for (let c = 0; c <= n; c++) flatOn(f, (c / n - 0.5) * (f.len - 0.4), y, 0.22, 1.8, b.color, false, 0.12);
    }
  } else if (b.kind === 'arcade') {
    for (const f of faces) {
      for (let u = -f.len / 2 + 0.7; u < f.len / 2; u += 1.4) flatOn(f, u, h - 1, 0.7, 1.6, Math.round(u / 1.4) % 2 ? 0xf6f1e4 : accent);
      for (let u = -f.len / 2 + 0.5; u < f.len / 2; u += 1) flatOn(f, u, h - 2.1, 0.32, 0.32, Math.round(u) % 2 ? 0xffd34d : 0xfff6e0, true, 0.12);
      boxOn(f, 0, h + 0.7, -0.3, f.len * 0.5, 1.8, 0.4, accent); flatOn(f, 0, h + 0.7, f.len * 0.4, 0.9, 0xffe39a, true, 0.02);
    }
  } else if (h > 5) windows(b.kind === 'shop' ? 5.2 : 4.6, 2.6, b.kind === 'house' ? 2.2 : 2.4, 1.1, 1.4);
  trim();

  // Street level is what you see most: doors, shop windows, steps, awnings and signs.
  for (const f of faces) {
    const home = b.kind === 'house' || b.kind === 'brick';
    flatOn(f, 0, 0.35, f.len, 0.7, dark);
    boxOn(f, f.len * 0.3, 1.25, 0.02, 1.3, 2.5, 0.2, home ? accent : dark); flatOn(f, f.len * 0.3 + 0.35, 1.2, 0.14, 0.14, 0xf6bf26, false, 0.18);
    if (home) {
      boxOn(f, f.len * 0.3, 0.12, 0.5, 1.7, 0.24, 1, 0xb9b2a4, 0.03); boxOn(f, f.len * 0.3, 2.75, 0.35, 1.8, 0.2, 0.9, pale, 0.03);
      const u = -f.len * 0.18; flatOn(f, u, 1.7, 1.9, 1.8, pale); flatOn(f, u, 1.7, 1.5, 1.4, glass, false, 0.1);
      boxOn(f, u, 0.8, 0.25, 1.8, 0.35, 0.4, 0x7a5638, 0.03); for (let k = -1; k < 2; k++) flatOn(f, u + k * 0.55, 1.08, 0.4, 0.3, [0xe85d75, 0xf6bf26, 0xf6f1e4][k + 1], false, 0.42);
    } else {
      const wide = f.len * 0.5, u = -f.len * 0.16;
      flatOn(f, u, 1.6, wide + 0.3, 2.2, dark); flatOn(f, u, 1.6, wide, 1.9, 0x9fd3d6, false, 0.1); flatOn(f, u - wide * 0.2, 1.8, 0.3, 1.5, 0xe6fbf8, false, 0.13);
      const n = Math.max(3, Math.round(wide / 0.9));
      for (let s = 0; s < n; s++) boxOn(f, u + ((s + 0.5) / n - 0.5) * (wide + 0.4), 3, 0.6, (wide + 0.4) / n, 0.26, 1.3, s % 2 ? 0xf6f1e4 : accent, 0.03);
      boxOn(f, u, 3.6, 0.1, wide * 0.8, 0.7, 0.24, accent, 0.04); for (let s = 0; s < 4; s++) flatOn(f, u + (s - 1.5) * wide * 0.16, 3.6, wide * 0.1, 0.3, 0xf6f1e4, false, 0.24);
    }
  }
  // Rooftop clutter gives each block its own silhouette.
  if (b.kind === 'house') g.box(x + w * 0.3, h + 0.7, z + d * 0.3, 0.9, 1.5, 0.9, 0x9a4a38);
  else if (rnd(1) < 0.45) { g.cyl(x + w * 0.27, h + 2, z + d * 0.27, 1.1, 1.1, 1.8, 8, 0x9a7048).cyl(x + w * 0.27, h + 3.3, z + d * 0.27, 1.3, 0.1, 0.9, 8, dark); for (const u of [-0.7, 0.7]) for (const v of [-0.7, 0.7]) g.box(x + w * 0.27 + u, h + 0.55, z + d * 0.27 + v, 0.16, 1.1, 0.16, 0x3c4658); }
  else g.box(x + w * 0.27, h + 0.6, z + d * 0.27, 2, 1.2, 1.6, 0xb9c1c9).box(x - w * 0.28, h + 0.45, z + d * 0.3, 1, 0.9, 1, 0x8b97a3);
  if (b.kind === 'tower') g.cyl(x + w * 0.3, h + 2.2, z - d * 0.3, 0.1, 0.05, 4.4, 5, 0x3c4658).box(x + w * 0.3, h + 4.5, z - d * 0.3, 0.35, 0.35, 0.35, 0xff6b4a, { glow: true });
}
