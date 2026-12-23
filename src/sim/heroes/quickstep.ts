import { T } from '../../config/tuning';
import { aimAt, emit, hurtEnemy, strike } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { drive, speedOf } from './shared';

const Q = T.quickstep;

export function stepQuickstep(w: World, p: Player, i: InputFrame, pressed: number, dt: number) {
  if (p.atkT > 0) {
    p.atkT -= dt;
    const d = { x: Math.sin(p.facing), z: Math.cos(p.facing) };
    strike(w, p, p.x, p.y, p.z, 1.7, Q.dashDmg + Q.dashSpeedDmg * (p.keepSpeed / Q.max), Q.dashKb + p.keepSpeed * 0.25, d, p.hits);
    if (p.atkT <= 0) {
      // Keep the speed you came in with: chaining strikes should feel like flowing, not stopping.
      const s = Math.max(9, p.keepSpeed);
      p.vx = d.x * s; p.vz = d.z * s; p.vy = Math.min(p.vy, 4);
    }
  } else if (p.wall) {
    p.wallSpeed -= Q.wallDrain * dt;
    p.vy = p.wallSpeed * 0.8;
    if (pressed & Btn.Jump) {
      p.wall = false;
      p.vx = -Math.sin(p.facing) * 16; p.vz = -Math.cos(p.facing) * 16; p.vy = Q.jump;
      p.facing += Math.PI;
      emit(w, 'jump', p.x, p.y, p.z);
    } else if (p.wallSpeed < 5 || Math.hypot(i.mx, i.mz) < 0.2) p.wall = false;
  } else {
    drive(p, i, p.ground ? Q : { ...Q, grip: 2.4, friction: 6 }, dt, Q.burst, Q.burstUntil);
    p.vy -= T.gravity * dt;
    if (pressed & Btn.Jump && p.ground) {
      p.vy = Q.jump + speedOf(p) * 0.1; p.ground = false;
      emit(w, 'jump', p.x, p.y, p.z);
    }
  }

  if (pressed & Btn.Attack && p.atkCd <= 0 && p.atkT <= 0) {
    const a = aimAt(w, p, 9);
    p.keepSpeed = Math.min(Q.max, speedOf(p));
    p.facing = Math.atan2(a.x, a.z);
    p.atkT = a.t ? Math.max(0.07, Math.min(Q.dashTime, (a.d + 1) / Q.dashSpeed)) : Q.dashTime;
    p.atkCd = Q.dashCd; p.hits = []; p.wall = false;
    p.vx = a.x * Q.dashSpeed; p.vz = a.z * Q.dashSpeed;
    p.vy = a.t ? Math.max(-22, Math.min(22, (a.t.y - 1 - p.y) / p.atkT)) : 0;
    emit(w, 'dash', p.x, p.y + 1, p.z, p.facing);
  }

  if (pressed & Btn.Special && p.spCd <= 0) {
    p.spT = Q.slipTime; p.spCd = Q.slipCd;
    emit(w, 'slip', p.x, p.y + 1, p.z);
  }
  if (p.spT > 0) slipstream(w, p, dt);
}

/** Drag nearby enemies and loose objects behind the runner, then fling them when it ends. */
function slipstream(w: World, p: Player, dt: number) {
  p.spT -= dt;
  const s = speedOf(p), ux = s > 1 ? p.vx / s : Math.sin(p.facing), uz = s > 1 ? p.vz / s : Math.cos(p.facing);
  const tx = p.x - ux * 2.6, tz = p.z - uz * 2.6;
  const end = p.spT <= 0;
  for (const e of w.enemies) {
    if (e.state === 'down' || e.state === 'held' || e.kind === 'bruiser') continue;
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d > Q.slipRadius || Math.abs(e.y - p.y) > 4) continue;
    if (end) {
      hurtEnemy(w, e, Q.slipDmg + s * 0.4, ux, uz, Q.slipFling);
      emit(w, 'hit', e.x, e.y + 1, e.z, 20);
    } else {
      e.state = 'stun'; e.t = 0; e.mad = true;
      e.vx = p.vx + dx * 7; e.vz = p.vz + dz * 7; e.vy = Math.max(e.vy, 2);
    }
  }
  for (const o of w.props) {
    if (o.kind === 'car' || o.state === 'held') continue;
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d > Q.slipRadius || Math.abs(o.y - p.y) > 4) continue;
    o.state = 'flying'; o.by = p.id;
    if (end) { o.vx = ux * Q.slipFling * 1.3; o.vz = uz * Q.slipFling * 1.3; o.vy = 6; }
    else { o.vx = p.vx + dx * 6; o.vz = p.vz + dz * 6; o.vy = Math.max(o.vy, 2.5); }
  }
  for (const c of w.crimes) if (c.kind === 'van' && c.after <= 0 && Math.hypot(c.x - p.x, c.z - p.z) < Q.slipRadius) c.speed *= 1 - 1.4 * dt;
  if (end) emit(w, 'shock', p.x, p.y + 0.3, p.z, 5);
}
