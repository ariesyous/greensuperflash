import { T } from '../config/tuning';
import { areaOf } from './area';
import { stepChief } from './chief';
import { lose } from './bridge';
import { emit, hurtPlayer, score } from './combat';
import { spawnEnemy } from './enemies/levy';
import { nextRandom, range } from './rng';
import { stepImpounder } from './impounder';
import { again, bossBeaten } from './modes';
import { rule } from './surcharge';
import type { Boss, BossKind, World } from './types';
import { isOpenCore, spec } from './weak';

const B = T.boss;

export function startBoss(w: World, kind: BossKind = w.finale) {
  w.phase = 'boss'; w.chances = w.final || rule(w, 'mercy') ? (w.players.length > 1 ? T.notice.duoChances : T.notice.chances) : -1; w.crimes = []; w.civs = []; w.trial = null; w.mines = [];
  w.enemies = w.enemies.filter((e) => e.state === 'down');
  const ups = Object.values(w.up).reduce((a, b) => a + b, 0), k = (1 + ups * 0.05) * (1 + rule(w, 'skin') * T.surcharge.hp) * (w.final ? T.notice.hp : 1) * (1.1 - ((w.free.length * 6) / areaOf(w).districts.length) * T.turf.help) * (w.players.length > 1 ? T.duo.boss : 1) * again(w, T.endless.boss), toll = kind === 'toll', tank = (toll ? B.tankHp : T.impounder.legHp) * k, core = (kind === 'chief' ? T.chief.hp : toll ? B.coreHp : T.impounder.coreHp) * k, { plaza: PLAZA } = areaOf(w);
  w.boss = {
    kind, dx: 0, dz: 1, again: 0, rise: 0, id: w.nextId++, x: PLAZA.x, y: 0, z: PLAZA.z, px: PLAZA.x, py: 0, pz: PLAZA.z, angle: Math.PI, tanks: kind === 'chief' ? [] : toll ? [tank, tank, tank] : [tank, tank, tank, tank], tankMax: tank, coreMax: core,
    core, hurt: 0, state: 'intro', t: 0, next: 0, arm: 0, ring: -1, ringHit: [], coins: [], echo: false, help: T.overtime.help,
  };
  emit(w, 'bossStart', PLAZA.x, 6, PLAZA.z, 0, kind);
}

const go = (b: Boss, s: Boss['state']) => { b.state = s; b.t = 0; };

export function stepBoss(w: World, dt: number) {
  const b = w.boss;
  if (!b) return;
  b.t += dt; b.hurt -= dt;
  const late = rule(w, 'overtime') > 0, open = isOpenCore(b), toll = b.kind === 'toll', chief = b.kind === 'chief', coinR = chief ? T.chief.coinR : toll ? B.coinR : T.impounder.spitR, body = spec(b).r, { plaza: PLAZA } = areaOf(w);

  // Falling coins and the stomp ring keep going whatever the machine does next.
  for (const c of b.coins) {
    c.t -= dt;
    if (c.t > 0) continue;
    emit(w, toll || chief ? 'coin' : 'crash', c.x, (c.y ?? 0) + 0.5, c.z, toll || chief ? 0 : 1);
    if (b.kind === 'impound' && w.props.filter((o) => o.burnt && o.hp > 0 && Math.hypot(o.x - b.x, o.z - b.z) < 30).length < 7) w.props.push({ id: w.nextId++, kind: 'car', x: c.x, y: 0, z: c.z, px: c.x, py: 0, pz: c.z, vx: 0, vy: 0, vz: 0, angle: c.x, color: 0, state: 'rest', hp: 1, by: -1, homeX: c.x, homeZ: c.z, homeA: 0, route: 0, dir: 1, lane: 0, driver: false, panic: 0, stuck: 0, alarm: 0, burnt: true }); // yours to throw back
    for (const p of w.players) {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d < coinR + 0.4 && Math.abs(p.y - (c.y ?? 0)) < 3) hurtPlayer(w, p, chief ? T.chief.coinDmg : toll ? B.coinDmg : T.impounder.spitDmg, (p.x - c.x) / (d + 0.1), (p.z - c.z) / (d + 0.1), 10);
    }
  }
  b.coins = b.coins.filter((c) => c.t > 0);
  if (b.ring >= 0) {
    b.ring += B.stompSpeed * dt;
    for (const p of w.players) {
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (Math.abs(d - b.ring) < 1 && p.y - b.y < 0.9 && p.y - b.y > -2 && !b.ringHit.includes(p.id)) {
        b.ringHit.push(p.id);
        hurtPlayer(w, p, B.stompDmg, (p.x - b.x) / (d + 0.1), (p.z - b.z) / (d + 0.1), 14);
      }
    }
    if (b.ring > B.stompR) { b.ring = -1; if (b.echo) { b.echo = false; b.ring = spec(b).r; b.ringHit = []; emit(w, 'stomp', b.x, b.y + 0.3, b.z, B.stompR); } } // overtime: once more, with feeling
  }

  if (b.state === 'dead') {
    if (b.t > 4 && w.phase === 'boss') bossBeaten(w);
    return;
  }
  // Out of chances: let the last knockout land, then it is over.
  if (w.chances === 0 && w.players.some((p) => p.ko > 0 && p.ko < 1)) {
    lose(w); emit(w, 'beaten', b.x, 4, b.z, 0, b.kind);
    return;
  }
  if (open && b.core <= 0) {
    go(b, 'dead'); b.core = 0; b.coins = []; b.ring = -1;
    score(w, 5000);
    for (const e of w.enemies) if (e.state !== 'down') { e.state = 'down'; e.t = 0; e.vy = 10; }
    emit(w, 'bossDead', b.x, b.y + 4, b.z, 0, b.kind);
    return;
  }

  let near = null, nd = Infinity;
  for (const p of w.players) {
    if (p.ko > 0 || p.rider >= 0) continue;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < nd) { nd = d; near = p; }
  }
  if (near && nd < body + 0.7 && near.y - b.y < 9 && near.y - b.y > -4 && near.hero !== 'freight') { // solid body
    const ux = (near.x - b.x) / (nd + 0.01), uz = (near.z - b.z) / (nd + 0.01);
    near.x = b.x + ux * (body + 0.7); near.z = b.z + uz * (body + 0.7);
  }

  if (late && !chief && b.state !== 'intro' && (b.help -= dt) <= 0) { // overtime: they call it in
    b.help = T.overtime.help;
    if (w.enemies.filter((e) => e.state !== 'down').length < 5) for (let n = 0; n < 3; n++) { const a = nextRandom(w) * 6.28; spawnEnemy(w, n ? 'attendant' : 'collector', PLAZA.x + Math.sin(a) * 15, PLAZA.z + Math.cos(a) * 15, -2, n ? 9 : 14).mad = true; if (!n) emit(w, 'backup', b.x, 6, b.z); }
  }

  // Drafted light does not survive being stepped on.
  if (b.state !== 'intro') for (const q of w.builds) if (q.kind !== 'hammer' && Math.hypot(q.x - b.x, q.z - b.z) < body + 1.5 && Math.abs(q.y - b.y) < 4) q.hp = 0;
  if (chief) { stepChief(w, b, near, nd, dt); if (!w.players.some((p) => p.hero === 'freight')) w.meter = Math.min(100, w.meter + 3 * dt); return; }
  if (!toll) { stepImpounder(w, b, near, nd, dt); return; }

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
          for (let n = 0; n < (late ? T.overtime.coins : 7); n++) {
            const p = w.players[n % w.players.length], s = n === 0 || n > 8 ? 0 : 6;
            b.coins.push({ x: p.x + p.vx * 0.35 + range(w, -s, s), z: p.z + p.vz * 0.35 + range(w, -s, s), t: B.coinWarn + n * 0.17 });
          }
        } else go(b, 'stompWarn');
      }
      break;
    }
    case 'sweepWarn': if (b.t > B.sweepWarn) go(b, 'sweep'); break;
    case 'sweep': {
      // Once cornered it sweeps back the other way as well.
      const wild = late || (open && b.core < b.coreMax * 0.5), sp = ((Math.PI * 2) / B.sweepTime) * (wild && b.t > B.sweepTime ? -1.25 : 1);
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
      if (b.t > B.stompWarn) { go(b, 'stomp'); b.ring = B.r; b.ringHit = []; b.echo = late; emit(w, 'stomp', b.x, 0.3, b.z, B.stompR); }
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
