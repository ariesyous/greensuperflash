import { T } from '../config/tuning';
import { GLOVE_SPOTS } from './city';
import { blocked, floorAt, toLocal, WALL } from './collision';
import { aimAt, blast, emit, hurtPlayer, score, strike, targets } from './combat';
import { BLUEPRINTS, type Build, type Player, type World } from './types';
import { lv } from './upgrades';
import { stepTool } from './heroes/plumbline';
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
  if (kind === 'planes') {
    if (p.ink - cost < G.debtFloor) { emit(w, 'denied', p.x, p.y + 3, p.z, 0, 'OUT OF INK'); return; }
    const hot = p.ink < cost;
    p.ink -= cost; p.gloveCd = 0.3;
    launchPlanes(w, p, hot ? G.planes * 2 : G.planes);
    return;
  }
  if (p.ink - cost < G.debtFloor) { emit(w, 'denied', p.x, p.y + 3, p.z, 0, 'OUT OF INK'); return; }
  const over = p.ink < cost;
  p.ink -= cost;
  p.gloveCd = 0.3;
  const a = aimAt(w, p, kind === 'hammer' ? 14 : 9), s = speedOf(p), scale = over ? G.overScale : 1;
  const moving = kind === 'ramp' && s > 4;
  const dx = moving ? p.vx / s : a.x, dz = moving ? p.vz / s : a.z;
  let dist = kind === 'ramp' ? 4.5 * scale + 1.4 + s * 0.14 : kind === 'wall' ? 4.5 + s * 0.16 : kind === 'cannon' ? 3.4 : kind === 'spring' ? 3 + s * 0.2 : 7;
  if (kind === 'hammer' && a.t) dist = a.d;
  const x = p.x + dx * dist, z = p.z + dz * dist;
  const copies = lv(w, 'twin') && (kind === 'cannon' || kind === 'hammer') ? [-1, 1] : [0];
  for (const c of copies) {
    const u = x + dz * c * 2.4 * scale, v = z - dx * c * 2.4 * scale;
    w.builds.push({
      id: w.nextId++, kind, x: u, z: v, y: floorAt(w, u, v, p.y + 0.5), angle: Math.atan2(dx, dz),
      scale, over, t: 0, life: G.life[kind] * (over ? 0.75 : 1) * (kind === 'hammer' ? 1 : 1 + lv(w, 'nib') * 0.15), cd: 0, hp: 60 * scale, by: p.id, hook: -1,
    });
  }
  p.facing = Math.atan2(dx, dz);
  emit(w, 'build', x, p.y + 1, z, over ? 1 : 0, kind);
}

/** Folded darts that curve toward separate targets. */
export function launchPlanes(w: World, p: Player, n: number) {
  for (let k = 0; k < n; k++) {
    const a = p.facing + (k - (n - 1) / 2) * 0.5, y = p.y + 1.6;
    w.shots.push({ id: w.nextId++, kind: 'plane', x: p.x, y, z: p.z, px: p.x, py: y, pz: p.z, vx: Math.sin(a) * 20, vy: 6, vz: Math.cos(a) * 20, dmg: G.planeDmg, t: 0, by: p.id });
  }
  emit(w, 'build', p.x, p.y + 1.6, p.z, 0, 'planes');
}

/** Springs fling whoever touches them: heroes up, crooks up and away. */
function spring(w: World, b: Build) {
  const reach = 1.7 * b.scale, up = G.springUp * (b.over ? 1.4 : 1);
  for (const p of w.players) if (p.rider < 0 && p.ko <= 0 && p.vy <= 2 && Math.hypot(p.x - b.x, p.z - b.z) < reach && Math.abs(p.y - b.y) < 1.2) {
    p.vy = up; p.y = b.y + 1.25; p.ground = false; p.atkT = 0;
    emit(w, 'spring', b.x, b.y + 0.5, b.z);
  }
  for (const e of w.enemies) if (e.state !== 'down' && e.state !== 'held' && e.kind !== 'lieutenant' && Math.hypot(e.x - b.x, e.z - b.z) < reach && Math.abs(e.y - b.y) < 1.2) {
    e.y = b.y + 1.25; e.vy = up * 0.8; e.state = 'stun'; e.t = 0; e.hp -= 12; e.hurt = 0.2; e.vx = Math.sin(b.angle) * 7; e.vz = Math.cos(b.angle) * 7;
    emit(w, 'spring', b.x, b.y + 0.5, b.z);
  }
}

function burst(w: World, b: Build) {
  const owner = w.players.find((p) => p.id === b.by) ?? null;
  const red = lv(w, 'redink'), r = G.burstRadius * (1 + red * 0.3);
  blast(w, owner, b.x, b.y, b.z, r, G.burstDmg * (1 + red * 0.5), 18, 'draft');
  if (!red) for (const p of w.players) {
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < G.burstRadius && Math.abs(p.y - b.y) < 5) hurtPlayer(w, p, 12, (p.x - b.x) / (d + 0.1), (p.z - b.z) / (d + 0.1), 16);
  }
  emit(w, 'burst', b.x, b.y + 1.5, b.z, r);
}

export function stepBuilds(w: World, dt: number) {
  for (const b of w.builds) {
    b.t += dt;
    if (stepTool(w, b, dt)) { if (b.t >= b.life) b.t = Infinity; continue; }
    const owner = w.players.find((p) => p.id === b.by) ?? null;
    if (b.over && b.kind !== 'hammer') { // overcharged drafts slide around as they come apart
      const k = b.t / b.life;
      b.x += Math.sin(b.t * 5 + b.id) * dt * 2.4 * k; b.z += Math.cos(b.t * 4 + b.id) * dt * 2.4 * k;
      b.angle += Math.sin(b.t * 7) * dt * 0.5 * k;
    }
    if (b.kind === 'hammer' && b.cd === 0 && b.t >= G.hammerDelay) {
      b.cd = 1;
      blast(w, owner, b.x, b.y, b.z, G.hammerRadius * b.scale, G.hammerDmg * (b.over ? 1.6 : 1), 22, 'draft');
      emit(w, 'shock', b.x, b.y + 0.3, b.z, G.hammerRadius * b.scale);
    }
    if (b.kind === 'spring') spring(w, b);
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

function steer(w: World, s: World['shots'][number], dt: number) {
  const list = targets(w).filter((t) => Math.hypot(t.x - s.x, t.z - s.z) < 28).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z));
  const t = list[s.id % Math.min(4, Math.max(1, list.length))];
  if (!t) return;
  const dx = t.x - s.x, dy = t.y - s.y, dz = t.z - s.z, d = Math.hypot(dx, dy, dz) || 1, k = Math.min(1, dt * 9), v = 32;
  s.vx += ((dx / d) * v - s.vx) * k; s.vy += ((dy / d) * v - s.vy) * k; s.vz += ((dz / d) * v - s.vz) * k;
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
      for (const b of w.builds) {
        if (b.kind !== 'wall') continue;
        const l = toLocal(b, s.x, s.z);
        if (Math.abs(l.u) < WALL.len * b.scale && Math.abs(l.v) < (WALL.wid * b.scale) / 2 && s.y < b.y + WALL.top * b.scale) { b.hp -= 6; s.t = 99; }
      }
    } else if (s.kind === 'meteor') {
      if (s.y <= floorAt(w, s.x, s.z, s.y + 1)) {
        blast(w, null, s.x, Math.max(0, s.y), s.z, 3.8, s.dmg, 16); emit(w, 'boom', s.x, Math.max(0.5, s.y), s.z, 3.8); s.t = 99;
      }
    } else if (s.kind === 'tomato') {
      s.vy -= 18 * dt;
      if (strike(w, null, s.x, s.y - 1, s.z, 0.8, s.dmg, 6, null, null, 1.2)) s.t = 99;
    } else {
      if (s.kind === 'plane' && s.t > 0.22) steer(w, s, dt);
      const owner = w.players.find((p) => p.id === s.by) ?? null, v = Math.hypot(s.vx, s.vz) || 1, wave = s.kind === 'wave';
      if (strike(w, owner, s.x, s.y - 1, s.z, wave ? 2 : 0.7, s.dmg, wave ? 16 : 7, { x: s.vx / v, z: s.vz / v }, null, wave ? 2 : 1, 'draft') && (!wave || s.t > 0.5)) s.t = 99;
    }
    if (s.y < 0 || (s.kind === 'clamp' || s.kind === 'bolt' || s.kind === 'tomato' ? blocked(w, s.x, s.y, s.z) : false)) s.t = 99;
  }
  w.shots = w.shots.filter((s) => s.t < 2.5);
}
