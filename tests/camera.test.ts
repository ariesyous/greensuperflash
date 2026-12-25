import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';
import { ChaseCam } from '../src/render/camera';
import { MODELS } from '../src/render/models';
import { FADES, inTheWay } from '../src/render/sight';
import { CITY } from '../src/sim/city';
import type { BaseHero } from '../src/sim/types';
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

/** Stand a hero with their back to one building after another, and let the camera settle for a second. */
function backToWall(hero: BaseHero, check: (cam: ChaseCam, p: { x: number; y: number; z: number }) => void) {
  const w = createWorld(1, 1, { hero }), cam = new ChaseCam(), p = w.players[0]; let n = 0;
  for (const b of CITY.filter((q) => q.base === 0 && q.top > 8).slice(0, 60)) {
    p.x = p.px = b.x1 + 1.2; p.z = p.pz = (b.z0 + b.z1) / 2; p.y = p.py = 0; p.vx = p.vy = p.vz = 0; p.facing = Math.PI / 2; // looking away from the wall
    if (CITY.some((q) => p.x > q.x0 - 1 && p.x < q.x1 + 1 && p.z > q.z0 - 1 && p.z < q.z1 + 1 && q !== b)) continue;
    cam.snap(w); for (let i = 0; i < 60; i++) cam.update(w, 1, 1 / 60, false);
    check(cam, p); n++;
  }
  expect(n).toBeGreaterThan(20);
}

it.each(['quickstep', 'tonnage'] as const)('climbs over %s rather than into their back when a wall is close behind', (hero) => {
  backToWall(hero, (cam, p) => {
    expect(cam.gap).toBeGreaterThan(2.5);
    const at = cam.project(p.x, p.y + 1.2, p.z, 16 / 9);
    expect(at.front && at.x > 0.1 && at.x < 0.9 && at.y > 0.1 && at.y < 0.95).toBe(true);
    expect(CITY.some((q) => cam.x > q.x0 && cam.x < q.x1 && cam.z > q.z0 && cam.z < q.z1 && cam.y > q.base && cam.y < q.top)).toBe(false);
  });
});

it('never moves the aim of a hero with a crosshair, wall or no wall', () => {
  backToWall('plumbline', (cam) => { expect(cam.yaw).toBeCloseTo(Math.PI / 2, 6); expect(cam.pitch).toBeCloseTo(0.22, 6); });
});

it('comes back down behind the hero once there is room', () => {
  const { w, cam, run } = rig(), p = w.players[0], home = { x: p.x, z: p.z }; run(60); const pitch = cam.pitch;
  const b = CITY.find((q) => q.base === 0 && q.top > 8 && !CITY.some((o) => o !== q && q.x1 + 1.2 > o.x0 - 3 && q.x1 + 1.2 < o.x1 + 3 && (q.z0 + q.z1) / 2 > o.z0 - 3 && (q.z0 + q.z1) / 2 < o.z1 + 3))!;
  p.x = p.px = b.x1 + 1.2; p.z = p.pz = (b.z0 + b.z1) / 2; cam.yaw = Math.PI / 2; run(60);
  expect(cam.pitch).toBeGreaterThan(pitch + 0.2);
  p.x = p.px = home.x; p.z = p.pz = home.z; run(240); // by itself, with no reset
  expect(cam.pitch).toBeCloseTo(pitch, 1);
});

it('fades a car that hides the hero or crowds the camera, and no other', () => {
  const cam = { x: 0, y: 3.3, z: -6 }, hero = { x: 0, y: 0, z: 0 }, car = (x: number, z: number) => ({ x, y: 0, z, angle: Math.PI / 2, wid: 2, len: 4.2, tall: 1.9 });
  expect(inTheWay(cam, hero, car(0, -1.6))).toBe(true); // right behind the hero
  expect(inTheWay(cam, hero, car(0, -6))).toBe(true); // under the camera
  expect(inTheWay(cam, hero, car(0, 2))).toBe(false); // in front of the hero
  expect(inTheWay(cam, hero, car(6, -2))).toBe(false); // off to one side
  expect(inTheWay(cam, { x: 0, y: 1.9, z: -1.6 }, car(0, -1.6))).toBe(false); // under the hero's feet
});

it('knows the size of everything that can fade', () => {
  for (const kind of FADES) { const s = MODELS[kind]().torso.geo.size; expect(Math.min(s.wid, s.len, s.tall), kind).toBeGreaterThan(1); expect(Math.max(s.wid, s.len, s.tall), kind).toBeLessThan(16); }
});
