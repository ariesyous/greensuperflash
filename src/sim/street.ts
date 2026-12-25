import { T } from '../config/tuning';
import { HIGH_ROAD, HQ, LOW_ROAD, TABLES } from './mainland';
import { CITY, DECK, isOpen, isWater, MAZES, OUTPOSTS, SHOPS, TRIALS } from './city';
import { dropTokens, emit, heal, score } from './combat';
import { spawnEnemy } from './enemies/levy';
import { chip } from './grip';
import { nextRandom } from './rng';
import { rule } from './surcharge';
import { provoke } from './wanted';
import { nearestHero } from './who';
import type { World } from './types';
import { lv } from './upgrades';

/** A plain number, because Infinity does not survive being saved as JSON. */
const FOREVER = 1e9;

/** Tokens laid out along the fun routes: the raised road, the canal, rooftops and out over the sea. */
export function layPickups(w: World) {
  const add = (x: number, y: number, z: number, kind: 'token' | 'snack' = 'token') => w.pickups.push({ id: w.nextId++, x, y, z, kind, t: FOREVER });
  for (let x = DECK.x0 + 6; x < DECK.x1; x += 9) add(x, DECK.top, 72);
  for (let z = 14; z < 190; z += 11) if (isWater(-105, z)) add(-105, 0, z);
  for (let a = 0; a < 14; a++) add(150 + Math.sin(a * 0.45) * 12, 0, -60 + a * 9);
  for (let x = -40; x < 80; x += 12) if (isWater(x, -112)) add(x, 0, -112);
  CITY.forEach((b, i) => { if (b.base === 0 && b.top > 5 && b.top < 18 && i % 5 === 0) add((b.x0 + b.x1) / 2 - 1.5, b.top, (b.z0 + b.z1) / 2 - 1.5); });
  for (const m of MAZES) for (let k = 0; k < 6; k++) add(m.x + Math.sin(k * 1.05) * 1.5, 0, m.z + Math.cos(k * 1.05) * 1.5); // the middle of a maze ought to be worth finding
  for (const [x, z] of [[-196, 92], [171, -99], [0, -99], [-170, 60], [0, 160], [165, 64]]) if (!isWater(x, z)) { add(x, 0, z, 'snack'); for (let k = 0; k < 5; k++) add(x + Math.sin(k * 1.26) * 2.5, 0, z + Math.cos(k * 1.26) * 2.5); }
}

/** The same for the mainland, laid out when a hero first gets there. */
export function layWest(w: World) {
  const add = (x: number, y: number, z: number, kind: 'token' | 'snack' = 'token') => w.pickups.push({ id: w.nextId++, x, y, z, kind, t: FOREVER });
  for (let x = -200; x > -262; x -= 9) add(x, 0, 34 + Math.sin(x * 0.12) * 3);
  for (let z = LOW_ROAD.z0 + 6; z < LOW_ROAD.z1; z += 9) add(-348, LOW_ROAD.top, z);
  for (let x = HIGH_ROAD.x0 + 8; x < HIGH_ROAD.x1 - 4; x += 10) add(x, HIGH_ROAD.top, 56);
  for (const t of TABLES) for (let k = 0; k < 6; k++) add(t.x + Math.sin(k * 1.05) * 3.4, 0, t.z + Math.cos(k * 1.05) * 3.4);
  for (let k = 0; k < 5; k++) { add(-450, HQ.terrace, 14 + k * 10); add(-477, HQ.roof, 22 + k * 6); }
  for (let z = -40; z < 110; z += 13) add(-257 - (z % 2), 0, z);
  for (const [x, z] of [[-350, -81], [-280, 66], [-480, 70], [-430, 74]]) if (isOpen(x, z, 0.5)) add(x, 0, z, 'snack');
}

function stepPickups(w: World, dt: number) {
  const pull = 2 + lv(w, 'change') * 4;
  for (const k of w.pickups) {
    if (k.t < FOREVER) k.t -= dt;
    for (const p of w.players) {
      if (p.ko > 0 || p.rider >= 0) continue;
      const dx = p.x - k.x, dy = p.y + 0.6 - k.y, dz = p.z - k.z, d = Math.hypot(dx, dy, dz);
      if (d > pull + 1.5) continue;
      if (d < 1.9) {
        k.t = -1;
        if (k.kind === 'token') { w.tokens++; w.score += 5; emit(w, 'token', k.x, k.y + 0.6, k.z); }
        else { heal(w, p, 40); emit(w, 'snack', k.x, k.y + 1, k.z, 0, 'SNACK BREAK'); }
        break;
      }
      const s = Math.min(1, (22 * dt) / d); k.x += dx * s; k.y += dy * s; k.z += dz * s;
    }
  }
  w.pickups = w.pickups.filter((k) => k.t > 0);
}

function stepOutposts(w: World) {
  OUTPOSTS.forEach((o, i) => {
    const s = w.outposts[i], id = -100 - i;
    if (s.done) return;
    const d = Math.min(...w.players.map((p) => Math.hypot(p.x - o.x, p.z - o.z)));
    if (!s.spawned) {
      if (d > T.outpost.wake || w.phase !== 'city' || w.enemies.length > 12) return;
      s.spawned = true;
      const extra = (['booter', 'barrier', 'charger', 'drone'] as const)[Math.min(3, Math.floor(nextRandom(w) * (1.5 + w.act * 1.3)))];
      spawnEnemy(w, 'attendant', o.x + 3, o.z + 2, id); spawnEnemy(w, 'attendant', o.x - 3, o.z + 2, id); spawnEnemy(w, extra, o.x, o.z - 3, id, extra === 'drone' ? 5 : 0);
      if (rule(w, 'patrols')) spawnEnemy(w, 'bruiser', o.x, o.z + 4, id);
    } else if (!w.enemies.some((e) => e.crime === id && e.state !== 'down')) {
      s.done = true;
      score(w, 400); w.meter = Math.min(100, w.meter + 10); chip(w, T.grip.booth); provoke(w, T.wanted.booth);
      dropTokens(w, o.x, 0.2, o.z, T.outpost.tokens);
      w.pickups.push({ id: w.nextId++, x: o.x, y: 0, z: o.z, kind: 'snack', t: 40 });
      emit(w, 'outpost', o.x, 2, o.z);
    } else if (d > 90) { // left behind: pack up and reset
      w.enemies = w.enemies.filter((e) => e.crime !== id); s.spawned = false;
    }
  });
}

function stepTrials(w: World, dt: number) {
  if (!w.trial) {
    if (w.phase !== 'city' || w.crimes.some((c) => !c.wait && c.after <= 0)) return;
    for (const p of w.players) {
      if (!p.ground || p.ko > 0) continue;
      const i = TRIALS.findIndex((t, n) => !w.trialsDone[n] && Math.hypot(t.x - p.x, t.z - p.z) < 2.2 && p.y < 2);
      if (i < 0) continue;
      w.trial = { i, gate: 0, t: TRIALS[i].time + 2 }; emit(w, 'trialStart', p.x, p.y + 1, p.z, 0, TRIALS[i].name);
      return;
    }
    return;
  }
  const t = w.trial, g = TRIALS[t.i].gates[t.gate], p = nearestHero(w, g); // in co-op either hero can take the next hoop
  t.t -= dt;
  if (Math.hypot(p.x - g.x, (p.y + 1 - (g.y + 1.6)) * 0.8, p.z - g.z) < T.trial.reach) {
    t.gate++; t.t = TRIALS[t.i].time;
    emit(w, 'gate', g.x, g.y + 1.6, g.z, t.gate);
    if (t.gate >= TRIALS[t.i].gates.length) {
      w.trialsDone[t.i] = true; w.trial = null; w.tokens += T.trial.tokens; w.meter = Math.min(100, w.meter + 40);
      score(w, 800); emit(w, 'trialWon', p.x, p.y + 1, p.z, T.trial.tokens);
    }
  } else if (t.t <= 0) { w.trial = null; emit(w, 'trialLost', p.x, p.y + 1, p.z); }
}

export const shopPrice = (w: World) => T.shop.price + w.bought * T.shop.step;

function stepShops(w: World) {
  let i = -1, p = w.players[0];
  for (const q of w.players) if (i < 0) { i = SHOPS.findIndex((s) => Math.hypot(s.x - q.x, s.z - q.z) < 3 && q.y < 1.5); p = q; }
  if (i < 0) { w.atShop = -1; return; }
  if (w.atShop === i || w.phase !== 'city') return;
  w.atShop = i;
  if (w.tokens < shopPrice(w)) { emit(w, 'denied', p.x, p.y + 3, p.z, 0, `NEED ${shopPrice(w)} TOKENS`); return; }
  w.tokens -= shopPrice(w); w.bought++; w.picks++; w.offerT = 0.1; w.bias = 'hero';
}

export function stepStreet(w: World, dt: number) {
  stepPickups(w, dt);
  if (w.mode !== 'rush') { stepOutposts(w); stepTrials(w, dt); } // one thing at a time
  stepShops(w);
}

/** Where traffic turns round on the two streets that run into the Gardens. */
export const SHORT = 58;
/** Spots where traffic can start, one per through road. */
export const TRAFFIC = [-125, -51, -17, 17, 51, 85].map((x) => ({ route: 2, at: x })).concat([-34, 34].map((z) => ({ route: 1, at: z })));
/** The mainland's streets, and where each one stops. */
export const TRAFFIC_WEST = [
  { route: 2, at: -288, from: -48, to: 118 }, { route: 2, at: -328, from: -48, to: 118 }, { route: 2, at: -368, from: -48, to: 118 }, { route: 2, at: -408, from: -48, to: 118 },
  { route: 1, at: 34, from: -404, to: -290 }, { route: 1, at: -50, from: -490, to: -290 }, { route: 1, at: 120, from: -490, to: -290 },
];
export const roomFor = (x: number, z: number) => isOpen(x, z, 0.9);
