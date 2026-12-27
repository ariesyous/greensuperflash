import { T } from '../config/tuning';
import { areaOf } from './area';
import { stepBoss, startBoss } from './boss';
import { lose } from './bridge';
import { type Condition, conditionFor, gravity } from './conditions';
import { districtAt, FIXTURES, GLOVE_SPOTS, isMolten, isWater, HEDGE, OUTPOSTS, TRIALS } from './city';
import { collide, floorAt, TRAM } from './collision';
import { blast, dropTokens, emit, heal, hurtEnemy, hurtPlayer, over, strike } from './combat';
import { shuffled, stepCrimes } from './crimes/crimes';
import { spawnEnemy, stepEnemies } from './enemies/levy';
import { addFolk, bail, stepBag, stepFolk } from './folk';
import { draft, findGlove, launchPlanes, stepBuilds, stepShots } from './glove';
import { dodge } from './heroes/dodge';
import { stepFreight } from './heroes/freightTrain';
import { endMerge, tryMerge } from './heroes/merge';
import { stepPlumbline } from './heroes/plumbline';
import { stepQuickstep } from './heroes/quickstep';
import { speedOf } from './heroes/shared';
import { dropHeld, slamLand, stepTonnage } from './heroes/tonnage';
import { rivalSettled, stepRival } from './rival';
import { stepRuins } from './ruin';
import { chip, nearProperty, spoils, stepProperty } from './grip';
import { nearCargo, newCranes, stepBounce, stepCranes, stepMolten, stepRides, stepSprinklers } from './rigging';
import { stepGuns } from './guns';
import { HIGH_ROAD, ROADS_WX, ROADS_WZ } from './mainland';
import { stepMovers } from './movers';
import { nextRandom } from './rng';
import { stepMines } from './mines';
import { chain, hasJobs, livesFor, type Mode, newBout, stepMode } from './modes';
import { layPickups, layWest, roomFor, SHORT, stepStreet, TRAFFIC, TRAFFIC_WEST } from './street';
import { remember } from './memory';
import { stepStunts, stunt, threading } from './stunts';
import { rule, type Rules, tidyRules } from './surcharge';
import { stepSurprise } from './surprise';
import { isFree } from './turf';
import { provoke, stepWanted } from './wanted';
import { chooser, lv, openOffer, START_POOL, takeOffer } from './upgrades';
import { type BaseHero, type BossKind, BLUEPRINTS, Btn, HEROES, NO_INPUT, type InputFrame, type Player, type Prop, type PropKind, type World } from './types';

export const PROP = {
  car: { r: 1.7, dmg: 62, area: 4.4 }, crate: { r: 0.9, dmg: 30, area: 1.6 },
  barrel: { r: 0.8, dmg: 38, area: 4.2 }, cone: { r: 0.5, dmg: 14, area: 1.2 },
};

function makePlayer(w: World, slot: number, hero: BaseHero): Player {
  const x = slot * 3, z = -31;
  return {
    id: w.nextId++, slot, x, y: 0, z, px: x, py: 0, pz: z, vx: 0, vy: 0, vz: 0,
    hero, base: hero,
    facing: 0, aimX: 0, aimZ: 0, hp: T.playerHp, hurtT: 99, invuln: 0, ko: 0, ground: true, flying: false, wall: false, wallSpeed: 0,
    safeX: x, safeZ: z, prev: 0, atkT: 0, atkCd: 0, chain: 0, chainT: 0, keepSpeed: 0, move: 'dash', dodgeT: 0, dodgeCd: 0, focus: 0, echoT: 0, echoR: 0, spT: 0, spCd: 0, slam: 0, slamY: 0,
    hits: [], ramT: 0, held: -1, swapCd: 0, mergeT: 0, fuseT: 0, rider: -1, glove: false, ink: 0, bp: 0, gloveCd: 0, autoT: 4, wind: false,
    beam: false, bx: x, by: 1, bz: z, pen: 1, dry: false, tool: 0, lock: -1, buf: 0, hold: -1, pow: -1, climb: 0, mark: -1, hopped: false, run: { t: 0, x, z, downs: 0, wet: 0, cars: 0, carT: 0, seen: [], flew: false },
  };
}

const addProp = (w: World, kind: PropKind, x: number, z: number, angle = 0) => w.props.push({
  id: w.nextId++, kind, x, y: 0, z, px: x, py: 0, pz: z, vx: 0, vy: 0, vz: 0, angle, color: Math.floor(nextRandom(w) * 5),
  state: 'rest', hp: 2, by: -1, homeX: x, homeZ: z, homeA: angle, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0,
});
function setOff(w: World, t: { route: number }, dir: number) {
  const c = w.props[w.props.length - 1]; c.route = c.lane = t.route; c.dir = dir; c.state = 'drive'; c.driver = true;
}

/** Fill the mainland's streets, once somebody is on their way there. */
export function furnish(w: World) {
  const clear = (list: number[], v: number) => list.every((r) => Math.abs(r - v) > 8);
  for (const rx of [-450, -408, -368, -328, -288]) for (let z = -42; z < 116; z += 11) {
    const x = rx + (nextRandom(w) < 0.5 ? -3.8 : 3.8); if (clear(ROADS_WZ, z) && nextRandom(w) < 0.4 && roomFor(x, z - 2) && roomFor(x, z + 2)) addProp(w, 'car', x, z);
  }
  for (const rz of [-50, 78, 120]) for (let x = -484; x < -292; x += 11) {
    const z = rz + (nextRandom(w) < 0.5 ? -3.8 : 3.8); if (clear(ROADS_WX, x) && nextRandom(w) < 0.36 && roomFor(x - 2, z) && roomFor(x + 2, z)) addProp(w, 'car', x, z, Math.PI / 2);
  }
  for (let x = -320; x < -296; x += 6) for (const z of [HIGH_ROAD.z0 + 1, HIGH_ROAD.z1 + 6]) if (roomFor(x, z)) addProp(w, 'car', x, z); // a car park under the high road
  const extra = w.sky === 'barrels' ? T.sky.barrels : 0;
  for (let n = 0, tries = 0; n < 52 + extra && tries < 1200; tries++) {
    const x = -500 + nextRandom(w) * 236, z = -110 + nextRandom(w) * 240, k = n < extra ? 0.5 : nextRandom(w);
    if (!roomFor(x, z) || Math.abs(z - 34) < 4) continue;
    addProp(w, k < 0.4 ? 'crate' : k < 0.8 ? 'barrel' : 'cone', x, z); n++;
  }
  const cars = w.sky === 'gridlock' ? 8 : 4;
  for (const t of TRAFFIC_WEST) for (let n = 0; n < cars; n++) {
    const along = t.from + ((n + 0.2 + nextRandom(w) * 0.6) * (t.to - t.from)) / cars, dir = n % 2 ? 1 : -1;
    addProp(w, 'car', t.route === 1 ? along : t.at + dir * 1.7, t.route === 1 ? t.at - dir * 1.7 : along); setOff(w, t, dir);
  }
  layWest(w);
}

function addProps(w: World) {
  const add = (kind: PropKind, x: number, z: number, angle = 0) => addProp(w, kind, x, z, angle);
  // Parked along the kerbs, clear of junctions, plus loose cargo wherever it fits.
  for (const rx of [-165, -125, -85, -51, -17, 17, 51, 85, 122]) for (let z = -56; z < 146; z += 11) {
    const x = rx + (nextRandom(w) < 0.5 ? -3.8 : 3.8), gap = [-68, -34, 0, 34, 72, 112, 150].every((r) => Math.abs(r - z) > 8);
    if (gap && nextRandom(w) < 0.3 && roomFor(x, z - 2) && roomFor(x, z + 2)) add('car', x, z, 0);
  }
  for (const rz of [-34, 34, 112]) for (let x = -154; x < 116; x += 11) {
    const z = rz + (nextRandom(w) < 0.5 ? -3.8 : 3.8), gap = [-165, -125, -85, -51, -17, 17, 51, 85, 122].every((r) => Math.abs(r - x) > 8);
    if (gap && nextRandom(w) < 0.26 && roomFor(x - 2, z) && roomFor(x + 2, z)) add('car', x, z, Math.PI / 2);
  }
  const extra = w.sky === 'barrels' ? T.sky.barrels : w.mode === 'rampage' ? T.rampage.barrels : w.mode === 'sandbox' ? T.sandbox.barrels : 0;
  for (let n = 0, tries = 0; n < extra && tries < 900; tries++) { // delivered to the kerb, or near enough
    const x = -172 + nextRandom(w) * 312, z = -98 + nextRandom(w) * 256;
    if (Math.abs(z) > 5 && roomFor(x, z)) { add('barrel', x, z); n++; }
  }
  for (let n = 0, tries = 0; n < 46 && tries < 900; tries++) {
    const x = -172 + nextRandom(w) * 312, z = -98 + nextRandom(w) * 256, k = nextRandom(w);
    if (!roomFor(x, z) || !roomFor(x + 2, z) || Math.abs(z) < 5 || GLOVE_SPOTS.some((g) => Math.hypot(g.x - x, g.z - z) < 4)) continue;
    add(k < 0.4 ? 'crate' : k < 0.75 ? 'barrel' : 'cone', x, z, 0);
    if (k < 0.4) add('barrel', x + 2, z);
    n++;
  }
  // Moving traffic. Grab it, kick it or hop over it like anything else.
  const cars = w.sky === 'gridlock' ? 8 : 4;
  for (const t of TRAFFIC) for (let n = 0; n < cars; n++) {
    const along = -60 + (n * (Math.abs(t.at) < 25 ? 28 : 48) * 4) / cars + (nextRandom(w) * 14 * 4) / cars, dir = n % 2 ? 1 : -1;
    add('car', t.route === 1 ? along : t.at + dir * 1.7, t.route === 1 ? t.at - dir * 1.7 : along, 0);
    setOff(w, t, dir);
  }
}

export interface RunOptions { hero?: BaseHero; /** The second player's pick, in co-op. */ mate?: BaseHero; rules?: Rules; pool?: string[]; boss?: BossKind; /** What sort of day it is, instead of what the seed says. */ sky?: Condition; mode?: Mode; /** Set for a day's run. */ day?: number }

export function createWorld(seed: number, players = 1, o: RunOptions = {}): World {
  const rules = tidyRules(o.rules), mode = o.mode ?? 'classic', hot = rules.hot ? T.wanted.hot : 0;
  const w: World = {
    seed, rng: seed | 0, tick: 0, time: 0, nextId: 1, phase: 'city', players: [], enemies: [], props: [], builds: [], shots: [], civs: [], zones: [], pickups: [],
    area: 'port', banked: -1, guns: [],
    crimes: [], boss: null, cranes: [], gloveSpot: 0, gloveFound: false, score: 0, combo: 0, comboT: 0, bestCombo: 0, style: 0, moves: [], bestStyle: 0,
    meter: 0, solved: 0, lost: 0, act: 0, crimeT: T.crimes.firstDelay, bag: [], bossT: 0,
    slow: 0, tokens: 0, bought: 0, atShop: -1, up: {}, pool: o.pool ?? [...START_POOL], picks: 0, offerT: 0, bias: 'tokens', offer: null,
    outposts: OUTPOSTS.map(() => ({ spawned: false, done: false })), trial: null, trialsDone: TRIALS.map(() => false), rules, sky: o.sky ?? conditionFor(seed), mode, bout: newBout(hot, mode), day: o.day ?? 0, lives: livesFor(mode, rules.count ?? 0, players),
    wanted: { level: hot, shown: hot, calm: 0, squad: mode === 'rampage' ? 1.5 : 8, hunt: 6, hunter: 0, beaten: 0 }, calls: 0, bags: 0, offers: 0, trail: [{ x: 0, z: -31, kind: '', reward: 'tokens' }], grip: 100, havoc: 0, free: [], swept: false, notices: 0, final: false, chances: -1, broken: FIXTURES.map(() => false), walls: {}, falls: [], razed: 0, bonked: 0, events: [],
    folk: [], fans: 0, dark: 0, trucks: [], lastSurprise: '', bagT: 24, rival: { seen: 0, beaten: false, guard: 'dash', t: 0 }, used: {}, places: {}, stunts: {}, stuntT: 0, boomT: 0,
    chooser: players - 1, finale: o.boss ?? (seed % 2 ? 'toll' : 'impound'), cast: [[0, 1], [3, 1], [0, 3]][Math.abs(seed >> 1) % 3], mines: [],
  };
  w.gloveSpot = Math.floor(nextRandom(w) * GLOVE_SPOTS.length);
  for (let i = 0; i < players; i++) w.players.push(makePlayer(w, i, i === 0 ? o.hero ?? 'quickstep' : o.mate ?? (o.hero === 'tonnage' ? 'quickstep' : 'tonnage')));
  addProps(w); layPickups(w); addFolk(w, w.sky === 'festival' ? T.sky.folk : 22); w.cranes = newCranes(w);
  w.bag = ['shakedown', ...shuffled(w).filter((k) => k !== 'shakedown')]; // everyone starts with a plain fight
  return w;
}

/** Advance the whole game by one fixed step. Same world plus same inputs always gives the same result. */
export function step(w: World, inputs: InputFrame[], dt = T.dt) {
  w.events = [];
  for (const list of [w.players, w.enemies, w.props, w.shots]) for (const b of list) { b.px = b.x; b.py = b.y; b.pz = b.z; }
  for (const c of w.crimes) { c.px = c.x; c.pz = c.z; }
  if (w.boss) { w.boss.px = w.boss.x; w.boss.py = w.boss.y; w.boss.pz = w.boss.z; }
  if (w.offer) { // the city holds its breath while an upgrade is chosen
    const n = inputs[chooser(w).slot]?.pick ?? -1;
    if (n >= 0) takeOffer(w, n);
    w.players.forEach((p) => { p.prev = (inputs[p.slot] ?? NO_INPUT).buttons; });
    return;
  }
  w.tick++; w.time += dt;
  if (w.picks > 0 && (w.offerT -= dt) <= 0) openOffer(w);
  w.slow = Math.max(0, w.slow - dt);
  const edt = w.slow > 0 ? dt * T.dodge.slowTo : dt; // everyone but the heroes

  stepMovers(w, dt);
  w.players.forEach((p, n) => stepPlayer(w, p, inputs[n] ?? NO_INPUT, inputs, dt));
  for (const p of w.players) p.prev = (inputs[p.slot] ?? NO_INPUT).buttons;
  stepProperty(w);
  stepRuins(w, dt);
  stepBuilds(w, dt);
  stepEnemies(w, edt);
  stepProps(w, dt);
  stepBounce(w);
  stepMolten(w);
  stepRides(w);
  stepSprinklers(w, edt);
  stepCranes(w, edt);
  stepShots(w, edt);
  stepCrimes(w, edt);
  stepZones(w, dt);
  stepMines(w, edt);
  stepGuns(w, edt);
  stepSurprise(w, edt);
  stepRival(w, edt);
  stepWanted(w, edt);
  stepStreet(w, dt);
  if (w.mode !== 'rush') stepBag(w, edt, (x, z) => { spawnEnemy(w, 'attendant', x, z, -80).bag = true; });
  findGlove(w);
  if (hasJobs(w) && w.phase === 'city' && !w.picks && (w.final || (w.grip <= 0 && w.act >= 2 && rivalSettled(w)))) {
    w.bossT += dt;
    if (w.bossT > T.notice.delay) startBoss(w);
  }
  stepBoss(w, edt);
  stepMode(w, dt);
  // Counted out: let the last knockout land, then it is over.
  if (w.lives === 0 && !over(w) && w.boss?.state !== 'dead' && w.players.some((p) => p.ko > 0 && p.ko < 1)) { const p = w.players[0]; lose(w); emit(w, 'beaten', p.x, 4, p.z, 0, 'count'); }
  stepStunts(w, dt);
  stepFolk(w, edt);

  w.comboT -= dt;
  if (w.comboT <= 0) w.combo = 0;
  w.style = Math.max(0, w.style - T.style.decay * (w.comboT > 0 ? 1 : 3) * (1 - lv(w, 'crowd') * 0.25) * dt);
}

/** Take somebody out of a co-op run, leaving everything they were in the middle of in a sensible state. */
export function removePlayer(w: World, slot: number) {
  const p = w.players[slot]; if (!p || w.players.length < 2) return;
  for (const q of w.players) if (q.hero === 'freight') endMerge(w, q);
  dropHeld(w, p);
  w.players.splice(slot, 1); w.players.forEach((q, i) => { q.slot = i; }); w.chooser = 0;
  emit(w, 'leave', p.x, p.y + 1, p.z);
}

function stepPlayer(w: World, p: Player, i: InputFrame, inputs: InputFrame[], dt: number) {
  const pressed = i.buttons & ~p.prev;
  p.atkCd -= dt; p.spCd -= dt; p.swapCd -= dt; p.mergeT -= dt; p.invuln -= dt; p.chainT -= dt; p.gloveCd -= dt; p.hurtT += dt; p.dodgeT -= dt; p.dodgeCd -= dt; p.focus -= dt;
  if (p.echoT > 0 && (p.echoT -= dt) <= 0) { blast(w, p, p.x, p.y, p.z, p.echoR, 12 + lv(w, 'seismic') * 12, 14, 'env'); emit(w, 'shock', p.x, p.y + 0.3, p.z, p.echoR); }
  if (p.hero === 'tonnage') p.atkT = Math.max(0, p.atkT - dt);
  if (p.glove) p.ink = Math.min(T.glove.ink, p.ink + (p.ink < 0 ? T.glove.debtRegen : T.glove.regen) * (1 + lv(w, 'ink') * 0.35) * dt);
  if (p.glove && lv(w, 'auto') && w.comboT > 0 && (p.autoT -= dt) <= 0) { p.autoT = 5 - lv(w, 'auto') * 1.2; launchPlanes(w, p, 2); }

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
      p.flying = false; p.slam = 0; p.wall = false; p.atkT = 0; p.spT = 0; p.pow = p.hold = -1; p.buf = 0;
    }
    return;
  }
  const home = w.phase === 'city' && isFree(w, p.x, p.z); // people look after you in a district you have freed
  if (p.hurtT > T.regenDelay / (home ? 2 : 1) && (home || !rule(w, 'sick'))) heal(w, p, T.regen * (home ? T.turf.regen : 1) * dt);

  if (i.blueprint >= 0 && i.blueprint < BLUEPRINTS.length) p.bp = i.blueprint;
  if (pressed & Btn.NextBlueprint) p.bp = (p.bp + 1) % BLUEPRINTS.length;
  if (pressed & Btn.Dodge) dodge(w, p, i);
  if (pressed & Btn.Merge) tryMerge(w, p);
  if (pressed & Btn.Swap && p.hero !== 'freight' && p.swapCd <= 0) {
    dropHeld(w, p);
    p.hero = p.base = HEROES[(HEROES.indexOf(p.base) + 1) % HEROES.length];
    p.beam = false;
    p.swapCd = 0.35; p.flying = false; p.wall = false; p.slam = 0; p.atkT = 0; p.spT = 0; p.pow = p.hold = -1; p.buf = 0; p.spCd = Math.min(p.spCd, 1);
    emit(w, 'swap', p.x, p.y + 1, p.z, 0, p.hero);
  }

  p.aimX = i.ax; p.aimZ = i.az;
  const ready = p.spCd;
  // An overdrawn glove tugs the wearer's steering about until the ink recovers.
  let steer = i;
  if (p.ink < 0 && p.glove) {
    const a = Math.sin(w.time * 6) * 0.55 * (p.ink / T.glove.debtFloor), s = Math.sin(a), c = Math.cos(a);
    steer = { ...i, mx: i.mx * c + i.mz * s, mz: i.mz * c - i.mx * s };
  }

  if (p.hero === 'quickstep') stepQuickstep(w, p, steer, pressed, dt);
  else if (p.hero === 'tonnage') stepTonnage(w, p, steer, pressed, dt);
  else if (p.hero === 'plumbline') stepPlumbline(w, p, steer, pressed, dt);
  else {
    p.fuseT -= dt;
    const mate = w.players.find((q) => q.rider === p.id);
    const gun = mate ? inputs[mate.slot] ?? NO_INPUT : i;
    stepFreight(w, p, steer, gun, pressed, mate ? gun.buttons & ~mate.prev : pressed, dt);
    if (p.fuseT <= 0) endMerge(w, p);
  }
  if (lv(w, 'short') && p.spCd > Math.max(0, ready) + 0.1) { p.spCd /= T.bargain.special; p.hp = Math.max(1, p.hp - T.bargain.cost); emit(w, 'hurt', p.x, p.y + 1.2, p.z, T.bargain.cost); }
  if (pressed & Btn.Glove) draft(w, p);
  movePlayer(w, p, steer, dt);
}

function movePlayer(w: World, p: Player, i: InputFrame, dt: number) {
  const r = p.hero === 'quickstep' || p.hero === 'plumbline' ? 0.6 : p.hero === 'tonnage' ? 0.9 : 1.1;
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
    const x0 = p.x, y0 = p.y, z0 = p.z;
    p.x += p.vx * h; p.z += p.vz * h; p.y += p.vy * h;
    const c = collide(w, p, r);
    if (c.hit) {
      const into = -(p.vx * c.nx + p.vz * c.nz);
      const mag = Math.hypot(i.mx, i.mz), at = mag > 0.2 ? -(i.mx * c.nx + i.mz * c.nz) / mag : 0;
      if (p.hero === 'quickstep' && !p.wall && p.atkT <= 0 && into > T.quickstep.wallMin && at > 0.55 && c.top - p.y > 1.5 && c.top !== TRAM.top) { // the tram is for pushing, not climbing
        p.wall = true; p.wallSpeed = speed; p.facing = Math.atan2(-c.nx, -c.nz); p.ground = false; p.vy = speed * 0.8;
        emit(w, 'jump', p.x, p.y, p.z);
      }
      // Nor should a garden hedge. In a corner only one of the two is reported, so being stopped dead counts as well.
      else if (p.hero === 'quickstep' && p.ground && p.y < 0.1 && speed > T.quickstep.vaultMin && p.atkT <= 0 && mag > 0.2 && (at > 0.4 || Math.hypot(p.x - x0, p.z - z0) < speed * h * 0.3) && c.top === HEDGE) { p.vy = 13; p.y += 0.02; p.ground = false; } // off the floor, or it would catch us again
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
      if (p.vy > 0) p.vy -= gravity(w) * h;
      p.wall = false; p.ground = true;
    } else if (p.y - f > 0.06) p.ground = false;
  }
  if (p.wall && !touched) { // cleared the top: roll the climb back into a run
    p.wall = false;
    const out = Math.max(9, p.wallSpeed * 0.55);
    p.vx = Math.sin(p.facing) * out; p.vz = Math.cos(p.facing) * out;
    p.vy = Math.min(p.vy, 5);
  }

  // Past the buoys a stiff current turns everyone back toward the city.
  const { sea } = areaOf(w), push = (v: number, lo: number, hi: number) => (v < lo ? lo - v : v > hi ? hi - v : 0), ox = push(p.x, sea.x0, sea.x1), oz = push(p.z, sea.z0, sea.z1);
  if (ox || oz) { p.vx += ox * 26 * dt; p.vz += oz * 26 * dt; }

  if (p.y <= 0.02 && isWater(p.x, p.z)) {
    const skim = (p.hero === 'quickstep' || p.hero === 'freight') && speedOf(p) > T.quickstep.waterMin || p.hero === 'plumbline';
    if (skim || p.flying) { if (w.tick % 5 === 0) emit(w, 'splash', p.x, 0, p.z, 0.4); }
    else {
      emit(w, 'splash', p.x, 0, p.z, 1);
      dropHeld(w, p);
      p.x = p.px = p.safeX; p.z = p.pz = p.safeZ; p.y = p.py = 0; p.vx = p.vy = p.vz = 0; p.slam = 0;
      p.invuln = 1; w.combo = 0;
    }
  } else if (p.ground && p.y < 0.1 && w.tick % 10 === 0 && !isMolten(p.x, p.z)) { p.safeX = p.x; p.safeZ = p.z; }
}

const dist = (w: World, o: { x: number; z: number }) => Math.min(...w.players.map((p) => Math.hypot(p.x - o.x, p.z - o.z)));

function smash(w: World, o: Prop, x: number, y: number, z: number) {
  const s = PROP[o.kind], by = w.players.find((p) => p.id === o.by) ?? null, v = Math.hypot(o.vx, o.vz) || 1;
  const up = () => w.enemies.filter((e) => e.state !== 'down').length, was = up();
  strike(w, by, x, y - 0.5, z, s.area, s.dmg, 16, o.kind === 'cone' ? { x: o.vx / v, z: o.vz / v } : null, null, 3, by ? 'throw' : 'env');
  emit(w, 'crash', x, y + 0.5, z, o.kind === 'car' || o.kind === 'barrel' ? 1 : 0, o.kind);
  if (by && was - up() >= 3) stunt(w, 'strike', { x, y, z });
  o.hp--;
  if (o.kind !== 'car' || o.burnt) o.hp = 0;
  else if (o.hp <= 0) { // a wreck goes up, and can set off the next one
    blast(w, by, x, Math.max(0, y - 0.5), z, T.street.boomR, T.street.boomDmg, 15); emit(w, 'boom', x, y + 0.5, z, T.street.boomR); emit(w, 'wreck', x, Math.max(0, y), z);
    remember(w, x, z, 0, by ? 0.5 : 0);
    if (by) { spoils(w, T.grip.wreck.score, T.grip.wreck.meter); dropTokens(w, x, Math.max(0, y), z, 1); chip(w, T.grip.car); provoke(w, T.wanted.wreck); chain(w); }
    o.burnt = true; o.hp = 1; o.route = o.lane = 0; o.alarm = 0; // what is left stays on the street, good for one more throw
    const hulls = w.props.filter((q) => q.burnt && q.hp > 0);
    if (hulls.length > T.memory.wrecks) { const far = hulls.sort((a, b) => dist(w, b) - dist(w, a))[0]; if (far !== o) far.hp = 0; }
  }
}

function stepZones(w: World, dt: number) {
  for (const z of w.zones) {
    z.t += dt;
    if (!z.roam) continue; // fire devils drift to the nearest crook and spin them round
    let to = null, d = 30;
    for (const e of w.enemies) { const q = Math.hypot(e.x - z.x, e.z - z.z); if (e.state !== 'down' && q > 1 && q < d) { d = q; to = e; } }
    if (to) { z.x += ((to.x - z.x) / d) * 9 * dt; z.z += ((to.z - z.z) / d) * 9 * dt; }
    for (const e of w.enemies) if (e.state !== 'down' && e.state !== 'held' && e.kind !== 'lieutenant' && e.kind !== 'bruiser' && Math.hypot(e.x - z.x, e.z - z.z) < z.r) {
      e.state = 'stun'; e.t = 0; e.vx = (z.z - e.z) * 4 + (z.x - e.x) * 3; e.vz = (e.x - z.x) * 4 + (z.z - e.z) * 3; e.vy = Math.max(e.vy, (z.y + 3 - e.y) * 5);
    }
  }
  w.zones = w.zones.filter((z) => z.t < z.life);
  if (w.tick % 18 || !w.zones.length) return;
  for (const e of w.enemies) {
    const z = w.zones.find((q) => Math.hypot(q.x - e.x, q.z - e.z) < q.r + 0.6 && Math.abs(q.y - e.y) < (q.roam ? 5 : 2));
    if (z && e.state !== 'down' && e.state !== 'held') hurtEnemy(w, e, z.dmg, 0, 0, 0, 'burn');
  }
}

/** Traffic keeps to its lane, brakes for people, and turns round at the end of the street. */
function drive(w: World, o: Prop, dt: number) {
  const alongX = o.route === 1, ax = alongX ? o.dir : 0, az = alongX ? 0 : o.dir;
  const busy = (q: { x: number; y: number; z: number }) => { const dx = q.x - o.x, dz = q.z - o.z, f = dx * ax + dz * az; return f > 0.5 && f < 7 && Math.abs(dx * az - dz * ax) < 1.9 && q.y < 2; };
  const R = T.traffic, here = districtAt(o.x, o.z), city = (here === 'downtown' || here === 'interchange') && w.players.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < R.near);
  const rush = (o.panic = Math.max(0, (o.panic || 0) - dt)) > 0, me = w.players.some(busy);
  if (city) for (const p of w.players) { // stepping out right in front of one is on you
    const dx = p.x - o.x, dz = p.z - o.z, f = dx * ax + dz * az;
    if (p.ground && p.y < 1 && f > 0 && f < 2.8 && Math.abs(dx * az - dz * ax) < 1.5 && Math.hypot(o.vx, o.vz) > 8 && speedOf(p) < 15 && p.invuln <= 0 && p.ko <= 0 && p.rider < 0) { hurtPlayer(w, p, R.bump, ax, az, 14); emit(w, 'heavy', p.x, 1, p.z, 10); }
  }
  if (rush || city) for (const e of w.enemies) if (e.state !== 'down' && e.state !== 'held' && e.y < 2 && Math.hypot(e.x - o.x, e.z - o.z) < 2.6 && Math.hypot(o.vx, o.vz) > 9) { hurtEnemy(w, e, R.ram, ax, az, 20); emit(w, 'heavy', e.x, e.y + 1, e.z, R.ram); }
  const stop = me || (!rush && !city && w.enemies.some(busy)) || w.props.some((q) => q !== o && q.state !== 'gone' && busy(q)) || w.builds.some(busy) || w.crimes.some((c) => (c.kind === 'van' || c.kind === 'heist') && c.after <= 0 && busy({ x: c.x, y: 0, z: c.z }));
  const v = Math.hypot(o.vx, o.vz), s = v + Math.max(-30 * dt, Math.min(6 * dt, (stop ? 0 : rush ? R.panic : city ? R.city : R.speed) - v));
  // Stuck behind a hero: lean on the horn, then give up and turn round.
  if (me && v < 1) {
    const was = o.stuck; o.stuck += dt;
    if (Math.floor(o.stuck / T.street.honk) !== Math.floor(was / T.street.honk)) emit(w, 'honk', o.x, 2.4, o.z);
    if (o.stuck > 3.4) { o.stuck = 0; o.dir *= -1; if (alongX) o.z += o.dir * -3.4; else o.x += o.dir * 3.4; o.px = o.x; o.pz = o.z; }
  } else if (!me && v < 1 && w.props.some((q) => q.burnt && busy(q))) { // a wreck blocks the lane: wait a moment, then turn round
    o.stuck += dt;
    if (o.stuck > 2.2) { o.stuck = 0; o.dir *= -1; if (alongX) o.z += o.dir * -3.4; else o.x += o.dir * 3.4; o.px = o.x; o.pz = o.z; }
  } else o.stuck = 0;
  o.vx = ax * s; o.vz = az * s; o.x += o.vx * dt; o.z += o.vz * dt; o.y = 0;
  o.angle = Math.atan2(ax, az);
  const west = w.area === 'mainland' ? TRAFFIC_WEST.find((t) => t.route === o.route && Math.abs(t.at - (alongX ? o.z : o.x)) < 4) : null;
  const u = alongX ? o.x : o.z, lo = west ? west.from : alongX ? -165 : -66, hi = west ? west.to : alongX ? 122 : Math.abs(o.x) < 25 ? SHORT : 148; // the Gardens cut two streets short
  if ((u > hi && o.dir > 0) || (u < lo && o.dir < 0)) { o.dir *= -1; if (alongX) o.z += o.dir * -3.4; else o.x += o.dir * 3.4; o.px = o.x; o.pz = o.z; o.vx = o.vz = 0; }
}

function stepProps(w: World, dt: number) {
  for (const o of w.props) {
    if (o.driver && o.state !== 'drive') { o.driver = false; bail(w, o.x, o.z); }
    if (o.alarm > 0 && o.state === 'rest') { const was = o.alarm; o.alarm -= dt; if (Math.floor(was * 2) !== Math.floor(o.alarm * 2)) emit(w, 'honk', o.x, 2.4, o.z, 2); }
    if (o.state === 'drive') { drive(w, o, dt); continue; }
    if (o.state !== 'flying') continue;
    o.route = 0;
    const spec = PROP[o.kind], towed = w.players.some((p) => p.id === o.by && p.spT > 0);
    o.vy -= gravity(w) * dt;
    o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
    o.angle += dt * 5;
    const c = collide(w, o, spec.r);
    const fast = Math.hypot(o.vx, o.vz) > 9;
    if (!towed) threading(w, o);
    let hit = c.hit && fast;
    if (!hit && fast && !towed && o.by >= 0) hit = strike(w, null, o.x, o.y - 0.4, o.z, spec.r, 1, 4, null, null, 1.4) > 0 || nearProperty(w, o.x, o.y, o.z, spec.r) || nearCargo(w, o.x, o.y, o.z, spec.r);
    if (hit && !towed && (o.bounce ?? 0) > 0) { // Wrecking Ball: on to the next crook
      o.bounce!--;
      const s = PROP[o.kind], next = w.enemies.filter((e) => e.state !== 'down' && Math.hypot(e.x - o.x, e.z - o.z) > 2.4 && Math.hypot(e.x - o.x, e.z - o.z) < 26).sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))[0];
      strike(w, w.players.find((p) => p.id === o.by) ?? null, o.x, o.y - 0.5, o.z, s.area, s.dmg * 0.8, 14, null, null, 3, 'throw');
      emit(w, 'burst', o.x, o.y + 1, o.z, 3);
      if (next) { const d = Math.hypot(next.x - o.x, next.z - o.z); o.vx = ((next.x - o.x) / d) * 40; o.vz = ((next.z - o.z) / d) * 40; o.vy = (next.y + 1 - o.y) * (40 / d) + (18 * d) / 40; hit = false; } else o.bounce = 0;
    }
    if (hit && !towed) {
      smash(w, o, o.x, o.y, o.z);
      if (lv(w, 'fuse') && o.by >= 0) { blast(w, null, o.x, o.y, o.z, 4 + lv(w, 'fuse'), 22 * lv(w, 'fuse'), 18); emit(w, 'burst', o.x, o.y + 1, o.z, 5); }
      if (o.hp > 0) { o.vx *= -0.25; o.vz *= -0.25; o.vy = 8; o.by = -1; }
    }
    const f = floorAt(w, o.x, o.z, o.y + 0.4, spec.r);
    if (o.y <= f) {
      if (f === 0 && isMolten(o.x, o.z)) { emit(w, 'sizzle', o.x, 0.2, o.z, 1); o.hp = 0; continue; }
      if (f === 0 && isWater(o.x, o.z)) { emit(w, 'splash', o.x, 0, o.z, 1); o.hp = 0; continue; }
      o.y = f;
      if (o.kind === 'barrel' && !towed && o.vy < -12) { smash(w, o, o.x, o.y, o.z); continue; }
      o.vy = o.vy < -7 ? -o.vy * 0.35 : 0;
      o.vx *= 0.8; o.vz *= 0.8;
      if (Math.hypot(o.vx, o.vz) < 2 && o.vy === 0) { o.state = 'rest'; o.vx = o.vz = 0; o.threaded = false; o.angle = o.kind === 'car' ? Math.round(o.angle / 0.4) * 0.4 : 0; }
    }
  }
  for (const o of w.props) {
    if (o.hp > 0) continue;
    // Wrecked objects come back once nobody is around to see it.
    if (w.players.every((p) => Math.hypot(p.x - o.homeX, p.z - o.homeZ) > 50)) {
      o.burnt = o.threaded = false;
      o.hp = 2; o.state = o.lane ? 'drive' : 'rest'; o.route = o.lane; o.driver = !!o.lane; o.alarm = 0; o.x = o.px = o.homeX; o.z = o.pz = o.homeZ; o.y = o.py = 0; o.vx = o.vy = o.vz = 0; o.angle = o.homeA;
    } else { o.state = 'gone'; o.y = -50; }
  }
}
