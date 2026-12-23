import { T } from '../config/tuning';
import { stepBoss, startBoss } from './boss';
import { GLOVE_SPOTS, isWater } from './city';
import { collide, floorAt, TRAM } from './collision';
import { emit, strike } from './combat';
import { stepCrimes } from './crimes/crimes';
import { stepEnemies } from './enemies/levy';
import { draft, findGlove, stepBuilds, stepShots } from './glove';
import { stepFreight } from './heroes/freightTrain';
import { endMerge, tryMerge } from './heroes/merge';
import { stepQuickstep } from './heroes/quickstep';
import { speedOf } from './heroes/shared';
import { dropHeld, slamLand, stepTonnage } from './heroes/tonnage';
import { nextRandom } from './rng';
import { Btn, NO_INPUT, type InputFrame, type Player, type Prop, type PropKind, type World } from './types';

export const PROP = {
  car: { r: 1.7, dmg: 62, area: 4.4 }, crate: { r: 0.9, dmg: 30, area: 1.6 },
  barrel: { r: 0.8, dmg: 38, area: 4.2 }, cone: { r: 0.5, dmg: 14, area: 1.2 },
};

function makePlayer(w: World, slot: number): Player {
  const x = slot * 3, z = -30;
  return {
    id: w.nextId++, slot, x, y: 0, z, px: x, py: 0, pz: z, vx: 0, vy: 0, vz: 0,
    hero: slot % 2 ? 'tonnage' : 'quickstep', base: slot % 2 ? 'tonnage' : 'quickstep',
    facing: 0, aimX: 0, aimZ: 0, hp: T.playerHp, hurtT: 99, invuln: 0, ko: 0, ground: true, flying: false, wall: false, wallSpeed: 0,
    safeX: x, safeZ: z, prev: 0, atkT: 0, atkCd: 0, chain: 0, chainT: 0, dashY: 0, keepSpeed: 0, spT: 0, spCd: 0, slam: 0, slamY: 0,
    hits: [], ramT: 0, held: -1, swapCd: 0, mergeT: 0, fuseT: 0, rider: -1, glove: false, ink: 0, bp: 0, gloveCd: 0,
  };
}

function addProps(w: World) {
  const add = (kind: PropKind, x: number, z: number, angle = 0) => w.props.push({
    id: w.nextId++, kind, x, y: 0, z, px: x, py: 0, pz: z, vx: 0, vy: 0, vz: 0, angle, color: Math.floor(nextRandom(w) * 5),
    state: 'rest', hp: 2, by: -1, homeX: x, homeZ: z, homeA: angle,
  });
  // Parked along the kerbs, clear of junctions and the tram line.
  for (const rx of [-51, -17, 17, 51]) for (const z of [-54, -44, -22, -12, 12, 22, 46, 56]) if (nextRandom(w) < 0.42) add('car', rx + (nextRandom(w) < 0.5 ? -3.8 : 3.8), z, 0);
  for (const rz of [-34, 34]) for (const x of [-72, -62, -38, -28, -5, 5, 28, 38, 62, 72]) if (nextRandom(w) < 0.4) add('car', x, rz + (nextRandom(w) < 0.5 ? -3.8 : 3.8), Math.PI / 2);
  for (const [x, z] of [[-58, -80], [-50, -88], [-20, -74.5], [-18, -74.5], [4, -84], [-4, -95], [46, -82], [54, -90], [70, -74.5], [92, -30], [92, 10]]) { add('crate', x, z, 0.3); add('barrel', x + 1.9, z - 0.8); }
  for (const [x, z] of [[-10, 8], [10, 8], [-10, 27], [10, 27], [-46, 4.2], [22, -4.2], [56, 4.2], [-22, -4.2]]) { add('cone', x, z); add('cone', x + 1.6, z); }
  for (const [x, z] of [[-8, 10], [8, 25], [25, -24], [100, -50], [100, 50]]) add('barrel', x, z);
}

export function createWorld(seed: number, players = 1): World {
  const w: World = {
    seed, rng: seed | 0, tick: 0, time: 0, nextId: 1, phase: 'city', players: [], enemies: [], props: [], builds: [], shots: [], civs: [],
    crimes: [], boss: null, gloveSpot: 0, gloveFound: false, score: 0, combo: 0, comboT: 0, bestCombo: 0,
    meter: 0, solved: 0, lost: 0, crimeT: T.crimes.firstDelay, bag: ['shakedown', 'van', 'tram'], bossT: 0, events: [],
  };
  w.gloveSpot = Math.floor(nextRandom(w) * GLOVE_SPOTS.length);
  for (let i = 0; i < players; i++) w.players.push(makePlayer(w, i));
  addProps(w);
  return w;
}

/** Advance the whole game by one fixed step. Same world plus same inputs always gives the same result. */
export function step(w: World, inputs: InputFrame[], dt = T.dt) {
  w.events = [];
  w.tick++; w.time += dt;
  for (const list of [w.players, w.enemies, w.props, w.shots]) for (const b of list) { b.px = b.x; b.py = b.y; b.pz = b.z; }
  for (const c of w.crimes) { c.px = c.x; c.pz = c.z; }
  if (w.boss) { w.boss.px = w.boss.x; w.boss.pz = w.boss.z; }

  w.players.forEach((p, n) => stepPlayer(w, p, inputs[n] ?? NO_INPUT, inputs, dt));
  for (const p of w.players) p.prev = (inputs[p.slot] ?? NO_INPUT).buttons;
  stepBuilds(w, dt);
  stepEnemies(w, dt);
  stepProps(w, dt);
  stepShots(w, dt);
  stepCrimes(w, dt);
  findGlove(w);
  if (w.phase === 'city' && w.solved >= T.crimes.toBoss) {
    w.bossT += dt;
    if (w.bossT > 5) startBoss(w);
  }
  stepBoss(w, dt);

  w.comboT -= dt;
  if (w.comboT <= 0) w.combo = 0;
}

function stepPlayer(w: World, p: Player, i: InputFrame, inputs: InputFrame[], dt: number) {
  const pressed = i.buttons & ~p.prev;
  p.atkCd -= dt; p.spCd -= dt; p.swapCd -= dt; p.mergeT -= dt; p.invuln -= dt; p.chainT -= dt; p.gloveCd -= dt; p.hurtT += dt;
  if (p.hero === 'tonnage') p.atkT = Math.max(0, p.atkT - dt);
  if (p.glove) p.ink = Math.min(T.glove.ink, p.ink + (p.ink < 0 ? T.glove.debtRegen : T.glove.regen) * dt);

  if (p.rider >= 0) { // riding along in a co-op merge
    const d = w.players.find((q) => q.id === p.rider)!;
    p.x = d.x; p.y = d.y; p.z = d.z; p.vx = d.vx; p.vy = d.vy; p.vz = d.vz;
    return;
  }
  if (p.ko > 0) {
    p.ko -= dt;
    dropHeld(w, p);
    if (p.hero === 'freight') endMerge(w, p);
    if (p.ko <= 0) {
      p.hp = T.playerHp; p.invuln = 2; p.x = p.safeX; p.z = p.safeZ; p.y = 0; p.vx = p.vy = p.vz = 0;
      p.flying = false; p.slam = 0; p.wall = false; p.atkT = 0; p.spT = 0;
    }
    return;
  }
  if (p.hurtT > T.regenDelay) p.hp = Math.min(T.playerHp, p.hp + T.regen * dt);

  if (i.blueprint >= 0 && i.blueprint < 4) p.bp = i.blueprint;
  if (pressed & Btn.NextBlueprint) p.bp = (p.bp + 1) % 4;
  if (pressed & Btn.Merge) tryMerge(w, p);
  if (pressed & Btn.Swap && p.hero !== 'freight' && p.swapCd <= 0) {
    dropHeld(w, p);
    p.hero = p.base = p.base === 'quickstep' ? 'tonnage' : 'quickstep';
    p.swapCd = 0.35; p.flying = false; p.wall = false; p.slam = 0; p.atkT = 0; p.spT = 0; p.spCd = Math.min(p.spCd, 1);
    emit(w, 'swap', p.x, p.y + 1, p.z, 0, p.hero);
  }

  p.aimX = i.ax; p.aimZ = i.az;
  // An overdrawn glove tugs the wearer's steering about until the ink recovers.
  let steer = i;
  if (p.ink < 0 && p.glove) {
    const a = Math.sin(w.time * 6) * 0.55 * (p.ink / T.glove.debtFloor), s = Math.sin(a), c = Math.cos(a);
    steer = { ...i, mx: i.mx * c + i.mz * s, mz: i.mz * c - i.mx * s };
  }

  if (p.hero === 'quickstep') stepQuickstep(w, p, steer, pressed, dt);
  else if (p.hero === 'tonnage') stepTonnage(w, p, steer, pressed, dt);
  else {
    p.fuseT -= dt;
    const mate = w.players.find((q) => q.rider === p.id);
    const gun = mate ? inputs[mate.slot] ?? NO_INPUT : i;
    stepFreight(w, p, steer, gun, pressed, mate ? gun.buttons & ~mate.prev : pressed, dt);
    if (p.fuseT <= 0) endMerge(w, p);
  }
  if (pressed & Btn.Glove) draft(w, p);
  movePlayer(w, p, steer, dt);
}

function movePlayer(w: World, p: Player, i: InputFrame, dt: number) {
  const r = p.hero === 'quickstep' ? 0.6 : p.hero === 'tonnage' ? 0.9 : 1.1;
  const speed = speedOf(p);
  if (p.wall) { p.vx = Math.sin(p.facing) * 6; p.vz = Math.cos(p.facing) * 6; }

  // Parked cars should not stop a sprint: hop over them.
  if (p.hero === 'quickstep' && p.ground && speed > T.quickstep.vaultMin && p.atkT <= 0) {
    for (const o of w.props) {
      if (o.kind !== 'car' || o.state !== 'rest') continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d < 4.2 && Math.abs(o.y - p.y) < 1 && dx * p.vx + dz * p.vz > d * speed * 0.6) { p.vy = 11; p.ground = false; break; }
    }
  }

  // Split long moves so nothing tunnels through a thin wall.
  const n = Math.max(1, Math.ceil((Math.max(speed, Math.abs(p.vy)) * dt) / 0.45)), h = dt / n;
  let touched = false;
  for (let k = 0; k < n; k++) {
    const y0 = p.y;
    p.x += p.vx * h; p.z += p.vz * h; p.y += p.vy * h;
    const c = collide(w, p, r);
    if (c.hit) {
      const into = -(p.vx * c.nx + p.vz * c.nz);
      const mag = Math.hypot(i.mx, i.mz), at = mag > 0.2 ? -(i.mx * c.nx + i.mz * c.nz) / mag : 0;
      if (p.hero === 'quickstep' && !p.wall && p.atkT <= 0 && into > T.quickstep.wallMin && at > 0.55 && c.top - p.y > 1.5 && c.top !== TRAM.top) { // the tram is for pushing, not climbing
        p.wall = true; p.wallSpeed = speed; p.facing = Math.atan2(-c.nx, -c.nz); p.ground = false; p.vy = speed * 0.8;
        emit(w, 'jump', p.x, p.y, p.z);
      }
      if (p.wall) touched = true;
      else if (into > 0) {
        if (p.hero === 'freight' && into > 15) { emit(w, 'crash', p.x, p.y + 1, p.z); p.vx += c.nx * into * 1.4; p.vz += c.nz * into * 1.4; p.atkT = 0; }
        else { p.vx += c.nx * into; p.vz += c.nz * into; }
      }
    }
    const f = floorAt(w, p.x, p.z, Math.max(p.y, y0) + 0.05, r);
    const snap = p.ground && p.vy <= 0 && !p.flying && p.y - f < 0.55 && p.y - f > 0; // hug slopes on the way down
    if (p.wall && p.vy > 0) p.ground = false; // climbing, so the ground no longer holds us
    else if (p.y <= f || snap) {
      if (p.slam === 1) { p.y = f; slamLand(w, p); }
      const climb = (f - y0) / h;
      p.y = f; p.flying = p.flying && p.vy > 0;
      p.vy = p.ground && climb > 2 && speed > 6 && f > 0 && f - y0 < 1 ? Math.min(20, climb * 0.95) : 0; // carry ramp speed into the launch
      if (p.vy > 0) p.vy -= T.gravity * h;
      p.wall = false; p.ground = true;
    } else if (p.y - f > 0.06) p.ground = false;
  }
  if (p.wall && !touched) { // cleared the top: roll the climb back into a run
    p.wall = false;
    const out = Math.max(9, p.wallSpeed * 0.55);
    p.vx = Math.sin(p.facing) * out; p.vz = Math.cos(p.facing) * out;
    p.vy = Math.min(p.vy, 5);
  }

  if (p.y <= 0.02 && isWater(p.x, p.z)) {
    const skim = (p.hero === 'quickstep' || p.hero === 'freight') && speedOf(p) > T.quickstep.waterMin;
    if (skim || p.flying) { if (w.tick % 5 === 0) emit(w, 'splash', p.x, 0, p.z, 0.4); }
    else {
      emit(w, 'splash', p.x, 0, p.z, 1);
      dropHeld(w, p);
      p.x = p.px = p.safeX; p.z = p.pz = p.safeZ; p.y = p.py = 0; p.vx = p.vy = p.vz = 0; p.slam = 0;
      p.invuln = 1; w.combo = 0;
    }
  } else if (p.ground && p.y < 0.1 && w.tick % 10 === 0) { p.safeX = p.x; p.safeZ = p.z; }
}

function smash(w: World, o: Prop, x: number, y: number, z: number) {
  const s = PROP[o.kind], by = w.players.find((p) => p.id === o.by) ?? null, v = Math.hypot(o.vx, o.vz) || 1;
  strike(w, by, x, y - 0.5, z, s.area, s.dmg, 16, o.kind === 'cone' ? { x: o.vx / v, z: o.vz / v } : null, null, 3);
  emit(w, 'crash', x, y + 0.5, z, o.kind === 'car' || o.kind === 'barrel' ? 1 : 0, o.kind);
  o.hp--;
  if (o.kind !== 'car') o.hp = 0;
}

function stepProps(w: World, dt: number) {
  for (const o of w.props) {
    if (o.state !== 'flying') continue;
    const spec = PROP[o.kind], towed = w.players.some((p) => p.id === o.by && p.spT > 0);
    o.vy -= T.gravity * dt;
    o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    o.angle += dt * 5;
    const c = collide(w, o, spec.r);
    const fast = Math.hypot(o.vx, o.vz) > 9;
    let hit = c.hit && fast;
    if (!hit && fast && !towed && o.by >= 0) hit = strike(w, null, o.x, o.y - 0.4, o.z, spec.r, 1, 4, null, null, 1.4) > 0;
    if (hit && !towed) {
      smash(w, o, o.x, o.y, o.z);
      if (o.hp > 0) { o.vx *= -0.25; o.vz *= -0.25; o.vy = 8; o.by = -1; }
    }
    const f = floorAt(w, o.x, o.z, o.y + 0.4, spec.r);
    if (o.y <= f) {
      if (f === 0 && isWater(o.x, o.z)) { emit(w, 'splash', o.x, 0, o.z, 1); o.hp = 0; continue; }
      o.y = f;
      if (o.kind === 'barrel' && !towed && o.vy < -12) { smash(w, o, o.x, o.y, o.z); continue; }
      o.vy = o.vy < -7 ? -o.vy * 0.35 : 0;
      o.vx *= 0.8; o.vz *= 0.8;
      if (Math.hypot(o.vx, o.vz) < 2 && o.vy === 0) { o.state = 'rest'; o.vx = o.vz = 0; o.angle = o.kind === 'car' ? Math.round(o.angle / 0.4) * 0.4 : 0; }
    }
  }
  for (const o of w.props) {
    if (o.hp > 0) continue;
    // Wrecked objects come back once nobody is around to see it.
    if (w.players.every((p) => Math.hypot(p.x - o.homeX, p.z - o.homeZ) > 50)) {
      o.hp = 2; o.state = 'rest'; o.x = o.px = o.homeX; o.z = o.pz = o.homeZ; o.y = o.py = 0; o.vx = o.vy = o.vz = 0; o.angle = o.homeA;
    } else { o.state = 'held'; o.y = -50; }
  }
}
