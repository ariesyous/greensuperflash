import { T } from '../../config/tuning';
import { gravity } from '../conditions';
import { floorAt, raycast } from '../collision';
import { aimAt, blast, emit, strike, targets, type Target } from '../combat';
import { smashAlong } from '../grip';
import { cutAlong } from '../rigging';
import { wallAt, wound } from '../ruin';
import { Btn, type Build, type InputFrame, type Player, type Tool, TOOLS, type World } from '../types';
import { lv } from '../upgrades';
import { drive } from './shared';

const P = T.plumbline;

/** Where the pen points: a direction from the hand, and the target it is on, if any. */
interface Sight { x: number; y: number; z: number; d: number; t: Target | null }

/**
 * Follow the player's line of sight out to whatever it meets, then point the pen there.
 * The camera sits behind the hero, so the two lines start apart and cross at the crosshair.
 */
function sight(w: World, p: Player, i: InputFrame): Sight {
  const ox = p.x, oy = p.y + 1.5, oz = p.z, l = i.look;
  const to = (x: number, y: number, z: number, t: Target | null): Sight => {
    const dx = x - ox, dy = y - oy, dz = z - oz, d = Math.hypot(dx, dy, dz) || 1;
    return { x: dx / d, y: dy / d, z: dz / d, d, t };
  };
  if (!l) { // no crosshair: pick someone sensible in front
    const a = aimAt(w, p, P.beamReach);
    return a.t ? to(a.t.x, a.t.y, a.t.z, a.t) : { x: a.x, y: 0, z: a.z, d: P.beamReach, t: null };
  }
  // Skip the stretch between the camera and the hero, so nothing behind them gets in the way.
  const skip = Math.max(0, (ox - l.x) * l.dx + (oy - l.y) * l.dy + (oz - l.z) * l.dz) + 1.2;
  const sx = l.x + l.dx * skip, sy = l.y + l.dy * skip, sz = l.z + l.dz * skip;
  const end = raycast(w, sx, sy, sz, l.dx, l.dy, l.dz, P.aimReach);
  const near = targets(w).map((t) => {
    const s = (t.x - sx) * l.dx + (t.y - sy) * l.dy + (t.z - sz) * l.dz;
    const gap = Math.max(Math.hypot(t.x - sx - l.dx * s, t.z - sz - l.dz * s) - t.r, Math.abs(t.y - sy - l.dy * s) - t.h);
    return { t, s, gap, slack: 0.25 + l.ease * (s + skip) };
  }).filter((q) => q.s > 0 && q.s < end + q.t.r + 3 && q.gap < q.slack)
    .sort((a, b) => Number(!!a.t.soft) - Number(!!b.t.soft) || Math.max(0, a.gap) / a.slack - Math.max(0, b.gap) / b.slack || a.s - b.s);
  for (const { t, s, gap } of near) {
    const c = to(t.x, t.y, t.z, t);
    if (c.d > P.aimReach || raycast(w, ox, oy, oz, c.x, c.y, c.z, c.d) < c.d - t.r - 0.6) continue; // something is in the way
    return gap <= 0 ? to(sx + l.dx * s, sy + l.dy * s, sz + l.dz * s, t) : c;
  }
  return to(sx + l.dx * end, sy + l.dy * end, sz + l.dz * end, null);
}

/** A surveyor who hovers on a sheet of drawn light, rules a cutting line, and drafts giant tools. */
export function stepPlumbline(w: World, p: Player, i: InputFrame, pressed: number, dt: number) {
  p.atkT = Math.max(0, p.atkT - dt);
  if (!p.ground) p.flying = true; // never falls: the sheet holds
  if (p.dodgeT <= 0) {
    const lift = 1 + lv(w, 'table') * 0.18;
    drive(p, i, p.flying ? { max: P.airMax * lift * (p.beam ? 0.7 : 1), accel: P.airAccel, grip: 5.5, brake: 60, friction: 30 } : { ...P, max: P.max * lift * (p.beam ? 0.75 : 1) }, dt);
    if (pressed & Btn.Jump && p.ground) { p.ground = false; p.flying = true; p.vy = 9; emit(w, 'jump', p.x, p.y, p.z); }
    if (p.flying) {
      const want = i.buttons & Btn.Jump ? P.rise : i.buttons & Btn.Down ? -P.sink : 0;
      p.vy += Math.max(-80 * dt, Math.min(80 * dt, want - p.vy));
      if (p.y > P.ceiling && p.vy > 0) p.vy = 0;
    } else p.vy -= gravity(w) * dt;
  }
  if (lv(w, 'plan') && w.comboT > 0 && !w.builds.some((b) => b.kind === 'compass' && b.by === p.id)) place(w, p, 'compass', p.x, p.z, p.facing);

  const aim = sight(w, p, i);
  p.lock = aim.t ? aim.t.id : -1;
  ruledLine(w, p, i, aim, dt);
  if (pressed & Btn.Special && p.spCd <= 0) tool(w, p, aim, !!i.look);
}

/** Hold Attack to fire. The pen runs dry, and landing a drafted tool refills it. */
function ruledLine(w: World, p: Player, i: InputFrame, aim: Sight, dt: number) {
  const on = !!(i.buttons & Btn.Attack) && !p.dry && p.dodgeT <= 0;
  if (!on) {
    p.beam = false;
    p.pen = Math.min(1, p.pen + P.penFill * dt);
    if (p.dry && p.pen >= P.penDry) p.dry = false;
    return;
  }
  p.pen -= P.penUse * dt * (1 - lv(w, 'cartridge') * 0.2);
  if (p.pen <= 0) { p.pen = 0; p.dry = true; p.beam = false; emit(w, 'denied', p.x, p.y + 3, p.z, 0, 'PEN DRY'); return; }
  if (!p.beam) { p.beam = true; emit(w, 'beam', p.x, p.y + 1.4, p.z); p.atkCd = 0; }
  const ox = p.x, oy = p.y + 1.5, oz = p.z, { x: ux, y: uy, z: uz } = aim;
  if (Math.hypot(ux, uz) > 0.05) p.facing = Math.atan2(ux, uz);
  p.atkT = 0.12;
  const wide = P.beamWidth + lv(w, 'bold') * 0.3;
  // Out until something solid, then work out who is standing in the way.
  let end = raycast(w, ox, oy, oz, ux, uy, uz, i.look ? P.aimReach : P.beamReach);
  const line = targets(w).map((t) => ({ t, s: (t.x - ox) * ux + (t.y - oy) * uy + (t.z - oz) * uz }))
    .filter(({ t, s }) => s > 0 && s < end + t.r && Math.hypot(t.x - ox - ux * s, t.z - oz - uz * s) < t.r + wide && Math.abs(t.y - oy - uy * s) < t.h + wide)
    .sort((q, r) => q.s - r.s);
  const pierce = 1 + lv(w, 'bold');
  if (line.length >= pierce) end = Math.min(end, line[pierce - 1].s);
  p.bx = ox + ux * end; p.by = oy + uy * end; p.bz = oz + uz * end;
  if (p.atkCd > 0) return;
  p.atkCd = P.beamEvery;
  const hit = line.slice(0, pierce), dmg = P.beamDmg * (1 + lv(w, 'bold') * 0.15);
  const over = uy < -0.55 ? 0.3 : 1; // from high up, the line comes in over the top of a shield
  for (const { t, s } of hit) prick(w, p, t, dmg * Math.max(0.45, 1 - Math.max(0, s - 10) * 0.028), ux * over, uz * over);
  for (const o of w.props) { // loose things get shoved along the line
    if ((o.state !== 'rest' && o.state !== 'drive') || hit.length) continue;
    const s = (o.x - ox) * ux + (o.y + 0.7 - oy) * uy + (o.z - oz) * uz;
    if (s < 1 || s > end || Math.hypot(o.x - ox - ux * s, o.z - oz - uz * s) > (o.kind === 'car' ? 1.7 : 1) || Math.abs(o.y + 0.7 - oy - uy * s) > 1.4) continue;
    o.state = 'flying'; o.by = p.id; const v = o.kind === 'car' ? 15 : 27; o.vx = ux * v; o.vz = uz * v; o.vy = 7;
    break;
  }
  if (!hit.length) { // nobody there: cut down whatever the Levy left standing, or the wall behind it
    const box = cutAlong(w, p, { x: ox, y: oy, z: oz }, aim, end), s = box >= 0 ? box : smashAlong(w, { x: ox, y: oy, z: oz }, aim, end, 0.4);
    if (s >= 0) { p.bx = ox + ux * s; p.by = oy + uy * s; p.bz = oz + uz * s; }
    else { const b = wallAt(w, p.bx + ux * 0.2, p.by + uy * 0.2, p.bz + uz * 0.2); if (b >= 0) wound(w, b, dmg, 'beam', p, p.bx, p.by, p.bz); }
    return;
  }
  // Prism: the line bends on to more crooks. Kaleidoscope: it reaches everyone in sight.
  const wild = lv(w, 'kaleido') > 0, n = wild ? 7 : lv(w, 'prism'), from = hit[0].t, done = hit.map((h) => h.t.id);
  if (n) for (const t of near(w, from, wild ? 15 : 9).filter((q) => !done.includes(q.id)).slice(0, n)) {
    prick(w, p, t, dmg * (wild ? 0.85 : 0.5), 0, 0);
    emit(w, 'beam', from.x, from.y, from.z, 1, `${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)}`);
  }
}

const near = (w: World, from: Target, r: number) => targets(w).filter((t) => t.id !== from.id && Math.hypot(t.x - from.x, t.y - from.y, t.z - from.z) < r)
  .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));

const prick = (w: World, p: Player, t: Target, dmg: number, x: number, z: number) =>
  strike(w, p, t.x, t.y - 1, t.z, 0.05, dmg, P.beamKb, { x, z }, w.players.length ? targets(w).filter((q) => q.id !== t.id).map((q) => q.id) : null, 0.5, 'beam');

function place(w: World, p: Player, kind: Tool, x: number, z: number, angle: number, hook = -1): Build {
  const big = 1 + lv(w, 'nib') * 0.08;
  const b: Build = { id: w.nextId++, kind, x, z, y: kind === 'crane' ? floorAt(w, x, z, p.y + 6) : p.y, angle, scale: big, over: false, t: 0, life: P.life[kind] * (kind === 'compass' ? 1 + lv(w, 'cartridge') * 0.25 : 1), cd: 0, hp: 99, by: p.id, hook };
  w.builds.push(b);
  return b;
}

/** Each press drafts the next tool: a set square that sweeps, a compass that spins, a crane that drops people. */
function tool(w: World, p: Player, aim: Sight, free: boolean) {
  const kind = TOOLS[p.tool], flat = Math.hypot(aim.x, aim.z);
  // With a crosshair, tools land where it points. Without one, they find someone nearby.
  const a = free ? { x: flat > 0.05 ? aim.x / flat : Math.sin(p.facing), z: flat > 0.05 ? aim.z / flat : Math.cos(p.facing), t: aim.t } : aimAt(w, p, kind === 'crane' ? P.craneReach : 12);
  p.tool = (p.tool + 1) % TOOLS.length;
  p.spCd = P.toolCd * (1 - lv(w, 'cartridge') * 0.18);
  p.facing = Math.atan2(a.x, a.z); p.atkT = 0.3;
  if (kind === 'crane') {
    const far = Math.min(aim.d, P.craneReach + p.y), x = a.t ? a.t.x : p.x + (free ? aim.x * far : a.x * 9), z = a.t ? a.t.z : p.z + (free ? aim.z * far : a.z * 9);
    const e = w.enemies.find((q) => q.id === a.t?.id && q.kind !== 'lieutenant');
    const b = place(w, p, kind, x, z, p.facing, e?.id ?? -1);
    if (free) b.y = floorAt(w, x, z, (a.t ? a.t.y : p.y + 1.5 + aim.y * far) + 0.7);
  } else if (kind === 'square' && free && a.t && aim.d > 6 && aim.d < P.squareReach) { // sweeps the spot you picked out
    const b = place(w, p, kind, a.t.x - a.x * 3.6, a.t.z - a.z * 3.6, p.facing, a.t.id);
    b.y = Math.max(0, a.t.y - 1);
  } else place(w, p, kind, p.x, p.z, p.facing);
  emit(w, 'tool', p.x + a.x * 2, p.y + 1.5, p.z + a.z * 2, 0, kind);
}

const refill = (p: Player, n: number) => { if (n) { p.pen = Math.min(1, p.pen + 0.3 + n * 0.05); p.dry = false; } };

/** Runs a drafted tool. Returns true if this build was one. */
export function stepTool(w: World, b: Build, dt: number): boolean {
  if (b.kind !== 'square' && b.kind !== 'compass' && b.kind !== 'crane') return false;
  const p = w.players.find((q) => q.id === b.by), power = 1 + (p ? lv(w, 'tools') * 0.25 : 0);
  if (!p) { b.t = b.life; return true; }
  if (b.kind === 'compass' || (b.kind === 'square' && b.hook < 0)) { b.x = p.x; b.z = p.z; b.y = p.y; }
  if (b.kind === 'square' && !b.cd && b.t > 0.16) {
    b.cd = 1;
    const x = b.x + Math.sin(b.angle) * 3.6, z = b.z + Math.cos(b.angle) * 3.6;
    refill(p, sweep(w, p, b, x, b.y, z, P.squareR * b.scale, P.squareDmg * power, P.squareKb));
    emit(w, 'shock', x, b.y + 0.4, z, P.squareR);
  }
  if (b.kind === 'compass' && (b.cd -= dt) <= 0) {
    b.cd = P.compassEvery;
    refill(p, sweep(w, p, p, p.x, p.y, p.z, P.compassR * b.scale, P.compassDmg * power, 7) ? 0.1 : 0);
  }
  if (b.kind === 'crane') {
    const e = w.enemies.find((q) => q.id === b.hook), up = b.t < 0.62;
    if (e && up && e.state !== 'down') { // hoisted off the ground
      e.state = 'stun'; e.t = 0; e.mad = true; e.vx = (b.x - e.x) * 6; e.vz = (b.z - e.z) * 6; e.vy = (b.y + 7 - e.y) * 7;
    } else if (!up && !b.cd) {
      b.cd = 1;
      if (e && e.state !== 'down') { e.x = b.x; e.z = b.z; e.y = b.y + 0.2; e.vy = -5; }
      const n = strike(w, p, b.x, b.y, b.z, P.craneR * b.scale, P.craneDmg * power, 20, null, null, 3, 'tool');
      blast(w, null, b.x, b.y, b.z, P.craneR * b.scale, 0.01, 18, 'env');
      refill(p, n);
      emit(w, 'shock', b.x, b.y + 0.3, b.z, P.craneR * b.scale); emit(w, 'crash', b.x, b.y + 0.6, b.z, 0);
    }
  }
  return true;
}

function sweep(w: World, p: Player, from: { x: number; z: number }, x: number, y: number, z: number, r: number, dmg: number, kb: number) {
  const n = strike(w, p, x, y, z, r, dmg, kb, null, null, 3, 'tool');
  for (const o of w.props) {
    if ((o.state !== 'rest' && o.state !== 'drive') || Math.abs(o.y - y) > 3) continue;
    const dx = o.x - from.x, dz = o.z - from.z, d = Math.hypot(dx, dz);
    if (Math.hypot(o.x - x, o.z - z) > r) continue;
    const s = o.kind === 'car' ? 0.7 : 1.3; o.state = 'flying'; o.by = p.id; o.vx = (dx / (d + 0.1)) * kb * s; o.vz = (dz / (d + 0.1)) * kb * s; o.vy = 8;
  }
  return n;
}
