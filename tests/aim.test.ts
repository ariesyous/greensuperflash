import { describe, expect, it } from 'vitest';
import { ChaseCam } from '../src/render/camera';
import { CITY } from '../src/sim/city';
import { raycast } from '../src/sim/collision';
import { spawnEnemy } from '../src/sim/enemies/levy';
import { Btn, type Look, type World } from '../src/sim/types';
import { input, place, quiet, run } from './helpers';

const plumb = (y = 0) => { const w = quiet(), p = place(w, 0, -34, y); p.hero = p.base = 'plumbline'; w.bagT = 1e9; if (y) { p.ground = false; p.flying = true; } return { w, p }; };
/** The real camera, turned until its crosshair sits on a point. */
function lookAt(w: World, x: number, y: number, z: number, ease = 0.012): Look {
  const cam = new ChaseCam(); cam.follow = 0.7; cam.snap(w);
  for (let i = 0; i < 90; i++) {
    cam.update(w, 1, 1 / 30, false);
    const s = cam.sight(), yaw = Math.atan2(x - s.x, z - s.z), pitch = Math.atan2(s.y - y, Math.hypot(x - s.x, z - s.z));
    cam.look(Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw)), pitch - cam.pitch);
  }
  cam.update(w, 1, 1 / 30, false);
  return { ...cam.sight(), ease };
}
const still = (w: World) => { for (const e of w.enemies) { e.state = 'stun'; e.t = -99; } };

describe('Plumbline aims with a crosshair', () => {
  it.each([[8, 14], [16, 14], [25, 20], [30, 12]])('hits a crook on the street from %i m up', (up, away) => {
    const { w, p } = plumb(up); spawnEnemy(w, 'bruiser', away, -34, -1); still(w);
    const e = w.enemies[0], hp = e.hp, look = lookAt(w, e.x, 1, e.z);
    run(w, 0.5, () => input({ look, buttons: Btn.Attack }));
    expect(p.lock).toBe(e.id); expect(e.hp).toBeLessThan(hp - 8); expect(p.y).toBeGreaterThan(up - 2);
  });
  it('fires where it looks, not where it flies', () => {
    const { w, p } = plumb(10); spawnEnemy(w, 'bruiser', 16, -34, -1); still(w);
    const e = w.enemies[0], hp = e.hp;
    run(w, 0.5, () => { e.x = 16; e.z = -34; return input({ look: lookAt(w, 16, 1, -34), mx: -1, buttons: Btn.Attack }); });
    expect(p.x).toBeLessThan(-1); expect(e.hp).toBeLessThan(hp - 8);
  });
  it('leaves people alone when the crosshair is on empty road', () => {
    const { w, p } = plumb(10); spawnEnemy(w, 'bruiser', 16, -34, -1); still(w);
    const e = w.enemies[0], hp = e.hp, look = lookAt(w, -16, 0, -34);
    run(w, 0.5, () => input({ look, buttons: Btn.Attack }));
    expect(e.hp).toBe(hp); expect(p.lock).toBe(-1); expect(p.beam).toBe(true); expect(p.bx).toBeCloseTo(-16, 0); expect(p.by).toBeLessThan(0.3);
  });
  it('gives thumbs more help than a mouse', () => {
    const lock = (ease: number) => { const { w, p } = plumb(); spawnEnemy(w, 'attendant', 20, -34, -1); still(w); const look = lookAt(w, 20, 1, -32.2, ease); run(w, 0.1, () => input({ look })); return p.lock >= 0; };
    expect(lock(0.07)).toBe(true); expect(lock(0.012)).toBe(false);
  });
  it('comes in over the top of a shield, but not through the front', () => {
    const burn = (up: number, away: number) => {
      const { w } = plumb(up); spawnEnemy(w, 'barrier', away, -34, -1); const e = w.enemies[0], hp = e.hp;
      e.state = 'chase';
      const look = lookAt(w, away, 1, -34);
      run(w, 0.3, () => { e.x = away; e.z = -34; e.facing = -Math.PI / 2; return input({ look, buttons: Btn.Attack }); });
      return hp - e.hp;
    };
    expect(burn(16, 10)).toBeGreaterThan(burn(0, 10) * 3);
  });
  it('drops the crane where it points, from up high', () => {
    const { w, p } = plumb(18); p.tool = 2;
    const look = lookAt(w, 15, 0, -34); run(w, 0.1, () => input({ look, buttons: Btn.Special }));
    const b = w.builds.find((q) => q.kind === 'crane')!; expect(b.x).toBeCloseTo(15, 0); expect(b.y).toBeLessThan(0.5);
  });
  it('is stopped by buildings', () => {
    const b = CITY.find((q) => q.kind === 'office' || q.kind === 'tower')!, z = (b.z0 + b.z1) / 2, { w } = plumb();
    expect(raycast(w, b.x0 - 3, 2, z, 1, 0, 0, 60)).toBeCloseTo(3, 3);
    expect(raycast(w, b.x0 - 3, b.top + 1, z, 1, 0, 0, 5)).toBe(5);
    expect(raycast(w, 0, 10, -34, 0, -1, 0, 60)).toBeCloseTo(10, 5);
  });
  it('keeps the view where the mouse put it while flying', () => {
    const { w, p } = plumb(15), cam = new ChaseCam(); cam.follow = 0.7; cam.snap(w);
    cam.update(w, 1, 1 / 30, false); cam.look(0.5, 0.8); const yaw = cam.yaw; p.vx = 20;
    for (let i = 0; i < 150; i++) cam.update(w, 1, 1 / 30, false);
    expect(cam.yaw).toBeCloseTo(yaw, 5); expect(cam.pitch).toBeGreaterThan(0.95);
  });
});
