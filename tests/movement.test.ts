import { describe, expect, it } from 'vitest';
import { CITY, chalkTrail, FIGHT_SPOTS, GLOVE_SPOTS, isWater, PLAZA } from '../src/sim/city';
import { createWorld } from '../src/sim/world';
import { Btn } from '../src/sim/types';
import { input, place, quiet, run } from './helpers';

const inside = (x: number, z: number, pad = 0) => CITY.some((b) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad);

describe('city', () => {
  it('keeps fights, glove spots, trails, props and the plaza clear of buildings', () => {
    for (const s of [...FIGHT_SPOTS, ...GLOVE_SPOTS, PLAZA]) { expect(inside(s.x, s.z), JSON.stringify(s)).toBe(false); expect(isWater(s.x, s.z)).toBe(false); }
    GLOVE_SPOTS.forEach((_, i) => { const t = chalkTrail(i); expect(t.length).toBeGreaterThan(3); for (const m of t) expect(inside(m.x, m.z), `${i} ${JSON.stringify(m)}`).toBe(false); });
    for (const p of createWorld(3).props) { expect(inside(p.x, p.z, 0.3), JSON.stringify(p)).toBe(false); expect(isWater(p.x, p.z)).toBe(false); }
  });
});

describe('movement', () => {
  it('is deterministic for the same seed and inputs', () => {
    const go = () => {
      const w = createWorld(77);
      run(w, 40, (_, n) => input({ mx: Math.sin(n / 50), mz: Math.cos(n / 70), buttons: n % 40 < 3 ? Btn.Attack : n % 333 < 3 ? Btn.Swap : n % 90 < 9 ? Btn.Jump : 0 }));
      return JSON.stringify(w);
    };
    expect(go()).toBe(go());
  });
  it('survives a save and reload in the middle of a run', () => {
    const f = (_: unknown, n: number) => input({ mx: Math.sin(n / 30), mz: 1, buttons: n % 25 < 2 ? Btn.Attack : 0 });
    const a = createWorld(5); run(a, 12, f);
    const b = JSON.parse(JSON.stringify(a)); run(a, 5, f); run(b, 5, f);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('builds Quickstep momentum over time and loses it on a reversal', () => {
    const w = quiet(), p = place(w, -80, -34);
    run(w, 0.4, () => input({ mx: 1 })); const early = p.vx;
    run(w, 1.6, () => input({ mx: 1 })); expect(p.vx).toBeGreaterThan(30); expect(early).toBeLessThan(22);
    run(w, 0.3, () => input({ mx: -1 })); expect(Math.abs(p.vx)).toBeLessThan(20);
  });
  it('runs up a wall at speed and ends on the roof', () => {
    const b = CITY.find((q) => q.x0 > -46 && q.x0 < -43 && q.z0 > 36)!;
    const w = quiet(), p = place(w, b.x0 - 6, (b.z0 + b.z1) / 2);
    p.vx = 32;
    let top = 0;
    run(w, 3, () => (p.x > b.x0 + 2 ? input() : input({ mx: 1 })), () => { if (p.ground) top = Math.max(top, p.y); return false; });
    expect(top).toBeCloseTo(b.top, 1);
  });
  it('cannot walk through a building', () => {
    const b = CITY[20], w = quiet(), p = place(w, b.x0 - 2, (b.z0 + b.z1) / 2);
    w.players[0].hero = w.players[0].base = 'tonnage';
    run(w, 2, () => input({ mx: 1 }));
    expect(p.x).toBeLessThan(b.x0);
  });
  it('lets Quickstep cross water at speed but not Tonnage on foot', () => {
    const w = quiet(), p = place(w, -40, -74); p.vx = 33;
    const seen = run(w, 0.9, () => input({ mx: 0.93, mz: -0.3 }));
    expect(p.z).toBeLessThan(-76); expect(seen.some((e) => e.k === 'splash' && e.n === 1)).toBe(false);
    const w2 = quiet(), q = place(w2, -30, -74); q.hero = q.base = 'tonnage';
    const s2 = run(w2, 2, () => input({ mz: -1 }));
    expect(s2.some((e) => e.k === 'splash' && e.n === 1)).toBe(true);
  });
  it('lets Tonnage fly up, hover and land', () => {
    const w = quiet(), p = place(w, 0, -34); p.hero = p.base = 'tonnage';
    run(w, 1.5, () => input({ buttons: Btn.Jump })); expect(p.flying).toBe(true); expect(p.y).toBeGreaterThan(8);
    run(w, 0.6); const h = p.y; run(w, 1); expect(p.y).toBeCloseTo(h, 0);
    run(w, 3, () => input({ buttons: Btn.Down })); expect(p.y).toBe(0); expect(p.flying).toBe(false);
  });
});
