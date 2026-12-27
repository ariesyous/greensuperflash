import { areaOf } from './area';
import type { Slope } from './city';
import { moversOf } from './movers';
import { PAD } from './near';
import type { Build, World } from './types';

export const STEP = 0.6;
export const RAMP = { len: 9, wid: 6, top: 4.4 };
export const WALL = { len: 1.3, wid: 9, top: 4.6 };
export const TRAM = { len: 13, wid: 3.4, top: 3.6 };
/** The smuggler's freighter lies along z, bow out to sea. This is where it is moored. */
export const SHIP = { len: 26, wid: 9, top: 2.2, x: -27, z: -91.5 };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** World point to a build's own space: u runs along its facing, v across it. */
export function toLocal(b: { x: number; z: number; angle: number }, x: number, z: number) {
  const s = Math.sin(b.angle), c = Math.cos(b.angle), dx = x - b.x, dz = z - b.z;
  return { u: dx * s + dz * c, v: dx * c - dz * s };
}
const size = (b: Build) => (b.kind === 'ramp' ? RAMP : WALL);
const solid = (b: Build) => b.kind === 'ramp' || b.kind === 'wall';

function rampHeight(b: Build, u: number) {
  const len = RAMP.len * b.scale;
  return b.y + RAMP.top * b.scale * clamp((u + len / 2) / len, 0, 1);
}

const slopeHeight = (s: Slope, u: number) => s.top * clamp((u + s.len / 2) / s.len, 0, 1);

/** Highest surface a body at height y can stand on. */
export function floorAt(w: World, x: number, z: number, y: number, r = 0.4): number {
  let best = 0;
  const area = areaOf(w);
  for (const i of area.near.at(x, z)) {
    const b = area.near.boxes[i];
    if (w.walls[i] === 0) continue; // knocked down
    if (b.top > best && y >= b.top - STEP && x > b.x0 - r * 0.5 && x < b.x1 + r * 0.5 && z > b.z0 - r * 0.5 && z < b.z1 + r * 0.5) best = b.top;
  }
  for (const s of area.slopes) {
    if (Math.abs(x - s.x) > 13 || Math.abs(z - s.z) > 13) continue;
    const { u, v } = toLocal(s, x, z), h = slopeHeight(s, u);
    if (Math.abs(u) <= s.len / 2 + 0.2 && Math.abs(v) <= s.wid / 2 && h > best && y >= h - 1.6) best = h;
  }
  for (const m of moversOf(w)) if (m.top > best && y >= m.top - STEP && Math.abs(x - m.x) < m.len / 2 + r * 0.5 && Math.abs(z - m.z) < m.wid / 2 + r * 0.5) best = m.top;
  for (const b of w.builds) {
    if (!solid(b)) continue;
    const { u, v } = toLocal(b, x, z), s = size(b);
    if (Math.abs(u) > (s.len * b.scale) / 2 + 0.2 || Math.abs(v) > (s.wid * b.scale) / 2) continue;
    const h = b.kind === 'ramp' ? rampHeight(b, u) : b.y + s.top * b.scale;
    if (h > best && y >= h - (b.kind === 'ramp' ? 1.6 : STEP)) best = h;
  }
  for (const c of w.crimes) {
    if (c.kind === 'ship' && c.after < 3 && SHIP.top > best && y >= SHIP.top - STEP && Math.abs(x - c.x) < SHIP.wid / 2 && Math.abs(z - c.z) < SHIP.len / 2) best = SHIP.top;
    if (c.kind !== 'tram' || c.after > 0) continue;
    if (TRAM.top > best && y >= TRAM.top - STEP && Math.abs(x - c.x) < TRAM.len / 2 && Math.abs(z - c.z) < TRAM.wid / 2) best = TRAM.top;
  }
  return best;
}

/** Would a small object at this point be inside something solid? */
export function blocked(w: World, x: number, y: number, z: number): boolean {
  const near = areaOf(w).near;
  if (near.at(x, z).some((i) => { const b = near.boxes[i]; return w.walls[i] !== 0 && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.top && y > b.base; })) return true;
  return w.builds.some((b) => { if (b.kind !== 'wall') return false; const l = toLocal(b, x, z); return Math.abs(l.u) < (WALL.len * b.scale) / 2 && Math.abs(l.v) < (WALL.wid * b.scale) / 2 && y < b.y + WALL.top * b.scale; });
}

/** How far a straight line gets before the ground, a building or a drafted wall stops it. The direction must have length 1. */
export function raycast(w: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): number {
  let best = dy < 0 && oy > 0 ? Math.min(max, -oy / dy) : max;
  const slab = (o: number[], d: number[], lo: number[], hi: number[]) => {
    let t0 = -1e9, t1 = best;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return; continue; }
      const a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
      if (t0 > t1) return;
    }
    if (t0 > 0) best = t0;
  };
  const o = [ox, oy, oz], d = [dx, dy, dz];
  areaOf(w).near.along(ox, oz, dx, dz, () => best, (b, i) => w.walls[i] !== 0 && slab(o, d, [b.x0, b.base, b.z0], [b.x1, b.top, b.z1]));
  for (const b of w.builds) if (b.kind === 'wall') {
    const l = toLocal(b, ox, oz), s = Math.sin(b.angle), c = Math.cos(b.angle), u = (WALL.len * b.scale) / 2, v = (WALL.wid * b.scale) / 2;
    slab([l.u, oy, l.v], [dx * s + dz * c, dy, dx * c - dz * s], [-u, b.y, -v], [u, b.y + WALL.top * b.scale, v]);
  }
  return best;
}

export interface Contact { hit: boolean; nx: number; nz: number; top: number; build: number }

function pushBox(p: { x: number; z: number }, r: number, x0: number, x1: number, z0: number, z1: number, out: Contact, top: number): boolean {
  const cx = clamp(p.x, x0, x1), cz = clamp(p.z, z0, z1);
  let dx = p.x - cx, dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    dx /= d; dz /= d;
    p.x = cx + dx * r; p.z = cz + dz * r;
  } else {
    const l = p.x - x0, rr = x1 - p.x, b = p.z - z0, t = z1 - p.z, m = Math.min(l, rr, b, t);
    dx = 0; dz = 0;
    if (m === l) { p.x = x0 - r; dx = -1; } else if (m === rr) { p.x = x1 + r; dx = 1; }
    else if (m === b) { p.z = z0 - r; dz = -1; } else { p.z = z1 + r; dz = 1; }
  }
  out.hit = true; out.nx = dx; out.nz = dz; out.top = top;
  return true;
}

/** Push a circle out of anything solid at its height. Moves p in place. */
export function collide(w: World, p: { x: number; y: number; z: number }, r: number, ignoreTram = false): Contact {
  const out: Contact = { hit: false, nx: 0, nz: 0, top: 0, build: -1 };
  const area = areaOf(w), { boxes } = area.near;
  let list = r > PAD ? area.near.all : area.near.at(p.x, p.z);
  for (let k = 0; k < list.length; k++) {
    const i = list[k], b = boxes[i];
    if (w.walls[i] === 0) continue;
    if (p.y >= b.top - STEP || p.y < b.base - 2.4) continue;
    if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
    if (!pushBox(p, r, b.x0, b.x1, b.z0, b.z1, out, b.top) || r > PAD) continue;
    const next = area.near.at(p.x, p.z); // pushed into another square: carry on from the same place in its list
    if (next !== list) { list = next; k = 0; while (k < list.length && list[k] <= i) k++; k--; }
  }
  for (const s of area.slopes) {
    const l = toLocal(s, p.x, p.z), hl = s.len / 2, hw = s.wid / 2;
    if (Math.abs(l.u) > hl + r || Math.abs(l.v) > hw + r || p.y >= slopeHeight(s, l.u) - 1.6) continue;
    const q = { x: l.u, z: l.v };
    if (!pushBox(q, r, -hl, hl, -hw, hw, out, slopeHeight(s, l.u))) continue;
    const sn = Math.sin(s.angle), cs = Math.cos(s.angle), nu = out.nx, nv = out.nz;
    p.x = s.x + q.x * sn + q.z * cs; p.z = s.z + q.x * cs - q.z * sn;
    out.nx = nu * sn + nv * cs; out.nz = nu * cs - nv * sn;
  }
  for (const b of w.builds) {
    if (!solid(b)) continue;
    const s = size(b), hl = (s.len * b.scale) / 2, hw = (s.wid * b.scale) / 2, l = toLocal(b, p.x, p.z);
    if (Math.abs(l.u) > hl + r || Math.abs(l.v) > hw + r) continue;
    const h = b.kind === 'ramp' ? rampHeight(b, l.u) : b.y + s.top * b.scale;
    if (p.y >= h - (b.kind === 'ramp' ? 1.6 : STEP) || p.y < b.y - 2) continue;
    const q = { x: l.u, z: l.v };
    if (!pushBox(q, r, -hl, hl, -hw, hw, out, h)) continue;
    const sn = Math.sin(b.angle), cs = Math.cos(b.angle), nu = out.nx, nv = out.nz;
    p.x = b.x + q.x * sn + q.z * cs; p.z = b.z + q.x * cs - q.z * sn;
    out.nx = nu * sn + nv * cs; out.nz = nu * cs - nv * sn; out.build = b.id;
  }
  for (const c of w.crimes) {
    if ((c.kind === 'wheel' || c.kind === 'march') && c.after <= 0) {
      const [hx, hz, top] = c.kind === 'wheel' ? [1.1, 1.1, 2.4] : [0.6, 3.2, 1.7];
      if (p.y < top - STEP) for (const s of c.spots) if (s.hp !== undefined && !s.done) pushBox(p, r, s.x - hx, s.x + hx, s.z - hz, s.z + hz, out, top);
    }
    if (c.kind !== 'ship' || c.after >= 3) continue;
    if (p.y < SHIP.top - STEP) pushBox(p, r, c.x - SHIP.wid / 2, c.x + SHIP.wid / 2, c.z - SHIP.len / 2, c.z + SHIP.len / 2, out, SHIP.top);
    else if (p.y < SHIP.top + 2) for (const s of c.spots) if (!s.done) pushBox(p, r, s.x - 1, s.x + 1, s.z - 1, s.z + 1, out, SHIP.top + 2.3);
  }
  for (const m of moversOf(w)) if (p.y < m.top - STEP && p.y > m.y - 2.4) pushBox(p, r, m.x - m.len / 2, m.x + m.len / 2, m.z - m.wid / 2, m.z + m.wid / 2, out, m.top);
  if (!ignoreTram) for (const c of w.crimes) {
    if (c.kind !== 'tram' || c.after > 0 || p.y >= TRAM.top - STEP) continue;
    pushBox(p, r, c.x - TRAM.len / 2, c.x + TRAM.len / 2, c.z - TRAM.wid / 2, c.z + TRAM.wid / 2, out, TRAM.top);
  }
  p.x = clamp(p.x, area.bounds.x0, area.bounds.x1);
  p.z = clamp(p.z, area.bounds.z0, area.bounds.z1);
  return out;
}
