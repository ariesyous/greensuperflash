import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { CITY, FIXTURES, isOpen, PLAZA, WEST } from '../src/sim/city';
import { hurtEnemy } from '../src/sim/combat';
import { chip, havocLeft, loosen } from '../src/sim/grip';
import { Btn, type BaseHero, type Prop } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const G = T.grip, first = FIXTURES.findIndex((f) => f.kind === 'meter');
/** A quiet city with a hero a few metres in front of one parking meter. */
const by = (hero: BaseHero, off = 5) => { const w = quiet(), f = FIXTURES[first], p = place(w, f.x, f.z - off); p.hero = p.base = hero; w.bagT = 1e9; return { w, p }; };

describe("the Levy's grip", () => {
  it('needs nine jobs from someone tidy, and seven from someone who wrecks everything', () => {
    const jobs = (chaos: boolean) => { const w = quiet(); let n = 0; while (w.grip > 0 && n < 20) { loosen(w, G.job); n++; if (n % 3 === 0 && w.act < 2) { w.act++; loosen(w, G.duel); } if (chaos) for (let k = 0; k < 50; k++) chip(w, 1); } return n; };
    expect(jobs(false)).toBe(9); expect(jobs(true)).toBe(7);
  });
  it('cannot be broken by smashing alone', () => {
    const w = quiet(); for (let n = 0; n < 500; n++) chip(w, 1);
    expect(w.grip).toBeCloseTo(100 - G.havoc); expect(havocLeft(w)).toBe(0);
    w.act = 1; for (let n = 0; n < 500; n++) chip(w, 1); expect(w.grip).toBeCloseTo(100 - G.havoc * 2);
  });
  it('is held by any lieutenant still standing', () => {
    const w = quiet(); loosen(w, 500); expect(w.grip).toBe(G.duel * 2); run(w, 7); expect(w.phase).toBe('city');
    w.act = 2; w.rival.beaten = true; loosen(w, G.duel * 2); run(w, 5.2); expect(w.phase).toBe('boss');
  });
  it('breaking early still brings the last fight with the Adjuster before the boss', () => {
    const w = quiet(), p = place(w, 0, 17); w.act = 2; w.grip = 0; w.rival.seen = 1; w.bagT = 1e9;
    run(w, 8, () => { p.hp = 100; return input(); }); expect(w.rival.seen).toBe(3); expect(w.phase).toBe('city');
    hurtEnemy(w, w.enemies.find((e) => e.variant === 2 && e.kind === 'lieutenant')!, 9999, 0, 0, 0); run(w, 6); expect(w.rival.beaten).toBe(true); expect(w.phase).toBe('boss');
  });
});

describe('Levy property', () => {
  it('stands on clear ground, or flat on a roof', () => {
    expect(FIXTURES.length).toBeGreaterThan(70); expect(new Set(FIXTURES.map((f) => f.kind)).size).toBe(3);
    for (const f of FIXTURES) if (f.kind === 'billboard') expect([...CITY, ...WEST].some((b) => b.top === f.y && f.x > b.x0 && f.x < b.x1 && f.z > b.z0 && f.z < b.z1)).toBe(true); else expect(isOpen(f.x, f.z, 0.5), JSON.stringify(f)).toBe(true);
  });
  it('is run straight through at speed, and pays', () => {
    const { w, p } = by('quickstep'), seen = run(w, 1.2, () => input({ mz: 1 }));
    expect(p.z).toBeGreaterThan(FIXTURES[first].z - 5); expect(w.broken[first]).toBe(true); expect(seen.filter((e) => e.k === 'smash').length).toBeGreaterThan(0);
    expect(w.grip).toBeLessThan(100); expect(w.score).toBeGreaterThan(0); expect(w.meter).toBeGreaterThan(0);
  });
  it('is left alone by someone strolling past', () => { const { w } = by('quickstep', 1); run(w, 1, () => input({ mz: 0.15 })); expect(w.broken[first]).toBe(false); expect(w.grip).toBe(100); });
  it.each(['quickstep', 'tonnage', 'plumbline'] as BaseHero[])('%s can break it with a plain attack', (hero) => {
    const { w, p } = by(hero, 3); p.facing = 0; run(w, 1.2, (_, n) => input({ buttons: hero === 'plumbline' || n < 3 ? Btn.Attack : 0 })); expect(w.broken[first]).toBe(true);
  });
  it('counts cars wrecked by a hero, but not ones that blow up by themselves', () => {
    const wreck = (mine: boolean) => {
      const { w, p } = by('tonnage', 30); place(w, 0, 17);
      w.props = [{ id: 900, kind: 'car', x: 8, y: 1, z: 24, px: 8, py: 1, pz: 24, vx: 0, vy: 0, vz: 40, angle: 0, color: 0, state: 'flying', hp: 1, by: mine ? p.id : -1, homeX: 0, homeZ: 24, homeA: 0, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0 } as Prop];
      const seen = run(w, 3); return { w, went: seen.some((e) => e.k === 'wreck') };
    };
    const a = wreck(true); expect(a.went).toBe(true); expect(a.w.grip).toBeLessThan(100); expect(a.w.score).toBeGreaterThan(0);
    expect(wreck(false).w.grip).toBe(100);
  });
});

it('every run opens with a fight straight ahead', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const w = createWorld(seed); while (!w.crimes.length) step(w, [input()]);
    expect(w.time).toBeLessThan(1); expect(w.crimes[0]).toMatchObject({ kind: 'shakedown', x: PLAZA.x, z: PLAZA.z, wait: true }); expect(w.crimes[0].z).toBeGreaterThan(w.players[0].z);
  }
});
