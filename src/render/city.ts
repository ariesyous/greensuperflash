import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { BLOCK, BOUNDS, type Box, chalkTrail, CITY, PIERS, ROAD_W, ROADS_X, ROADS_Z, WATER_X, WATER_Z } from '../sim/city';
import { Geo } from './geo';
import { flat, type Materials } from './materials';

const SUN = { x: 0.3 / 0.8, z: 0.52 / 0.8 };
const mix = (a: number, b: number, k: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s;
  return f(16) | f(8) | f(0);
};

function hull(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of list) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

export interface CityView { buildings: { box: Box; mesh: Mesh; ghosted: boolean }[]; setTrail(spot: number, visible: boolean): void }

export function buildCityView(scene: Scene, m: Materials): CityView {
  const g = new Geo(0);
  const road = 0x5b6072, walk = 0xd8d0c0, line = 0xf4e7b4, dock = 0xb08b63, plank = 0xc99d6c, sand = 0xf1dba6;
  g.slab(BOUNDS.x0 - 80, 91, WATER_Z, BOUNDS.z1 + 90, 0, road);
  g.slab(91, 103, WATER_Z, BOUNDS.z1 + 90, 0.02, plank).slab(103, WATER_X, WATER_Z, BOUNDS.z1 + 90, 0, sand);
  for (let z = WATER_Z; z < BOUNDS.z1 + 60; z += 2) g.slab(91, 103, z, z + 0.14, 0.04, 0x9b7248);
  for (const p of PIERS) {
    g.slab(p.x0, p.x1, p.z0, p.z1, 0.02, dock);
    for (let z = p.z0; z < p.z1; z += 1.8) g.slab(p.x0, p.x1, z, z + 0.14, 0.04, 0x80603f);
    g.box((p.x0 + p.x1) / 2, -1.6, (p.z0 + p.z1) / 2, p.x1 - p.x0, 3, p.z1 - p.z0, 0x80603f, { ink: 0 });
  }
  g.box(8.5, -2.05, WATER_Z + 100, 199, 4, 200, 0x8b8577, { ink: 0 });
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) {
    const x0 = ROADS_X[i] + ROAD_W / 2, z0 = ROADS_Z[j] + ROAD_W / 2, plaza = i === 2 && j === 2, park = i === 3 && j === 1;
    g.slab(x0 - 0.18, x0 + BLOCK + 0.18, z0 - 0.18, z0 + BLOCK + 0.18, 0.03, 0x8d8779);
    g.slab(x0, x0 + BLOCK, z0, z0 + BLOCK, 0.05, walk);
    if (park) g.slab(x0 + 1.5, x0 + BLOCK - 1.5, z0 + 1.5, z0 + BLOCK - 1.5, 0.07, 0x8fbf6a);
    else if (plaza) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if ((a + b) % 2) g.slab(x0 + a * 4, x0 + a * 4 + 4, z0 + b * 4, z0 + b * 4 + 4, 0.07, 0xc6b595);
  }
  const nearCross = (v: number, list: number[]) => list.some((r) => Math.abs(v - r) < 7.5);
  for (const x of ROADS_X) for (let z = WATER_Z + 4; z < 74; z += 4) if (!nearCross(z, ROADS_Z)) g.slab(x - 0.12, x + 0.12, z, z + 2, 0.03, line);
  for (const z of ROADS_Z) if (z !== 0) for (let x = -89; x < 89; x += 4) if (!nearCross(x, ROADS_X)) g.slab(x, x + 2, z - 0.12, z + 0.12, 0.03, line);
  for (const x of ROADS_X) for (const z of ROADS_Z) for (const s of [-1, 1]) for (let k = -4; k <= 4; k += 1.6) {
    g.slab(x + k - 0.4, x + k + 0.4, z + s * 6 - 0.8, z + s * 6 + 0.8, 0.035, 0xece6d8);
    g.slab(x + s * 6 - 0.8, x + s * 6 + 0.8, z + k - 0.4, z + k + 0.4, 0.035, 0xece6d8);
  }
  for (const z of [-0.8, 0.8]) g.slab(-91, 91, z - 0.1, z + 0.1, 0.045, 0xc7ccd6);
  for (let x = -90; x < 91; x += 1.6) g.slab(x, x + 0.4, -1.3, 1.3, 0.04, 0x474b5b);
  freeze(g.build('ground', scene), m);

  const water = new Geo(0).slab(-260, 330, -300, 260, -0.9, 0xffffff).build('water', scene);
  water.material = m.water; water.freezeWorldMatrix(); water.alwaysSelectAsActiveMesh = true;

  // Street furniture: trees, lamps, plaza fountain, buffer stops, a pier light, pier cranes.
  const f = new Geo(0.06);
  const tree = (x: number, z: number, s: number) => f.cyl(x, 0.9 * s, z, 0.2, 0.16, 1.8 * s, 6, 0x7a5638).ball(x, 2.5 * s, z, 1.25 * s, 1.3 * s, 1.25 * s, 0x6aa84f, { n: 6 }).ball(x + 0.5 * s, 3.4 * s, z + 0.3, 0.8 * s, 0.8 * s, 0.8 * s, 0x86c25e, { n: 6 });
  for (const [x, z, s] of [[26, -26, 1.3], [30, -9, 1.1], [42, -26, 1.2], [27, -15, 1], [35, -27, 0.9], [-11, 6, 1], [11, 6, 1], [-11, 28, 1], [11, 28, 1]]) tree(x, z, s);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) for (const [a, b] of [[0.7, 6], [BLOCK - 0.7, 18]]) {
    const x = ROADS_X[i] + 5 + a, z = ROADS_Z[j] + 5 + b;
    f.cyl(x, 2, z, 0.09, 0.07, 4, 5, 0x3c4658).ball(x, 4.1, z, 0.32, 0.32, 0.32, 0xfff0b8, { n: 6, glow: true });
  }
  for (let z = -70; z < 74; z += 11) f.box(92, 0.45, z, 0.5, 0.14, 2.4, 0xe07a5f).box(92, 0.2, z - 0.8, 0.4, 0.4, 0.2, 0x3c4658).box(92, 0.2, z + 0.8, 0.4, 0.4, 0.2, 0x3c4658);
  for (const x of [-90, 90]) f.box(x, 0.8, 0, 0.8, 1.6, 3.6, 0xd95d39).box(x, 1.2, 0, 0.9, 0.4, 3.7, 0xf6f1e4);
  f.cyl(0, 3, -99, 1.3, 0.9, 6, 8, 0xf6f1e4).cyl(0, 3, -99, 1.36, 1.24, 1.4, 8, 0xd95d39).cyl(0, 6.6, -99, 0.8, 0.8, 1.2, 8, 0xffe08a, { glow: true }).cyl(0, 7.7, -99, 1.1, 0.1, 1, 8, 0xd95d39);
  for (const x of [-51, 53]) f.box(x + 5, 4.5, -79, 0.8, 9, 0.8, 0xe3a72f).box(x + 5, 9, -83, 0.7, 0.7, 12, 0xe3a72f).box(x + 5, 6.8, -88, 0.12, 4, 0.12, 0x3c4658).box(x + 5, 4.6, -88, 1.1, 0.5, 1.1, 0x3c4658);
  freeze(f.build('furniture', scene), m);

  const sh = new Geo(0);
  for (const b of CITY) {
    const pts: [number, number][] = [], k = b.top;
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) pts.push([x, z], [x + SUN.x * k, z + SUN.z * k]);
    sh.poly(hull(pts), 0.09);
  }
  const shadow = sh.build('shadows', scene);
  shadow.material = flat(scene, 0.12, 0.1, 0.3, 0.42, true); shadow.freezeWorldMatrix();

  const buildings = CITY.map((box, i) => {
    const mesh = building(box, i).build('b' + i, scene);
    mesh.material = m.solid; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true;
    return { box, mesh, ghosted: false };
  });

  let trail: Mesh | null = null, shown = -1;
  const chalk = flat(scene, 0.62, 0.36, 1, 0.95);
  return {
    buildings,
    setTrail(spot, visible) {
      if (spot !== shown) {
        trail?.dispose(); shown = spot;
        const c = new Geo(0);
        for (const a of chalkTrail(spot)) {
          const s = Math.sin(a.a), k = Math.cos(a.a), at = (u: number, v: number): [number, number] => [a.x + s * u + k * v, a.z + k * u - s * v];
          for (const v of [-1, 1]) c.poly([at(1.1, 0), at(0.6, 0), at(-0.6, v * 0.9), at(-0.15, v * 0.95)], 0.1);
          c.poly([at(-0.2, 0.12), at(-0.2, -0.12), at(-1.4, -0.12), at(-1.4, 0.12)], 0.1);
        }
        trail = c.build('chalk', scene); trail.material = chalk;
      }
      trail!.setEnabled(visible);
    },
  };

  function freeze(mesh: Mesh, mats: Materials) { mesh.material = mats.solid; mesh.freezeWorldMatrix(); mesh.alwaysSelectAsActiveMesh = true; }
}

function building(b: Box, seed: number): Geo {
  const g = new Geo(0.09), w = b.x1 - b.x0, d = b.z1 - b.z0, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, h = b.top;
  const dark = mix(b.color, 0x20243c, 0.45), pale = mix(b.color, 0xffffff, 0.35), glass = 0x3f6f8c, lit = 0xffe39a;
  const rnd = (n: number) => { const s = Math.sin(seed * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s); };
  g.box(x, h / 2, z, w, h, d, b.color);
  if (b.kind === 'container') {
    for (let y = 1.5; y < h; y += 3) for (let k = -0.4; k <= 0.41; k += 0.2) {
      g.box(x + (w > d ? k * w : 0), y, z + (w > d ? 0 : k * d), w > d ? 0.18 : w + 0.12, 2.5, w > d ? d + 0.12 : 0.18, dark, { ink: 0 });
    }
    return g.box(x, h > 4 ? 3 : 0.1, z, w + 0.1, 0.18, d + 0.1, 0x20243c, { ink: 0 });
  }
  if (b.kind === 'warehouse') {
    g.box(x, h + 0.25, z, w + 0.5, 0.5, d + 0.5, dark);
    for (let k = -0.32; k <= 0.33; k += 0.32) {
      g.box(x + k * w, 1.7, b.z0, Math.min(3.4, w * 0.26), 3.2, 0.3, pale); g.box(b.x0, 1.7, z + k * d, 0.3, 3.2, Math.min(3.4, d * 0.26), pale);
      g.box(x + k * w, h + 0.85, z, w * 0.18, 0.7, d * 0.7, 0x9fd3d6, { taper: 0.7 });
    }
    return g;
  }
  g.box(x, h + 0.1, z, w + 0.4, 0.45, d + 0.4, pale);
  g.box(x, 0.35, z, w + 0.2, 0.7, d + 0.2, dark, { ink: 0 });
  const pitch = b.kind === 'tower' ? 1.9 : 2.3, cols = Math.max(2, Math.floor(w / pitch));
  for (let y = b.kind === 'shop' ? 5.2 : 4.4, r = 0; y < h - 0.8; y += 2.6, r++) {
    if (b.kind === 'tower') { // glass bands
      g.box(x, y, z, w + 0.1, 1.5, d + 0.1, glass, { ink: 0 });
      for (let c = 0; c <= cols; c++) { const k = (c / cols - 0.5); g.box(x + k * (w - 0.3), y, z, 0.24, 1.6, d + 0.18, b.color, { ink: 0 }); g.box(x, y, z + k * (d - 0.3), w + 0.18, 1.6, 0.24, b.color, { ink: 0 }); }
      continue;
    }
    for (let c = 0; c < cols; c++) {
      const k = (c + 0.5) / cols - 0.5, on = rnd(r * 9 + c) > 0.78;
      for (const [px, pz, sx, sz] of [[x + k * w, b.z0, 1.05, 0.12], [x + k * w, b.z1, 1.05, 0.12], [b.x0, z + k * d, 0.12, 1.05], [b.x1, z + k * d, 0.12, 1.05]]) {
        g.box(px, y, pz, sx + (sx > 0.5 ? 0.3 : 0.06), 1.65, sz + (sz > 0.5 ? 0.3 : 0.06), dark, { ink: 0 });
        g.box(px, y, pz, sx + (sx > 0.5 ? 0 : 0.14), 1.35, sz + (sz > 0.5 ? 0 : 0.14), on ? lit : glass, { ink: 0, glow: on });
      }
    }
  }
  // Street level: door, shop glass and a striped awning.
  const accent = [0xd95d39, 0x2f7f86, 0xe3a72f, 0x7a5c99][seed % 4];
  for (const front of [true, false]) {
    const L = front ? w : d;
    const put = (u: number, y: number, out: number, len: number, hh: number, dep: number, c: number, ink = 0.05) =>
      front ? g.box(x + u, y, b.z0 - out, len, hh, dep, c, { ink }) : g.box(b.x0 - out, y, z + u, dep, hh, len, c, { ink });
    put(-L * 0.18, 1.5, 0, L * 0.46, 1.7, 0.16, 0x9fd3d6); put(L * 0.3, 1.25, 0, 1.3, 2.4, 0.2, dark);
    if (b.kind !== 'house') for (let s = 0; s < 6; s++) put(-L * 0.18 + (s - 2.5) * L * 0.085, 2.85, 0.55, L * 0.085, 0.28, 1.2, s % 2 ? 0xf6f1e4 : accent, 0.03);
  }
  // Rooftop clutter gives each block its own silhouette.
  if (b.kind === 'house') g.box(x + w * 0.25, h + 0.9, z + d * 0.2, 0.9, 1.5, 0.9, 0x9a4a38);
  else if (rnd(1) < 0.5) g.cyl(x + w * 0.22, h + 1.9, z + d * 0.22, 1.1, 1.1, 1.8, 8, 0x9a7048).cyl(x + w * 0.22, h + 3.2, z + d * 0.22, 1.3, 0.1, 0.9, 8, dark).box(x + w * 0.22, h + 0.6, z + d * 0.22, 1.2, 0.9, 1.2, 0x3c4658);
  else g.box(x + w * 0.2, h + 0.8, z + d * 0.2, 2.2, 1.2, 1.7, 0xb9c1c9).box(x - w * 0.25, h + 0.6, z + d * 0.25, 1, 0.9, 1, 0x8b97a3);
  if (b.kind === 'tower') g.cyl(x, h + 2.4, z + d * 0.3, 0.1, 0.05, 4.4, 5, 0x3c4658).ball(x, h + 4.7, z + d * 0.3, 0.22, 0.22, 0.22, 0xff6b4a, { n: 6, glow: true });
  return g;
}
