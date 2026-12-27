import { T } from '../../config/tuning';
import { gravity } from '../conditions';
import { aimAt, blast, emit, score, strike } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { stunt } from '../stunts';
import { lv } from '../upgrades';
import { facade } from '../ruin';
import { drive, heading, speedOf, swing, winding } from './shared';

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
  if (pressed & Btn.Special && p.spCd <= 0 && p.slam === 0) {
    p.spCd = N.slamCd; p.atkT = 0; p.pow = -1;
    dropHeld(w, p);
    if (p.ground) { p.slam = 2; p.vy = 17; p.ground = false; } else { p.slam = 1; p.slamY = p.y; }
    p.flying = false;
    emit(w, 'slam', p.x, p.y, p.z);
  }
  if (p.atkT > 0 && p.held < 0 && p.move !== 'throw' && p.slam === 0) { swing(w, p, i, pressed, dt); blow(w, p); return; }
  if (p.pow >= 0 && p.move === 'heavy') { // the end of a heavy blow shakes the street
    emit(w, 'shock', p.x, p.y + 0.3, p.z, 4 + p.pow * 3); strike(w, p, p.x, p.y, p.z, 4 + p.pow * 1.5, 14 + p.pow * 14, 18, null, p.hits, 3, 'heavy');
    p.vx *= 0.35; p.vz *= 0.35; p.vy *= 0.3;
  }
  p.pow = -1;
  if (p.dodgeT > 0) { if (!p.flying) p.vy -= gravity(w) * dt; return; }
  const load = (p.held >= 0 ? 0.82 : winding(p) && p.ground ? 0.55 : 1) * (1 + lv(w, 'feather') * 0.15);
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

  const ask = swing(w, p, i, pressed, dt);
  if (ask === 'light') attack(w, p);
  else if (ask === 'heavy') haymaker(w, p, i);
  else if (winding(p) && p.held < 0) { // hold on next to someone who is dazed, and you get hold of them
    const e = w.enemies.find((q) => q.state === 'stun' && q.kind !== 'bruiser' && q.kind !== 'charger' && q.kind !== 'lieutenant' && Math.hypot(q.x - p.x, q.z - p.z) < 3.6 && Math.abs(q.y - p.y) < 3);
    if (e) { e.state = 'held'; p.held = e.id; p.chain = 0; emit(w, 'grab', p.x, p.y + 2, p.z); }
  }
  if (p.held >= 0) {
    const o = w.props.find((q) => q.id === p.held) ?? w.enemies.find((q) => q.id === p.held && q.state === 'held');
    if (o) { o.x = p.x; o.z = p.z; o.y = p.y + 2.9; o.vx = o.vy = o.vz = 0; } else p.held = -1;
  }
}

/** One step of a punch, a tackle or a heavy blow. Each of them carries you into whoever it is aimed at. */
function blow(w: World, p: Player) {
  const d = { x: Math.sin(p.facing), z: Math.cos(p.facing) }, fresh = !p.hits.some((h) => h >= 0);
  if (p.move === 'charge') { // airborne tackle
    if (strike(w, p, p.x + d.x, p.y, p.z + d.z, 2.4, N.chargeDmg + lv(w, 'feather') * 10, 22, d, p.hits, 3, 'charge')) p.vy = Math.max(p.vy, 0);
    return;
  }
  if (p.pow >= 0) {
    p.vx = d.x * p.wallSpeed; p.vz = d.z * p.wallSpeed; p.vy = p.climb; // straight through, walls included
    if (strike(w, p, p.x + d.x * 1.6, p.y, p.z + d.z * 1.6, N.heavyR, N.heavyDmg + N.heavyMore * p.pow, N.heavyKb, d, p.hits, 3.4, 'heavy') && fresh) emit(w, 'finish', p.x + d.x * 2.4, p.y + 1.4, p.z + d.z * 2.4, 1 + p.pow);
    return;
  }
  const last = p.chain === 2, n = strike(w, p, p.x + d.x * 1.6, p.y, p.z + d.z * 1.6, last ? 3 : N.punchRange - 1.4, N.punchDmg * (last ? N.finish : 1), last ? N.finishKb : N.punchKb, d, p.hits, 3.2, p.move);
  if (!n) return;
  if (fresh) { p.vx *= 0.25; p.vz *= 0.25; p.atkT = Math.min(p.atkT, 0.05); if (last) emit(w, 'finish', p.x + d.x * 2, p.y + 1.4, p.z + d.z * 2, 1); } // it lands: everything stops for a moment
}

function throwHeld(w: World, p: Player, a: ReturnType<typeof aimAt>, hard: number) {
  const v = N.throwSpeed * hard, vx = a.x * v, vz = a.z * v;
  const vy = a.t ? Math.max(-24, Math.min(16, ((a.t.y - (p.y + 2.9)) * v) / Math.max(4, a.d) + (0.5 * gravity(w) * a.d) / v)) : 4;
  const o = w.props.find((q) => q.id === p.held);
  if (o) { o.state = 'flying'; o.by = p.id; o.vx = vx; o.vz = vz; o.vy = vy; o.bounce = lv(w, 'wreck') ? 5 : 0; }
  const e = w.enemies.find((q) => q.id === p.held);
  if (e) { e.state = 'flung'; e.t = 0; e.vx = vx; e.vz = vz; e.vy = vy; }
  p.held = -1; p.move = 'throw'; p.atkT = 0.2;
  emit(w, 'throw', p.x, p.y + 2, p.z);
  if (lv(w, 'magnet')) {
    const next = w.props.filter((q) => q.id !== o?.id && (q.state === 'rest' || q.state === 'drive') && Math.hypot(q.x - p.x, q.z - p.z) < 15 && Math.abs(q.y - p.y) < 10).sort((s, t) => Math.hypot(s.x - p.x, s.z - p.z) - Math.hypot(t.x - p.x, t.z - p.z))[0];
    if (next) { next.state = 'held'; next.route = 0; p.held = next.id; }
  }
}

function attack(w: World, p: Player) {
  const fast = p.flying && speedOf(p) > 8, a = aimAt(w, p, p.held >= 0 ? 38 : fast ? 17 : N.lunge + 1);
  p.facing = Math.atan2(a.x, a.z); p.pow = -1; p.mark = a.t?.id ?? -1; p.hits = [];
  p.atkCd = N.punchCd;
  if (p.held >= 0) { throwHeld(w, p, a, 1); return; }

  // On the wing, attacking is a tackle that carries you to the target.
  if (fast && (!a.t || a.d > N.punchRange)) {
    p.move = 'charge'; p.atkT = a.t ? Math.max(0.12, Math.min(0.42, (a.d + 1) / N.chargeSpeed)) : 0.3; p.atkCd = N.chargeCd;
    p.vx = a.x * N.chargeSpeed; p.vz = a.z * N.chargeSpeed; p.vy = a.t ? Math.max(-30, Math.min(30, (a.t.y - 1 - p.y) / p.atkT)) : 0;
    emit(w, 'boost', p.x, p.y + 1, p.z, p.facing);
    return;
  }

  // Nobody to hit: grab something to throw, unless there is a wall right there to punch.
  const wall = a.t ? null : facade(w, p, a.x, a.z, 3.4);
  if (!a.t) {
    let best = null, bd = wall ? Math.min(3, wall.d + 0.8) : 4.4;
    for (const o of w.props) {
      if (o.state !== 'rest' && o.state !== 'drive') continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z) - (o.kind === 'car' ? 1 : 0);
      if (d < bd && Math.abs(o.y - p.y) < 3) { bd = d; best = o; }
    }
    if (best) {
      best.state = 'held'; best.route = 0; p.held = best.id; p.move = 'throw'; p.atkT = 0.12;
      emit(w, 'grab', p.x, p.y + 2, p.z);
      return;
    }
  }
  // Left, right, and one that sends them across the street.
  p.chain = p.chainT > 0 ? (p.chain + 1) % 3 : 0; p.chainT = T.attack.link + 0.15;
  p.move = p.focus > 0 ? 'counter' : p.chain === 2 ? 'heavy' : 'punch';
  if (p.chain === 2) p.atkCd = N.finishCd;
  const far = a.t ? Math.max(0, a.d - 1.5 - a.t.r * 0.5) : wall ? Math.max(0, wall.d - 1.2) : 1.4;
  p.atkT = Math.max(0.09, Math.min(0.26, far / N.lungeSpeed + 0.05));
  p.vx = (a.x * far) / p.atkT; p.vz = (a.z * far) / p.atkT;
  if (p.flying) p.vy = a.t ? Math.max(-26, Math.min(26, (a.t.y - 1 - p.y) / p.atkT)) : 0;
  if (p.chain === 2 && lv(w, 'longarm')) {
    const y = p.y + 1.4;
    w.shots.push({ id: w.nextId++, kind: 'wave', x: p.x + a.x * 2, y, z: p.z + a.z * 2, px: p.x, py: y, pz: p.z, vx: a.x * 34, vy: 0, vz: a.z * 34, dmg: 14 + lv(w, 'longarm') * 9, t: 0, by: p.id });
  }
  emit(w, 'swing', p.x + a.x * 2, p.y + 1.2, p.z + a.z * 2);
}

/** The wound-up one. On foot it clears the street ahead. In the air it is a dive at whatever you are looking at. */
function haymaker(w: World, p: Player, i: InputFrame) {
  const a = aimAt(w, p, p.held >= 0 ? 44 : p.ground ? 13 : 24);
  if (p.held >= 0) { p.facing = Math.atan2(a.x, a.z); p.atkCd = N.punchCd; throwHeld(w, p, a, 1.25 + p.pow * 0.25); p.pow = -1; return; }
  const h = heading(p, i, a), v = N.heavySpeed * (0.7 + p.pow * 0.3);
  if (Math.hypot(h.x, h.z) > 0.05) p.facing = Math.atan2(h.x, h.z);
  p.move = 'heavy'; p.chain = 0; p.chainT = 0; p.mark = a.t?.id ?? -1; p.hits = [];
  p.atkT = Math.max(p.ground ? 0.14 + p.pow * 0.08 : 0.24 + p.pow * 0.24, a.t ? Math.min(0.4, a.d / v) : 0); p.atkCd = p.atkT + 0.28;
  p.wallSpeed = Math.hypot(h.x, h.z) * v; p.climb = h.y * v; if (p.climb > 1) p.ground = false;
  emit(w, 'boost', p.x, p.y + 1, p.z, p.facing);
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

