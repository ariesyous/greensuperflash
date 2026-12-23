import { T } from '../../config/tuning';
import { emit } from '../combat';
import type { Player, World } from '../types';
import { lv } from '../upgrades';
import { dropHeld } from './tonnage';

function fuse(w: World, driver: Player, rider: Player | null) {
  for (const p of [driver, rider]) {
    if (!p) continue;
    dropHeld(w, p);
    p.atkT = 0; p.spT = 0; p.spCd = 0; p.slam = 0; p.flying = false; p.wall = false; p.mergeT = 0;
  }
  driver.hero = 'freight'; driver.fuseT = T.freight.time + lv(w, 'carriage') * 5; driver.hp = T.playerHp; driver.invuln = 0.8;
  if (rider) rider.rider = driver.id;
  w.meter = 0;
  emit(w, 'merge', driver.x, driver.y + 1.5, driver.z);
}

/** Solo: a full meter is enough. Co-op: two heroes close together must both press Merge. */
export function tryMerge(w: World, p: Player) {
  if (p.hero === 'freight' || p.rider >= 0 || p.ko > 0) return;
  if (w.meter < 100) { emit(w, 'denied', p.x, p.y + 3, p.z, 0, 'METER NOT FULL'); return; }
  if (w.players.length === 1) { fuse(w, p, null); return; }
  p.mergeT = T.merge.window;
  const mate = w.players.find((q) => q !== p && q.mergeT > 0 && q.ko <= 0 && q.rider < 0 &&
    Math.hypot(q.x - p.x, q.z - p.z) < T.merge.range && Math.abs(q.y - p.y) < T.merge.range);
  // Whoever asked first drives; whoever answered aims.
  if (mate) fuse(w, mate, p);
}

export function endMerge(w: World, p: Player) {
  p.hero = p.base; p.fuseT = 0; p.invuln = 1; p.atkT = 0; p.spCd = 0;
  for (const q of w.players) if (q.rider === p.id) {
    q.rider = -1; q.x = p.x + 1.5; q.z = p.z; q.y = p.y; q.vx = 6; q.vy = 8; q.vz = 0; q.invuln = 1;
  }
  emit(w, 'unmerge', p.x, p.y + 1, p.z);
}
