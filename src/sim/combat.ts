import { T } from '../config/tuning';
import { isWater } from './city';
import { TRAM } from './collision';
import { canHurtCore, isOpenCore, weakSpot } from './weak';
import type { Enemy, EventKind, Player, Tag, World } from './types';
import { lv } from './upgrades';
import { smashAround, temptation, tighten } from './grip';
import { cutLoose } from './rigging';
import { furnaceOpen } from './crimes/press';
import { rolling } from './crimes/heist';
import { broken, exposed } from './crimes/west';
import { chiefFloor } from './chief';
import { hitGun } from './guns';
import { GUNS } from './mainland';
import { PRESS } from './city';
import { lateBack, wild } from './modes';
import { batter, facade } from './ruin';
import { bonk, jostle } from './folk';
import { nextRandom } from './rng';
import { bonusOf, rule } from './surcharge';
import { bite, calmDown, pay, provoke } from './wanted';

export function emit(w: World, k: EventKind, x: number, y: number, z: number, n = 0, s = '') {
  w.events.push({ k, x, y, z, n, s });
}

export function score(w: World, base: number) {
  w.score += Math.round(base * (1 + Math.min(w.combo, 40) * 0.05) * (1 + styleRank(w) * 0.15) * pay(w) * bonusOf(w.rules)); // showing off pays, and so does trouble
}

/** Mistakes cost a share of the score, so a longer run full of them never pays better than a clean one. */
export const forfeit = (w: World, share: number) => { w.score = Math.max(0, w.score - Math.max(250, Math.round(w.score * share))); };

/** 0 to 4: how stylish the current fight is. */
export const styleRank = (w: World) => T.style.ranks.filter((r) => w.style >= r).length;

const FREE: Tag[] = ['ram', 'draft', 'burn', 'env'];
/** Repeating one move makes it weaker; a move you have not used lately hits harder. */
export function freshness(w: World, tag: Tag): number {
  if (FREE.includes(tag)) return 1;
  if (tag === w.rival.guard && lv(w, 'loophole')) return 1.4;
  if (tag === 'air' && lv(w, 'skip')) return 1.1;
  if (tag === 'beam') return 1; // the pen running dry is limit enough
  return Math.max(T.style.floor, T.style.fresh - T.style.stale * w.moves.filter((m) => m === tag).length);
}

function landed(w: World, dmg: number, tag: Tag) {
  if (tag === 'burn' || tag === 'env') return;
  const f = freshness(w, tag), rank = styleRank(w);
  if (tag !== 'beam' || w.tick % 24 < 6) w.combo++;
  w.comboT = 3;
  w.bestCombo = Math.max(w.bestCombo, w.combo);
  w.style = Math.min(100, w.style + Math.min(40, dmg) * 0.22 * Math.max(0.1, f - 0.35));
  w.bestStyle = Math.max(w.bestStyle, styleRank(w));
  if (!w.players.some((p) => p.hero === 'freight')) w.meter = Math.min(100, w.meter + dmg * 0.035 * (1 + rank * 0.3) * (1 + lv(w, 'crowd') * 0.25) * (lv(w, 'oneway') ? T.bargain.meter : 1));
}

/** Every way of getting health back, short of a fresh start, comes through here. */
export function heal(w: World, p: Player, n: number) {
  if (!lv(w, 'blank')) p.hp = Math.min(T.playerHp, p.hp + n);
}

export function dropTokens(w: World, x: number, y: number, z: number, n: number) {
  n = Math.round(n * (1 + lv(w, 'change') * 0.5) * pay(w));
  for (let i = 0; i < n; i++) w.pickups.push({ id: w.nextId++, kind: 'token', t: 14, x: x + (nextRandom(w) - 0.5) * 4, y, z: z + (nextRandom(w) - 0.5) * 4 });
}

/** A crook backed by a clerk nearby shrugs off most damage. */
export const warded = (w: World, e: Enemy) => e.kind !== 'clerk' && w.enemies.some((c) => c.kind === 'clerk' && c.state !== 'down' && c.state !== 'held' && Math.hypot(c.x - e.x, c.z - e.z) < T.wardRange);

const BREAKS: Tag[] = ['slam', 'throw', 'ram', 'draft', 'counter', 'slip', 'env', 'burn', 'tool', 'heavy'];
/** Barriers stop frontal blows. Get behind, hit from above, throw something, or counter. */
function guarded(e: Enemy, dx: number, dz: number, tag: Tag) {
  if (BREAKS.includes(tag)) return false;
  const front = -(dx * Math.sin(e.facing) + dz * Math.cos(e.facing));
  return (e.kind === 'barrier' && e.state !== 'stun' && front > 0.3) || (e.kind === 'charger' && e.state === 'charge');
}

/** Anything a hero can hit. */
export interface Target {
  /** Only worth aiming at when there is nothing better. */
  soft?: boolean;
  id: number; x: number; y: number; z: number; r: number; h: number;
  apply(dmg: number, dx: number, dz: number, kb: number, by: Player | null, tag: Tag): void;
}

export function hurtEnemy(w: World, e: Enemy, dmg: number, dx: number, dz: number, kb: number, tag: Tag = 'env') {
  if (e.state === 'down') return;
  if (w.sky === 'night' && !e.mad) dmg *= T.sky.ambush; // out of the dark
  e.mad = true;
  if (guarded(e, dx, dz, tag)) {
    dmg *= 0.08; kb *= 0.15;
    emit(w, 'block', e.x + Math.sin(e.facing), e.y + 1.3, e.z + Math.cos(e.facing));
  } else if (e.kind === 'charger' && e.state === 'stun') dmg *= 1.8;
  if (e.variant === 2 && e.kind === 'lieutenant') {
    if (tag === w.rival.guard) { dmg *= T.rival.resist; kb = 0; if (tag !== 'beam' || w.tick % 24 < 6) emit(w, 'resist', e.x, e.y + 3, e.z); }
    if (w.rival.seen < 3) dmg = Math.min(dmg, Math.max(0, e.hp - e.max * T.rival.flee)); // they always leave themselves a way out
  }
  if (e.variant === 3 && e.kind === 'lieutenant' && dmg >= 24) e.rate = Math.max(1, e.rate - 0.12); // solid hits bring the price down
  if (warded(w, e)) { dmg *= 0.25; emit(w, 'ward', e.x, e.y + 1.4, e.z); }
  e.hp -= dmg;
  e.hurt = 0.15;
  if (tag === 'burn' && e.hp > 0) return;
  if (tag === 'beam' && e.hp > 0) { const k = e.kind === 'lieutenant' ? 0 : 1; e.vx = e.vx * (1 - 0.45 * k) + dx * kb * k; e.vz = e.vz * (1 - 0.45 * k) + dz * kb * k; return; }
  const big = e.kind === 'bruiser' || e.kind === 'charger' || e.kind === 'lieutenant';
  const mass = e.kind === 'lieutenant' ? 0.12 : big ? 0.45 : e.kind === 'barrier' ? 0.6 : 1;
  e.vx = dx * kb * mass; e.vz = dz * kb * mass;
  e.vy = Math.max(e.vy, kb * 0.32 * mass);
  if (e.hp <= 0) {
    e.state = 'down'; e.t = 0;
    e.vx *= 1.5; e.vz *= 1.5; e.vy = Math.max(e.vy, 9);
    knockout(w, e);
  } else if (e.state !== 'held' && e.kind !== 'drone' && e.kind !== 'lieutenant' && e.state !== 'charge' && dmg > 4 && (!big || dmg > 32)) {
    e.state = 'stun'; e.t = 0;
  }
}

/** Everything that happens when a crook goes down, however it happened. */
export function knockout(w: World, e: Enemy) {
  score(w, e.kind === 'lieutenant' ? 2500 : e.max * 1.1);
  emit(w, 'down', e.x, e.y + 1.4, e.z, 1, e.kind);
  provoke(w, e.kind === 'lieutenant' ? T.wanted.boss : e.elite ? T.wanted.elite : T.wanted.knockout);
  dropTokens(w, e.x, e.y, e.z, (e.bag ? 14 : e.kind === 'lieutenant' ? 16 : e.elite ? 4 : 1) * (lv(w, 'price') ? T.bargain.tokens : 1));
  if (e.bag) emit(w, 'bag', e.x, e.y + 2, e.z);
  if (lv(w, 'overtime')) for (const p of w.players) if (p.hero === 'freight') p.fuseT = Math.min(T.freight.time, p.fuseT + 1);
  const c = w.crimes.find((q) => q.id === e.crime);
  // The last crook standing after a proper fight. Reinforcements still to come do not count as over.
  const more = c && ['party', 'ship', 'press', 'heist', 'wheel', 'march', 'convoy', 'runaway', 'breakin'].includes(c.kind); // beating the crew does not end these
  if (e.kind !== 'lieutenant' && !e.bag && w.comboT > 0 && w.combo > 5 && !w.boss && !c?.waves && !more && !w.enemies.some((o) => o !== e && o.state !== 'down' && !o.bag && Math.hypot(o.x - e.x, o.z - e.z) < 45)) emit(w, 'finale', e.x, e.y + 1, e.z);
  if (c?.twist === 'volatile') { // goes off after a beat, hurting anyone close
    emit(w, 'burst', e.x, e.y + 1, e.z, 4.5);
    for (const o of w.enemies) if (o !== e && o.state !== 'down' && Math.hypot(o.x - e.x, o.z - e.z) < 4.5) { o.hp -= 30; o.hurt = 0.2; if (o.hp <= 0) { o.state = 'down'; o.t = 0; o.vy = 9; knockout(w, o); } }
    for (const p of w.players) { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < 3.4 && Math.abs(p.y - e.y) < 3) hurtPlayer(w, p, 9, (p.x - e.x) / (d + 0.1), (p.z - e.z) / (d + 0.1), 10); }
  }
}

export function targets(w: World): Target[] {
  const out: Target[] = [];
  for (const e of w.enemies) {
    if (e.state === 'down' || e.state === 'held') continue;
    out.push({
      id: e.id, x: e.x, y: e.y + 1, z: e.z, r: T.enemies[e.kind].r, h: 1.2,
      apply: (d, dx, dz, kb, _by, tag) => { landed(w, d, tag); hurtEnemy(w, e, d, dx, dz, kb, tag); },
    });
  }
  if (wild(w)) for (const f of w.folk) if (f.y > -20 && (f.mood !== 'flung' || f.t > 0.25)) out.push({
    id: f.id, x: f.x, y: f.y + 1, z: f.z, r: 0.5, h: 1.1, soft: true,
    apply: (d, dx, dz, kb, by, tag) => { if (d < 2) return; if (by) landed(w, Math.min(d, 20), tag); bonk(w, f, dx, dz, kb, by); },
  });
  for (const c of w.crimes) {
    if (c.after > 0 || c.wait) continue;
    if (c.kind === 'blimp') out.push({
      id: c.id, x: c.x, y: c.y, z: c.z, r: 3, h: 2.4,
      apply: (d, _dx, _dz, _kb, _by, tag) => { landed(w, d * 0.7, tag); c.hp -= d; c.hurt = 0.15; score(w, d * 0.4); },
    });
    if (c.kind === 'locks') c.spots.forEach((s, i) => {
      if (!s.done) out.push({ id: c.id * 1000 + i, x: s.x, y: s.y + 1, z: s.z, r: 1.3, h: 1.4, apply: () => { s.done = true; } });
    });
    // Engines on the ship, motors under the big wheel, and barricades in front of a march.
    if (c.kind === 'ship' || c.kind === 'wheel' || c.kind === 'march') c.spots.forEach((s, i) => {
      if (!s.done && s.hp !== undefined) out.push({
        id: c.id * 1000 + i, x: s.x, y: s.y + 1.3, z: s.z, r: c.kind === 'march' ? 2.2 : 1.6, h: 1.7,
        apply: (d, _dx, _dz, _kb, _by, tag) => {
          landed(w, d * 0.7, tag); s.hp = (s.hp ?? 0) - d; c.hurt = 0.15; score(w, d * 0.4);
          if (s.hp <= 0) { s.done = true; if (c.kind !== 'wheel') c.speed = 0; score(w, 300); w.style = Math.min(100, w.style + 8); emit(w, c.kind === 'ship' ? 'engine' : c.kind === 'wheel' ? 'motor' : 'breach', s.x, s.y + 1.5, s.z, c.spots.filter((q) => !q.done && q.hp !== undefined).length); }
        },
      });
    });
    if (c.kind === 'convoy' || c.kind === 'runaway' || c.kind === 'breakin') for (const i of exposed(c)) {
      const s = c.spots[i], door = c.kind === 'breakin' && i === 3;
      out.push({
        id: c.id * 1000 + i, x: s.x, y: s.y + 1.3, z: s.z, r: c.kind === 'convoy' ? 2.2 : door ? 2.4 : 1.7, h: 1.9,
        apply: (d, _dx, _dz, _kb, _by, tag) => {
          landed(w, d * 0.7, tag); s.hp = (s.hp ?? 0) - d; c.hurt = 0.15; if (c.kind === 'convoy') c.speed *= 0.93; score(w, d * 0.4);
          if (s.hp <= 0 && !s.done) { s.done = true; broken(w, c, i); }
        },
      });
    }
    if (c.kind === 'chase' && c.cd <= 0) out.push({
      id: c.id, x: c.x, y: c.y + 1, z: c.z, r: 0.8, h: 1.3,
      apply: (d, _dx, _dz, _kb, _by, tag) => { landed(w, d * 0.8, tag); c.hp -= d; c.hurt = 0.15; if (tag !== 'beam') c.stall = T.crimes.chase.stall; score(w, d * 0.4); },
    });
    if (c.kind === 'press') out.push({
      id: c.id, x: c.x, y: 1.8, z: PRESS.front - 0.6, r: 2, h: 1.9,
      apply: (d, _dx, _dz, _kb, _by, tag) => {
        if (!furnaceOpen(c)) { if (tag !== 'beam' || w.tick % 24 < 6) emit(w, 'block', c.x, 2, PRESS.front - 0.8); d *= T.crimes.press.closed; }
        landed(w, d * 0.7, tag); c.hp -= d; c.hurt = 0.15; score(w, d * 0.4);
      },
    });
    if (rolling(c)) out.push({
      id: c.id, x: c.x, y: 1.3, z: c.z, r: 2, h: 1.6,
      apply: (d, _dx, _dz, _kb, _by, tag) => { landed(w, d * 0.7, tag); c.hp -= d; c.hurt = 0.15; c.speed *= 0.86; score(w, d * 0.4); },
    });
    if (c.kind === 'tram') out.push({
      id: c.id, x: c.x + (TRAM.len / 2 - 1), y: 1.6, z: c.z, r: 2, h: 2,
      // Only blows against its direction of travel slow it down.
      apply: (d, dx, _dz, _kb, _by, tag) => { if (dx < 0.35) { landed(w, d * 0.4, tag); c.hp -= d * 0.42; c.hurt = 0.15; } },
    });
  }
  w.guns.forEach((g, i) => { if (g.hp > 0 && w.phase === 'city') out.push({ id: -5000 - i, x: GUNS[i].x, y: GUNS[i].y + 1, z: GUNS[i].z, r: 1.5, h: 1.4, apply: (d, _dx, _dz, _kb, by, tag) => { landed(w, d * 0.5, tag); hitGun(w, i, d, by, tag); } }); });
  const b = w.boss;
  if (b && b.state !== 'dead' && b.state !== 'intro') {
    for (let i = 0; i < b.tanks.length; i++) {
      if (b.tanks[i] <= 0) continue;
      out.push({
        id: b.id * 1000 + i, ...weakSpot(b, i),
        apply: (d, _dx, _dz, _kb, _by, tag) => {
          landed(w, d * 0.6, tag); b.tanks[i] -= d; b.hurt = 0.12;
          if (b.tanks[i] <= 0) breakTank(w, i);
        },
      });
    }
    if (canHurtCore(b)) out.push({
      id: b.id * 1000 + 9, x: b.x, y: b.y + 3, z: b.z, r: b.kind === 'chief' ? 2 : 3, h: b.kind === 'chief' ? 3 : 4,
      apply: (d, _dx, _dz, _kb, by, tag) => {
        if (b.kind === 'chief') { // it stops minding only while it counts
          b.core = Math.max(chiefFloor(b), b.core - d * (b.state === 'down' ? 1.25 : T.chief.guard)); b.hurt = 0.12; landed(w, d * 0.8, tag);
          return;
        }
        const full = by?.hero === 'freight' || b.kind === 'impound';
        b.core -= full ? d * (b.kind === 'impound' && by?.hero !== 'freight' ? 0.75 : 1) : d * T.boss.resist;
        b.hurt = 0.12; landed(w, d * 0.8, tag);
        if (!full) emit(w, 'denied', b.x, 5, b.z, 0, 'ARMORED');
      },
    });
  }
  return out;
}

function breakTank(w: World, i: number) {
  const b = w.boss!;
  b.tanks[i] = 0;
  if (b.state !== 'down') { b.state = 'stagger'; b.t = 0; b.coins = []; }
  w.meter = Math.min(100, w.meter + (b.kind === 'toll' ? 40 : 14));
  if (b.kind === 'toll' && isOpenCore(b)) w.meter = 100;
  score(w, 500);
  emit(w, 'bossBreak', b.x, 4, b.z, i);
}

/** Hit everything within r of a point once per swing. Returns how many targets were struck. */
export function strike(
  w: World, by: Player | null, x: number, y: number, z: number, r: number, dmg: number, kb: number,
  dir: { x: number; z: number } | null, hits: number[] | null, vertical = 2.2, tag: Tag = 'env',
): number {
  let n = 0;
  if (by) {
    dmg *= freshness(w, tag) * (1 + lv(w, 'strong') * 0.12) * (lv(w, 'blank') ? T.bargain.dmg : 1) * (tag === 'draft' ? 1 + lv(w, 'nib') * 0.25 : 1);
    if (w.dark > 0) dmg *= T.surprise.darkDmg; // they never see it coming
    if (by.focus > 0 && tag !== 'burn') { dmg *= 1.7 + lv(w, 'timing') * 0.4; kb *= 1.4; }
  }
  for (const t of targets(w)) {
    if (hits?.includes(t.id)) continue;
    const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz);
    if (d > r + t.r || Math.abs(t.y - (y + 1)) > vertical + t.h) continue;
    const ux = dir ? dir.x : d > 0.01 ? dx / d : 0, uz = dir ? dir.z : d > 0.01 ? dz / d : 1;
    hits?.push(t.id);
    t.apply(dmg, ux, uz, kb, by, tag);
    if (tag !== 'beam' || w.tick % 24 < 6) emit(w, dmg >= 30 ? 'heavy' : 'hit', t.x, t.y, t.z, dmg);
    n++;
  }
  if (!wild(w) && dmg > 2 && tag !== 'burn' && tag !== 'beam') jostle(w, by, x, y, z, r, kb, dir);
  if (by && tag !== 'burn') { smashAround(w, x, y, z, r, vertical); cutLoose(w, by, x, y + 1, z, r, vertical); if (tag !== 'beam') batter(w, by, x, y, z, r, dmg, vertical, tag, hits); }
  if (n && by && tag !== 'ram' && tag !== 'burn' && tag !== 'env') w.used[tag] = (w.used[tag] ?? 0) + (tag === 'beam' ? 0.2 : 1);
  if (n && by && tag === 'beam' && w.moves[w.moves.length - 1] === 'beam') by.focus = Math.max(0, by.focus);
  else if (n && by && !FREE.includes(tag)) {
    by.focus = 0;
    w.moves.push(tag);
    if (w.moves.length > 6) w.moves.shift();
  }
  return n;
}

/** Radial blast that also throws loose props around. */
export function blast(w: World, by: Player | null, x: number, y: number, z: number, r: number, dmg: number, kb: number, tag: Tag = 'env') {
  strike(w, by, x, y, z, r, dmg, kb, null, null, 3, tag);
  for (const p of w.props) {
    if (p.state !== 'rest' && p.state !== 'drive') continue;
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d > r || Math.abs(p.y - y) > 4) continue;
    const s = p.kind === 'car' ? 0.45 : 1;
    p.state = 'flying'; p.by = by?.id ?? -1;
    p.vx = (dx / (d + 0.1)) * kb * s; p.vz = (dz / (d + 0.1)) * kb * s; p.vy = 9 * s + 2;
  }
}

/** Direction for an attack: honours explicit aim, bending toward a nearby target, else picks the closest. */
export function aimAt(w: World, p: Player, reach: number): { x: number; z: number; t: Target | null; d: number } {
  const manual = p.aimX !== 0 || p.aimZ !== 0;
  const fx = manual ? p.aimX : Math.sin(p.facing), fz = manual ? p.aimZ : Math.cos(p.facing);
  let best: Target | null = null, bs = Infinity, bd = 0;
  for (const t of targets(w)) {
    const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
    if (d > reach + t.r || Math.abs(t.y - p.y - 1) > 9 + d * 0.3) continue;
    const cos = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    if (manual && cos < 0.35 && d > 2.6) continue;
    const s = d * (1.6 - cos * 0.6) * (t.id === p.mark && p.chainT > 0 ? T.attack.sticky : 1) + (t.soft ? 100 : 0); // stay on whoever the last blow landed on
    if (s < bs) { bs = s; best = t; bd = d; }
  }
  const lure = best && !best.soft ? null : temptation(w, p, fx, fz, reach) ?? (best ? null : facade(w, p, fx, fz, reach));
  if (lure && !(best && bd < lure.d)) return { x: lure.x, z: lure.z, t: null, d: lure.d };
  if (!best || bd < 0.01) return { x: fx, z: fz, t: best, d: bd };
  return { x: (best.x - p.x) / bd, z: (best.z - p.z) / bd, t: best, d: bd };
}

/** The run has been decided, one way or the other. */
export const over = (w: World) => w.phase === 'won' || w.phase === 'lost';

export function hurtPlayer(w: World, p: Player, dmg: number, dx: number, dz: number, kb: number) {
  if (p.invuln > 0 || p.ko > 0 || p.rider >= 0 || over(w)) return;
  if (p.hero === 'freight') { dmg *= 0.4; kb *= 0.2; }
  if (p.hero === 'tonnage') { dmg *= 0.75; kb *= 0.6; }
  dmg *= (1 - lv(w, 'hat') * 0.12) * (1 + T.surcharge.dmg[rule(w, 'hands')]) * bite(w) * (w.final && w.boss ? T.notice.dmg : 1);
  if (lv(w, 'oneway') && p.hero !== 'freight') w.meter = Math.max(0, w.meter - T.bargain.spill);
  w.style *= 0.6;
  p.hp -= dmg;
  p.hurtT = 0; p.invuln = 0.55;
  p.vx += dx * kb; p.vz += dz * kb;
  if (p.ground) p.vy = kb * 0.3;
  emit(w, 'hurt', p.x, p.y + 1.2, p.z, dmg);
  if (p.hp <= 0 && p.wind) { p.wind = false; p.hp = 40; p.invuln = 2; emit(w, 'snack', p.x, p.y + 2, p.z, 1, 'SECOND WIND'); return; }
  if (p.hp <= 0) {
    p.hp = 0; p.ko = T.koTime; w.combo = 0;
    forfeit(w, T.turf.koScore);
    tighten(w, T.turf.ko);
    if (w.chances > 0) w.chances--;
    if (w.lives > 0) w.lives--;
    calmDown(w); lateBack(w);
    emit(w, 'ko', p.x, p.y + 1.5, p.z);
  }
}

export function overWater(p: { x: number; y: number; z: number }) {
  return p.y <= 0.01 && isWater(p.x, p.z);
}
