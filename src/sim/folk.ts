import { nearestHero } from './who';
import { T } from '../config/tuning';
import { areaOf } from './area';
import { isMolten, isWater } from './city';
import { collide, floorAt } from './collision';
import { dropTokens, emit, score } from './combat';
import { turnTo } from './heroes/shared';
import { wild } from './modes';
import { remark, remember, standing } from './memory';
import { nextRandom, range } from './rng';
import type { EventKind, Folk, Player, World } from './types';
import { provoke } from './wanted';
import { lv } from './upgrades';

const S = T.street;
/** What makes people run, and how far away they notice it. */
const LOUD: Partial<Record<EventKind, number>> = { boom: 26, raze: 30, rubble: 22, burst: 18, crash: 15, shock: 14, stomp: 40, heavy: 8, bossStart: 80, truck: 24 };
const GOOD: Partial<Record<EventKind, number>> = { crimeWon: 45, outpost: 45, trialWon: 40, rivalDown: 60, rivalFled: 40, merge: 34, perfect: 20, bag: 30, gate: 22, smash: 13 };

export function addFolk(w: World, n = 22) {
  for (let i = 0; i < n; i++) w.folk.push({ id: w.nextId++, x: 0, y: -50, z: 0, px: 0, py: -50, pz: 0, vy: 0, facing: 0, look: i % 3, mood: 'stroll', t: 0, road: 0, dir: i % 4 < 2 ? 1 : -1, vertical: i % 2 === 0, dx: 0, dz: 0, cd: nextRandom(w) * 3 });
}

/** Whichever hero is closest. Everyone on the street plays to them. */

const line = (w: World, f: Folk) => (f.vertical ? areaOf(w).roadsX : areaOf(w).roadsZ)[f.road] + (f.dir > 0 ? 5.35 : -5.35);
const away = (f: Folk, x: number, z: number) => { const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz) || 1; f.dx = dx / d; f.dz = dz / d; };

/** Put somebody back on a pavement near the hero, out of sight if possible. */
function recycle(w: World, f: Folk) {
  const p = w.players[f.id % w.players.length], { roadsX, roadsZ, hasRoad } = areaOf(w), list = f.vertical ? roadsX : roadsZ, cross = f.vertical ? roadsZ : roadsX, u = f.vertical ? p.x : p.z, v = f.vertical ? p.z : p.x;
  f.y = f.py = -50;
  const close = list.map((r, i) => ({ i, d: Math.abs(r - u) })).filter((q) => q.d < 60);
  if (!close.length || w.phase !== 'city') return;
  f.road = close[Math.floor(nextRandom(w) * close.length)].i; f.dir = nextRandom(w) < 0.5 ? 1 : -1;
  const along = v + (nextRandom(w) < 0.5 ? -1 : 1) * range(w, 18, 72), x = f.vertical ? line(w, f) : along, z = f.vertical ? along : line(w, f);
  const seg = cross.findIndex((r, i) => along > r && along < (cross[i + 1] ?? -1e9));
  if (seg < 0 || !(f.vertical ? hasRoad(f.road, seg, f.road, seg + 1) : hasRoad(seg, f.road, seg + 1, f.road)) || isWater(x, z) || collide(w, { x, y: 0, z }, 0.4, true).hit) return;
  f.x = f.px = x; f.z = f.pz = z; f.y = f.py = 0; f.vy = 0; f.mood = 'stroll'; f.t = 0;
}

const set = (f: Folk, mood: Folk['mood'], t: number) => { f.mood = mood; f.t = t; };

/** Sent flying by a hero. It looks worse than it is. */
export function bonk(w: World, f: Folk, dx: number, dz: number, kb: number, by: Player | null) {
  const B = T.bonk;
  set(f, 'flung', 0); f.dx = dx * kb * B.kb; f.dz = dz * kb * B.kb; f.vy = Math.max(f.vy, B.up + kb * 0.22); f.y += 0.05;
  if (!by) return;
  w.bonked++; if (wild(w)) { score(w, B.score); provoke(w, B.anger); }
  remember(w, f.x, f.z, 0, 0.06);
  emit(w, 'bonk', f.x, f.y + 1.6, f.z, Math.floor(nextRandom(w) * 12));
}

/** With a city to save nobody aims at passers-by, but standing next to a brawl is still a bad idea. */
export function jostle(w: World, by: Player | null, x: number, y: number, z: number, r: number, kb: number, dir: { x: number; z: number } | null) {
  for (const f of w.folk) {
    const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz);
    if (d < r + 0.3 && Math.abs(f.y - y) < 3 && (f.mood !== 'flung' || f.t > 0.4)) bonk(w, f, dir ? dir.x : dx / (d + 0.1), dir ? dir.z : dz / (d + 0.1), kb, by);
  }
}

/** In the air, then flat out for a moment, then up and away. For these `t` counts up. */
function tumble(w: World, f: Folk, dt: number) {
  f.t += dt * 2; // stepFolk has just taken one off
  f.vy -= 24 * dt; f.x += f.dx * dt; f.y += f.vy * dt; f.z += f.dz * dt;
  const c = collide(w, f, 0.4, true);
  if (c.hit) { const into = f.dx * c.nx + f.dz * c.nz; if (into < 0) { f.dx -= into * c.nx * 1.5; f.dz -= into * c.nz * 1.5; } }
  const g = floorAt(w, f.x, f.z, f.y + 0.3); if (f.y > g) return;
  if (g === 0 && isWater(f.x, f.z)) { emit(w, 'splash', f.x, 0, f.z, 1); f.y = f.py = -50; return; }
  f.y = g; if (f.vy < -7) { f.vy *= -0.35; f.t = Math.min(f.t, 0.3); } else f.vy = 0;
  const k = Math.exp(-7 * dt); f.dx *= k; f.dz *= k;
  if (f.t < T.bonk.lie || f.vy) return;
  const p = nearestHero(w, f); away(f, p.x, p.z); set(f, 'flee', 2.5 + nextRandom(w) * 1.5);
}

/** Everyone on the street, reacting to what just happened. Runs last, so it hears this step's events. */
export function stepFolk(w: World, dt: number) {
  const loud = w.events.filter((e) => LOUD[e.k]), good = w.events.filter((e) => GOOD[e.k]);
  for (const o of w.props) if (o.kind === 'car') for (const e of loud) {
    const d = Math.hypot(o.x - e.x, o.z - e.z), r = LOUD[e.k]!;
    if (o.state === 'drive' && d < r) o.panic = 3.2; // foot down
    else if (o.state === 'rest' && d < r * 0.5 && !(o.alarm > 0)) o.alarm = 4.5;
  }
  let fans = 0, tips = 3;
  for (const f of w.folk) {
    f.px = f.x; f.py = f.y; f.pz = f.z;
    const p = nearestHero(w, f), v = Math.hypot(p.vx, p.vz), d = Math.hypot(f.x - p.x, f.z - p.z);
    if (f.y < -20 || d > 90) { if ((w.tick + f.id) % 20 === 0) recycle(w, f); continue; }
    f.t -= dt; f.cd -= dt;
    if (f.mood === 'flung') { tumble(w, f, dt); continue; }

    for (const e of loud) {
      const q = Math.hypot(f.x - e.x, f.z - e.z);
      if (q > LOUD[e.k]!) continue;
      if (f.mood !== 'flee' && nextRandom(w) < 0.35) emit(w, 'eek', f.x, f.y + 1.8, f.z);
      away(f, e.x, e.z); set(f, 'flee', 2 + nextRandom(w) * 1.6);
      if (q < 7 && f.y <= 0.01) f.vy = 6; // blown off their feet, no harm done
    }
    if (f.mood !== 'flee') for (const e of good) if (Math.hypot(f.x - e.x, f.z - e.z) < GOOD[e.k]!) {
      if (f.mood !== 'cheer' && nextRandom(w) < 0.4) emit(w, 'yay', f.x, f.y + 1.8, f.z);
      set(f, 'cheer', 3.5 + nextRandom(w) * 2);
      if (e.k === 'crimeWon' && tips-- > 0) dropTokens(w, f.x, 0, f.z, 2); // a whip-round for the hero
    }

    if ((w.tick + f.id) % 6 === 0 && f.mood !== 'flee') {
      const foe = w.enemies.reduce((m, e) => (e.state === 'down' ? m : Math.min(m, Math.hypot(e.x - f.x, e.z - f.z) + Math.abs(e.y - f.y) * 0.5)), 99);
      const car = w.trucks.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < 16);
      if (car) { away(f, car.x, car.z); set(f, 'flee', 2); }
      else if (foe < 6) { const e = w.enemies.find((q) => q.state !== 'down' && Math.hypot(q.x - f.x, q.z - f.z) < 7) ?? p; away(f, e.x, e.z); set(f, 'flee', 1.6); }
      else if (f.mood === 'stroll' && foe < 24 && d < 30 && nextRandom(w) < 0.25) set(f, 'film', 4 + nextRandom(w) * 4); // phones out
      else if (f.mood === 'stroll' && d < 5 && v > 16 && p.y < 4) { f.vy = 4; set(f, 'gawp', 1.4); if (nextRandom(w) < 0.4) emit(w, 'hey', f.x, f.y + 1.8, f.z, 0, 'Whoa!'); }
      else if (f.mood === 'stroll' && d < 16 && f.cd <= 0 && (d < 9 || standing(w, f.x, f.z)) && nextRandom(w) < 0.16) { // they know you round here
        const m = standing(w, f.x, f.z), wary = m === 'feared' && (p.held >= 0 || v > 12 || d < 7);
        f.cd = 9 + nextRandom(w) * 9;
        emit(w, 'hey', f.x, f.y + 1.8, f.z, 0, remark(w, f.x, f.z, p.hero, nextRandom(w)));
        if (wary) { away(f, p.x, p.z); set(f, 'flee', 1.6); } else if (m !== 'feared') { set(f, 'cheer', m === 'loved' ? 3.2 : 1.6); if (m === 'loved' && nextRandom(w) < 0.3) dropTokens(w, f.x, 0, f.z, 1); }
      }
      if ((f.mood === 'film' || f.mood === 'cheer') && lv(w, 'watch') && f.cd <= 0) lob(w, f);
    }

    f.vy -= 24 * dt; f.y += f.vy * dt;
    const g = floorAt(w, f.x, f.z, f.y + 0.3); if (f.y <= g) { f.y = g; f.vy = 0; }
    if (f.mood === 'flee') {
      f.x += f.dx * S.run * dt; f.z += f.dz * S.run * dt; turnTo(f, Math.atan2(f.dx, f.dz), 14 * dt);
      const c = collide(w, f, 0.4, true);
      if (c.hit) { const into = f.dx * c.nx + f.dz * c.nz; f.dx -= into * c.nx * 1.6; f.dz -= into * c.nz * 1.6; const m = Math.hypot(f.dx, f.dz) || 1; f.dx /= m; f.dz /= m; }
      if (isWater(f.x + f.dx, f.z + f.dz) || isMolten(f.x + f.dx, f.z + f.dz)) { f.x = f.px; f.z = f.pz; f.dx *= -1; f.dz *= -1; }
      if (f.t <= 0) set(f, d < 30 && nextRandom(w) < 0.5 ? 'gawp' : 'stroll', 2);
    } else if (f.mood !== 'stroll') {
      turnTo(f, Math.atan2(p.x - f.x, p.z - f.z), 8 * dt);
      if (f.mood === 'cheer' && f.vy === 0) f.vy = 4;
      if (f.t <= 0) set(f, 'stroll', 0);
    } else { // back to the pavement, then along it
      const base = line(w, f), off = base - (f.vertical ? f.x : f.z), side = Math.max(-1, Math.min(1, off * 0.8)), mx = f.vertical ? side : f.dir, mz = f.vertical ? f.dir : side;
      const m = Math.hypot(mx, mz) || 1; f.x += (mx / m) * S.walk * dt; f.z += (mz / m) * S.walk * dt; turnTo(f, Math.atan2(mx, mz), 8 * dt);
      if (collide(w, f, 0.35, true).hit && (w.tick + f.id) % 90 === 0) f.dir *= -1;
      if (isWater(f.x, f.z)) { f.x = f.px; f.z = f.pz; f.dir *= -1; }
    }
    if ((f.mood === 'film' || f.mood === 'cheer') && d < S.fanRange) fans++;
  }
  w.fans = fans;
  if (fans && w.comboT > 0 && !w.players.some((q) => q.hero === 'freight')) w.meter = Math.min(100, w.meter + Math.min(6, fans) * S.fanMeter * (w.sky === 'festival' ? T.sky.fans : 1) * dt);
}

/** Neighborhood Watch: the crowd throws its lunch. */
function lob(w: World, f: Folk) {
  const e = w.enemies.filter((q) => q.state !== 'down' && Math.hypot(q.x - f.x, q.z - f.z) < 20).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
  if (!e) return;
  const d = Math.hypot(e.x - f.x, e.z - f.z), t = Math.max(0.35, d / 20), y = f.y + 1.6;
  f.cd = 1.6 + nextRandom(w); f.mood = 'film'; f.t = Math.max(f.t, 2);
  w.shots.push({ id: w.nextId++, kind: 'tomato', x: f.x, y, z: f.z, px: f.x, py: y, pz: f.z, vx: (e.x - f.x) / t, vz: (e.z - f.z) / t, vy: (e.y + 1 - y) / t + 9 * t, dmg: 17, t: 0, by: -1 });
}

/** A driver scrambles out of a car that has just been picked up or knocked flying. */
export function bail(w: World, x: number, z: number) {
  const f = w.folk.filter((q) => q.y < -20 || w.players.every((p) => Math.hypot(q.x - p.x, q.z - p.z) > 26))[0];
  if (!f) return;
  f.x = f.px = x + 2; f.z = f.pz = z + 1; f.y = f.py = 0.4; f.vy = 7; away(f, x, z); set(f, 'flee', 1);
  emit(w, 'bail', f.x, 2, f.z);
}

/** Between jobs a pickpocket sometimes makes a run for it. */
export function stepBag(w: World, dt: number, spawn: (x: number, z: number) => void) {
  const p = w.players[Math.floor(w.time / 40) % w.players.length];
  for (const e of w.enemies) if (e.bag && e.state !== 'down' && w.players.every((q) => Math.hypot(e.x - q.x, e.z - q.z) > 95)) { e.state = 'down'; e.t = 9; }
  if (w.phase !== 'city' || w.enemies.some((e) => e.bag) || w.crimes.some((c) => !c.wait && c.after <= 0) || (w.bagT -= dt) > 0) return;
  const f = w.folk.find((q) => q.y >= 0 && q.y < 1 && Math.hypot(q.x - p.x, q.z - p.z) > 16 && Math.hypot(q.x - p.x, q.z - p.z) < 45);
  if (!f) return;
  w.bagT = range(w, 28, 50); set(f, 'angry', 5);
  spawn(f.x, f.z); emit(w, 'hey', f.x, 2, f.z, 1, 'My bag!');
}
