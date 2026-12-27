import { T } from '../../config/tuning';
import { isMolten, isOpen, isWater, rideAt } from '../city';
import { collide, floorAt } from '../collision';
import { emit, hurtEnemy, hurtPlayer, knockout, strike, warded } from '../combat';
import { nearestHero } from '../who';
import { gravity } from '../conditions';
import { again, progress } from '../modes';
import { wallAt, wound } from '../ruin';
import { rule } from '../surcharge';
import { stars, warning } from '../wanted';
import { thinkSpecial } from './specials';
import { turnTo } from '../heroes/shared';
import { nextRandom } from '../rng';
import type { Enemy, EnemyKind, World } from '../types';

export function spawnEnemy(w: World, kind: EnemyKind, x: number, z: number, crime: number, y = 0): Enemy {
  const tough = rule(w, 'patrols') > 0, hot = Math.max(0, stars(w) - 1), far = progress(w), elite = (far >= 3 || tough || hot > 0) && kind !== 'lieutenant' && nextRandom(w) < 0.08 + w.act * 0.08 + w.bout.round * T.endless.elites + (tough ? 0.14 : 0) + hot * T.wanted.elites;
  const hp = T.enemies[kind].hp * (w.players.length > 1 ? T.duo.hp : 1) * (1 + far * 0.05 + rule(w, 'skin') * T.surcharge.hp) * again(w, T.endless.hp) * (elite ? 1.8 : 1);
  const e: Enemy = {
    id: w.nextId++, kind, x, y, z, px: x, py: y, pz: z, vx: 0, vy: 0, vz: 0, hp, max: hp,
    facing: nextRandom(w) * 6.28, state: 'chase', t: nextRandom(w), crime, hurt: 0, mad: false, ground: true, elite, ward: false, variant: 0, next: 0, dx: 0, dz: 1, dy: 0, rate: 1, team: 0, bag: false,
  };
  w.enemies.push(e);
  return e;
}

export function stepEnemies(w: World, dt: number) {
  if (w.tick % 6 === 0) for (const e of w.enemies) e.ward = warded(w, e);
  for (const e of w.enemies) stepEnemy(w, e, dt);
  w.enemies = w.enemies.filter((e) => !(e.state === 'down' && e.t > 1.6) && e.y > -5);
}

function stepEnemy(w: World, e: Enemy, dt: number) {
  const spec = T.enemies[e.kind];
  e.t += dt; e.hurt -= dt;
  if (e.state === 'held') return;

  const special = e.kind === 'drone' || e.kind === 'charger' || e.kind === 'clerk' || e.kind === 'repo' || e.kind === 'coner' || e.kind === 'collector' || e.kind === 'lieutenant';
  if (special && e.state !== 'down' && e.state !== 'stun' && e.state !== 'flung') thinkSpecial(w, e, dt);
  else if (e.state === 'chase' || e.state === 'windup' || e.state === 'recover') think(w, e, dt);
  else if (e.ground) { const k = Math.exp(-6 * dt); e.vx *= k; e.vz *= k; }
  if (e.state === 'stun' && e.t > (e.kind === 'charger' ? 2.4 : 0.75) && (e.ground || e.kind === 'drone')) { e.state = 'chase'; e.t = 0; }

  // Drones fly until they are beaten. A Collector's jet pack also cuts out whenever it takes a proper hit.
  if (e.state === 'down' || (e.kind !== 'drone' && (e.kind !== 'collector' || e.state === 'stun' || e.state === 'flung'))) e.vy -= gravity(w) * dt;
  e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
  const flungSpeed = Math.hypot(e.vx, e.vz);
  const c = collide(w, e, spec.r);
  if (c.hit) {
    if (e.state === 'charge' && e.vx * c.nx + e.vz * c.nz < 0) { // ran itself into a wall: this is your opening
      e.state = 'stun'; e.t = 0; e.vx = c.nx * 5; e.vz = c.nz * 5; e.hp -= e.kind === 'lieutenant' ? 0 : 20;
      emit(w, 'crash', e.x, e.y + 1, e.z, 0);
    } else if (e.state === 'flung' || (e.state === 'stun' && flungSpeed > 16)) {
      e.hp -= 14; e.hurt = 0.15; emit(w, 'hit', e.x, e.y + 1, e.z, 14);
      if (e.hp <= 0 || e.state === 'flung') { e.state = 'down'; e.t = 0; knockout(w, e); }
      const b = wallAt(w, e.x - c.nx * (spec.r + 0.3), e.y + 0.5, e.z - c.nz * (spec.r + 0.3)); if (b >= 0) wound(w, b, T.ruin.crook, 'throw', nearestHero(w, e), e.x - c.nx * spec.r, e.y + 1, e.z - c.nz * spec.r);
      e.vx = c.nx * 6; e.vz = c.nz * 6;
    } else { const into = e.vx * c.nx + e.vz * c.nz; if (into < 0) { e.vx -= into * c.nx; e.vz -= into * c.nz; } }
  }
  if (e.state === 'flung') {
    // A thrown crook bowls over the rest of the crew.
    if (strike(w, null, e.x, e.y, e.z, 1.3, 26, 14, null, [e.id])) { e.vx *= 0.6; e.vz *= 0.6; }
  }
  const f = floorAt(w, e.x, e.z, e.y + 0.3, spec.r);
  if (e.y <= f) {
    if (f === 0 && isWater(e.x, e.z)) {
      if (e.kind === 'lieutenant') { e.x = e.px; e.z = e.pz; e.vx *= -0.5; e.vz *= -0.5; e.y = 0; e.vy = 0; return; }
      if (e.state !== 'down') knockout(w, e);
      emit(w, 'splash', e.x, 0, e.z);
      e.state = 'down'; e.t = 99; e.y = -9;
      return;
    }
    e.y = f;
    if (e.vy < -8 && (e.state === 'down' || e.state === 'stun')) e.vy *= -0.3; else e.vy = 0;
    if (e.state === 'flung' && e.t > 0.15) { e.state = 'down'; e.t = 0; knockout(w, e); }
    e.ground = true;
  } else e.ground = e.y - f < 0.05;
}

function think(w: World, e: Enemy, dt: number) {
  const spec = T.enemies[e.kind];
  if (e.bag) { scarper(w, e, dt); return; }
  let tx = e.x, tz = e.z, ty = 0, d = Infinity, hero = null, foe: Enemy | null = null;
  const sight = w.dark > 0 ? 9 : w.sky === 'night' ? 17 * T.sky.sight : 17; // nobody sees far in a blackout
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0) continue;
    const q = Math.hypot(p.x - e.x, p.z - e.z);
    if (q < d && ((e.mad && w.dark <= 0) || q < sight || w.boss)) { d = q; tx = p.x; tz = p.z; ty = p.y; hero = p; }
  }
  if (e.kind !== 'booter' && w.enemies.some((o) => o.team)) for (const o of w.enemies) { // two gangs, one street
    if (o.team === e.team || o.state === 'down' || o.state === 'held' || o.kind === 'drone' || o.bag) continue;
    const q = Math.hypot(o.x - e.x, o.z - e.z);
    if (q < d * 0.8 && q < 20) { d = q; tx = o.x; tz = o.z; ty = o.y; foe = o; hero = null; }
  }
  if (!hero && !foe) { // no hero in sight: lean on the nearest citizen
    for (const c of w.civs) {
      if (c.safe) continue;
      const q = Math.hypot(c.x - e.x, c.z - e.z);
      if (q < d && (c.crime === e.crime || q < 30)) { d = q; tx = c.x; tz = c.z; } // walking across town to somebody else's job would leave this one without an end
    }
  }
  if (d === Infinity) { e.vx *= 0.9; e.vz *= 0.9; return; }
  const ux = (tx - e.x) / (d + 0.001), uz = (tz - e.z) / (d + 0.001);
  // Barriers are slow to turn, which is how a fast hero gets behind them.
  turnTo(e, Math.atan2(ux, uz), (e.kind === 'barrier' ? 2.2 : 9) * dt);

  if (e.state === 'windup') {
    e.vx *= 0.8; e.vz *= 0.8;
    if (e.t < (e.kind === 'bruiser' ? 0.75 : e.kind === 'barrier' ? 0.6 : 0.5) * warning(w)) return;
    e.state = 'recover'; e.t = 0;
    if (!hero && !foe) return;
    if (hero && (e.kind === 'booter' || e.next === 9)) {
      e.next = 0;
      const v = 21, tt = d / v;
      w.shots.push({
        id: w.nextId++, kind: 'clamp', x: e.x + ux, y: e.y + 1.6, z: e.z + uz, px: e.x, py: e.y + 1.6, pz: e.z,
        vx: ux * v, vz: uz * v, vy: (ty + 1 - e.y - 1.6) / tt + 7 * tt, dmg: e.kind === 'booter' ? spec.dmg : 8, t: 0, by: e.id,
      });
      emit(w, 'throw', e.x, e.y + 1.6, e.z);
    } else {
      const s = Math.sin(e.facing), c = Math.cos(e.facing);
      for (const p of w.players) {
        const dx = p.x - e.x, dz = p.z - e.z, q = Math.hypot(dx, dz);
        if (q < spec.range + 0.9 && dx * s + dz * c > 0 && Math.abs(p.y - e.y) < 2) hurtPlayer(w, p, spec.dmg * (e.elite ? 1.4 : 1), s, c, e.kind === 'bruiser' ? 24 : e.kind === 'barrier' ? 16 : 9);
      }
      for (const o of w.enemies) if (o.team !== e.team && o.state !== 'down' && o.state !== 'held') {
        const dx = o.x - e.x, dz = o.z - e.z;
        if (Math.hypot(dx, dz) < spec.range + 1 && dx * s + dz * c > 0) { hurtEnemy(w, o, spec.dmg * 1.7, s, c, 12); emit(w, 'hit', o.x, o.y + 1, o.z, 10); }
      }
      emit(w, 'swing', e.x + s, e.y + 1.2, e.z + c);
    }
    return;
  }
  if (e.state === 'recover') {
    e.vx *= 0.85; e.vz *= 0.85;
    if (e.t > (e.kind === 'booter' ? 1.5 : 0.8) * warning(w)) { e.state = 'chase'; e.t = 0; }
    return;
  }

  const stop = hero || foe ? spec.range * 0.85 : 2;
  let mx = 0, mz = 0;
  if (d > stop) { mx = ux; mz = uz; }
  else if (e.kind === 'booter' && hero && d < 6) { mx = -ux; mz = -uz; }
  for (const o of w.enemies) { // keep a little elbow room
    if (o === e || o.state === 'down') continue;
    const dx = e.x - o.x, dz = e.z - o.z, q = dx * dx + dz * dz;
    if (q < 3.2 && q > 0.001) { mx += dx / q; mz += dz / q; }
  }
  const m = Math.hypot(mx, mz), s = m > 1 ? spec.speed / m : spec.speed, k = Math.min(1, 10 * dt);
  if ((isWater(e.x + mx * 1.5, e.z + mz * 1.5) || isMolten(e.x + mx * 1.5, e.z + mz * 1.5) || rideAt(e.x + mx * 1.5, e.z + mz * 1.5)) && e.y < 0.5) { mx = 0; mz = 0; }
  e.vx += (mx * s - e.vx) * k; e.vz += (mz * s - e.vz) * k;
  // Out of reach overhead? Then things get thrown.
  if (hero && e.kind !== 'booter' && ty - e.y > 3.4 && d < 22 && e.t > 2.6) { e.next = 9; e.state = 'windup'; e.t = 0; return; }
  if ((hero || foe) && d <= spec.range && Math.abs(ty - e.y) < (e.kind === 'booter' ? 20 : 2.2) && e.t > 0.35) { e.state = 'windup'; e.t = 0; }
}

/** A pickpocket runs for the clearest way out, and only stops when somebody stops them. */
function scarper(w: World, e: Enemy, dt: number) {
  const p = nearestHero(w, e), speed = 12.5;
  if (e.next <= 0) {
    e.next = 0.35;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 1;
    let best = -Infinity;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4, x = Math.sin(a), z = Math.cos(a);
      let free = 0; while (free < 5 && isOpen(e.x + x * (free + 1) * 2.4, e.z + z * (free + 1) * 2.4, 0.7)) free++;
      const s = free * 1.2 + ((x * dx + z * dz) / d) * (d < 24 ? 4 : 1.5) + (x * e.dx + z * e.dz) * 1.6;
      if (free && s > best) { best = s; e.dx = x; e.dz = z; }
    }
  }
  e.next -= dt;
  const k = Math.min(1, 7 * dt); e.vx += (e.dx * speed - e.vx) * k; e.vz += (e.dz * speed - e.vz) * k;
  turnTo(e, Math.atan2(e.vx, e.vz), 12 * dt);
}
