import { T } from '../../config/tuning';
import { aimAt, blast, emit, score, strike } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { drive } from './shared';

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
  const load = p.held >= 0 ? 0.82 : 1;
  if (p.flying) {
    drive(p, i, { max: N.airMax * load, accel: N.airAccel, grip: 5, brake: 60, friction: 26 }, dt);
    const want = i.buttons & Btn.Jump ? N.rise : i.buttons & Btn.Down ? -N.sink : 0;
    p.vy += Math.max(-70 * dt, Math.min(70 * dt, want - p.vy));
    if (p.y > N.ceiling && p.vy > 0) p.vy = 0;
  } else {
    drive(p, i, { ...N, max: N.max * load }, dt);
    p.vy -= T.gravity * dt;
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
  const a = aimAt(w, p, p.held >= 0 ? 32 : N.punchRange + 2);
  p.facing = Math.atan2(a.x, a.z);
  p.atkCd = N.punchCd; p.atkT = 0.2;

  if (p.held >= 0) {
    const vx = a.x * N.throwSpeed, vz = a.z * N.throwSpeed;
    const vy = a.t ? Math.max(-24, Math.min(16, ((a.t.y - (p.y + 2.9)) * N.throwSpeed) / Math.max(4, a.d) + (0.5 * T.gravity * a.d) / N.throwSpeed)) : 4;
    const o = w.props.find((q) => q.id === p.held);
    if (o) { o.state = 'flying'; o.by = p.id; o.vx = vx; o.vz = vz; o.vy = vy; }
    const e = w.enemies.find((q) => q.id === p.held);
    if (e) { e.state = 'flung'; e.t = 0; e.vx = vx; e.vz = vz; e.vy = vy; }
    p.held = -1;
    emit(w, 'throw', p.x, p.y + 2, p.z);
    return;
  }

  const foe = a.t && a.d <= N.punchRange + a.t.r;
  // A dazed crook in reach gets picked up; otherwise punch; otherwise grab a nearby object.
  const dazed = w.enemies.find((e) => e.state === 'stun' && e.kind !== 'bruiser' && p.chain === 2 && Math.hypot(e.x - p.x, e.z - p.z) < 3.4 && Math.abs(e.y - p.y) < 3);
  if (dazed) {
    dazed.state = 'held'; p.held = dazed.id; p.chain = 0;
    emit(w, 'grab', p.x, p.y + 2, p.z);
    return;
  }
  if (!foe) {
    let best = null, bd = 4.4;
    for (const o of w.props) {
      if (o.state !== 'rest') continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z) - (o.kind === 'car' ? 1 : 0);
      if (d < bd && Math.abs(o.y - p.y) < 3) { bd = d; best = o; }
    }
    if (best) {
      best.state = 'held'; p.held = best.id;
      emit(w, 'grab', p.x, p.y + 2, p.z);
      return;
    }
  }
  p.chain = p.chainT > 0 ? (p.chain + 1) % 3 : 0;
  p.chainT = 0.9;
  if (p.ground) { p.vx = a.x * 9; p.vz = a.z * 9; }
  const n = strike(w, p, p.x + a.x * 1.8, p.y, p.z + a.z * 1.8, N.punchRange - 1.4, N.punchDmg, N.punchKb * 0.55, { x: a.x, z: a.z }, null, 3.2);
  if (!n) emit(w, 'swing', p.x + a.x * 2, p.y + 1.2, p.z + a.z * 2);
}

export function slamLand(w: World, p: Player) {
  const h = Math.max(0, p.slamY - p.y);
  const r = N.slamRadius + Math.min(6, h * 0.28);
  blast(w, p, p.x, p.y, p.z, r, N.slamDmg + Math.min(45, h * 1.8), 20);
  score(w, 10);
  p.slam = 0; p.vy = 0;
  emit(w, 'shock', p.x, p.y + 0.3, p.z, r);
}

