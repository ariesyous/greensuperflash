import { T } from '../config/tuning';
import { PLAZA } from './city';
import { emit, hurtEnemy, hurtPlayer } from './combat';
import { spawnEnemy } from './enemies/levy';
import { nextRandom, range } from './rng';
import { layMine } from './mines';
import { rule } from './surcharge';
import type { Boss, Player, World } from './types';
import { isOpenCore } from './weak';

const I = T.impounder;
const go = (b: Boss, s: Boss['state']) => { b.state = s; b.t = 0; };

/**
 * The Impounder: a car crusher that grew legs. It scuttles, spits squashed cars and drags people in with its magnet.
 * Break all four legs and it drops, with its engine open to anyone for a few seconds. Then it gets up on weaker ones.
 */
export function stepImpounder(w: World, b: Boss, near: Player | null, nd: number, dt: number) {
  const hurtNear = (x: number, z: number, r: number, dmg: number, kb: number) => { for (const p of w.players) { const d = Math.hypot(p.x - x, p.z - z); if (d < r && p.y < 3.4) hurtPlayer(w, p, dmg, (p.x - x) / (d + 0.1), (p.z - z) / (d + 0.1), kb); } };
  if (isOpenCore(b) && b.state !== 'down' && b.state !== 'dead') { go(b, 'down'); b.coins = []; b.ring = -1; emit(w, 'shock', b.x, 0.3, b.z, 9); }
  const late = rule(w, 'overtime') > 0, wild = late || b.core < b.coreMax * 0.5;

  switch (b.state) {
    case 'intro': if (b.t > 2.6) go(b, 'walk'); break;
    case 'walk':
      if (near) {
        const want = Math.atan2(near.x - b.x, near.z - b.z); let d = (want - b.angle) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832;
        b.angle += Math.max(-1.5 * dt, Math.min(1.5 * dt, d));
        if (nd > 9) { b.x += ((near.x - b.x) / nd) * I.walk * dt; b.z += ((near.z - b.z) / nd) * I.walk * dt; }
      }
      if (b.t > (wild ? 1 : 1.6)) {
        const a = b.next; b.next = (b.next + 1 + (nextRandom(w) < 0.3 ? 1 : 0)) % 3;
        if (a === 0 && near) { b.dx = (near.x - b.x) / (nd || 1); b.dz = (near.z - b.z) / (nd || 1); go(b, 'rushWarn'); }
        else if (a === 1) {
          go(b, 'coins'); emit(w, 'throw', b.x, 6, b.z);
          for (let n = 0; n < (wild ? 6 : 4); n++) { const p = w.players[n % w.players.length], s = n < w.players.length ? 0 : 7; b.coins.push({ x: p.x + p.vx * 0.4 + range(w, -s, s), z: p.z + p.vz * 0.4 + range(w, -s, s), t: I.spitWarn + n * 0.24 }); }
        } else { go(b, 'pull'); emit(w, 'surge', b.x, 5, b.z); }
      }
      break;
    case 'rushWarn': b.angle = Math.atan2(b.dx, b.dz); if (b.t > I.rushWarn) { go(b, 'rush'); emit(w, 'boost', b.x, 2, b.z, b.angle); } break;
    case 'rush':
      b.x += b.dx * I.rushSpeed * dt; b.z += b.dz * I.rushSpeed * dt;
      hurtNear(b.x + b.dx * 2, b.z + b.dz * 2, I.r + 1, I.rushDmg, 30);
      for (const e of w.enemies) if (e.state !== 'down' && Math.hypot(e.x - b.x, e.z - b.z) < I.r + 1) hurtEnemy(w, e, 90, b.dx, b.dz, 26);
      if (b.t > I.rushTime) {
        if (late) for (let n = 0; n < 3; n++) layMine(w, b.x + b.dz * (n - 1) * 5, b.z - b.dx * (n - 1) * 5); // overtime: it drops cones as it goes
        // Now and then it cannot stop itself coming straight back.
        if (wild && near && b.again < 1) { b.again++; b.dx = (near.x - b.x) / (nd || 1); b.dz = (near.z - b.z) / (nd || 1); go(b, 'rushWarn'); b.t = I.rushWarn * 0.4; } else { b.again = 0; go(b, 'walk'); }
      }
      break;
    case 'coins': if (b.t > 1.5) go(b, 'walk'); break;
    case 'pull':
      for (const p of w.players) { // run, dodge or fly away from the magnet
        const d = Math.hypot(p.x - b.x, p.z - b.z); if (p.ko > 0 || p.rider >= 0 || d > I.pullR || d < 2) continue;
        const f = I.pull * (p.y > 4 ? 0.55 : 1) * (p.hero === 'freight' ? 0.3 : 1) * dt; p.x -= ((p.x - b.x) / d) * f; p.z -= ((p.z - b.z) / d) * f;
      }
      if (b.t > I.pullTime) { go(b, 'stomp'); b.ring = I.r; b.ringHit = []; b.echo = late; hurtNear(b.x, b.z, I.r + 2.6, I.clampDmg, 24); emit(w, 'stomp', b.x, 0.3, b.z, T.boss.stompR); }
      break;
    case 'stomp': if (b.t > 0.9) go(b, 'walk'); break;
    case 'stagger':
      if (b.t > 1.2) go(b, 'walk');
      break;
    case 'down':
      if (b.t > I.downTime) { // up again, on legs that have been patched rather than mended
        b.rise++; const hp = b.tankMax * Math.max(0.3, 1 - b.rise * 0.3); b.tanks = [hp, hp, hp, hp]; go(b, 'walk');
        emit(w, 'backup', b.x, 5, b.z);
        for (let n = 0; n < 4; n++) { const a = n * 1.57 + 0.7; spawnEnemy(w, n === 0 ? 'coner' : n === 1 ? 'repo' : 'attendant', PLAZA.x + Math.sin(a) * 15, PLAZA.z + Math.cos(a) * 15, -2); }
      }
      break;
  }
  const lx = b.x - PLAZA.x, lz = b.z - PLAZA.z, l = Math.hypot(lx, lz);
  if (l > I.leash) { b.x = PLAZA.x + (lx / l) * I.leash; b.z = PLAZA.z + (lz / l) * I.leash; if (b.state === 'rush' && b.t > 0.25) { b.t = I.rushTime + 1; emit(w, 'crash', b.x, 2, b.z, 1); } }
}
