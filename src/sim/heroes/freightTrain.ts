import { T } from '../../config/tuning';
import { gravity } from '../conditions';
import { aimAt, blast, emit, strike } from '../combat';
import { Btn, type InputFrame, type Player, type World } from '../types';
import { lv } from '../upgrades';
import { drive, speedOf } from './shared';

const F = T.freight;

/** `steer` moves the body and `gun` attacks. In solo play they are the same input. */
export function stepFreight(w: World, p: Player, steer: InputFrame, gun: InputFrame, steerPressed: number, gunPressed: number, dt: number) {
  if (p.atkT > 0) {
    p.atkT -= dt;
    p.vx = Math.sin(p.facing) * F.boost; p.vz = Math.cos(p.facing) * F.boost;
  } else drive(p, steer, p.ground ? F : { ...F, grip: 1.4, friction: 4 }, dt, 60, 14);
  p.vy -= gravity(w) * dt;
  if (steerPressed & Btn.Jump && p.ground) {
    p.vy = F.jump; p.ground = false;
    emit(w, 'jump', p.x, p.y, p.z);
  }

  if (gunPressed & Btn.Attack && p.atkCd <= 0) {
    p.aimX = gun.ax; p.aimZ = gun.az;
    const a = aimAt(w, p, 16);
    p.facing = Math.atan2(a.x, a.z);
    p.atkT = F.boostTime; p.atkCd = F.boostCd; p.hits = [];
    emit(w, 'boost', p.x, p.y + 1, p.z, p.facing);
  }

  const s = speedOf(p);
  if (lv(w, 'coal') && p.ground && s > 12 && w.tick % 5 === 0) w.zones.push({ x: p.x, y: p.y, z: p.z, r: 2.4, t: 0, life: 2, dmg: 8 + lv(w, 'coal') * 6 });
  p.ramT -= dt;
  if (p.ramT <= 0) { p.hits = []; p.ramT = 0.45; }
  if (s > 9) {
    const d = { x: p.vx / s, z: p.vz / s };
    const before = p.hits.length;
    strike(w, p, p.x + d.x, p.y, p.z + d.z, 2.2, F.ramDmg + s * F.ramSpeedDmg, F.ramKb, d, p.hits, 3, 'ram');
    const big = p.hits.slice(before).some((id) => w.boss && Math.floor(id / 1000) === w.boss.id);
    if (big) { p.vx = -d.x * 20; p.vz = -d.z * 20; p.vy = 9; p.ground = false; p.atkT = 0; }
    for (const o of w.props) {
      if ((o.state !== 'rest' && o.state !== 'drive') || Math.hypot(o.x - p.x, o.z - p.z) > 2.9 || Math.abs(o.y - p.y) > 2.5) continue;
      o.state = 'flying'; o.by = p.id;
      o.vx = p.vx * 1.25; o.vz = p.vz * 1.25; o.vy = 9;
      emit(w, 'crash', o.x, o.y + 1, o.z);
    }
  }

  if (gunPressed & Btn.Special && p.spCd <= 0) {
    p.spCd = F.stopCd;
    const r = F.stopRadius + s * 0.2;
    blast(w, p, p.x, p.y, p.z, r, F.stopDmg + s * 1.6, 28, 'ram');
    p.vx *= 0.05; p.vz *= 0.05; p.atkT = 0;
    emit(w, 'shock', p.x, p.y + 0.3, p.z, r);
  }
}
