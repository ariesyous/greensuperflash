import { T } from '../config/tuning';
import { BOUNCERS, type Bouncer, CRANES, isMolten, isWater, MOLTEN } from './city';
import { floorAt, toLocal } from './collision';
import { blast, emit, hurtEnemy, hurtPlayer } from './combat';
import { speedOf } from './heroes/shared';
import { nextRandom } from './rng';
import { Btn, type Player, type World } from './types';

const C = T.crane, B = T.bounce;

export interface Crane { z: number; y: number; t: number; /** How far along its swing it is. */ a: number; state: 'hang' | 'warn' | 'fall' | 'hoist'; by: number }
export const newCranes = (w: { rng: number }): Crane[] => CRANES.map((c) => ({ z: c.z, y: C.y, t: 0, a: nextRandom(w) * 6.28, state: 'hang', by: -1 }));

/** Dock cranes carry a box back and forth over the quay, and let go of it when a hero lingers underneath. It does not care who it lands on. */
export function stepCranes(w: World, dt: number) {
  w.cranes.forEach((c, i) => {
    const { x, z } = CRANES[i];
    c.t += dt;
    if (c.state === 'hang') {
      c.a += dt * C.swing; c.z = z + Math.sin(c.a) * C.reach;
      if (w.players.some((p) => p.ko <= 0 && p.rider < 0 && p.y < C.y - 3 && Math.hypot(p.x - x, p.z - c.z) < C.trip)) { c.state = 'warn'; c.t = 0; c.by = -1; emit(w, 'creak', x, c.y, c.z); }
    } else if (c.state === 'warn') { if (c.t > C.warn) { c.state = 'fall'; c.t = 0; } }
    else if (c.state === 'fall') {
      c.y -= (6 + c.t * T.gravity * 1.6) * dt;
      const f = floorAt(w, x, c.z, Math.max(0.1, c.y), 1);
      if (c.y <= f) land(w, c, x, f);
    } else if (c.t > C.hoist) { c.state = 'hang'; c.t = 0; c.y = C.y; }
  });
}

function land(w: World, c: Crane, x: number, y: number) {
  const by = w.players.find((p) => p.id === c.by) ?? null;
  c.state = 'hoist'; c.t = 0; c.y = y;
  blast(w, by, x, y, c.z, C.r, C.dmg, 20, by ? 'throw' : 'env');
  for (const p of w.players) { const d = Math.hypot(p.x - x, p.z - c.z); if (d < C.r - 1 && Math.abs(p.y - y) < 3) hurtPlayer(w, p, C.hurt, (p.x - x) / (d + 0.1), (p.z - c.z) / (d + 0.1), 18); }
  emit(w, 'cargo', x, y + 0.5, c.z, C.r); if (y === 0 && isWater(x, c.z)) emit(w, 'splash', x, 0, c.z, 3);
}

/** Boxes close enough to a point to be knocked off their hook. */
const hanging = (w: World, x: number, y: number, z: number, r: number, vertical: number) =>
  w.cranes.filter((c, i) => (c.state === 'hang' || c.state === 'warn') && Math.hypot(CRANES[i].x - x, c.z - z) < r + 1.6 && Math.abs(c.y - y) < vertical + 1.4);
export const nearCargo = (w: World, x: number, y: number, z: number, r: number) => hanging(w, x, y, z, r, 0).length > 0;

/** Hit the box itself and it comes straight down, with the credit going to whoever hit it. */
export function cutLoose(w: World, by: Player, x: number, y: number, z: number, r: number, vertical: number) {
  for (const c of hanging(w, x, y, z, r, vertical)) { c.state = 'fall'; c.t = 0; c.by = by.id; }
}

/** The same for a beam: the first box along a line is cut free. Returns how far along it was, or -1. */
export function cutAlong(w: World, by: Player, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, far: number): number {
  for (let i = 0; i < w.cranes.length; i++) {
    const c = w.cranes[i], x = CRANES[i].x; if (c.state !== 'hang' && c.state !== 'warn') continue;
    const s = (x - o.x) * d.x + (c.y - o.y) * d.y + (c.z - o.z) * d.z;
    if (s < 0 || s > far + 2 || Math.hypot(o.x + d.x * s - x, o.z + d.z * s - c.z) > 1.9 || Math.abs(o.y + d.y * s - c.y) > 1.6) continue;
    c.state = 'fall'; c.t = 0; c.by = by.id; return s;
  }
  return -1;
}

/** The quickest way out of a trough, as a direction. */
function wayOut(x: number, z: number) {
  const m = MOLTEN.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)!;
  return [{ x: -1, z: 0, d: x - m.x0 }, { x: 1, z: 0, d: m.x1 - x }, { x: 0, z: -1, d: z - m.z0 }, { x: 0, z: 1, d: m.z1 - z }].sort((a, b) => a.d - b.d)[0];
}

/** Molten metal. Whoever touches it comes straight back up, smoking. A sprint skims over the top, and Plumbline hovers. */
export function stepMolten(w: World) {
  const M = T.molten;
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0 || p.flying || p.wall || p.y > 0.1 || p.hero === 'plumbline' || !isMolten(p.x, p.z)) continue;
    if (p.hero !== 'tonnage' && speedOf(p) > T.quickstep.waterMin) continue;
    const o = wayOut(p.x, p.z);
    hurtPlayer(w, p, M.hurt, 0, 0, 0);
    p.vy = M.up; p.vx = o.x * M.out; p.vz = o.z * M.out; p.ground = false; p.slam = 0;
    emit(w, 'sizzle', p.x, 0.2, p.z);
  }
  for (const e of w.enemies) {
    if (e.y > 0.1 || e.vy > 0 || e.state === 'down' || e.state === 'held' || e.kind === 'drone' || !isMolten(e.x, e.z)) continue;
    const o = wayOut(e.x, e.z);
    hurtEnemy(w, e, e.kind === 'lieutenant' ? M.big : M.dmg, 0, 0, 0);
    e.vy = M.up; e.vx = o.x * M.fling; e.vz = o.z * M.fling; e.ground = false;
    emit(w, 'sizzle', e.x, 0.2, e.z, 1);
  }
}

const onto = (o: { x: number; y: number; z: number; py: number }): Bouncer | undefined => BOUNCERS.find((b) => {
  if (o.y > b.y || o.py < b.y - 0.05 || Math.abs(o.x - b.x) > 11 || Math.abs(o.z - b.z) > 11) return false;
  const l = toLocal({ x: b.x, z: b.z, angle: b.a }, o.x, o.z); return Math.abs(l.u) < b.long && Math.abs(l.v) < b.wide;
});

/** Awnings and washing lines throw back anything that drops onto them. Holding jump sends a hero higher. */
export function stepBounce(w: World) {
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0 || p.flying || p.wall || p.slam || p.atkT > 0 || p.vy >= 0) continue;
    const b = onto(p); if (!b) continue;
    const s = Math.hypot(p.vx, p.vz), k = s > 1 ? Math.min(B.top, s * B.push) / s : 1;
    p.y = b.y; p.vy = p.prev & Btn.Jump ? B.high : B.up; p.ground = false; p.atkCd = 0;
    if (k > 1) { p.vx *= k; p.vz *= k; }
    if (w.comboT > 0) w.style = Math.min(100, w.style + B.style);
    emit(w, 'bounce', p.x, b.y, p.z, 0, b.kind);
  }
  for (const e of w.enemies) {
    if (e.vy > -3 || e.state === 'held' || e.kind === 'drone' || e.kind === 'lieutenant') continue;
    const b = onto(e); if (!b) continue;
    e.y = b.y; e.vy = B.up * 0.75; if (e.state !== 'down') { e.state = 'stun'; e.t = 0; }
    emit(w, 'bounce', e.x, b.y, e.z, 1, b.kind);
  }
  for (const o of w.props) {
    if (o.state !== 'flying' || o.vy > -3) continue;
    const b = onto(o); if (b) { o.y = b.y; o.vy = B.up * 0.7; emit(w, 'bounce', o.x, b.y, o.z, 1, b.kind); }
  }
}
