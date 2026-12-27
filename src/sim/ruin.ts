import { T } from '../config/tuning';
import { areaOf, AREAS, type AreaId } from './area';
import { BANK, type Box, BOUNCERS, CITY, FIXTURES, ROOFS } from './city';
import { dropTokens, emit, score, strike } from './combat';
import { breakOn, spoils } from './grip';
import { GUNS, LIFTS } from './mainland';
import { remember } from './memory';
import { chain, wild } from './modes';
import { PAD } from './near';
import type { Player, Tag, World } from './types';
import { provoke } from './wanted';

const R = T.ruin;
/** Things that hold up a road, a job or a boss fight, and so shrug everything off. */
const SOLID = new Set<Box['kind']>(['deck', 'ship', 'press', 'portal', 'hq', 'vault']);
const over = (b: Box, x: number, z: number, pad = 0) => x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad;
/** The bank has to be there for its heist, and roofs with a gun or a launch pad on them for the mainland's fights. */
const sturdy = (b: Box) => SOLID.has(b.kind) || over(b, BANK.x, BANK.z, 1) || [...GUNS, ...LIFTS].some((g) => g.y > 1 && over(b, g.x, g.z, 0.5));

interface Block { hp: number; /** Never comes down. */ firm: boolean; /** Which buildings stand on this one, or grow out of it. */ rides: number[]; /** Which ones are close enough to be hit by it. */ by: number[] }
const gap = (a: Box, b: Box) => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.z0 - b.z1, b.z0 - a.z1));
function survey(list: Box[]): Block[] {
  return list.map((b, i) => {
    const size = (b.x1 - b.x0) * (b.z1 - b.z0) * (b.top - b.base);
    return {
      hp: Math.round((R.base + R.size * size ** R.power) * (b.kind === 'hedge' ? 0.4 : 1)), firm: sturdy(b),
      rides: list.flatMap((q, k) => (k !== i && q.top > b.top && over(b, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) ? [k] : [])),
      by: list.flatMap((q, k) => (k !== i && gap(b, q) < R.reach ? [k] : [])),
    };
  });
}
const BLOCKS: Record<AreaId, Block[]> = { port: survey(AREAS.port.near.boxes), mainland: survey(AREAS.mainland.near.boxes) };
/** A tower standing on something that never falls is just as safe, and what holds a firm one up must not fall either. */
for (const list of Object.values(BLOCKS)) for (const b of list) if (b.rides.some((k) => list[k].firm)) b.firm = true;

/** What each roof of the Canal Quarter, and each awning and washing line, hangs on: places in CITY. */
export const ROOF_BOX = ROOFS.map((r) => CITY.findIndex((b) => !b.base && b.top === r.y && over(b, r.x, r.z)));
export const HUNG = BOUNCERS.map((b) => {
  const s = Math.sin(b.a), c = Math.cos(b.a), ends = b.kind === 'awning' ? [-b.long - 0.6] : [-b.long - 1, b.long + 1];
  return ends.map((u) => CITY.findIndex((q) => !q.base && q.top > b.y && over(q, b.x + s * u, b.z + c * u, 0.3))).filter((i) => i >= 0);
});

export const fallen = (w: World, i: number) => w.walls[i] === 0;
export const strength = (w: World, i: number) => BLOCKS[w.area][i].hp;
/** Is the cloth still up? It comes down with either of the walls it is tied to. */
export const strung = (w: World, i: number) => !HUNG[i].some((k) => w.area === 'port' && fallen(w, k));
/** Does the roof this stood on still exist? Things on the ground never lose theirs. */
export const propped = (w: World, f: { x: number; y: number; z: number }) => f.y < 1 || !areaOf(w).near.boxes.some((b, i) => fallen(w, i) && b.top === f.y && over(b, f.x, f.z));
/** How many buildings in this part of the world can come down, and how many have. */
export const breakable = (w: World) => BLOCKS[w.area].filter((b) => !b.firm).length;
export const felled = (w: World) => Object.values(w.walls).filter((v) => v === 0).length;

/** Somebody is up there waiting for help, or it cannot be knocked down at all. */
const safe = (w: World, i: number) => {
  const b = areaOf(w).near.boxes[i], k = BLOCKS[w.area][i];
  return k.firm || [i, ...k.rides].some((q) => { const o = areaOf(w).near.boxes[q]; return w.crimes.some((c) => c.kind === 'roofs' && c.after <= 0 && c.spots.some((s) => !s.done && s.y === o.top && over(o, s.x, s.z))); }) || b.top - b.base < R.low;
};

/** Which building fills this point, or -1. */
export function wallAt(w: World, x: number, y: number, z: number, pad = 0.05): number {
  const { near } = areaOf(w);
  return near.at(x, z).find((i) => !fallen(w, i) && over(near.boxes[i], x, z, pad) && y < near.boxes[i].top + pad && y > near.boxes[i].base - pad) ?? -1;
}

/** How hard each kind of move is on masonry. */
const FORCE: Partial<Record<Tag, number>> = { slam: 3, throw: 2.4, charge: 2.2, ram: 3, heavy: 3, tool: 1.6, beam: 1.7, counter: 1.4, punch: 1.3, draft: 1.3 };

/** Hit one building at a point. Returns whether it felt it. */
export function wound(w: World, i: number, dmg: number, tag: Tag, by: Player | null, x: number, y: number, z: number): boolean {
  if (fallen(w, i) || tag === 'burn' || (w.phase !== 'city' && w.phase !== 'boss')) return false;
  if (safe(w, i)) { if (tag !== 'beam' || w.tick % 24 < 6) emit(w, 'sturdy', x, y, z); return true; }
  const full = strength(w, i), left = Math.max(0, Math.round(((w.walls[i] ?? full) - dmg * (FORCE[tag] ?? 1) / (wild(w) ? 1 : R.tough)) * 10) / 10);
  w.walls[i] = left;
  if (wild(w) && w.combo) w.comboT = Math.max(w.comboT, 2);
  emit(w, 'crack', x, y, z, left / full, String(i));
  if (!left) topple(w, i, by);
  return true;
}

/** Anything a hero swings, throws or drops also hits the walls it reaches. `hits` keeps one long move from counting every step. */
export function batter(w: World, by: Player, x: number, y: number, z: number, r: number, dmg: number, vertical: number, tag: Tag, hits: number[] | null) {
  const { near } = areaOf(w);
  for (const i of [...(r > PAD ? near.all : near.at(x, z))]) {
    const b = near.boxes[i], id = -100000 - i;
    if (fallen(w, i) || y + 1 - vertical > b.top || y + 1 + vertical < b.base || hits?.includes(id)) continue;
    const cx = Math.max(b.x0, Math.min(b.x1, x)), cz = Math.max(b.z0, Math.min(b.z1, z));
    if (Math.hypot(cx - x, cz - z) > r) continue;
    hits?.push(id);
    wound(w, i, dmg, tag, by, cx, Math.max(b.base + 0.3, Math.min(b.top, y + 1)), cz);
  }
}

/** Down it goes, with everything that was on it. What it lands on is dealt with a moment later. */
function topple(w: World, i: number, by: Player | null) {
  const b = areaOf(w).near.boxes[i], x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, full = strength(w, i), big = Math.min(1, full / 500);
  w.walls[i] = 0; w.razed++;
  w.falls.push({ i, t: R.delay, by: by?.id ?? -1 });
  emit(w, 'raze', x, b.top * 0.6, z, i, b.kind);
  breakOn(w, (f) => f.y === b.top && over(b, f.x, f.z));
  for (const o of w.props) if (o.state === 'rest' && o.y > 1 && o.y <= b.top + 0.5 && over(b, o.x, o.z, 0.6)) { o.state = 'flying'; o.vy = 4; o.vx = (o.x - x) * 0.6; o.vz = (o.z - z) * 0.6; o.by = -1; }
  for (const o of w.pickups) if (o.y > 1 && over(b, o.x, o.z, 0.4)) o.y = 0;
  for (const c of w.crimes) if (c.kind === 'chase' && c.after <= 0 && !c.wait && (ROOF_BOX[c.fromI] === i || ROOF_BOX[c.toI] === i) && c.cd <= 0) c.hp = 0; // pulled the roof out from under them
  if (by) {
    score(w, R.score + full * R.each); spoils(w, 0, 2 + big * 4); dropTokens(w, x, 0, z, 1 + Math.round(big * 4));
    remember(w, x, z, 0, 0.35); if (wild(w)) provoke(w, R.anger * (0.4 + big)); chain(w); // with a city to save, stars for every wall that got in the way only punish having fun
  }
  for (const k of BLOCKS[w.area][i].rides) if (!fallen(w, k)) topple(w, k, by);
}

/** Tons of brick arriving. It flattens whoever is under it and leans on the neighbours, so a row can go like dominoes. */
export function stepRuins(w: World, dt: number) {
  if (!w.falls.length) return;
  const due = w.falls.filter((f) => (f.t -= dt) <= 0); w.falls = w.falls.filter((f) => f.t > 0);
  const { near: { boxes } } = areaOf(w);
  for (const f of due) {
    const b = boxes[f.i], x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, r = Math.min(R.most, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 2.5), by = w.players.find((p) => p.id === f.by) ?? null, tall = b.top - b.base;
    strike(w, null, x, 0, z, r, R.dmg + tall * 2, 18, null, null, 5, 'env');
    emit(w, 'rubble', x, 0.4, z, r, b.kind);
    for (const k of BLOCKS[w.area][f.i].by) if (!fallen(w, k) && !safe(w, k)) wound(w, k, strength(w, k) * Math.min(R.shove, (R.shove * tall) / (boxes[k].top - boxes[k].base)) * (wild(w) ? 1 : R.tough), 'env', by, Math.max(boxes[k].x0, Math.min(boxes[k].x1, x)), 2, Math.max(boxes[k].z0, Math.min(boxes[k].z1, z)));
  }
}

/** The builders have been. A job that needs a roof always gets one, so the same seed still brings the same run. */
export function rebuild(w: World, need: (b: Box, i: number) => boolean) {
  areaOf(w).near.boxes.forEach((b, i) => { if (w.walls[i] !== undefined && need(b, i)) delete w.walls[i]; });
}

/** Everything back up, for a city that has nothing left to break. */
export function restoreAll(w: World) { w.walls = {}; w.falls = []; w.broken = FIXTURES.map(() => false); }

/** With nothing else about, swings bend toward the nearest wall ahead. Returns the way to it and how far it is. */
export function facade(w: World, p: { x: number; y: number; z: number }, fx: number, fz: number, reach: number): { x: number; z: number; d: number } | null {
  const { near } = areaOf(w); let best = null, bd = Math.min(reach, PAD);
  for (const i of near.at(p.x, p.z)) {
    const b = near.boxes[i]; if (fallen(w, i) || p.y > b.top - 0.5 || p.y + 2 < b.base) continue;
    const dx = Math.max(b.x0, Math.min(b.x1, p.x)) - p.x, dz = Math.max(b.z0, Math.min(b.z1, p.z)) - p.z, d = Math.hypot(dx, dz);
    if (d < 0.05 || d > bd || (dx * fx + dz * fz) / d < 0.5) continue;
    bd = d; best = { x: dx / d, z: dz / d, d };
  }
  return best;
}
