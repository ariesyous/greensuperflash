import { T } from '../config/tuning';
import { floorAt } from './collision';
import { emit, hurtEnemy, hurtPlayer } from './combat';
import { spawnEnemy } from './enemies/levy';
import { STANDS } from './mainland';
import { range } from './rng';
import { rule } from './surcharge';
import type { Boss, EnemyKind, Player, World } from './types';
import { moreCrew } from './wanted';

const H = T.chief;
const go = (b: Boss, s: Boss['state']) => { b.state = s; b.t = 0; };

type Move = 'rush' | 'coins' | 'stomp' | 'call' | 'rest';
/** What it does on the square, on the terrace and on the roof, over and over. The rest at the end of each list is your chance. */
const MOVES: Move[][] = [['rush', 'coins', 'stomp', 'rest'], ['coins', 'rush', 'stomp', 'call', 'rest'], ['rush', 'coins', 'stomp', 'rush', 'call', 'rest']];

/** Health it will not go below until it has moved up a floor. */
export const chiefFloor = (b: Boss) => (b.rise < 2 ? (b.coreMax * (2 - b.rise)) / 3 : -1);

function crew(w: World, b: Boss, n: number) {
  const s = STANDS[b.rise], kinds: EnemyKind[] = ['attendant', 'booter', 'barrier', 'charger', 'repo'];
  if (w.enemies.filter((e) => e.state !== 'down').length > 7) return;
  for (let k = 0; k < n; k++) spawnEnemy(w, k === 0 && b.rise ? 'collector' : kinds[(k + b.rise) % kinds.length], s.x + range(w, -1, 1) * s.wide * 0.8, s.z + (k % 2 ? 1 : -1) * s.deep * 0.8, -2, s.y + 6).mad = true;
  emit(w, 'backup', b.x, b.y + 6, b.z);
}

/**
 * The Chief Collector runs the whole Levy. Every time it loses a third of its health it jets up to the next floor of
 * headquarters, and you have to follow. It shrugs off half of what hits it, except while it stops to count.
 */
export function stepChief(w: World, b: Boss, near: Player | null, nd: number, dt: number) {
  const s = STANDS[b.rise], late = rule(w, 'overtime') > 0, level = !!near && Math.abs(near.y - b.y) < 6;
  if (b.core <= chiefFloor(b) + 0.01 && b.state !== 'leap' && b.state !== 'intro') {
    b.rise++; b.next = 0; b.again = 0; b.coins = []; b.ring = -1; b.dx = b.x; b.dz = b.z; go(b, 'leap');
    for (const e of w.enemies) if (e.state !== 'down' && e.kind !== 'lieutenant') { e.state = 'down'; e.t = 0; e.vy = 9; }
    w.meter = Math.min(100, w.meter + 35); emit(w, 'leap', b.x, b.y + 4, b.z, b.rise);
    return;
  }
  const face = (rate: number) => { if (!near) return; const want = Math.atan2(near.x - b.x, near.z - b.z); let d = (want - b.angle) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832; b.angle += Math.max(-rate * dt, Math.min(rate * dt, d)); };

  switch (b.state) {
    case 'intro': if (b.t > 2.6) go(b, 'walk'); break;
    case 'leap': {
      const k = Math.min(1, b.t / H.leap), from = STANDS[b.rise - 1];
      b.x = b.dx + (s.x - b.dx) * k; b.z = b.dz + (s.z - b.dz) * k; b.y = from.y + (s.y - from.y) * k + Math.sin(k * Math.PI) * 9;
      if (k >= 1) { b.y = s.y; go(b, 'stomp'); b.ring = H.r; b.ringHit = []; b.echo = false; emit(w, 'stomp', b.x, b.y + 0.3, b.z, T.boss.stompR); crew(w, b, 2 + w.players.length + Math.min(1, moreCrew(w))); }
      return;
    }
    case 'walk': {
      face(3);
      if (near && level && nd > 4.5) { b.x += ((near.x - b.x) / nd) * H.walk * dt; b.z += ((near.z - b.z) / nd) * H.walk * dt; }
      if (b.t < H.pause[b.rise] * (late ? 0.75 : 1)) break;
      const list = MOVES[b.rise], m = list[b.next % list.length]; b.next++;
      if (m === 'rest') { go(b, 'down'); emit(w, 'tired', b.x, b.y + 5, b.z); }
      else if (m === 'stomp' && level) go(b, 'stompWarn');
      else if (m === 'rush' && level && near) { b.again = b.rise === 2 || late ? 1 : 0; b.dx = (near.x - b.x) / (nd || 1); b.dz = (near.z - b.z) / (nd || 1); go(b, 'rushWarn'); }
      else if (m === 'call') { crew(w, b, 2 + w.players.length); b.t = 0; }
      else { // coins, and anything it cannot do to somebody on another floor
        go(b, 'coins'); emit(w, 'throw', b.x, b.y + 5, b.z);
        for (let n = 0; n < H.coins[b.rise] + (late ? 3 : 0); n++) {
          const p = w.players[n % w.players.length], o = n < w.players.length ? 0 : 6.5, x = p.x + p.vx * 0.35 + range(w, -o, o), z = p.z + p.vz * 0.35 + range(w, -o, o);
          b.coins.push({ x, z, y: floorAt(w, x, z, p.y + 0.5), t: H.coinWarn + n * 0.16 });
        }
      }
      break;
    }
    case 'rushWarn': b.angle = Math.atan2(b.dx, b.dz); if (b.t > H.rushWarn) { go(b, 'rush'); emit(w, 'boost', b.x, b.y + 2, b.z, b.angle); } break;
    case 'rush': {
      b.x += b.dx * H.rushSpeed * dt; b.z += b.dz * H.rushSpeed * dt;
      for (const p of w.players) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < H.r + 1 && Math.abs(p.y - b.y) < 3) hurtPlayer(w, p, H.rushDmg, b.dx, b.dz, 26); }
      for (const e of w.enemies) if (e.state !== 'down' && Math.hypot(e.x - b.x, e.z - b.z) < H.r + 1 && Math.abs(e.y - b.y) < 3) hurtEnemy(w, e, 90, b.dx, b.dz, 26);
      const edge = Math.abs(b.x - s.x) >= s.wide || Math.abs(b.z - s.z) >= s.deep;
      if (b.t > H.rushTime || edge) {
        if (edge) emit(w, 'crash', b.x, b.y + 2, b.z, 1);
        if (b.again > 0 && near && level) { b.again--; b.dx = (near.x - b.x) / (nd || 1); b.dz = (near.z - b.z) / (nd || 1); go(b, 'rushWarn'); b.t = H.rushWarn * 0.35; } else go(b, 'walk');
      }
      break;
    }
    case 'coins': if (b.t > 1.4) go(b, 'walk'); break;
    case 'stompWarn': if (b.t > H.stompWarn) { go(b, 'stomp'); b.ring = H.r; b.ringHit = []; b.echo = late || b.rise === 2; emit(w, 'stomp', b.x, b.y + 0.3, b.z, T.boss.stompR); } break;
    case 'stomp': if (b.t > 0.9) go(b, 'walk'); break;
    case 'down': if (b.t > H.rest) go(b, 'walk'); break;
    case 'stagger': go(b, 'walk'); break;
  }
  b.x = Math.max(s.x - s.wide, Math.min(s.x + s.wide, b.x)); b.z = Math.max(s.z - s.deep, Math.min(s.z + s.deep, b.z));
}
