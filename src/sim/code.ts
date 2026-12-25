import { RULES, type Rules, tidyRules } from './surcharge';
import { type Mode, MODES } from './modes';
import type { World } from './types';
import { LOCKED, START_POOL } from './upgrades';

/** No I, L, O or U, so a code can be read out loud and never spells anything unfortunate. */
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** Seeds are 30 bits, which is six letters. */
export const newSeed = () => Math.floor(Math.random() * 2 ** 30);

/** Everything two people need for the same run: the city, the mode, the rules, and how many upgrades had been unlocked. */
export interface RunCode { seed: number; mode: Mode; rules: Rules; unlocked: number }

const letters = (n: number, len: number) => { let s = ''; for (let i = len - 1; i >= 0; i--) s += ABC[Math.floor(n / 32 ** i) % 32]; return s; };
/** The last two letters catch typing mistakes. They are shifted by the mode, which is how a code of the same length holds that as well. */
const check = (s: string, mode: number) => { let h = 11; for (const c of s) h = (h * 37 + ABC.indexOf(c) + 1) % 1021; return letters((h + mode * 211) % 1021, 2); };

export function writeCode(c: RunCode): string {
  let n = 0;
  for (const r of RULES) n = n * (r.points.length > 1 ? 4 : 2) + (c.rules[r.id] ?? 0);
  const s = letters(c.seed, 6) + letters(n * 16 + c.unlocked, 4), all = s + check(s, MODES.indexOf(c.mode));
  return `${all.slice(0, 4)}-${all.slice(4, 8)}-${all.slice(8)}`;
}

/** Forgives lower case, missing dashes, and letters that look like digits. Anything else is null. */
export function readCode(typed: string): RunCode | null {
  const s = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  const mode = MODES.find((_, i) => check(s.slice(0, 10), i) === s.slice(10));
  if (s.length !== 12 || [...s].some((c) => !ABC.includes(c)) || !mode) return null;
  const num = (t: string) => [...t].reduce((n, c) => n * 32 + ABC.indexOf(c), 0);
  let n = num(s.slice(6, 10)); const unlocked = n % 16, rules: Rules = {}; n = Math.floor(n / 16);
  for (const r of [...RULES].reverse()) { const base = r.points.length > 1 ? 4 : 2; rules[r.id] = n % base; n = Math.floor(n / base); }
  return n || unlocked > LOCKED.length ? null : { seed: num(s.slice(0, 6)), mode, rules: tidyRules(rules), unlocked };
}

export const codeOf = (w: World) => writeCode({ seed: w.seed, mode: w.mode, rules: w.rules, unlocked: w.pool.length - START_POOL.length });
export const poolFor = (unlocked: number) => [...START_POOL, ...LOCKED.slice(0, unlocked)];
