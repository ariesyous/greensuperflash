import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { BANK, BOUNCERS, CANAL_QUARTER, CITY, CRANES, districtAt, FIGHT_SPOTS, isMolten, isOpen, isWater, MARCH, MAZES, MOLTEN, PRESS, rideAt, RIDES, ROADS_X, ROADS_Z, ROOFS, SHOPS, SPRINKLERS, WHEEL } from '../src/sim/city';
import { floorAt, SHIP } from '../src/sim/collision';
import { strike } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
import { furnaceOpen, stoking } from '../src/sim/crimes/press';
import { heldBy } from '../src/sim/crimes/march';
import { motors, riders } from '../src/sim/crimes/wheel';
import { spraying } from '../src/sim/rigging';
import { castingOff, timeLeft } from '../src/sim/crimes/ship';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { Btn, type CrimeKind, type World } from '../src/sim/types';
import { createWorld } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const still = () => { const w = quiet(); w.bagT = 1e9; return w; };
const job = (kind: CrimeKind) => { const w = still(), c = startCrime(w, kind); c.surprise = -1; return { w, c }; };

describe('dock cranes', () => {
  const under = (w: World) => { const c = w.cranes[1]; return { x: CRANES[1].x, z: c.z }; };
  it('leave you alone until you linger, then drop on crooks and heroes alike', () => {
    const w = still(), far = place(w, 0, 17); expect(run(w, 5).some((e) => e.k === 'creak')).toBe(false); expect(far.hp).toBe(T.playerHp);
    w.cranes[1].a = Math.PI / 2; run(w, 0.05); // swung over the street
    const s = under(w); place(w, s.x, s.z); const e = spawnEnemy(w, 'bruiser', s.x + 1.5, s.z, -1); e.state = 'stun'; e.t = -9; const hp = e.hp;
    const seen = run(w, 2); expect(seen.some((q) => q.k === 'creak')).toBe(true); expect(seen.filter((q) => q.k === 'cargo').length).toBe(1);
    expect(e.hp).toBeLessThan(hp - T.crane.dmg * 0.8); expect(far.hp).toBeLessThan(T.playerHp); expect(w.cranes[1].state).toBe('hoist');
  });
  it('give enough warning to walk out from under them', () => {
    const w = still(); w.cranes[1].a = Math.PI / 2; run(w, 0.05); const s = under(w), p = place(w, s.x, s.z - 1);
    run(w, 3, () => input({ mx: w.cranes[1].state === 'hang' ? 0 : 1 })); expect(p.hp).toBe(T.playerHp); expect(w.cranes[1].state).toBe('hoist');
  });
  it('drop at once when the box is hit, and get a new one later', () => {
    const w = still(), p = place(w, 0, 17), c = w.cranes[1]; strike(w, p, CRANES[1].x, c.y - 1, c.z, 2, 10, 0, null, null); expect(c.state).toBe('fall'); expect(c.by).toBe(p.id);
    run(w, T.crane.hoist + 2); expect(c.state).toBe('hang');
  });
  it('reach the stern of the smuggler\'s ship', () => { expect(CRANES.some((c) => c.x === SHIP.x)).toBe(true); expect(CRANES[1].z - T.crane.reach).toBeLessThan(SHIP.z + SHIP.len / 2 - 4); expect(FIGHT_SPOTS.length).toBeGreaterThan(0); });
});

describe('awnings and washing lines', () => {
  it('hang only in the Canal Quarter, clear of buildings', () => {
    expect(BOUNCERS.filter((b) => b.kind === 'awning').length).toBeGreaterThan(40); expect(BOUNCERS.filter((b) => b.kind === 'line').length).toBeGreaterThan(20);
    for (const b of BOUNCERS) { expect(districtAt(b.x, b.z)).toMatch(/oldtown|foundry|downtown/); expect(CITY.some((q) => q.top > b.y && b.x > q.x0 && b.x < q.x1 && b.z > q.z0 && b.z < q.z1), JSON.stringify(b)).toBe(false); }
  });
  const drop = (kind: 'awning' | 'line', buttons = 0) => { const w = still(), b = BOUNCERS.find((q) => q.kind === kind)!, p = place(w, b.x, b.z, b.y + 1.5); p.ground = false; p.prev = buttons; let top = 0; const seen = run(w, 1.2, () => { top = Math.max(top, p.y); return input({ buttons }); }); return { top, b, seen }; };
  it('throw you high enough to reach the roofs, and higher with jump held', () => {
    for (const kind of ['awning', 'line'] as const) { const a = drop(kind); expect(a.seen.some((e) => e.k === 'bounce')).toBe(true); expect(a.top).toBeGreaterThan(8); expect(drop(kind, Btn.Jump).top).toBeGreaterThan(a.top + 2); }
  });
  it('do not catch anyone walking underneath', () => { const w = still(), b = BOUNCERS.find((q) => q.kind === 'line')!; place(w, b.x, b.z); expect(run(w, 1).some((e) => e.k === 'bounce')).toBe(false); });
  it('bounce crooks too', () => { const w = still(), b = BOUNCERS[0]; place(w, 0, 17); spawnEnemy(w, 'attendant', b.x, b.z, -1, b.y + 4); expect(run(w, 1).some((e) => e.k === 'bounce' && e.n === 1)).toBe(true); });
});

describe('smuggler\'s ship', () => {
  it('waits, casts off, and gets away exactly when the clock says', () => {
    const { w, c } = job('ship'); w.players[0].invuln = 1e9; expect(c.home).toBe('docks'); const all = timeLeft(c); expect(all).toBeCloseTo(T.crimes.ship.limit, 0);
    run(w, castingOff(c) - 0.5); expect(c.z).toBe(SHIP.z); const seen = run(w, 3); expect(seen.some((e) => e.k === 'horn')).toBe(true); expect(c.z).toBeLessThan(SHIP.z);
    run(w, all, undefined, () => c.after > 0); expect(c.state).toBe('lost'); expect(c.t).toBeGreaterThan(all - 1); expect(c.t).toBeLessThan(all + 4); expect(w.notices).toBe(1);
  });
  it('is slowed by every engine and stopped by the last', () => {
    const { w, c } = job('ship'), p = place(w, 0, 17); w.enemies = []; const was = timeLeft(c);
    const smash = (n: number) => { const s = c.spots[n]; strike(w, p, s.x, s.y, s.z, 1, 9999, 0, null, null); expect(s.done).toBe(true); };
    smash(0); expect(timeLeft(c)).toBeGreaterThan(was * 1.3); smash(1); expect(c.after).toBe(0); smash(2); run(w, 0.05); expect(c.state).toBe('won'); expect(w.free).toContain('docks');
  });
  it('carries whoever is on deck, and stays afloat until they step off', () => {
    const { w, c } = job('ship'); w.enemies = []; c.t = c.limit * T.crimes.ship.moored; const p = place(w, c.x + 3, c.z, SHIP.top); p.ground = true;
    run(w, 6); expect(p.y).toBeCloseTo(SHIP.top); expect(p.z - c.z).toBeCloseTo(0, 0); expect(c.z).toBeLessThan(SHIP.z - 1);
    c.spots.forEach((s) => { s.done = true; }); run(w, 10); w.offer = null; w.picks = 0; expect(p.y).toBeCloseTo(SHIP.top); expect(w.crimes).toContain(c);
    place(w, 0, 17); run(w, 5); expect(w.crimes).not.toContain(c); expect(floorAt(w, c.x, c.z, 5)).toBe(0);
  });
  it('has a crew that stays aboard by itself', () => {
    const { w, c } = job('ship'); place(w, -27, -72); w.players[0].invuln = 1e9; const deck = w.enemies.filter((e) => e.y > 1); expect(deck.length).toBeGreaterThan(2);
    run(w, 8); for (const e of deck) { expect(e.y).toBeGreaterThan(1); expect(Math.abs(e.x - c.x)).toBeLessThan(SHIP.wid / 2); }
  });
  it('has engines you cannot walk through', () => {
    const { w, c } = job('ship'), s = c.spots[1]; w.enemies = []; const p = place(w, s.x, s.z + 5, SHIP.top); p.ground = true; let inside = 0;
    run(w, 1.5, () => { if (Math.hypot(p.x - s.x, p.z - s.z) < 0.9 && p.y < SHIP.top + 1.9) inside++; return input({ mz: -1 }); }); expect(inside).toBe(0); // over the top is fine
  });
  it('sails through open water', () => { for (let x = -32; x <= -22; x++) for (let z = SHIP.z - SHIP.len / 2 - T.crimes.ship.run; z < -77; z++) expect(isWater(x, z)).toBe(true); });
});

describe('rooftop chase', () => {
  it('has a way from every roof to every other', () => { const seen = new Set([0]), next = [0]; while (next.length) for (const i of ROOFS[next.pop()!].near) if (!seen.has(i)) { seen.add(i); next.push(i); } expect(seen.size).toBe(ROOFS.length); });
  it('never touches the street, and moves smoothly', () => {
    const { w, c } = job('chase'), p = w.players[0]; p.invuln = 1e9; expect(c.home).toBe('oldtown'); let was = { x: c.x, y: c.y, z: c.z }, went = 0;
    run(w, 40, () => { place(w, c.x + 9, c.z); const d = Math.hypot(c.x - was.x, c.z - was.z); went += d; expect(d).toBeLessThan(0.6); expect(Math.abs(c.y - was.y)).toBeLessThan(0.8); expect(c.y).toBeGreaterThanOrEqual(4); was = { x: c.x, y: c.y, z: c.z }; return input(); });
    expect(went).toBeGreaterThan(200);
  });
  it('takes three catches, with a head start after each', () => {
    const { w, c } = job('chase'), p = place(w, 0, 17); let slips = 0;
    for (let n = 0; n < 3; n++) { strike(w, p, c.x, c.y, c.z, 2, 9999, 0, null, null); const seen = run(w, 0.05); slips += seen.filter((e) => e.k === 'giveslip').length; if (n < 2) { expect(strike(w, p, c.x, c.y, c.z, 2, 50, 0, null, null)).toBe(0); run(w, T.crimes.chase.slip + 0.2); } }
    expect(slips).toBe(2); expect(c.state).toBe('won'); expect(w.free).toContain('oldtown');
  });
  it('is lost when the time runs out', () => { const { w, c } = job('chase'); place(w, 0, 17); c.limit = 1; run(w, 1.2); expect(c.state).toBe('lost'); });
});

describe('molten metal', () => {
  const pool = MOLTEN[0], mid = { x: (pool.x0 + pool.x1) / 2, z: (pool.z0 + pool.z1) / 2 };
  it('lies in the Foundry, clear of streets and buildings', () => {
    for (const m of MOLTEN) for (const x of [m.x0, m.x1]) for (const z of [m.z0, m.z1]) {
      expect(districtAt(x, z)).toBe('foundry'); expect(CITY.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1), JSON.stringify(m)).toBe(false);
      expect(Math.min(...ROADS_X.map((r) => Math.abs(r - x)), ...ROADS_Z.map((r) => Math.abs(r - z)))).toBeGreaterThan(6);
    }
  });
  it('burns a hero once and throws them clear', () => {
    const w = still(), p = place(w, mid.x, mid.z); w.players[0].hero = w.players[0].base = 'tonnage'; const seen = run(w, 2);
    expect(seen.filter((e) => e.k === 'sizzle').length).toBeLessThanOrEqual(2); expect(isMolten(p.x, p.z)).toBe(false); expect(p.hp).toBeLessThan(T.playerHp); expect(p.hp).toBeGreaterThan(70);
  });
  it('lets a sprint skim across', () => {
    const w = still(), p = place(w, mid.x, pool.z0 - 1); p.vz = 38; const seen = run(w, 0.5, () => input({ mz: 1 })); expect(p.z).toBeGreaterThan(pool.z0 + 8); expect(seen.some((e) => e.k === 'sizzle')).toBe(false); expect(p.hp).toBe(T.playerHp);
  });
  it('finishes off an ordinary crook, and a walking one goes round', () => {
    const w = still(); place(w, 0, 17); const e = spawnEnemy(w, 'attendant', mid.x, mid.z, -1, 2); e.state = 'stun'; e.t = -5; expect(run(w, 1).some((q) => q.k === 'down')).toBe(true);
    const v = still(), p = place(v, pool.x1 + 3, mid.z); p.invuln = 1e9; const o = spawnEnemy(v, 'attendant', pool.x0 - 3, mid.z, -1); o.mad = true; expect(run(v, 4).some((q) => q.k === 'sizzle')).toBe(false); expect(o.hp).toBe(o.max);
  });
});

describe('coin press', () => {
  const hit = (w: World, d = 9999) => strike(w, w.players[0], PRESS.x, 0.8, PRESS.front - 0.6, 1, d, 0, null, null);
  it('blows if it is left alone, sooner with stokers', () => {
    const a = job('press'); a.w.players[0].invuln = 1e9; expect(a.c.home).toBe('foundry'); expect(stoking(a.w, a.c)).toBeGreaterThan(2); place(a.w, 0, 17); run(a.w, 90, undefined, () => a.c.after > 0); expect(a.c.state).toBe('lost'); expect(a.w.notices).toBe(1);
    const b = job('press'); b.w.enemies = []; place(b.w, 0, 17); run(b.w, 120, undefined, () => b.c.after > 0); expect(b.c.state).toBe('lost'); expect(b.c.t).toBeGreaterThan(a.c.t * 1.5); expect(b.c.t).toBeCloseTo(T.crimes.press.limit, 0);
  });
  it('is only soft while the furnace is open', () => {
    const { w, c } = job('press'); w.enemies = []; place(w, 0, 17); const was = c.hp; hit(w, 50); const open = was - c.hp; c.stall = T.crimes.press.open + T.crimes.press.warn + 0.1; expect(furnaceOpen(c)).toBe(false); const mid = c.hp; hit(w, 50); expect(mid - c.hp).toBeLessThan(open * 0.3);
  });
  it('vents twice, bringing stokers, then pays out', () => {
    const { w, c } = job('press'); w.enemies = []; place(w, 0, 17); c.gauge = 40; c.hp = c.max * 0.6; const seen = run(w, 0.05); expect(seen.some((e) => e.k === 'steam')).toBe(true); expect(c.gauge).toBeLessThan(30); expect(w.enemies.length).toBeGreaterThan(2);
    for (const e of w.enemies) expect(isMolten(e.x, e.z)).toBe(false);
    c.hp = c.max * 0.3; run(w, 0.05); expect(c.waves).toBe(0); hit(w); run(w, 0.05); expect(c.state).toBe('won'); expect(w.free).toContain('foundry'); expect(w.pickups.filter((k) => Math.hypot(k.x - PRESS.x, k.z - PRESS.front) < 9).length).toBeGreaterThan(15);
  });
  it('shakes anyone standing by, but not those in the air', () => {
    const go = (y: number) => { const { w, c } = job('press'); w.enemies = []; const p = place(w, PRESS.x, PRESS.front - 5, y); c.stall = T.crimes.press.open + T.crimes.press.warn - 0.02; run(w, 0.1); return p.hp; };
    expect(go(0)).toBeLessThan(T.playerHp); expect(go(2.5)).toBe(T.playerHp);
  });
});

describe('bank heist', () => {
  it('opens onto a clear street, with the van parked across it', () => { const { c } = job('heist'); expect(c.home).toBe('downtown'); expect(isOpen(c.x, c.z, 2)).toBe(true); expect(isOpen(BANK.x, BANK.z - 3, 1)).toBe(true); });
  it('turns into a chase when the crew is down, and a quick one means a weaker van', () => {
    const go = (g: number) => { const { w, c } = job('heist'); place(w, 0, 17); w.enemies = []; c.gauge = g; const seen = run(w, 0.05); expect(seen.some((e) => e.k === 'getaway')).toBe(true); expect(c.waves).toBe(0); expect(c.after).toBe(0); return { w, c }; };
    const a = go(5), b = go(90); expect(a.c.max).toBeLessThan(b.c.max * 0.75);
    run(a.w, 3); expect(Math.hypot(a.c.x - BANK.x, a.c.z + 34)).toBeGreaterThan(15); a.c.hp = 0; run(a.w, 0.05); expect(a.c.state).toBe('won'); expect(a.w.free).toContain('downtown');
    run(b.w, T.crimes.heist.limit + 1, undefined, () => b.c.after > 0); expect(b.c.state).toBe('lost');
  });
  it('leaves by itself once the vault gives, and the crew stays to fight', () => { const { w, c } = job('heist'); place(w, 120, 140); const seen = run(w, 45, undefined, () => !c.waves); expect(c.waves).toBe(0); expect(seen.find((e) => e.k === 'getaway')?.n).toBe(1); expect(w.enemies.length).toBeGreaterThan(2); });
  it('cannot be cut short by wrecking the parked van', () => { const { w, c } = job('heist'), p = place(w, 0, 17); w.enemies.forEach((e) => { e.z = -200; }); expect(strike(w, p, c.x, 0.5, c.z, 2, 500, 0, null, null)).toBe(0); });
});

describe('downtown traffic', () => {
  const car = (x: number) => { const w = createWorld(1); w.crimeT = w.bagT = 1e9; const o = w.props.find((q) => q.state === 'drive' && q.route === 2)!; w.props = [o]; o.x = x + o.dir * 1.7; o.z = 0; o.vx = o.vz = 0; return { w, o }; };
  it('is faster than elsewhere, and does not brake for crooks', () => {
    const a = car(51), b = car(-125); place(a.w, 30, 0); place(b.w, -110, 0); run(a.w, 2); run(b.w, 2); expect(Math.abs(a.o.vz)).toBeGreaterThan(Math.abs(b.o.vz) * 1.3);
    const { w, o } = car(51); place(w, 30, 0); o.vz = o.dir * 14; const e = spawnEnemy(w, 'attendant', o.x, o.dir * 9, -1); e.state = 'stun'; e.t = -9; const was = e.hp; run(w, 1); expect(e.hp).toBeLessThan(was);
  });
  it('still stops for a hero who is standing there', () => { const { w, o } = car(51), p = place(w, o.x, o.dir * 16); o.vz = o.dir * 14; run(w, 2); expect(p.hp).toBe(T.playerHp); });
  it('turns round before it reaches the Gardens', () => { const w = createWorld(2); w.crimeT = w.bagT = 1e9; w.props = w.props.filter((q) => q.state === 'drive' && q.route === 2 && Math.abs(q.homeX) < 25); expect(w.props.length).toBe(8); place(w, 0, 17); w.players[0].invuln = 1e9; run(w, 25, () => { for (const o of w.props) expect(o.z).toBeLessThan(62); return input(); }); });
});

describe('boardwalk rides', () => {
  it('stand on dry, open boards, away from shops', () => { for (const r of RIDES) { expect(districtAt(r.x, r.z)).toBe('boardwalk'); expect(isWater(r.x, r.z)).toBe(false); expect(CITY.some((b) => r.x > b.x0 - 3 && r.x < b.x1 + 3 && r.z > b.z0 - 3 && r.z < b.z1 + 3)).toBe(false); expect(Math.min(...SHOPS.map((s) => Math.hypot(s.x - r.x, s.z - r.z)))).toBeGreaterThan(6); } });
  it('teacups fling you onward and a striker sends you up', () => {
    const cups = RIDES.find((r) => r.kind === 'cups')!, up = RIDES.find((r) => r.kind === 'striker')!;
    const a = still(), p = place(a, cups.x, cups.z - 4); p.vz = 12; const seen = run(a, 1, () => input({ mz: 1 })); expect(seen.filter((e) => e.k === 'whirl').length).toBe(1); expect(p.z).toBeGreaterThan(cups.z + 18); expect(p.hp).toBe(T.playerHp);
    const b = still(), q = place(b, up.x, up.z); let top = 0; run(b, 1.4, () => { top = Math.max(top, q.y); return input(); }); expect(top).toBeGreaterThan(11);
  });
  it('leave a flying hero alone', () => { const r = RIDES[0], w = still(), p = place(w, r.x, r.z, 6); p.hero = p.base = 'tonnage'; p.flying = true; expect(run(w, 0.5, () => input()).some((e) => e.k === 'whirl')).toBe(false); });
  it('throw crooks, who otherwise walk round', () => {
    const r = RIDES[0], w = still(); place(w, 0, 17); const e = spawnEnemy(w, 'attendant', r.x + 0.5, r.z, -1); const hp = e.hp; expect(run(w, 0.4).some((q) => q.k === 'whirl' && q.n === 1)).toBe(true); expect(e.hp).toBeLessThan(hp); expect(e.y).toBeGreaterThan(2);
    const v = still(), p = place(v, r.x, r.z - 7); p.invuln = 1e9; const o = spawnEnemy(v, 'attendant', r.x, r.z + 7, -1); o.mad = true; expect(run(v, 4).some((q) => q.k === 'whirl')).toBe(false); expect(rideAt(o.x, o.z)).toBeUndefined();
  });
});

describe('gardens', () => {
  it('sprinklers take turns, trip running crooks and speed heroes up', () => {
    const q = SPRINKLERS[0], w = still(); let on = 0; for (let t = 0; t < 90; t++) { w.time = t / 10; on += spraying(w, 0) ? 1 : 0; } expect(on).toBeGreaterThan(40); expect(on).toBeLessThan(60);
    w.time = 0; place(w, 0, 17); let slips = 0; for (let n = 0; n < 6; n++) { w.time = 0; w.enemies = []; const p = place(w, q.x + 9, q.z); p.invuln = 1e9; const e = spawnEnemy(w, 'attendant', q.x - 5, q.z, -1); e.mad = true; slips += run(w, 1.5).filter((o) => o.k === 'soak').length; } expect(slips).toBeGreaterThan(1);
    const go = (t: number) => { const v = still(); v.time = t; const p = place(v, q.x - 5.5, q.z); p.hero = p.base = 'tonnage'; run(v, 0.7, () => input({ mx: 1 })); return p.x; }; expect(go(0)).toBeGreaterThan(go(6) + 0.5);
  });
  it('hedges are hopped at a sprint, whatever the corner or angle', () => {
    for (const m of MAZES) for (let k = 0; k < 24; k++) for (const far of [0, 5.4]) { // from the middle, and from between the two rings
      const a = (k / 24) * 2 * Math.PI + 0.03, w = still(), sx = Math.sign(Math.sin(a)) * far, sz = Math.sign(Math.cos(a)) * far, p = place(w, m.x + sx, m.z + sz); p.invuln = 1e9; p.vx = Math.sin(a) * 20; p.vz = Math.cos(a) * 20;
      run(w, 2, () => input({ mx: Math.sin(a), mz: Math.cos(a) })); expect(Math.hypot(p.x - m.x, p.z - m.z), `${m.x} ${k} ${far}`).toBeGreaterThan(9);
    }
  }, 30000);
  it('mazes have a way in to the tokens in the middle, on foot', () => {
    const w = still(); for (const m of MAZES) {
      expect(w.pickups.filter((k) => Math.hypot(k.x - m.x, k.z - m.z) < 2.5).length).toBe(6); expect(isOpen(m.x, m.z, 1.5)).toBe(true);
      const seen = new Set<string>(), todo = [[Math.round(m.x * 2) / 2, m.z]]; let out = false; // flood fill in half-metre steps, for a body 1.1 m wide each way
      while (todo.length && !out) { const [x, z] = todo.pop()!, k = `${x},${z}`; if (seen.has(k) || !isOpen(x, z, 1.1)) continue; seen.add(k); if (Math.hypot(x - m.x, z - m.z) > 19) out = true; todo.push([x + 0.5, z], [x - 0.5, z], [x, z + 0.5], [x, z - 0.5]); }
      expect(out).toBe(true); expect(isOpen(m.x, m.z + 7.5, 0)).toBe(false);
    }
  });
});

describe('runaway wheel', () => {
  it('comes loose if it is left alone', () => { const { w, c } = job('wheel'); expect(c.home).toBe('boardwalk'); w.enemies = []; place(w, 0, 17); run(w, 100, undefined, () => c.after > 0); expect(c.state).toBe('lost'); expect(c.t).toBeCloseTo(T.crimes.wheel.limit * T.crimes.wheel.share, 0); expect(w.notices).toBe(1); });
  it('slows down once both motors are smashed', () => {
    const { w, c } = job('wheel'); w.enemies = []; place(w, 0, 17); run(w, 30); const fast = c.speed; for (const s of motors(c)) strike(w, w.players[0], s.x, 0.8, s.z, 1, 9999, 0, null, null); const seen = run(w, 0.05); expect(motors(c).length).toBe(0); expect(seen.some((e) => e.k === 'crimeLost')).toBe(false);
    run(w, 12); expect(c.speed).toBeLessThan(fast); expect(c.gauge).toBeLessThan(10); expect(c.after).toBe(0);
  });
  it('gives up its riders to a hop, not to someone standing below', () => {
    const { w, c } = job('wheel'); w.enemies = []; c.spots.forEach((s) => { if (s.hp !== undefined) s.done = true; }); const p = place(w, WHEEL.x, WHEEL.z); p.invuln = 1e9;
    run(w, 25); expect(riders(c).length).toBe(4);
    run(w, 65, (_, n) => { const near = riders(c).some((s) => s.y < 4.4); return input({ buttons: near && n % 6 < 3 ? Btn.Jump : 0 }); }, () => c.after > 0); expect(c.state).toBe('won'); expect(w.free).toContain('boardwalk');
  });
  it('can be reached from the air', () => { const { w, c } = job('wheel'); w.enemies = []; const s = riders(c)[1], p = place(w, s.x, s.z, s.y - 1); p.hero = p.base = 'tonnage'; p.flying = true; run(w, 0.05); expect(s.done).toBe(true); });
});

describe('protest march', () => {
  it('sets off from an open path in the Gardens', () => { const { w, c } = job('march'); expect(c.home).toBe('gardens'); for (let x = MARCH.from; x <= MARCH.to; x += 2) expect(isOpen(x, MARCH.z, 1.6), String(x)).toBe(true); expect(w.civs.length).toBe(9); });
  it('waits at a barricade until it is smashed, and walks faster with a hero', () => {
    const { w, c } = job('march'); c.waves = 0; place(w, 0, 17); run(w, 5); const alone = c.x - MARCH.from; const v = job('march'); v.c.waves = 0; place(v.w, MARCH.from, MARCH.z + 4); run(v.w, 5); expect(v.c.x - MARCH.from).toBeGreaterThan(alone * 1.5);
    run(w, 30); expect(heldBy(w, c)).toBe('barricade'); const at = c.x; run(w, 3); expect(c.x).toBeCloseTo(at, 0); strike(w, w.players[0], c.spots[0].x, 0.8, c.spots[0].z, 1, 9999, 0, null, null); expect(c.spots[0].done).toBe(true); run(w, 4); expect(c.x).toBeGreaterThan(at + 3);
  });
  it('loses its nerve among crooks, and wins by getting there', () => {
    const { w, c } = job('march'); place(w, 0, 17); w.players[0].invuln = 1e9; run(w, 106, undefined, () => c.after > 0); expect(c.state).toBe('lost');
    const v = job('march'); v.c.waves = 0; v.c.spots.forEach((s) => { s.done = true; }); place(v.w, 0, 17); run(v.w, 70, undefined, () => v.c.after > 0); expect(v.c.state).toBe('won'); expect(v.w.free).toContain('gardens');
  });
});

it('rooftop rescues never put anyone inside a taller building', () => {
  for (let s = 1; s < 60; s++) { const w = createWorld(s), c = startCrime(w, 'roofs'); expect(c.spots.length).toBeGreaterThan(2); for (const q of c.spots) expect(CITY.some((b) => b.top > q.y + 0.1 && q.x > b.x0 && q.x < b.x1 && q.z > b.z0 && q.z < b.z1), JSON.stringify(q)).toBe(false); }
});

it('offers each new job only when it is not across the map', () => {
  const next = (x: number, z: number, bag: CrimeKind[]) => { const w = createWorld(5); w.bagT = 1e9; w.solved = 1; w.crimeT = 0; w.bag = bag; w.trail = [{ x, z, kind: '', reward: 'tokens' }]; run(w, 0.1); return w.crimes.map((c) => c.kind); };
  expect(next(120, 130, ['ship', 'chase', 'van'])[0]).toBe('van'); expect(next(SHIP.x, -72, ['ship', 'van'])[0]).toBe('ship');
  expect(next(CANAL_QUARTER.x, 34, ['chase', 'van'])[0]).toBe('chase'); expect(next(120, 130, ['chase'])[0]).toBe('chase'); // better far away than nothing at all
});
