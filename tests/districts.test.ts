import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { BOUNCERS, CANAL_QUARTER, CITY, CRANES, districtAt, FIGHT_SPOTS, isWater, ROOFS } from '../src/sim/city';
import { floorAt, SHIP } from '../src/sim/collision';
import { strike } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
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
  const drop = (kind: 'awning' | 'line', buttons = 0) => { const w = still(), b = BOUNCERS.find((q) => q.kind === kind)!, p = place(w, b.x, b.z, b.y + 1.5); p.ground = false; let top = 0; const seen = run(w, 1.2, () => { top = Math.max(top, p.y); return input({ buttons }); }); return { top, b, seen }; };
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

it('offers each new job only when it is not across the map', () => {
  const next = (x: number, z: number, bag: CrimeKind[]) => { const w = createWorld(5); w.bagT = 1e9; w.solved = 1; w.crimeT = 0; w.bag = bag; place(w, x, z); run(w, 0.1); return w.crimes.map((c) => c.kind); };
  expect(next(120, 130, ['ship', 'chase', 'van'])[0]).toBe('van'); expect(next(SHIP.x, -72, ['ship', 'van'])[0]).toBe('ship');
  expect(next(CANAL_QUARTER.x, 34, ['chase', 'van'])[0]).toBe('chase'); expect(next(120, 130, ['chase'])[0]).toBe('chase'); // better far away than nothing at all
});
