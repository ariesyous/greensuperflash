import type { Box, BoxKind, Slope } from './city';
import { nextRandom } from './rng';

/** Everything on the far side of the bridge. It lies west of the port in the same world, so a hero can simply run there. */
type Pt = [number, number];

/** Anything further west than this is the mainland. */
export const SHORE = -240;
export const LAND_WEST: { kind: 'city' | 'grass' | 'rock'; pts: Pt[] }[] = [
  { kind: 'rock', pts: [[-262, -100], [-257, -70], [-254, 0], [-256, 70], [-262, 115]] },
  { kind: 'grass', pts: [[-494, 131], [-450, 139], [-380, 142], [-310, 139], [-270, 131]] },
  { kind: 'rock', pts: [[-506, -100], [-513, -60], [-516, 30], [-512, 90], [-506, 122]] },
  { kind: 'city', pts: [[-506, -102], [-496, -112], [-268, -112], [-262, -104], [-262, 118], [-270, 132], [-494, 132], [-506, 122]] },
];
export const SEA_WEST = { x0: -530, x1: -186, z0: -130, z1: 158 };
export const ROADS_WX = [-492, -450, -408, -368, -328, -288];
export const ROADS_WZ = [-50, -8, 34, 78, 120];
/** Headquarters and its forecourt cover the middle of two blocks. */
export function hasRoadWest(i: number, j: number, i2: number, j2: number): boolean {
  if (i === i2) return !(i === 1 && Math.min(j, j2) >= 1 && Math.max(j, j2) <= 3);
  return !(j === 2 && Math.max(i, i2) <= 2);
}

/** The Interchange: a low road running north and south with a ramp at each end, and a high one across it with traffic that stops for nobody. */
export const LOW_ROAD = { x0: -353, x1: -343, z0: -18, z1: 92, top: 7 };
export const HIGH_ROAD = { x0: -355, x1: -275, z0: 51, z1: 61, top: 13 };
export const SLOPES_WEST: Slope[] = [
  { x: -348, z: LOW_ROAD.z0 - 11, angle: 0, len: 22, wid: 8, top: LOW_ROAD.top },
  { x: -348, z: LOW_ROAD.z1 + 11, angle: Math.PI, len: 22, wid: 8, top: LOW_ROAD.top },
];

/** The Railyard. Trains cross it from one tunnel to the other, and the runaway uses the main line. */
export const YARD = { west: -497, east: -273, main: -96 };
export const TABLES = [-440, -380, -320].map((x) => ({ x, z: -86 }));
export const TABLE_R = 5.5;

/** Things that run to and fro for ever. Where they are depends only on the clock, so there is nothing to keep in step. */
export interface Line { kind: 'truck' | 'train'; z: number; y: number; from: number; to: number; dir: 1 | -1; speed: number; /** Metres between one set and the next, how many there are, and how many pieces each has. */ gap: number; sets: number; cars: number }
export const LINES: Line[] = [
  { kind: 'truck', z: 53.7, y: HIGH_ROAD.top, from: -359, to: -270, dir: 1, speed: 17, gap: 47, sets: 3, cars: 1 },
  { kind: 'truck', z: 58.3, y: HIGH_ROAD.top, from: -359, to: -270, dir: -1, speed: 21, gap: 52, sets: 3, cars: 1 },
  { kind: 'train', z: -66, y: 0, from: YARD.west, to: YARD.east, dir: 1, speed: 11, gap: 150, sets: 2, cars: 4 },
  { kind: 'train', z: -76, y: 0, from: YARD.west, to: YARD.east, dir: -1, speed: 15, gap: 170, sets: 2, cars: 3 },
];

/** Levy Heights. Headquarters is a square to fight on, a terrace above it, and a roof above that. */
export const HQ = { x0: -487, x1: -446, z0: 8, z1: 60, terrace: 9, back: -466, bz0: 16, bz1: 52, roof: 20 };
/** Where the Chief Collector makes each stand, and how far from there it will go. */
export const STANDS = [
  { x: -430, z: 34, y: 0, wide: 11, deep: 19 },
  { x: -455, z: 34, y: HQ.terrace, wide: 6, deep: 21 },
  { x: -476.5, z: 34, y: HQ.roof, wide: 7.5, deep: 14 },
];
/** The square in front of headquarters, where the last fight begins. */
export const FORECOURT = STANDS[0];
/** The Treasury: three alarm boxes to smash, each higher than the last, then the door. */
export const VAULT = { x: -388, z: 45, alarms: [{ x: -374.4, y: 0, z: 60 }, { x: -397, y: 9, z: 48.5 }, { x: -388, y: 16, z: 63 }] };
/** Launch pads. Each throws whoever steps on it up and over the nearest edge: `a` is which way, `up` how high the ledge is. */
export const LIFTS = [
  { x: -441.4, y: 0, z: 20, a: -Math.PI / 2, up: 9 }, { x: -441.4, y: 0, z: 48, a: -Math.PI / 2, up: 9 },
  { x: -460.8, y: HQ.terrace, z: 24, a: -Math.PI / 2, up: 11 }, { x: -460.8, y: HQ.terrace, z: 44, a: -Math.PI / 2, up: 11 },
  { x: -380, y: 0, z: 40.6, a: 0, up: 9 }, { x: -388, y: 9, z: 49.8, a: 0, up: 7 },
  { x: -344.8, y: LOW_ROAD.top, z: 46.4, a: 0, up: 6 }, { x: -280, y: 0, z: 45.6, a: 0, up: 13 },
];
export const LIFT_R = 1.7;
/** Guns on the rooftops of Levy Heights. */
export const GUNS = [{ x: -380.5, y: 16, z: 13 }, { x: -388, y: 22, z: -29 }, { x: -416.5, y: 17, z: -29 }, { x: -388, y: 25, z: 99 }, { x: -471, y: 24, z: -29 }, { x: -421, y: 15, z: 99 }];

/** The way a toll convoy goes: twice round the Interchange, then off to headquarters with the takings. */
export const CONVOY: Pt[] = [[-274, 34], [-328, 34], [-328, 78], [-288, 78], [-288, -8], [-368, -8], [-368, 78], [-288, 78], [-288, 34], [-408, 34]];

export const SPOTS_WEST = [
  { x: -288, z: -8 }, { x: -328, z: 34 }, { x: -288, z: 78 }, { x: -328, z: 120 }, { x: -408, z: 78 }, { x: -408, z: -8 }, { x: -430, z: 34 }, { x: -368, z: -50 },
  { x: -450, z: 120 }, { x: -450, z: -50 }, { x: -430, z: 58 }, { x: -430, z: 10 }, { x: -328, z: -50 }, { x: -368, z: 120 },
];
export const OUTPOSTS_WEST = [{ x: -288, z: 34 }, { x: -368, z: 78 }, { x: -408, z: -50 }, { x: -492, z: 120 }];
export const SHOPS_WEST = [{ x: -308, z: 44 }, { x: -418, z: 2 }];
export const TRIALS_WEST = [
  { name: 'Flyover', x: -348, z: -47, time: 5, gates: [[-29, 3.5], [-8, 7], [16, 7], [40, 7], [64, 7], [86, 7], [103, 3.5], [120, 0]].map(([z, y]) => ({ x: -348, y, z })) },
];
export const ENTRY = { x: -194, z: 34 };

function build(colour: (kind: BoxKind, roll: number) => number): Box[] {
  const r = { rng: 60606 }, boxes: Box[] = [];
  const add = (cx: number, cz: number, w: number, d: number, top: number, kind: BoxKind, base = 0) => boxes.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, top, base, kind, color: colour(kind, nextRandom(r)) });
  // The Interchange.
  for (let z = LOW_ROAD.z0; z < LOW_ROAD.z1 - 1; z += 22) boxes.push({ x0: LOW_ROAD.x0, x1: LOW_ROAD.x1, z0: z, z1: z + 22, top: LOW_ROAD.top, base: LOW_ROAD.top - 1.2, kind: 'deck', color: 0xaab0ba });
  for (let x = HIGH_ROAD.x0; x < HIGH_ROAD.x1 - 1; x += 20) boxes.push({ x0: x, x1: x + 20, z0: HIGH_ROAD.z0, z1: HIGH_ROAD.z1, top: HIGH_ROAD.top, base: HIGH_ROAD.top - 1.2, kind: 'deck', color: 0xc2b8a8 });
  add(-359, 56, 8, 16, 19, 'portal'); add(-270, 56, 10, 16, 19, 'portal');
  for (const s of [-359, -337.2]) { add(s, -29, 7, 22, 5, 'shed'); add(s, 13, 7, 14, s < -350 ? 6 : 5, 'shop'); add(s, 99, 7, 24, 5.5, 'warehouse'); }
  add(-337.2, 44, 7, 8, 5.5, 'shop'); add(-337.2, 68, 7, 8, 5, 'shop');
  add(-308, -22, 24, 12, 7.5, 'warehouse'); add(-317, -39, 7, 3, 6, 'container'); add(-307, -39, 7, 3, 3, 'container'); add(-298, -39, 7, 3, 6, 'container');
  add(-314, 20, 10, 9, 4.5, 'shop'); boxes.push({ x0: -305, x1: -294, z0: 2, z1: 16, top: 5.2, base: 4.4, kind: 'deck', color: 0xe3a72f }); // a filling station and its canopy
  add(-308, 109, 26, 7, 7, 'arcade'); add(-318, 94, 6, 14, 7, 'arcade'); add(-298, 94, 6, 14, 10, 'arcade');
  for (const [x, z, n] of [[-273, -30, 6], [-273, -20, 3], [-274, 84, 3], [-274, 94, 6], [-274, 104, 3]]) add(x, z, 7, 3, n, 'container');
  add(-271, 24, 4, 4, 4, 'shop'); add(-271, 44.5, 4, 3.6, 4, 'shop');
  // The Railyard: tunnels at both ends, stacks of freight, and sheds along the shore.
  for (const x of [YARD.west, YARD.east]) { add(x, -71, 10, 20, 8, 'portal'); add(x, YARD.main, 10, 10, 8, 'portal'); }
  for (const [x, n] of [[-478, 6], [-466, 3], [-434, 3], [-422, 6], [-392, 6], [-384, 3], [-352, 3], [-342, 6], [-312, 6], [-302, 3]]) add(x, -59, 7, 3, n, 'container');
  for (const [x, n] of [[-470, 6], [-410, 9], [-350, 6], [-294, 6]]) add(x, -86, 7, 4, n, 'container');
  for (const x of [-476, -446, -414, -372, -340, -300]) add(x, -106.5, x % 4 ? 18 : 14, 6, x % 4 ? 7 : 6, 'warehouse');
  for (const x of [-394, -386, -322]) add(x, -106, 6, 6, 12, 'silo');
  // Levy Heights: steel, glass and nowhere to park.
  add(-388, -29, 27, 28, 6, 'office'); add(-388, -29, 16, 16, 22, 'tower');
  add(-396, 13, 12, 28, 11, 'office'); add(-380.5, 13, 13, 28, 16, 'tower');
  add(-388, 99, 27, 28, 6, 'office'); add(-388, 99, 15, 15, 25, 'tower');
  for (let k = 0; k < 4; k++) add(-440.5 + k * 8, -29, 8, 28, 5 + k * 4, k % 2 ? 'office' : 'tower');
  add(-437.5, 99, 13, 28, 20, 'tower'); add(-421, 99, 13, 24, 15, 'office');
  add(-471, -29, 27, 28, 7, 'office'); add(-471, -29, 15, 15, 24, 'tower');
  for (let k = 0; k < 4; k++) add(-459 - k * 8, 99, 8, 28, 5 + k * 4, k % 2 ? 'tower' : 'office');
  add(-388, 58, 24, 26, 9, 'vault'); add(-388, 62, 16, 16, 16, 'vault');
  boxes.push({ x0: HQ.x0, x1: HQ.x1, z0: HQ.z0, z1: HQ.z1, top: HQ.terrace, base: 0, kind: 'hq', color: 0x8c2f45 }, { x0: HQ.x0, x1: HQ.back, z0: HQ.bz0, z1: HQ.bz1, top: HQ.roof, base: 0, kind: 'hq', color: 0x5b2a4a });
  return boxes;
}
export const buildWest = build;
