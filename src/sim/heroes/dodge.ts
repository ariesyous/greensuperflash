import { T } from '../../config/tuning';
import { blast, emit } from '../combat';
import type { InputFrame, Player, World } from '../types';
import { lv } from '../upgrades';
import { warning } from '../wanted';

/** Was something about to hit this hero? Dodging at the last moment slows the world down. */
function closeCall(w: World, p: Player): boolean {
  for (const e of w.enemies) {
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz);
    if (Math.abs(p.y - e.y) > (e.kind === 'collector' ? 9 : 4)) continue;
    if (e.state === 'charge' && d < 8 && dx * e.dx + dz * e.dz > 0) return true;
    if (e.state === 'windup' && d < T.enemies[e.kind].range + 1.6 && e.t > 0.14 && e.kind !== 'booter' && e.kind !== 'drone' && (e.kind !== 'repo' || e.t > 0.6 * warning(w)) && (e.kind !== 'collector' || e.t > T.collector.lock * warning(w))) return true;
  }
  for (const s of w.shots) if (s.kind === 'clamp' && Math.hypot(p.x - s.x, p.z - s.z) < 7 && (p.x - s.x) * s.vx + (p.z - s.z) * s.vz > 0) return true;
  if (w.mines.some((m) => m.fuse >= 0 && Math.hypot(p.x - m.x, p.z - m.z) < T.mine.r + 0.5)) return true;
  const b = w.boss;
  if (b) {
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if ((b.state === 'rush' || (b.state === 'rushWarn' && b.t > 0.55)) && d < 13 && (p.x - b.x) * b.dx + (p.z - b.z) * b.dz > d * 0.7) return true;
    if (b.ring > 0 && d > b.ring && d - b.ring < 5) return true;
    if (b.coins.some((c) => c.t < 0.35 && Math.hypot(c.x - p.x, c.z - p.z) < 4)) return true;
    if (b.state === 'sweep' && d < T.boss.armLen && [0, Math.PI].some((s) => Math.abs(dx2(p, b, b.arm + s)) < 3.6)) return true;
  }
  return false;
}
const dx2 = (p: Player, b: { x: number; z: number }, a: number) => ((p.x - b.x) * Math.sin(a) + (p.z - b.z) * Math.cos(a) > 0 ? (p.x - b.x) * Math.cos(a) - (p.z - b.z) * Math.sin(a) : 99);

export function dodge(w: World, p: Player, i: InputFrame) {
  if (p.dodgeCd > 0 || p.slam || p.hero === 'freight') return;
  const m = Math.hypot(i.mx, i.mz), D = T.dodge;
  // With no direction held, hop backwards.
  const x = m > 0.2 ? i.mx / m : -Math.sin(p.facing), z = m > 0.2 ? i.mz / m : -Math.cos(p.facing);
  const perfect = p.invuln <= 0 && closeCall(w, p), keep = Math.max(0, p.vx * x + p.vz * z);
  p.dodgeT = D.time; p.dodgeCd = perfect ? 0.2 : D.cd; p.invuln = Math.max(p.invuln, D.invuln);
  p.atkT = 0; p.pow = -1; p.hold = Math.min(0, p.hold); p.wall = false; p.keepSpeed = keep;
  const s = Math.max(D.speed, keep * 1.1);
  p.vx = x * s; p.vz = z * s;
  emit(w, 'dodge', p.x, p.y + 1, p.z);
  if (perfect) {
    w.slow = D.slow + lv(w, 'timing') * 0.6; p.focus = 2.5 + lv(w, 'timing'); p.invuln = 0.6;
    w.style = Math.min(100, w.style + 14);
    if (lv(w, 'encore')) { blast(w, p, p.x, p.y, p.z, 8, 46, 20, 'counter'); p.focus = 2.5 + lv(w, 'timing'); p.spCd = 0; p.pen = 1; p.dry = false; if (p.glove) p.ink = Math.min(100, p.ink + 35); emit(w, 'shock', p.x, p.y + 0.3, p.z, 8); }
    emit(w, 'perfect', p.x, p.y + 1, p.z);
  }
}
