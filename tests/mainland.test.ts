import { describe, expect, it } from 'vitest';
import { AREAS } from '../src/sim/area';
import { choosing } from '../src/sim/bridge';
import { startBoss } from '../src/sim/boss';
import { districtAt, FIXTURES, isOpen, isWater, SHOPS, WEST } from '../src/sim/city';
import { floorAt } from '../src/sim/collision';
import { hurtPlayer } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
import { ROUTE, routeAt } from '../src/sim/crimes/west';
import { ENTRY, GUNS, LIFTS, OUTPOSTS_WEST, ROADS_WX, ROADS_WZ, SHORE, SHOPS_WEST, SPOTS_WEST, STANDS, TRIALS_WEST, VAULT } from '../src/sim/mainland';
import { timetable } from '../src/sim/movers';
import { HEROES, NO_INPUT, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { across, atBridge } from './helpers';

const hold = (w: World, seconds: number, i = NO_INPUT) => { for (let n = 0; n < seconds * 60; n++) step(w, w.players.map(() => i)); };

describe('the mainland layout', () => {
  const open = (s: { x: number; z: number }, pad: number, what: string) => expect(isOpen(s.x, s.z, pad), `${what} ${JSON.stringify(s)}`).toBe(true);
  it('keeps every activity on clear, dry ground', () => {
    SPOTS_WEST.forEach((s) => open(s, 4, 'fight')); OUTPOSTS_WEST.forEach((s) => open(s, 4, 'outpost')); SHOPS_WEST.forEach((s) => open(s, 2, 'shop')); TRIALS_WEST.forEach((s) => open(s, 1.5, s.name));
    expect(SHOPS.length).toBeGreaterThan(SHOPS_WEST.length);
    for (let s = 0; s < ROUTE; s += 3) { const q = routeAt(s); open(q, 1.6, 'convoy'); }
    for (const t of TRIALS_WEST) for (const g of t.gates) expect(WEST.some((b) => g.x > b.x0 && g.x < b.x1 && g.z > b.z0 && g.z < b.z1 && g.y + 1 < b.top && g.y + 1 > b.base), JSON.stringify(g)).toBe(false);
    const here = FIXTURES.filter((f) => f.x < SHORE); expect(here.length).toBeGreaterThan(30);
    expect(new Set(here.map((f) => districtAt(f.x, f.z))).size).toBeGreaterThan(1);
    for (const p of across().props) open(p, 0.4, p.kind);
  });
  it('has no building in the water or across a street', () => {
    for (const b of WEST) if (!b.base) for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) expect(isWater(x, z), JSON.stringify(b)).toBe(false);
    const { hasRoad } = AREAS.mainland;
    ROADS_WX.forEach((x, i) => ROADS_WZ.forEach((z, j) => {
      let ways = 0;
      for (const [a, c] of [[i + 1, j], [i, j + 1], [i - 1, j], [i, j - 1]]) {
        if (ROADS_WX[a] === undefined || ROADS_WZ[c] === undefined || !hasRoad(i, j, a, c)) continue;
        ways++;
        for (let k = 0; k <= 1; k += 0.1) open({ x: x + (ROADS_WX[a] - x) * k, z: z + (ROADS_WZ[c] - z) * k }, 2, `road ${i},${j} to ${a},${c}`);
      }
      expect(ways === 0 || ways > 1, `${i},${j}`).toBe(true);
    }));
  });
  it('puts guns and alarms on top of something', () => {
    const w = across();
    for (const g of [...GUNS, ...VAULT.alarms, ...STANDS]) expect(floorAt(w, g.x, g.z, g.y + 0.3), JSON.stringify(g)).toBe(g.y);
  });
  it('throws every hero from each launch pad onto the ledge above', () => {
    for (const hero of HEROES) for (const l of LIFTS) {
      const w = across(3, 1, hero), p = w.players[0]; w.guns = []; w.time = 0;
      Object.assign(p, { x: l.x, y: l.y, z: l.z, vx: 0, vy: 0, vz: 0, ground: true });
      let top = 0; for (let n = 0; n < 130; n++) { step(w, [NO_INPUT]); top = Math.max(top, p.y); if (n > 20 && p.ground) break; }
      expect(p.y, `${hero} ${JSON.stringify(l)} reached ${top.toFixed(1)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeGreaterThanOrEqual(l.y + l.up - 0.1);
    }
  });
});

describe('crossing the bridge', () => {
  it('asks once the boss is beaten, and staying wins the run', () => {
    const w = atBridge(); expect(choosing(w)).toBe(true); expect(w.phase).toBe('boss');
    const t = w.time; hold(w, 2); expect(w.time).toBe(t); // takes as long as it takes
    step(w, [{ ...NO_INPUT, pick: 2 }]); expect(choosing(w)).toBe(true);
    step(w, [{ ...NO_INPUT, pick: 0 }]); expect(w).toMatchObject({ phase: 'won', area: 'port', offer: null });
  });
  it('is only for classic runs, and never for the day\'s run', () => {
    for (const o of [{ mode: 'endless' as const }, { day: 20000 }]) { const w = createWorld(1, 1, o); startBoss(w); w.boss!.state = 'dead'; w.boss!.t = 9; step(w, []); expect(choosing(w)).toBe(false); }
  });
  it('takes everything you have learned, and leaves the port behind', () => {
    const w = atBridge(4); w.up = { strong: 2 }; w.wanted.level = 3.4; w.tokens = 50; w.players[0].hp = 20;
    step(w, [{ ...NO_INPUT, pick: 1 }]);
    expect(w).toMatchObject({ phase: 'city', area: 'mainland', up: { strong: 2 }, tokens: 50, boss: null, banked: 5000, finale: 'chief' }); expect(w.wanted.level).toBeCloseTo(3.4, 1);
    expect(w.players[0]).toMatchObject({ x: ENTRY.x, hp: 100 }); expect(w.props.every((p) => p.x < SHORE)).toBe(true); expect(JSON.parse(JSON.stringify(w))).toEqual(w);
    w.picks = 0; hold(w, 4, { ...NO_INPUT, mx: -1 }); expect(w.players[0].x).toBeLessThan(-262); expect(w.crimes[0].kind).toBe('convoy');
    hold(w, 6, { ...NO_INPUT, mx: 1 }); expect(w.players[0].x).toBeLessThanOrEqual(AREAS.mainland.bounds.x1); // there is no going back
  });
  it('keeps the first win when a run ends over there', () => {
    const w = across(1, 1, 'quickstep', { rules: { count: 3 } }); w.lives = 1; w.score = 5000; const p = w.players[0]; p.invuln = 0;
    hurtPlayer(w, p, 500, 0, 1, 0); expect(w.score).toBeLessThan(5000); hold(w, 3);
    expect(w).toMatchObject({ phase: 'lost', banked: 5000 }); expect(w.score).toBeGreaterThanOrEqual(5000);
  });
});

describe('getting about over there', () => {
  it('carries whoever stands on a lorry or a train, and runs over whoever does not move', () => {
    const w = across(), p = w.players[0]; w.guns = []; hold(w, 1);
    const m = timetable(w.time).find((q) => q.kind === 'truck' && q.v > 0 && q.x < -330)!, from = { x: m.x, id: m.id };
    Object.assign(p, { x: m.x, y: m.top, z: m.z, vx: 0, vy: 0, vz: 0, ground: true }); hold(w, 1.5);
    const now = timetable(w.time).find((q) => q.id === from.id)!; expect(now.x - from.x).toBeGreaterThan(20); expect(Math.abs(p.x - now.x)).toBeLessThan(1); expect(p.y).toBe(now.top);
    Object.assign(p, { x: -400, y: 0, z: -66, vx: 0, vy: 0, vz: 0, hp: 100, invuln: 0 }); hold(w, 28); expect(p.z).not.toBeCloseTo(-66, 0);
  });
  it('turns a rooftop gun on its owners', () => {
    const w = across(), p = w.players[0], g = w.guns[0]; Object.assign(p, { x: -368, z: 34, y: 0 }); hold(w, 1);
    for (let n = 0; n < 400 && w.guns.every((q) => q.aim < 0); n++) step(w, [NO_INPUT]);
    expect(w.guns.some((q) => q.aim >= 0)).toBe(true); g.hp = 0; expect(g.hp).toBe(0);
  });
  it('gives each of its jobs a way to be won and a way to be lost', () => {
    for (const kind of ['convoy', 'runaway', 'breakin'] as const) {
      const lost = across(), a = startCrime(lost, kind); lost.players[0].x = -200; for (let n = 0; n < 60 * 120 && a.state === 'active'; n++) { lost.enemies = []; step(lost, [NO_INPUT]); }
      expect(a.state, kind).toBe('lost'); expect(lost.notices).toBe(1);
      const won = across(), c = startCrime(won, kind); for (const s of c.spots) s.done = true; step(won, [NO_INPUT]); expect(c.state, kind).toBe('won');
      expect(won.free).toEqual([{ convoy: 'interchange', runaway: 'railyard', breakin: 'heights' }[kind]]);
    }
  });
});
