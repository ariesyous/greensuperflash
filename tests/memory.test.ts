import { describe, expect, it } from 'vitest';
import { CITY } from '../src/sim/city';
import { placeOf, remark, remember, standing } from '../src/sim/memory';
import { stunt, STUNTS, tight } from '../src/sim/stunts';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { Btn, type Prop } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { input, place, quiet, run } from './helpers';

const car = (o: Partial<Prop>) => ({ id: 900, kind: 'car', x: 0, y: 1, z: -34, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, angle: 0, color: 0, state: 'flying', hp: 1, by: -1, homeX: 0, homeZ: -34, homeA: 0, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0, ...o }) as Prop;

describe('the city remembers', () => {
  it('leaves a burnt-out hull behind that stays for the run, and it can be thrown once more', () => {
    const w = quiet(); w.bagT = 1e9; const o = car({ vx: 24, x: -8, by: w.players[0].id }); w.props = [o]; spawnEnemy(w, 'bruiser', 0, -34, -1); place(w, -30, -34);
    run(w, 4); expect(o.burnt).toBe(true); expect(o.hp).toBe(1); w.enemies = [];
    place(w, -160, 34); run(w, 3); expect(o.burnt).toBe(true); expect(o.y).toBeGreaterThanOrEqual(0);
    o.state = 'flying'; o.y = 2; o.vx = 30; o.by = w.players[0].id; spawnEnemy(w, 'bruiser', o.x + 5, o.z, -1); run(w, 0.5); expect(o.burnt).toBe(false); // gone, and a fresh car is parked back where it began
  });
  it('thinks well of whoever finishes jobs, and badly of whoever wrecks cars', () => {
    const w = quiet(); expect(standing(w, 0, 17)).toBe(''); remember(w, 0, 17, 1, 0, 'tram'); expect(standing(w, 0, 17)).toBe('known'); expect(remark(w, 0, 17, 'tonnage', 0.1)).toMatch(/tram/i);
    remember(w, 0, 17, 1, 0); expect(standing(w, 0, 17)).toBe('loved'); remember(w, 0, 17, 0, 6); expect(standing(w, 0, 17)).toBe('feared'); expect(placeOf(w, 0, 17).last).toBe('tram');
  });
  it('people who know you say so', () => {
    const w = createWorld(3); w.crimeT = w.bagT = 1e9; run(w, 2); const f = w.folk.find((q) => q.y >= 0)!; remember(w, f.x, f.z, 3, 0, 'party'); place(w, f.x + 6, f.z);
    expect(run(w, 8).some((e) => e.k === 'hey' && e.s !== 'Hi!')).toBe(true);
  });
});

describe('stunts', () => {
  it('pay more the first time, and always have a name', () => {
    const w = quiet(), p = place(w, 0, 17); stunt(w, 'chain', p); const a = w.pickups.length; w.stuntT = 0; stunt(w, 'chain', p); expect(w.stunts.chain).toBe(2); expect(a).toBeGreaterThan(0);
    for (const k of Object.keys(STUNTS)) expect(STUNTS[k].length).toBe(2);
  });
  it('a gap between two buildings counts as tight, an open street does not', () => {
    let gaps = 0;
    for (const b of CITY) for (const c of CITY) if (b !== c && b.base === 0 && c.base === 0 && Math.min(b.top, c.top) > 6 && c.x0 - b.x1 > 3 && c.x0 - b.x1 < 9 && Math.min(b.z1, c.z1) - Math.max(b.z0, c.z0) > 4) { if (tight(quiet(), { x: (b.x1 + c.x0) / 2, y: 2, z: (Math.max(b.z0, c.z0) + Math.min(b.z1, c.z1)) / 2, vx: 0, vz: 30 })) gaps++; }
    expect(gaps).toBeGreaterThan(5); expect(tight(quiet(), { x: 0, y: 2, z: 0, vx: 0, vz: 30 })).toBe(false);
  });
  it('one throw that flattens three is noticed', () => {
    const w = quiet(), p = place(w, -20, -34); w.bagT = 1e9; for (let i = 0; i < 4; i++) spawnEnemy(w, 'attendant', i * 0.8, -34 + (i % 2), -1).hp = 5;
    w.props = [car({ x: -6, vx: 30, by: p.id, hp: 2 })]; expect(run(w, 1).some((e) => e.k === 'stunt' && e.s === 'strike')).toBe(true);
  });
  it('a long leap counts, a flight does not', () => {
    const go = (hero: 'quickstep' | 'plumbline') => { const w = quiet(), p = place(w, -60, 0); p.hero = p.base = hero; p.vx = 40; w.bagT = 1e9; return run(w, 4, (_, n) => { if (n === 5) { p.vy = 36; p.vx = 50; } return input({ mx: 1, buttons: n > 5 && n < 8 ? Btn.Jump : 0 }); }).some((e) => e.k === 'stunt' && e.s === 'jump'); };
    expect(go('quickstep')).toBe(true); expect(go('plumbline')).toBe(false);
  });
  it('stay deterministic', () => {
    const go = () => { const w = createWorld(5); for (let n = 0; n < 900; n++) step(w, [input({ mx: Math.sin(n / 40), mz: 1, buttons: n % 30 < 3 ? Btn.Attack | Btn.Jump : 0 })]); return JSON.stringify(w); };
    expect(go()).toBe(go());
  });
});
