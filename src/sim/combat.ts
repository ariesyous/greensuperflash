import { T } from '../config/tuning';
import { isWater } from './city';
import { TRAM } from './collision';
import type { Enemy, EventKind, Player, World } from './types';

export function emit(w: World, k: EventKind, x: number, y: number, z: number, n = 0, s = '') {
  w.events.push({ k, x, y, z, n, s });
}

export function score(w: World, base: number) {
  w.score += Math.round(base * (1 + Math.min(w.combo, 40) * 0.05));
}

function landed(w: World, dmg: number) {
  w.combo++;
  w.comboT = 3;
  w.bestCombo = Math.max(w.bestCombo, w.combo);
  if (!w.players.some((p) => p.hero === 'freight')) w.meter = Math.min(100, w.meter + dmg * 0.09);
}

/** Anything a hero can hit. */
export interface Target {
  id: number; x: number; y: number; z: number; r: number; h: number;
  apply(dmg: number, dx: number, dz: number, kb: number, by: Player | null): void;
}

export function hurtEnemy(w: World, e: Enemy, dmg: number, dx: number, dz: number, kb: number) {
  if (e.state === 'down') return;
  e.hp -= dmg;
  e.hurt = 0.15;
  e.mad = true;
  const mass = e.kind === 'bruiser' ? 0.45 : 1;
  e.vx = dx * kb * mass; e.vz = dz * kb * mass;
  e.vy = Math.max(e.vy, kb * 0.32 * mass);
  if (e.hp <= 0) {
    e.state = 'down'; e.t = 0;
    e.vx *= 1.5; e.vz *= 1.5; e.vy = Math.max(e.vy, 9);
    score(w, e.kind === 'bruiser' ? 150 : 60);
    emit(w, 'down', e.x, e.y + 1.4, e.z, 1, e.kind);
  } else if (e.state !== 'held' && (e.kind !== 'bruiser' || dmg > 30)) {
    e.state = 'stun'; e.t = 0;
  }
}

export function targets(w: World): Target[] {
  const out: Target[] = [];
  for (const e of w.enemies) {
    if (e.state === 'down' || e.state === 'held') continue;
    out.push({
      id: e.id, x: e.x, y: e.y + 1, z: e.z, r: T.enemies[e.kind].r, h: 1.2,
      apply: (d, dx, dz, kb) => { hurtEnemy(w, e, d, dx, dz, kb); landed(w, d); },
    });
  }
  for (const c of w.crimes) {
    if (c.after > 0) continue;
    if (c.kind === 'van') out.push({
      id: c.id, x: c.x, y: 1.3, z: c.z, r: 2, h: 1.6,
      apply: (d) => { c.hp -= d; c.hurt = 0.15; c.speed *= 0.86; landed(w, d * 0.7); score(w, d * 0.4); },
    });
    if (c.kind === 'tram') out.push({
      id: c.id, x: c.x + (TRAM.len / 2 - 1), y: 1.6, z: c.z, r: 2, h: 2,
      // Only blows against its direction of travel slow it down.
      apply: (d, dx) => { if (dx < 0.35) { c.hp -= d * 0.42; c.hurt = 0.15; landed(w, d * 0.4); } },
    });
  }
  const b = w.boss;
  if (b && b.state !== 'dead' && b.state !== 'intro') {
    for (let i = 0; i < 3; i++) {
      if (b.tanks[i] <= 0) continue;
      const a = b.angle + (i * Math.PI * 2) / 3;
      out.push({
        id: b.id * 1000 + i, x: b.x + Math.sin(a) * T.boss.r, y: 3.2, z: b.z + Math.cos(a) * T.boss.r, r: 1.3, h: 2.6,
        apply: (d) => {
          b.tanks[i] -= d; b.hurt = 0.12; landed(w, d * 0.6);
          if (b.tanks[i] <= 0) breakTank(w, i);
        },
      });
    }
    if (b.tanks.every((t) => t <= 0)) out.push({
      id: b.id * 1000 + 9, x: b.x, y: 3, z: b.z, r: 3, h: 4,
      apply: (d, _dx, _dz, _kb, by) => {
        const full = by?.hero === 'freight';
        b.core -= full ? d : d * T.boss.resist;
        b.hurt = 0.12; landed(w, d * 0.8);
        if (!full) emit(w, 'denied', b.x, 5, b.z, 0, 'ARMORED');
      },
    });
  }
  return out;
}

function breakTank(w: World, i: number) {
  const b = w.boss!;
  b.tanks[i] = 0;
  b.state = 'stagger'; b.t = 0; b.coins = [];
  w.meter = Math.min(100, w.meter + 40);
  if (b.tanks.every((t) => t <= 0)) w.meter = 100;
  score(w, 500);
  emit(w, 'bossBreak', b.x, 4, b.z, i);
}

/** Hit everything within r of a point once per swing. Returns how many targets were struck. */
export function strike(
  w: World, by: Player | null, x: number, y: number, z: number, r: number, dmg: number, kb: number,
  dir: { x: number; z: number } | null, hits: number[] | null, vertical = 2.2,
): number {
  let n = 0;
  for (const t of targets(w)) {
    if (hits?.includes(t.id)) continue;
    const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz);
    if (d > r + t.r || Math.abs(t.y - (y + 1)) > vertical + t.h) continue;
    const ux = dir ? dir.x : d > 0.01 ? dx / d : 0, uz = dir ? dir.z : d > 0.01 ? dz / d : 1;
    hits?.push(t.id);
    t.apply(dmg, ux, uz, kb, by);
    emit(w, dmg >= 30 ? 'heavy' : 'hit', t.x, t.y, t.z, dmg);
    n++;
  }
  return n;
}

/** Radial blast that also throws loose props around. */
export function blast(w: World, by: Player | null, x: number, y: number, z: number, r: number, dmg: number, kb: number) {
  strike(w, by, x, y, z, r, dmg, kb, null, null, 3);
  for (const p of w.props) {
    if (p.state !== 'rest') continue;
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d > r || Math.abs(p.y - y) > 4) continue;
    const s = p.kind === 'car' ? 0.45 : 1;
    p.state = 'flying'; p.by = by?.id ?? -1;
    p.vx = (dx / (d + 0.1)) * kb * s; p.vz = (dz / (d + 0.1)) * kb * s; p.vy = 9 * s + 2;
  }
}

/** Direction for an attack: honours explicit aim, bending toward a nearby target, else picks the closest. */
export function aimAt(w: World, p: Player, reach: number): { x: number; z: number; t: Target | null; d: number } {
  const manual = p.aimX !== 0 || p.aimZ !== 0;
  const fx = manual ? p.aimX : Math.sin(p.facing), fz = manual ? p.aimZ : Math.cos(p.facing);
  let best: Target | null = null, bs = Infinity, bd = 0;
  for (const t of targets(w)) {
    const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
    if (d > reach + t.r || Math.abs(t.y - p.y - 1) > 9) continue;
    const cos = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    if (manual && cos < 0.8 && d > 2.2) continue;
    const s = d * (1.6 - cos * 0.6);
    if (s < bs) { bs = s; best = t; bd = d; }
  }
  if (!best || bd < 0.01) return { x: fx, z: fz, t: best, d: bd };
  return { x: (best.x - p.x) / bd, z: (best.z - p.z) / bd, t: best, d: bd };
}

export function hurtPlayer(w: World, p: Player, dmg: number, dx: number, dz: number, kb: number) {
  if (p.invuln > 0 || p.ko > 0 || p.rider >= 0 || w.phase === 'won') return;
  if (p.hero === 'freight') { dmg *= 0.4; kb *= 0.2; }
  if (p.hero === 'tonnage') { dmg *= 0.8; kb *= 0.6; }
  p.hp -= dmg;
  p.hurtT = 0; p.invuln = 0.55;
  p.vx += dx * kb; p.vz += dz * kb;
  if (p.ground) p.vy = kb * 0.3;
  emit(w, 'hurt', p.x, p.y + 1.2, p.z, dmg);
  if (p.hp <= 0) {
    p.hp = 0; p.ko = T.koTime; w.combo = 0;
    w.score = Math.max(0, w.score - 250);
    emit(w, 'ko', p.x, p.y + 1.5, p.z);
  }
}

export function overWater(p: { x: number; y: number; z: number }) {
  return p.y <= 0.01 && isWater(p.x, p.z);
}
