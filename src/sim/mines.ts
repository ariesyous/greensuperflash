import { T } from '../config/tuning';
import { blast, emit, hurtPlayer } from './combat';
import { nextRandom } from './rng';
import type { World } from './types';

const M = T.mine;

export function layMine(w: World, x: number, z: number) {
  if (w.mines.length >= M.most) return;
  w.mines.push({ id: w.nextId++, x, z, t: 0, fuse: -1 });
}

/** Traffic cones that go off. They do not care who set them off, or who is standing there. */
export function stepMines(w: World, dt: number) {
  for (const m of w.mines) {
    m.t += dt;
    if (m.fuse < 0) {
      if (m.t < 0.7) continue;
      const near = (o: { x: number; y: number; z: number }, r: number) => o.y < 2.4 && Math.hypot(o.x - m.x, o.z - m.z) < r;
      if (w.players.some((p) => p.ko <= 0 && p.rider < 0 && near(p, M.trip)) || w.enemies.some((e) => (e.state === 'flung' || e.state === 'stun') && near(e, 1.8))) { m.fuse = M.fuse; emit(w, 'mine', m.x, 1, m.z); }
      else if (m.t > M.life) m.t = 1e9;
      continue;
    }
    if ((m.fuse -= dt) > 0) continue;
    m.t = 1e9;
    blast(w, null, m.x, 0, m.z, M.r, M.dmg, 17);
    for (const p of w.players) { const d = Math.hypot(p.x - m.x, p.z - m.z); if (d < M.r - 0.3 && p.y < 3) hurtPlayer(w, p, M.hurt, (p.x - m.x) / (d + 0.1), (p.z - m.z) / (d + 0.1), 14); }
    for (const o of w.mines) if (o !== m && o.fuse < 0 && Math.hypot(o.x - m.x, o.z - m.z) < 5) o.fuse = 0.1 + nextRandom(w) * 0.15;
    emit(w, 'boom', m.x, 0.8, m.z, M.r);
  }
  w.mines = w.mines.filter((m) => m.t < 1e8);
}
