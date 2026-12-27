import { T } from '../config/tuning';
import { isOpen } from './city';
import { dropTokens, emit } from './combat';
import { spawnEnemy } from './enemies/levy';
import { again, progress, winTime } from './modes';
import { nextRandom, pick, range } from './rng';
import { rule } from './surcharge';
import { anyHero, nearestHero } from './who';
import type { Enemy, EnemyKind, World } from './types';

const W = T.wanted;
/** Who the extra trouble belongs to, in place of a job. */
export const SQUAD = -50, HUNTER = -55;

/** 0 to 5: how badly the Levy wants you gone. */
export const stars = (w: World) => Math.min(5, Math.floor(w.wanted.level + 1e-6));
/** Finished jobs are not forgotten, so the level never cools below this. */
export const lowest = (w: World) => Math.max(rule(w, 'hot') ? W.hot : 0, Math.min(W.floorMost, w.solved * W.floor));
/** Every coin and every point is worth more with the whole city after you. */
export const pay = (w: World) => 1 + stars(w) * W.pay;
/** Heroes only get stronger as a run goes on, so what hits them has to keep up. */
export const bite = (w: World) => (1 + progress(w) * W.biteJob) * again(w, T.endless.dmg) * (1 + stars(w) * W.biteStar);
/** Extra crooks in every crew. */
export const moreCrew = (w: World) => (w.up.price ? T.bargain.crew : 0) + (stars(w) >= 1 ? 1 : 0) + (stars(w) >= 4 ? 1 : 0);
/** How much of the usual warning crooks give before they strike. */
export const warning = (w: World) => (stars(w) >= 4 ? W.warnMost : stars(w) >= 2 ? W.warn : 1) * (rule(w, 'temper') ? T.surcharge.temper : 1);

/** The Levy has noticed. Each star takes more trouble to earn than the last. */
export function provoke(w: World, n: number) {
  if (w.phase !== 'city' || w.mode === 'rush') return;
  w.wanted.calm = 0;
  w.wanted.level = Math.min(5.9, w.wanted.level + n * (w.mode === 'rampage' ? T.rampage.rage : w.mode === 'sandbox' ? T.sandbox.rage : 1) / (1 + stars(w) * W.steep));
}

const ours = (e: Enemy) => e.crime === SQUAD || e.crime === HUNTER;
const live = (w: World) => w.enemies.filter((e) => e.state !== 'down').length;

/** They got you, so the heat comes off and everyone sent after you goes home. */
export function calmDown(w: World) {
  if (w.phase !== 'city' || w.mode === 'rush') return;
  w.wanted.level = Math.max(rule(w, 'hot') ? W.hot : 0, w.wanted.level - W.ko); w.wanted.hunter = 0;
  w.enemies = w.enemies.filter((e) => !ours(e) || e.state === 'down' || e.state === 'held');
}

/** Somewhere open around a hero, between two distances. */
export function around(w: World, near: number, far: number): { x: number; z: number } | null {
  const p = anyHero(w);
  for (let n = 0; n < 40; n++) { const a = nextRandom(w) * 6.28, r = range(w, near, far), x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (isOpen(x, z, 1.4)) return { x, z }; }
  return null;
}

function squad(w: World, n: number): boolean {
  const size = n + w.players.length - 1, at = around(w, 13, 19);
  if (!at || live(w) + size > W.most) return false;
  const kinds: EnemyKind[] = progress(w) < 3 ? ['attendant', 'booter', 'barrier'] : ['attendant', 'booter', 'barrier', 'charger', 'repo', 'drone'];
  for (let k = 0; k < size; k++) {
    const x = at.x + (k % 2 ? 2 : -2), z = at.z + (k - size / 2) * 1.6; if (!isOpen(x, z, 0.8)) continue;
    spawnEnemy(w, k === 0 && n >= 5 ? 'bruiser' : k < 2 ? 'attendant' : pick(w, kinds), x, z, SQUAD, 12).mad = true;
  }
  emit(w, 'squad', at.x, 3, at.z, size);
  return true;
}

function collector(w: World): boolean {
  const at = around(w, 20, 32); if (!at || live(w) >= W.most) return false;
  spawnEnemy(w, 'collector', at.x, at.z, SQUAD, anyHero(w).y + 13).mad = true;
  emit(w, 'collector', at.x, 8, at.z);
  return true;
}

/** Five stars, and one of the lieutenants comes looking for you in person. */
function hunt(w: World) {
  const at = around(w, 13, 17); if (!at || w.enemies.some((e) => e.kind === 'lieutenant' && e.state !== 'down')) return;
  const e = spawnEnemy(w, 'lieutenant', at.x, at.z, HUNTER, 14);
  e.variant = w.cast[(w.wanted.beaten + 1) % 2]; e.mad = true; e.hp = e.max = e.hp * W.hunter; w.wanted.hunter = e.id;
  emit(w, 'hunter', at.x, 3, at.z, e.variant);
}

export function stepWanted(w: World, dt: number) {
  const q = w.wanted, wild = w.mode === 'rampage', sand = w.mode === 'sandbox';
  if (w.phase !== 'city' || w.mode === 'rush') return; // a Boss rush brings its own trouble
  q.calm += dt;
  if (q.hunter) {
    q.calm = 0;
    const e = w.enemies.find((o) => o.id === q.hunter), p = e && nearestHero(w, e);
    if (!e || e.state === 'down') { // that buys some peace, and an upgrade
      q.hunter = 0; q.beaten++; q.level = Math.min(q.level, 4);
      if (wild) winTime(w, T.rampage.hunter); else { w.picks++; w.offerT = 1.6; }
      const at = e ?? w.players[0]; dropTokens(w, at.x, at.y, at.z, 12); emit(w, 'hunterDown', at.x, at.y + 2, at.z);
    } else if (p && Math.hypot(e.x - p.x, e.z - p.z) > 60) { const at = around(w, 13, 17); if (at) { e.x = e.px = at.x; e.z = e.pz = at.z; e.y = e.py = 12; } }
  }
  if (q.calm < W.calm) q.level = Math.min(5.9, q.level + (W.creep * (wild ? T.rampage.creep : sand ? 0 : 1) * dt) / (1 + stars(w) * W.steep));
  else if (q.level > lowest(w)) q.level = Math.max(lowest(w), q.level - W.cool * dt);
  if (q.level < lowest(w)) q.level = Math.min(lowest(w), q.level + W.catchUp * dt);

  const n = stars(w);
  if (n !== q.shown) { const p = anyHero(w); emit(w, n > q.shown ? 'star' : 'cool', p.x, p.y + 2, p.z, n); if (n > q.shown) { q.squad = Math.min(q.squad, 5); q.hunt = Math.min(q.hunt, 4); } q.shown = n; }
  if (w.tick % 30 === 0) w.enemies = w.enemies.filter((e) => { if (e.crime !== SQUAD || e.state === 'down') return true; const p = nearestHero(w, e); return Math.hypot(e.x - p.x, e.z - p.z) < W.leave; });
  if (w.picks > 0 || w.final || w.players.every((p) => p.ko > 0)) return; // no kicking anyone who is down
  if ((n >= (sand ? 1 : 3) || wild) && (q.squad -= dt) <= 0) q.squad = squad(w, sand ? n + 1 : Math.max(n, 3)) ? (wild ? T.rampage.squad[n] : sand ? T.sandbox.squad[n] : W.squad[n - 3]) * range(w, 0.85, 1.15) : 3; // in a Rampage there is always somebody to hit
  if (n >= 4 && w.enemies.filter((e) => e.kind === 'collector' && e.state !== 'down').length < n - 3 && (q.hunt -= dt) <= 0) q.hunt = collector(w) ? W.again : 3;
  if (n >= 5 && !q.hunter) hunt(w);
}
