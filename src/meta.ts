import { byId, LOCKED, START_POOL } from './sim/upgrades';
import type { World } from './sim/types';

/** What carries over between runs, kept in this browser only. */
interface Save { rep: number; wins: number; heat: number; best: number; hero: 'quickstep' | 'tonnage' }
const KEY = 'ml.save', STEP = 6;

function load(): Save {
  const blank: Save = { rep: 0, wins: 0, heat: 0, best: Number(localStorage.getItem('ml.best')) || 0, hero: 'quickstep' };
  try { return { ...blank, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return blank; }
}
export const save = load();
export const store = () => localStorage.setItem(KEY, JSON.stringify(save));

const unlocked = (rep: number) => LOCKED.slice(0, Math.floor(rep / STEP));
export const pool = () => [...START_POOL, ...unlocked(save.rep)];
export const toNext = () => (unlocked(save.rep).length < LOCKED.length ? STEP - (save.rep % STEP) : 0);
export const maxHeat = () => Math.min(5, save.wins);

/** Bank a finished or abandoned run. Returns the names of any new upgrades. */
export function bank(w: World): string[] {
  const had = unlocked(save.rep).length, won = w.phase === 'won';
  save.rep += w.solved + w.act * 2 + (won ? 4 + w.heat : 0);
  if (won) save.wins++;
  save.best = Math.max(save.best, w.score);
  store();
  return unlocked(save.rep).slice(had).map((id) => byId(id).name);
}
