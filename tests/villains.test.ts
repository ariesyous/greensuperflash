import { describe, expect, it } from 'vitest';
import { choosing } from '../src/sim/bridge';
import { T } from '../src/config/tuning';
import { startBoss } from '../src/sim/boss';
import { hurtEnemy, strike } from '../src/sim/combat';
import { startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { layMine } from '../src/sim/mines';
import { Btn } from '../src/sim/types';
import { canHurtCore, weakSpot } from '../src/sim/weak';
import { createWorld } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const still = () => { const w = quiet(); w.bagT = 1e9; return w; };

describe('the Impounder', () => {
  const fight = () => { const w = still(); place(w, 0, -8); startBoss(w, 'impound'); run(w, 3, () => { w.players[0].hp = 100; return input(); }); return { w, b: w.boss!, p: w.players[0] }; };
  it('only opens its engine once all four legs are gone, then gets up on weaker ones', () => {
    const { w, b, p } = fight(), hit = () => { const was = b.core; strike(w, p, b.x, 2, b.z, 2, 50, 0, null, null, 4, 'slam'); return was - b.core; };
    expect(b.tanks.length).toBe(4); expect(hit()).toBe(0);
    for (let i = 0; i < 4; i++) { const s = weakSpot(b, i); strike(w, p, s.x, s.y - 1, s.z, 0.1, 9999, 0, null, null, 3, 'slam'); }
    run(w, 0.1); expect(b.state).toBe('down'); expect(canHurtCore(b)).toBe(true); expect(hit()).toBeGreaterThan(20);
    run(w, T.impounder.downTime + 0.5, () => { p.hp = 100; return input(); }); expect(b.state).not.toBe('down'); expect(b.tanks[0]).toBeGreaterThan(0); expect(b.tanks[0]).toBeLessThan(b.tankMax);
  });
  it('charges, spits wrecks you can throw back, and pulls people in', () => {
    const { w, b, p } = fight(), seen = new Set<string>(); let pulled = 0, lastD = 0;
    run(w, 25, () => { p.hp = 100; seen.add(b.state); const d = Math.hypot(p.x - b.x, p.z - b.z); if (b.state === 'pull' && d < lastD) pulled++; lastD = d; return input(); });
    for (const s of ['rushWarn', 'rush', 'coins', 'pull', 'stomp']) expect(seen).toContain(s);
    expect(pulled).toBeGreaterThan(10); expect(w.props.some((o) => o.burnt)).toBe(true); expect(Math.hypot(b.x, b.z - 17)).toBeLessThan(T.impounder.leash + 0.1);
  });
  it('dies when its engine is spent, and the run is won', () => {
    const { w, b, p } = fight(); b.tanks = [0, 0, 0, 0]; run(w, 0.1); b.core = 1; strike(w, p, b.x, 2, b.z, 2, 50, 0, null, null, 4, 'slam'); run(w, 5); expect(choosing(w)).toBe(true);
  });
  it('takes turns with the Toll Collector, depending on the run', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => createWorld(s)); expect(new Set(all.map((w) => w.finale)).size).toBe(2); expect(new Set(all.map((w) => w.cast.join())).size).toBe(3);
  });
});

describe('new crooks', () => {
  it('a repo crook reels in even a flyer, unless they step off the line', () => {
    const go = (dodge: boolean) => {
      const w = still(), p = place(w, 0, -34, 9); p.hero = p.base = 'plumbline'; p.ground = false; const e = spawnEnemy(w, 'repo', 16, -34, -1); e.mad = true;
      return run(w, 3.2, () => input({ ax: 1, mz: 1, buttons: dodge && e.state === 'windup' && e.t > 0.7 && e.t < 0.75 ? Btn.Dodge : 0, mx: 0, ...(dodge ? {} : { mz: 0 }) })).some((v) => v.k === 'hurt');
    };
    expect(go(false)).toBe(true); expect(go(true)).toBe(false);
  });
  it('cones warn, then blow up whoever is near, crooks included', () => {
    const w = still(), p = place(w, 0, -34); layMine(w, 1.5, -34); const e = spawnEnemy(w, 'attendant', 3.4, -34, -1); e.state = 'held';
    const early = run(w, 0.9); expect(early.some((v) => v.k === 'mine')).toBe(true); expect(p.hp).toBe(100); e.state = 'stun'; run(w, 0.8); expect(p.hp).toBeLessThan(100); expect(e.hp).toBeLessThan(e.max); expect(w.mines.length).toBe(0);
  });
  it('a cone crook lays cones, and there is a limit', () => {
    const w = still(); place(w, 0, -34); for (let i = 0; i < 5; i++) spawnEnemy(w, 'coner', 10 + i, -34, -1).mad = true;
    let most = 0; run(w, 20, () => { w.players[0].hp = 100; most = Math.max(most, w.mines.length); return input(); }); expect(most).toBeGreaterThan(3); expect(most).toBeLessThanOrEqual(T.mine.most);
  });
  it('Surge Price gets more expensive until somebody hits back hard', () => {
    const w = still(); w.cast = [3, 1]; startCrime(w, 'duel'); const e = w.enemies.find((q) => q.kind === 'lieutenant')!; expect(e.variant).toBe(3); place(w, e.x + 8, e.z);
    run(w, 8, () => { w.players[0].hp = 100; return input(); }); const high = e.rate; expect(high).toBeGreaterThan(1.2); for (let i = 0; i < 4; i++) hurtEnemy(w, e, 30, 0, 0, 0, 'slam'); expect(e.rate).toBeLessThan(high - 0.2);
  });
});
