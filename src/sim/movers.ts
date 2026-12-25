import { T } from '../config/tuning';
import { gravity } from './conditions';
import { emit, hurtEnemy, hurtPlayer } from './combat';
import { LIFT_R, LIFTS, LINES, TABLE_R, TABLES, YARD } from './mainland';
import type { Crime, World } from './types';

const M = T.mover;

/** Anything big that runs along a line and can be stood on: lorries on the high road, trains in the yard. */
export interface Mover { kind: 'truck' | 'engine' | 'wagon'; id: number; x: number; y: number; z: number; len: number; wid: number; top: number; /** Metres a second along x. */ v: number }
export const CAR = { truck: { len: 8.4, wid: 2.7, h: 3 }, train: { len: 10, wid: 3, h: 3.2 } };
/** From the middle of one carriage to the middle of the next. */
export const HITCH = 11;

let at = -1, seen: Mover[] = [];
/** Where all the regular traffic is at a moment. The same moment always gives the same answer, so it is worked out once. */
export function timetable(time: number): Mover[] {
  if (time === at) return seen;
  at = time; seen = [];
  LINES.forEach((l, i) => {
    const span = l.sets * l.gap, long = l.to - l.from, s = CAR[l.kind];
    for (let n = 0; n < l.sets; n++) for (let c = 0; c < l.cars; c++) {
      const u = (time * l.speed + n * l.gap) % span - c * HITCH;
      if (u >= 0 && u <= long) seen.push({ kind: l.kind === 'truck' ? 'truck' : c ? 'wagon' : 'engine', id: i * 100 + n * 10 + c, x: l.dir > 0 ? l.from + u : l.to - u, y: l.y, z: l.z, len: s.len, wid: s.wid, top: l.y + s.h, v: l.dir * l.speed });
    }
  });
  return seen;
}

/** How far the runaway goes before it comes round again, tunnels included. */
const LAP = YARD.east - YARD.west + 60;
/** Where each piece of the runaway is: 0 is the engine. Null while it is out of sight in the tunnels. `stall` is how far it has come. */
export function pieceAt(c: Crime, k: number): number | null {
  const u = (((c.stall - k * HITCH) % LAP) + LAP) % LAP;
  return c.stall >= k * HITCH && u <= YARD.east - YARD.west ? YARD.west + u : null;
}
export function runawayPieces(c: Crime): Mover[] {
  const out: Mover[] = [], s = CAR.train;
  for (let k = 0; k <= c.waves; k++) { const x = pieceAt(c, k); if (x !== null) out.push({ kind: k ? 'wagon' : 'engine', id: 900 + k, x, y: 0, z: YARD.main, len: s.len, wid: s.wid, top: s.h, v: c.speed }); }
  return out;
}

export function moversOf(w: World): Mover[] {
  if (w.area === 'port') return [];
  const c = w.crimes.find((q) => q.kind === 'runaway' && q.after <= 0);
  return c ? [...timetable(w.time), ...runawayPieces(c)] : timetable(w.time);
}

/** Whoever is standing on top goes along for the ride. */
export function carry(w: World, list: Mover[], dt: number) {
  for (const m of list) {
    const on = (o: { x: number; y: number; z: number }) => Math.abs(o.y - m.top) < 0.12 && Math.abs(o.z - m.z) < m.wid / 2 + 0.4 && Math.abs(o.x - m.x + m.v * dt) < m.len / 2 + 0.5;
    for (const p of w.players) if (p.ko <= 0 && p.rider < 0 && !p.flying && on(p)) p.x += m.v * dt;
    for (const e of w.enemies) if (e.state !== 'held' && on(e)) e.x += m.v * dt;
  }
}

/** Nobody wins an argument with the front of one. */
export function runDown(w: World, list: Mover[]) {
  for (const m of list) {
    const way = Math.sign(m.v); if (Math.abs(m.v) < 5) continue;
    const hit = (o: { x: number; y: number; z: number }) => { const f = (o.x - m.x) * way; return f > m.len / 2 - 1.2 && f < m.len / 2 + 0.9 && Math.abs(o.z - m.z) < m.wid / 2 + 0.5 && o.y < m.top - 0.6 && o.y > m.y - 1; };
    for (const p of w.players) if (p.invuln <= 0 && p.ko <= 0 && p.rider < 0 && hit(p)) { hurtPlayer(w, p, M.hurt, way * 0.5, p.z >= m.z ? 1 : -1, M.kb); emit(w, 'heavy', p.x, p.y + 1, p.z, 30); }
    for (const e of w.enemies) if (e.state !== 'down' && e.state !== 'held' && hit(e)) { hurtEnemy(w, e, e.kind === 'lieutenant' ? M.big : M.dmg, way * 0.6, e.z >= m.z ? 0.8 : -0.8, 28); emit(w, 'heavy', e.x, e.y + 1, e.z, M.dmg); }
  }
}

/** How far round a turntable has gone, how fast it is turning, and where it is in its cycle. It winds itself up, throws everyone off, and slows down again. */
export function tableAt(time: number, i: number) {
  const t = time + i * 2.3, n = Math.floor(t / 7), s = t - n * 7, base = n * 13.76;
  if (s < 3.2) return { a: base + s * 0.5, spin: 0.5, s };
  if (s < 5) { const u = s - 3.2; return { a: base + 1.6 + u * 0.5 + u * u * 1.5, spin: 0.5 + u * 3, s }; }
  const u = s - 5; return { a: base + 7.36 + u * 5.9 - u * u * 1.35, spin: 5.9 - u * 2.7, s };
}

function stepTables(w: World, dt: number) {
  const K = T.table;
  TABLES.forEach((q, i) => {
    const now = tableAt(w.time, i), off = now.s >= 5 && now.s - dt < 5, turn = now.spin * dt;
    const ride = (o: { x: number; y: number; z: number }) => o.y < 0.3 && Math.hypot(o.x - q.x, o.z - q.z) < TABLE_R;
    const spin = (o: { x: number; z: number }) => { const dx = o.x - q.x, dz = o.z - q.z, s = Math.sin(turn), c = Math.cos(turn); o.x = q.x + dx * c + dz * s; o.z = q.z + dz * c - dx * s; };
    /** Out and round, the way it was going. */
    const fling = (o: { x: number; z: number }) => { const a = Math.atan2(o.x - q.x, o.z - q.z) + 0.6; return { x: Math.sin(a), z: Math.cos(a) }; };
    if (off && w.players.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 60)) emit(w, 'whirl', q.x, 0.5, q.z, 1, 'table');
    for (const p of w.players) {
      if (p.ko > 0 || p.rider >= 0 || p.flying || !p.ground || !ride(p)) continue;
      if (off) { const f = fling(p); p.vx = f.x * K.fling; p.vz = f.z * K.fling; p.vy = K.up; p.ground = false; p.dodgeT = T.ride.loose; if (w.comboT > 0) w.style = Math.min(100, w.style + T.ride.style); emit(w, 'whirl', p.x, 0.5, p.z, 0, 'table'); }
      else spin(p);
    }
    for (const e of w.enemies) {
      if (e.state === 'down' || e.state === 'held' || e.kind === 'drone' || !ride(e)) continue;
      if (!off) { spin(e); continue; }
      const f = fling(e), big = e.kind === 'lieutenant' ? 0.3 : 1;
      hurtEnemy(w, e, K.dmg, 0, 0, 0);
      if (e.hp > 0 && big === 1) { e.state = 'stun'; e.t = -0.6; }
      e.vx = f.x * K.fling * big; e.vz = f.z * K.fling * big; e.vy = K.up; e.ground = false;
    }
  });
}

function stepLifts(w: World) {
  const L = T.lift, g = gravity(w);
  const over = (o: { x: number; y: number; z: number }) => LIFTS.find((l) => Math.abs(o.y - l.y) < 0.3 && Math.hypot(o.x - l.x, o.z - l.z) < LIFT_R);
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0 || p.flying || p.wall || p.slam || p.atkT > 0 || p.vy > 1) continue;
    const l = over(p); if (!l) continue;
    p.vy = Math.sqrt(2 * g * (l.up + L.over)); const out = L.out * Math.sqrt(g / T.gravity); // light gravity hangs longer, so it needs less of a push
    p.vx = Math.sin(l.a) * out; p.vz = Math.cos(l.a) * out; p.ground = false; p.atkCd = 0; p.dodgeT = L.loose; p.facing = l.a;
    emit(w, 'whirl', p.x, p.y + 0.5, p.z, 0, 'striker');
  }
  for (const e of w.enemies) {
    if (e.vy > 0 || e.state === 'down' || e.state === 'held' || e.kind === 'drone' || e.kind === 'lieutenant' || !over(e)) continue;
    const l = over(e)!; e.vy = Math.sqrt(2 * g * (l.up + L.over)); e.vx = Math.sin(l.a) * L.out; e.vz = Math.cos(l.a) * L.out; e.ground = false; e.state = 'stun'; e.t = -0.6;
  }
}

/** Runs before anyone moves, so whoever is standing on a lorry is still on it afterwards. */
export function stepMovers(w: World, dt: number) {
  if (w.area === 'port') return;
  const list = timetable(w.time);
  carry(w, list, dt); runDown(w, list); stepTables(w, dt); stepLifts(w);
}
