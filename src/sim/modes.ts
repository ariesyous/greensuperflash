import { T } from '../config/tuning';
import { startBoss } from './boss';
import { canCross, finished, openBridge } from './bridge';
import { FIXTURES, OUTPOSTS, TRIALS } from './city';
import { emit, heal, score } from './combat';
import { shuffled } from './crimes/crimes';
import { spawnEnemy } from './enemies/levy';
import { arrive, rivalSettled } from './rival';
import { breakable, felled, propped, restoreAll } from './ruin';
import { CAST, nextRandom, ORDER, stream } from './rng';
import { KNOCKOUTS, rule } from './surcharge';
import type { BossKind, World } from './types';
import { around, stars } from './wanted';

/** The order is part of every run code, so only ever add to the end. */
export const MODES = ['classic', 'rampage', 'endless', 'rush', 'sandbox'] as const;
export type Mode = (typeof MODES)[number];

/** Whatever a mode has to keep track of. A classic run leaves it alone. */
export interface Bout {
  /** Rampage: seconds left, how many were won by long chains, the combo that wins the next few, and the most stars so far. In a Sandbox `mark` is how many buildings earn the next upgrade. */
  clock: number; won: number; mark: number; top: number;
  /** Endless: how often the city has been retaken, and how many jobs had been done by then. */
  round: number; before: number;
  /** Boss rush: which fight this is, or how many upgrades a Sandbox has given out, who it is against (their id, or 0 between fights), and seconds until the next one. */
  stage: number; foe: number; wait: number;
}
export const newBout = (hot: number, mode: Mode = 'classic'): Bout => ({ clock: T.rampage.time, won: 0, mark: mode === 'sandbox' ? T.sandbox.first : T.rampage.every, top: hot, round: 0, before: 0, stage: 0, foe: 0, wait: T.rush.first });

/** Knockouts a run can take, or -1 for as many as you like. Endless always counts them, and Rampage takes them off the clock instead. */
export function livesFor(mode: Mode, count: number, players: number): number {
  const by = (n: number) => KNOCKOUTS[n] + (players > 1 ? 4 - n : 0);
  if (mode === 'rampage' || mode === 'sandbox') return -1;
  if (mode === 'endless') return by(Math.max(T.endless.count, count));
  return count ? by(count) : -1;
}

/** Jobs finished since the city was last retaken. */
export const jobsNow = (w: World) => w.solved - w.bout.before;
/** How far along a run is, counted in finished jobs. Modes without jobs go by the clock or by the fight. */
export const progress = (w: World) => (w.mode === 'rampage' ? Math.floor(w.time / T.rampage.pace) : w.mode === 'rush' ? w.bout.stage * T.rush.pace : w.mode === 'sandbox' ? Math.floor(w.razed / T.sandbox.pace) : w.solved);
/** Endless: how much tougher everybody is than the first time round. */
export const again = (w: World, each: number) => 1 + w.bout.round * each;
/** Jobs, the grip and the Adjuster belong to runs that are about taking the city back. */
export const hasJobs = (w: World) => w.mode === 'classic' || w.mode === 'endless';

/** Anything goes: passers-by are fair game, walls are softer, and wrecking things counts as fighting. */
export const wild = (w: World) => w.mode === 'rampage' || w.mode === 'sandbox';

/** What being knocked out costs in a Rampage. Counted out makes it dearer, since there are no knockouts to count. */
export const penalty = (w: World) => T.rampage.ko * (1 + rule(w, 'count'));
export function lateBack(w: World) { if (w.mode === 'rampage') w.bout.clock = Math.max(0, w.bout.clock - penalty(w)); }
/** In a Rampage or a Sandbox, breaking things keeps a chain going just as hitting people does. */
export function chain(w: World) { if (!wild(w)) return; w.combo++; w.comboT = 3; w.bestCombo = Math.max(w.bestCombo, w.combo); }

/** Rampage: a little more time on the clock, as long as there is any left to win. */
/** How many more hits in one chain win time. It takes longer each time, so nobody can keep the clock going for ever. */
const need = (w: World) => T.rampage.every + w.bout.won * T.rampage.dearer;
export function winTime(w: World, n: number) {
  const b = w.bout, p = w.players[0]; n = Math.min(n, T.rampage.most - b.won);
  if (n > 0) { b.won += n; b.clock += n; emit(w, 'extra', p.x, p.y + 2.5, p.z, n); }
}

function rampage(w: World, dt: number) {
  const b = w.bout, R = T.rampage, was = b.clock, p = w.players[0];
  b.clock = Math.max(0, b.clock - dt);
  if (b.clock <= 0) { w.phase = 'won'; emit(w, 'timeup', p.x, p.y + 2, p.z); return; }
  if (b.clock <= 10 && Math.ceil(was) !== Math.ceil(b.clock)) emit(w, 'tick', p.x, p.y + 2, p.z, Math.ceil(b.clock));
  if (!w.combo) b.mark = need(w);
  else if (w.combo >= b.mark) { winTime(w, R.extra); b.mark = w.combo + need(w); }
  if (stars(w) > b.top) { w.picks += stars(w) - b.top; b.top = stars(w); w.offerT = 1; }
  if (w.tick % 30) return;
  // Everything goes back up once nobody is around to see it.
  const far = (o: { x: number; z: number }) => w.players.every((q) => Math.hypot(q.x - o.x, q.z - o.z) > R.unseen);
  FIXTURES.forEach((f, i) => { if (w.broken[i] && far(f) && propped(w, f)) w.broken[i] = false; });
  OUTPOSTS.forEach((o, i) => { if (w.outposts[i].done && far(o)) w.outposts[i] = { spawned: false, done: false }; });
  for (const o of w.props) if (o.burnt && o.hp > 0 && o.state === 'rest' && far(o)) o.hp = 0;
}

/** Who stands in your way in a Boss rush: three lieutenants, the Adjuster, then both bosses. */
export const FIGHTS = 6;
export function fightAt(w: World, n: number): { boss?: BossKind; lt?: number } {
  if (n >= 4) return { boss: n === 4 ? w.finale : w.finale === 'toll' ? 'impound' : 'toll' };
  if (n === 3) return { lt: 2 };
  const s = stream(w.seed, ORDER), left = [0, 1, 3];
  for (let k = 0; ; k++) { const v = left.splice(Math.floor(nextRandom(s) * left.length), 1)[0]; if (k === n) return { lt: v }; }
}
/** Who a Boss rush lieutenant belongs to, in place of a job. */
const FIGHT = -80;

/** Close to a hero if there is room, or on the nearest shore if they are out at sea. */
const land = (w: World) => around(w, 13, 17) ?? around(w, 17, 45) ?? around(w, 45, 75);

function rush(w: World, dt: number) {
  const b = w.bout, R = T.rush;
  if (w.phase !== 'city') return;
  if (b.foe) {
    if (b.stage === 3) { if (rivalSettled(w)) beaten(w); return; }
    const them = w.enemies.filter((e) => e.crime === FIGHT && e.kind === 'lieutenant' && e.state !== 'down');
    if (!them.length) { beaten(w); return; }
    for (const e of them) if (w.players.every((p) => Math.hypot(e.x - p.x, e.z - p.z) > 60)) { const at = around(w, 13, 17) ?? around(w, 17, 45); if (at) { e.x = e.px = at.x; e.z = e.pz = at.z; e.y = e.py = 12; } } // no running away from this
    return;
  }
  if (w.picks > 0 || w.players.every((p) => p.ko > 0) || (b.wait -= dt) > 0) return;
  const f = fightAt(w, b.stage);
  if (f.boss) { b.foe = -1; startBoss(w, f.boss); return; }
  if (f.lt === 2) { w.rival.seen = 2; arrive(w); if (w.rival.seen === 3) b.foe = -1; return; }
  const at = land(w); if (!at) return;
  const send = (variant: number, share: number, off: number) => { const e = spawnEnemy(w, 'lieutenant', at.x + off, at.z + off, FIGHT, 14); e.variant = variant; e.mad = true; e.hp = e.max = e.hp * share; return e; };
  b.foe = send(f.lt!, R.hp[b.stage], 0).id;
  if (b.stage === 1 && rule(w, 'rematch')) send(fightAt(w, 0).lt!, R.hp[0] * T.surcharge.rematch, 2);
  emit(w, 'bout', at.x, 3, at.z, b.stage, String(f.lt));
}

/** One down. Catch your breath, take an upgrade, and here comes the next. */
function beaten(w: World) {
  const b = w.bout, p = w.players[0];
  b.stage++; b.foe = 0; b.wait = T.rush.rest; w.picks += T.rush.picks; w.offerT = 1.4; w.meter = Math.min(100, w.meter + T.rush.meter);
  for (const e of w.enemies) if (e.state !== 'down') { e.state = 'down'; e.t = 0; e.vy = 8; }
  for (const q of w.players) if (q.ko <= 0) heal(w, q, 100);
  score(w, 1000); emit(w, 'boutWon', p.x, p.y + 2, p.z, FIGHTS - b.stage, b.stage === 4 ? 'rival' : '');
}

/** A boss has gone down. In most runs that is the end of it. */
export function bossBeaten(w: World) {
  if (w.mode === 'endless') nextRound(w);
  else if (w.mode === 'rush' && w.bout.stage < FIGHTS - 1) { w.phase = 'city'; w.boss = null; w.chances = -1; beaten(w); }
  else if (canCross(w)) openBridge(w);
  else if (w.area === 'mainland') finished(w);
  else { if (w.mode === 'rush') w.bout.stage = FIGHTS; w.phase = 'won'; }
}

/** Endless: the Levy takes the whole city back, and comes better prepared. You keep everything you have learned. */
function nextRound(w: World) {
  const b = w.bout, p = w.players[0], s = stream(w.seed, CAST, b.round), pairs = [[0, 1], [3, 1], [0, 3], [1, 3], [1, 0], [3, 0]];
  b.round++; b.before = w.solved;
  w.phase = 'city'; w.boss = null; w.bossT = 0; w.chances = -1; w.final = false; w.notices = 0;
  w.grip = 100; w.havoc = 0; w.act = 0; w.free = []; w.swept = false; w.crimes = []; w.civs = []; w.crimeT = T.endless.rest; w.bag = shuffled(w);
  restoreAll(w); w.outposts = OUTPOSTS.map(() => ({ spawned: false, done: false })); w.trialsDone = TRIALS.map(() => false);
  w.cast = pairs[Math.floor(nextRandom(s) * pairs.length)]; w.finale = w.finale === 'toll' ? 'impound' : 'toll';
  w.picks += T.endless.picks; w.offerT = 1.6;
  for (const q of w.players) if (q.ko <= 0) heal(w, q, 100);
  emit(w, 'round', p.x, p.y + 2, p.z, b.round + 1);
}

/** Sandbox: nothing to win and nothing to lose. Wrecking earns upgrades, and a flattened city gets built again. */
function sandbox(w: World) {
  const b = w.bout, S = T.sandbox, p = w.players[0];
  b.top = Math.max(b.top, stars(w));
  if (w.razed >= b.mark) { b.stage++; b.mark = w.razed + S.first + b.stage * S.more; w.picks++; w.offerT = Math.max(w.offerT, 1.3); emit(w, 'milestone', p.x, p.y + 2, p.z, w.razed); }
  if (w.tick % 30 || w.falls.length || felled(w) < breakable(w) * S.share) return;
  restoreAll(w); b.round++; score(w, 5000); w.picks++; w.offerT = 3; emit(w, 'flat', p.x, p.y + 2, p.z, b.round);
}

export function stepMode(w: World, dt: number) {
  if (w.phase === 'won' || w.phase === 'lost') return;
  if (w.mode === 'rampage') rampage(w, dt); else if (w.mode === 'rush') rush(w, dt); else if (w.mode === 'sandbox') sandbox(w);
}
