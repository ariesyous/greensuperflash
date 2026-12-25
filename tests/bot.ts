import { choosing } from '../src/sim/bridge';
import { FIXTURES, GLOVE_SPOTS, isWater } from '../src/sim/city';
import { collide } from '../src/sim/collision';
import { exposed } from '../src/sim/crimes/west';
import { LIFTS } from '../src/sim/mainland';
import { weakSpot } from '../src/sim/weak';
import { BLUEPRINTS, Btn, NO_INPUT, type BaseHero, type InputFrame, type World } from '../src/sim/types';
import { over } from '../src/sim/combat';
import type { Rules } from '../src/sim/surcharge';
import type { Mode } from '../src/sim/modes';
import { byId, UPGRADES } from '../src/sim/upgrades';
import { stars } from '../src/sim/wanted';
import { createWorld, step } from '../src/sim/world';

export type Style = 'mash' | 'mixed';
const near = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);

/** An imperfect player. "mash" only ever attacks; "mixed" also dodges, uses its special, jumps and drafts. */
export function bot(w: World, n: number, style: Style, crosses = false): InputFrame {
  const p = w.players[0], pulse = (b: number, every: number, at = 0) => ((n + at) % every < 3 ? b : 0), mixed = style === 'mixed';
  if (w.offer) return { ...NO_INPUT, pick: n % 20 === 0 ? (crosses && choosing(w) ? 1 : 0) : -1 };
  const live = w.crimes.filter((q) => q.after <= 0), c = live.find((q) => !q.wait) ?? live.sort((a, b) => near(a, p) - near(b, p))[0];
  let x = p.x, z = p.z, y = 0, stop = 0, fight = false, buttons = 0;
  const rival = w.enemies.find((q) => q.kind === 'lieutenant' && q.variant === 2 && q.state !== 'down');
  const under = (q: { x: number; y: number; z: number }) => p.ground && p.y - q.y > 4 && near(q, p) < 5; // through the floor
  const foe = w.enemies.filter((q) => q.state !== 'down' && !q.bag && !under(q) && near(q, p) < 60 && (!c || q.crime === c.id || near(q, p) < 14)).sort((a, b) => near(a, p) - near(b, p))[0];
  if (w.boss) {
    const b = w.boss, up = b.tanks.map((t, k) => ({ t, k, s: weakSpot(b, k) })).filter((q) => q.t > 0).sort((q, r) => near(q.s, p) - near(r.s, p))[0], i = up ? up.k : -1;
    x = up ? up.s.x : b.x; z = up ? up.s.z : b.z; y = b.y; fight = b.kind !== 'chief' || (near(p, b) < 14 && Math.abs(p.y - b.y) < 9);
    if (b.state === 'rushWarn' && b.t > 0.5 && mixed) buttons |= pulse(Btn.Dodge, 6);
    if (i < 0) buttons |= pulse(Btn.Merge, 40);
    if ((b.state === 'sweep' || b.ring > 0) && p.ground && n % 30 < 3) buttons |= Btn.Jump;
  } else if (!w.gloveFound && w.solved > 0 && mixed) { const g = GLOVE_SPOTS[w.gloveSpot]; x = g.x; z = g.z; stop = 1; }
  else if (!c && rival) { x = rival.x; z = rival.z; y = rival.y > 2 ? rival.y : 0; fight = near(p, rival) < 11; }
  else if (!c && w.mode !== 'classic' && foe) { x = foe.x; z = foe.z; y = foe.y > 2 ? foe.y - 1 : 0; fight = near(p, foe) < 11; }
  else if (!c && w.mode === 'rampage') { const f = FIXTURES.filter((q, i) => !w.broken[i] && q.y < 6).sort((a, b) => near(a, p) - near(b, p))[0]; if (f) { x = f.x; z = f.z; y = f.y; fight = near(p, f) < 5; } }
  else if (!c) return { ...NO_INPUT };
  else if (c.wait) { x = c.x; z = c.z; }
  else if (c.kind === 'tram') { x = c.x + 9; if (Math.abs(p.z) < 3 && p.x < c.x + 7) z = 6; else z = 0; if (p.x > c.x + 7 && Math.abs(p.z) < 1.4 && near(p, { x, z }) < 5) x = c.x + 6; }
  else if (c.kind === 'parcel') { const s = c.carrier >= 0 ? c.spots[0] : c; x = s.x; z = s.z; fight = c.carrier < 0 && near(p, c) < 9; }
  else if (c.kind === 'press') { const open = c.stall < 2.8; x = c.x; z = c.z - (open || !mixed ? 1 : 10); fight = near(p, c) < 11 && p.y < 7; if (mixed && !open && p.ground && c.stall > 2.75 && n % 12 < 3) buttons |= Btn.Jump; }
  else if (c.kind === 'wheel') {
    const m = c.spots.filter((q) => q.hp !== undefined && !q.done).sort((a, b) => near(a, p) - near(b, p))[0], fly = p.hero !== 'quickstep';
    if (m) { x = m.x; z = m.z; fight = near(p, m) < 9 && p.y < 7; } else {
      const r = c.spots.filter((q) => !q.done).sort((a, b) => a.y - b.y)[0];
      x = r.x; z = fly ? r.z : 64; y = fly ? Math.max(1, r.y - 1) : 0; stop = 0.6;
      if (!fly && near(p, { x, z }) < 2 && p.ground && r.y < 7 && n % 8 < 3) buttons |= Btn.Jump;
    }
  }
  else if (c.kind === 'convoy' || c.kind === 'runaway' || c.kind === 'breakin') {
    const s = exposed(c).map((i) => c.spots[i]).sort((a, b) => near(a, p) + Math.abs(a.y - p.y) - near(b, p) - Math.abs(b.y - p.y))[0];
    if (s) { x = s.x + (c.kind === 'runaway' ? c.speed * 0.3 : 0); z = s.z; y = c.kind === 'breakin' ? s.y : 0; fight = near(p, s) < 10; }
  }
  else if (c.kind === 'march') { const s = c.spots.find((q) => !q.done && q.x > c.x - 1), q = foe && near(foe, c) < 22 ? foe : s && s.x - c.x < 14 ? s : null; x = q ? q.x : c.x + 3; z = q ? q.z : c.z; stop = q ? 0 : 1; fight = !!q && near(p, q) < 11 && p.y < 9; }
  else if (c.kind === 'heist' && c.waves) { const q = foe ?? c; x = q.x; z = q.z; fight = near(p, q) < 11; }
  else if (c.kind === 'van' || c.kind === 'heist') { x = c.x + Math.sin(c.angle) * 3; z = c.z + Math.cos(c.angle) * 3; fight = near(p, c) < 11; }
  else if (c.kind === 'blimp') { x = c.x; z = c.z; y = c.y - 1; fight = near(p, c) < 11; }
  else if (c.kind === 'ship') { const s = c.spots.filter((q) => !q.done).sort((a, b) => near(a, p) - near(b, p))[0]; if (s) { x = s.x; z = s.z; y = s.y; fight = near(p, s) < 10 && p.y < 14; } }
  else if (c.kind === 'chase') { x = c.x; z = c.z; y = c.y; fight = near(p, c) < 11; }
  else if (c.kind === 'locks' || c.kind === 'roofs') { const s = c.spots.filter((q) => !q.done).sort((a, b) => near(a, p) - near(b, p))[0]; if (s) { x = s.x; z = s.z; y = s.y; stop = 0.5; fight = c.kind === 'locks' && near(p, s) < 6; } }
  else if (foe) { x = foe.x; z = foe.z; y = foe.y > 2 ? foe.y - 1 : 0; fight = near(p, foe) < 11; }
  else { x = c.x; z = c.z; } // knocked a long way off: head back to the job
  if (w.area === 'mainland' && p.hero !== 'tonnage' && p.hero !== 'plumbline' && y > p.y + 4) { // on foot: take a launch pad
    const goal = { x, z }, l = LIFTS.filter((q) => Math.abs(q.y - p.y) < 2 && q.y + q.up > p.y + 4 && near(q, goal) < 45).sort((a, b) => near(a, p) - near(b, p))[0];
    if (l) { x = l.x; z = l.z; y = l.y; fight = false; if (near(p, l) < 6) buttons = 0; }
  }
  const d = near(p, { x, z });
  if (fight) {
    buttons |= pulse(Btn.Attack, 22);
    if (mixed) {
      buttons |= pulse(Btn.Special, 200, 60) | pulse(Btn.Glove, 170, 30) | (p.ground && !p.flying ? pulse(Btn.Jump, 75, 8) : 0) | pulse(Btn.Merge, 90);
      if (w.enemies.some((e) => (e.state === 'windup' && e.t > 0.25 && near(e, p) < 4) || (e.state === 'charge' && near(e, p) < 6))) buttons |= pulse(Btn.Dodge, 6);
    }
  }
  let dx = (x - p.x) / (d || 1), dz = (z - p.z) / (d || 1);
  if (p.hero === 'plumbline' && fight && !p.dry) buttons |= Btn.Attack; // hold the beam
  if (p.hero === 'plumbline' && fight && mixed) buttons |= pulse(Btn.Special, 130, 20);
  if (p.hero === 'tonnage' || p.hero === 'plumbline') {
    const wall = collide(w, { x: p.x + dx * 2, y: p.y, z: p.z + dz * 2 }, 0.7, true).hit && Math.hypot(p.vx, p.vz) < 1;
    const cruise = d > 14 ? 28 : wall ? p.y + 4 : y; // above every rooftop, and up over whatever is in the way
    if (p.y < cruise - 0.6) buttons |= p.flying || n % 20 < 10 ? Btn.Jump : 0; else if (p.y > cruise + 1.2 && p.flying) buttons |= Btn.Down;
    if ((c?.kind === 'press' || c?.kind === 'wheel' || c?.kind === 'march') && d < 14 && p.y > cruise + 6) dx = dz = 0; // brake and drop, or a charge carries it clean over
  } else if (!p.wall) {
    const probe = { x: p.x + dx * 4, y: p.y, z: p.z + dz * 4 }, hit = collide(w, probe, 0.7, true);
    if (hit.hit && Math.hypot(p.vx, p.vz) < 13 && !(y > 2 && d < 12)) { const s = Math.floor(n / 90) % 2 ? 1 : -1; dx = -hit.nz * s; dz = hit.nx * s; }
    else if (y > 2 && d < 12 && p.y < y - 1 && Math.hypot(p.vx, p.vz) < 13 && n % 240 < 70) { dx = -dx; dz = -dz; } // back up for a run at the wall
    if (p.ground && !fight && d > 14 && Math.hypot(p.vx, p.vz) < 1 && n % 300 < 110) { const t = dx; dx = -dz; dz = t; } // pushing at something: go round
    if (isWater(p.x + dx * 3, p.z + dz * 3) && p.y < 1 && Math.hypot(p.vx, p.vz) < 20 && n % 160 < 80) { dx = -dx; dz = -dz; }
  }
  // Plumbline aims with a crosshair: look past their shoulder at whatever is being fought.
  let look: InputFrame['look'];
  if (p.hero === 'plumbline') {
    const foeUp = !w.boss && foe && x === foe.x && z === foe.z, ty = w.boss ? (w.boss.kind === 'chief' ? w.boss.y + 3 : w.boss.kind === 'toll' ? 3 : 1.8) : foeUp ? foe.y + 1 : Math.max(1.3, y + 1), l = Math.max(0.1, near(p, { x, z }));
    const ex = p.x - ((x - p.x) / l) * 7, ey = p.y + 4, ez = p.z - ((z - p.z) / l) * 7, r = Math.hypot(x - ex, ty - ey, z - ez);
    look = { x: ex, y: ey, z: ez, dx: (x - ex) / r, dy: (ty - ey) / r, dz: (z - ez) / r, ease: 0.03 };
  }
  return { ...NO_INPUT, look, mx: d < stop ? 0 : dx, mz: d < stop ? 0 : dz, buttons, blueprint: mixed ? [0, 1, 2][Math.floor(n / 400) % 3] : BLUEPRINTS.indexOf('planes') };
}

export function playRun(seed: number, hero: BaseHero, style: Style, minutes = 30, o: { rules?: Rules; deals?: boolean; mode?: Mode; cross?: boolean } = {}) {
  const w = createWorld(seed, 1, { hero, rules: o.rules, mode: o.mode }), log: string[] = [], calls: string[] = [], offers: string[] = [], starred = [0, 0, 0, 0, 0, 0];
  let kos = 0, bossAt = 0;
  for (let n = 0; n < 3600 * minutes && !over(w); n++) {
    const i = bot(w, n, style, o.cross);
    if (o.deals && i.pick === 0 && w.offer) i.pick = Math.max(0, w.offer.findIndex((id) => byId(id).cost));
    step(w, [i]); starred[stars(w)]++;
    for (const e of w.events) { if (e.k === 'ko') kos++; if (e.k === 'call' && e.s !== 'duel') calls.push(`${e.s} ${Math.round(e.x)},${Math.round(e.z)}`); if (e.k === 'offer') offers.push(w.offer!.join()); if (e.k.startsWith('crime')) log.push(`${Math.round(w.time)} ${e.k.slice(5)} ${e.s}`); if (e.k === 'retake') log.push(`${Math.round(w.time)} ${e.n & 2 ? 'failed' : 'ignored'} ${e.s}`); if (e.k === 'bossStart') bossAt = w.time; }
    const p = w.players[0];
    if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`position broke at step ${n}`);
  }
  return { w, kos, bossAt, log, calls, offers, starred, line: `${hero} ${style} seed ${seed}: ${w.mode} ${w.phase} ${Math.round(w.time)}s cast ${w.cast} ${w.finale} boss ${Math.round(bossAt)}s solved ${w.solved} lost ${w.lost} free ${w.free.length}${w.final ? ' FINAL' : ''} grip ${Math.round(w.grip)} chances ${w.chances} act ${w.act} kos ${kos} lives ${w.lives} sky ${w.sky} stars ${starred.map((n) => Math.round((n / Math.max(1, w.tick)) * 100))} hunters ${w.wanted.beaten} stunts ${Object.entries(w.stunts).map(([k, n]) => k + n)} score ${w.score} style ${w.bestStyle} ups ${Object.keys(w.up).length} glove ${w.gloveFound} tokens ${w.tokens} round ${w.bout.round} stage ${w.bout.stage} won ${w.bout.won} combo ${w.bestCombo} rival ${w.rival.seen}${w.rival.beaten ? ' beaten' : ''} fused ${UPGRADES.filter((u) => u.from && w.up[u.id]).map((u) => u.id)}` };
}
