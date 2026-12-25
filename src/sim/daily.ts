import type { RunCode } from './code';
import { DAILY, nextRandom, pick, stream } from './rng';
import { pointsOf, PRESETS, type RuleId, type Rules, tidyRules } from './surcharge';
import { type BaseHero, HEROES } from './types';
import { LOCKED } from './upgrades';

const DAY = 864e5;
/** Days are counted in UTC, so the run changes at the same moment for everybody. */
export const today = (now = Date.now()) => Math.floor(now / DAY);
export const dayName = (day: number) => new Date(day * DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** Milliseconds until the next one. */
export const untilNext = (now = Date.now()) => (today(now) + 1) * DAY - now;

const EXTRAS: RuleId[] = ['rush', 'sick', 'rematch', 'mercy', 'skin', 'temper', 'hot', 'slim', 'overtime'];

/** Everything about a day's run follows from its date. All the upgrades are in it, so nobody has an edge. */
export function dailyFor(day: number): RunCode & { hero: BaseHero } {
  const s = stream(day, DAILY), seed = Math.floor(nextRandom(s) * 2 ** 30), rules: Rules = { ...PRESETS.standard.rules };
  const goal = pointsOf(rules) + 2 + Math.floor(nextRandom(s) * 5), left = [...EXTRAS]; // from a little over Standard to a little under Hard
  while (left.length && pointsOf(rules) < goal) { const id = pick(s, left); left.splice(left.indexOf(id), 1); rules[id] = 1; }
  // Every hero gets a turn in each stretch of three days.
  const turn = stream(Math.floor(day / 3), DAILY, 1), order = [...HEROES].map((h) => ({ h, n: nextRandom(turn) })).sort((a, b) => a.n - b.n);
  return { seed, rules: tidyRules(rules), unlocked: LOCKED.length, mode: 'classic', hero: order[((day % 3) + 3) % 3].h };
}
