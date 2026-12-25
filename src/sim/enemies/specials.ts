import { T } from '../../config/tuning';
import { floorAt } from '../collision';
import { emit, hurtPlayer } from '../combat';
import { raycast } from '../collision';
import { layMine } from '../mines';
import { progress } from '../modes';
import { turnTo } from '../heroes/shared';
import { nextRandom } from '../rng';
import type { Enemy, Player, World } from '../types';
import { warning } from '../wanted';
import { spawnEnemy } from './levy';

function nearest(w: World, e: Enemy) {
  let hero: Player | null = null, d = Infinity;
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0) continue;
    const q = Math.hypot(p.x - e.x, p.z - e.z);
    if (q < d) { d = q; hero = p; }
  }
  return { hero, d };
}
const glide = (e: Enemy, x: number, z: number, k: number) => { e.vx += (x - e.vx) * Math.min(1, k); e.vz += (z - e.vz) * Math.min(1, k); };

function lob(w: World, e: Enemy, hero: Player, dmg: number, spread = 0, v = 21) {
  const a = Math.atan2(hero.x - e.x, hero.z - e.z) + spread, d = Math.hypot(hero.x - e.x, hero.z - e.z), tt = Math.max(0.15, d / v), y = e.y + 1.5;
  w.shots.push({ id: w.nextId++, kind: 'clamp', x: e.x, y, z: e.z, px: e.x, py: y, pz: e.z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: (hero.y + 1 - y) / tt + 7 * tt, dmg, t: 0, by: e.id });
}

function shockAround(w: World, e: Enemy, r: number, dmg: number) {
  dmg *= e.rate;
  emit(w, 'shock', e.x, e.y + 0.3, e.z, r);
  for (const p of w.players) { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < r && p.y < e.y + 2) hurtPlayer(w, p, dmg, (p.x - e.x) / (d + 0.1), (p.z - e.z) / (d + 0.1), 18); }
}

/** Shared by chargers and lieutenants: a telegraphed straight-line rush. */
function rush(w: World, e: Enemy, speed: number, time: number) {
  e.vx = e.dx * speed; e.vz = e.dz * speed;
  e.facing = Math.atan2(e.dx, e.dz);
  for (const p of w.players) if (Math.hypot(p.x - e.x, p.z - e.z) < T.enemies[e.kind].r + 1.1 && Math.abs(p.y - e.y) < 2.4) hurtPlayer(w, p, T.enemies[e.kind].dmg * e.rate, e.dx, e.dz, 26);
  if (walled(w, e)) return;
  if (e.t > time) { e.state = 'recover'; e.t = 0; }
}
/** A drafted wall stops anybody mid-rush. */
function walled(w: World, e: Enemy): boolean {
  const b = w.builds.find((q) => q.kind === 'wall' && Math.hypot(q.x + e.dx - e.x, q.z + e.dz - e.z) < 2.6 && e.y - q.y < 4); if (!b) return false;
  b.hp = 0; e.state = 'stun'; e.t = 0; e.vx = e.vz = 0; emit(w, 'crash', e.x, e.y + 1, e.z, 0);
  return true;
}

export function thinkSpecial(w: World, e: Enemy, dt: number) {
  const { hero, d } = nearest(w, e), spec = T.enemies[e.kind];
  const awake = hero && (e.mad || d < (w.sky === 'night' ? 26 * T.sky.sight : 26) || w.boss);
  if (!hero || !awake) { glide(e, 0, 0, 4 * dt); if (e.kind === 'drone') hover(w, e, dt, 5); return; }
  const ux = (hero.x - e.x) / (d + 0.01), uz = (hero.z - e.z) / (d + 0.01);
  if (e.state !== 'charge') turnTo(e, Math.atan2(ux, uz), 8 * dt);

  if (e.kind === 'drone') {
    hover(w, e, dt, 5 + Math.sin(w.time * 1.7 + e.id) * 0.7 + Math.max(0, hero.y - 2) * 0.7);
    const want = d > 11 ? 1 : d < 7 ? -1 : 0, side = e.id % 2 ? 0.6 : -0.6;
    glide(e, (ux * want + uz * side) * spec.speed, (uz * want - ux * side) * spec.speed, 3 * dt);
    if (e.state === 'windup') { if (e.t > 0.55 * warning(w)) { lob(w, e, hero, spec.dmg, 0, 25); e.state = 'chase'; e.t = 0; emit(w, 'shoot', e.x, e.y, e.z); } }
    else if (e.t > 2.4 && d < spec.range) { e.state = 'windup'; e.t = 0; }
    return;
  }
  if (e.kind === 'clerk') { // keeps the crew protected and keeps away from you
    const flee = d < 13 ? 1 : 0, mate = w.enemies.find((o) => o !== e && o.crime === e.crime && o.state !== 'down' && o.kind !== 'clerk');
    let x = -ux * flee * 1.4, z = -uz * flee * 1.4;
    if (mate) { const mx = mate.x - e.x, mz = mate.z - e.z, m = Math.hypot(mx, mz); if (m > 6) { x += mx / m; z += mz / m; } }
    const m = Math.hypot(x, z); glide(e, m > 0.1 ? (x / m) * spec.speed : 0, m > 0.1 ? (z / m) * spec.speed : 0, 6 * dt);
    return;
  }
  if (e.kind === 'collector') { collect(w, e, hero, d, ux, uz, dt); return; }
  if (e.kind === 'repo') { winch(w, e, hero, d, ux, uz, dt); return; }
  if (e.kind === 'coner') { // keeps circling, and keeps leaving presents
    const want = d > 15 ? 1 : d < 8 ? -1 : 0, side = e.id % 2 ? 0.9 : -0.9, x = ux * want + uz * side, z = uz * want - ux * side, m = Math.hypot(x, z) || 1;
    glide(e, (x / m) * spec.speed, (z / m) * spec.speed, 5 * dt);
    if (e.t > 2.3 && d < 24 && e.ground) { e.t = nextRandom(w) * 0.6; layMine(w, e.x, e.z); emit(w, 'build', e.x, 0.6, e.z, 0, 'cone'); }
    return;
  }
  if (e.kind === 'charger') {
    if (e.state === 'windup') { glide(e, 0, 0, 9 * dt); e.dx = Math.sin(e.facing); e.dz = Math.cos(e.facing); if (e.t > 0.85 * warning(w)) { e.state = 'charge'; e.t = 0; emit(w, 'boost', e.x, e.y + 1, e.z, e.facing); } }
    else if (e.state === 'charge') rush(w, e, 27, 0.95);
    else if (e.state === 'recover') { glide(e, 0, 0, 5 * dt); if (e.t > 1) { e.state = 'chase'; e.t = 0; } }
    else { const go = d > 9 ? 1 : d < 6 ? -0.7 : 0; glide(e, ux * go * spec.speed, uz * go * spec.speed, 6 * dt); if (e.t > 1 && d < spec.range && Math.abs(hero.y - e.y) < 5) { e.state = 'windup'; e.t = 0; } }
    return;
  }

  // Lieutenants. 0: Big Fine, a wrecking ball. 1: Lady Late Fee, who never stands still. 3: Surge Price, who gets worse the longer you leave them alone.
  if (e.variant === 3) e.rate = Math.min(2, e.rate + 0.055 * dt);
  const angry = e.hp < e.max * 0.5;
  if (e.state === 'windup') {
    glide(e, 0, 0, 9 * dt);
    e.dx = Math.sin(e.facing); e.dz = Math.cos(e.facing);
    if (e.t < (angry ? 0.55 : 0.75) * warning(w)) return;
    e.t = 0; e.state = 'recover';
    const m = e.next;
    e.next = (e.next + 1) % 4;
    if (e.variant === 2) { // the Adjuster: closes in, stamps, throws paperwork, calls for a shield
      if (m === 0) { e.state = 'charge'; emit(w, 'boost', e.x, e.y + 1, e.z, e.facing); }
      else if (m === 1) { for (const s of [-0.36, -0.12, 0.12, 0.36]) lob(w, e, hero, 11, s, 25); emit(w, 'throw', e.x, e.y + 1.6, e.z); }
      else if (m === 2) shockAround(w, e, 6.5, 18);
      else summon(w, e, progress(w) > 4 ? 'barrier' : 'attendant', 1);
    } else if (e.variant === 3) { // cones, a rush through them, a shock, and somebody with a winch
      if (m === 0) for (let k = 0; k < 5; k++) { const a = k * 1.257 + e.facing; layMine(w, hero.x + Math.sin(a) * 5, hero.z + Math.cos(a) * 5); }
      else if (m === 1) { e.state = 'charge'; emit(w, 'boost', e.x, e.y + 1, e.z, e.facing); }
      else if (m === 2) { shockAround(w, e, 6 + e.rate * 1.5, 15); emit(w, 'surge', e.x, e.y + 2, e.z); }
      else summon(w, e, angry ? 'repo' : 'coner', 1);
    } else if (e.variant === 0) {
      if (m % 2 === 0) { e.state = 'charge'; emit(w, 'boost', e.x, e.y + 1, e.z, e.facing); }
      else if (m === 1) shockAround(w, e, 7.5, spec.dmg);
      else { summon(w, e, angry ? 'barrier' : 'attendant', 2); shockAround(w, e, 5, 10); }
    } else if (m === 3) { summon(w, e, 'drone', 2); if (angry) summon(w, e, 'clerk', 1); }
    else {
      for (const s of angry ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.28, 0, 0.28]) lob(w, e, hero, 13, s, 26);
      emit(w, 'throw', e.x, e.y + 1.6, e.z);
      if (m === 1) { e.state = 'charge'; const s = nextRandom(w) < 0.5 ? 1 : -1; e.dx = uz * s; e.dz = -ux * s; }
    }
  } else if (e.state === 'charge') rush(w, e, e.variant === 1 ? 24 : 30, e.variant ? 0.45 : 0.85);
  else if (e.state === 'recover') { glide(e, 0, 0, 5 * dt); if (e.t > (angry ? 0.55 : 0.95)) { e.state = 'chase'; e.t = 0; } }
  else {
    const near = e.variant === 1 ? 10 : 5, go = d > near ? 1 : e.variant === 1 && d < 7 ? -1 : 0, side = e.variant ? Math.sin(w.time * 0.8) * 0.8 : 0;
    glide(e, (ux * go + uz * side) * spec.speed, (uz * go - ux * side) * spec.speed, 6 * dt);
    if (e.t > (angry ? 0.5 : 0.9) && d < spec.range + 6) { e.state = 'windup'; e.t = 0; }
  }
}

/** Repo crooks point a winch, hold still for a beat, then reel in whoever is on the line. Flying does not help. */
function winch(w: World, e: Enemy, hero: Player, d: number, ux: number, uz: number, dt: number) {
  const spec = T.enemies.repo, oy = e.y + 1.4;
  if (e.state === 'windup') {
    glide(e, 0, 0, 9 * dt);
    if (e.t < 0.6 * warning(w)) { const y = hero.y + 1 - oy, l = Math.hypot(d, y) || 1; e.dx = (hero.x - e.x) / l; e.dy = y / l; e.dz = (hero.z - e.z) / l; } // after this the line is fixed: get off it
    if (e.t < 0.95 * warning(w)) return;
    e.state = 'recover'; e.t = 0;
    const far = raycast(w, e.x, oy, e.z, e.dx, e.dy, e.dz, spec.range + 4);
    emit(w, 'hook', e.x, oy, e.z, far, `${(e.x + e.dx * far).toFixed(1)},${(oy + e.dy * far).toFixed(1)},${(e.z + e.dz * far).toFixed(1)}`);
    for (const p of w.players) {
      const s = (p.x - e.x) * e.dx + (p.y + 1 - oy) * e.dy + (p.z - e.z) * e.dz;
      if (s < 0 || s > far + 0.5 || p.invuln > 0 || p.ko > 0 || p.rider >= 0 || Math.hypot(p.x - e.x - e.dx * s, p.y + 1 - oy - e.dy * s, p.z - e.z - e.dz * s) > 1.5) continue;
      hurtPlayer(w, p, spec.dmg, 0, 0, 0);
      const v = p.hero === 'freight' ? 8 : 34; p.vx = -e.dx * v; p.vz = -e.dz * v; p.vy = -e.dy * v + 4; p.ground = false; p.wall = false;
    }
    return;
  }
  if (e.state === 'recover') { glide(e, 0, 0, 5 * dt); if (e.t > 1.6) { e.state = 'chase'; e.t = 0; } return; }
  const go = d > 17 ? 1 : d < 8 ? -0.8 : 0; glide(e, ux * go * spec.speed, uz * go * spec.speed, 6 * dt);
  if (e.t > 1.2 && Math.hypot(d, hero.y - e.y) < spec.range) { e.state = 'windup'; e.t = 0; }
}

/**
 * A Collector follows you anywhere: over roofs, over water, and faster the further you get. Then it hangs still, picks a line and
 * dives down it. Step off the line, and it has to catch its breath within easy reach.
 */
function collect(w: World, e: Enemy, hero: Player, d: number, ux: number, uz: number, dt: number) {
  const C = T.collector, spec = T.enemies.collector;
  if (e.state === 'windup') {
    glide(e, 0, 0, 7 * dt); e.vy *= Math.exp(-7 * dt);
    if (e.t < C.lock * warning(w)) { const lead = 0.22, x = hero.x + hero.vx * lead - e.x, y = hero.y + hero.vy * lead * 0.5 - e.y, z = hero.z + hero.vz * lead - e.z, l = Math.hypot(x, y, z) || 1; e.dx = x / l; e.dy = y / l; e.dz = z / l; }
    if (e.t < C.warn * warning(w)) return;
    e.state = 'charge'; e.t = 0; emit(w, 'boost', e.x, e.y + 1, e.z, Math.atan2(e.dx, e.dz)); return;
  }
  if (e.state === 'charge') {
    e.vx = e.dx * C.dive; e.vy = e.dy * C.dive; e.vz = e.dz * C.dive; e.facing = Math.atan2(e.dx, e.dz);
    for (const p of w.players) if (Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) < 2.1) { hurtPlayer(w, p, spec.dmg * (e.elite ? 1.4 : 1), e.dx, e.dz, 20); e.state = 'recover'; e.t = 0; }
    if (!walled(w, e) && e.t > C.time) { e.state = 'recover'; e.t = 0; }
    return;
  }
  if (e.state === 'recover') { glide(e, 0, 0, 5 * dt); e.vy += ((hero.y + 0.6 - e.y) * 1.2 - e.vy) * Math.min(1, 4 * dt); if (e.t > C.rest) { e.state = 'chase'; e.t = 0; } return; }
  // Over whatever stands in the way, looking a little further ahead the faster it goes.
  const roof = Math.max(...[2, 6, 11].map((s) => (s < d + 2 ? floorAt(w, e.x + ux * s, e.z + uz * s, 200) : 0))), y = d < 9 && roof > hero.y + 5 ? hero.y + 4 : Math.max(hero.y + 4, roof + 2);
  const blocked = roof + 1 > e.y && d > 9, speed = blocked ? 4 : Math.min(C.fast, spec.speed + Math.max(0, d - 12) * 0.8), side = d < 13 ? (e.id % 2 ? 0.7 : -0.7) : 0, go = d > 9 ? 1 : d < 6 ? -0.7 : 0;
  glide(e, (ux * go + uz * side) * speed, (uz * go - ux * side) * speed, 4 * dt);
  e.vy += (Math.max(-22, Math.min(24, (y - e.y) * 3)) - e.vy) * Math.min(1, 6 * dt);
  if (e.t > 1.1 && Math.hypot(d, hero.y - e.y) < spec.range && hero.ko <= 0) { e.state = 'windup'; e.t = 0; }
}

function hover(w: World, e: Enemy, dt: number, h: number) {
  const y = floorAt(w, e.x, e.z, e.y) + h;
  e.vy += ((y - e.y) * 3 - e.vy) * Math.min(1, 4 * dt);
}

function summon(w: World, e: Enemy, kind: Enemy['kind'], n: number) {
  if (w.enemies.filter((o) => o.state !== 'down').length > 8) return;
  for (let k = 0; k < n; k++) { const o = spawnEnemy(w, kind, e.x + (k * 2 - n + 1) * 2.5, e.z + 2, e.crime, kind === 'drone' ? 9 : 7); o.mad = true; }
  emit(w, 'backup', e.x, e.y + 3, e.z);
}
