import { T } from '../../config/tuning';
import { FIGHT_SPOTS, ROADS_X, ROADS_Z, TRAM_END, TRAM_START } from '../city';
import { TRAM, toLocal, WALL } from '../collision';
import { emit, score } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { speedOf } from '../heroes/shared';
import { nextRandom, pick, range } from '../rng';
import type { Crime, CrimeKind, World } from '../types';

const C = T.crimes;

export function startCrime(w: World, kind: CrimeKind): Crime {
  const lead = w.players[0];
  const c: Crime = {
    id: w.nextId++, kind, state: 'active', t: 0, after: 0, x: 0, z: 0, px: 0, pz: 0, angle: 0, speed: 0,
    hp: 100, limit: 0, hurt: 0, fromI: 0, fromJ: 0, toI: 0, toJ: 0, stall: 0, waves: 0,
  };
  if (kind === 'van') {
    let best = -1;
    for (let n = 0; n < 6; n++) { // start somewhere reachable but not on top of the hero
      const i = Math.floor(nextRandom(w) * ROADS_X.length), j = Math.floor(nextRandom(w) * ROADS_Z.length);
      const d = Math.hypot(ROADS_X[i] - lead.x, ROADS_Z[j] - lead.z), s = d < 25 ? 0 : 200 - d;
      if (s > best) { best = s; c.fromI = i; c.fromJ = j; }
    }
    c.x = ROADS_X[c.fromI]; c.z = ROADS_Z[c.fromJ];
    c.toI = c.fromI > 0 ? c.fromI - 1 : 1; c.toJ = c.fromJ;
    c.hp = C.van.hp; c.limit = C.van.limit;
  } else if (kind === 'shakedown') {
    const far = FIGHT_SPOTS.filter((s) => { const d = Math.hypot(s.x - lead.x, s.z - lead.z); return d > 22 && d < 110; });
    const s = pick(w, far.length ? far : FIGHT_SPOTS);
    c.x = s.x; c.z = s.z; c.hp = C.shakedown.safety; c.limit = C.shakedown.limit;
    c.waves = w.solved >= 6 ? 2 : w.solved >= 2 ? 1 : 0;
    crew(w, c, 4 + Math.min(3, Math.floor(w.solved / 2)), w.solved >= 1 ? 1 : 0);
    for (let n = 0; n < 3; n++) w.civs.push({ id: w.nextId++, x: s.x + (n - 1) * 1.7, z: s.z + (n % 2) * 1.4, crime: c.id, t: n, safe: false });
  } else {
    c.x = TRAM_START; c.z = 0; c.angle = Math.PI / 2; c.hp = C.tram.momentum;
    c.limit = C.tram.warn;
  }
  c.px = c.x; c.pz = c.z;
  w.crimes.push(c);
  emit(w, 'crimeStart', c.x, 2, c.z, 0, kind);
  return c;
}

/** Drop a group of crooks around a crime scene. */
function crew(w: World, c: Crime, size: number, bruisers: number) {
  for (let n = 0; n < size; n++) {
    const a = n * 1.4 + nextRandom(w), r = range(w, 3, 5);
    spawnEnemy(w, n % 3 === 2 ? 'booter' : 'attendant', c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, c.id);
  }
  for (let n = 0; n < bruisers; n++) spawnEnemy(w, 'bruiser', c.x + 3 - n * 6, c.z + 3, c.id);
}

function finish(w: World, c: Crime, won: boolean) {
  if (c.state !== 'active') return;
  c.state = won ? 'won' : 'lost';
  c.after = 0.001; c.speed = 0;
  for (const v of w.civs) if (v.crime === c.id) { v.safe = true; v.t = 0; }
  if (won) {
    w.solved++;
    w.meter = Math.min(100, w.meter + 34);
    for (const p of w.players) p.hp = Math.min(T.playerHp, p.hp + 35);
    score(w, 1000);
  } else {
    w.lost++;
    for (const e of w.enemies) if (e.crime === c.id && e.state !== 'down') { e.state = 'down'; e.t = 1.5; }
  }
  w.crimeT = C.gap;
  emit(w, won ? 'crimeWon' : 'crimeLost', c.x, 3, c.z, 0, c.kind);
}

export function stepCrimes(w: World, dt: number) {
  for (const c of w.crimes) {
    c.hurt -= dt;
    if (c.after > 0) { c.after += dt; continue; }
    c.t += dt;
    if (c.kind === 'van') van(w, c, dt);
    else if (c.kind === 'tram') tram(w, c, dt);
    else shakedown(w, c, dt);
  }
  w.crimes = w.crimes.filter((c) => c.after < 6);
  for (const v of w.civs) { v.t += dt; if (v.safe) v.x += (v.id % 2 ? 1 : -1) * dt * 2 * Math.max(0, v.t - 2.2); }
  w.civs = w.civs.filter((v) => !v.safe || v.t < 5);

  const live = w.crimes.filter((c) => c.after <= 0).length;
  if (w.phase !== 'city' || w.solved + live >= C.toBoss) return;
  w.crimeT -= dt;
  if (w.crimeT > 0 || live >= (w.solved >= 3 ? 2 : 1)) return;
  if (!w.bag.length) {
    w.bag = ['van', 'shakedown', 'tram'];
    for (let i = 2; i > 0; i--) { const j = Math.floor(nextRandom(w) * (i + 1)); [w.bag[i], w.bag[j]] = [w.bag[j], w.bag[i]]; }
  }
  const next = w.bag.findIndex((k) => !w.crimes.some((c) => c.kind === k));
  if (next < 0) return;
  startCrime(w, w.bag.splice(next, 1)[0]);
  w.crimeT = 12;
}

function shakedown(w: World, c: Crime, dt: number) {
  const left = w.enemies.filter((e) => e.crime === c.id && e.state !== 'down');
  if (!left.length) {
    if (c.waves <= 0) return finish(w, c, true);
    c.waves--;
    c.limit += 40;
    crew(w, c, 5, w.solved >= 6 ? 2 : 1);
    for (const e of w.enemies) if (e.crime === c.id && e.state === 'chase') { e.y = 9; e.mad = true; } // they jump in
    emit(w, 'backup', c.x, 3, c.z);
    return;
  }
  const idle = left.filter((e) => !e.mad && e.state === 'chase' && Math.hypot(e.x - c.x, e.z - c.z) < 8).length;
  c.hp -= idle * C.shakedown.drain * 0.25 * dt;
  if (c.hp <= 0 || c.t > c.limit) finish(w, c, false);
}

function van(w: World, c: Crime, dt: number) {
  if (c.hp <= 0) {
    for (let n = 0; n < 3; n++) { // the crew tumbles out
      const e = spawnEnemy(w, 'attendant', c.x, c.z, -1, 2.2), a = c.angle + 1.6 + n * 1.5;
      e.state = 'down'; e.t = 0; e.vx = Math.sin(a) * 9; e.vz = Math.cos(a) * 9; e.vy = 11;
    }
    emit(w, 'crash', c.x, 1.5, c.z, 1);
    return finish(w, c, true);
  }
  if (c.t > c.limit) return finish(w, c, false);
  c.stall -= dt;
  const top = c.stall > 0 ? 0 : C.van.speed * (0.72 + 0.28 * (c.hp / C.van.hp));
  c.speed += Math.max(-40 * dt, Math.min(11 * dt, top - c.speed));

  const tx = ROADS_X[c.toI], tz = ROADS_Z[c.toJ], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), go = c.speed * dt;
  if (d <= go + 0.05) {
    c.x = tx; c.z = tz;
    const back = [c.fromI, c.fromJ], lead = w.players[0];
    let best = -Infinity, bi = c.fromI, bj = c.fromJ;
    for (const [i, j] of [[c.toI + 1, c.toJ], [c.toI - 1, c.toJ], [c.toI, c.toJ + 1], [c.toI, c.toJ - 1]]) {
      if (i < 0 || j < 0 || i >= ROADS_X.length || j >= ROADS_Z.length || (i === back[0] && j === back[1])) continue;
      const s = Math.hypot(ROADS_X[i] - lead.x, ROADS_Z[j] - lead.z) * 0.5 + nextRandom(w) * 30;
      if (s > best) { best = s; bi = i; bj = j; }
    }
    c.fromI = c.toI; c.fromJ = c.toJ; c.toI = bi; c.toJ = bj;
  } else {
    c.x += (dx / d) * go; c.z += (dz / d) * go;
    c.angle = Math.atan2(dx, dz);
  }

  const s = Math.sin(c.angle), k = Math.cos(c.angle);
  for (const b of w.builds) {
    if (b.kind !== 'wall') continue;
    const l = toLocal(b, c.x + s * 2, c.z + k * 2);
    if (Math.abs(l.u) < WALL.len + 0.6 && Math.abs(l.v) < (WALL.wid * b.scale) / 2 + 0.6 && c.speed > 3) {
      c.hp -= 70 * b.scale; c.hurt = 0.2; c.speed = 0; c.stall = 1.6; b.hp = 0;
      emit(w, 'crash', c.x + s * 2, 1.5, c.z + k * 2);
    }
  }
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0 || p.y > 2.5) continue;
    const rx = p.x - c.x, rz = p.z - c.z, ahead = rx * s + rz * k, side = Math.abs(rx * k - rz * s);
    if (side > 1.9 || Math.abs(ahead) > 3.2) continue;
    if (p.hero === 'tonnage' && ahead > 1) { // stand your ground and shove
      c.speed = Math.max(0, c.speed - 55 * dt); c.hp -= 46 * dt; c.hurt = 0.1;
      p.x = c.x + s * 3.2 + (rx * k - rz * s) * k; p.z = c.z + k * 3.2 - (rx * k - rz * s) * s;
    } else if (p.hero === 'quickstep' && ahead > 1.5 && c.speed > 8 && p.atkT <= 0) {
      p.vx += k * 8; p.vz -= s * 8; p.vy = 7; p.ground = false;
    }
  }
}

function tram(w: World, c: Crime, dt: number) {
  if (c.hp <= 0) return finish(w, c, true);
  if (c.t < C.tram.warn) return;
  c.speed += (C.tram.speed * (0.45 + 0.55 * (c.hp / 100)) - c.speed) * Math.min(1, dt * 1.2);
  c.x += c.speed * dt;
  const nose = c.x + TRAM.len / 2;
  if (nose >= TRAM_END) { emit(w, 'crash', nose, 2, 0, 2); return finish(w, c, false); }

  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0 || p.y > TRAM.top - 0.6 || Math.abs(p.z - c.z) > TRAM.wid / 2 + 0.4) continue;
    if (p.x < nose - 1 || p.x > nose + 1.3) continue;
    // Braced on the nose: strength holds it, speed has to keep running into it.
    const push = p.hero === 'freight' ? 34 : p.hero === 'tonnage' ? 13 : 5 + Math.min(7, speedOf(p) * 0.35);
    if (p.vx <= 0.5 || p.hero === 'tonnage') { c.hp -= push * dt; c.hurt = 0.1; }
    p.x = Math.max(p.x, nose + 0.6);
  }
  for (const b of w.builds) {
    if ((b.kind !== 'wall' && b.kind !== 'ramp') || Math.abs(b.z - c.z) > 4 * b.scale) continue;
    if (b.x > c.x && b.x - nose < 1) { c.hp -= 30 * b.scale; c.hurt = 0.3; b.hp = 0; emit(w, 'crash', nose, 2, c.z); }
  }
  for (const o of w.props) if (o.state === 'rest' && Math.abs(o.z - c.z) < 2.6 && Math.abs(o.x - nose) < 1.6 && o.y < 2) {
    c.hp -= o.kind === 'car' ? 14 : 3; o.state = 'flying'; o.vx = 13; o.vy = 8; o.vz = o.z >= c.z ? 9 : -9;
    emit(w, 'crash', o.x, 1.5, o.z);
  }
}
