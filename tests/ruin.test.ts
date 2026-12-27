import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { clone, fingerprint } from '../src/net/coop';
import { BANK, CITY, FIXTURES } from '../src/sim/city';
import { collide, floorAt, raycast } from '../src/sim/collision';
import { strike } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { bonk } from '../src/sim/folk';
import { GUNS } from '../src/sim/mainland';
import { fallen, felled, HUNG, propped, restoreAll, ROOF_BOX, breakable, strength, strung, wallAt, wound } from '../src/sim/ruin';
import { BOUNCERS } from '../src/sim/city';
import { type BaseHero, Btn, type EnemyKind, HEROES, type World } from '../src/sim/types';
import { stars } from '../src/sim/wanted';
import { createWorld, step } from '../src/sim/world';
import { across, input, place, quiet, run } from './helpers';

const sandbox = (seed = 1, hero: BaseHero = 'tonnage') => { const w = createWorld(seed, 1, { mode: 'sandbox', hero, sky: 'clear' }); w.props = []; for (const p of w.players) p.invuln = 1e9; w.wanted.squad = 1e9; w.bagT = 1e9; return w; };
const mid = (i: number) => { const b = CITY[i]; return { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, b }; };
const HOUSE = ROOF_BOX[0], raze = (w: World, i: number) => { const { x, z, b } = mid(i); wound(w, i, 1e6, 'slam', w.players[0], x, b.top, z); };

describe('buildings', () => {
  it('stop being there once they are down, and everything on them comes down too', () => {
    const w = quiet(), { x, z, b } = mid(HOUSE); expect(floorAt(w, x, z, 99)).toBe(b.top); expect(collide(w, { x, y: 0, z }, 0.5, true).hit).toBe(true);
    raze(w, HOUSE); expect(fallen(w, HOUSE)).toBe(true); expect(floorAt(w, x, z, 99)).toBeLessThan(b.top); expect(wallAt(w, x, 1, z)).not.toBe(HOUSE); expect(w.razed).toBeGreaterThan(0);
    expect(w.events.some((e) => e.k === 'raze' && e.n === HOUSE)).toBe(true);
  });
  it('take a tower with them when what it stands on goes', () => {
    const w = quiet(), i = CITY.findIndex((b, k) => strength(w, k) && CITY.some((q, n) => n !== k && q.top > b.top && q.base === 0 && (q.x0 + q.x1) / 2 > b.x0 && (q.x0 + q.x1) / 2 < b.x1 && (q.z0 + q.z1) / 2 > b.z0 && (q.z0 + q.z1) / 2 < b.z1) && b.kind !== 'press');
    raze(w, i); expect(felled(w)).toBeGreaterThan(1);
  });
  it('hurt whoever is underneath, and lean on the neighbours', () => {
    const w = quiet(), { x, z } = mid(HOUSE), e = spawnEnemy(w, 'attendant', x, CITY[HOUSE].z1 + 1.5, -1), was = e.hp; raze(w, HOUSE); run(w, T.ruin.delay + 0.1);
    expect(e.hp).toBeLessThan(was); expect(Object.keys(w.walls).length).toBeGreaterThan(1); expect(z).toBeDefined();
  });
  it('that hold up a job, a fight or a road never fall', () => {
    const w = quiet(); for (const [i, b] of CITY.entries()) if (b.kind === 'deck' || b.kind === 'press' || (BANK.x > b.x0 && BANK.x < b.x1 && BANK.z > b.z0 && BANK.z < b.z1)) { raze(w, i); expect(fallen(w, i), b.kind).toBe(false); }
    const m = across(); for (const g of GUNS) { const i = wallAt(m, g.x, g.y - 0.5, g.z); if (i >= 0) { wound(m, i, 1e6, 'slam', m.players[0], g.x, 1, g.z); expect(fallen(m, i)).toBe(false); } }
  });
  it('are safe while somebody on the roof is waiting for help', () => {
    const w = quiet(), c = startCrime(w, 'roofs'); expect(c.spots.length).toBeGreaterThan(0);
    for (const s of c.spots) { const i = wallAt(w, s.x, s.y - 0.5, s.z); wound(w, i, 1e6, 'slam', w.players[0], s.x, s.y, s.z); expect(fallen(w, i)).toBe(false); }
    c.spots[0].done = true; const s = c.spots[0], i = CITY.findIndex((b) => b.top === s.y && s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1); raze(w, i); expect(fallen(w, i)).toBe(true);
  });
  it('drop their awnings and billboards', () => {
    const w = quiet(), n = HUNG.findIndex((h) => h.length > 0); expect(HUNG.filter((h) => h.length).length).toBeGreaterThan(BOUNCERS.length * 0.9); expect(strung(w, n)).toBe(true); raze(w, HUNG[n][0]); expect(strung(w, n)).toBe(false);
    const f = FIXTURES.findIndex((q) => q.y > 1), at = FIXTURES[f], i = CITY.findIndex((b) => b.top === at.y && at.x > b.x0 && at.x < b.x1 && at.z > b.z0 && at.z < b.z1); raze(w, i); expect(w.broken[f]).toBe(true); expect(propped(w, at)).toBe(false);
  });
  it('pull the roof out from under a burglar, and never leave one with nowhere to run', () => {
    const w = quiet(); expect(ROOF_BOX.every((i) => i >= 0)).toBe(true); const c = startCrime(w, 'chase'); w.enemies = []; run(w, 1.5); const was = c.waves; c.cd = 0; raze(w, ROOF_BOX[c.fromI]); run(w, 0.2); expect(c.waves !== was || c.hp > 0).toBe(true);
    for (const i of ROOF_BOX) if (!fallen(w, i)) raze(w, i); run(w, 20); expect(Number.isFinite(c.x + c.y + c.z)).toBe(true);
    w.crimes = []; startCrime(w, 'chase'); expect(ROOF_BOX.some((i) => fallen(w, i))).toBe(false);
  });
  it('come down for every hero who keeps hitting one', () => {
    for (const hero of HEROES) {
      const w = sandbox(1, hero), { x, b } = mid(HOUSE); w.folk = []; const p = place(w, x, b.z0 - 2.2); p.facing = 0;
      run(w, 25, (_, n) => input({ ax: 0, az: 1, buttons: hero === 'plumbline' ? (p.dry ? 0 : Btn.Attack) : n % 14 < 3 ? Btn.Attack : 0, look: hero === 'plumbline' ? { x: p.x, y: p.y + 2, z: p.z - 6, dx: 0, dy: 0, dz: 1, ease: 0.03 } : undefined, pick: 0 }), () => w.razed > 0);
      expect(w.razed, hero).toBeGreaterThan(0);
    }
  }, 30000);
  it('stop a line of sight only while they stand', () => { const w = quiet(), { x, b } = mid(HOUSE), look = () => raycast(w, x, 2, b.z0 - 3, 0, 0, 1, 6); expect(look()).toBeLessThan(4); raze(w, HOUSE); expect(look()).toBeGreaterThan(5); });
  it('are the same on both sides of a co-op game', () => {
    const w = createWorld(4, 2, { hero: 'tonnage', mate: 'quickstep', mode: 'sandbox' }), c = clone(w), { x, b } = mid(HOUSE); place(w, x, b.z0 - 2); place(c, x, b.z0 - 2);
    for (let n = 0; n < 900; n++) { const f = [input({ mz: 1, az: 1, buttons: n % 60 < 40 ? Btn.Attack : 0, pick: n % 30 ? -1 : 0 }), input({ mx: Math.sin(n / 30), mz: 1, buttons: n % 20 < 3 ? Btn.Attack : 0, pick: n % 30 ? -1 : 0 })]; step(w, f); step(c, f); }
    expect(Object.keys(w.walls).length).toBeGreaterThan(0); expect(fingerprint(c)).toBe(fingerprint(w)); expect(JSON.stringify(clone(w))).toBe(JSON.stringify(w));
    raze(w, ROOF_BOX.find((i) => !fallen(w, i))!); expect(fingerprint(c)).not.toBe(fingerprint(w));
  });
});

describe('passers-by', () => {
  it('fly, land, get up and run away', () => {
    const w = quiet(), f = w.folk[0]; w.folk = [f]; place(w, 0, -34); f.x = f.px = 3; f.z = f.pz = -34; f.y = f.py = 0; let top = 0; bonk(w, f, 1, 0, 20, w.players[0]);
    expect(f.mood).toBe('flung'); run(w, 1, (q) => { top = Math.max(top, q.folk[0].y); return input(); }); expect(top).toBeGreaterThan(2); run(w, 1.5); expect(f.mood).toBe('flee'); expect(f.y).toBeLessThan(1);
  });
  it('are only aimed at when anything goes, and crooks still come first', () => {
    for (const mode of ['sandbox', 'classic'] as const) {
      const w = createWorld(1, 1, { mode, sky: 'clear' }), p = place(w, 0, -34), f = w.folk[0]; w.props = []; w.crimeT = 1e9; w.folk = [f]; f.x = f.px = 6; f.z = f.pz = -34; f.y = f.py = 0; f.t = 9; p.facing = Math.PI / 2;
      run(w, 0.3, (_, n) => input({ buttons: n < 3 ? Btn.Attack : 0 })); expect(p.mark === f.id, mode).toBe(mode === 'sandbox');
    }
    const w = sandbox(1, 'quickstep'), p = place(w, 0, -34), f = w.folk[0]; w.folk = [f]; f.x = 3; f.z = -34; f.y = 0; const e = spawnEnemy(w, 'attendant', -8, -34, -1); run(w, 0.1, () => input({ buttons: Btn.Attack })); expect(p.mark).toBe(e.id);
  });
  it('get knocked about by a brawl in any mode, without being worth anything', () => {
    const w = quiet(), f = w.folk[0]; w.folk = [f]; f.x = 1; f.z = -33; f.y = 0; place(w, 0, -34); strike(w, w.players[0], 0, 0, -34, 4, 20, 15, null, null); expect(f.mood).toBe('flung'); expect(w.score).toBe(0); expect(stars(w)).toBe(0);
  });
});

describe('Sandbox', () => {
  it('has no jobs, no end and nothing to lose', () => {
    const w = createWorld(3, 1, { mode: 'sandbox' }); expect(w.lives).toBe(-1); const seen = run(w, 60, () => input({ pick: 0 })); expect(seen.some((e) => e.k === 'call' || e.k === 'crimeStart' || e.k === 'bossStart')).toBe(false); expect(w.phase).toBe('city');
    w.players[0].hp = 0; w.players[0].ko = 1; run(w, 3); expect(w.phase).toBe('city');
  });
  it('pays an upgrade every few buildings, and brings company', () => {
    const w = sandbox(); w.wanted.squad = 0; let n = 0; for (let i = 0; i < CITY.length && w.razed < T.sandbox.first; i++) if (!fallen(w, i)) raze(w, i); const seen = run(w, 6, () => input({ pick: n++ % 20 ? -1 : 0 }));
    expect(seen.some((e) => e.k === 'milestone')).toBe(true); expect(Object.values(w.up).reduce((a, b) => a! + b!, 0)).toBeGreaterThan(0); expect(stars(w)).toBeGreaterThan(0); expect(seen.some((e) => e.k === 'squad')).toBe(true);
  });
  it('builds the city again once it is flat', () => {
    const w = sandbox(); for (const i of CITY.keys()) if (!fallen(w, i)) raze(w, i); expect(felled(w)).toBeGreaterThan(breakable(w) * T.sandbox.share); let n = 0;
    const seen = run(w, 14, () => input({ pick: n++ % 20 ? -1 : 0 }), (q) => q.events.some((e) => e.k === 'flat')); expect(seen.some((e) => e.k === 'flat')).toBe(true); expect(felled(w)).toBe(0); restoreAll(w); expect(w.phase).toBe('city');
  });
});

describe('attacks', () => {
  const fight = (hero: BaseHero, press: (n: number) => boolean, kind: EnemyKind = 'attendant', hp = 1e4) => { const w = quiet(), p = place(w, 0, -34); p.hero = p.base = hero; p.invuln = 1e9; w.folk = []; const e = spawnEnemy(w, kind, 3, -34, -1); e.hp = e.max = hp; return { w, p, e, seen: run(w, 3, (_, n) => { e.x = Math.max(-6, Math.min(8, e.x)); e.z = -34; return input({ buttons: press(n) ? Btn.Attack : 0 }); }) }; };
  it('run into a finisher just by tapping, at any speed', () => { for (const hero of ['quickstep', 'tonnage'] as const) for (const every of [9, 14, 22]) { const { seen } = fight(hero, (n) => n % every < 3); expect(seen.filter((e) => e.k === 'finish').length, `${hero} ${every}`).toBeGreaterThan(0); } });
  it('remember a press that comes a moment early', () => {
    for (const hero of ['quickstep', 'tonnage'] as const) { const w = quiet(), p = place(w, 0, -34); p.hero = p.base = hero; p.atkCd = 0.15; const seen = run(w, 0.5, (_, n) => input({ buttons: n < 2 ? Btn.Attack : 0 })); expect(seen.some((e) => e.k === 'dash' || e.k === 'swing'), hero).toBe(true); }
  });
  it('wind up while held, and hit harder for it', () => {
    for (const hero of ['quickstep', 'tonnage'] as const) {
      const hurt = (hold: number) => { const { e, seen } = fight(hero, (n) => n >= 10 && n < 10 + hold, 'bruiser'); return { d: 1e4 - e.hp, seen }; }, tap = hurt(3), some = hurt(26), full = hurt(80);
      expect(some.d, hero).toBeGreaterThan(tap.d * 1.3); expect(full.d, hero).toBeGreaterThan(some.d); expect(some.seen.some((e) => e.k === 'charged')).toBe(true); expect(tap.seen.some((e) => e.k === 'charged')).toBe(false);
    }
  });
  it('let Tonnage pick up a dazed crook and throw them', () => {
    const w = quiet(), p = place(w, 0, -34); p.hero = p.base = 'tonnage'; const e = spawnEnemy(w, 'attendant', 2, -34, -1); e.hp = 500; e.state = 'stun'; e.t = -9; let held = false;
    run(w, 1.4, (_, n) => { held ||= e.state === 'held'; return input({ buttons: n > 4 && n < 60 ? Btn.Attack : 0 }); }); expect(held).toBe(true); expect(['flung', 'down']).toContain(e.state);
  });
  it('can be dodged out of', () => {
    const w = quiet(), p = place(w, 0, -34); p.hero = p.base = 'tonnage'; run(w, 0.5, () => input({ buttons: Btn.Attack })); expect(p.hold).toBeGreaterThan(T.attack.hold); run(w, 0.05, () => input({ mx: 1, buttons: Btn.Dodge })); expect(p.dodgeT).toBeGreaterThan(0); expect(p.pow).toBe(-1); expect(p.hold).toBeLessThan(T.attack.hold);
  });
  it('give Quickstep a second jump, once', () => { const w = quiet(); place(w, 0, -34); const jumps = run(w, 1, (_, n) => input({ buttons: n % 12 < 3 ? Btn.Jump : 0 })).filter((e) => e.k === 'jump'); expect(jumps.length).toBe(2); });
});

describe('crooks nobody is chasing', () => {
  it('stay near their own job instead of crossing the city to another', () => {
    const w = quiet(), e = spawnEnemy(w, 'attendant', 0, -34, 5); place(w, 0, 140); w.civs.push({ id: 99, x: 60, y: 0, z: -34, crime: 6, t: 0, safe: false });
    run(w, 4); expect(e.x).toBeLessThan(5); w.civs[0].crime = 5; run(w, 4); expect(e.x).toBeGreaterThan(10);
  });
});
