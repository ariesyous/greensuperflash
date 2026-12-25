import '@babylonjs/core/Meshes/instancedMesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { Geo } from './geo';
import type { Materials } from './materials';
import { FADES } from './sight';

export interface Rig { root: TransformNode; body: TransformNode; parts: Record<string, AbstractMesh>;
  /** Only for models that can fade out of the way: how big they are, and how faint to draw them, from 0 to 1. */
  size?: Geo['size']; fade(v: number): void; dispose(): void }
type Part = { geo: Geo; at?: [number, number, number]; on?: string };
const G = (ink = 0.05) => new Geo(ink);

const TEAL = 0x1f9e9a, ORANGE = 0xf47b35, CREAM = 0xf7ecd2, COAL = 0x3a3d47, YELLOW = 0xf6bf26, STEEL = 0x8c98a8, SKIN = 0xd99a6c;

/** Our own cast, assembled from simple shapes. Every model faces +z with its feet at y = 0. */
export const MODELS: Record<string, () => Record<string, Part>> = {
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
  // Surveyor with a head for heights: long violet coat, coral sash, flat eyeshade, drawings rolled on the back.
  plumbline: () => {
    const V = 0x6a48c8, CORAL = 0xff8067, DEEP = 0x3a2a6b;
    const arm = () => G().box(0, -0.26, 0, 0.21, 0.56, 0.23, V).box(0, -0.5, 0, 0.27, 0.12, 0.29, CORAL).box(0, -0.64, 0, 0.2, 0.2, 0.22, CREAM);
    const leg = () => G().box(0, -0.34, 0, 0.22, 0.68, 0.26, CREAM).box(0, -0.7, 0.05, 0.27, 0.18, 0.42, DEEP), armR = arm();
    armR.cyl(0, -0.72, 0.42, 0.07, 0.11, 1.1, 6, CORAL, { rx: Math.PI / 2 }).cyl(0, -0.72, 1.08, 0, 0.09, 0.26, 6, 0xe4d2ff, { rx: Math.PI / 2, glow: true, ink: 0.02 });
    return {
      torso: { geo: G().box(0, 1.24, 0, 0.62, 0.74, 0.4, V, { taper: 1.14 }).box(0, 0.7, -0.05, 0.86, 0.5, 0.56, V, { taper: 0.72 }).box(0, 0.94, 0, 0.66, 0.16, 0.46, CORAL).box(0, 1.34, 0.19, 0.2, 0.52, 0.08, CREAM).box(0, 1.6, 0, 0.5, 0.14, 0.44, DEEP)
        .cyl(-0.2, 1.4, -0.34, 0.12, 0.12, 1.15, 7, CREAM, { rz: 0.35 }).cyl(0.12, 1.36, -0.36, 0.12, 0.12, 1.05, 7, 0xcdb8ff, { rz: 0.35 }).cyl(0.36, 0.66, 0.2, 0.09, 0, 0.3, 6, 0xf6bf26) },
      head: { geo: G().box(0, 0.26, 0, 0.42, 0.46, 0.42, 0x8d5a3b).box(0, 0.5, -0.06, 0.5, 0.2, 0.5, 0x2b2440).cyl(0, 0.68, -0.14, 0.17, 0.2, 0.26, 7, 0x2b2440).box(0, 0.44, 0.3, 0.56, 0.06, 0.4, 0xc9a4ff, { glow: true, ink: 0.03 }).box(0, 0.44, 0, 0.5, 0.1, 0.5, CORAL), at: [0, 1.66, 0] },
      armL: { geo: arm(), at: [-0.44, 1.52, 0] }, armR: { geo: armR, at: [0.44, 1.52, 0] }, legL: { geo: leg(), at: [-0.16, 0.8, 0] }, legR: { geo: leg(), at: [0.16, 0.8, 0] },
      sheet: { geo: G(0.03).box(0, 0, 0, 1.7, 0.05, 1.3, 0xb48bff, { glow: true }).box(0, 0.03, 0, 1.5, 0.03, 0.05, CREAM, { glow: true, ink: 0 }).box(0, 0.03, 0, 0.05, 0.03, 1.1, CREAM, { glow: true, ink: 0 }).box(0, 0.03, 0.4, 1.5, 0.03, 0.04, CREAM, { glow: true, ink: 0 }), at: [0, 0, 0] },
    };
  },
  // The Tow Crew: a rival outfit in hazard orange and navy.
  tow: () => levy(1, 0xe8752f, 0x24406b), towBig: () => levy(1.55, 0xe8752f, 0x24406b),
  thief: () => { const p = levy(1, 0x4a4a58, 0x20202a); p.torso.geo.ball(0, 1.3, -0.5, 0.46, 0.5, 0.42, 0xe85d75, { n: 7 }).box(0, 1.62, -0.5, 0.3, 0.12, 0.3, YELLOW); return p; },
  lt2: () => adjuster(),
  truck: () => ({ torso: { geo: wheels(G(0.08).box(0, 1.5, 1.9, 2.4, 2, 1.9, 0xe8752f).box(0, 2, 2.6, 2.1, 0.8, 0.7, 0x2c3e55).box(0, 0.95, -0.9, 2.3, 0.7, 4, 0x24406b).box(0, 2.1, -1.5, 0.4, 2.8, 0.4, STEEL, { rx: -0.55 }).cyl(0, 2.6, -2.7, 0.3, 0.3, 0.3, 8, YELLOW).box(0, 0.8, 3, 2.7, 0.8, 0.4, STEEL).box(-0.6, 2.7, 1.9, 0.5, 0.3, 0.5, 0xffd34d, { glow: true }).box(0.6, 2.7, 1.9, 0.5, 0.3, 0.5, 0xff5b3a, { glow: true }).box(-0.8, 1.2, 2.9, 0.4, 0.3, 0.1, 0xfff0b8, { glow: true }).box(0.8, 1.2, 2.9, 0.4, 0.3, 0.1, 0xfff0b8, { glow: true }), 1.15, 1.7) } }),
  parcel: () => ({ torso: { geo: G(0.07).box(0, 0.7, 0, 1.3, 1.2, 1.3, 0xc08a52).box(0, 0.7, 0, 0.3, 1.26, 1.36, 0xd3423a, { ink: 0 }).box(0, 0.7, 0, 1.36, 1.26, 0.3, 0xd3423a, { ink: 0 }).cyl(0, 1.5, 0, 0.44, 0.44, 0.3, 9, CREAM).box(0, 1.68, 0.12, 0.08, 0.06, 0.34, 0xff5b3a, { glow: true, ink: 0 }).ball(0, 1.9, 0, 0.16, 0.16, 0.16, 0xff5b3a, { n: 6, glow: true }) } }),
  tomato: () => ({ torso: { geo: G(0.04).ball(0, 0, 0, 0.24, 0.22, 0.24, 0xe23c3c, { n: 6 }) } }),
  meteor: () => ({ torso: { geo: G(0.08).ball(0, 0, 0, 0.9, 1, 0.9, 0xff8a3a, { n: 6, glow: true }).ball(0, 0.9, 0, 0.6, 1.2, 0.6, 0xffd34d, { n: 5, glow: true }) } }),
  attendant: () => levy(1),
  booter: () => { const p = levy(1); p.armR.geo.cyl(0, -0.72, 0.2, 0.36, 0.36, 0.16, 8, YELLOW, { rx: 1.57 }); return p; },
  bruiser: () => levy(1.55),
  // Carries a chunk of striped car-park barrier as a shield.
  barrier: () => { const p = levy(1.1), g = p.armL.geo; for (let k = 0; k < 5; k++) g.box(0.42, -0.75 + k * 0.36, 0.62, 1.5, 0.36, 0.14, k % 2 ? 0xf6f1e4 : 0xd3423a, { ink: 0.04 }); g.box(0.42, 0, 0.72, 0.5, 0.3, 0.1, YELLOW); return p; },
  // Runs head down with a traffic bollard for a helmet.
  charger: () => { const p = levy(1.25); p.head.geo.cyl(0, 0.62, 0.05, 0.42, 0.3, 0.8, 8, ORANGE).cyl(0, 0.66, 0.05, 0.4, 0.36, 0.22, 8, CREAM, { ink: 0 }); p.torso.geo.box(0, 1.6, 0.05, 1.15, 0.4, 0.75, STEEL); return p; },
  // Paperwork that protects: a lanky clerk with a glowing receipt roll.
  clerk: () => { const p = levy(0.95); p.torso.geo.box(0, 1.1, 0.02, 0.66, 0.8, 0.44, 0x4a7a5c); p.armR.geo.cyl(0, -0.62, 0.32, 0.26, 0.26, 0.5, 8, CREAM, { rz: Math.PI / 2 }).box(0, -0.95, 0.5, 0.4, 0.7, 0.05, 0x8dffb0, { glow: true, ink: 0.03 }); return p; },
  drone: () => ({
    torso: { geo: G().box(0, 0.6, 0, 0.9, 0.5, 0.9, 0xa23b3b, { taper: 0.8 }).ball(0, 0.35, 0.3, 0.26, 0.26, 0.26, 0xffd34d, { n: 6, glow: true }).box(0, 0.15, 0, 0.5, 0.3, 0.5, YELLOW).box(0, 0.7, 0, 2, 0.12, 0.16, COAL).box(0, 0.7, 0, 0.16, 0.12, 2, COAL) },
    armL: { geo: G(0.03).box(0, 0, 0, 1, 0.05, 0.16, CREAM), at: [-1, 0.82, 0] }, armR: { geo: G(0.03).box(0, 0, 0, 1, 0.05, 0.16, CREAM), at: [1, 0.82, 0] },
    legL: { geo: G(0.03).box(0, 0, 0, 1, 0.05, 0.16, CREAM), at: [0, 0.82, 1] }, legR: { geo: G(0.03).box(0, 0, 0, 1, 0.05, 0.16, CREAM), at: [0, 0.82, -1] },
    head: { geo: G(0.03).cyl(0, 0.16, 0, 0.06, 0.06, 0.4, 4, COAL), at: [0, 0.8, 0] },
  }),
  // Carries a winch drum on the hip and a hook on a pole.
  repo: () => { const p = levy(1.12, 0x7d8f5a, 0x2c5a52); p.torso.geo.cyl(-0.5, 0.95, -0.1, 0.34, 0.34, 0.42, 9, STEEL, { rz: Math.PI / 2 }).cyl(-0.5, 0.95, -0.1, 0.24, 0.24, 0.5, 9, ORANGE, { rz: Math.PI / 2, ink: 0 }); p.armR.geo.cyl(0, -0.82, 0.6, 0.08, 0.08, 1.5, 6, COAL, { rx: Math.PI / 2 }).box(0, -0.82, 1.42, 0.5, 0.14, 0.16, YELLOW).box(0.2, -0.82, 1.6, 0.12, 0.14, 0.4, YELLOW).box(-0.2, -0.82, 1.6, 0.12, 0.14, 0.4, YELLOW); return p; },
  // The Levy's best: a long red coat, brass goggles and a jet pack that never lets up.
  collector: () => { const p = levy(1.15, 0x8c1f35, 0x1f1a2e); for (const s of [-0.27, 0.27]) p.torso.geo.cyl(s, 1.25, -0.52, 0.22, 0.22, 0.95, 8, STEEL).cyl(s, 0.72, -0.52, 0.13, 0.24, 0.26, 8, COAL).cyl(s, 0.45, -0.52, 0, 0.17, 0.42, 6, 0xffb04a, { glow: true, ink: 0 }); p.torso.geo.box(0, 0.62, -0.1, 0.92, 0.7, 0.62, 0x8c1f35, { taper: 0.72 }).box(0, 1.35, -0.5, 0.3, 0.3, 0.34, YELLOW); p.head.geo.box(0, 0.36, 0.28, 0.56, 0.2, 0.14, 0xffe08a, { glow: true, ink: 0.03 }); p.armR.geo.cyl(0, -0.8, 0.5, 0.07, 0.07, 1.2, 6, COAL, { rx: Math.PI / 2 }).cyl(0, -0.8, 1.2, 0.34, 0.34, 0.1, 9, YELLOW, { rx: Math.PI / 2 }); return p; },
  // A stack of traffic cones on the back, and one for a hat.
  coner: () => { const p = levy(0.95, 0xd9c27a, ORANGE); for (let k = 0; k < 3; k++) p.torso.geo.cyl(0, 0.95 + k * 0.34, -0.48, 0.36 - k * 0.02, 0.12, 0.62, 7, k % 2 ? CREAM : ORANGE); p.head.geo.cyl(0, 0.78, 0, 0.34, 0.06, 0.7, 8, ORANGE).cyl(0, 0.76, 0, 0.26, 0.2, 0.16, 8, CREAM, { ink: 0 }); return p; },
  mine: () => ({ torso: { geo: G(0.05).box(0, 0.06, 0, 1.05, 0.12, 1.05, COAL).cyl(0, 0.62, 0, 0.42, 0.12, 1.05, 8, 0xe23c3c).cyl(0, 0.6, 0, 0.34, 0.24, 0.26, 8, CREAM, { ink: 0 }).ball(0, 1.24, 0, 0.17, 0.17, 0.17, 0xffe08a, { n: 6, glow: true }) } }),
  lt3: () => surgePrice(),
  impounder: () => impounder(),
  chief: () => chief(),
  // The mainland: things to ride, things to break, and pads that throw you upwards. Vehicles face +z and are flat on top, to stand on.
  lorry: () => ({ torso: { geo: lorry(0x2f7f86, 0xf6f1e4) } }),
  engine: () => ({ torso: { geo: engine(0x3c5a78) } }), engineHot: () => ({ torso: { geo: engine(0xd3423a) } }),
  wagon0: () => ({ torso: { geo: wagon(0x9a4a38) } }), wagon1: () => ({ torso: { geo: wagon(0x5f8a5a) } }), wagon2: () => ({ torso: { geo: wagon(0xc08a3a) } }),
  turntable: () => { const g = G(0.05).cyl(0, 0.07, 0, 5.5, 5.5, 0.14, 20, 0x8a6a4a).box(0, 0.16, 0, 3.2, 0.06, 10.8, 0x5c4a3c, { ink: 0 }); for (const s of [-0.85, 0.85]) g.box(s, 0.22, 0, 0.2, 0.08, 10.8, 0xc7ccd6, { ink: 0 }); for (let k = 0; k < 8; k++) g.box(Math.sin(k * 0.785) * 4.7, 0.16, Math.cos(k * 0.785) * 4.7, 0.5, 0.05, 1.1, k % 2 ? YELLOW : 0xd3423a, { ry: k * 0.785, ink: 0 }); return { torso: { geo: g } }; },
  lift: () => ({ torso: { geo: G(0.05).cyl(0, 0.08, 0, 1.7, 1.6, 0.16, 14, 0x3c4658).cyl(0, 0.17, 0, 1.3, 1.3, 0.06, 14, 0x4fd0c8, { ink: 0, glow: true }).box(0, 0.22, 0.2, 0.3, 0.04, 1.3, CREAM, { ink: 0 }).box(0.25, 0.22, 0.6, 0.24, 0.04, 0.7, CREAM, { ry: -0.8, ink: 0 }).box(-0.25, 0.22, 0.6, 0.24, 0.04, 0.7, CREAM, { ry: 0.8, ink: 0 }) }, head: { geo: G(0).cyl(0, 0, 0, 1.45, 1.45, 0.08, 14, 0x8ff0e6, { glow: true, ink: 0 }).cyl(0, 0.03, 0, 1.2, 1.2, 0.1, 14, 0x3c4658, { ink: 0 }), at: [0, 0.5, 0] } }),
  gun: () => gun(0xd3423a, 0xff7a5a), gunOurs: () => gun(TEAL, 0x8ff0e6),
  tollTruck: () => ({ torso: { geo: lorry(0xa23b3b, YELLOW).cyl(1.42, 1.9, -0.9, 0.8, 0.8, 0.1, 10, CREAM, { rz: Math.PI / 2 }).cyl(-1.42, 1.9, -0.9, 0.8, 0.8, 0.1, 10, CREAM, { rz: Math.PI / 2 }).box(0, 3.3, 2.6, 0.9, 0.3, 0.4, 0xff5b3a, { glow: true }) } }),
  convoyOff: () => ({ torso: { geo: G(0.08).box(0, 0.7, -0.8, 2.6, 1.2, 5, 0x4a3038, { rz: 0.14 }).box(0.3, 0.9, 2.6, 2.3, 1.4, 1.8, 0x3a3038, { rz: -0.2 }).cyl(1.8, 0.4, 1, 0.45, 0.45, 0.3, 9, 0x2a2a33).box(-0.6, 1.4, -1.4, 1.2, 0.7, 1.4, YELLOW, { rz: 0.4 }) } }),
  coupling: () => ({ torso: { geo: G(0.06).box(0, 0, 0, 0.7, 0.6, 1.2, YELLOW, { glow: true }).cyl(0, 0.5, 0, 0.5, 0.5, 0.2, 10, 0xd3423a).cyl(0, 0.5, 0, 0.2, 0.2, 0.3, 8, 0xffe08a, { glow: true, ink: 0 }) } }),
  alarm: () => ({ torso: { geo: G(0.06).box(0, 1, 0, 1.1, 2, 0.9, 0xa23b3b).box(0, 1.2, 0.47, 0.7, 0.9, 0.06, 0xffe08a, { glow: true, ink: 0 }).box(0, 2.08, 0, 1.3, 0.18, 1.1, COAL) }, head: { geo: G(0.05).cyl(0, 0.3, 0, 0.42, 0.34, 0.5, 8, 0xff5b3a, { glow: true }).box(0, 0.3, 0.4, 0.4, 0.3, 0.4, CREAM, { glow: true, ink: 0.03 }), at: [0, 2.2, 0] } }),
  alarmOff: () => ({ torso: { geo: G(0.06).box(0, 0.6, 0, 1.1, 1.2, 0.9, 0x5a4048, { rz: 0.12 }).box(0.8, 0.25, 0.4, 0.9, 0.5, 0.7, 0x3a3038, { ry: 0.7 }) } }),
  lt0: () => bigFine(), lt1: () => lateFee(),
  blimp: () => ({
    torso: { geo: G(0.12).ball(0, 1, 0, 2.6, 2.4, 6.6, 0xa23b3b, { n: 10 }).cyl(0, 1, 0.8, 2.72, 2.72, 1.1, 10, CREAM, { rx: Math.PI / 2 }).box(0, -2, 0.6, 1.8, 1.2, 3.4, COAL).box(0, -1.9, 1.2, 1.9, 0.5, 1.8, 0xffe39a, { glow: true, ink: 0 }).box(0, 1, -6, 0.3, 4.4, 2.2, YELLOW).box(0, 1, -6, 4.4, 0.3, 2.2, YELLOW) },
    prop: { geo: G(0.05).box(0, 0, 0, 2.2, 0.3, 0.1, CREAM), at: [0, -2, -1.4] },
  }),
  // A parking meter wired to a time lock.
  meter: () => ({ torso: { geo: G(0.07).cyl(0, 0.9, 0, 0.16, 0.2, 1.8, 6, COAL).box(0, 2.2, 0, 1, 1.2, 0.7, 0xa23b3b, { taper: 0.9 }).cyl(0, 2.9, 0, 0.5, 0.35, 0.4, 8, YELLOW).box(0, 2.3, 0.36, 0.7, 0.5, 0.06, 0xff7a5a, { glow: true, ink: 0 }).box(0, 0.3, 0, 1.5, 0.5, 0.4, YELLOW, { rz: 0.2 }) } }),
  meterOff: () => ({ torso: { geo: G(0.07).cyl(0, 0.5, 0, 0.16, 0.2, 1, 6, COAL).box(0.5, 0.4, 0, 1, 0.8, 0.7, 0x6b7080, { rz: 0.7 }) } }),
  // What the Levy has put up around town. Always red and yellow, so it reads as theirs.
  toll: () => ({ torso: { geo: G(0.05).cyl(0, 0.6, 0, 0.09, 0.11, 1.2, 6, COAL).box(0, 1.5, 0, 0.56, 0.7, 0.42, 0xd3423a, { taper: 0.9 }).cyl(0, 1.92, 0, 0.28, 0.16, 0.2, 8, YELLOW).box(0, 1.6, 0.22, 0.36, 0.24, 0.05, 0xffe08a, { glow: true, ink: 0 }) } }),
  tollOff: () => ({ torso: { geo: G(0.05).cyl(0.06, 0.28, 0, 0.09, 0.11, 0.56, 6, COAL, { rz: -0.3 }).box(0.6, 0.24, 0.15, 0.56, 0.7, 0.42, 0x7a4a48, { rz: 1.4, ry: 0.5 }) } }),
  camera: () => ({ torso: { geo: G(0.06).cyl(0, 2.1, 0, 0.11, 0.15, 4.2, 6, COAL).box(0, 0.12, 0, 0.6, 0.24, 0.6, YELLOW).box(0, 4.35, 0.25, 0.56, 0.52, 1.1, 0xd3423a, { rx: 0.25 }).box(0, 4.15, 0.88, 0.34, 0.34, 0.1, 0xff5b3a, { glow: true, rx: 0.25 }).box(0, 4.72, 0.2, 0.7, 0.1, 1.3, YELLOW, { rx: 0.25 }) } }),
  cameraOff: () => ({ torso: { geo: G(0.06).cyl(0, 0.5, 0, 0.12, 0.15, 1, 6, COAL).box(0, 0.12, 0, 0.6, 0.24, 0.6, YELLOW).cyl(0.7, 0.55, 0.3, 0.11, 0.11, 1.9, 6, COAL, { rz: 1.1 }).box(1.5, 0.28, 0.6, 0.56, 0.52, 1, 0x7a4a48, { ry: 0.7 }) } }),
  billboard: () => ({ torso: { geo: billboard(false) } }), billboardOff: () => ({ torso: { geo: billboard(true) } }),
  snack: () => ({ torso: { geo: G().cyl(0, 0.75, 0, 0.42, 0.34, 1.1, 8, 0xe85d75).cyl(0, 0.75, 0, 0.44, 0.4, 0.4, 8, CREAM, { ink: 0 }).cyl(0, 1.35, 0, 0.46, 0.46, 0.14, 8, CREAM).cyl(0.12, 1.7, 0, 0.05, 0.05, 0.7, 5, ORANGE, { rz: -0.2 }) } }),
  hoop: () => hoop(0xffd34d), hoopNext: () => hoop(0x4fd0c8),
  booth: () => ({
    torso: { geo: G(0.08).box(0, 1.5, 0, 2.4, 3, 2.4, 0xa23b3b).box(0, 2, 0, 2.5, 1.1, 2.5, 0x35506b, { ink: 0 }).box(0, 3.2, 0, 3.1, 0.4, 3.1, CREAM).box(0, 3.8, 0, 1.6, 0.8, 0.4, YELLOW).box(0, 3.8, 0.22, 1.1, 0.4, 0.06, 0xff7a5a, { glow: true, ink: 0 }) },
    arm: { geo: pole(), at: [1.4, 1.2, 0] },
  }),
  // The snack-and-upgrades cart.
  cart: () => ({ torso: { geo: wheels(G(0.07).box(0, 1.2, 0, 2.6, 1.3, 1.5, TEAL).box(0, 1.9, 0, 2.8, 0.14, 1.8, CREAM).box(-1.2, 2.7, 0, 0.1, 1.8, 0.1, COAL).box(1.2, 2.7, 0, 0.1, 1.8, 0.1, COAL), 1, 0.6).cyl(0, 3.9, 0, 2, 0.1, 0.9, 8, ORANGE).box(0, 1.2, 0.78, 1.4, 0.7, 0.06, 0xffe39a, { glow: true, ink: 0.03 }).cyl(-0.7, 2.2, 0, 0.2, 0.16, 0.5, 6, 0xe85d75).cyl(0, 2.2, 0, 0.2, 0.16, 0.5, 6, YELLOW).cyl(0.7, 2.2, 0, 0.2, 0.16, 0.5, 6, 0x6fa86a) } }),
  bang: () => ({ torso: { geo: G(0.08).box(0, 0.62, 0, 0.26, 0.8, 0.26, 0xffd34d, { glow: true, taper: 1.6 }).box(0, 0, 0, 0.28, 0.28, 0.28, 0xffd34d, { glow: true }) } }),
  ward: () => { const g = G(0.03); for (let i = 0; i < 6; i++) g.box(Math.sin(i * 1.047) * 1.1, 0.12, Math.cos(i * 1.047) * 1.1, 0.7, 0.1, 0.18, 0x8dffb0, { ry: i * 1.047, glow: true }); return { torso: { geo: g } }; },
  star: () => ({ torso: { geo: G(0.05).cyl(0, 0.3, 0, 0.3, 0, 0.45, 4, YELLOW, { glow: true }).cyl(0, -0.15, 0, 0, 0.3, 0.45, 4, YELLOW, { glow: true }) } }),
  plane: () => ({ torso: { geo: G(0.03).wedge(0, 0, 0, 0.9, 0.12, 1, 0xc9a4ff, { ry: Math.PI, glow: true }).box(0, -0.1, 0, 0.08, 0.26, 0.9, 0x8a5cf0, { glow: true }) } }),
  wave: () => ({ torso: { geo: G(0.05).box(0, 0, 0, 3.2, 1.8, 0.2, 0xffe9a8, { glow: true }).box(0, 0, -0.5, 2.4, 1.3, 0.2, YELLOW, { glow: true }) } }),
  civ0: () => citizen(0x5b8bd0, 0x3b3f55), civ1: () => citizen(0xe59a86, 0x4a5a48), civ2: () => citizen(0x9cc6a5, 0x6b4a34),
  car: () => ({ torso: { geo: car(0xd95d39) } }), car1: () => ({ torso: { geo: car(0x4c8fb0) } }), car2: () => ({ torso: { geo: car(0xf0e3c0) } }), car3: () => ({ torso: { geo: car(0x6fa86a) } }), car4: () => ({ torso: { geo: car(0xe3a72f) } }),
  // What is left of a car: a sagging black shell on bare rims.
  wreck: () => ({ torso: { geo: G(0.06).box(0, 0.6, 0, 1.9, 0.6, 3.9, 0x3b3640, { rz: 0.05 }).box(0.1, 1.12, -0.25, 1.5, 0.55, 1.9, 0x26232b, { taper: 0.74, rz: 0.12 }).box(0, 0.95, 1.5, 1.6, 0.12, 1.1, 0x5a4a44, { rx: -0.45 }).box(-0.5, 0.92, 1.35, 0.5, 0.3, 0.5, 0xff7a3a, { glow: true, ink: 0 }).cyl(0.9, 0.3, -1.2, 0.3, 0.3, 0.2, 7, 0x6b7080, { rz: 1.2 }).cyl(-0.9, 0.32, 1.2, 0.32, 0.32, 0.22, 7, 0x6b7080, { rz: 1.57 }) } }),
  // Home-made placards for a hero the neighbourhood likes.
  signquickstep: () => placard(TEAL, ORANGE), signtonnage: () => placard(YELLOW, COAL), signplumbline: () => placard(0x6a48c8, 0xff8067), signfreight: () => placard(ORANGE, TEAL),
  crate: () => ({ torso: { geo: G().box(0, 0.7, 0, 1.4, 1.4, 1.4, 0xc08a52).box(0, 0.7, 0, 1.46, 0.2, 1.46, 0x8a5d36, { ink: 0 }).box(0, 1.32, 0, 1.46, 0.16, 1.46, 0x8a5d36, { ink: 0 }).box(0, 0.08, 0, 1.46, 0.16, 1.46, 0x8a5d36, { ink: 0 }) } }),
  barrel: () => ({ torso: { geo: G().cyl(0, 0.7, 0, 0.58, 0.58, 1.4, 9, 0xd95d39).cyl(0, 0.7, 0, 0.62, 0.62, 0.4, 9, CREAM, { ink: 0 }) } }),
  cone: () => ({ torso: { geo: G(0.04).box(0, 0.05, 0, 0.7, 0.1, 0.7, COAL).cyl(0, 0.5, 0, 0.27, 0.05, 0.85, 7, ORANGE).cyl(0, 0.5, 0, 0.2, 0.15, 0.2, 7, CREAM, { ink: 0 }) } }),
  van: () => ({ torso: { geo: wheels(G(0.07).box(0, 1.6, -0.5, 2.2, 2.1, 3.8, 0xf1ead8).box(0, 1.25, 2.05, 2.1, 1.4, 1.3, 0xa23b3b).box(0, 1.65, 2.5, 1.8, 0.6, 0.5, 0x2c3e55).box(0, 1.5, -0.5, 2.26, 0.4, 3.84, 0xa23b3b, { ink: 0 }).box(0.5, 2.95, -1, 1, 0.7, 1, 0xc8a24a).ball(-0.4, 3, -0.2, 0.55, 0.6, 0.55, 0xc8a24a), 1.1, 1.5) } }),
  tram: () => ({ torso: { geo: tram() } }),
  ram: () => { const g = G(0.08).box(0, 1.1, 0, 4.2, 2.2, 3, STEEL).box(0, 0.15, 0, 4.4, 0.3, 3.2, COAL, { ink: 0.04 }).box(0, 3.6, 0, 1.5, 3, 1.5, 0xb9c1c9); for (const s of [-1, 1]) g.box(s * 1.4, 1.1, -1.55, 0.5, 1.7, 0.1, YELLOW, { ink: 0 }); return { torso: { geo: g.cyl(0, 1.2, -1.58, 0.75, 0.75, 0.14, 10, YELLOW, { rx: Math.PI / 2, ink: 0.04 }) } }; },
  cups: () => { const g = G(0.06).cyl(0, 0.22, 0, 2.4, 2.4, 0.2, 14, CREAM).cyl(0, 0.34, 0, 0.5, 0.4, 0.4, 8, YELLOW); [0xe85d75, 0x4fb8c4, 0xf2a03d].forEach((c, k) => { const a = k * 2.094, x = Math.sin(a) * 1.45, z = Math.cos(a) * 1.45; g.cyl(x, 0.62, z, 0.5, 0.72, 0.62, 9, c).cyl(x, 0.95, z, 0.58, 0.58, 0.06, 9, CREAM, { ink: 0 }).box(x * 1.55, 0.65, z * 1.55, 0.2, 0.35, 0.2, c, { ry: a, ink: 0.03 }); }); return { torso: { geo: g } }; },
  motor: () => ({ torso: { geo: G(0.07).box(0, 0.25, 0, 2.2, 0.5, 2, COAL).box(0, 1.15, 0, 1.7, 1.4, 1.5, 0x9b7fd1).cyl(0, 1.2, 0.85, 0.62, 0.62, 0.3, 10, YELLOW, { rx: Math.PI / 2 }).cyl(0, 1.2, 1.02, 0.25, 0.25, 0.2, 8, COAL, { rx: Math.PI / 2 }).cyl(0.5, 2.1, -0.3, 0.16, 0.2, 0.7, 6, STEEL).box(-0.4, 1.95, 0, 0.5, 0.25, 0.7, 0xd3423a) } }),
  motorOff: () => ({ torso: { geo: G(0.07).box(0, 0.25, 0, 2.2, 0.5, 2, COAL).box(0.1, 0.7, 0, 1.6, 0.6, 1.4, 0x5b4d78, { rz: 0.25 }).cyl(-0.9, 0.4, 1, 0.62, 0.62, 0.25, 10, YELLOW, { rx: 0.4 }) } }),
  blockade: () => { const g = G(0.07); for (const z of [-2.4, 0, 2.4]) { g.box(0, 0.8, z, 0.35, 1.6, 0.35, COAL); } for (const y of [0.65, 1.3]) for (let k = 0; k < 6; k++) g.box(0, y, -2.65 + k * 1.06, 0.28, 0.45, 1.06, k % 2 ? CREAM : 0xd3423a, { ink: 0.04 }); return { torso: { geo: g.box(-0.2, 1.9, 0, 0.12, 0.8, 2.2, YELLOW).box(-0.28, 1.9, 0, 0.05, 0.18, 1.6, COAL, { ink: 0 }) } }; },
  blockadeOff: () => { const g = G(0.05); for (let k = 0; k < 7; k++) g.box(((k * 7) % 5) * 0.5 - 1, 0.14, -2.6 + k * 0.85, 0.28, 0.2, 1.1, k % 2 ? CREAM : 0xd3423a, { ry: k * 1.3 }); return { torso: { geo: g } }; },
  placard0: () => ({ torso: { geo: sign(0xf6bf26) } }), placard1: () => ({ torso: { geo: sign(0xf6f1e4) } }), placard2: () => ({ torso: { geo: sign(0xe85d75) } }),
  furnace: () => ({ torso: { geo: G(0).box(0, 0, 0, 4.4, 1, 0.3, 0xffa03a, { glow: true }).box(0, 0.05, -0.1, 3.2, 0.55, 0.3, 0xffe39a, { glow: true }) } }),
  vault: () => { const g = G(0.06).cyl(0, 0, 0, 1.75, 1.75, 0.5, 12, STEEL, { rx: Math.PI / 2 }).cyl(0, 0, 0.2, 1.35, 1.35, 0.3, 12, 0xb9c1c9, { rx: Math.PI / 2 }).cyl(0, 0, 0.42, 0.34, 0.34, 0.3, 8, YELLOW, { rx: Math.PI / 2 }); for (let k = 0; k < 3; k++) g.box(0, 0, 0.45, 1.9, 0.16, 0.16, YELLOW, { rz: k * 1.047, ink: 0.03 }); return { torso: { geo: g } }; },
  vaultOff: () => { const g = G(0.06).cyl(0, 0, -0.1, 1.75, 1.75, 0.3, 12, STEEL, { rx: Math.PI / 2 }).cyl(0, 0, 0.1, 1.3, 1.3, 0.1, 12, 0x20243c, { rx: Math.PI / 2, ink: 0 }).cyl(1.9, -0.1, 0.9, 1.35, 1.35, 0.35, 12, 0xb9c1c9, { rx: Math.PI / 2, ry: 1.2 }); return { torso: { geo: g.box(-0.2, -0.7, 0.3, 0.9, 0.5, 0.6, YELLOW) } }; },
  ship: () => ({ torso: { geo: freighter() } }),
  boiler: () => ({ torso: { geo: G(0.07).cyl(0, 0.2, 0, 1.45, 1.45, 0.4, 9, COAL).cyl(0, 1.3, 0, 1.15, 1.15, 2, 9, 0xd3423a).cyl(0, 1.3, 0, 1.2, 1.2, 0.3, 9, YELLOW, { ink: 0 }).box(0, 1.1, 1.05, 0.9, 0.8, 0.3, COAL).box(0, 1.1, 1.18, 0.6, 0.5, 0.12, 0xffa03a, { ink: 0, glow: true }).cyl(0, 2.9, 0, 0.5, 0.42, 1.3, 8, CREAM).cyl(0, 3.4, 0, 0.52, 0.52, 0.3, 8, COAL) } }),
  boilerOff: () => ({ torso: { geo: G(0.07).cyl(0, 0.2, 0, 1.45, 1.45, 0.4, 9, COAL).cyl(0, 0.75, 0, 1.1, 1.3, 0.9, 7, 0x5a3b3a, { rz: 0.12 }).cyl(1.1, 0.35, 0.8, 0.45, 0.42, 1.3, 8, 0x8b8577, { rz: 1.4, ry: 0.6 }) } }),
  cargo: () => { const g = G(0.08).box(0, 0, 0, 2.3, 2.3, 4.6, 0xd95d39); for (let k = -2; k < 3; k++) g.box(0, 0, k * 0.9, 2.42, 2, 0.35, 0xa8432a, { ink: 0 }); return { torso: { geo: g.box(0, 1.2, 0, 2.4, 0.16, 4.7, COAL, { ink: 0 }).box(0, -1.14, 0, 2.4, 0.16, 4.7, COAL, { ink: 0 }).box(0, 1.6, 0, 0.5, 0.7, 0.9, YELLOW) } }; },
  clamp: () => ({ torso: { geo: G().box(0, 0, 0, 0.75, 0.2, 0.75, YELLOW).box(0, 0, 0.3, 0.3, 0.34, 0.3, COAL) } }),
  bolt: () => ({ torso: { geo: G(0.04).box(0, 0, 0, 0.26, 0.26, 0.9, 0xc9a4ff, { glow: true }) } }),
  // Artist's glove lying open, fingers spread, with a drafting-compass clasp.
  glove: () => ({ torso: { geo: G().box(0, 0.5, 0, 0.9, 0.8, 0.36, 0x7446d8).cyl(0, -0.05, 0, 0.5, 0.38, 0.4, 8, CREAM).box(-0.34, 1.1, 0, 0.18, 0.55, 0.26, 0x7446d8, { rz: 0.2 }).box(-0.11, 1.2, 0, 0.18, 0.7, 0.26, 0x7446d8).box(0.12, 1.2, 0, 0.18, 0.7, 0.26, 0x7446d8).box(0.35, 1.1, 0, 0.18, 0.55, 0.26, 0x7446d8, { rz: -0.2 }).box(0.62, 0.55, 0, 0.2, 0.55, 0.26, 0x7446d8, { rz: -0.8 }).box(-0.12, 0.5, 0.2, 0.07, 0.55, 0.06, 0xf0e6ff, { rz: -0.35, ink: 0, glow: true }).box(0.12, 0.5, 0.2, 0.07, 0.55, 0.06, 0xf0e6ff, { rz: 0.35, ink: 0, glow: true }) } }),
  boss: () => boss(),
};

function levy(s: number, khaki = 0xb9a36b, cap = 0xa23b3b): Record<string, Part> {
  const arm = () => G().box(0, -0.24 * s, 0, 0.2 * s, 0.5 * s, 0.22 * s, khaki).box(0, -0.55 * s, 0, 0.2 * s, 0.18 * s, 0.22 * s, 0xf1ead8);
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

/** The smuggler's ship: a flat deck to fight on, with nothing on it that looks solid but is not. */
function freighter(): Geo {
  const g = G(0.1).box(0, 0.6, 0, 9, 3.1, 26, 0x3a4a5e).wedge(0, -0.9, 15.4, 8.6, 3, 5, 0x3a4a5e, { ry: Math.PI }).box(0, -0.4, 0, 9.1, 0.7, 26.1, 0xa23b3b, { ink: 0 }).box(0, 2.16, 0, 8.7, 0.1, 25.7, 0xb08b63, { ink: 0 });
  for (let z = -12; z < 13; z += 1.6) g.box(0, 2.215, z, 8.7, 0.02, 0.1, 0x8a6a48, { ink: 0 });
  for (const s of [-1, 1]) { g.box(s * 4.45, 2.28, 0, 0.16, 0.18, 26, YELLOW, { ink: 0.03 }); for (let z = -10; z < 12; z += 4) g.cyl(s * 4.56, 1.1, z, 0.4, 0.4, 0.12, 8, 0x9fd3d6, { rz: Math.PI / 2, ink: 0.04 }); }
  return g.box(0, 1.2, -13.06, 5, 0.8, 0.08, CREAM, { ink: 0 }).box(0, 2.27, 4.5, 2.4, 0.06, 2.4, YELLOW, { ink: 0 }).box(0, 2.29, 4.5, 1.7, 0.06, 1.7, 0xb08b63, { ink: 0 });
}

function hoop(c: number): Record<string, Part> {
  const g = G(0.07);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; g.box(Math.sin(a) * 3.2, Math.cos(a) * 3.2, 0, 1.75, 0.34, 0.34, c, { rz: -a, glow: true }); }
  return { torso: { geo: g } };
}
function placard(a: number, b: number): Record<string, Part> {
  return { torso: { geo: G(0.04).box(0, 0.5, 0, 0.09, 1.1, 0.09, 0xa9824f).box(0, 1.3, 0, 1.25, 0.8, 0.08, CREAM).box(0, 1.3, 0.05, 1.05, 0.6, 0.04, a, { ink: 0 }).cyl(0, 1.3, 0.08, 0.2, 0.2, 0.04, 5, b, { rx: Math.PI / 2, ink: 0 }) } };
}
function pole(): Geo { const g = G(0.05); for (let k = 0; k < 5; k++) g.box(0.6 + k * 1.1, 0, 0, 1.1, 0.26, 0.2, k % 2 ? 0xf6f1e4 : 0xd3423a); return g; }

/** Lieutenant one: a wall of a man with safe-door fists. */
function bigFine(): Record<string, Part> {
  const fist = () => G(0.08).box(0, -0.5, 0, 0.6, 1.1, 0.64, 0xa23b3b).box(0, -1.5, 0.1, 1.3, 1.3, 1.3, STEEL).cyl(0, -1.5, 0.78, 0.42, 0.42, 0.14, 8, YELLOW, { rx: Math.PI / 2 });
  const leg = () => G(0.07).box(0, -0.5, 0, 0.62, 1, 0.68, 0x35313d).box(0, -1.08, 0.12, 0.7, 0.3, 1, 0x20202a);
  return {
    torso: { geo: G(0.08).box(0, 2.4, 0, 1.9, 1.9, 1.3, 0xa23b3b, { taper: 1.3 }).box(0, 1.4, 0, 1.9, 0.3, 1.34, YELLOW).box(0, 2.6, 0.7, 0.5, 1.4, 0.2, CREAM).box(0, 2.5, 0.82, 0.22, 1, 0.08, 0x20202a) },
    head: { geo: G(0.07).box(0, 0.3, 0, 0.8, 0.75, 0.78, SKIN).box(0, 0.05, 0.4, 0.7, 0.3, 0.16, 0x6b4a34).box(0, 0.82, 0, 1.1, 0.34, 1, 0x20202a).box(0, 0.68, 0.6, 0.9, 0.1, 0.5, YELLOW), at: [0, 3.4, 0.1] },
    armL: { geo: fist(), at: [-1.55, 3.2, 0] }, armR: { geo: fist(), at: [1.55, 3.2, 0] }, legL: { geo: leg(), at: [-0.5, 1.24, 0] }, legR: { geo: leg(), at: [0.5, 1.24, 0] },
  };
}
/** Lieutenant two: long coat, clock-face hat, and sleeves full of wheel clamps. */
function lateFee(): Record<string, Part> {
  const arm = () => G(0.06).box(0, -0.5, 0, 0.3, 1.1, 0.34, 0x4a3a6a).box(0, -1.05, 0, 0.42, 0.3, 0.46, YELLOW).box(0, -1.3, 0.1, 0.5, 0.12, 0.5, STEEL);
  const leg = () => G(0.05).box(0, -0.6, 0, 0.28, 1.2, 0.32, 0x20202a).box(0, -1.2, 0.1, 0.3, 0.16, 0.6, YELLOW);
  return {
    torso: { geo: G(0.07).box(0, 2.1, 0, 0.9, 1.2, 0.6, 0x4a3a6a, { taper: 1.25 }).box(0, 1.25, -0.06, 1.3, 0.8, 0.9, 0x4a3a6a, { taper: 0.62 }).box(0, 1.6, 0.02, 0.96, 0.18, 0.66, YELLOW).box(0, 2.75, -0.1, 1, 0.4, 0.6, 0xa23b3b, { taper: 1.3 }) },
    head: { geo: G(0.06).box(0, 0.26, 0, 0.5, 0.56, 0.5, 0xa9744f).box(0, 0.32, 0.25, 0.52, 0.14, 0.08, 0x20202a).cyl(0, 0.62, 0, 0.75, 0.75, 0.12, 10, 0x20202a).cyl(0, 0.92, 0, 0.42, 0.5, 0.55, 10, 0x4a3a6a).cyl(0, 0.92, 0.46, 0.3, 0.3, 0.08, 8, CREAM, { rx: Math.PI / 2, glow: true }), at: [0, 2.85, 0] },
    armL: { geo: arm(), at: [-0.68, 2.6, 0] }, armR: { geo: arm(), at: [0.68, 2.6, 0] }, legL: { geo: leg(), at: [-0.24, 1.28, 0] }, legR: { geo: leg(), at: [0.24, 1.28, 0] },
  };
}

/** The Adjuster: grey pinstripes, a magnifier for an eye, and a claim form for every occasion. */
function adjuster(): Record<string, Part> {
  const suit = 0x59616f, dark = 0x23232e, arm = () => G(0.06).box(0, -0.5, 0, 0.34, 1.1, 0.38, suit).box(0, -1.06, 0, 0.4, 0.2, 0.42, CREAM).box(0, -1.26, 0, 0.32, 0.26, 0.34, dark);
  const leg = () => G(0.05).box(0, -0.6, 0, 0.32, 1.2, 0.36, suit).box(0, -1.2, 0.1, 0.36, 0.18, 0.64, dark), armL = arm(), armR = arm();
  armL.box(-0.1, -1.3, 0.35, 0.16, 1.5, 1.15, CREAM, { ink: 0.05 }).box(-0.2, -1.1, 0.35, 0.05, 0.12, 0.8, 0xd3423a, { ink: 0 }).box(-0.2, -1.4, 0.35, 0.05, 0.12, 0.8, dark, { ink: 0 });
  armR.cyl(0, -1.4, 0.5, 0.12, 0.12, 1, 6, 0x7a4b2a, { rx: Math.PI / 2 }).box(0, -1.4, 1.2, 0.8, 0.8, 0.5, 0xd3423a);
  return {
    torso: { geo: G(0.07).box(0, 2.1, 0, 1.05, 1.3, 0.66, suit, { taper: 1.3 }).box(0, 1.36, 0, 1.08, 0.24, 0.7, dark).box(0, 2.2, 0.36, 0.42, 1, 0.1, CREAM).box(0, 2.1, 0.42, 0.16, 0.9, 0.06, 0xd3423a).box(-0.38, 2.2, 0.38, 0.06, 1, 0.06, 0x9aa3b0, { ink: 0 }).box(0.38, 2.2, 0.38, 0.06, 1, 0.06, 0x9aa3b0, { ink: 0 }) },
    head: { geo: G(0.06).box(0, 0.28, 0, 0.54, 0.6, 0.54, 0xe0b08c).cyl(0, 0.7, 0, 0.62, 0.62, 0.1, 10, dark).cyl(0, 0.9, 0, 0.36, 0.4, 0.4, 10, dark).cyl(0.13, 0.32, 0.36, 0.22, 0.22, 0.16, 9, YELLOW, { rx: Math.PI / 2 }).cyl(0.13, 0.32, 0.45, 0.15, 0.15, 0.06, 9, 0xbfeaff, { rx: Math.PI / 2, glow: true, ink: 0 }), at: [0, 2.86, 0] },
    armL: { geo: armL, at: [-0.78, 2.6, 0] }, armR: { geo: armR, at: [0.78, 2.6, 0] }, legL: { geo: leg(), at: [-0.28, 1.28, 0] }, legR: { geo: leg(), at: [0.28, 1.28, 0] },
  };
}

/** Surge Price: a raincoat the colour of a warning light, with a ticker board on the back and a pointed collar. */
function surgePrice(): Record<string, Part> {
  const coat = 0xe5486d, dark = 0x26304a, lime = 0xc8f04a;
  const arm = () => G(0.06).box(0, -0.5, 0, 0.36, 1.1, 0.4, coat).box(0, -1.02, 0, 0.46, 0.18, 0.5, lime).box(0, -1.26, 0, 0.32, 0.3, 0.34, dark);
  const leg = () => G(0.05).box(0, -0.6, 0, 0.3, 1.2, 0.34, dark).box(0, -1.16, 0.08, 0.42, 0.3, 0.66, lime);
  return {
    torso: { geo: G(0.07).box(0, 2.15, 0, 1, 1.2, 0.64, coat, { taper: 1.2 }).box(0, 1.15, 0, 1.5, 1.0, 1.0, coat, { taper: 0.64 }).box(0, 1.66, 0, 1.04, 0.16, 0.7, dark).box(-0.42, 2.92, 0, 0.16, 0.6, 0.7, lime, { rz: 0.35 }).box(0.42, 2.92, 0, 0.16, 0.6, 0.7, lime, { rz: -0.35 })
      .box(0, 3.1, -0.62, 2.1, 1.0, 0.24, dark).box(0, 3.1, -0.48, 1.8, 0.7, 0.06, 0x101626, { ink: 0 }).box(-0.45, 3.0, -0.44, 0.2, 0.3, 0.05, lime, { glow: true, ink: 0 }).box(-0.1, 3.08, -0.44, 0.2, 0.46, 0.05, lime, { glow: true, ink: 0 }).box(0.25, 3.14, -0.44, 0.2, 0.58, 0.05, 0xffb63d, { glow: true, ink: 0 }).box(0.6, 3.2, -0.44, 0.2, 0.7, 0.05, 0xff5b3a, { glow: true, ink: 0 }) },
    head: { geo: G(0.06).box(0, 0.28, 0, 0.5, 0.56, 0.5, 0x8d5a3b).box(0, 0.34, 0.24, 0.62, 0.18, 0.12, lime, { glow: true, ink: 0.03 }).cyl(0, 0.62, -0.05, 0.36, 0.3, 0.3, 7, 0xf2f2f2).cyl(0, 0.94, -0.12, 0.2, 0.02, 0.5, 6, 0xf2f2f2, { rx: -0.4 }), at: [0, 2.8, 0] },
    armL: { geo: arm(), at: [-0.76, 2.6, 0] }, armR: { geo: arm(), at: [0.76, 2.6, 0] }, legL: { geo: leg(), at: [-0.26, 1.28, 0] }, legR: { geo: leg(), at: [0.26, 1.28, 0] },
  };
}

function lorry(cab: number, load: number): Geo {
  return wheels(wheels(G(0.07).box(0, 0.75, 0, 2.3, 0.5, 8.2, COAL).box(0, 1.95, -1.1, 2.7, 2.1, 6, load).box(0, 2.94, -1.1, 2.72, 0.14, 6.02, 0xffffff, { ink: 0 }).box(0, 1.85, 3.1, 2.5, 2.3, 2, cab).box(0, 2.2, 4.08, 2.1, 0.8, 0.1, 0x203040).box(-0.8, 1.1, 4.12, 0.4, 0.3, 0.1, 0xfff0b8, { glow: true }).box(0.8, 1.1, 4.12, 0.4, 0.3, 0.1, 0xfff0b8, { glow: true }).box(0, 1.7, -1.1, 2.76, 0.3, 6.05, cab, { ink: 0 }), 1.15, 2.9), 1.15, 1.7);
}
function rolling(g: Geo): Geo { for (const s of [-1, 1]) for (const z of [-3.6, -2.4, 2.4, 3.6]) g.cyl(s * 0.95, 0.45, z, 0.45, 0.45, 0.24, 9, 0x2a2a33, { rz: Math.PI / 2, ink: 0.03 }); return g.box(0, 0.75, 0, 2.2, 0.4, 10.4, COAL); }
function engine(c: number): Geo {
  return rolling(G(0.08).box(0, 2, 0, 3, 2.2, 10, c).box(0, 3.12, 0, 2.9, 0.16, 9.9, mixDown(c)).box(0, 1.5, 0, 3.06, 0.4, 10.06, YELLOW, { ink: 0 }).box(0, 2.45, 4.98, 2.3, 0.8, 0.12, 0x203040).box(0, 1.2, 5.1, 2.6, 0.7, 0.5, YELLOW).cyl(0, 3, 5.02, 0.3, 0.3, 0.2, 9, 0xfff0b8, { rx: Math.PI / 2, glow: true }));
}
function wagon(c: number): Geo { const g = G(0.08).box(0, 2, 0, 2.9, 2.2, 9.8, c).box(0, 3.12, 0, 3, 0.16, 9.9, mixDown(c)); for (let z = -4; z <= 4; z += 1.6) g.box(0, 2, z, 3.02, 2.1, 0.16, mixDown(c), { ink: 0 }); return rolling(g.box(0, 1.9, 0, 3.06, 1.7, 2, CREAM, { ink: 0.03 })); }
const mixDown = (c: number) => ((c >> 1) & 0x7f7f7f) + 0x181820;
/** A mortar on a post, painted for whoever it is fighting for. */
function gun(c: number, lamp: number): Record<string, Part> {
  return { torso: { geo: G(0.07).cyl(0, 0.35, 0, 1.3, 1, 0.7, 9, COAL) }, head: { geo: G(0.07).box(0, 0.5, -0.1, 1.5, 1, 1.5, c).cyl(0, 1.1, 0.9, 0.42, 0.34, 2, 9, STEEL, { rx: 0.9 }).cyl(0, 1.72, 1.7, 0.5, 0.5, 0.3, 9, c, { rx: 0.9 }).box(0, 1.15, -0.5, 0.5, 0.4, 0.4, lamp, { glow: true }), at: [0, 0.7, 0] } };
}
/** The Chief Collector: a mountain of maroon coat, a crown of coins for a hat, and jets hidden under the tails. */
function chief(): Record<string, Part> {
  const coat = 0x7a1f38, dark = 0x2a1626, arm = () => G(0.09).box(0, -0.9, 0, 0.8, 1.9, 0.9, coat).box(0, -1.8, 0, 1, 0.4, 1.1, CREAM).box(0, -2.4, 0.1, 1.2, 1, 1.2, YELLOW), leg = () => G(0.08).box(0, -0.8, 0, 0.9, 1.7, 1, dark).box(0, -1.75, 0.25, 1.1, 0.4, 1.7, YELLOW);
  const torso = G(0.1).box(0, 3.6, 0, 2.7, 2.7, 2, coat, { taper: 1.3 }).box(0, 1.95, -0.1, 3, 1.1, 2.2, coat, { taper: 0.8 }).box(0, 3.7, 1.12, 1.1, 2.3, 0.3, CREAM).box(0, 2.4, 0.1, 2.9, 0.4, 2.2, YELLOW).cyl(0, 2.45, 1.26, 0.55, 0.55, 0.16, 10, 0xffe08a, { rx: Math.PI / 2, glow: true }).box(0, 5, -0.1, 3.4, 0.7, 1.9, YELLOW, { taper: 0.8 });
  for (const s of [-0.8, 0.8]) torso.cyl(s, 3.3, -1.5, 0.55, 0.5, 2.3, 9, STEEL).cyl(s, 1.9, -1.5, 0.35, 0.6, 0.5, 9, COAL).cyl(s, 1.45, -1.5, 0.1, 0.4, 0.6, 7, 0xffb04a, { glow: true, ink: 0 }).cyl(s * 0.35, 3.3 + s * 0.6, 1.3, 0.12, 0.12, 0.1, 7, YELLOW, { rx: Math.PI / 2 });
  return {
    torso: { geo: torso },
    head: { geo: G(0.08).box(0, 0.6, 0, 1.3, 1.2, 1.25, SKIN).box(0, 0.35, 0.68, 1.5, 0.32, 0.24, dark).box(0.32, 0.8, 0.66, 0.46, 0.46, 0.1, 0xffe08a, { glow: true }).box(-0.32, 0.82, 0.66, 0.3, 0.2, 0.1, dark).cyl(0, 1.3, 0, 1.25, 1.25, 0.2, 12, dark).cyl(0, 1.75, 0, 0.85, 0.85, 0.3, 12, YELLOW).cyl(0.06, 2.08, 0, 0.85, 0.85, 0.3, 12, 0xe3a72f).cyl(-0.04, 2.4, 0.03, 0.85, 0.85, 0.3, 12, YELLOW), at: [0, 5.3, 0] },
    armL: { geo: arm(), at: [-2.1, 4.8, 0] }, armR: { geo: arm(), at: [2.1, 4.8, 0] }, legL: { geo: leg(), at: [-0.75, 1.95, 0] }, legR: { geo: leg(), at: [0.75, 1.95, 0] },
  };
}

/** The Impounder: a scrapyard crusher walking on four hydraulic legs, squashed cars stacked on its back. Faces +z. */
function impounder(): Record<string, Part> {
  const green = 0x3f7f6a, rust = 0x9a4f34, dark = 0x2d3340, p: Record<string, Part> = {
    torso: { geo: G(0.1).box(0, 4.1, 0, 5, 1.5, 5.2, green, { taper: 0.9 }).box(0, 3.25, 0, 5.2, 0.4, 5.4, dark).box(0, 5.4, -0.8, 3.6, 1.0, 3, 0xd95d39, { ry: 0.14 }).box(0.1, 6.3, -0.9, 3.4, 0.9, 2.8, 0x4c8fb0, { ry: -0.2 }).box(-0.1, 7.1, -0.8, 3.1, 0.8, 2.6, 0xe3a72f, { ry: 0.25 })
      .box(-1.5, 5.2, 2, 0.9, 0.9, 0.9, dark).box(1.5, 5.2, 2, 0.9, 0.9, 0.9, dark).cyl(-1.5, 5.25, 2.5, 0.34, 0.34, 0.16, 9, 0xffe08a, { rx: Math.PI / 2, glow: true }).cyl(1.5, 5.25, 2.5, 0.34, 0.34, 0.16, 9, 0xffe08a, { rx: Math.PI / 2, glow: true }) },
    jaw: { geo: G(0.09).box(0, 0, 0.9, 3.8, 0.7, 1.9, rust), at: [0, 3.5, 2.5] },
    core: { geo: G(0.07).cyl(0, 0, 0, 1.35, 1.35, 1.1, 9, 0xff8a3a, { rx: Math.PI / 2, glow: true }).cyl(0, 0, 0.1, 0.8, 0.8, 1.2, 9, 0xfff0b8, { rx: Math.PI / 2, ink: 0, glow: true }), at: [0, 4.3, 2.4] },
    mast: { geo: G(0.08).cyl(0, 1.6, 0, 0.34, 0.3, 3.4, 7, dark).cyl(0, 3.4, 0, 1.5, 1.2, 0.7, 10, 0xc9425a).cyl(0, 3.0, 0, 1.5, 1.5, 0.2, 10, STEEL), at: [0, 7.3, -0.8] },
  };
  for (let k = 0; k < 6; k++) { p.jaw.geo.box(-1.5 + k * 0.6, 0.5, 1.6, 0.3, 0.5, 0.3, CREAM, { taper: 0.3 }); p.torso.geo.box(-2.2 + k * 0.88, 3.25, 2.72, 0.44, 0.42, 0.06, YELLOW, { ink: 0 }); }
  for (let i = 0; i < 4; i++) p['leg' + i] = { geo: G(0.09).box(0, 1.2, -0.7, 0.9, 0.9, 1.8, green, { rx: 0.5 }).cyl(0, 0.3, 0.2, 0.42, 0.34, 2.6, 8, YELLOW).cyl(0, 0.3, 0.2, 0.46, 0.46, 0.3, 8, dark).box(0, -1.4, 0.3, 1.5, 0.5, 1.8, dark), at: [0, 1.7, 0] };
  return p;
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

/** A roadside advert for paying up: a big coin and a row of price tags. Broken, only the posts and a torn corner are left. */
function billboard(torn: boolean): Geo {
  const g = G(0.07); for (const s of [-1, 1]) g.box(s * 1.7, torn ? 0.7 : 0.9, 0, 0.22, torn ? 1.4 : 1.8, 0.22, COAL).box(s * 1.7, 0.5, -0.5, 0.16, 1.2, 0.16, COAL, { rx: 0.6 });
  if (torn) return g.box(-1.2, 1.7, 0, 1.4, 0.7, 0.2, 0x7a4a48, { rz: 0.4 }).box(1.1, 0.2, 0.7, 1.9, 0.14, 1.1, 0x7a4a48, { ry: 0.4 });
  g.box(0, 3, 0, 4.6, 2.5, 0.24, 0xd3423a).box(0, 3, 0.13, 4.2, 2.1, 0.06, 0xfff0c8, { ink: 0, glow: true }).cyl(-1.1, 3, 0.2, 0.75, 0.75, 0.12, 10, YELLOW, { rx: Math.PI / 2 }).box(-1.1, 3, 0.29, 0.18, 0.9, 0.05, 0xa23b3b, { ink: 0 });
  for (let k = 0; k < 3; k++) g.box(0.95, 3.65 - k * 0.62, 0.2, 1.7 - k * 0.35, 0.34, 0.08, k % 2 ? COAL : 0xd3423a, { ink: 0 });
  return g;
}

const sign = (c: number) => G(0.05).box(0, 2.3, 0.35, 0.1, 1.6, 0.1, 0xa0623a).box(0, 3.4, 0.35, 1.3, 0.9, 0.12, c).box(0, 3.55, 0.43, 0.9, 0.12, 0.04, COAL, { ink: 0 }).box(0, 3.28, 0.43, 0.7, 0.12, 0.04, COAL, { ink: 0 });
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
        if (FADES.has(kind)) { mesh.registerInstancedBuffer('fade', 1); mesh.instancedBuffers.fade = 0; }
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
    const fades = FADES.has(kind);
    return { root, body, parts, size: fades ? src.torso.part.geo.size : undefined, fade: (v) => { if (fades) for (const m of Object.values(parts)) m.instancedBuffers.fade = v; }, dispose: () => root.dispose(false) };
  }
}
