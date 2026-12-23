import '@babylonjs/core/Meshes/instancedMesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { Geo } from './geo';
import type { Materials } from './materials';

export interface Rig { root: TransformNode; body: TransformNode; parts: Record<string, AbstractMesh>; dispose(): void }
type Part = { geo: Geo; at?: [number, number, number]; on?: string };
const G = (ink = 0.05) => new Geo(ink);

const TEAL = 0x1f9e9a, ORANGE = 0xf47b35, CREAM = 0xf7ecd2, COAL = 0x3a3d47, YELLOW = 0xf6bf26, STEEL = 0x8c98a8, SKIN = 0xd99a6c;

/** Our own cast, assembled from simple shapes. Every model faces +z with its feet at y = 0. */
const MODELS: Record<string, () => Record<string, Part>> = {
  // Bike courier: round helmet, wide visor, messenger bag, trailing scarf.
  quickstep: () => ({
    torso: { geo: G().box(0, 1.22, 0, 0.62, 0.72, 0.4, TEAL, { taper: 1.12 }).box(0, 0.84, 0, 0.6, 0.18, 0.42, ORANGE).box(0, 1.24, 0.03, 0.14, 0.95, 0.45, CREAM, { rz: 0.72 }).box(-0.28, 1.0, -0.36, 0.7, 0.52, 0.3, ORANGE).box(-0.28, 1.16, -0.4, 0.74, 0.2, 0.32, CREAM) },
    head: { geo: G().ball(0, 0.3, 0, 0.43, 0.42, 0.45, ORANGE, { n: 10 }).box(0, 0.26, 0.25, 0.66, 0.24, 0.42, 0x203040).box(0.12, 0.3, 0.45, 0.22, 0.07, 0.04, 0xeaffff, { ink: 0, glow: true }).box(0, 0.68, -0.05, 0.12, 0.12, 0.6, CREAM).cyl(0, -0.08, 0, 0.3, 0.26, 0.2, 7, CREAM), at: [0, 1.66, 0] },
    armL: { geo: G().box(0, -0.24, 0, 0.2, 0.52, 0.22, TEAL).box(0, -0.58, 0, 0.23, 0.24, 0.25, CREAM), at: [-0.45, 1.5, 0] },
    armR: { geo: G().box(0, -0.24, 0, 0.2, 0.52, 0.22, TEAL).box(0, -0.58, 0, 0.23, 0.24, 0.25, CREAM), at: [0.45, 1.5, 0] },
    legL: { geo: G().box(0, -0.3, 0, 0.25, 0.6, 0.28, 0x24555c).box(0, -0.66, 0.08, 0.28, 0.2, 0.5, CREAM).box(0, -0.75, 0.08, 0.3, 0.07, 0.54, ORANGE), at: [-0.18, 0.8, 0] },
    legR: { geo: G().box(0, -0.3, 0, 0.25, 0.6, 0.28, 0x24555c).box(0, -0.66, 0.08, 0.28, 0.2, 0.5, CREAM).box(0, -0.75, 0.08, 0.3, 0.07, 0.54, ORANGE), at: [0.18, 0.8, 0] },
    scarf0: { geo: G().box(0, 0, -0.26, 0.26, 0.1, 0.54, CREAM), at: [0.1, 1.62, -0.24] },
    scarf1: { geo: G().box(0, 0, -0.26, 0.24, 0.09, 0.54, ORANGE), at: [0, 0, -0.5], on: 'scarf0' },
    scarf2: { geo: G().box(0, 0, -0.26, 0.22, 0.08, 0.54, CREAM), at: [0, 0, -0.5], on: 'scarf1' },
    scarf3: { geo: G().box(0, 0, -0.22, 0.18, 0.07, 0.46, ORANGE), at: [0, 0, -0.5], on: 'scarf2' },
  }),
  // Dockworker: welding mask, tool harness, enormous gravity gauntlets.
  tonnage: () => ({
    torso: { geo: G().box(0, 1.42, 0, 1.0, 0.95, 0.66, COAL, { taper: 1.32 }).box(0, 0.9, 0, 0.98, 0.22, 0.7, 0x6b4a34).box(0, 0.9, 0.35, 0.28, 0.24, 0.08, YELLOW).box(-0.3, 1.45, 0.02, 0.16, 0.98, 0.9, YELLOW).box(0.3, 1.45, 0.02, 0.16, 0.98, 0.9, YELLOW).cyl(0, 1.55, -0.48, 0.24, 0.24, 0.7, 8, STEEL) },
    head: { geo: G().box(0, 0.24, 0, 0.5, 0.5, 0.48, SKIN).box(0, 0.26, 0.2, 0.62, 0.62, 0.24, STEEL, { taper: 0.86 }).box(0, 0.32, 0.33, 0.44, 0.13, 0.06, 0xffb63d, { ink: 0.02, glow: true }).box(0, 0.52, -0.06, 0.62, 0.18, 0.56, COAL), at: [0, 1.92, 0.05] },
    armL: { geo: G().box(0, -0.2, 0, 0.36, 0.5, 0.38, COAL).box(0, -0.78, 0.02, 0.66, 0.74, 0.7, YELLOW, { taper: 0.84 }).box(0, -0.62, 0.02, 0.7, 0.12, 0.74, COAL).box(0, -1.17, 0.02, 0.42, 0.06, 0.46, 0xffe9a8, { ink: 0, glow: true }), at: [-0.82, 1.78, 0] },
    armR: { geo: G().box(0, -0.2, 0, 0.36, 0.5, 0.38, COAL).box(0, -0.78, 0.02, 0.66, 0.74, 0.7, YELLOW, { taper: 0.84 }).box(0, -0.62, 0.02, 0.7, 0.12, 0.74, COAL).box(0, -1.17, 0.02, 0.42, 0.06, 0.46, 0xffe9a8, { ink: 0, glow: true }), at: [0.82, 1.78, 0] },
    legL: { geo: G().box(0, -0.28, 0, 0.38, 0.56, 0.42, 0x565b6b).box(0, -0.68, 0.06, 0.44, 0.3, 0.6, 0x6b4a34), at: [-0.27, 0.84, 0] },
    legR: { geo: G().box(0, -0.28, 0, 0.38, 0.56, 0.42, 0x565b6b).box(0, -0.68, 0.06, 0.44, 0.3, 0.6, 0x6b4a34), at: [0.27, 0.84, 0] },
  }),
  // The merge: a sprinting locomotive of a person, all vents, plough and headlamp.
  freight: () => ({
    torso: { geo: G(0.06).box(0, 1.6, 0, 1.15, 1.05, 0.85, COAL, { taper: 1.35 }).box(0, 0.98, 0, 1.12, 0.24, 0.88, ORANGE).box(0, 1.5, 0.5, 1.0, 0.8, 0.3, ORANGE, { taper: 0.5, rx: 0.25 }).box(-0.3, 1.5, 0.66, 0.12, 0.7, 0.12, CREAM, { rx: 0.25 }).box(0.3, 1.5, 0.66, 0.12, 0.7, 0.12, CREAM, { rx: 0.25 }).cyl(-0.38, 2.2, -0.5, 0.17, 0.24, 1.0, 8, STEEL, { rx: -0.35 }).cyl(0.38, 2.2, -0.5, 0.17, 0.24, 1.0, 8, STEEL, { rx: -0.35 }).box(0, 1.6, -0.5, 0.9, 0.7, 0.3, TEAL) },
    head: { geo: G(0.06).box(0, 0.28, 0, 0.66, 0.62, 0.62, TEAL, { taper: 0.84 }).cyl(0, 0.3, 0.34, 0.27, 0.27, 0.16, 10, YELLOW, { rx: Math.PI / 2 }).cyl(0, 0.3, 0.42, 0.2, 0.2, 0.06, 10, 0xfffbe0, { rx: Math.PI / 2, ink: 0, glow: true }), at: [0, 2.16, 0.08] },
    armL: { geo: G(0.06).box(0, -0.24, 0, 0.4, 0.6, 0.42, TEAL).box(0, -0.9, 0.02, 0.76, 0.84, 0.8, YELLOW, { taper: 0.84 }).box(0, -0.72, 0.02, 0.8, 0.14, 0.84, ORANGE), at: [-0.98, 2.04, 0] },
    armR: { geo: G(0.06).box(0, -0.24, 0, 0.4, 0.6, 0.42, TEAL).box(0, -0.9, 0.02, 0.76, 0.84, 0.8, YELLOW, { taper: 0.84 }).box(0, -0.72, 0.02, 0.8, 0.14, 0.84, ORANGE), at: [0.98, 2.04, 0] },
    legL: { geo: G(0.06).box(0, -0.32, 0, 0.44, 0.64, 0.5, 0x24555c).box(0, -0.74, 0.08, 0.5, 0.34, 0.74, CREAM).box(0, -0.9, 0.08, 0.54, 0.08, 0.78, ORANGE), at: [-0.32, 0.95, 0] },
    legR: { geo: G(0.06).box(0, -0.32, 0, 0.44, 0.64, 0.5, 0x24555c).box(0, -0.74, 0.08, 0.5, 0.34, 0.74, CREAM).box(0, -0.9, 0.08, 0.54, 0.08, 0.78, ORANGE), at: [0.32, 0.95, 0] },
  }),
  attendant: () => levy(1),
  booter: () => { const p = levy(1); p.armR.geo.cyl(0, -0.72, 0.2, 0.36, 0.36, 0.16, 8, YELLOW, { rx: 1.57 }); return p; },
  bruiser: () => levy(1.55),
  civ0: () => citizen(0x5b8bd0, 0x3b3f55), civ1: () => citizen(0xe59a86, 0x4a5a48), civ2: () => citizen(0x9cc6a5, 0x6b4a34),
  car: () => ({ torso: { geo: car(0xd95d39) } }), car1: () => ({ torso: { geo: car(0x4c8fb0) } }), car2: () => ({ torso: { geo: car(0xf0e3c0) } }), car3: () => ({ torso: { geo: car(0x6fa86a) } }), car4: () => ({ torso: { geo: car(0xe3a72f) } }),
  crate: () => ({ torso: { geo: G().box(0, 0.7, 0, 1.4, 1.4, 1.4, 0xc08a52).box(0, 0.7, 0, 1.46, 0.2, 1.46, 0x8a5d36, { ink: 0 }).box(0, 1.32, 0, 1.46, 0.16, 1.46, 0x8a5d36, { ink: 0 }).box(0, 0.08, 0, 1.46, 0.16, 1.46, 0x8a5d36, { ink: 0 }) } }),
  barrel: () => ({ torso: { geo: G().cyl(0, 0.7, 0, 0.58, 0.58, 1.4, 9, 0xd95d39).cyl(0, 0.7, 0, 0.62, 0.62, 0.4, 9, CREAM, { ink: 0 }) } }),
  cone: () => ({ torso: { geo: G(0.04).box(0, 0.05, 0, 0.7, 0.1, 0.7, COAL).cyl(0, 0.5, 0, 0.27, 0.05, 0.85, 7, ORANGE).cyl(0, 0.5, 0, 0.2, 0.15, 0.2, 7, CREAM, { ink: 0 }) } }),
  van: () => ({ torso: { geo: wheels(G(0.07).box(0, 1.6, -0.5, 2.2, 2.1, 3.8, 0xf1ead8).box(0, 1.25, 2.05, 2.1, 1.4, 1.3, 0xa23b3b).box(0, 1.65, 2.5, 1.8, 0.6, 0.5, 0x2c3e55).box(0, 1.5, -0.5, 2.26, 0.4, 3.84, 0xa23b3b, { ink: 0 }).box(0.5, 2.95, -1, 1, 0.7, 1, 0xc8a24a).ball(-0.4, 3, -0.2, 0.55, 0.6, 0.55, 0xc8a24a), 1.1, 1.5) } }),
  tram: () => ({ torso: { geo: tram() } }),
  clamp: () => ({ torso: { geo: G().box(0, 0, 0, 0.75, 0.2, 0.75, YELLOW).box(0, 0, 0.3, 0.3, 0.34, 0.3, COAL) } }),
  bolt: () => ({ torso: { geo: G(0.04).box(0, 0, 0, 0.26, 0.26, 0.9, 0xc9a4ff, { glow: true }) } }),
  // Artist's glove lying open, fingers spread, with a drafting-compass clasp.
  glove: () => ({ torso: { geo: G().box(0, 0.5, 0, 0.9, 0.8, 0.36, 0x7446d8).cyl(0, -0.05, 0, 0.5, 0.38, 0.4, 8, CREAM).box(-0.34, 1.1, 0, 0.18, 0.55, 0.26, 0x7446d8, { rz: 0.2 }).box(-0.11, 1.2, 0, 0.18, 0.7, 0.26, 0x7446d8).box(0.12, 1.2, 0, 0.18, 0.7, 0.26, 0x7446d8).box(0.35, 1.1, 0, 0.18, 0.55, 0.26, 0x7446d8, { rz: -0.2 }).box(0.62, 0.55, 0, 0.2, 0.55, 0.26, 0x7446d8, { rz: -0.8 }).box(-0.12, 0.5, 0.2, 0.07, 0.55, 0.06, 0xf0e6ff, { rz: -0.35, ink: 0, glow: true }).box(0.12, 0.5, 0.2, 0.07, 0.55, 0.06, 0xf0e6ff, { rz: 0.35, ink: 0, glow: true }) } }),
  boss: () => boss(),
};

function levy(s: number): Record<string, Part> {
  const khaki = 0xb9a36b, cap = 0xa23b3b, arm = () => G().box(0, -0.24 * s, 0, 0.2 * s, 0.5 * s, 0.22 * s, khaki).box(0, -0.55 * s, 0, 0.2 * s, 0.18 * s, 0.22 * s, 0xf1ead8);
  const leg = () => G().box(0, -0.32 * s, 0, 0.24 * s, 0.64 * s, 0.28 * s, 0x4d4a55).box(0, -0.68 * s, 0.06 * s, 0.27 * s, 0.16 * s, 0.42 * s, 0x2a2a33);
  const armR = arm();
  if (s === 1) armR.cyl(0, -0.66, 0.36, 0.06, 0.07, 0.85, 6, 0xf1ead8, { rx: Math.PI / 2 });
  else armR.box(0, -0.75 * s, 0.1, 0.5 * s, 0.4 * s, 0.5 * s, STEEL);
  return {
    torso: { geo: G().box(0, 1.16 * s, 0, 0.64 * s, 0.74 * s, 0.4 * s, khaki, { taper: s > 1 ? 1.4 : 1.05 }).box(0, 0.8 * s, 0, 0.62 * s, 0.12 * s, 0.42 * s, 0x2a2a33).box(0, 1.18 * s, 0.01, 0.13 * s, 0.9 * s, 0.46 * s, 0xf1ead8, { rz: -0.7 }) },
    head: { geo: G().box(0, 0.22 * s, 0, 0.42, 0.44, 0.42, SKIN).box(0, 0.24 * s, 0.2, 0.44, 0.12, 0.1, 0x2a2a33).box(0, 0.24 * s + 0.24, 0, 0.56, 0.2, 0.54, cap, { taper: 1.15 }).box(0, 0.24 * s + 0.16, 0.34, 0.48, 0.06, 0.26, 0x2a2a33), at: [0, 1.56 * s, 0] },
    armL: { geo: arm(), at: [-0.43 * s, 1.46 * s, 0] }, armR: { geo: armR, at: [0.43 * s, 1.46 * s, 0] },
    legL: { geo: leg(), at: [-0.17 * s, 0.76 * s, 0] }, legR: { geo: leg(), at: [0.17 * s, 0.76 * s, 0] },
  };
}

function citizen(top: number, legs: number): Record<string, Part> {
  const arm = () => G(0.04).box(0, -0.28, 0, 0.17, 0.6, 0.18, top), leg = () => G(0.04).box(0, -0.36, 0, 0.21, 0.74, 0.24, legs);
  return {
    torso: { geo: G(0.04).box(0, 1.1, 0, 0.52, 0.72, 0.34, top) },
    head: { geo: G(0.04).box(0, 0.2, 0, 0.36, 0.4, 0.36, SKIN).box(0, 0.38, -0.04, 0.42, 0.18, 0.42, legs), at: [0, 1.5, 0] },
    armL: { geo: arm(), at: [-0.35, 1.4, 0] }, armR: { geo: arm(), at: [0.35, 1.4, 0] },
    legL: { geo: leg(), at: [-0.14, 0.74, 0] }, legR: { geo: leg(), at: [0.14, 0.74, 0] },
  };
}

function wheels(g: Geo, x: number, z: number): Geo {
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.cyl(a * x, 0.42, b * z, 0.42, 0.42, 0.3, 9, 0x2a2a33, { rz: Math.PI / 2 }).cyl(a * (x + 0.02), 0.42, b * z, 0.2, 0.2, 0.32, 7, 0xd8dde3, { rz: Math.PI / 2, ink: 0 });
  return g;
}
const car = (c: number) => wheels(G(0.06).box(0, 0.8, 0, 1.9, 0.7, 4, c).box(0, 1.45, -0.2, 1.65, 0.7, 2.1, 0x35506b, { taper: 0.82 }).box(0, 1.84, -0.2, 1.4, 0.1, 1.75, c).box(0, 0.62, 2.02, 1.7, 0.2, 0.1, 0xd8dde3).box(-0.65, 0.92, 2.01, 0.34, 0.2, 0.08, 0xfff0b8, { glow: true }).box(0.65, 0.92, 2.01, 0.34, 0.2, 0.08, 0xfff0b8, { glow: true }), 0.92, 1.25);

function tram(): Geo { // built along z, nose at +z
  const g = G(0.07).box(0, 0.35, 0, 2.6, 0.5, 12, 0x3c4658).box(0, 1.3, 0, 3.1, 1.5, 13, 0x2f7f86).box(0, 2.6, 0, 3.0, 1.2, 12.6, 0xf6f1e4).box(0, 3.4, 0, 3.2, 0.4, 13, 0xd95d39).box(0, 1.95, 0, 3.16, 0.18, 13.06, 0xe3a72f, { ink: 0 });
  for (let z = -5.2; z <= 5.3; z += 1.75) g.box(0, 2.62, z, 3.08, 0.85, 1.2, 0x35506b, { ink: 0 });
  return g.box(0, 2.6, 6.3, 2.4, 0.95, 0.2, 0x35506b).box(0, 1.2, 6.55, 0.6, 0.6, 0.14, 0xfff0b8, { glow: true }).box(0, 3.75, 0, 1.4, 0.4, 3, 0x8b97a3);
}

/** The Toll Collector: a drawbridge that got up and walked. */
function boss(): Record<string, Part> {
  const steel = 0x5d7285, brick = 0xb0563f, p: Record<string, Part> = {
    torso: { geo: G(0.1).cyl(0, 3, 0, 2.5, 2.1, 2, 8, steel).cyl(0, 6, 0, 1.9, 2.3, 4.2, 8, brick).cyl(0, 8.3, 0, 2.8, 2.8, 0.6, 8, 0xf1ead8).box(0, 9.8, 0, 3.4, 2.6, 3, 0xe3a72f, { taper: 0.9 }).box(0, 10, 1.3, 2.5, 1.3, 0.6, 0x20243c).box(-0.6, 10.1, 1.63, 0.5, 0.5, 0.06, 0xff5b3a, { glow: true, ink: 0 }).box(0.6, 10.1, 1.63, 0.5, 0.5, 0.06, 0xff5b3a, { glow: true, ink: 0 }).box(0, 11.3, 0, 4, 0.5, 3.6, 0x3c4658).box(-1.9, 6.4, 0, 0.5, 4.6, 1, steel).box(1.9, 6.4, 0, 0.5, 4.6, 1, steel) },
    core: { geo: G(0.08).cyl(0, 0, 0, 2.6, 2.6, 0.9, 10, 0xff8a3a, { glow: true }).cyl(0, 0, 0, 2.7, 2.7, 0.2, 10, 0xfff0b8, { ink: 0, glow: true }), at: [0, 4.2, 0] },
  };
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    p['foot' + i] = { geo: G(0.09).box(0, -0.2, 0.6, 0.9, 0.9, 2.2, steel, { rx: 0.5 }).box(0, -1.7, 1.4, 0.8, 2.4, 0.8, 0x3c4658).box(0, -2.75, 1.5, 1.4, 0.4, 1.7, steel), at: [Math.sin(a) * 1.8, 3, Math.cos(a) * 1.8] };
  }
  const arm = () => {
    const g = G(0.08).box(0, 0, 1.6, 0.9, 0.9, 1.4, 0x3c4658);
    for (let k = 0; k < 8; k++) g.box(0, 0, 2.7 + k * 1.3, 0.5, 0.55, 1.3, k % 2 ? 0xf6f1e4 : 0xd3423a, { ink: 0.05 });
    return g.box(0, 0, 13, 0.7, 0.7, 0.3, 0xffe08a, { glow: true });
  };
  p.arms = { geo: G(0.08).cyl(0, 0, 0, 2.7, 2.7, 0.5, 8, 0x3c4658), at: [0, 2.6, 0] };
  p.armA = { geo: arm(), on: 'arms' }; p.armB = { geo: arm(), on: 'arms' };
  for (let i = 0; i < 3; i++) p['tank' + i] = { geo: G(0.08).cyl(0, 0, 0, 0.95, 0.95, 2.4, 9, 0xffc93d).cyl(0, 1.35, 0, 1.1, 1.0, 0.35, 9, 0x3c4658).cyl(0, -1.35, 0, 1.0, 1.1, 0.35, 9, 0x3c4658).box(0, 0, 0, 0.3, 1.6, 2.0, 0xfff0b8, { ink: 0, glow: true }) };
  return p;
}

export class Models {
  private sources = new Map<string, Record<string, { mesh: Mesh; part: Part }>>();
  constructor(private scene: Scene, private mats: Materials) {}

  make(kind: string): Rig {
    let src = this.sources.get(kind);
    if (!src) {
      src = {};
      for (const [name, part] of Object.entries(MODELS[kind]())) {
        const mesh = part.geo.build(kind + '.' + name, this.scene);
        mesh.material = this.mats.solid; mesh.isVisible = false;
        src[name] = { mesh, part };
      }
      this.sources.set(kind, src);
    }
    const root = new TransformNode(kind, this.scene), body = new TransformNode(kind + '.body', this.scene);
    body.parent = root;
    const parts: Record<string, AbstractMesh> = {};
    for (const [name, { mesh, part }] of Object.entries(src)) {
      const i = mesh.createInstance(name);
      i.parent = part.on ? parts[part.on] : body;
      if (part.at) i.position.set(...part.at);
      i.isPickable = false;
      parts[name] = i;
    }
    return { root, body, parts, dispose: () => root.dispose(false) };
  }
}
