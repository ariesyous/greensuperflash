import { poolFor } from './sim/code';
import { byId, LOCKED } from './sim/upgrades';
import { fromLevel, pointsOf, PRESETS, type Rules, tidyRules } from './sim/surcharge';
import { type Mode, MODES } from './sim/modes';
import type { BaseHero, World } from './sim/types';

/** What carries over between runs, kept in this browser only. */
interface Save { rep: number; wins: number; /** The rules picked on the title screen. */ rules: Rules; best: number; hero: BaseHero;
  /** What the title screen is set to, and how well each of the other modes has gone. Boss rush also keeps its fastest win, in seconds. */
  mode: Pick; bests: Partial<Record<Mode, number>>; round: number; fastest: number; daily: DailyLog }
export type Pick = Mode | 'daily';
/** The last day played: the score of the try that counted, how it ended, and how many days running have been finished. `last` is the last day finished. */
export interface DailyLog { day: number; score: number; end: '' | 'won' | 'lost'; streak: number; last: number }
const KEY = 'ml.save', STEP = 6;

function load(): Save {
  const blank: Save = { rep: 0, wins: 0, rules: PRESETS.standard.rules, best: Number(localStorage.getItem('ml.best')) || 0, hero: 'quickstep', ...unplayed() };
  try { return upgrade(JSON.parse(localStorage.getItem(KEY) ?? '{}'), blank); } catch { return blank; }
}
export const unplayed = () => ({ mode: 'classic' as Pick, bests: {}, round: 0, fastest: 0, daily: { day: 0, score: 0, end: '' as const, streak: 0, last: 0 } });
/** Saves from before the rule menu hold a Surcharge level instead, which becomes the rules it stood for. */
export function upgrade(old: Partial<Save> & { heat?: number }, blank: Save): Save {
  const { heat, ...rest } = old;
  if (rest.mode !== 'daily' && !MODES.includes(rest.mode as Mode)) delete rest.mode;
  return { ...blank, ...rest, rules: rest.rules ? tidyRules(rest.rules) : heat === undefined ? blank.rules : fromLevel(heat) };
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
export const pool = () => poolFor(unlocked(save.rep).length);
export const toNext = () => (unlocked(save.rep).length < LOCKED.length ? STEP - (save.rep % STEP) : 0);

/** The best score so far in the kind of run this is. A day's run is a classic one with its own record. */
export const bestOf = (w: World) => (w.day ? save.daily.score : w.mode === 'classic' ? save.best : save.bests[w.mode] ?? 0);

/** The day's run that counts, while it lasts. Only the first try of a day does. */
let live: World | null = null;
export const counts = (w: World) => !!live && w.day === live.day && w.day > 0;
export const triedDaily = (day: number) => save.daily.day === day;
/** Call as a day's run begins. Even walking away uses up the try, so it is written down at once. */
export function openDaily(w: World) {
  live = null;
  if (!w.day || triedDaily(w.day)) return;
  live = w; save.daily = { ...save.daily, day: w.day, score: 0, end: '' }; store();
}
/** Write down how it is going, in case the page is closed. */
export function noteDaily(w: World) { if (counts(w)) { save.daily.score = w.score; store(); } }
/** Days finished in a row, as long as the last was today or yesterday. */
export const streakOn = (day: number) => (day - save.daily.last <= 1 ? save.daily.streak : 0);

/** Reputation earned: a run is worth about what it took, whichever kind it was. */
function repFor(w: World): number {
  const won = w.phase === 'won' || w.banked >= 0, hard = Math.round(pointsOf(w.rules) / 2);
  if (w.mode === 'rampage') return w.bout.top + (won ? 1 : 0);
  if (w.mode === 'sandbox') return Math.min(8, Math.floor(w.razed / 12)); // enough to unlock things, but never the quickest way
  if (w.mode === 'rush') return w.bout.stage + (won ? 2 + hard : 0);
  return w.solved + w.act * 2 + w.bout.round * (8 + hard) + (won ? 4 + hard : 0) + (w.area === 'mainland' && w.phase === 'won' ? 6 + hard : 0);
}

/** Bank a finished or abandoned run. Returns the names of any new upgrades. */
export function bank(w: World): string[] {
  const had = unlocked(save.rep).length, won = w.phase === 'won' || w.banked >= 0; // a win still counts if the run goes on and ends badly
  save.rep += repFor(w);
  if (won && w.mode !== 'rampage') save.wins++;
  if (counts(w)) {
    const d = save.daily; d.score = w.score; live = null;
    if (won || w.phase === 'lost') { d.end = won ? 'won' : 'lost'; d.streak = d.last === w.day - 1 ? d.streak + 1 : 1; d.last = w.day; }
  }
  if (w.mode === 'classic') { if (!w.day) save.best = Math.max(save.best, w.score); } // everybody has every upgrade on a day's run
  else save.bests[w.mode] = Math.max(save.bests[w.mode] ?? 0, w.score);
  if (w.mode === 'endless') save.round = Math.max(save.round, w.bout.round + 1);
  if (w.mode === 'rush' && won) save.fastest = save.fastest ? Math.min(save.fastest, w.time) : w.time;
  store();
  return unlocked(save.rep).slice(had).map((id) => byId(id).name);
}
