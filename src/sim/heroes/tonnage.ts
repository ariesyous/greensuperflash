import { T } from '../../config/tuning';
import { gravity } from '../conditions';
import { aimAt, blast, emit, score, strike } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { stunt } from '../stunts';
import { lv } from '../upgrades';
import { drive, speedOf } from './shared';

const N = T.tonnage;

export function dropHeld(w: World, p: Player) {
  if (p.held < 0) return;
  const o = w.props.find((q) => q.id === p.held);
  if (o) { o.state = 'flying'; o.by = p.id; o.vx = p.vx; o.vz = p.vz; o.vy = 2; }
  const e = w.enemies.find((q) => q.id === p.held);
  if (e && e.state === 'held') { e.state = 'stun'; e.t = 0; }
  p.held = -1;
}

export function stepTonnage(w: World, p: Player, i: InputFrame, pressed: number, dt: number) {
  if (p.slam === 1) {
    p.vx *= 0.9; p.vz *= 0.9; p.vy = -N.slamSpeed;
    return; // landing is handled once the floor is known, see land()
  }
  if (p.move === 'charge' && p.atkT > 0) { // airborne tackle
    const d = { x: Math.sin(p.facing), z: Math.cos(p.facing) };
    if (strike(w, p, p.x + d.x, p.y, p.z + d.z, 2.4, N.chargeDmg + lv(w, 'feather') * 10, 22, d, p.hits, 3, 'charge')) p.vy = Math.max(p.vy, 0);
    return;
  }
  if (p.dodgeT > 0) { if (!p.flying) p.vy -= gravity(w) * dt; return; }
  const load = (p.held >= 0 ? 0.82 : 1) * (1 + lv(w, 'feather') * 0.15);
  if (p.flying) {
    drive(p, i, { max: N.airMax * load, accel: N.airAccel, grip: 5, brake: 60, friction: 26 }, dt);
    const want = i.buttons & Btn.Jump ? N.rise : i.buttons & Btn.Down ? -N.sink : 0;
    p.vy += Math.max(-70 * dt, Math.min(70 * dt, want - p.vy));
    if (p.y > N.ceiling && p.vy > 0) p.vy = 0;
  } else {
    drive(p, i, { ...N, max: N.max * load }, dt);
    p.vy -= gravity(w) * dt;
    if (pressed & Btn.Jump) {
      if (p.ground) { p.vy = N.jump; p.ground = false; } else p.flying = true;
      emit(w, 'jump', p.x, p.y, p.z);
    } else if (i.buttons & Btn.Jump && !p.ground && p.vy < 6) p.flying = true;
  }
  if (p.slam === 2 && p.vy <= 1) { p.slam = 1; p.slamY = p.y; p.flying = false; }

  if (pressed & Btn.Special && p.spCd <= 0 && p.slam === 0) {
    p.spCd = N.slamCd;
    dropHeld(w, p);
    if (p.ground) { p.slam = 2; p.vy = 17; p.ground = false; } else { p.slam = 1; p.slamY = p.y; }
    p.flying = false;
    emit(w, 'slam', p.x, p.y, p.z);
  }

  if (pressed & Btn.Attack && p.atkCd <= 0) attack(w, p);
  if (p.held >= 0) {
    const o = w.props.find((q) => q.id === p.held) ?? w.enemies.find((q) => q.id === p.held && q.state === 'held');
    if (o) { o.x = p.x; o.z = p.z; o.y = p.y + 2.9; o.vx = o.vy = o.vz = 0; } else p.held = -1;
  }
}

function attack(w: World, p: Player) {
  const a = aimAt(w, p, p.held >= 0 ? 38 : p.flying && speedOf(p) > 8 ? 16 : N.punchRange + 2);
  p.move = 'punch';
  p.facing = Math.atan2(a.x, a.z);
  p.atkCd = N.punchCd; p.atkT = 0.2;

  if (p.held >= 0) {
    const vx = a.x * N.throwSpeed, vz = a.z * N.throwSpeed;
    const vy = a.t ? Math.max(-24, Math.min(16, ((a.t.y - (p.y + 2.9)) * N.throwSpeed) / Math.max(4, a.d) + (0.5 * gravity(w) * a.d) / N.throwSpeed)) : 4;
    const o = w.props.find((q) => q.id === p.held);
    if (o) { o.state = 'flying'; o.by = p.id; o.vx = vx; o.vz = vz; o.vy = vy; o.bounce = lv(w, 'wreck') ? 5 : 0; }
    const e = w.enemies.find((q) => q.id === p.held);
    if (e) { e.state = 'flung'; e.t = 0; e.vx = vx; e.vz = vz; e.vy = vy; }
    p.held = -1;
    emit(w, 'throw', p.x, p.y + 2, p.z);
    if (lv(w, 'magnet')) {
      const next = w.props.filter((q) => q.id !== o?.id && (q.state === 'rest' || q.state === 'drive') && Math.hypot(q.x - p.x, q.z - p.z) < 15 && Math.abs(q.y - p.y) < 10).sort((s, t) => Math.hypot(s.x - p.x, s.z - p.z) - Math.hypot(t.x - p.x, t.z - p.z))[0];
      if (next) { next.state = 'held'; next.route = 0; p.held = next.id; }
    }
    return;
  }

  // On the wing, attacking is a tackle that carries you to the target.
  if (p.flying && speedOf(p) > 8 && (!a.t || a.d > N.punchRange)) {
    p.move = 'charge'; p.atkT = a.t ? Math.max(0.12, Math.min(0.42, (a.d + 1) / N.chargeSpeed)) : 0.3; p.atkCd = 0.55; p.hits = [];
    p.vx = a.x * N.chargeSpeed; p.vz = a.z * N.chargeSpeed; p.vy = a.t ? Math.max(-30, Math.min(30, (a.t.y - 1 - p.y) / p.atkT)) : 0;
    emit(w, 'boost', p.x, p.y + 1, p.z, p.facing);
    return;
  }

  const foe = a.t && a.d <= N.punchRange + a.t.r;
  // A dazed crook in reach gets picked up; otherwise punch; otherwise grab a nearby object.
  const dazed = w.enemies.find((e) => e.state === 'stun' && e.kind !== 'bruiser' && e.kind !== 'charger' && p.chain === 2 && Math.hypot(e.x - p.x, e.z - p.z) < 3.4 && Math.abs(e.y - p.y) < 3);
  if (dazed) {
    dazed.state = 'held'; p.held = dazed.id; p.chain = 0;
    emit(w, 'grab', p.x, p.y + 2, p.z);
    return;
  }
  if (!foe) {
    let best = null, bd = 4.4;
    for (const o of w.props) {
      if (o.state !== 'rest' && o.state !== 'drive') continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z) - (o.kind === 'car' ? 1 : 0);
      if (d < bd && Math.abs(o.y - p.y) < 3) { bd = d; best = o; }
    }
    if (best) {
      best.state = 'held'; best.route = 0; p.held = best.id;
      emit(w, 'grab', p.x, p.y + 2, p.z);
      return;
    }
  }
  p.chain = p.chainT > 0 ? (p.chain + 1) % 3 : 0;
  p.chainT = 0.9;
  if (p.ground) { p.vx = a.x * 9; p.vz = a.z * 9; }
  const n = strike(w, p, p.x + a.x * 1.8, p.y, p.z + a.z * 1.8, N.punchRange - 1.4, N.punchDmg * (p.chain === 2 ? 1.5 : 1), N.punchKb * (p.chain === 2 ? 1.1 : 0.55), { x: a.x, z: a.z }, null, 3.2, p.focus > 0 ? 'counter' : 'punch');
  if (p.chain === 2 && lv(w, 'longarm')) {
    const y = p.y + 1.4;
    w.shots.push({ id: w.nextId++, kind: 'wave', x: p.x + a.x * 2, y, z: p.z + a.z * 2, px: p.x, py: y, pz: p.z, vx: a.x * 34, vy: 0, vz: a.z * 34, dmg: 14 + lv(w, 'longarm') * 9, t: 0, by: p.id });
  }
  if (!n) emit(w, 'swing', p.x + a.x * 2, p.y + 1.2, p.z + a.z * 2);
}

export function slamLand(w: World, p: Player) {
  const h = Math.max(0, p.slamY - p.y);
  const r = N.slamRadius + Math.min(6, h * 0.28);
  const was = w.combo;
  blast(w, p, p.x, p.y, p.z, r, N.slamDmg + Math.min(50, h * 1.9), 20, 'slam');
  if (h > 20 && w.combo > was) stunt(w, 'dive', p);
  if (lv(w, 'seismic')) { p.echoT = 0.4; p.echoR = r * 1.35; }
  if (lv(w, 'meteor') && h > 6) for (let n = 0; n < 6; n++) { // the sky comes down with you
    const e = w.enemies.filter((q) => q.state !== 'down' && Math.hypot(q.x - p.x, q.z - p.z) < 24)[n], a = n * 1.047 + p.facing, x = e ? e.x : p.x + Math.sin(a) * 8, z = e ? e.z : p.z + Math.cos(a) * 8, y = p.y + 22 + n * 5;
    w.shots.push({ id: w.nextId++, kind: 'meteor', x, y, z, px: x, py: y, pz: z, vx: 0, vy: -40, vz: 0, dmg: 36, t: 0, by: p.id });
  }
  score(w, 10);
  p.slam = 0; p.vy = 0;
  emit(w, 'shock', p.x, p.y + 0.3, p.z, r);
}

