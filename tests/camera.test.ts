import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { ChaseCam } from '../src/render/camera';
import { CITY } from '../src/sim/city';
import { createWorld } from '../src/sim/world';

function rig() {
  const w = createWorld(1), cam = new ChaseCam(), real = new FreeCamera('c', Vector3.Zero(), new Scene(new NullEngine()));
  cam.snap(w);
  const run = (n: number) => { let worst = 0; for (let i = 0; i < n; i++) { cam.update(w, 1, 1 / 60, false); cam.aimAt(real); worst = Math.max(worst, Math.abs(real.getViewMatrix(true).m[4])); } return worst; };
  return { w, cam, run }; // run returns the worst sideways tilt seen: 0 is a level horizon
}

it('keeps the horizon level through hits and turns', () => {
  const { cam, run } = rig();
  let worst = 0;
  for (let n = 0; n < 12; n++) { cam.look(0.9, n % 2 ? 0.4 : -0.3); cam.kick(1); worst = Math.max(worst, run(20)); cam.look(1.3, 0); worst = Math.max(worst, run(40)); }
  expect(worst).toBeLessThan(1e-6);
});

it('looks up a wall, then returns to the aim even while the mouse is moving', () => {
  const { w, cam, run } = rig(), p = w.players[0], start = cam.pitch;
  p.wall = true; for (let i = 0; i < 60; i++) { cam.look(0.001, 0); run(1); }
  expect(cam.pitch).toBeLessThan(-0.2);
  p.wall = false; for (let i = 0; i < 90; i++) { cam.look(0.001, 0); run(1); }
  expect(cam.pitch).toBeCloseTo(start, 1);
});

it('never sits inside a building, even with the hero against a wall', () => {
  const { w, cam } = rig(), p = w.players[0]; let inside = 0, checked = 0;
  for (const b of CITY.filter((q) => q.base === 0 && q.top > 8).slice(0, 40)) for (const gap of [0.5, 0.7, 1.2]) for (let a = 0; a < 6.28; a += 0.5) {
    p.x = p.px = b.x1 + gap; p.z = p.pz = (b.z0 + b.z1) / 2; p.y = p.py = 0; p.facing = a;
    if (CITY.some((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1)) continue;
    cam.snap(w); cam.update(w, 1, 1 / 60, false); checked++;
    if (CITY.some((q) => cam.x > q.x0 && cam.x < q.x1 && cam.z > q.z0 && cam.z < q.z1 && cam.y > q.base && cam.y < q.top)) inside++;
  }
  expect(checked).toBeGreaterThan(500);
  expect(inside).toBe(0);
});
