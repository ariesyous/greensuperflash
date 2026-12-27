import { T } from '../config/tuning';
import { FIXTURES } from './city';
import { dropTokens, emit, score } from './combat';
import { speedOf } from './heroes/shared';
import { remember } from './memory';
import { chain, hasJobs } from './modes';
import type { Player, World } from './types';
import { provoke } from './wanted';
import { lv } from './upgrades';

const G = T.grip;

/** Beating a job or a lieutenant. Each lieutenant still standing holds on to a last piece of the city. */
export function loosen(w: World, n: number): number {
  const floor = G.duel * Math.max(0, 2 - w.act), was = w.grip;
  w.grip = Math.max(floor, w.grip - n);
  if (w.grip - floor < 0.05) w.grip = floor;
  return was - w.grip;
}

/** The Levy wins some of the city back. Once their grip is broken it stays broken. */
export function tighten(w: World, n: number) {
  if (hasJobs(w) && w.phase === 'city' && w.grip > 0) w.grip = Math.min(100, w.grip + n);
}

/** How much more plain chaos can do before the next lieutenant is beaten. */
export const havocLeft = (w: World) => Math.max(0, G.havoc * (w.act + 1) - w.havoc);

/** Breaking things. It always counts for something, but never replaces the jobs, which is where upgrades come from. */
export function chip(w: World, n: number) {
  if (w.phase !== 'city' || !hasJobs(w)) return;
  w.havoc += loosen(w, Math.min(n, havocLeft(w)));
}

/** Showing off by wrecking things: points, style and a little Merge meter. */
export function spoils(w: World, points: number, meter: number) {
  score(w, points); w.style = Math.min(100, w.style + meter * 1.5);
  if (!w.players.some((p) => p.hero === 'freight')) w.meter = Math.min(100, w.meter + meter * (lv(w, 'oneway') ? T.bargain.meter : 1));
}

function smash(w: World, i: number) {
  const f = FIXTURES[i], s = G[f.kind];
  w.broken[i] = true;
  emit(w, 'smash', f.x, f.y + f.h * 0.7, f.z, i, f.kind);
  spoils(w, s.score, s.meter); dropTokens(w, f.x, f.y, f.z, s.tokens); remember(w, f.x, f.z, G.love, 0); chip(w, s.grip); provoke(w, T.wanted[f.kind]); chain(w);
}

/** Break whatever stood on something that has just come down. */
export function breakOn(w: World, on: (f: (typeof FIXTURES)[number]) => boolean) { FIXTURES.forEach((f, i) => { if (!w.broken[i] && f.y > 1 && on(f)) smash(w, i); }); }

/** Which bits of Levy property stand within r of a point, between two heights. */
const within = (w: World, x: number, z: number, r: number, low: number, high: number) =>
  FIXTURES.flatMap((f, i) => (!w.broken[i] && low < f.y + f.h && high > f.y && Math.hypot(f.x - x, f.z - z) < r + f.r ? [i] : []));

export const nearProperty = (w: World, x: number, y: number, z: number, r: number) => within(w, x, z, r, y - 1, y + 2).length > 0;

/** Anything a hero swings, throws or drops also breaks Levy property. */
export function smashAround(w: World, x: number, y: number, z: number, r: number, vertical: number) {
  for (const i of within(w, x, z, r, y + 1 - vertical, y + 1 + vertical)) smash(w, i);
}

/** The first piece of property along a line, broken on the spot. Returns how far along it was, or -1. */
export function smashAlong(w: World, o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, far: number, wide: number): number {
  let best = -1, at = far;
  FIXTURES.forEach((f, i) => {
    if (w.broken[i]) return;
    const s = (f.x - o.x) * d.x + (f.y + f.h / 2 - o.y) * d.y + (f.z - o.z) * d.z, y = o.y + d.y * s;
    if (s > 0 && s < at + f.r && y > f.y - wide && y < f.y + f.h + wide && Math.hypot(f.x - o.x - d.x * s, f.z - o.z - d.z * s) < f.r + wide) { best = i; at = s; }
  });
  if (best < 0) return -1;
  smash(w, best);
  return at;
}

/** With nobody to fight, swings bend toward property close ahead. */
export function temptation(w: World, p: Player, fx: number, fz: number, reach: number): { x: number; z: number; d: number } | null {
  let best = null, bd = Math.min(reach, G.tempt);
  for (const i of within(w, p.x, p.z, bd, p.y - 1, p.y + 3)) {
    const f = FIXTURES[i], dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.3 || d > bd || (dx * fx + dz * fz) / d < 0.6) continue;
    bd = d; best = { x: dx / d, z: dz / d, d };
  }
  return best;
}

/** Anyone moving faster than a stroll goes straight through it. */
export function stepProperty(w: World) {
  for (const p of w.players) if (p.ko <= 0 && p.rider < 0 && Math.max(speedOf(p), Math.abs(p.vy) * 0.6) > G.bump) for (const i of within(w, p.x, p.z, 0.7, p.y, p.y + 1.8)) smash(w, i);
}
