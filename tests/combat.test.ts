import { describe, expect, it } from 'vitest';
import { choosing } from '../src/sim/bridge';
import { T } from '../src/config/tuning';
import { startBoss } from '../src/sim/boss';
import { GLOVE_SPOTS, OUTPOSTS, SHOPS, TRIALS } from '../src/sim/city';
import { freshness, hurtEnemy } from '../src/sim/combat';
import { byId } from '../src/sim/upgrades';
import { startCrime } from '../src/sim/crimes/crimes';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { BLUEPRINTS, Btn, type Prop, type World } from '../src/sim/types';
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
    const seen = run(w, 60, undefined, () => p.ko > 0); expect(seen.some((e) => e.k === 'ko')).toBe(true); w.enemies = []; run(w, 3); expect(p.hp).toBe(100);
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
    const { w, p } = gloved(); p.bp = BLUEPRINTS.indexOf('wall');
    const seen = run(w, 4, tap(Btn.Glove, 24)); expect(w.builds.some((b) => b.over) || seen.some((e) => e.k === 'burst')).toBe(true);
    expect(seen.some((e) => e.k === 'denied')).toBe(true); expect(p.ink).toBeGreaterThanOrEqual(T.glove.debtFloor);
    const low = p.ink; const later = run(w, 12); expect(p.ink).toBeGreaterThan(low); expect(later.some((e) => e.k === 'burst')).toBe(true); expect(w.builds.length).toBe(0);
  });
  it('cannon, hammer and planes all damage enemies', () => {
    for (const bp of ['cannon', 'hammer', 'planes'].map((b) => BLUEPRINTS.indexOf(b as never))) { const { w, p } = gloved(); p.bp = bp; const e = spawnEnemy(w, 'bruiser', 7, -34, -1); run(w, 1.5, tap(Btn.Glove, 999)); expect(e.hp).toBeLessThan(T.enemies.bruiser.hp); }
  });
  it('ramps launch a runner into the air', () => {
    const { w, p } = gloved(); p.bp = BLUEPRINTS.indexOf('ramp'); p.vx = 28; let top = 0;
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
    w3.builds.push({ id: 5000, kind: 'wall', x: v.x + Math.sin(v.angle) * 8, y: 0, z: v.z + Math.cos(v.angle) * 8, angle: v.angle, scale: 1, over: false, t: 0, life: 9, cd: 0, hp: 60, by: -1, hook: -1 });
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
    const w = quiet(), p = place(w, 0, 0); startBoss(w, 'toll'); const b = w.boss!; run(w, 3); b.tanks = [0, 0, 0];
    p.hero = p.base = 'tonnage'; const chase = () => { const dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); return { mx: dx / d, mz: dz / d, ax: dx / d, az: dz / d }; };
    run(w, 2, (_, n) => input({ ...chase(), buttons: n % 24 < 3 ? Btn.Attack : 0 })); expect(b.core).toBeGreaterThan(T.boss.coreHp - 60);
    w.meter = 100;
    run(w, 60, (_, n) => { p.hp = 100; return input({ ...chase(), buttons: (n % 24 < 3 ? Btn.Attack : 0) | (n % 60 < 3 ? Btn.Merge : 0) }); }, () => choosing(w));
    expect(b.state).toBe('dead'); expect(choosing(w) || w.phase === 'won').toBe(true);
  });
  it('arrives after enough crimes, and each broken tank feeds the meter', () => {
    const w = quiet(); w.grip = 0; w.act = 2; w.rival.beaten = true; run(w, 5.2); expect(w.phase).toBe('boss');
    const b = w.boss!; run(w, 3); b.tanks = [1, 0, 0]; const p = place(w, 0, 0); w.enemies = []; w.meter = 0;
    run(w, 20, (_, n) => { p.hp = 100; const a = b.angle, dx = b.x + Math.sin(a) * 6 - p.x, dz = b.z + Math.cos(a) * 6 - p.z, d = Math.hypot(dx, dz) + 0.01; return input({ mx: dx / d, mz: dz / d, buttons: n % 24 < 3 ? Btn.Attack : 0 }); }, () => w.meter >= 100);
    expect(w.meter).toBe(100);
  });
});

describe('fighting smarter than mashing', () => {
  const vs = (kind: 'barrier' | 'charger' | 'clerk' | 'drone', x = 6): { w: World; p: World['players'][0]; e: World['enemies'][0] } => { const w = quiet(), p = place(w, 0, -34); return { w, p, e: spawnEnemy(w, kind, x, -34, -1, kind === 'drone' ? 5 : 0) }; };
  it('repeating one move weakens it and a fresh move is stronger', () => {
    const w = quiet(); w.moves = []; const fresh = freshness(w, 'dash'); w.moves = ['dash', 'dash', 'dash', 'dash', 'dash', 'dash'];
    expect(freshness(w, 'dash')).toBeLessThan(fresh * 0.5); expect(freshness(w, 'air')).toBe(fresh);
  });
  it('barriers block from the front but not from behind or above', () => {
    const { w, e } = vs('barrier'); e.facing = -Math.PI / 2;
    hurtEnemy(w, e, 30, 1, 0, 5, 'dash'); expect(e.hp).toBeGreaterThan(e.max - 5);
    hurtEnemy(w, e, 30, -1, 0, 5, 'dash'); const mid = e.hp; expect(mid).toBeLessThan(e.max - 25);
    e.state = 'chase'; hurtEnemy(w, e, 30, 1, 0, 5, 'slam'); expect(e.hp).toBeLessThan(mid - 25);
  });
  it('a clerk protects the crew until it is dealt with', () => {
    const { w, e } = vs('clerk'), thug = spawnEnemy(w, 'attendant', 8, -34, -1);
    hurtEnemy(w, thug, 20, 1, 0, 0, 'dash'); expect(thug.max - thug.hp).toBeCloseTo(5); e.state = 'down'; hurtEnemy(w, thug, 20, 1, 0, 0, 'dash'); expect(thug.max - thug.hp).toBeCloseTo(25);
  });
  it('a charger that hits a wall is left dazed', () => {
    const w = quiet(), p = place(w, -51, 56), e = spawnEnemy(w, 'charger', -51, 48, -1); e.mad = true;
    w.builds.push({ id: 5000, kind: 'wall', x: -51, y: 0, z: 53, angle: 0, scale: 1, over: false, t: 0, life: 99, cd: 0, hp: 60, by: p.id, hook: -1 });
    let dazed = false; run(w, 6, () => input(), () => (dazed ||= e.state === 'stun')); expect(dazed).toBe(true);
  });
  it('both heroes can reach a drone', () => {
    for (const hero of ['quickstep', 'tonnage'] as const) {
      const { w, p, e } = vs('drone', 5); p.hero = p.base = hero;
      run(w, 8, (_, n) => { p.hp = 100; const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz) || 1; return input({ mx: dx / d, mz: dz / d, buttons: (n % 24 < 3 ? Btn.Attack : 0) | (hero === 'tonnage' && p.y < e.y - 0.5 ? Btn.Jump : 0) }); }, () => e.state === 'down');
      expect(e.state, hero).toBe('down');
    }
  });
  it('a last-moment dodge avoids the hit and slows everyone else', () => {
    const w = quiet(), p = place(w, 0, -34), e = spawnEnemy(w, 'attendant', 1.8, -34, -1); e.state = 'windup'; e.t = 0.35; e.facing = -Math.PI / 2;
    const seen = run(w, 0.4, (_, n) => input({ mx: -1, buttons: n < 3 ? Btn.Dodge : 0 }));
    expect(seen.some((q) => q.k === 'perfect')).toBe(true); expect(w.slow).toBeGreaterThan(0); expect(p.hp).toBe(100); expect(p.focus).toBeGreaterThan(0);
  });
});

describe('upgrades and street life', () => {
  it('offers three different upgrades that suit the hero, and freezes the city until one is taken', () => {
    for (let seed = 1; seed < 30; seed++) {
      const w = quiet(1, seed); w.players[0].hero = w.players[0].base = 'tonnage'; w.picks = 1; run(w, 0.1);
      expect(new Set(w.offer).size).toBe(3); expect(w.offer!.some((id) => byId(id).for === 'quickstep')).toBe(false);
      const t = w.time; run(w, 1); expect(w.time).toBe(t);
      const id = w.offer![1]; run(w, 1 / 60, () => input({ pick: 1 })); expect(w.up[id]).toBe(1); expect(w.offer).toBe(null); run(w, 0.5); expect(w.time).toBeGreaterThan(t);
    }
  });
  it('waits for a hero before a call starts, and unanswered calls lapse without penalty', () => {
    const w = quiet(), c = startCrime(w, 'van', true); place(w, c.x > 0 ? -165 : 122, 150);
    run(w, 5); expect(c.wait).toBe(true); expect(c.t).toBe(0); run(w, 100); expect(w.crimes.includes(c)).toBe(false); expect(w.lost).toBe(0);
    const d = startCrime(w, 'blimp', true); place(w, d.x, d.z); run(w, 0.1); expect(d.wait).toBe(false);
  });
  it('locks, rooftops and duels can each be won', () => {
    for (const kind of ['locks', 'roofs'] as const) for (let seed = 1; seed < 12; seed++) {
      const w = quiet(1, seed), c = startCrime(w, kind); expect(c.spots.length, `${kind} ${seed}`).toBeGreaterThan(2);
      for (const s of c.spots) { const p = w.players[0]; p.hp = 100; p.x = s.x; p.y = s.y; p.z = s.z; p.ko = 0; if (kind === 'locks') s.done = true; run(w, 0.05); }
      expect(c.state).toBe('won');
    }
    const w = quiet(), c = startCrime(w, 'duel'); w.enemies[0].hp = 1; hurtEnemy(w, w.enemies[0], 5, 1, 0, 1); run(w, 0.1); expect(c.state).toBe('won'); expect(w.act).toBe(1); expect(w.picks).toBe(2);
  });
  it('races, outposts and the shop pay out', () => {
    const w = quiet(), t = TRIALS[0], p = place(w, t.x, t.z); run(w, 0.1); expect(w.trial?.i).toBe(0);
    for (const g of t.gates) { p.x = g.x; p.y = g.y + 0.5; p.z = g.z; run(w, 0.04); } expect(w.trialsDone[0]).toBe(true); expect(w.tokens).toBeGreaterThanOrEqual(T.trial.tokens);
    const o = OUTPOSTS[1]; place(w, o.x + 20, o.z); run(w, 0.1); expect(w.enemies.length).toBe(3); w.enemies.forEach((e) => { e.state = 'down'; e.t = 0; }); run(w, 0.1); expect(w.outposts[1].done).toBe(true);
    w.tokens = 40; place(w, SHOPS[0].x, SHOPS[0].z); run(w, 0.3); expect(w.offer).not.toBe(null); expect(w.tokens).toBeLessThan(20);
  });
});
