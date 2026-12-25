import { beforeAll, describe, expect, it } from 'vitest';
import { newSeed, poolFor, readCode, writeCode } from '../src/sim/code';
import { type Condition, conditionFor, CONDITIONS } from '../src/sim/conditions';
import { startCrime } from '../src/sim/crimes/crimes';
import { type Mode, MODES } from '../src/sim/modes';
import { nextRandom } from '../src/sim/rng';
import { bonusOf, fromLevel, pointsOf, PRESETS, presetOf, RULES, type Rules, tidyRules } from '../src/sim/surcharge';
import { LOCKED, openOffer } from '../src/sim/upgrades';
import { createWorld } from '../src/sim/world';
import { playRun } from './bot';
import { input, place, run } from './helpers';

describe('the same seed gives the same run', () => {
  it('whatever the fighting used up and wherever the hero stands', () => {
    const go = (noise: number) => {
      const w = createWorld(77), out: string[] = []; w.solved = 3;
      for (let n = 0; n < 12; n++) { for (let k = 0; k < noise * n; k++) nextRandom(w); place(w, noise * 9, -34); const c = startCrime(w, w.bag[n], true); out.push([c.kind, c.x, c.z, c.twist, c.limit, c.spots.map((s) => [s.x, s.z])].join()); w.enemies = []; w.crimes = []; w.civs = []; }
      for (let n = 0; n < 5; n++) { nextRandom(w); w.offer = null; openOffer(w); out.push(w.offer!.join()); }
      return out;
    };
    expect(go(0)).toEqual(go(7));
  });
  it('in full runs played in two different ways', () => {
    const a = playRun(5, 'tonnage', 'mixed', 4), b = playRun(5, 'tonnage', 'mash', 4), n = Math.min(a.calls.length, b.calls.length);
    expect(n).toBeGreaterThan(3); expect(a.calls.slice(0, n)).toEqual(b.calls.slice(0, n)); expect([a.w.finale, a.w.cast, a.w.sky]).toEqual([b.w.finale, b.w.cast, b.w.sky]); expect(a.w.score).not.toBe(b.w.score);
  }, 60000);
  it('and another seed gives another', () => { const order = (s: number) => createWorld(s).bag.join(); expect(new Set([1, 2, 3, 4, 5, 6].map(order)).size).toBe(6); });
});

describe('run codes', () => {
  it('survive the trip, whatever is in them', () => {
    for (let n = 0; n < 400; n++) {
      const rules: Rules = {}; for (const r of RULES) { const v = Math.floor(Math.random() * (r.points.length + 1)); if (v) rules[r.id] = v; }
      const c = { seed: newSeed(), mode: MODES[n % MODES.length] as Mode, rules, unlocked: Math.floor(Math.random() * (LOCKED.length + 1)) }, s = writeCode(c);
      expect(s).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/); expect(readCode(s)).toEqual(c); expect(readCode(` ${s.toLowerCase().replace(/-/g, '')} `)).toEqual(c);
    }
  });
  it('catch typing mistakes', () => {
    const s = writeCode({ seed: 123456789, mode: 'classic', rules: PRESETS.hard.rules, unlocked: 3 }); let slipped = 0, tries = 0;
    for (let i = 0; i < s.length; i++) for (const c of '0123456789ABCDEFGHJKMNPQRSTVWXYZ') if (s[i] !== '-' && s[i] !== c) { tries++; if (readCode(s.slice(0, i) + c + s.slice(i + 1))) slipped++; }
    expect(slipped / tries).toBeLessThan(0.02); for (const bad of ['', 'hello', '!!!!-!!!!-!!!!', s + '0']) expect(readCode(bad)).toBe(null);
  });
  it('bring the right upgrades along', () => { expect(poolFor(LOCKED.length).length - poolFor(0).length).toBe(LOCKED.length); });
});

describe('rules', () => {
  it('each preset is harder than the last', () => { const p = Object.values(PRESETS).map((q) => pointsOf(q.rules)); expect(p).toEqual([...p].sort((a, b) => a - b)); expect(new Set(p).size).toBe(4); expect(p[0]).toBe(0); expect(bonusOf(PRESETS.brutal.rules)).toBeGreaterThan(bonusOf(PRESETS.hard.rules)); });
  it('knows a preset when it sees one, and drops nonsense', () => { expect(presetOf(tidyRules(PRESETS.hard.rules))).toBe('hard'); expect(presetOf({ rush: 1 })).toBe(null); expect(tidyRules({ rush: 9, skin: -2, nope: 3, hands: 'x' })).toEqual({ rush: 1 }); expect(tidyRules(null)).toEqual({}); });
  it('Slim pickings offers two', () => { const w = createWorld(3, 1, { rules: { slim: 1 } }); openOffer(w); expect(w.offer!.length).toBe(2); });
  it('Hot start begins with two stars', () => { expect(createWorld(3, 1, { rules: { hot: 1 } }).wanted.level).toBe(2); });
});

describe('city conditions', () => {
  it('every one turns up', () => { const seen = new Set(Array.from({ length: 80 }, (_, s) => conditionFor(s))); expect(seen.size).toBe(Object.keys(CONDITIONS).length); });
  it('do what they say', () => {
    const count = (sky: Condition, f: (w: ReturnType<typeof createWorld>) => number) => f(createWorld(4, 1, { sky }));
    const cars = (w: ReturnType<typeof createWorld>) => w.props.filter((o) => o.state === 'drive').length, barrels = (w: ReturnType<typeof createWorld>) => w.props.filter((o) => o.kind === 'barrel').length;
    expect(count('gridlock', cars)).toBe(count('clear', cars) * 2); expect(count('barrels', barrels)).toBeGreaterThan(count('clear', barrels) + 50); expect(count('festival', (w) => w.folk.length)).toBeGreaterThan(count('clear', (w) => w.folk.length));
    const leap = (sky: Condition) => { const w = createWorld(4, 1, { sky }); w.crimeT = w.bagT = 1e9; w.props = []; const p = place(w, 0, 17); let top = 0; run(w, 2, (_, n) => { top = Math.max(top, p.y); return input({ buttons: n > 2 && n < 40 ? 4 : 0 }); }); return top; }; expect(leap('light')).toBeGreaterThan(leap('clear') * 1.4);
  });
});

describe('old saves', () => {
  let upgrade: typeof import('../src/meta').upgrade; const fresh = { mode: 'classic' as const, bests: {}, round: 0, fastest: 0, daily: { day: 0, score: 0, end: '' as const, streak: 0, last: 0 } };
  beforeAll(async () => { (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => null, setItem: () => {} }; ({ upgrade } = await import('../src/meta')); });
  const blank = { rep: 0, wins: 0, rules: PRESETS.standard.rules, best: 0, hero: 'quickstep' as const, ...fresh };
  it('turn a Surcharge level into its rules, and keep the rest', () => {
    const s = upgrade({ rep: 40, wins: 6, heat: 2, best: 9000, hero: 'tonnage' }, blank); expect(s).toEqual({ rep: 40, wins: 6, best: 9000, hero: 'tonnage', rules: fromLevel(2), ...fresh }); expect(s.rules).toMatchObject({ rush: 1, patrols: 1 }); expect(upgrade({ heat: 0 }, blank).rules).toEqual({});
  });
  it('start new players on Standard, and leave new saves alone', () => { expect(presetOf(upgrade({}, blank).rules)).toBe('standard'); expect(upgrade({ rules: { hot: 1 } }, blank).rules).toEqual({ hot: 1 }); });
});
