import { T } from '../config/tuning';
import { PLAZA } from './city';
import { emit, hurtPlayer, score } from './combat';
import { spawnEnemy } from './enemies/levy';
import { nextRandom, range } from './rng';
import type { Boss, World } from './types';

const B = T.boss;

export function startBoss(w: World) {
  w.phase = 'boss'; w.crimes = []; w.civs = []; w.trial = null;
  w.enemies = w.enemies.filter((e) => e.state === 'down');
  const ups = Object.values(w.up).reduce((a, b) => a + b, 0), k = (1 + ups * 0.05) * (1 + w.heat * 0.3), tank = B.tankHp * k;
  w.boss = {
    id: w.nextId++, x: PLAZA.x, z: PLAZA.z, px: PLAZA.x, pz: PLAZA.z, angle: Math.PI, tanks: [tank, tank, tank], tankMax: tank, coreMax: B.coreHp * k,
    core: B.coreHp * k, hurt: 0, state: 'intro', t: 0, next: 0, arm: 0, ring: -1, ringHit: [], coins: [],
  };
  emit(w, 'bossStart', PLAZA.x, 6, PLAZA.z);
}

const go = (b: Boss, s: Boss['state']) => { b.state = s; b.t = 0; };

export function stepBoss(w: World, dt: number) {
  const b = w.boss;
  if (!b) return;
  b.t += dt; b.hurt -= dt;
  const open = b.tanks.every((t) => t <= 0);

  // Falling coins and the stomp ring keep going whatever the machine does next.
  for (const c of b.coins) {
    c.t -= dt;
    if (c.t > 0) continue;
    emit(w, 'coin', c.x, 0.5, c.z);
    for (const p of w.players) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < B.coinR + 0.4 && p.y < 3) hurtPlayer(w, p, B.coinDmg, (p.x - c.x) / (d + 0.1), (p.z - c.z) / (d + 0.1), 10);
    }
  }
  b.coins = b.coins.filter((c) => c.t > 0);
  if (b.ring >= 0) {
    b.ring += B.stompSpeed * dt;
    for (const p of w.players) {
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (Math.abs(d - b.ring) < 1 && p.y < 0.9 && !b.ringHit.includes(p.id)) {
        b.ringHit.push(p.id);
        hurtPlayer(w, p, B.stompDmg, (p.x - b.x) / (d + 0.1), (p.z - b.z) / (d + 0.1), 14);
      }
    }
    if (b.ring > B.stompR) b.ring = -1;
  }

  if (b.state === 'dead') {
    if (b.t > 4 && w.phase !== 'won') w.phase = 'won';
    return;
  }
  if (open && b.core <= 0) {
    go(b, 'dead'); b.core = 0; b.coins = []; b.ring = -1;
    score(w, 5000);
    for (const e of w.enemies) if (e.state !== 'down') { e.state = 'down'; e.t = 0; e.vy = 10; }
    emit(w, 'bossDead', b.x, 4, b.z);
    return;
  }

  let near = null, nd = Infinity;
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0) continue;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < nd) { nd = d; near = p; }
  }
  if (near && nd < B.r + 0.7 && near.y < 9 && near.hero !== 'freight') { // solid body
    const ux = (near.x - b.x) / (nd + 0.01), uz = (near.z - b.z) / (nd + 0.01);
    near.x = b.x + ux * (B.r + 0.7); near.z = b.z + uz * (B.r + 0.7);
  }

  // Drafted light does not survive being stepped on.
  if (b.state !== 'intro') for (const q of w.builds) if (q.kind !== 'hammer' && Math.hypot(q.x - b.x, q.z - b.z) < B.r + 1.5) q.hp = 0;

  switch (b.state) {
    case 'intro': if (b.t > 2.6) go(b, 'walk'); break;
    case 'walk': {
      if (near) {
        const dx = near.x - b.x, dz = near.z - b.z;
        if (nd > 6) { b.x += (dx / nd) * B.walk * dt; b.z += (dz / nd) * B.walk * dt; }
        const lx = b.x - PLAZA.x, lz = b.z - PLAZA.z, l = Math.hypot(lx, lz);
        if (l > B.leash) { b.x = PLAZA.x + (lx / l) * B.leash; b.z = PLAZA.z + (lz / l) * B.leash; }
      }
      b.angle += dt * 0.35;
      if (b.t > (open ? 1.1 : 1.9)) {
        const a = b.next;
        b.next = (b.next + 1 + (nextRandom(w) < 0.3 ? 1 : 0)) % 3;
        if (a === 0) go(b, 'sweepWarn');
        else if (a === 1) {
          go(b, 'coins');
          for (let n = 0; n < 7; n++) {
            const p = w.players[n % w.players.length], s = n === 0 ? 0 : 6;
            b.coins.push({ x: p.x + p.vx * 0.35 + range(w, -s, s), z: p.z + p.vz * 0.35 + range(w, -s, s), t: B.coinWarn + n * 0.17 });
          }
        } else go(b, 'stompWarn');
      }
      break;
    }
    case 'sweepWarn': if (b.t > B.sweepWarn) go(b, 'sweep'); break;
    case 'sweep': {
      // Once cornered it sweeps back the other way as well.
      const wild = open && b.core < b.coreMax * 0.5, sp = ((Math.PI * 2) / B.sweepTime) * (wild && b.t > B.sweepTime ? -1.25 : 1);
      b.arm += sp * dt;
      for (const p of w.players) {
        const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
        if (d > B.armLen || p.y > 1.7) continue;
        for (const side of [0, Math.PI]) {
          const a = b.arm + side, s = Math.sin(a), c = Math.cos(a);
          if (dx * s + dz * c > 0 && Math.abs(dx * c - dz * s) < 1.1) hurtPlayer(w, p, B.sweepDmg, c, -s, 26);
        }
      }
      if (b.t > B.sweepTime * (wild ? 2 : 1)) go(b, 'walk');
      break;
    }
    case 'coins': if (b.t > 1.6) go(b, 'walk'); break;
    case 'stompWarn':
      if (b.t > B.stompWarn) { go(b, 'stomp'); b.ring = B.r; b.ringHit = []; emit(w, 'stomp', b.x, 0.3, b.z, B.stompR); }
      break;
    case 'stomp': if (b.t > 0.9) go(b, 'walk'); break;
    case 'stagger':
      if (b.t > 2.4) {
        go(b, 'walk');
        for (let n = 0; n < 5; n++) { const a = n * 1.26; spawnEnemy(w, n === 0 ? 'charger' : n === 1 ? 'barrier' : n === 2 ? 'drone' : 'attendant', PLAZA.x + Math.sin(a) * 15, PLAZA.z + Math.cos(a) * 15, -2); }
      }
      break;
  }
  // Without this the last phase could stall: fighting on slowly refills the Merge meter.
  if (open && !w.players.some((p) => p.hero === 'freight')) w.meter = Math.min(100, w.meter + 5 * dt);
}
