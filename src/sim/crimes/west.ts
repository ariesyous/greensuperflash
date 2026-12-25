import { T } from '../../config/tuning';
import { blast, dropTokens, emit, hurtPlayer, score } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { CONVOY, VAULT, YARD } from '../mainland';
import { CAR, carry, HITCH, pieceAt, runawayPieces, runDown } from '../movers';
import { nextRandom, pick } from '../rng';
import { moreCrew } from '../wanted';
import type { Crime, EnemyKind, World } from '../types';

/** The three jobs on the mainland. All of them keep what has to be smashed in `spots`, and only some of it can be reached at any one time. */
const C = T.crimes;

const LEGS = CONVOY.slice(1).map(([x, z], i) => ({ x: CONVOY[i][0], z: CONVOY[i][1], dx: Math.sign(x - CONVOY[i][0]), dz: Math.sign(z - CONVOY[i][1]), len: Math.hypot(x - CONVOY[i][0], z - CONVOY[i][1]) }));
export const ROUTE = LEGS.reduce((s, l) => s + l.len, 0);
/** A point so many metres along the convoy's route, and which way it is heading there. */
export function routeAt(s: number) {
  s = Math.max(0, Math.min(ROUTE, s));
  for (const l of LEGS) { if (s <= l.len) return { x: l.x + l.dx * s, z: l.z + l.dz * s, a: Math.atan2(l.dx, l.dz) }; s -= l.len; }
  const l = LEGS[LEGS.length - 1]; return { x: l.x + l.dx * l.len, z: l.z + l.dz * l.len, a: Math.atan2(l.dx, l.dz) };
}

export function setOut(c: Crime, tough: number) {
  c.stall = C.convoy.gap * 2; c.limit = 1e9; c.spots = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0, done: false, hp: C.convoy.hp * tough })); line(c);
  c.hp = c.max = 3;
}
/** Where truck `k` is, and which way it points. */
export const truckAt = (c: Crime, k: number) => routeAt(c.stall - k * C.convoy.gap);
function line(c: Crime) {
  c.spots.forEach((s, k) => { if (s.done) return; const q = truckAt(c, k); s.x = q.x; s.z = q.z; });
  const lead = c.spots.find((s) => !s.done) ?? c.spots[0]; c.x = lead.x; c.z = lead.z; c.angle = truckAt(c, c.spots.indexOf(lead)).a; c.gauge = Math.min(100, (c.stall / ROUTE) * 100);
}

export function stepConvoy(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  c.hp = c.spots.filter((s) => !s.done).length;
  if (!c.hp) return 'won';
  c.speed += (C.convoy.speed - c.speed) * Math.min(1, dt * 1.4); c.stall += c.speed * dt; line(c);
  c.spots.forEach((s, k) => {
    if (s.done) return;
    const a = truckAt(c, k).a, sn = Math.sin(a), cs = Math.cos(a);
    for (const p of w.players) { // standing in the road is no way to stop one
      const dx = p.x - s.x, dz = p.z - s.z, f = dx * sn + dz * cs, side = dx * cs - dz * sn;
      if (p.invuln <= 0 && p.ko <= 0 && p.y < 2.4 && Math.abs(side) < 1.9 && f > 2 && f < 4 && c.speed > 4) { hurtPlayer(w, p, C.convoy.bump, cs * (Math.sign(side) || 1), -sn * (Math.sign(side) || 1), 16); p.invuln = Math.max(p.invuln, 0.9); }
    }
    for (const o of w.props) if ((o.state === 'rest' || o.state === 'drive') && o.y < 2 && Math.hypot(o.x - s.x - sn * 3, o.z - s.z - cs * 3) < 2.2) { o.state = 'flying'; o.vx = sn * 12 + cs * 8; o.vz = cs * 12 - sn * 8; o.vy = 8; emit(w, 'crash', o.x, 1.5, o.z); }
  });
  if (c.stall >= ROUTE) return 'lost';
}

export function letGo(c: Crime, tough: number) {
  c.waves = 3; c.stall = 40; c.speed = C.runaway.speed; c.limit = C.runaway.limit; c.z = YARD.main; c.x = YARD.west + 40; c.angle = Math.PI / 2;
  c.spots = [3, 2, 1, 0].map((k) => ({ x: 0, y: 1.4, z: YARD.main, done: false, hp: (k ? C.runaway.coupling : C.runaway.engine) * tough }));
  c.hp = c.max = 4; hitch(c);
}
/** Each coupling sits between two carriages. The last target of all is the brake on the engine. */
function hitch(c: Crime) {
  c.spots.forEach((s, i) => { const k = 3 - i, x = pieceAt(c, k); s.x = x === null ? -999 : k ? x + HITCH / 2 : x - 1; s.y = k ? 1.4 : CAR.train.h; });
  const x = pieceAt(c, 0); c.x = x ?? YARD.east;
}

export function stepRunaway(w: World, c: Crime, dt: number): 'won' | 'lost' | undefined {
  c.hp = c.spots.filter((s) => !s.done).length; c.gauge = (c.t / c.limit) * 100;
  if (!c.hp) return 'won';
  c.speed = C.runaway.speed + (3 - c.waves) * C.runaway.gain; c.stall += c.speed * dt; hitch(c);
  const list = runawayPieces(c); carry(w, list, dt); runDown(w, list);
  if (Math.floor(c.t / 6) !== Math.floor((c.t - dt) / 6)) emit(w, 'horn', c.x, 4, c.z, 0, 'train');
  if (c.t > c.limit) { emit(w, 'boom', YARD.east, 3, YARD.main, 16); return 'lost'; }
}

export function crackIt(c: Crime, tough: number) {
  c.x = VAULT.x; c.z = VAULT.z - 2; c.limit = C.breakin.limit;
  c.spots = [...VAULT.alarms.map((a) => ({ ...a, done: false, hp: C.breakin.alarm * tough })), { x: VAULT.x, y: 0, z: VAULT.z - 0.6, done: false, hp: C.breakin.door * tough }];
  c.hp = c.max = 4;
}

/** Whoever is on shift, and more of them each time an alarm goes. */
export function guards(w: World, c: Crime, n = 2 + w.players.length) {
  const kinds: EnemyKind[] = ['attendant', 'attendant', 'booter', 'barrier', 'charger', 'repo'], size = n + moreCrew(w);
  for (let k = 0; k < size; k++) spawnEnemy(w, k === 0 && c.waves > 1 ? 'bruiser' : pick(w, kinds), VAULT.x - 9 + (k * 18) / Math.max(1, size - 1), VAULT.z - 5 - nextRandom(w) * 5, c.id, k ? 7 : 0).mad = c.t > 0;
  c.waves++;
}
/** Two of the crew ride on top, which is a silly place to stand. */
export function stowaways(w: World, c: Crime) {
  for (let k = 1; k <= 3; k++) { const x = pieceAt(c, k); if (x !== null) spawnEnemy(w, k === 2 ? 'booter' : 'attendant', x, YARD.main, c.id, CAR.train.h); }
}

export function stepBreakin(w: World, c: Crime): 'won' | 'lost' | undefined {
  c.hp = c.spots.filter((s) => !s.done).length; c.gauge = (c.t / c.limit) * 100;
  if (!c.hp) return 'won';
  if (c.t > c.limit) return 'lost';
}

/** What can be hit right now. */
export function exposed(c: Crime): number[] {
  const left = c.spots.flatMap((s, i) => (s.done ? [] : [i]));
  if (c.kind === 'runaway') return left.slice(0, 1).filter((i) => c.spots[i].x > -900); // only the last carriage can be let go
  if (c.kind === 'breakin' && left.length > 1) return left.filter((i) => i < 3); // the door stays shut until every alarm is quiet
  return left;
}

export function broken(w: World, c: Crime, i: number) {
  const s = c.spots[i], left = c.spots.filter((q) => !q.done).length;
  score(w, 400); w.style = Math.min(100, w.style + 10);
  if (c.kind === 'convoy') {
    dropTokens(w, s.x, 0, s.z, C.convoy.coins); emit(w, 'boom', s.x, 1.5, s.z, 5); blast(w, null, s.x, 0, s.z, 5, 24, 15);
    for (let n = 0; n < 2; n++) { const e = spawnEnemy(w, 'attendant', s.x, s.z, -1, 2.2), a = c.angle + 1.6 + n * 3; e.state = 'down'; e.t = 0; e.vx = Math.sin(a) * 9; e.vz = Math.cos(a) * 9; e.vy = 11; }
    c.speed *= 0.4; emit(w, 'toppled', s.x, 2, s.z, left);
  } else if (c.kind === 'runaway') {
    if (c.waves) { const x = pieceAt(c, c.waves) ?? s.x; c.waves--; dropTokens(w, x, 1, s.z, 6); emit(w, 'crash', x, 2, s.z, 2); emit(w, 'burst', x, 1.5, s.z, 5); }
    emit(w, 'uncouple', s.x, 3, s.z, left);
  } else {
    if (i < 3) { emit(w, 'disarm', s.x, s.y + 2, s.z, left); guards(w, c); if (left === 1) emit(w, 'alarm', VAULT.x, 4, VAULT.z); }
    else { dropTokens(w, s.x, 0, s.z - 2, C.breakin.coins); emit(w, 'boom', s.x, 2, s.z, 7); }
  }
}
