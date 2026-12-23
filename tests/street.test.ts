import { describe, expect, it } from 'vitest';
import { startCrime } from '../src/sim/crimes/crimes';
import { hurtEnemy, strike } from '../src/sim/combat';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { arrive } from '../src/sim/rival';
import { surprise, truck } from '../src/sim/surprise';
import { Btn, type Prop, type World } from '../src/sim/types';
import { openOffer, UPGRADES } from '../src/sim/upgrades';
import { createWorld, step } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const hold = (b: number) => () => input({ ax: 1, buttons: b });
const plumb = (y = 0) => { const w = quiet(), p = place(w, 0, -34, y); p.hero = p.base = 'plumbline'; w.bagT = 1e9; return { w, p }; };
const prop = (o: Partial<Prop>) => ({ id: 900, kind: 'car', x: 0, y: 0, z: -34, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, angle: 0, color: 0, state: 'rest', hp: 2, by: -1, homeX: 0, homeZ: -34, homeA: 0, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0, ...o }) as Prop;

describe('Plumbline', () => {
  it('burns a crook down with the held beam, and the pen runs dry', () => {
    const { w, p } = plumb(); spawnEnemy(w, 'attendant', 14, -34, -1);
    const seen = run(w, 4, hold(Btn.Attack));
    expect(seen.some((e) => e.k === 'down')).toBe(true); expect(seen.some((e) => e.s === 'PEN DRY')).toBe(true); expect(p.pen).toBeLessThan(0.6);
  });
  it('drafts a different tool each time, and landing one refills the pen', () => {
    const { w, p } = plumb(); p.pen = 0.1;
    for (let i = 0; i < 4; i++) spawnEnemy(w, 'bruiser', 4 + i, -34 + i, -1);
    const kinds = new Set<string>();
    run(w, 7, (_, n) => { w.builds.forEach((b) => kinds.add(b.kind)); p.hp = 100; return input({ ax: 1, buttons: n % 130 < 3 ? Btn.Special : 0 }); });
    expect([...kinds].sort()).toEqual(['compass', 'crane', 'square']);
    expect(w.used.tool).toBeGreaterThan(2);
  });
  it('hovers over water and holds its height without falling', () => {
    const { w, p } = plumb(); p.x = p.px = 0; p.z = p.pz = -118; p.safeX = 50; run(w, 2, () => input({ mx: 0.3 }));
    expect(p.x).toBeLessThan(40); expect(p.z).toBeLessThan(-100);
    p.y = p.py = 14; p.ground = false; run(w, 2); expect(p.y).toBeGreaterThan(12);
  });
  it('cannot be fought from the sky for free: crooks below throw things', () => {
    const { w } = plumb(12); for (let i = 0; i < 3; i++) spawnEnemy(w, 'attendant', 5 + i, -34, -1).mad = true;
    expect(run(w, 5).some((e) => e.k === 'throw')).toBe(true);
  });
});

describe('the street reacts', () => {
  const crowd = () => { const w = createWorld(3); w.crimeT = 1e9; w.bagT = 1e9; run(w, 2); return w; };
  it('has a crowd that runs from trouble and is never hurt', () => {
    const w = crowd(), near = w.folk.filter((f) => f.y >= 0); expect(near.length).toBeGreaterThan(8);
    const f = near[0]; w.events = []; w.props.push(prop({ hp: 1, x: f.x + 5, z: f.z, y: 1.5, state: 'flying', vx: 0, vy: -20, by: -1 }));
    w.shots.push({ id: 901, kind: 'meteor', x: f.x + 5, y: 1, z: f.z, px: 0, py: 0, pz: 0, vx: 0, vy: -20, vz: 0, dmg: 5, t: 0, by: -1 });
    run(w, 0.3); expect(f.mood).toBe('flee');
    const n = w.folk.length; run(w, 6); expect(w.folk.length).toBe(n);
  });
  it('films a fight, and a crowd fills the Merge meter', () => {
    const w = crowd(), p = w.players[0], f = w.folk.find((q) => q.y >= 0)!; place(w, f.x + (f.vertical ? 10 : 0), f.z + (f.vertical ? 0 : 10));
    const e = spawnEnemy(w, 'bruiser', p.x + 3, p.z, -1); e.state = 'stun'; w.meter = 0;
    run(w, 5, () => { p.hp = 100; w.comboT = 2; e.state = 'stun'; e.t = 0; return input(); });
    expect(w.meter).toBeGreaterThan(0.3);
  });
  it('drivers honk at a hero in the road, then turn round', () => {
    const w = quiet(); place(w, 0, -34); w.bagT = 1e9; w.props = [prop({ x: -8, z: -34, state: 'drive', route: 1, lane: 1, dir: 1, driver: true })];
    const seen = run(w, 6); expect(seen.some((e) => e.k === 'honk')).toBe(true); expect(w.props[0].dir).toBe(-1);
  });
  it('a driver bails out when their car is picked up', () => {
    const w = quiet(), p = place(w, 0, -34); p.hero = p.base = 'tonnage'; w.props = [prop({ x: 3, z: -34, state: 'drive', route: 1, lane: 1, driver: true })];
    expect(run(w, 0.4, (_, n) => input({ buttons: n < 3 ? Btn.Attack : 0 })).some((e) => e.k === 'bail')).toBe(true); expect(p.held).toBe(900);
  });
  it('a pickpocket runs for it and drops the bag when caught', () => {
    const w = quiet(); place(w, 0, -34); const e = spawnEnemy(w, 'attendant', 8, -34, -80); e.bag = true; run(w, 1.5); expect(Math.hypot(e.x, e.z + 34)).toBeGreaterThan(14);
    w.pickups = []; hurtEnemy(w, e, 999, 1, 0, 5); expect(w.pickups.length).toBeGreaterThan(9);
  });
});

describe('surprises', () => {
  it('rival crooks fight the Levy as well as the hero', () => {
    const w = quiet(); place(w, -40, -34); w.bagT = 1e9; const a = spawnEnemy(w, 'attendant', 0, -34, -1), b = spawnEnemy(w, 'attendant', 4, -34, -60); b.team = 1;
    run(w, 6); expect(Math.min(a.hp / a.max, b.hp / b.max)).toBeLessThan(1);
  });
  it('a runaway truck warns first, then flattens whoever stays', () => {
    const w = quiet(); w.bagT = 1e9; const p = place(w, -34, 34); expect(truck(w)).toBe(true); const e = spawnEnemy(w, 'attendant', p.x + w.trucks[0].dx * 3, p.z + w.trucks[0].dz * 3, -1); e.state = 'held';
    run(w, 1); expect(p.hp).toBe(100); e.state = 'stun'; run(w, 3.5); expect(p.hp).toBeLessThan(100); expect(w.trucks.length).toBe(0);
  });
  it('every surprise can start and passes', () => {
    for (const s of ['blackout', 'rivals', 'spill', 'truck'] as const) { const w = quiet(); w.bagT = 1e9; place(w, 0, 17); surprise(w, s); run(w, 18, () => { w.players[0].hp = 100; return input(); }); expect(w.dark).toBe(0); expect(w.phase).toBe('city'); }
  });
});

describe('the Adjuster', () => {
  const meet = (seen: number) => { const w = quiet(); w.bagT = 1e9; place(w, 0, 17); w.used = { punch: 20, dash: 3 }; w.rival.seen = seen; arrive(w); return { w, e: w.enemies.find((q) => q.variant === 2)! }; };
  it('shrugs off the move you use most and nothing else', () => {
    const { w, e } = meet(0), p = w.players[0]; expect(w.rival.guard).toBe('punch');
    const hit = (tag: 'punch' | 'slam') => { const was = e.hp; w.moves = []; strike(w, p, e.x, e.y, e.z, 1, 50, 0, null, null, 3, tag); return was - e.hp; };
    expect(hit('punch') * 3).toBeLessThan(hit('slam'));
  });
  it('escapes twice, then can be beaten for a unique power', () => {
    const a = meet(0); hurtEnemy(a.w, a.e, 9999, 0, 0, 0); expect(run(a.w, 0.2).some((v) => v.k === 'rivalFled')).toBe(true); expect(a.w.rival.beaten).toBe(false);
    const b = meet(2); hurtEnemy(b.w, b.e, 9999, 0, 0, 0); run(b.w, 0.2); expect(b.w.rival.beaten).toBe(true); expect(b.w.up.loophole).toBe(1);
  });
});

describe('new jobs', () => {
  const start = (kind: 'party' | 'parcel') => { const w = quiet(); w.bagT = 1e9; const c = startCrime(w, kind); c.surprise = -1; return { w, c }; };
  it('a street party is lost if the Levy gets in, and won if they are kept out', () => {
    const a = start('party'); place(a.w, a.c.x + 80 > 150 ? a.c.x - 80 : a.c.x + 80, a.c.z); run(a.w, 60, undefined, () => a.c.after > 0); expect(a.c.state).toBe('lost');
    const b = start('party'); place(b.w, b.c.x, b.c.z); run(b.w, 60, () => { b.w.enemies = []; return input(); }, () => b.c.after > 0); expect(b.c.state).toBe('won');
  });
  it('the ticking parcel is picked up, dropped on a knockout, and thrown out at sea', () => {
    const { w, c } = start('parcel'), p = place(w, c.x, c.z); w.enemies = []; run(w, 0.1); expect(c.carrier).toBe(p.id);
    p.ko = 1; run(w, 0.1); expect(c.carrier).toBe(-1); p.ko = 0; place(w, c.x, c.z); run(w, 0.1); expect(c.carrier).toBe(p.id);
    p.hero = p.base = 'plumbline'; place(w, c.spots[0].x, c.spots[0].z, 3); run(w, 0.1); expect(c.state).toBe('won');
  });
});

describe('fusions', () => {
  it('are offered as soon as both halves are owned, and only then', () => {
    for (const u of UPGRADES.filter((q) => q.from?.[0])) {
      const w = quiet(), hero = u.for === 'any' ? 'quickstep' : u.for; w.players[0].hero = w.players[0].base = hero as World['players'][0]['base'];
      w.up = { [u.from![0]]: 1 }; openOffer(w); expect(w.offer).not.toContain(u.id);
      w.up[u.from![1]] = 1; openOffer(w); expect(w.offer).toContain(u.id);
    }
  });
  it('survive being saved as JSON, and stay deterministic', () => {
    const go = () => { let w = createWorld(9, 1, { hero: 'plumbline' }); w.up = { kaleido: 1, plan: 1, watch: 1 }; for (let n = 0; n < 900; n++) { if (n === 400) w = JSON.parse(JSON.stringify(w)); step(w, [input({ mx: Math.sin(n / 50), mz: 1, buttons: n % 100 < 50 ? Btn.Attack : n % 100 < 53 ? Btn.Special : 0 })]); } return JSON.stringify(w); };
    expect(go()).toBe(go());
  });
});
