import { T } from '../config/tuning';
import { GLOVE_SPOTS } from './city';
import { floorAt } from './collision';
import { aimAt, blast, emit, hurtPlayer, score, strike, targets } from './combat';
import { BLUEPRINTS, type Build, type Player, type World } from './types';
import { speedOf } from './heroes/shared';

const G = T.glove;

export function findGlove(w: World) {
  if (w.gloveFound) return;
  const g = GLOVE_SPOTS[w.gloveSpot];
  const p = w.players.find((q) => q.ko <= 0 && Math.hypot(q.x - g.x, q.z - g.z) < 2.6 && q.y < 3);
  if (!p) return;
  w.gloveFound = true;
  for (const q of w.players) { q.glove = true; q.ink = G.ink; }
  score(w, 300);
  emit(w, 'glove', g.x, 1.5, g.z);
}

/** Draft the selected blueprint into solid light. Spending past empty overcharges it. */
export function draft(w: World, p: Player) {
  if (!p.glove || p.gloveCd > 0) return;
  const kind = BLUEPRINTS[p.bp], cost = G.cost[kind];
  if (p.ink - cost < G.debtFloor) { emit(w, 'denied', p.x, p.y + 3, p.z, 0, 'OUT OF INK'); return; }
  const over = p.ink < cost;
  p.ink -= cost;
  p.gloveCd = 0.3;
  const a = aimAt(w, p, kind === 'hammer' ? 14 : 9), s = speedOf(p), scale = over ? G.overScale : 1;
  const moving = kind === 'ramp' && s > 4;
  const dx = moving ? p.vx / s : a.x, dz = moving ? p.vz / s : a.z;
  let dist = kind === 'ramp' ? 4.5 * scale + 1.4 + s * 0.14 : kind === 'wall' ? 4.5 + s * 0.16 : kind === 'cannon' ? 3.4 : 7;
  if (kind === 'hammer' && a.t) dist = a.d;
  const x = p.x + dx * dist, z = p.z + dz * dist;
  w.builds.push({
    id: w.nextId++, kind, x, z, y: floorAt(w, x, z, p.y + 0.5), angle: Math.atan2(dx, dz),
    scale, over, t: 0, life: G.life[kind] * (over ? 0.75 : 1), cd: 0, hp: 60 * scale, by: p.id,
  });
  p.facing = Math.atan2(dx, dz);
  emit(w, 'build', x, p.y + 1, z, over ? 1 : 0, kind);
}

function burst(w: World, b: Build) {
  const owner = w.players.find((p) => p.id === b.by) ?? null;
  blast(w, owner, b.x, b.y, b.z, G.burstRadius, G.burstDmg, 18);
  for (const p of w.players) {
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < G.burstRadius && Math.abs(p.y - b.y) < 5) hurtPlayer(w, p, 12, (p.x - b.x) / (d + 0.1), (p.z - b.z) / (d + 0.1), 16);
  }
  emit(w, 'burst', b.x, b.y + 1.5, b.z, G.burstRadius);
}

export function stepBuilds(w: World, dt: number) {
  for (const b of w.builds) {
    b.t += dt;
    const owner = w.players.find((p) => p.id === b.by) ?? null;
    if (b.over && b.kind !== 'hammer') { // overcharged drafts slide around as they come apart
      const k = b.t / b.life;
      b.x += Math.sin(b.t * 5 + b.id) * dt * 2.4 * k; b.z += Math.cos(b.t * 4 + b.id) * dt * 2.4 * k;
      b.angle += Math.sin(b.t * 7) * dt * 0.5 * k;
    }
    if (b.kind === 'hammer' && b.cd === 0 && b.t >= G.hammerDelay) {
      b.cd = 1;
      blast(w, owner, b.x, b.y, b.z, G.hammerRadius * b.scale, G.hammerDmg * (b.over ? 1.6 : 1), 22);
      emit(w, 'shock', b.x, b.y + 0.3, b.z, G.hammerRadius * b.scale);
    }
    if (b.kind === 'cannon') {
      b.cd -= dt;
      if (b.cd <= 0) {
        let best = null, bd = 22;
        for (const t of targets(w)) { const d = Math.hypot(t.x - b.x, t.z - b.z); if (d < bd) { bd = d; best = t; } }
        if (best) {
          b.cd = G.cannonEvery / (b.over ? 1.6 : 1);
          b.angle = Math.atan2(best.x - b.x, best.z - b.z);
          const y = b.y + 1.5 * b.scale, v = 38;
          w.shots.push({
            id: w.nextId++, kind: 'bolt', x: b.x, y, z: b.z, px: b.x, py: y, pz: b.z,
            vx: Math.sin(b.angle) * v, vy: ((best.y - y) / Math.max(1, bd)) * v, vz: Math.cos(b.angle) * v,
            dmg: G.cannonDmg * b.scale, t: 0, by: b.by,
          });
          emit(w, 'shoot', b.x, y, b.z);
        } else b.cd = 0.1;
      }
    }
    if (b.t >= b.life || b.hp <= 0) {
      if (b.over) burst(w, b); else emit(w, 'fizzle', b.x, b.y + 1, b.z);
      b.t = Infinity;
    }
  }
  w.builds = w.builds.filter((b) => b.t !== Infinity);
}

export function stepShots(w: World, dt: number) {
  for (const s of w.shots) {
    s.t += dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    if (s.kind === 'clamp') {
      s.vy -= 14 * dt;
      for (const p of w.players) {
        if (p.ko > 0 || p.rider >= 0 || Math.hypot(p.x - s.x, p.z - s.z) > 1.1 || Math.abs(p.y + 1 - s.y) > 1.5) continue;
        const v = Math.hypot(s.vx, s.vz) || 1;
        hurtPlayer(w, p, s.dmg, s.vx / v, s.vz / v, 8);
        s.t = 99;
      }
      for (const b of w.builds) if (b.kind === 'wall' && Math.hypot(b.x - s.x, b.z - s.z) < 4) { b.hp -= 6; s.t = 99; }
    } else {
      const owner = w.players.find((p) => p.id === s.by) ?? null, v = Math.hypot(s.vx, s.vz) || 1;
      if (strike(w, owner, s.x, s.y - 1, s.z, 0.6, s.dmg, 7, { x: s.vx / v, z: s.vz / v }, null, 1)) s.t = 99;
    }
    if (s.y < 0 || floorAt(w, s.x, s.z, 99) > s.y + 0.4) s.t = 99;
  }
  w.shots = w.shots.filter((s) => s.t < 2.5);
}
