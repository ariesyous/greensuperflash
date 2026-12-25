import type { World } from './types';

export type RuleId = 'rush' | 'patrols' | 'sick' | 'rematch' | 'mercy' | 'skin' | 'hands' | 'temper' | 'hot' | 'count' | 'slim' | 'overtime';
/** Which rules are on, and how far. A rule that is off is simply not there. */
export type Rules = Partial<Record<RuleId, number>>;

/** `points` is what each rank is worth on top of the one before, and `what` says what that rank does. */
export interface Rule { id: RuleId; name: string; points: number[]; what: string[] }
/** The order is part of every run code, so only ever add to the end. */
export const RULES: Rule[] = [
  { id: 'rush', name: 'Rush hour', points: [1], what: ['Jobs have less time, and calls do not wait as long'] },
  { id: 'patrols', name: 'Tough patrols', points: [2], what: ['Elite crooks from the start, and a bruiser at every toll booth'] },
  { id: 'sick', name: 'No sick pay', points: [2], what: ['Wounds only close by themselves in districts you have freed'] },
  { id: 'rematch', name: 'Rematch', points: [1], what: ['The second lieutenant brings the first one back'] },
  { id: 'mercy', name: 'No mercy', points: [2], what: ['Two failed jobs bring the boss, and any boss can end your run'] },
  { id: 'skin', name: 'Thick skin', points: [1, 1, 1], what: ['Crooks and bosses take 20% more beating', 'Crooks and bosses take 40% more beating', 'Crooks and bosses take 60% more beating'] },
  { id: 'hands', name: 'Heavy hands', points: [1, 2, 2], what: ['Everything hits you 40% harder', 'Everything hits you 80% harder', 'Everything hits you 150% harder'] },
  { id: 'temper', name: 'Quick tempers', points: [2], what: ['Crooks give much less warning before they strike'] },
  { id: 'hot', name: 'Hot start', points: [2], what: ['You begin with two stars, and never drop below them'] },
  { id: 'count', name: 'Counted out', points: [1, 2, 3], what: ['The fifth knockout ends your run', 'The third knockout ends your run', 'One knockout ends your run'] },
  { id: 'slim', name: 'Slim pickings', points: [1], what: ['Choose from two upgrades instead of three'] },
  { id: 'overtime', name: 'Overtime bosses', points: [2], what: ['Bosses learn new attacks and call for help'] },
];
export const KNOCKOUTS = [0, 5, 3, 1];

export type Preset = 'relaxed' | 'standard' | 'hard' | 'brutal';
export const PRESETS: Record<Preset, { name: string; what: string; rules: Rules }> = {
  relaxed: { name: 'Relaxed', what: 'Knockouts only cost you ground', rules: {} },
  standard: { name: 'Standard', what: 'Five knockouts and the run is over', rules: { patrols: 1, hands: 2, count: 1 } },
  hard: { name: 'Hard', what: 'Three knockouts, fast crooks and a hot start', rules: { rush: 1, patrols: 1, hands: 2, skin: 1, temper: 1, hot: 1, count: 2 } },
  brutal: { name: 'Brutal', what: 'Every rule at once. Three knockouts', rules: { ...Object.fromEntries(RULES.map((r) => [r.id, r.points.length])), count: 2 } },
};

/** How far a rule is turned up, or 0 when it is off. */
export const rule = (w: World, id: RuleId) => w.rules[id] ?? 0;
export const pointsOf = (r: Rules) => RULES.reduce((n, q) => n + q.points.slice(0, r[q.id] ?? 0).reduce((a, b) => a + b, 0), 0);
/** How much more a run under these rules scores. */
export const bonusOf = (r: Rules) => 1 + pointsOf(r) * 0.05;
/** Only real rules, only ranks that exist, and always in the same order. */
export function tidyRules(r: unknown): Rules {
  const out: Rules = {};
  for (const q of RULES) { const n = Math.floor(Number((r as Rules | null | undefined)?.[q.id])); if (n > 0) out[q.id] = Math.min(q.points.length, n); }
  return out;
}
export const sameRules = (a: Rules, b: Rules) => RULES.every((q) => (a[q.id] ?? 0) === (b[q.id] ?? 0));
export const presetOf = (r: Rules) => (Object.keys(PRESETS) as Preset[]).find((k) => sameRules(PRESETS[k].rules, r)) ?? null;
/** The five fixed Surcharge levels from before the rule menu. Each also made crooks a little tougher. */
export const fromLevel = (n: number): Rules => tidyRules({ rush: n > 0, patrols: n > 1, sick: n > 2, rematch: n > 3, mercy: n > 4, skin: Math.floor(n / 2), hands: Math.floor((n + 1) / 3) });
