import { T } from '../../config/tuning';
import { gravity } from '../conditions';
import { aimAt, emit, hurtEnemy, strike, targets } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { lv } from '../upgrades';
import { drive, heading, speedOf, swing } from './shared';

const Q = T.quickstep;

export function stepQuickstep(w: World, p: Player, i: InputFrame, pressed: number, dt: number) {
  if (p.atkT > 0) {
    p.atkT -= dt;
    const d = { x: Math.sin(p.facing), z: Math.cos(p.facing) }, heavy = p.pow >= 0, last = heavy || p.chain === 2, fresh = !p.hits.some((h) => h >= 0);
    const air = p.move === 'air' ? 1.25 + lv(w, 'express') * 0.35 : 1, quick = Q.dashSpeedDmg * (p.keepSpeed / Q.max);
    const dmg = (heavy ? Q.heavyDmg + Q.heavyMore * p.pow + quick : (Q.dashDmg + quick) * (last ? Q.finish : 1)) * air;
    if (heavy) { p.vx = d.x * p.wallSpeed; p.vz = d.z * p.wallSpeed; p.vy = p.climb; } // nothing it goes through slows it down
    if (strike(w, p, p.x, p.y, p.z, heavy ? 2.8 : last ? 2.7 : 1.9, dmg, heavy ? Q.heavyKb : (last ? Q.finishKb : Q.dashKb) + p.keepSpeed * 0.25, d, p.hits, last ? 3 : 2.2, p.move)) {
      if (last && fresh) emit(w, 'finish', p.x + d.x * 1.4, p.y + 1.2, p.z + d.z * 1.4, heavy ? 1 + p.pow : 1);
      if (lv(w, 'parcel') && !last) p.atkCd = Math.min(p.atkCd, 0.12 - lv(w, 'parcel') * 0.03);
      relay(w, p, dmg * 0.7);
      if (lv(w, 'skip')) p.atkCd = 0;
    }
    if (p.atkT <= 0) {
      if (heavy) { // skids to a stop in a shockwave
        strike(w, p, p.x, p.y, p.z, 4.2 + p.pow, dmg * 0.4, 18, null, p.hits, 3, 'heavy'); emit(w, 'shock', p.x, p.y + 0.3, p.z, 4 + p.pow * 2.5); p.pow = -1;
      }
      // Keep the speed you came in with: chaining strikes should feel like flowing, not stopping.
      const s = Math.max(9, p.keepSpeed);
      p.vx = d.x * s; p.vz = d.z * s; p.vy = Math.min(p.vy, 4);
      if (lv(w, 'skip') && p.hits.some((h) => h >= 0)) { p.vy = 11; p.ground = false; } // bounce on to the next one
    }
  } else if (p.dodgeT > 0) p.vy -= gravity(w) * dt;
  else if (p.wall) {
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
    p.vy -= gravity(w) * dt;
    if (p.ground) p.hopped = false;
    if (pressed & Btn.Jump && (p.ground || !p.hopped)) { // and once more in mid-air
      p.hopped = !p.ground; p.vy = Math.max(p.ground ? 0 : p.vy, Q.jump + speedOf(p) * 0.1); p.ground = false;
      emit(w, 'jump', p.x, p.y, p.z);
    } else if (i.buttons & Btn.Jump && !p.ground) p.vy = Math.max(p.vy, -Q.glide); // the scarf catches the wind
  }
  if (p.wall) p.hopped = false;

  // Flat out, the ground catches fire behind you.
  if (lv(w, 'heels') && p.ground && speedOf(p) > 27 && w.tick % 5 === 0) w.zones.push({ x: p.x, y: p.y, z: p.z, r: 1.7, t: 0, life: 1.6, dmg: 4 + lv(w, 'heels') * 4 });

  const ask = swing(w, p, i, pressed, dt);
  if (ask === 'light') {
    const a = aimAt(w, p, p.ground ? 13 : 17);
    if (!a.t || a.d > 5) if (kick(w, p, a)) return;
    const climb = a.t ? a.t.y - 1 - p.y : 0;
    p.chain = p.chainT > 0 ? (p.chain + 1) % 3 : 0; p.chainT = T.attack.link; p.pow = -1; p.mark = a.t?.id ?? -1;
    p.move = !p.ground || climb > 3 ? 'air' : p.focus > 0 ? 'counter' : p.chain === 2 ? 'heavy' : 'dash';
    p.keepSpeed = Math.min(Q.max, speedOf(p));
    p.facing = Math.atan2(a.x, a.z);
    p.atkT = a.t ? Math.max(0.07 + Math.abs(climb) * 0.022, Math.min(0.32, (a.d + 1) / Q.dashSpeed)) : Q.dashTime;
    p.atkCd = p.chain === 2 ? Q.finishCd : Q.dashCd; p.hits = []; p.wall = false;
    p.vx = a.x * Q.dashSpeed; p.vz = a.z * Q.dashSpeed;
    p.vy = a.t ? Math.max(-44, Math.min(44, climb / p.atkT)) : 0;
    emit(w, 'dash', p.x, p.y + 1, p.z, p.facing);
  } else if (ask === 'heavy') { // straight through everything in the way
    const a = aimAt(w, p, 20), h = heading(p, i, a), v = Q.heavySpeed * (0.75 + p.pow * 0.25);
    p.chain = 0; p.chainT = 0; p.mark = a.t?.id ?? -1; p.move = 'heavy'; p.keepSpeed = Math.min(Q.max, speedOf(p));
    if (Math.hypot(h.x, h.z) > 0.05) p.facing = Math.atan2(h.x, h.z);
    p.atkT = Math.max(Q.heavyTime + p.pow * 0.12, a.t ? Math.min(0.4, a.d / v) : 0); p.atkCd = p.atkT + 0.2; p.hits = []; p.wall = false;
    p.wallSpeed = Math.hypot(h.x, h.z) * v; p.climb = h.y * v; if (p.climb > 1) p.ground = false;
    emit(w, 'boost', p.x, p.y + 1, p.z, p.facing);
  }

  if (pressed & Btn.Special && p.spCd <= 0) {
    p.spT = Q.slipTime + lv(w, 'tailwind') * 0.5; p.spCd = Q.slipCd - lv(w, 'tailwind') * 1.5;
    emit(w, 'slip', p.x, p.y + 1, p.z);
  }
  if (p.spT > 0) slipstream(w, p, dt);
}

/** Boot a small object at whatever is ahead. */
function kick(w: World, p: Player, a: { x: number; z: number }): boolean {
  const o = w.props.find((q) => q.state === 'rest' && q.kind !== 'car' && Math.hypot(q.x - p.x, q.z - p.z) < 3 && Math.abs(q.y - p.y) < 1.5);
  if (!o || !w.enemies.some((e) => e.state !== 'down' && Math.hypot(e.x - p.x, e.z - p.z) < 26)) return false;
  o.state = 'flying'; o.by = p.id; o.vx = a.x * 38; o.vz = a.z * 38; o.vy = 5; o.x = p.x + a.x * 1.4; o.z = p.z + a.z * 1.4;
  p.atkCd = Q.dashCd; p.facing = Math.atan2(a.x, a.z);
  emit(w, 'throw', p.x, p.y + 1, p.z);
  return true;
}

/** Multi-Drop Route: the blow carries on to whoever is standing nearest. */
function relay(w: World, p: Player, dmg: number) {
  for (let n = 0; n < lv(w, 'route'); n++) {
    const t = targets(w).filter((q) => !p.hits.includes(q.id) && Math.hypot(q.x - p.x, q.z - p.z) < 10 && Math.abs(q.y - p.y) < 5).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!t) return;
    p.hits.push(t.id);
    t.apply(dmg, 0, 0, 0, p, 'env');
    emit(w, 'hit', t.x, t.y, t.z, dmg);
  }
}

/** Drag nearby enemies and loose objects behind the runner, then fling them when it ends. */
function slipstream(w: World, p: Player, dt: number) {
  p.spT -= dt;
  const s = speedOf(p), ux = s > 1 ? p.vx / s : Math.sin(p.facing), uz = s > 1 ? p.vz / s : Math.cos(p.facing);
  const tx = p.x - ux * 2.6, tz = p.z - uz * 2.6, reach = Q.slipRadius + lv(w, 'tailwind') * 2;
  let caught = false;
  const end = p.spT <= 0;
  if (lv(w, 'devil')) {
    if (w.tick % 8 === 0) w.zones.push({ x: tx, y: p.y, z: tz, r: 3.4, t: 0, life: 0.6, dmg: 13 });
    if (end) w.zones.push({ x: tx, y: p.y, z: tz, r: 4, t: 0, life: 6, dmg: 15, roam: true });
  }
  for (const e of w.enemies) {
    if (e.state === 'down' || e.state === 'held' || e.kind === 'bruiser' || e.kind === 'lieutenant' || e.kind === 'charger') continue;
    const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz);
    if (d > reach || Math.abs(e.y - p.y) > 6) continue;
    if (end) {
      hurtEnemy(w, e, Q.slipDmg + s * 0.4, ux, uz, Q.slipFling, 'slip'); caught = true;
      emit(w, 'hit', e.x, e.y + 1, e.z, 20);
    } else {
      e.state = 'stun'; e.t = 0; e.mad = true;
      e.vx = p.vx + dx * 7; e.vz = p.vz + dz * 7; e.vy = Math.max(e.vy, 2);
    }
  }
  for (const o of w.props) {
    if (o.kind === 'car' || (o.state !== 'rest' && o.state !== 'flying')) continue;
    const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz);
    if (d > Q.slipRadius || Math.abs(o.y - p.y) > 4) continue;
    o.state = 'flying'; o.by = p.id;
    if (end) { o.vx = ux * Q.slipFling * 1.3; o.vz = uz * Q.slipFling * 1.3; o.vy = 6; }
    else { o.vx = p.vx + dx * 6; o.vz = p.vz + dz * 6; o.vy = Math.max(o.vy, 2.5); }
  }
  for (const c of w.crimes) if (c.kind === 'van' && c.after <= 0 && Math.hypot(c.x - p.x, c.z - p.z) < Q.slipRadius) c.speed *= 1 - 1.4 * dt;
  if (caught) { w.moves.push('slip'); if (w.moves.length > 6) w.moves.shift(); w.style = Math.min(100, w.style + 8); }
  if (end) emit(w, 'shock', p.x, p.y + 0.3, p.z, 5);
}
