import { T } from '../../config/tuning';
import { areaOf } from '../area';
import { bagWest } from '../bridge';
import { BANK, CANAL_QUARTER, districtAt, isOpen, isWater, MARCH, PLAZA, PRESS, SEA, TRAM_END, TRAM_START, WHEEL } from '../city';
import { SHIP, TRAM, toLocal, WALL } from '../collision';
import { hide, stepChase } from './chase';
import { caseJoint, robbers, stepBank } from './heist';
import { muster, stepMarch } from './march';
import { fire, stepPress, stokers } from './press';
import { jam, minders, stepWheel, turnWheel } from './wheel';
import { crackIt, guards, letGo, setOut, stepBreakin, stepConvoy, stepRunaway, stowaways } from './west';
import { afterShip, boardCrew, moor, stepShip } from './ship';
import { dropTokens, emit, forfeit, heal, score } from '../combat';
import { spawnEnemy } from '../enemies/levy';
import { surpriseIn } from '../surprise';
import { loosen } from '../grip';
import { again, hasJobs, jobsNow } from '../modes';
import { rebuild, ROOF_BOX } from '../ruin';
import { speedOf } from '../heroes/shared';
import { remember } from '../memory';
import { BAG, DUEL, JOBS, nextRandom, pick, range, stream } from '../rng';
import { rule } from '../surcharge';
import { liberate, retake } from '../turf';
import { moreCrew } from '../wanted';
import { anyHero, nearestHero } from '../who';
import type { Crime, CrimeKind, EnemyKind, Reward, Twist, World } from '../types';

const C = T.crimes;

const REWARDS: Reward[] = ['hero', 'glove', 'tokens', 'merge'];

/** `wait` makes it a call on the map that only begins once a hero turns up. */
export function startCrime(w: World, kind: CrimeKind, wait = false): Crime {
  // Calls are decided by the seed and by the calls before them, so the same seed always brings the same jobs in the same places.
  const n = wait && kind !== 'duel' ? w.calls++ : -1, s = n >= 0 ? stream(w.seed, JOBS, n) : kind === 'duel' ? stream(w.seed, DUEL, w.act + w.bout.round * 2 + (w.area === 'port' ? 0 : 10)) : w, last = w.trail[w.trail.length - 1];
  const lead = n >= 0 ? last : anyHero(w), roll = nextRandom(s), twist = pick(s, (kind === 'chase' ? ['rush', 'drones'] : ['rush', 'drones', 'volatile']) as Twist[]);
  const reward = pick(s, REWARDS.filter((r) => (n >= 0 ? r !== last.reward : r !== 'glove' || w.gloveFound)));
  const c: Crime = {
    id: w.nextId++, kind, state: 'active', t: 0, after: 0, wait, idle: 0, x: 0, y: 0, z: 0, px: 0, pz: 0, angle: 0, speed: 0,
    hp: 100, max: 100, limit: 0, hurt: 0, cd: 0, spots: [],
    twist: wait && w.solved >= 2 && kind !== 'duel' && roll < 0.55 ? twist : '',
    reward: reward === 'glove' && !w.gloveFound ? 'tokens' : reward, fromI: 0, fromJ: 0, toI: 0, toJ: 0, stall: 0, waves: 0, gauge: 0, surprise: -1, carrier: -1, home: 'downtown',
  };
  const { spots: FIGHT_SPOTS, roadsX: ROADS_X, roadsZ: ROADS_Z, sky, near: { boxes: CITY } } = areaOf(w);
  const spots = (near: number, far: number) => FIGHT_SPOTS.filter((q) => { const d = Math.hypot(q.x - lead.x, q.z - lead.z); return d > near && d < far; });
  if (kind === 'van') {
    let best = -1;
    for (let n = 0; n < 6 || best < 0; n++) { // start somewhere reachable but not on top of the hero
      const i = Math.floor(nextRandom(s) * ROADS_X.length), j = Math.floor(nextRandom(s) * ROADS_Z.length);
      if (exits(w, i, j).length < 2) continue; // a van needs a way in and a way out
      const d = Math.hypot(ROADS_X[i] - lead.x, ROADS_Z[j] - lead.z), v = (d < 45 ? 0 : 300 - d) + nextRandom(s) * 60;
      if (v > best) { best = v; c.fromI = i; c.fromJ = j; }
    }
    c.x = ROADS_X[c.fromI]; c.z = ROADS_Z[c.fromJ];
    [c.toI, c.toJ] = exits(w, c.fromI, c.fromJ)[0];
    c.hp = c.max = C.van.hp * grow(w); c.limit = C.van.limit;
  } else if (kind === 'shakedown') {
    const far = spots(35, 130).filter((q) => !(n >= 0 ? w.trail : w.crimes).some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 40));
    // A run opens with a fight in plain sight, straight up the alley from where the hero stands.
    const at = n === 0 ? PLAZA : pick(s, far.length ? far : FIGHT_SPOTS);
    c.x = at.x; c.z = at.z; c.hp = C.shakedown.safety; c.limit = C.shakedown.limit;
    c.waves = w.solved >= 6 ? 2 : w.solved >= 2 ? 1 : 0;
    crew(w, c, 3 + w.players.length + Math.min(3, Math.floor(w.solved / 2)), w.solved >= 1 ? 1 : 0);
    for (let n = 0; n < 3; n++) w.civs.push({ id: w.nextId++, y: 0, x: at.x + (n - 1) * 1.7, z: at.z + (n % 2) * 1.4, crime: c.id, t: n, safe: false });
  } else if (kind === 'locks' || kind === 'roofs') {
    const far = spots(30, 130), at = pick(s, far.length ? far : FIGHT_SPOTS);
    c.x = at.x; c.z = at.z;
    if (kind === 'locks') {
      for (let k = 0; k < 400 && c.spots.length < C.locks.count; k++) {
        const x = at.x + range(s, -46, 46), z = at.z + range(s, -46, 46);
        if (isOpen(x, z, 1.4) && c.spots.every((q) => Math.hypot(q.x - x, q.z - z) > 17)) c.spots.push({ x, y: 0, z, done: false });
      }
      c.limit = 14 + c.spots.length * C.locks.each;
    } else {
      const roofs = CITY.filter((b) => b.base === 0 && b.top >= 4 && b.top <= 13 && b.x1 - b.x0 > 5 && b.z1 - b.z0 > 5 && Math.hypot((b.x0 + b.x1) / 2 - at.x, (b.z0 + b.z1) / 2 - at.z) < 60);
      for (let k = 0; k < 200 && c.spots.length < C.roofs.count && roofs.length; k++) {
        const b = pick(s, roofs), x = (b.x0 + b.x1) / 2 - 1, z = (b.z0 + b.z1) / 2 - 1;
        if (CITY.some((q) => q.top > b.top && x > q.x0 - 1 && x < q.x1 + 1 && z > q.z0 - 1 && z < q.z1 + 1)) continue; // a tower stands on this one
        if (c.spots.every((q) => Math.hypot(q.x - x, q.z - z) > 8)) c.spots.push({ x, y: b.top, z, done: false });
      }
      rebuild(w, (b) => c.spots.some((q) => q.y === b.top && q.x > b.x0 && q.x < b.x1 && q.z > b.z0 && q.z < b.z1));
      for (const q of c.spots) w.civs.push({ id: w.nextId++, x: q.x, y: q.y, z: q.z, crime: c.id, t: nextRandom(w) * 3, safe: false });
      c.limit = C.roofs.limit;
    }
    c.hp = c.max = c.spots.length;
  } else if (kind === 'blimp') {
    const a = nextRandom(s) * 6.28;
    c.x = Math.max(sky.x0, Math.min(sky.x1, lead.x + Math.sin(a) * 70)); c.z = Math.max(sky.z0, Math.min(sky.z1, lead.z + Math.cos(a) * 70)); c.y = C.blimp.y;
    c.angle = Math.atan2((w.area === 'port' ? 0 : sky.x) - c.x, sky.z - c.z); c.hp = c.max = C.blimp.hp * grow(w); c.limit = C.blimp.limit;
  } else if (kind === 'party' || kind === 'parcel') {
    const far = spots(35, 130).filter((q) => isOpen(q.x, q.z, 5)), at = pick(s, far.length ? far : FIGHT_SPOTS);
    c.x = at.x; c.z = at.z;
    if (kind === 'party') {
      c.limit = C.party.time;
      for (let n = 0; n < 7; n++) w.civs.push({ id: w.nextId++, y: 0, x: at.x + Math.sin(n * 0.9) * 3.2, z: at.z + Math.cos(n * 0.9) * 3.2, crime: c.id, t: n * 0.4, safe: false });
    } else { // somewhere out at sea that is a decent run away
      let q = { x: 160, z: 0 }, best = Infinity;
      for (let n = 0; n < 200; n++) {
        const x = range(s, SEA.x0 + 12, SEA.x1 - 12), z = range(s, SEA.z0 + 12, SEA.z1 - 12), d = Math.hypot(x - at.x, z - at.z);
        if (d < 70 || d > 190 || ![[0, 0], [11, 0], [-11, 0], [0, 11], [0, -11]].every(([a, b]) => isWater(x + a, z + b))) continue;
        const e = Math.abs(d - 105) + nextRandom(s) * 30; if (e < best) { best = e; q = { x, z }; }
      }
      c.spots.push({ x: q.x, y: 0, z: q.z, done: false });
      c.limit = C.parcel.time + Math.hypot(q.x - at.x, q.z - at.z) * 0.08;
    }
  } else if (kind === 'ship') moor(c, grow(w));
  else if (kind === 'chase') { hide(s, c, lead, grow(w)); rebuild(w, (_, i) => ROOF_BOX.includes(i)); } // nowhere to run without the roofs
  else if (kind === 'press') fire(c, grow(w));
  else if (kind === 'heist') caseJoint(c);
  else if (kind === 'wheel') jam(c, grow(w));
  else if (kind === 'march') muster(w, c, grow(w));
  else if (kind === 'convoy') setOut(c, grow(w));
  else if (kind === 'runaway') letGo(c, grow(w));
  else if (kind === 'breakin') crackIt(c, grow(w));
  else if (kind === 'duel') {
    const far = spots(35, 120).filter((q) => isOpen(q.x, q.z, 5)), at = pick(s, far.length ? far : FIGHT_SPOTS);
    c.x = at.x; c.z = at.z; c.limit = 1e9;
    const e = spawnEnemy(w, 'lieutenant', at.x, at.z, c.id);
    e.variant = w.cast[w.act % 2]; e.hp = e.max = e.hp * (w.act ? 1.25 : 0.85); c.hp = c.max = e.max;
    if (w.act && rule(w, 'rematch')) { const o = spawnEnemy(w, 'lieutenant', at.x + 3.5, at.z + 3.5, c.id); o.variant = w.cast[0]; o.hp = o.max = o.hp * T.surcharge.rematch; }
  } else {
    c.x = TRAM_START; c.z = 0; c.angle = Math.PI / 2; c.hp = C.tram.momentum;
    c.limit = C.tram.warn;
  }
  c.px = c.x; c.pz = c.z; c.home = kind === 'heist' ? districtAt(BANK.x, BANK.z) : districtAt(c.x, c.z); // the van is parked right on the border
  w.crimes.push(c);
  if (n >= 0) { w.trail.push({ x: c.x, z: c.z, kind, reward }); if (w.trail.length > 2) w.trail.shift(); }
  if (c.twist === 'rush' && c.limit < 1e8) c.limit *= 0.75;
  if (rule(w, 'rush') && c.limit < 1e8 && kind !== 'party' && kind !== 'tram') c.limit *= T.surcharge.time; // a party's clock is one you want to run out, and the tram's is short enough
  if (!wait) begin(w, c); else emit(w, 'call', c.x, 2, c.z, 0, kind);
  return c;
}

const grow = (w: World) => (1 + w.solved * 0.07 + rule(w, 'skin') * T.surcharge.job) * again(w, T.endless.hp);
const exits = (w: World, i: number, j: number) => [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < areaOf(w).roadsX.length && b < areaOf(w).roadsZ.length && areaOf(w).canDrive(i, j, a, b));

/** A hero has arrived, so the clock starts. */
function begin(w: World, c: Crime) {
  c.wait = false; c.t = 0;
  if (c.kind !== 'duel') c.surprise = surpriseIn(w);
  if (c.kind === 'parcel') crew(w, c, 4, 0);
  if (c.kind === 'ship') boardCrew(w, c);
  if (c.kind === 'chase') c.idle = 2;
  if (c.kind === 'press') stokers(w, c);
  if (c.kind === 'heist') robbers(w, c);
  if (c.kind === 'wheel') minders(w, c);
  if (c.kind === 'breakin') guards(w, c);
  if (c.kind === 'runaway') stowaways(w, c);
  for (const p of w.players) p.wind = !!w.up.wind;
  if (c.twist === 'drones') for (let n = 0; n < 3; n++) spawnEnemy(w, 'drone', c.x + n * 3 - 3, c.z + 4, c.id, 7).mad = true;
  if (c.kind === 'roofs' && w.solved >= 3) for (let n = 0; n < 2; n++) spawnEnemy(w, 'drone', c.x + n * 4, c.z, c.id, 9).mad = true;
  if (c.kind === 'locks') for (const s of c.spots.filter((_, n) => n % 2 === 0)) spawnEnemy(w, w.solved >= 4 ? 'barrier' : 'attendant', s.x + 1.8, s.z, c.id);
  emit(w, 'crimeStart', c.x, 2, c.z, 0, c.kind);
}

/** Drop a group of crooks around a crime scene. */
function crew(w: World, c: Crime, size: number, bruisers: number) {
  size += moreCrew(w);
  for (let n = 0; n < size; n++) {
    const a = n * 1.4 + nextRandom(w), r = range(w, 3, 5);
    // Newer crooks join as the run goes on, so no two crews need the same approach.
    const extra: EnemyKind[] = w.solved < 1 ? [] : w.solved < 3 ? ['barrier', 'drone', 'coner'] : ['barrier', 'drone', 'charger', 'clerk', 'repo', 'coner'];
    const kind = n >= 2 && extra.length && nextRandom(w) < 0.6 ? pick(w, extra) : n % 3 === 2 ? 'booter' : 'attendant';
    spawnEnemy(w, kind, c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, c.id, kind === 'drone' ? 5 : 0);
  }
  for (let n = 0; n < bruisers; n++) spawnEnemy(w, 'bruiser', c.x + 3 - n * 6, c.z + 3, c.id);
}

function finish(w: World, c: Crime, won: boolean) {
  if (c.state !== 'active') return;
  c.state = won ? 'won' : 'lost';
  c.after = 0.001; c.speed = 0;
  if (won) { remember(w, c.x, c.z, 1, -1, c.kind); liberate(w, c); }
  for (const v of w.civs) if (v.crime === c.id) { v.safe = true; v.t = 0; }
  if (won) {
    if (c.kind === 'duel') { w.act++; w.notices = Math.max(0, w.notices - 1); } else w.solved++; // a lieutenant's fall buys back a mistake
    loosen(w, c.kind === 'duel' ? T.grip.duel : w.mode === 'endless' ? T.endless.job : T.grip.job);
    w.picks += c.kind === 'duel' ? 2 : 1; w.offerT = 1.6; w.bias = c.reward;
    const p = nearestHero(w, c);
    dropTokens(w, p.x, p.y, p.z, (c.reward === 'tokens' ? 28 : 8) * (c.twist ? 1.5 : 1));
    if (c.reward === 'merge') w.meter = 100;
    w.meter = Math.min(100, w.meter + 18);
    for (const p of w.players) heal(w, p, 35);
    score(w, 1000);
  } else {
    w.lost++; w.notices++; retake(w, c, true); forfeit(w, T.turf.failScore);
    if (w.notices >= noticesMax(w)) { w.final = true; w.bossT = 0; }
    for (const e of w.enemies) if (e.crime === c.id && e.state !== 'down') { e.state = 'down'; e.t = 1.5; }
  }
  w.crimeT = C.gap;
  emit(w, won ? 'crimeWon' : 'crimeLost', c.x, 3, c.z, won ? 0 : w.notices, c.kind);
  if (w.final) { for (const o of w.crimes) if (o.wait) drop(w, o); emit(w, 'final', c.x, 3, c.z); }
}

/** How many failed jobs it takes to bring the boss early. */
export const noticesMax = (w: World) => (rule(w, 'mercy') ? T.notice.mercy : T.notice.most);
/** Seconds until the Levy settles a call its own way. */
export const patience = (w: World, c: Crime) => (rule(w, 'rush') ? T.surcharge.expire : C.expire) - c.idle;

export function stepCrimes(w: World, dt: number) {
  for (const c of w.crimes) {
    c.hurt -= dt;
    if (c.after > 0) { c.after += dt; if (c.kind === 'ship') afterShip(w, c, dt); continue; }
    if (c.wait) {
      c.idle += dt;
      if (c.kind === 'wheel') turnWheel(c, dt);
      const near = w.players.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < C.answer);
      if (near && !w.crimes.some((o) => o !== c && !o.wait && o.after <= 0)) begin(w, c);
      else if (patience(w, c) < 0 && c.kind !== 'duel') { if (w.solved) retake(w, c, false); drop(w, c); } // nobody is told off before their first win
      continue;
    }
    c.t += dt;
    if (c.kind === 'van') van(w, c, dt);
    else if (c.kind === 'tram') tram(w, c, dt);
    else if (c.kind === 'locks') locks(w, c);
    else if (c.kind === 'roofs') roofs(w, c);
    else if (c.kind === 'blimp') blimp(w, c, dt);
    else if (c.kind === 'duel') duel(w, c);
    else if (c.kind === 'party') party(w, c, dt);
    else if (c.kind === 'parcel') parcel(w, c);
    else if (c.kind === 'heist') { if (c.waves) stepBank(w, c, grow(w), dt); else van(w, c, dt); }
    else if (c.kind === 'ship' || c.kind === 'chase' || c.kind === 'press' || c.kind === 'wheel' || c.kind === 'march' || c.kind === 'convoy' || c.kind === 'runaway' || c.kind === 'breakin') {
      const end = { ship: stepShip, chase: stepChase, press: stepPress, wheel: stepWheel, march: stepMarch, convoy: stepConvoy, runaway: stepRunaway, breakin: stepBreakin }[c.kind](w, c, dt);
      if (end) { finish(w, c, end === 'won'); clearOut(w, c); }
    }
    else shakedown(w, c, dt);
  }
  w.crimes = w.crimes.filter((c) => c.after < 6);
  for (const v of w.civs) { v.t += dt; if (v.safe) v.x += (v.id % 2 ? 1 : -1) * dt * 2 * Math.max(0, v.t - 2.2); }
  w.civs = w.civs.filter((v) => !v.safe || v.t < 5);

  if (!hasJobs(w) || w.phase !== 'city' || w.final || w.offer || w.picks > 0) return;
  w.crimeT -= dt;
  if (w.crimeT > 0) return;
  const live = w.crimes.filter((c) => c.after <= 0), duelDue = w.act < 2 && jobsNow(w) >= (w.act + 1) * (w.mode === 'endless' ? T.endless.perAct : C.perAct);
  if (duelDue) {
    if (live.some((c) => c.kind === 'duel' || !c.wait)) return;
    for (const c of live) drop(w, c);
    startCrime(w, 'duel', true);
  } else if (w.grip > 0 && live.length < (w.solved ? 2 : 1) && !live.some((c) => c.kind === 'duel')) { // two calls at once: pick your job
    if (!w.bag.length) { // whatever came last goes to the back of the new queue
      const old = w.trail.map((t) => t.kind); w.bag = (w.area === 'port' ? shuffled(w) : bagWest(w)).sort((a, b) => +old.includes(a) - +old.includes(b));
    }
    w.crimeT = 1;
    const next = Math.max(0, w.bag.findIndex((k) => !tooFar(w, k)));
    if (!w.crimes.some((c) => c.kind === w.bag[next])) startCrime(w, w.bag.splice(next, 1)[0], true); // never two of a kind: wait for the other to clear
  }
}

/** Take a call off the map without anybody winning it. */
function drop(w: World, c: Crime) {
  c.state = 'lost'; c.after = 99;
  w.enemies = w.enemies.filter((e) => e.crime !== c.id); w.civs = w.civs.filter((v) => v.crime !== c.id);
}

/** Jobs with a home of their own. Nobody is sent across the whole map for one, counting from the call before, if something else will do. */
/** Built when it is first asked for: some of these files load each other, and the places may not exist yet while this one loads. */
const homes = (): Partial<Record<CrimeKind, { x: number; z: number }>> => ({ ship: SHIP, chase: CANAL_QUARTER, press: PRESS, heist: BANK, wheel: WHEEL, march: { x: MARCH.from, z: MARCH.z } });
function tooFar(w: World, k: CrimeKind) {
  const at = homes()[k], p = w.trail[w.trail.length - 1];
  return !!at && Math.hypot(at.x - p.x, at.z - p.z) > C.trek;
}

/** Every kind of job once, in a new order. */
export function shuffled(w: World): CrimeKind[] {
  const bag: CrimeKind[] = ['van', 'shakedown', 'tram', 'locks', 'roofs', 'blimp', 'party', 'parcel', 'ship', 'chase', 'press', 'heist', 'wheel', 'march'];
  const s = stream(w.seed, BAG, w.bags++);
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(nextRandom(s) * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  return bag;
}

const clearOut = (w: World, c: Crime) => { for (const e of w.enemies) if (e.crime === c.id && e.state !== 'down') { e.state = 'down'; e.t = 0; e.vy = 8; } };

/** A street party the Levy wants to bill. Keep them out of the circle until the music stops. */
function party(w: World, c: Crime, dt: number) {
  const R = C.party, crooks = w.enemies.filter((e) => e.crime === c.id && e.state !== 'down');
  c.cd -= dt;
  if (c.cd <= 0 && c.t < c.limit - 6 && crooks.length < 9) {
    c.cd = R.every;
    const from = nextRandom(w) * 6.28, n = 3 + Math.min(3, Math.floor(w.solved / 2)) + Math.min(1, moreCrew(w));
    for (let k = 0, tries = 0; k < n && tries < 50; tries++) {
      const a = from + (k - n / 2) * 0.3 + nextRandom(w) * tries * 0.12, x = c.x + Math.sin(a) * 19, z = c.z + Math.cos(a) * 19;
      if (!isOpen(x, z, 1)) continue;
      const kinds: EnemyKind[] = w.solved < 2 ? ['attendant'] : ['attendant', 'attendant', 'barrier', 'charger'];
      spawnEnemy(w, k === 0 && w.solved > 3 ? 'bruiser' : pick(w, kinds), x, z, c.id); k++;
    }
    if (c.t > 1) emit(w, 'backup', c.x, 3, c.z);
  }
  const inside = crooks.filter((e) => e.state !== 'stun' && e.state !== 'held' && Math.hypot(e.x - c.x, e.z - c.z) < 5.5).length;
  c.hp = Math.min(100, c.hp - inside * R.drain * dt + (inside ? 0 : 2 * dt));
  if (inside) c.hurt = 0.1;
  if (c.hp <= 0) return finish(w, c, false);
  if (c.t > c.limit) { finish(w, c, true); clearOut(w, c); }
}

/** A ticking parcel. Grab it and get it out over the water before it goes off. */
function parcel(w: World, c: Crime) {
  const to = c.spots[0], p = w.players.find((q) => q.id === c.carrier);
  c.hp = Math.max(0, 1 - c.t / c.limit) * 100;
  if (c.t > c.limit) { emit(w, 'boom', c.x, 1, c.z, 9); return finish(w, c, false); }
  if (!p) {
    const q = w.players.find((h) => h.ko <= 0 && h.rider < 0 && Math.hypot(h.x - c.x, h.z - c.z) < C.parcel.r && h.y - c.y < 3);
    if (q) { c.carrier = q.id; c.cd = 4; emit(w, 'carry', c.x, 2, c.z); }
    return;
  }
  if (p.ko > 0) { c.carrier = -1; c.x = p.safeX; c.z = p.safeZ; c.y = 0; return; } // dropped it
  c.x = p.x; c.y = p.y; c.z = p.z;
  c.cd -= T.dt;
  if (c.cd <= 0 && w.enemies.filter((e) => e.crime === c.id && e.state !== 'down').length < 7) {
    c.cd = 7;
    for (let n = 0; n < 2; n++) spawnEnemy(w, 'drone', p.x + p.vx * 0.8 + n * 5 - 2, p.z + p.vz * 0.8 + 4, c.id, p.y + 8).mad = true;
  }
  if (Math.hypot(p.x - to.x, p.z - to.z) < 11) {
    to.done = true; c.x = to.x; c.z = to.z; c.y = 0;
    emit(w, 'boom', to.x, 1, to.z, 12); emit(w, 'splash', to.x, 0, to.z, 3);
    finish(w, c, true); clearOut(w, c);
  }
}

function duel(w: World, c: Crime) {
  const e = w.enemies.find((q) => q.crime === c.id && q.kind === 'lieutenant' && q.state !== 'down');
  if (e) { c.hp = e.hp; c.x = e.x; c.z = e.z; return; }
  c.hp = 0;
  finish(w, c, true);
  for (const o of w.enemies) if (o.crime === c.id && o.state !== 'down') { o.state = 'down'; o.t = 0; o.vy = 9; }
}

function locks(w: World, c: Crime) {
  const left = c.spots.filter((s) => !s.done).length;
  if (left < c.hp) { const s = c.spots.filter((q) => q.done).at(-1)!; c.hp = left; score(w, 150); w.style = Math.min(100, w.style + 8); emit(w, 'lock', s.x, 1, s.z, left); }
  if (!left) finish(w, c, true); else if (c.t > c.limit) finish(w, c, false);
}

function roofs(w: World, c: Crime) {
  for (const s of c.spots) {
    if (s.done || !w.players.some((p) => p.ko <= 0 && Math.hypot(p.x - s.x, p.z - s.z) < 2.6 && Math.abs(p.y - s.y) < 2.5)) continue;
    s.done = true; score(w, 200); w.style = Math.min(100, w.style + 8);
    for (const v of w.civs) if (v.crime === c.id && Math.hypot(v.x - s.x, v.z - s.z) < 1) { v.safe = true; v.t = 0; }
    emit(w, 'rescue', s.x, s.y + 1, s.z);
  }
  c.hp = c.spots.filter((s) => !s.done).length;
  if (!c.hp) {
    finish(w, c, true);
    for (const e of w.enemies) if (e.crime === c.id && e.state !== 'down') { e.state = 'down'; e.t = 0; }
  } else if (c.t > c.limit) finish(w, c, false);
}

/** A Levy airship low over the rooftops, dropping wheel clamps. */
function blimp(w: World, c: Crime, dt: number) {
  if (c.hp <= 0) { emit(w, 'crash', c.x, c.y, c.z, 2); return finish(w, c, true); }
  if (c.t > c.limit) return finish(w, c, false);
  // Sweeps in wide curves so it never sits still, and never leaves the city.
  const { sky, near } = areaOf(w), home = Math.atan2(sky.x - c.x, sky.z - c.z);
  let turn = (home - c.angle) % (Math.PI * 2); if (turn > Math.PI) turn -= Math.PI * 2; if (turn < -Math.PI) turn += Math.PI * 2;
  c.angle += (Math.hypot(c.x - sky.x, c.z - sky.z) > 75 ? Math.sign(turn) * 0.5 : Math.sin(c.t * 0.3) * 0.25) * dt;
  c.speed = C.blimp.speed;
  c.x += Math.sin(c.angle) * c.speed * dt; c.z += Math.cos(c.angle) * c.speed * dt;
  const roof = near.at(c.x, c.z).reduce((m, i) => { const b = near.boxes[i]; return w.walls[i] !== 0 && c.x > b.x0 - 4 && c.x < b.x1 + 4 && c.z > b.z0 - 4 && c.z < b.z1 + 4 ? Math.max(m, b.top) : m; }, 0);
  c.y += (Math.max(C.blimp.y, roof + 5) - c.y) * Math.min(1, dt * 1.5);
  c.cd -= dt;
  const p = w.players.find((q) => q.ko <= 0 && q.rider < 0 && Math.hypot(q.x - c.x, q.z - c.z) < 30);
  if (p && c.cd <= 0) {
    c.cd = 1.6;
    const d = Math.hypot(p.x - c.x, p.z - c.z), v = 20, tt = Math.max(0.3, d / v), y = c.y - 2;
    w.shots.push({ id: w.nextId++, kind: 'clamp', x: c.x, y, z: c.z, px: c.x, py: y, pz: c.z, vx: (p.x + p.vx * tt * 0.5 - c.x) / tt, vz: (p.z + p.vz * tt * 0.5 - c.z) / tt, vy: (p.y + 1 - y) / tt + 7 * tt, dmg: 12, t: 0, by: c.id });
    emit(w, 'throw', c.x, y, c.z);
  }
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
    if (c.kind === 'heist') { dropTokens(w, c.x, 0, c.z, 16); clearOut(w, c); }
    return finish(w, c, true);
  }
  if (c.t > c.limit) return finish(w, c, false);
  c.stall -= dt;
  const top = c.stall > 0 ? 0 : (c.kind === 'heist' ? C.heist.speed : C.van.speed) * (0.72 + 0.28 * (c.hp / c.max));
  c.speed += Math.max(-40 * dt, Math.min(11 * dt, top - c.speed));

  const { roadsX: ROADS_X, roadsZ: ROADS_Z } = areaOf(w), tx = ROADS_X[c.toI], tz = ROADS_Z[c.toJ], dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz), go = c.speed * dt;
  if (d <= go + 0.05) {
    c.x = tx; c.z = tz;
    const back = [c.fromI, c.fromJ], lead = nearestHero(w, c);
    let best = -Infinity, bi = c.fromI, bj = c.fromJ;
    for (const [i, j] of exits(w, c.toI, c.toJ)) {
      if (i === back[0] && j === back[1]) continue;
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
  for (const o of w.props) if ((o.state === 'rest' || o.state === 'drive') && Math.abs(o.z - c.z) < 2.6 && Math.abs(o.x - nose) < 1.6 && o.y < 2) {
    c.hp -= o.kind === 'car' ? 14 : 3; o.state = 'flying'; o.vx = 13; o.vy = 8; o.vz = o.z >= c.z ? 9 : -9;
    emit(w, 'crash', o.x, 1.5, o.z);
  }
}
