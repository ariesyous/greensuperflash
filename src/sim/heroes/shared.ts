import { T } from '../../config/tuning';
import { emit } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';

export interface MoveSpec { max: number; accel: number; grip: number; brake: number; friction: number }

export const speedOf = (p: Player) => Math.hypot(p.vx, p.vz);

/**
 * Momentum-style ground movement. Speed along the stick builds gradually while sideways drift
 * is scrubbed off by grip, so sharp turns cost speed and gentle ones do not.
 */
export function drive(p: Player, i: InputFrame, m: MoveSpec, dt: number, burst = 0, burstUntil = 0) {
  const mag = Math.min(1, Math.hypot(i.mx, i.mz));
  if (mag < 0.12) {
    const s = speedOf(p), n = Math.max(0, s - m.friction * dt);
    if (s > 0) { p.vx *= n / s; p.vz *= n / s; }
    return;
  }
  const dx = i.mx / mag, dz = i.mz / mag;
  let along = p.vx * dx + p.vz * dz;
  let sx = p.vx - along * dx, sz = p.vz - along * dz;
  const top = m.max * mag;
  if (along < 0) along += m.brake * dt;
  else if (along < top) along = Math.min(top, along + (along < burstUntil ? burst : m.accel) * dt);
  else along = Math.max(top, along - m.friction * dt);
  const keep = Math.exp(-m.grip * dt);
  // Part of the scrubbed sideways speed is carried round the corner.
  const lost = Math.hypot(sx, sz) * (1 - keep);
  if (along > 0) along = Math.min(top, along + lost * 0.55);
  sx *= keep; sz *= keep;
  p.vx = dx * along + sx; p.vz = dz * along + sz;
  turnTo(p, Math.atan2(p.vx, p.vz), 14 * dt);
}

export function turnTo(p: { facing: number }, a: number, k: number) {
  let d = (a - p.facing) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  p.facing += d * Math.min(1, k);
}

/**
 * What the Attack button is asking for. A press is a quick blow, and one that comes a moment too early still counts, so tapping
 * at any speed runs straight through a combination. Keep holding and a heavy blow winds up, let go of or not.
 */
export function swing(w: World, p: Player, i: InputFrame, pressed: number, dt: number): '' | 'light' | 'heavy' {
  const A = T.attack, on = !!(i.buttons & Btn.Attack), ready = p.atkCd <= 0 && p.atkT <= 0;
  p.buf -= dt;
  if (pressed & Btn.Attack) { p.buf = A.buffer; p.hold = 0; }
  if (on && p.hold >= 0) { const was = p.hold; p.hold += dt; if (was < A.hold && p.hold >= A.hold) emit(w, 'charged', p.x, p.y + 1, p.z); }
  else if (!on && p.hold < A.hold) p.hold = -1;
  if (ready && p.hold >= A.hold && (!on || p.hold >= A.full)) {
    p.pow = Math.min(1, (p.hold - A.hold) / (A.full - A.hold)); p.hold = on ? 0 : -1; p.buf = 0;
    return 'heavy';
  }
  if (ready && p.buf > 0) { p.buf = 0; return 'light'; }
  return '';
}
/** Winding up a heavy blow right now. */
export const winding = (p: Player) => p.hold >= T.attack.hold && p.ko <= 0;

/** Which way a heavy blow goes: at its target, or exactly where the player is looking if they are off the ground. */
export function heading(p: Player, i: InputFrame, a: { x: number; z: number; t: { y: number } | null; d: number }): { x: number; y: number; z: number } {
  if (a.t) { const y = a.t.y - 1 - p.y, l = Math.hypot(a.d, y) || 1; return { x: (a.x * a.d) / l, y: y / l, z: (a.z * a.d) / l }; }
  const l = i.look; if (p.ground || !l) return { x: a.x, y: 0, z: a.z };
  return { x: l.dx, y: Math.max(-0.95, l.dy), z: l.dz };
}
