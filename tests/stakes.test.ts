import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { startBoss } from '../src/sim/boss';
import { districtAt, FIXTURES, OUTPOSTS } from '../src/sim/city';
import { heal, hurtPlayer, strike } from '../src/sim/combat';
import { noticesMax, startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { loosen, tighten } from '../src/sim/grip';
import type { Rules } from '../src/sim/surcharge';
import { districtsOf } from '../src/sim/turf';
import { byId, openOffer, START_POOL, takeOffer, UPGRADES } from '../src/sim/upgrades';
import { Btn, type Crime, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const still = (rules: Rules = {}) => { const w = quiet(); w.bagT = 1e9; w.rules = rules; return w; };
/** A job that is over as soon as the clock is looked at: every meter smashed, or no time left. */
const settle = (w: World, won: boolean): Crime => { const c = startCrime(w, 'locks'); w.enemies = []; if (won) c.spots.forEach((s) => { s.done = true; }); else c.limit = 0; run(w, 0.1); expect(c.state).toBe(won ? 'won' : 'lost'); return c; };

describe('territory', () => {
  it('covers the whole city', () => { expect(new Set(FIXTURES.map((f) => districtAt(f.x, f.z))).size).toBe(9); expect(districtsOf(quiet()).length).toBe(6); });
  it('is won with a job, and the district stays free', () => { const w = still(), c = settle(w, true); expect(w.free).toEqual([c.home]); expect(w.grip).toBeCloseTo(100 - T.grip.job); expect(w.notices).toBe(0); });
  it('is lost again with a failed job there, and the Levy rebuilds what nobody is looking at', () => {
    const w = still(); w.grip = 50; const c = startCrime(w, 'locks'); w.enemies = []; w.free = [c.home]; c.limit = 0;
    w.broken = w.broken.map(() => true); w.outposts.forEach((o) => { o.done = o.spawned = true; });
    const spot = FIXTURES.find((f) => districtAt(f.x, f.z) === c.home)!; place(w, spot.x, spot.z + 3);
    const seen = run(w, 0.1);
    expect(w.free).toEqual([]); expect(w.grip).toBeCloseTo(50 + T.turf.failed + T.turf.taken); expect(seen.find((e) => e.k === 'retake')?.n).toBe(3);
    FIXTURES.forEach((f, i) => expect(w.broken[i]).toBe(districtAt(f.x, f.z) !== c.home || Math.hypot(f.x - w.players[0].x, f.z - w.players[0].z) <= T.turf.unseen));
    OUTPOSTS.forEach((o, i) => { if (districtAt(o.x, o.z) !== c.home) expect(w.outposts[i].done).toBe(true); });
  });
  it('slips away when a call is ignored, without that counting as a failed job', () => {
    const w = still(); place(w, 0, -90); w.grip = 60; w.solved = 1; const c = startCrime(w, 'locks', true); w.free = [c.home]; c.idle = T.crimes.expire - 1;
    c.x = c.z = 9000; run(w, 1.2); expect(w.free).toEqual([]); expect(w.grip).toBeCloseTo(60 + T.turf.ignored + T.turf.taken); expect(w.notices).toBe(0); expect(w.lost).toBe(0);
  });
  it('never goes past full, and never comes back once broken', () => { const w = still(); tighten(w, 50); expect(w.grip).toBe(100); w.act = 2; loosen(w, 100); expect(w.grip).toBe(0); tighten(w, 20); expect(w.grip).toBe(0); });
  it('pays once for freeing every district', () => {
    const w = still(); w.free = districtsOf(w).filter((d) => d !== 'foundry'); const c = startCrime(w, 'locks'); c.home = 'foundry'; c.spots.forEach((s) => { s.done = true; }); w.enemies = [];
    run(w, 0.1); expect(w.free.length).toBe(6); expect(w.swept).toBe(true); expect(w.picks).toBe(2); expect(w.meter).toBe(100);
  });
  it('heals you faster at home and weakens the boss', () => {
    const go = (free: boolean) => { const w = still(), p = place(w, 0, 17); if (free) w.free = [districtAt(0, 17)]; p.hp = 20; p.hurtT = 99; run(w, 2); return p.hp - 20; };
    expect(go(true)).toBeCloseTo(go(false) * T.turf.regen, 1);
    const core = (n: number) => { const w = still(); w.free = districtsOf(w).slice(0, n); startBoss(w, 'toll'); return w.boss!.coreMax; }; expect(core(6)).toBeLessThan(core(0) * 0.8);
  });
});

describe('Final Notice', () => {
  it('comes after three failed jobs, whatever the grip', () => {
    const w = still(); for (let n = 1; n <= 3; n++) { expect(w.final).toBe(false); settle(w, false); expect(w.notices).toBe(n); }
    expect(w.final).toBe(true); w.crimeT = 0; run(w, T.notice.delay + 0.5); expect(w.phase).toBe('boss'); expect(w.chances).toBe(T.notice.chances); expect(w.crimes.length).toBe(0);
  });
  it('is put off by beating a lieutenant', () => { const w = still(); settle(w, false); settle(w, false); startCrime(w, 'duel'); w.enemies = []; run(w, 0.1); expect(w.act).toBe(1); expect(w.notices).toBe(1); });
  it('ends the run after three knockouts, but an ordinary boss fight goes on', () => {
    const go = (final: boolean) => {
      const w = still(), p = place(w, 0, -34); w.final = final; startBoss(w, 'toll'); w.boss!.x = 900; let kos = 0;
      const seen = run(w, 30, () => { if (p.ko <= 0 && kos < 3) { p.invuln = 0; hurtPlayer(w, p, 999, 0, 0, 0); kos++; } return input(); }, () => w.phase === 'lost'); return { w, seen };
    };
    const a = go(true); expect(a.w.phase).toBe('lost'); expect(a.seen.some((e) => e.k === 'beaten')).toBe(true); expect(go(false).w.phase).toBe('boss');
  });
  it('can still be won', () => { const w = still(), p = place(w, 0, -8); w.final = true; startBoss(w, 'impound'); run(w, 3, () => { p.hp = 100; return input(); }); w.chances = 1; w.boss!.tanks = [0, 0, 0, 0]; run(w, 0.1); w.boss!.core = 1; strike(w, p, w.boss!.x, 2, w.boss!.z, 2, 50, 0, null, null, 4, 'slam'); run(w, 5); expect(w.phase).toBe('boss'); step(w, [input({ pick: 0 })]); expect(w.phase).toBe('won'); });
  it('knockouts in the city cost ground, not the run', () => { const w = still(), p = place(w, 0, 17); w.grip = 50; for (let n = 0; n < 5; n++) { p.ko = p.invuln = 0; p.hp = 1; hurtPlayer(w, p, 50, 0, 0, 0); } expect(w.grip).toBeCloseTo(50 + 5 * T.turf.ko); expect(w.phase).toBe('city'); });
});

describe('the first five rules', () => {
  it('Rush hour: less time on the clock', () => { const lim = (r: Rules) => startCrime(still(r), 'blimp').limit; expect(lim({ rush: 1 })).toBeCloseTo(lim({}) * T.surcharge.time); });
  it('Tough patrols: a bruiser at every booth', () => { const go = (r: Rules) => { const w = still(r), o = OUTPOSTS[0]; place(w, o.x, o.z - 12); run(w, 0.1); return w.enemies.some((e) => e.kind === 'bruiser'); }; expect(go({ patrols: 1 })).toBe(true); expect(go({ rush: 1 })).toBe(false); });
  it('No sick pay: wounds close only on free ground', () => { const go = (free: boolean) => { const w = still({ sick: 1 }), p = place(w, 0, 17); if (free) w.free = [districtAt(0, 17)]; p.hp = 20; p.hurtT = 99; run(w, 1); return p.hp; }; expect(go(false)).toBe(20); expect(go(true)).toBeGreaterThan(25); });
  it('Rematch: the second duel is against both, and both must fall', () => {
    const w = still({ rematch: 1 }); startCrime(w, 'duel'); expect(w.enemies.length).toBe(1); w.enemies = []; run(w, 0.1); w.crimes = [];
    const c = startCrime(w, 'duel'), both = w.enemies.filter((e) => e.kind === 'lieutenant'); expect(new Set(both.map((e) => e.variant)).size).toBe(2);
    both[0].state = 'down'; both[0].t = 0; run(w, 0.1); expect(c.state).toBe('active'); both[1].state = 'down'; both[1].t = 0; run(w, 0.1); expect(c.state).toBe('won'); expect(w.act).toBe(2);
  });
  it('No mercy: two notices are enough, and every boss can end the run', () => { const w = still({ mercy: 1 }); expect(noticesMax(w)).toBe(2); startBoss(w, 'toll'); expect(w.chances).toBe(T.notice.chances); });
});

describe("devil's bargains", () => {
  const deals = UPGRADES.filter((u) => u.cost).map((u) => u.id), take = (w: World, id: string) => { w.offer = [id]; takeOffer(w, 0); };
  it('turn up now and then as the last card, never early and never alone', () => {
    let seen = 0; const n = 400;
    for (let s = 1; s <= n; s++) { const w = createWorld(s); w.solved = 3; w.picks = 1; openOffer(w); const at = w.offer!.findIndex((id) => byId(id).cost); expect(w.offer!.length).toBe(3); expect(w.offer!.filter((id) => byId(id).cost).length).toBeLessThan(2); if (at >= 0) { seen++; expect(at).toBe(2); } }
    expect(seen / n).toBeGreaterThan(0.24); expect(seen / n).toBeLessThan(0.44); expect(deals.some((d) => START_POOL.includes(d))).toBe(false);
    for (let s = 1; s <= 60; s++) { const w = createWorld(s); w.picks = 1; openOffer(w); expect(w.offer!.some((id) => byId(id).cost)).toBe(false); }
  });
  it('Blank Check doubles damage and stops all healing but a fresh start', () => {
    const go = (on: boolean) => { const w = still(), p = place(w, 0, 17); if (on) take(w, 'blank'); const e = spawnEnemy(w, 'bruiser', 1, 17, -1); strike(w, p, 0, 0, 17, 3, 20, 0, null, null); p.hp = 30; heal(w, p, 40); return { dealt: e.max - e.hp, hp: p.hp, w, p }; };
    const a = go(true), b = go(false); expect(a.dealt).toBeCloseTo(b.dealt * 2); expect(a.hp).toBe(30); expect(b.hp).toBe(70);
    a.w.enemies = []; a.p.invuln = 0; hurtPlayer(a.w, a.p, 99, 0, 0, 0); run(a.w, T.koTime + 0.1); expect(a.p.hp).toBe(100);
  });
  it.each(['quickstep', 'tonnage', 'plumbline'] as const)('Short Circuit halves the wait for %s and costs health, never the last of it', (hero) => {
    const go = (on: boolean, hp = 60) => { const w = still(), p = place(w, 0, 17, hero === 'tonnage' ? 12 : 0); p.hero = p.base = hero; p.hp = hp; p.hurtT = 0; if (on) take(w, 'short'); step(w, [input({ buttons: Btn.Special })]); return p; };
    const a = go(true), b = go(false); expect(b.spCd).toBeGreaterThan(0.5); expect(a.spCd).toBeCloseTo(b.spCd / 2, 1); expect(a.hp).toBeCloseTo(b.hp - T.bargain.cost); expect(go(true, 2).hp).toBe(1);
  });
  it('Easy Credit hands over two upgrades and tightens the grip', () => { const w = still(); w.grip = 50; take(w, 'print'); expect(Object.entries(w.up).filter(([k]) => k !== 'print').reduce((s, [, n]) => s + n, 0)).toBe(2); expect(Object.keys(w.up).some((k) => k !== 'print' && byId(k).cost)).toBe(false); expect(w.grip).toBeCloseTo(50 + T.bargain.grip); });
  it('Price on Your Head brings bigger crews', () => { const size = (on: boolean) => { const w = still(); if (on) w.up.price = 1; startCrime(w, 'shakedown'); return w.enemies.length; }; expect(size(true)).toBe(size(false) + T.bargain.crew); });
  it('One-Way Ticket fills the meter twice as fast and spills it when hit', () => {
    const go = (on: boolean) => { const w = still(), p = place(w, 0, 17); if (on) w.up.oneway = 1; spawnEnemy(w, 'bruiser', 1, 17, -1); strike(w, p, 0, 0, 17, 3, 20, 0, null, null, 2, 'punch'); const got = w.meter; w.meter = 50; p.invuln = 0; hurtPlayer(w, p, 5, 0, 0, 0); return { got, left: w.meter }; };
    const a = go(true), b = go(false); expect(a.got).toBeCloseTo(b.got * 2); expect(b.left).toBe(50); expect(a.left).toBe(50 - T.bargain.spill);
  });
});
