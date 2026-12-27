import { T } from '../config/tuning';
import { areaOf } from './area';
import { isWater } from './city';
import { dropTokens, emit, score } from './combat';
import { chip } from './grip';
import type { GameEvent, Player, Prop, World } from './types';

/** Showing off pays. Each stunt has a name for the shout and a line for the list in the pause menu. */
export const STUNTS: Record<string, [name: string, how: string]> = {
  needle: ['Threaded!', 'Throw a car through a gap between two buildings'],
  strike: ['Clean Sweep', 'Flatten three crooks with one throw'],
  chain: ['Chain Reaction', 'Blow up two cars back to back'],
  dive: ['Dead Drop', 'Land Drop Load on someone from way up'],
  jump: ['Long Haul', 'Leap half a street without flying'],
  skim: ['Skipping Stone', 'Run across a long stretch of water in one go'],
  juggle: ['Never Landed', 'Knock out three crooks without touching the ground'],
  weave: ['Lane Splitter', 'Slip past three moving cars at a sprint'],
  snipe: ['Fine Print', 'Finish a crook from far away with the beam'],
};

export function stunt(w: World, id: string, p: { x: number; y: number; z: number }) {
  if (w.stuntT > 0) return;
  const first = !w.stunts[id];
  w.stunts[id] = (w.stunts[id] ?? 0) + 1; w.stuntT = 1.2;
  const pay = first ? T.stunt.first : T.stunt.again;
  dropTokens(w, p.x, p.y, p.z, pay); score(w, first ? 400 : 150);
  w.style = Math.min(100, w.style + (first ? 22 : 10)); w.meter = Math.min(100, w.meter + (first ? 10 : 4));
  chip(w, first ? T.grip.stunt : T.grip.stunt / 2);
  emit(w, 'stunt', p.x, p.y + 2, p.z, first ? 1 : 0, id);
}

/** Is there a wall close by on both sides? Checked across the direction of travel. */
export function tight(w: World, o: { x: number; y: number; z: number; vx: number; vz: number }) {
  const v = Math.hypot(o.vx, o.vz) || 1, sx = o.vz / v, sz = -o.vx / v;
  const { near } = areaOf(w), wall = (s: number) => { for (let d = 1.6; d <= T.stunt.gap; d += 0.6) { const x = o.x + sx * s * d, z = o.z + sz * s * d; if (near.at(x, z).some((i) => { const b = near.boxes[i]; return w.walls[i] !== 0 && b.top - b.base > 4 && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && o.y + 1 < b.top && o.y + 1 > b.base; })) return true; } return false; };
  return wall(1) && wall(-1);
}

/** A thrown car, once a step while it is in the air. */
export function threading(w: World, o: Prop) {
  if (o.kind !== 'car' || o.threaded || o.by < 0 || Math.hypot(o.vx, o.vz) < 18 || w.tick % 2 || !tight(w, o)) return;
  o.threaded = true; stunt(w, 'needle', o);
}

function runner(w: World, p: Player, downs: GameEvent[], dt: number) {
  const r = p.run, v = Math.hypot(p.vx, p.vz), solo = p.hero === 'quickstep' || p.hero === 'freight';
  if (p.ko > 0 || p.rider >= 0) { r.t = r.wet = r.downs = r.cars = 0; return; }
  // In the air: how far, how long and how many.
  if (p.ground) {
    if (r.t > 1 && solo && !r.flew && !isWater(p.x, p.z) && Math.hypot(p.x - r.x, p.z - r.z) > T.stunt.jump) stunt(w, 'jump', p);
    r.t = 0; r.flew = false; r.downs = 0; r.x = p.x; r.z = p.z;
  } else {
    r.t += dt; if (!solo || p.flying) r.flew = true;
    for (const e of downs) if (Math.hypot(e.x - p.x, e.z - p.z) < 9) r.downs++;
    if (r.downs >= 3) { r.downs = -9; stunt(w, 'juggle', p); }
  }
  // Out on the water, on foot.
  if (solo && p.y < 0.4 && isWater(p.x, p.z)) { r.wet += v * dt; if (r.wet > T.stunt.skim) { r.wet = -1e6; stunt(w, 'skim', p); } } else if (p.ground) r.wet = 0;
  // Between the cars.
  r.carT -= dt; if (r.carT <= 0) { r.cars = 0; r.seen = []; }
  if (v > 22 && p.y < 5) for (const o of w.props) if (o.state === 'drive' && !r.seen.includes(o.id) && Math.hypot(o.x - p.x, o.z - p.z) < 4) {
    r.seen.push(o.id); r.carT = 4;
    if (++r.cars >= 3) { r.cars = 0; r.seen = []; stunt(w, 'weave', p); }
  }
  if (p.beam) for (const e of downs) if (Math.hypot(e.x - p.x, e.y - p.y, e.z - p.z) > T.stunt.snipe && Math.hypot(e.x - p.bx, e.y - p.by, e.z - p.bz) < 5) stunt(w, 'snipe', e);
}

/** Runs near the end of a step, so it can see everything that has just happened. */
export function stepStunts(w: World, dt: number) {
  w.stuntT -= dt; w.boomT -= dt;
  const downs = w.events.filter((e) => e.k === 'down');
  for (const e of w.events.filter((q) => q.k === 'wreck')) { if (w.boomT > 0) stunt(w, 'chain', e); w.boomT = 1.6; }
  for (const p of w.players) runner(w, p, downs, dt);
}
