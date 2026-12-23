import type { InputFrame, Player } from '../types';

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
