import { toLocal } from '../sim/collision';

interface Spot { x: number; y: number; z: number }
/** Something bulky standing at a spot: how wide it is, how long along the way it faces, and how tall. */
export interface Bulk extends Spot { angle: number; wid: number; len: number; tall: number }

/** Models that turn see-through when they get between the camera and the hero. Big, common and not somebody to fight. */
export const FADES = new Set(['car', 'car1', 'car2', 'car3', 'car4', 'wreck', 'crate', 'barrel', 'van', 'truck', 'tram', 'lorry', 'engine', 'engineHot', 'wagon0', 'wagon1', 'wagon2', 'tollTruck', 'booth', 'cart']);
/** How far something in the way fades. A little stays behind, so nobody forgets it is there. */
export const FAINT = 0.86;

/** Is this hiding the hero, or so close to the camera that it fills the screen? */
export function inTheWay(cam: Spot, hero: Spot, b: Bulk): boolean {
  const c = toLocal(b, cam.x, cam.z), h = toLocal(b, hero.x, hero.z), hl = b.len / 2, hw = b.wid / 2, top = b.y + b.tall;
  if (hero.y > top - 0.5 && Math.abs(h.u) < hl + 0.6 && Math.abs(h.v) < hw + 0.6) return false; // standing on it
  const gap = Math.hypot(hero.x - cam.x, hero.y + 1.2 - cam.y, hero.z - cam.z);
  const off = Math.hypot(Math.max(0, Math.abs(c.u) - hl), Math.max(0, Math.abs(c.v) - hw), Math.max(0, cam.y - top, b.y - cam.y));
  if (off < Math.min(1.5, gap - 1.2)) return true;
  // The line to the hero's chest, then to their knees. It stops just short, so what they are leaning on from this side stays solid.
  for (const up of [1.3, 0.6]) {
    let t0 = 0, t1 = 0.94;
    for (const [o, e, lo, hi] of [[c.u, h.u, -hl - 0.2, hl + 0.2], [c.v, h.v, -hw - 0.2, hw + 0.2], [cam.y, hero.y + up, b.y, top + 0.1]] as const) {
      const d = e - o;
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; continue; }
      t0 = Math.max(t0, Math.min((lo - o) / d, (hi - o) / d)); t1 = Math.min(t1, Math.max((lo - o) / d, (hi - o) / d));
    }
    if (t0 < t1) return true;
  }
  return false;
}
