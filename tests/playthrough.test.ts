import { expect, it } from 'vitest';

const verbose = import.meta.env.VITE_VERBOSE;
import { GLOVE_SPOTS, isWater } from '../src/sim/city';
import { collide } from '../src/sim/collision';
import { Btn, type InputFrame, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';

/** A simple, imperfect player: runs at the nearest job and mashes attack. */
function bot(w: World, n: number): InputFrame {
  const p = w.players[0], c = w.crimes.filter((q) => q.after <= 0).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  const g = GLOVE_SPOTS[w.gloveSpot], pulse = (b: number, every: number) => (n % every < 3 ? b : 0);
  let x = 0, z = 0, stop = 0, buttons = 0, hero = 'quickstep';
  if (w.boss) {
    const b = w.boss, i = b.tanks.findIndex((t) => t > 0), a = b.angle + (i * Math.PI * 2) / 3;
    x = b.x + (i >= 0 ? Math.sin(a) * 4 : 0); z = b.z + (i >= 0 ? Math.cos(a) * 4 : 0);
    buttons = pulse(Btn.Attack, 22) | (i < 0 ? pulse(Btn.Merge, 40) : 0);
    if ((b.state === 'sweep' || b.ring > 0) && p.ground && n % 30 < 3) buttons |= Btn.Jump;
  } else if (c?.kind === 'tram') { hero = 'tonnage'; x = c.x + 9; z = 0; stop = p.x > c.x + 7 && Math.abs(p.z) < 1 ? 3 : 0; if (Math.abs(p.z) < 2 && p.x < c.x + 7) z = 6; }
  else if (c?.kind === 'van') { x = c.x + Math.sin(c.angle) * 3; z = c.z + Math.cos(c.angle) * 3; if (Math.hypot(c.x - p.x, c.z - p.z) < 9) buttons = pulse(Btn.Attack, 22); }
  else if (c) { const e = w.enemies.filter((q) => q.crime === c.id && q.state !== 'down').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? c; x = e.x; z = e.z; if (Math.hypot(x - p.x, z - p.z) < 9) buttons = pulse(Btn.Attack, 22) | pulse(Btn.Special, 90); }
  else if (!w.gloveFound) { x = g.x; z = g.z; stop = 1; }
  else return { mx: 0, mz: 0, ax: 0, az: 0, buttons: 0, blueprint: -1 };
  if (p.hero !== 'freight' && p.hero !== hero && n % 30 < 2) buttons |= Btn.Swap;
  // Steer straight for it, or fly over the rooftops when playing Tonnage.
  let dx = x - p.x, dz = z - p.z; const d = Math.hypot(dx, dz);
  if (hero === 'tonnage' && d > 12 && p.y < 20) buttons |= p.flying || n % 20 < 10 ? Btn.Jump : 0;
  if (hero === 'tonnage' && d < 12) buttons |= Btn.Down;
  dx /= d || 1; dz /= d || 1;
  const probe = { x: p.x + dx * 4, y: p.y, z: p.z + dz * 4 }, hit = collide(w, probe, 0.7, true);
  if (hit.hit && Math.hypot(p.vx, p.vz) < 12 && !p.wall) { const s = Math.floor(n / 90) % 2 ? 1 : -1; dx = -hit.nz * s; dz = hit.nx * s; }
  if (isWater(p.x + dx * 3, p.z + dz * 3) && p.y < 1) { dx = -0.3; dz = 1; }
  return { mx: d < stop ? 0 : dx, mz: d < stop ? 0 : dz, ax: 0, az: 0, buttons, blueprint: -1 };
}

for (const seed of [1, 2, 3, 4]) it(`a full run can be finished from start to boss (seed ${seed})`, () => {
  const w = createWorld(seed), log: string[] = [];
  let kos = 0, bossAt = 0, n = 0;
  for (; n < 60 * 60 * 30 && w.phase !== 'won'; n++) {
    step(w, [bot(w, n)]);
    for (const e of w.events) { if (e.k === 'ko') kos++; if (e.k.startsWith('crime')) log.push(`${Math.round(w.time)}s ${e.k} ${e.s}`); if (e.k === 'bossStart') bossAt = w.time; }
    const p = w.players[0];
    if (!Number.isFinite(p.x + p.y + p.z)) throw new Error('player position broke at step ' + n);
  }
  if (verbose) console.log(`seed ${seed}: ${w.phase} at ${Math.round(w.time)}s, boss at ${Math.round(bossAt)}s, score ${w.score}, solved ${w.solved}, lost ${w.lost}, kos ${kos}, glove ${w.gloveFound}, combo ${w.bestCombo}\n  ${log.join(' | ')}`);
  expect(w.phase).toBe('won');
}, 30000);
