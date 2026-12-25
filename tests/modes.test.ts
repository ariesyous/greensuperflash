import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { choosing, decide } from '../src/sim/bridge';
import { T } from '../src/config/tuning';
import { FIXTURES } from '../src/sim/city';
import { hurtPlayer } from '../src/sim/combat';
import { codeOf, readCode } from '../src/sim/code';
import { dailyFor, today, untilNext } from '../src/sim/daily';
import { smashAround } from '../src/sim/grip';
import { bossBeaten, chain, FIGHTS, fightAt, livesFor, type Mode, penalty } from '../src/sim/modes';
import { startBoss } from '../src/sim/boss';
import { pointsOf, PRESETS, type Rules } from '../src/sim/surcharge';
import type { World } from '../src/sim/types';
import { LOCKED } from '../src/sim/upgrades';
import { createWorld } from '../src/sim/world';
import { input, place, run } from './helpers';

const make = (mode: Mode, o: { rules?: Rules; players?: number; seed?: number } = {}) => createWorld(o.seed ?? 3, o.players ?? 1, { mode, rules: o.rules, sky: 'clear' });
const safe = (w: World) => w.players.forEach((p) => { p.invuln = 1e9; });
/** Take whatever is offered, so that the city moves on. */
const taking = (w: World) => input({ pick: w.offer ? 0 : -1 });

describe('Rampage', () => {
  it('lasts three minutes, has no jobs, and ends by itself', () => {
    const w = make('rampage'); safe(w); w.wanted.squad = 1e9; const seen = run(w, T.rampage.time + 5, taking, (q) => q.phase === 'won');
    expect(w.phase).toBe('won'); expect(w.time).toBeCloseTo(T.rampage.time + w.bout.won, 0); expect(w.crimes).toEqual([]); expect(w.boss).toBe(null);
    expect(seen.filter((e) => e.k === 'tick').map((e) => e.n)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]); expect(seen.some((e) => e.k === 'call' || e.k === 'crimeStart')).toBe(false);
  });
  it('sends somebody to hit within seconds', () => { const w = make('rampage'); safe(w); expect(run(w, 5, taking).some((e) => e.k === 'squad')).toBe(true); });
  it('gives time for long chains, but only so much', () => {
    const w = make('rampage'); safe(w); w.wanted.squad = 1e9; const was = w.bout.clock;
    w.combo = T.rampage.every; w.comboT = 9; run(w, 1 / 60); expect(w.bout.clock).toBeCloseTo(was + T.rampage.extra - 1 / 60);
    for (let n = 2; n < 60; n++) { w.combo = T.rampage.every * n * n; w.comboT = 9; run(w, 1 / 60, taking); } expect(w.bout.won).toBe(T.rampage.most);
  });
  it('counts wreckage in the chain, which no other mode does', () => { for (const m of ['rampage', 'classic'] as Mode[]) { const w = make(m), was = w.combo; chain(w); expect(w.combo - was).toBe(m === 'rampage' ? 1 : 0); } });
  it('takes time for a knockout, and more with Counted out', () => {
    for (const count of [0, 2]) { const w = make('rampage', { rules: { count } }), was = w.bout.clock; expect(w.lives).toBe(-1); hurtPlayer(w, w.players[0], 9999, 1, 0, 5); expect(w.bout.clock).toBe(was - penalty(w)); expect(penalty(w)).toBe(T.rampage.ko * (1 + count)); expect(w.phase).toBe('city'); }
  });
  it('gives one upgrade for each new star, and none for earning it twice', () => {
    const w = make('rampage'); safe(w); w.wanted.squad = 1e9; w.wanted.level = 2.5; run(w, 1 / 60); expect(w.picks).toBe(2); w.picks = 0; w.wanted.level = 1; run(w, 1 / 60); w.wanted.level = 2.5; run(w, 1 / 60); expect(w.picks).toBe(0);
  });
  it('puts smashed property back once nobody is near', () => {
    const w = make('rampage'); safe(w); w.wanted.squad = 1e9; const i = FIXTURES.findIndex((f) => f.kind === 'meter'), f = FIXTURES[i];
    place(w, f.x + 3, f.z); smashAround(w, f.x, f.y, f.z, 1, 2); expect(w.broken[i]).toBe(true); run(w, 2, taking); expect(w.broken[i]).toBe(true);
    place(w, f.x > 0 ? f.x - 120 : f.x + 120, -34); run(w, 1, taking); expect(w.broken[i]).toBe(false);
  });
});

describe('Endless', () => {
  it('always counts knockouts, and never allows more than three', () => {
    for (const rules of [{}, PRESETS.standard.rules, PRESETS.hard.rules]) expect(make('endless', { rules }).lives).toBe(3);
    expect(livesFor('endless', 3, 1)).toBe(1); expect(livesFor('endless', 0, 2)).toBe(5); expect(livesFor('classic', 0, 1)).toBe(-1);
  });
  it('starts the city over after a boss, tougher, with your upgrades kept', () => {
    const w = make('endless'), first = w.finale; w.up = { strong: 2 }; w.solved = 5; w.act = 2; w.grip = 0; w.free = ['docks']; w.broken = w.broken.map(() => true); w.lives = 2;
    startBoss(w); const hp = w.boss!.tankMax; safe(w); w.boss!.state = 'dead'; w.boss!.t = 0; const seen = run(w, 4.2);
    expect(seen.some((e) => e.k === 'round')).toBe(true); expect([w.phase, w.boss, w.grip, w.act, w.free.length, w.bout.round, w.lives, w.up.strong, w.picks]).toEqual(['city', null, 100, 0, 0, 1, 2, 2, 1]);
    expect(w.broken.some(Boolean)).toBe(false); expect(w.finale).not.toBe(first);
    const kind = first; startBoss(w, kind); expect(w.boss!.tankMax).toBeGreaterThan(hp * 1.1);
    const calls = run(make('endless'), 3); expect(calls.some((e) => e.k === 'call')).toBe(true);
  });
  it('asks for two jobs before each lieutenant, counting from the start of the round', () => {
    const w = make('endless'); safe(w); w.solved = 7; w.bout.before = 5; w.crimeT = 0; run(w, 0.1); expect(w.crimes.map((c) => c.kind)).toEqual(['duel']);
    const v = make('endless'); safe(v); v.solved = 6; v.bout.before = 5; v.crimeT = 0; run(v, 0.1); expect(v.crimes.some((c) => c.kind === 'duel')).toBe(false);
  });
});

describe('Boss rush', () => {
  it('is three lieutenants, the Adjuster and both bosses, in an order that belongs to the seed', () => {
    const orders = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const w = make('rush', { seed }), f = Array.from({ length: FIGHTS }, (_, n) => fightAt(w, n));
      expect(f.slice(0, 3).map((q) => q.lt).sort()).toEqual([0, 1, 3]); expect(f[3].lt).toBe(2); expect(f.slice(4).map((q) => q.boss).sort()).toEqual(['impound', 'toll']); expect(f[4].boss).toBe(w.finale); orders.add(f.map((q) => q.lt ?? q.boss).join());
    }
    expect(orders.size).toBeGreaterThan(6);
  });
  it('goes through all six, with an upgrade after each, and then it is won', () => {
    const w = make('rush'); safe(w); const met: string[] = []; let offers = 0;
    run(w, 200, (q) => { if (q.offer) return taking(q); for (const e of q.enemies) if (e.kind === 'lieutenant' && e.state !== 'down') { met.push(String(e.variant)); e.state = 'down'; e.t = 0; } if (q.boss && q.boss.state !== 'dead') { met.push(q.boss.kind); q.boss.state = 'dead'; q.boss.t = 0; } return input(); }, (q) => { offers += q.events.filter((e) => e.k === 'offer').length; return q.phase === 'won'; });
    expect(w.phase).toBe('won'); expect(met).toEqual(Array.from({ length: FIGHTS }, (_, n) => { const f = fightAt(w, n); return String(f.lt ?? f.boss); })); expect(offers).toBe(FIGHTS - 1); expect(w.bout.stage).toBe(FIGHTS); expect(w.crimes).toEqual([]);
  });
  it('lets nobody run away', () => { const w = make('rush'); safe(w); run(w, 2, taking); expect(w.bout.foe).toBeGreaterThan(0); place(w, -125, 100); run(w, 0.1, taking); const e = w.enemies.find((q) => q.id === w.bout.foe)!; expect(Math.hypot(e.x + 125, e.z - 100)).toBeLessThan(25); });
  it('comes for a hero who waits out at sea', () => {
    for (const stage of [0, 3]) { const w = make('rush'); safe(w); w.bout.stage = stage; for (let n = 0; n < 240; n++) { place(w, 24, -121); run(w, 1 / 60, taking); } expect(w.enemies.some((e) => e.kind === 'lieutenant')).toBe(true); }
  });
  it('keeps the stars out of it', () => { const w = make('rush'); safe(w); w.wanted.level = 0; run(w, 5, taking); smashAround(w, FIXTURES[0].x, FIXTURES[0].y, FIXTURES[0].z, 9, 9); expect(w.wanted.level).toBe(0); });
  it('ends when the knockouts run out', () => { const w = make('rush', { rules: { count: 3 } }); hurtPlayer(w, w.players[0], 9999, 1, 0, 5); run(w, 3); expect(w.phase).toBe('lost'); });
});

it('a classic run still ends with its boss', () => { const w = make('classic'); startBoss(w); bossBeaten(w); expect(choosing(w)).toBe(true); decide(w, 0); expect(w.phase).toBe('won'); });
it.each(['rampage', 'endless', 'rush'] as Mode[])('%s travels in a run code', (mode) => { const w = make(mode, { rules: PRESETS.hard.rules }); expect(readCode(codeOf(w))).toMatchObject({ mode, seed: 3, rules: PRESETS.hard.rules }); });

describe('the Daily run', () => {
  const D = 20811, noon = D * 864e5 + 432e5;
  it('is the same all day, and changes at midnight UTC', () => {
    expect(today(noon)).toBe(D); expect(today(D * 864e5)).toBe(D); expect(today(D * 864e5 - 1)).toBe(D - 1); expect(untilNext(noon)).toBe(432e5);
    expect(dailyFor(D)).toEqual(dailyFor(D)); expect(dailyFor(D).seed).not.toBe(dailyFor(D + 1).seed);
  });
  it('is harder than Standard, easier than Hard, and always ends', () => {
    const seen = new Set<string>(), low = pointsOf(PRESETS.standard.rules), high = pointsOf(PRESETS.hard.rules);
    for (let d = D; d < D + 400; d++) { const q = dailyFor(d); expect(pointsOf(q.rules)).toBeGreaterThan(low); expect(pointsOf(q.rules)).toBeLessThan(high); expect(q.rules.count).toBeGreaterThan(0); expect(q.unlocked).toBe(LOCKED.length); seen.add(Object.keys(q.rules).join()); }
    expect(seen.size).toBeGreaterThan(40);
  });
  it('gives every hero a day in each stretch of three', () => { for (let b = 6937; b < 6970; b++) expect(new Set([0, 1, 2].map((k) => dailyFor(b * 3 + k).hero)).size).toBe(3); });
});

describe('what gets saved', () => {
  let meta: typeof import('../src/meta');
  beforeAll(async () => { (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => {} }; meta = await import('../src/meta'); });
  beforeEach(() => { Object.assign(meta.save, { rep: 0, wins: 0, best: 0, ...meta.unplayed() }); });
  const done = (mode: Mode, score: number, o: Partial<World> = {}) => { const w = make(mode); w.score = score; w.phase = 'won'; w.time = 200; Object.assign(w, o); return w; };
  const daily = (day: number, score: number, phase: World['phase'] = 'won') => { const w = done('classic', score, { day, phase: 'city' }); meta.openDaily(w); w.phase = phase; return w; };
  it('keeps a best score for each mode', () => {
    meta.bank(done('classic', 100)); meta.bank(done('rampage', 900)); meta.bank(done('rampage', 300)); const e = done('endless', 500, { phase: 'lost' }); e.bout.round = 3; meta.bank(e); meta.bank(done('rush', 50)); meta.bank(done('rush', 40, { time: 150 })); meta.bank(done('rush', 999, { time: 90, phase: 'lost' }));
    expect(meta.save).toMatchObject({ best: 100, bests: { rampage: 900, endless: 500, rush: 999 }, round: 4, fastest: 150 }); expect(meta.bestOf(done('rampage', 0))).toBe(900); expect(meta.save.rep).toBeGreaterThan(0);
  });
  it('counts only the first try of a day', () => {
    const a = daily(500, 1000); expect(meta.counts(a)).toBe(true); meta.bank(a); const b = daily(500, 9000); expect(meta.counts(b)).toBe(false); meta.bank(b);
    expect(meta.save.daily).toMatchObject({ day: 500, score: 1000, end: 'won', streak: 1 }); expect(meta.save.best).toBe(0);
  });
  it('uses up the try even if the page is closed, and keeps the score so far', () => { const w = daily(500, 0, 'city'); w.score = 700; meta.noteDaily(w); expect(meta.triedDaily(500)).toBe(true); expect(meta.save.daily).toMatchObject({ score: 700, end: '' }); });
  it('counts days finished in a row, won or lost', () => {
    meta.bank(daily(500, 1)); meta.bank(daily(501, 1, 'lost')); expect(meta.save.daily.streak).toBe(2); expect(meta.streakOn(502)).toBe(2); expect(meta.streakOn(503)).toBe(0); meta.bank(daily(503, 1)); expect(meta.save.daily.streak).toBe(1);
    meta.bank(daily(504, 5, 'city')); expect(meta.save.daily).toMatchObject({ day: 504, score: 5, streak: 1, last: 503 }); // walked away
  });
});
