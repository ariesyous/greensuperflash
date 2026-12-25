import { T } from '../config/tuning';
import { floorAt } from './collision';
import { blast, dropTokens, emit, hurtPlayer, score } from './combat';
import { GUNS } from './mainland';
import type { Player, Tag, World } from './types';
import { provoke } from './wanted';

const G = T.gun;

/** A rooftop gun. While `hp` lasts it shoots at heroes. Beat it and it changes sides. `aim` is how long until the shell lands at x, y, z, or -1. */
export interface Gun { hp: number; t: number; aim: number; x: number; y: number; z: number }
export const newGuns = (tough: number): Gun[] => GUNS.map((g, i) => ({ hp: G.hp * tough, t: 1 + i * 0.7, aim: -1, x: g.x, y: 0, z: g.z }));

export function stepGuns(w: World, dt: number) {
  w.guns.forEach((g, i) => {
    const at = GUNS[i], ours = g.hp <= 0;
    if (g.aim >= 0) {
      if ((g.aim -= dt) > 0) return;
      g.aim = -1; g.t = ours ? G.again : G.every;
      emit(w, 'boom', g.x, g.y + 0.5, g.z, G.r);
      if (ours) { blast(w, null, g.x, g.y, g.z, G.r + 0.6, G.foe, 18); return; }
      for (const p of w.players) { const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz); if (d < G.r && Math.abs(p.y - g.y) < 3) hurtPlayer(w, p, G.dmg, dx / (d + 0.1), dz / (d + 0.1), 14); }
      return;
    }
    if ((g.t -= dt) > 0 || (!ours && w.phase !== 'city')) return;
    const near = (o: { x: number; z: number }) => Math.hypot(o.x - at.x, o.z - at.z);
    const foe = ours ? w.enemies.filter((e) => e.state !== 'down' && e.state !== 'held' && !e.bag && near(e) < G.reach).sort((a, b) => near(a) - near(b))[0]
      : w.players.filter((p) => p.ko <= 0 && p.rider < 0 && near(p) < G.reach && near(p) > 5).sort((a, b) => near(a) - near(b))[0];
    // Two shells in the air at once is plenty to keep an eye on.
    if (!foe || (!ours && w.guns.filter((q) => q.aim >= 0 && q.hp > 0).length > 1)) { g.t = 0.4; return; }
    g.aim = G.warn; g.x = foe.x + foe.vx * 0.45; g.z = foe.z + foe.vz * 0.45; g.y = floorAt(w, g.x, g.z, foe.y + 0.5);
    emit(w, 'gun', at.x, at.y + 1.6, at.z, i);
  });
}

export function hitGun(w: World, i: number, d: number, _by: Player | null, _tag: Tag) {
  const g = w.guns[i], at = GUNS[i]; g.hp -= d;
  if (g.hp > 0) return;
  g.hp = 0; g.aim = -1; g.t = 0.6; score(w, 600); dropTokens(w, at.x, at.y, at.z, 8); provoke(w, T.wanted.booth); w.meter = Math.min(100, w.meter + 10);
  emit(w, 'turned', at.x, at.y + 2, at.z, w.guns.filter((q) => q.hp > 0).length);
}
