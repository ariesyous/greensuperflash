import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { startBoss } from '../src/sim/boss';
import { GLOVE_SPOTS } from '../src/sim/city';
import { startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { Btn, type Prop } from '../src/sim/types';
import { input, place, quiet, run } from './helpers';

const tap = (b: number, every = 24) => (_: unknown, n: number) => input({ buttons: n % every < 3 ? b : 0 });

describe('fighting', () => {
  it('Quickstep knocks out an attendant with dash strikes', () => {
    const w = quiet(); place(w, 0, -34); spawnEnemy(w, 'attendant', 4, -34, -1);
    const seen = run(w, 6, tap(Btn.Attack)); expect(seen.some((e) => e.k === 'down')).toBe(true); expect(w.meter).toBeGreaterThan(0);
  });
  it('Tonnage picks up a car and flattens a crew with it', () => {
    const w = quiet(), p = place(w, 0, -34); p.hero = p.base = 'tonnage';
    w.props.push({ id: 900, kind: 'car', x: -3, y: 0, z: -34, px: -3, py: 0, pz: -34, vx: 0, vy: 0, vz: 0, angle: 0, color: 0, state: 'rest', hp: 2, by: -1, homeX: 0, homeZ: 0, homeA: 0 } as Prop);
    run(w, 0.5, tap(Btn.Attack, 999)); expect(p.held).toBe(900);
    spawnEnemy(w, 'attendant', 12, -34, -1); spawnEnemy(w, 'attendant', 13, -33, -1);
    const seen = run(w, 1.5, (_, n) => input({ ax: 1, buttons: n > 2 && n < 5 ? Btn.Attack : 0 }));
    expect(seen.filter((e) => e.k === 'down').length).toBe(2);
  });
  it('Drop Load hits harder from higher up', () => {
    const hit = (y: number) => {
      const w = quiet(), p = place(w, 0, -34, y); p.hero = p.base = 'tonnage'; p.flying = true;
      const e = spawnEnemy(w, 'bruiser', 3, -34, -1); run(w, 1, tap(Btn.Special, 999)); return T.enemies.bruiser.hp - e.hp;
    };
    expect(hit(20)).toBeGreaterThan(hit(5));
  });
  it('enemies can hurt a hero, who comes back after a knockout', () => {
    const w = quiet(), p = place(w, 0, -34); for (let i = 0; i < 6; i++) spawnEnemy(w, 'attendant', 3 + i, -34, -1);
    const seen = run(w, 40, undefined, () => false); expect(seen.some((e) => e.k === 'ko')).toBe(true); expect(p.hp).toBeGreaterThan(0);
  });
});

describe('merge', () => {
  it('needs a full meter, then lasts for its timer', () => {
    const w = quiet(), p = place(w, 0, -34);
    run(w, 0.2, tap(Btn.Merge)); expect(p.hero).toBe('quickstep');
    w.meter = 100; run(w, 0.2, tap(Btn.Merge)); expect(p.hero).toBe('freight'); expect(w.meter).toBe(0);
    run(w, T.freight.time + 0.2); expect(p.hero).toBe('quickstep');
  });
  it('in co-op needs both players, then one drives while the other attacks', () => {
    const w = quiet(2), a = place(w, 0, -34, 0, 0), b = place(w, 2, -34, 0, 1); w.meter = 100;
    run(w, 0.1, () => [input({ buttons: Btn.Merge }), input()]); expect(a.hero).toBe('quickstep');
    run(w, 0.1, () => [input(), input({ buttons: Btn.Merge })]); expect(a.hero).toBe('freight'); expect(b.rider).toBe(a.id);
    const seen = run(w, 0.5, (_, n) => [input({ mx: 1 }), input({ mx: -1, ax: 1, buttons: n > 3 && n < 8 ? Btn.Attack : 0 })]);
    expect(seen.some((e) => e.k === 'boost')).toBe(true); expect(a.x).toBeGreaterThan(3); expect(b.x).toBe(a.x);
    run(w, T.freight.time); expect(b.rider).toBe(-1); expect(a.hero).toBe('quickstep');
  });
});

describe('drafting glove', () => {
  const gloved = () => { const w = quiet(), p = place(w, 0, -34); p.glove = true; p.ink = 100; w.gloveFound = true; return { w, p }; };
  it('is found at its hiding spot', () => {
    const w = quiet(), g = GLOVE_SPOTS[w.gloveSpot]; place(w, g.x + 1, g.z); run(w, 0.1); expect(w.players[0].glove).toBe(true);
  });
  it('spends ink, refills it, and overcharges past empty until the limit', () => {
    const { w, p } = gloved(); p.bp = 1;
    const seen = run(w, 4, tap(Btn.Glove, 24)); expect(w.builds.some((b) => b.over) || seen.some((e) => e.k === 'burst')).toBe(true);
    expect(seen.some((e) => e.k === 'denied')).toBe(true); expect(p.ink).toBeGreaterThanOrEqual(T.glove.debtFloor);
    const low = p.ink; const later = run(w, 12); expect(p.ink).toBeGreaterThan(low); expect(later.some((e) => e.k === 'burst')).toBe(true); expect(w.builds.length).toBe(0);
  });
  it('cannon and hammer both damage enemies', () => {
    for (const bp of [2, 3]) { const { w, p } = gloved(); p.bp = bp; const e = spawnEnemy(w, 'bruiser', 7, -34, -1); run(w, 1.5, tap(Btn.Glove, 999)); expect(e.hp).toBeLessThan(T.enemies.bruiser.hp); }
  });
  it('ramps launch a runner into the air', () => {
    const { w, p } = gloved(); p.vx = 28; let top = 0;
    run(w, 1.6, (_, n) => input({ mx: 1, buttons: n > 1 && n < 4 ? Btn.Glove : 0 }), () => { top = Math.max(top, p.y); return false; });
    expect(top).toBeGreaterThan(6);
  });
});

describe('crimes', () => {
  it('a van can be stopped, blocked by a wall, or get away', () => {
    const w = quiet(), c = startCrime(w, 'van'); c.hp = 1; w.players[0].x = c.x; w.players[0].z = c.z + 2;
    run(w, 3, () => input({ ax: c.x - w.players[0].x, az: c.z - w.players[0].z, buttons: w.tick % 20 < 3 ? Btn.Attack : 0 }), () => c.state !== 'active');
    expect(c.state).toBe('won');
    const w2 = quiet(), d = startCrime(w2, 'van'); place(w2, 0, -90); run(w2, T.crimes.van.limit + 1, undefined, () => d.state !== 'active'); expect(d.state).toBe('lost'); expect(w2.lost).toBe(1);
    const w3 = quiet(), v = startCrime(w3, 'van'); run(w3, 1);
    w3.builds.push({ id: 5000, kind: 'wall', x: v.x + Math.sin(v.angle) * 8, y: 0, z: v.z + Math.cos(v.angle) * 8, angle: v.angle, scale: 1, over: false, t: 0, life: 9, cd: 0, hp: 60, by: -1 });
    const hp = v.hp; run(w3, 1.2); expect(v.hp).toBeLessThan(hp - 60);
  });
  it('a shakedown is won by clearing the crew and lost by ignoring it', () => {
    const w = quiet(), c = startCrime(w, 'shakedown'); for (const e of w.enemies) e.state = 'down'; run(w, 0.1); expect(c.state).toBe('won'); expect(w.solved).toBe(1);
    const w2 = quiet(), d = startCrime(w2, 'shakedown'); place(w2, d.x > 0 ? -85 : 85, 68); run(w2, 121, undefined, () => d.state !== 'active'); expect(d.state).toBe('lost');
  });
  it('a tram can be held back by Tonnage, or runs off the line', () => {
    const w = quiet(), c = startCrime(w, 'tram'), p = place(w, -70, 0); p.hero = p.base = 'tonnage';
    run(w, 40, () => input({ mx: p.x > c.x + 7.5 ? -1 : 0 }), () => c.state !== 'active'); expect(c.state).toBe('won');
    const w2 = quiet(), d = startCrime(w2, 'tram'); run(w2, 60, undefined, () => d.state !== 'active'); expect(d.state).toBe('lost');
  });
  it('Quickstep can stop the tram by running into it', () => {
    const w = quiet(), c = startCrime(w, 'tram'), p = place(w, 0, 0);
    run(w, 45, () => input({ mx: -1 }), () => c.state !== 'active'); expect(c.state).toBe('won'); expect(p.hp).toBeGreaterThan(0);
  });
});

describe('boss', () => {
  it('shrugs off normal hits on the core but falls to Freight Train', () => {
    const w = quiet(), p = place(w, 0, 0); startBoss(w); const b = w.boss!; run(w, 3); b.tanks = [0, 0, 0];
    p.hero = p.base = 'tonnage'; const chase = () => { const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); return { mx: dx / d, mz: dz / d, ax: dx / d, az: dz / d }; };
    run(w, 2, (_, n) => input({ ...chase(), buttons: n % 24 < 3 ? Btn.Attack : 0 })); expect(b.core).toBeGreaterThan(T.boss.coreHp - 60);
    w.meter = 100;
    run(w, 60, (_, n) => { p.hp = 100; return input({ ...chase(), buttons: (n % 24 < 3 ? Btn.Attack : 0) | (n % 60 < 3 ? Btn.Merge : 0) }); }, () => w.phase === 'won');
    expect(b.state).toBe('dead'); expect(w.phase).toBe('won');
  });
  it('arrives after enough crimes, and each broken tank feeds the meter', () => {
    const w = quiet(); w.solved = T.crimes.toBoss; run(w, 5.2); expect(w.phase).toBe('boss');
    const b = w.boss!; run(w, 3); b.tanks = [1, 0, 0]; const p = place(w, 0, 0); w.enemies = []; w.meter = 0;
    run(w, 20, (_, n) => { p.hp = 100; const a = b.angle, dx = b.x + Math.sin(a) * 6 - p.x, dz = b.z + Math.cos(a) * 6 - p.z, d = Math.hypot(dx, dz) + 0.01; return input({ mx: dx / d, mz: dz / d, buttons: n % 24 < 3 ? Btn.Attack : 0 }); }, () => w.meter >= 100);
    expect(w.meter).toBe(100);
  });
});
