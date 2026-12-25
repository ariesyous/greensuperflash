import { describe, expect, it } from 'vitest';
import { T } from '../src/config/tuning';
import { startBoss } from '../src/sim/boss';
import { isWater } from '../src/sim/city';
import { hurtEnemy, hurtPlayer, score } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import type { Rules } from '../src/sim/surcharge';
import { HUNTER, lowest, provoke, SQUAD, stars, warning } from '../src/sim/wanted';
import { createWorld } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const still = (level = 0, rules: Rules = {}) => { const w = quiet(); w.bagT = 1e9; w.rules = rules; w.wanted.level = level; w.wanted.shown = stars(w); return w; };
const live = (w: ReturnType<typeof still>) => w.enemies.filter((e) => e.state !== 'down');
const safe = (w: ReturnType<typeof still>) => () => { w.players[0].hp = 100; return input(); };

describe('the wanted level', () => {
  it('rises with trouble, and each star is harder to earn', () => {
    const w = still(); provoke(w, 0.5); const first = w.wanted.level; w.wanted.level = 4; provoke(w, 0.5); expect(w.wanted.level - 4).toBeLessThan(first);
    const e = spawnEnemy(w, 'attendant', 5, -34, -1), was = w.wanted.level; hurtEnemy(w, e, 999, 0, 0, 0); expect(w.wanted.level).toBeGreaterThan(was);
  });
  it('cools when nobody makes trouble, but remembers finished jobs', () => {
    const w = still(2.5); w.solved = 4; w.wanted.calm = T.wanted.calm; run(w, 60, safe(w)); expect(w.wanted.level).toBeCloseTo(lowest(w)); expect(lowest(w)).toBeGreaterThan(1);
  });
  it('announces every star', () => { const w = still(0.99); provoke(w, 0.1); expect(run(w, 0.1).find((e) => e.k === 'star')?.n).toBe(1); });
  it('pays more and warns less', () => {
    const pays = (n: number) => { const w = still(n); score(w, 1000); return w.score; }; expect(pays(5)).toBeGreaterThan(pays(0) * 1.5);
    expect(warning(still(0))).toBe(1); expect(warning(still(2))).toBeLessThan(1); expect(warning(still(4))).toBeLessThan(warning(still(2))); expect(warning(still(0, { temper: 1 }))).toBeLessThan(0.8);
  });
  it('one star makes for bigger crews', () => { const size = (n: number) => { const w = still(n); startCrime(w, 'shakedown'); return w.enemies.length; }; expect(size(1)).toBe(size(0) + 1); });
  it('three stars send squads even with no job on, and two do not', () => {
    const go = (n: number) => { const w = still(n + 0.5); place(w, 0, 17); return run(w, 20, () => { w.players[0].hp = 100; w.wanted.level = n + 0.5; return input(); }).filter((e) => e.k === 'squad').length; };
    expect(go(3)).toBeGreaterThan(0); expect(go(2)).toBe(0);
  });
  it('never fills the street past its limit', () => {
    const w = still(5.5); place(w, 0, 17); w.wanted.hunter = 0; let most = 0;
    run(w, 90, () => { w.players[0].hp = 100; w.players[0].invuln = 1; w.wanted.level = 5.5; most = Math.max(most, live(w).length); return input(); }); expect(most).toBeGreaterThan(8); expect(most).toBeLessThanOrEqual(T.wanted.most + 2); // a lieutenant can always call for a hand
  });
  it('five stars bring a lieutenant, and beating them earns an upgrade', () => {
    const w = still(5.2); place(w, 0, 17); expect(run(w, 3, safe(w)).some((e) => e.k === 'hunter')).toBe(true);
    const e = w.enemies.find((q) => q.crime === HUNTER)!; expect(e.kind).toBe('lieutenant'); e.hp = 1; hurtEnemy(w, e, 50, 0, 0, 0); expect(run(w, 0.1).some((q) => q.k === 'hunterDown')).toBe(true); expect(w.picks).toBe(1); expect(stars(w)).toBe(4);
  });
  it('a knockout costs two stars and sends everybody home', () => {
    const w = still(5.2), p = place(w, 0, 17); run(w, 8, safe(w)); expect(w.enemies.some((e) => e.crime === HUNTER || e.crime === SQUAD)).toBe(true);
    const was = w.wanted.level; p.invuln = 0; hurtPlayer(w, p, 999, 0, 0, 0); expect(w.wanted.level).toBeCloseTo(was - T.wanted.ko); expect(live(w).some((e) => e.crime === HUNTER || e.crime === SQUAD)).toBe(false); expect(w.wanted.hunter).toBe(0);
  });
  it('stays out of boss fights', () => { const w = still(5.5); startBoss(w, 'toll'); expect(run(w, 25, safe(w)).some((e) => ['squad', 'hunter', 'collector'].includes(e.k))).toBe(false); });
});

describe('Collectors', () => {
  const chase = (x: number, z: number, y: number, hero: 'quickstep' | 'plumbline', from: [number, number]) => {
    const w = still(), p = place(w, x, z, y); p.hero = p.base = hero; if (y) { p.ground = false; p.flying = true; } const e = spawnEnemy(w, 'collector', from[0], from[1], SQUAD, 8); e.mad = true; return { w, p, e };
  };
  it('catch somebody out over the water', () => {
    expect(isWater(175, 40)).toBe(true); const { w, p, e } = chase(175, 40, 6, 'plumbline', [120, 34]);
    const seen = run(w, 12, () => { p.hp = 100; p.x = 175; p.z = 40; p.y = 6; p.vx = p.vy = p.vz = 0; return input(); }); expect(seen.some((v) => v.k === 'hurt')).toBe(true); expect(e.state).not.toBe('down');
  });
  it('get over the rooftops to reach a hero streets away', () => {
    const { w, p, e } = chase(0, 17, 0, 'quickstep', [-60, 60]); let near = 99; run(w, 14, () => { p.hp = 100; near = Math.min(near, Math.hypot(e.x - p.x, e.z - p.z)); return input(); }); expect(near).toBeLessThan(9);
  });
  it('miss somebody who steps off the line', () => {
    const go = (dodge: boolean) => { const { w, e } = chase(0, -34, 0, 'quickstep', [12, -34]); return run(w, 3.2, () => { const now = dodge && e.state === 'windup' && e.t > T.collector.lock + 0.12; return input({ mz: now ? 1 : 0, buttons: now ? 256 : 0 }); }, () => e.state === 'recover').some((v) => v.k === 'hurt'); };
    expect(go(false)).toBe(true); expect(go(true)).toBe(false);
  });
  it('fall out of the sky when hit, and into the sea if that is what is below', () => {
    const { w, e } = chase(150, 40, 0, 'quickstep', [180, 40]); e.y = 6; hurtEnemy(w, e, 20, 0, 0, 0); expect(e.state).toBe('stun'); run(w, 1.5); expect(w.enemies.length).toBe(0);
  });
});

describe('counting knockouts', () => {
  const knock = (rules: Rules, n: number, players = 1) => {
    const w = createWorld(1, players, { rules, sky: 'clear' }); w.crimeT = w.bagT = 1e9; w.props = []; const p = place(w, 0, 17); let kos = 0;
    run(w, 4 * n, () => { if (p.ko <= 0 && kos < n) { p.invuln = 0; hurtPlayer(w, p, 9999, 0, 0, 0); kos++; } return Array.from({ length: players }, () => input()); }, () => w.phase === 'lost'); return w;
  };
  it('ends the run on the fifth, third or first', () => { expect(knock({ count: 1 }, 4).phase).toBe('city'); expect(knock({ count: 1 }, 5).phase).toBe('lost'); expect(knock({ count: 2 }, 3).phase).toBe('lost'); expect(knock({ count: 3 }, 1).phase).toBe('lost'); });
  it('does not count without the rule, and is kinder to two', () => { expect(knock({}, 7).phase).toBe('city'); expect(knock({ count: 3 }, 1, 2).phase).toBe('city'); });
  it('ends a boss fight too', () => { const w = createWorld(1, 1, { rules: { count: 3 }, sky: 'clear' }), p = place(w, 0, -34); startBoss(w, 'toll'); hurtPlayer(w, p, 9999, 0, 0, 0); run(w, 3); expect(w.phase).toBe('lost'); });
});

describe('Overtime bosses', () => {
  it('send a second ring and call for help', () => {
    const go = (rules: Rules) => { const w = still(0, rules), p = place(w, 0, -8); startBoss(w, 'toll'); const seen = run(w, 40, () => { p.hp = 100; p.invuln = 1; return input(); }); return { stomps: seen.filter((e) => e.k === 'stomp').length, help: w.enemies.some((e) => e.kind === 'collector') }; };
    const late = go({ overtime: 1 }), usual = go({}); expect(late.stomps).toBeGreaterThan(usual.stomps); expect(late.help).toBe(true); expect(usual.help).toBe(false);
  });
});
