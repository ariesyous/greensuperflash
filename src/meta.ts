import { byId, LOCKED, START_POOL } from './sim/upgrades';
import type { BaseHero, World } from './sim/types';

/** What carries over between runs, kept in this browser only. */
interface Save { rep: number; wins: number; heat: number; best: number; hero: BaseHero }
const KEY = 'ml.save', STEP = 6;

function load(): Save {
  const blank: Save = { rep: 0, wins: 0, heat: 0, best: Number(localStorage.getItem('ml.best')) || 0, hero: 'quickstep' };
  try { return { ...blank, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return blank; }
}
export const save = load();
export const store = () => localStorage.setItem(KEY, JSON.stringify(save));

/** How the game feels to play, as opposed to how far you have got. Everything runs from 0 to 2 except the volumes, which run from 0 to 1. */
export interface Settings { mouse: number; invert: boolean; music: number; sfx: number; shake: number; rumble: boolean; /** Recorded sounds, or everything synthesised. */ recorded: boolean }
const PREFS = 'ml.settings', USUAL: Settings = { mouse: 1, invert: false, music: 0.7, sfx: 1, shake: 1, rumble: true, recorded: true };
function loadSettings(): Settings {
  try {
    const s = { ...USUAL, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') } as Settings, num = (v: number, or: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : or);
    return { mouse: Math.max(0.2, num(s.mouse, 1, 3)), invert: !!s.invert, music: num(s.music, 0.7, 1), sfx: num(s.sfx, 1, 1), shake: num(s.shake, 1, 2), rumble: s.rumble !== false, recorded: s.recorded !== false };
  } catch { return { ...USUAL }; }
}
export const settings = loadSettings();
export const storeSettings = () => localStorage.setItem(PREFS, JSON.stringify(settings));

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
