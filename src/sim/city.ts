import { buildWest, GUNS, hasRoadWest, LAND_WEST, LIFT_R, LIFTS, OUTPOSTS_WEST, ROADS_WX, ROADS_WZ, SHOPS_WEST, SHORE, SLOPES_WEST, TABLE_R, TABLES, TRIALS_WEST } from './mainland';
import { nextRandom } from './rng';

export type BoxKind = 'tower' | 'office' | 'brick' | 'house' | 'shop' | 'warehouse' | 'container' | 'silo' | 'stack' | 'shed' | 'arcade' | 'hedge' | 'dome' | 'deck' | 'ship' | 'clock' | 'press' | 'portal' | 'hq' | 'vault';
export type District = 'downtown' | 'docks' | 'boardwalk' | 'oldtown' | 'foundry' | 'gardens' | 'interchange' | 'railyard' | 'heights';
export interface Box { x0: number; x1: number; z0: number; z1: number; top: number; base: number; kind: BoxKind; color: number }
type Pt = [number, number];

export const DISTRICT_NAMES: Record<District, string> = {
  downtown: 'Downtown', docks: 'The Docks', boardwalk: 'Gull Boardwalk', oldtown: 'Canal Quarter', foundry: 'The Foundry', gardens: 'Observatory Gardens',
  interchange: 'The Interchange', railyard: 'The Railyard', heights: 'Levy Heights',
};

/** Centre lines of the streets. Blocks sit between them. */
export const ROADS_X = [-165, -125, -85, -51, -17, 17, 51, 85, 122];
export const ROADS_Z = [-68, -34, 0, 34, 72, 112, 150];
export const ROAD_W = 10;
export const PLAZA = { x: 0, z: 17 };
export const PIERS = [
  { x0: -60, x1: -48, z0: -101, z1: -76 }, { x0: -6, x1: 6, z0: -101, z1: -76 }, { x0: 44, x1: 56, z0: -101, z1: -76 },
  { x0: 142, x1: 172, z0: 58, z1: 70 }, // fun pier
  { x0: -262, x1: -176, z0: 29, z1: 39 }, // the closed mainland bridge
];
/** Buoys mark this line. Past it the current carries you back. */
export const SEA = { x0: -208, x1: 186, z0: -128, z1: 192 };
export const BOUNDS = { x0: SEA.x0 - 14, x1: SEA.x1 + 14, z0: SEA.z0 - 14, z1: SEA.z1 + 14 };

/** Land is a union of convex shapes, which gives a natural-looking coast that is cheap to test. */
export const LAND: { kind: 'city' | 'plank' | 'sand' | 'grass' | 'rock'; pts: Pt[] }[] = [
  { kind: 'rock', pts: [[-176, -74], [-181, -58], [-185, -10], [-184, 60], [-181, 120], [-172, 156], [-160, 163]] },
  { kind: 'grass', pts: [[-160, 162], [-110, 171], [-20, 176], [60, 174], [112, 168], [124, 162]] },
  { kind: 'sand', pts: [[141, -66], [148, -52], [154, 0], [156, 60], [153, 120], [146, 150], [141, 158]] },
  { kind: 'city', pts: [[-176, -76], [-176, 146], [-160, 163], [124, 163], [128, 156], [128, -76]] },
  { kind: 'plank', pts: [[128, -66], [128, 156], [142, 156], [142, -66]] },
  { kind: 'rock', pts: [[164, -103], [161, -96], [164, -88], [172, -85], [180, -89], [182, -97], [177, -104], [170, -106]] },
  { kind: 'grass', pts: [[-203, 82], [-206, 92], [-200, 101], [-192, 101], [-188, 93], [-192, 83]] },
];
/** Troughs of molten metal in the Foundry. Crooks who land in one leave it in a hurry, and so do heroes. */
export const MOLTEN = [
  { x0: -152, x1: -148.4, z0: -26, z1: -10 }, { x0: -135.8, x1: -132.4, z0: -26, z1: -10 }, // either side of the casting yard
  { x0: -142.6, x1: -139.2, z0: -59, z1: -43 }, { x0: -108, x1: -95, z0: -56.8, z1: -53.8 }, { x0: -102.5, x1: -99.3, z0: -25, z1: -9 }, { x0: -118, x1: -112.6, z0: -43, z1: -40.4 },
];
export const isMolten = (x: number, z: number) => MOLTEN.some((m) => x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1);
/** The coin press in the casting yard, and the line its furnace door sits on. */
export const PRESS = { x: -141, z: -13.5, front: -16 };
/** The way into the bank, on the main street through Downtown. */
export const BANK = { x: -40.1, z: -27.5 };

export const CANALS = [{ x0: -108.5, x1: -101.5, z0: 5, z1: 190 }, { x0: -200, x1: -101.5, z0: 88.5, z1: 95.5 }];

/** Fairground rides along the boardwalk. Step on one and it throws you: teacups fling you the way you were going, a high striker straight up. */
export const RIDES = [
  { kind: 'cups', x: 136, z: -40 }, { kind: 'cups', x: 136.5, z: 55 }, { kind: 'cups', x: 136, z: 92 }, { kind: 'cups', x: 136, z: 134 },
  { kind: 'striker', x: 136, z: -58 }, { kind: 'striker', x: 136, z: 2 }, { kind: 'striker', x: 136, z: 112 },
] as const;
export const RIDE_R = 2.5;
export const rideAt = (x: number, z: number) => RIDES.find((r) => Math.abs(r.x - x) < RIDE_R && Math.hypot(r.x - x, r.z - z) < RIDE_R);
/** The hub of the big wheel on the fun pier. It turns in the plane of the pier's short side. */
export const WHEEL = { x: 160, y: 14, z: 64, r: 11 };
/** Lawn sprinklers in the Gardens. Each is on for part of a cycle, all out of step with each other. */
export const SPRINKLERS = [{ x: -15, z: 82 }, { x: 15, z: 82 }, { x: -11, z: 121 }, { x: 11, z: 121 }, { x: -27, z: 141 }, { x: 27, z: 141 }];
/** The long walk through the Gardens, where a march sets off and ends up, and where the Levy blocks it. */
export const MARCH = { from: -43, to: 43, z: 113, blocks: [-15, 15] };
/** How high a hedge stands. */
export const HEDGE = 2;
/** The clearing in the middle of each hedge maze. */
export const MAZES = [{ x: -27, z: 98 }, { x: 27, z: 98 }];

function inside(pts: Pt[], x: number, z: number): boolean {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (Math.abs(c) < 1e-9) continue;
    if (s === 0) s = Math.sign(c); else if (Math.sign(c) !== s) return false;
  }
  return true;
}
const nearRoad = (list: number[], v: number) => list.some((r) => Math.abs(r - v) < ROAD_W / 2 + 0.6);

export function isWater(x: number, z: number): boolean {
  for (const p of PIERS) if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) return false;
  if (x < SHORE) return !LAND_WEST.some((l) => inside(l.pts, x, z));
  for (const [i, c] of CANALS.entries()) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return i === 0 ? !nearRoad(ROADS_Z, z) : !nearRoad(ROADS_X, x);
  return !LAND.some((l) => inside(l.pts, x, z));
}

/** Streets missing from the grid because the Gardens cover them. */
export function hasRoad(i: number, j: number, i2: number, j2: number): boolean {
  if (i === i2) return !((i === 4 || i === 5) && Math.max(j, j2) > 4);
  return !(j === 5 && Math.min(i, i2) >= 3 && Math.max(i, i2) <= 6);
}
/** Streets a van can use: also skips the ramps of the raised road. */
export const canDrive = (i: number, j: number, i2: number, j2: number) => hasRoad(i, j, i2, j2) && !(j === 4 && j2 === 4 && (Math.max(i, i2) === 3 || Math.min(i, i2) === 7));

export function districtOf(i: number, j: number): District {
  if (i <= 1 && j <= 1) return 'foundry';
  if (j === 0) return 'docks';
  if (i >= 6) return 'boardwalk';
  if (i <= 2 && j >= 2) return 'oldtown';
  if (j >= 4) return 'gardens';
  return 'downtown';
}
export function districtAt(x: number, z: number): District {
  const cell = (list: number[], v: number) => { let n = 0; while (n < list.length - 2 && v > list[n + 1]) n++; return n; };
  if (x < SHORE) return z < -55 ? 'railyard' : x > -368 ? 'interchange' : 'heights';
  if (x > 126) return 'boardwalk';
  return districtOf(cell(ROADS_X, x), cell(ROADS_Z, z));
}
export const blockRect = (i: number, j: number) => ({ x0: ROADS_X[i] + 5, x1: ROADS_X[i + 1] - 5, z0: ROADS_Z[j] + 5, z1: ROADS_Z[j + 1] - 5 });

/** The raised road: a long straight for sprinting, with a ramp at each end. */
export const DECK = { x0: -57, x1: 91, z0: 68, z1: 76, top: 7 };
export interface Slope { x: number; z: number; angle: number; len: number; wid: number; top: number }
export const SLOPES: Slope[] = [
  { x: DECK.x1 + 11, z: 72, angle: -Math.PI / 2, len: 22, wid: 8, top: DECK.top },
  { x: DECK.x0 - 11, z: 72, angle: Math.PI / 2, len: 22, wid: 8, top: DECK.top },
  { x: 50, z: -94, angle: Math.PI, len: 9, wid: 5, top: 4 }, // stunt ramp off the end of the east pier
];

/** Places the Drafting Glove can be hidden, one per run. */
export const GLOVE_SPOTS = [
  { x: 2, z: -90, name: 'the middle pier' },
  { x: -34, z: -17, name: 'a downtown alley' },
  { x: 24, z: -24, name: 'the pocket park' },
  { x: 17, z: 62, name: 'the underpass' },
  { x: -51, z: 50, name: 'the edge of the Canal Quarter' },
];

/** Chalk arrows leading from the plaza to the glove, following the streets. */
export function chalkTrail(spot: number): { x: number; z: number; a: number }[] {
  const g = GLOVE_SPOTS[spot];
  const rx = g.x > 126 ? 135 : ROADS_X.reduce((b, r) => (Math.abs(r - g.x) < Math.abs(b - g.x) ? r : b)), gz = g.z < -76 ? -73 : g.z;
  const corners = [{ x: 0, z: 3.4 }, { x: rx, z: 3.4 }, { x: rx, z: gz }, { x: g.x, z: gz }, g];
  const out: { x: number; z: number; a: number }[] = [];
  let carry = 10;
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.5) continue;
    let d = carry;
    for (; d < len - 1; d += 9) out.push({ x: a.x + ((b.x - a.x) * d) / len, z: a.z + ((b.z - a.z) * d) / len, a: Math.atan2(b.x - a.x, b.z - a.z) });
    carry = Math.max(1, d - len);
  }
  return out;
}

const PALETTE: Record<BoxKind, number[]> = {
  tower: [0x6fa8c9, 0x8d9fc4, 0x5f8fa8, 0x7fb0a8], office: [0xd9c7a3, 0xc9a58b, 0xb7c4b1], brick: [0xc46a4a, 0xb0563f, 0xd08a5b],
  house: [0xe8b86d, 0xe59a86, 0x9cc6a5, 0xf0d9a0, 0xa9c4dd, 0xe7a9b4], shop: [0xf2c14e, 0xf08a5d, 0x6cc4a1, 0xe6d5b8, 0x7fc8d8], warehouse: [0x7d8b99, 0xa35d4c, 0x5f7f86],
  container: [0xd95d39, 0x2f7f86, 0xe3a72f, 0x4c6a92, 0x8a9a5b], silo: [0xcfd4d8, 0xb9a88f, 0x9fb0b8], stack: [0x9a5a45, 0x8b6a5c], shed: [0x8b6f5c, 0x6f7a80, 0xa0705a],
  arcade: [0xe85d75, 0x4fb8c4, 0xf2a03d, 0x9b7fd1], hedge: [0x5d9a48, 0x6aa84f], dome: [0xe9e2d0], deck: [0xaab0ba], ship: [0x34506b], clock: [0xd8b48a], press: [0x4b5263],
  portal: [0x6f6a78, 0x7a7480], hq: [0x8c2f45], vault: [0xb9a88f, 0xc9b896],
};
export const TRAM_START = -88;
export const TRAM_END = 88;

function buildCity(): Box[] {
  const r = { rng: 90210 }, boxes: Box[] = [];
  const rand = (a: number, b: number) => a + (b - a) * nextRandom(r);
  const add = (cx: number, cz: number, w: number, d: number, top: number, kind: BoxKind, base = 0) => {
    const pal = PALETTE[kind];
    boxes.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, top: Math.round(top * 2) / 2, base, kind, color: pal[Math.floor(rand(0, pal.length - 0.001))] });
  };
  for (let i = 0; i < ROADS_X.length - 1; i++) for (let j = 0; j < ROADS_Z.length - 1; j++) {
    const b = blockRect(i, j), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, W = b.x1 - b.x0, D = b.z1 - b.z0, zone = districtOf(i, j);
    if (i === 4 && j === 2) continue; // Meridian Plaza
    if (i === 5 && j === 1) { add(cx + 6, cz + 6, 6, 5, 4, 'shop'); continue; } // pocket park
    if (zone === 'gardens') continue; // laid out as one piece below

    if (zone === 'downtown') {
      const form = i === 3 && j === 1 ? 0 : [1, 2, 0, 3][(i + j * 2) % 4];
      if (form === 1) { // podium with a set-back tower
        add(cx, cz, W - 3, D - 3, 6, 'office'); add(cx + 1.5, cz + 1.5, W * 0.55, D * 0.55, rand(19, 25), 'tower');
      } else if (form === 2) { // two slabs with a passage between them
        add(cx - W * 0.25, cz, W * 0.38, D - 3, rand(9, 13), 'tower'); add(cx + W * 0.25, cz + 3, W * 0.38, D - 9, rand(14, 20), 'office'); add(cx + W * 0.25, cz - D / 2 + 3.5, W * 0.38, 4, 4, 'shop');
      } else if (form === 3) { // stepped terraces, a staircase for heroes
        for (let k = 0; k < 4; k++) add(b.x0 + 2 + (W - 4) * (k + 0.5) / 4, cz, (W - 4) / 4, D - 3, 5 + k * 4, k % 2 ? 'office' : 'tower');
      } else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const kind = (['office', 'brick', 'tower'] as const)[Math.floor(rand(0, 2.999))], w = W / 2 - 3.2, d = D / 2 - 3.2;
        add(cx + sx * (w / 2 + 1.7), cz + sz * (d / 2 + 1.7), w, d, rand(8, 17), kind);
      }
    } else if (zone === 'docks') {
      if ((i + j) % 2 === 0) { add(cx, cz + 5.5, W - 4, 9, rand(6, 8), 'warehouse'); for (let k = 0; k < 3; k++) add(b.x0 + 4.5 + k * ((W - 9) / 2), cz - 6, 3, 7, k === 1 ? 6 : 3, 'container'); }
      else for (let k = 0; k < 3; k++) for (let m = 0; m < Math.floor(W / 9); m++) if (rand(0, 1) < 0.86) add(b.x0 + 5 + m * 9, cz - 7.5 + k * 7.5, 7, 3, 3 * (1 + Math.floor(rand(0, 2.99))), 'container');
    } else if (zone === 'foundry') {
      if ((i + j) % 2 === 0) {
        add(cx - W * 0.2, cz, W * 0.5, D - 5, 8, 'shed');
        for (let k = 0; k < 3; k++) add(b.x1 - 5, b.z0 + 4 + k * 8, 6.4, 6.4, rand(9, 14), 'silo');
      } else { add(cx + 3, cz + 4, W * 0.62, D * 0.5, 7, 'shed'); add(b.x0 + 4, cz + 5, 3.4, 3.4, 21, 'stack'); add(b.x0 + 4, cz - 3, 3.4, 3.4, 17, 'stack'); add(cx + 4, b.z0 + 4, 14, 3, 3, 'container'); }
    } else if (zone === 'oldtown') {
      // Narrow row houses along the kerb, leaving a courtyard or canal bank inside.
      const wet = (x: number, z: number) => [-3.6, 0, 3.6].some((u) => [-3.6, 0, 3.6].some((v) => isWater(x + u, z + v)));
      if (i === 2 && j === 3) { add(cx, cz, 7, 7, 24, 'clock'); add(cx - 9, cz + 9, 6, 6, 6, 'house'); add(cx + 9, cz - 9, 6, 6, 7, 'house'); add(cx + 9, cz + 9, 6, 6, 5.5, 'house'); add(cx - 9, cz - 9, 6, 6, 6.5, 'house'); continue; }
      const nx = Math.floor((W - 2) / 6.2), nz = Math.floor((D - 14) / 6.2);
      for (let k = 0; k < nx; k++) for (const z of [b.z0 + 4, b.z1 - 4]) { const x = cx + (k - (nx - 1) / 2) * 6.2; if (!wet(x, z) && rand(0, 1) < 0.92) add(x, z, 5.8, 5.8, rand(4.5, 8.5), rand(0, 1) < 0.75 ? 'house' : 'brick'); }
      for (let k = 0; k < nz; k++) for (const x of [b.x0 + 4, b.x1 - 4]) { const z = cz + (k - (nz - 1) / 2) * 6.2; if (!wet(x, z) && rand(0, 1) < 0.85) add(x, z, 5.8, 5.8, rand(4.5, 8.5), 'house'); }
    } else { // boardwalk: low, loud and gappy
      const n = Math.max(2, Math.floor(W / 11));
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) if (rand(0, 1) < 0.88) add(cx + (k - (n - 1) / 2) * (W / n), cz + s * (D / 4 + 0.5), W / n - 3.4, D / 2 - 5, rand(4, 8), rand(0, 1) < 0.5 ? 'arcade' : 'shop');
    }
  }
  // Observatory Gardens: hedged walks around the dome, plus a bandstand.
  add(0, 98, 14, 14, 8, 'dome'); add(0, 98, 20, 20, 1.5, 'office');
  for (const s of [-1, 1]) {
    add(s * 30, 86, 20, 2, 2, 'hedge'); add(s * 40, 98, 2, 18, 2, 'hedge'); add(s * 24, 110, 14, 2, 2, 'hedge'); add(s * 30, 134, 22, 2, 2, 'hedge'); add(s * 8, 138, 2, 9, 2, 'hedge'); add(s * 42, 122, 2, 12, 2, 'hedge');
  }
  add(26, 122, 6, 6, 1.5, 'office');
  for (let x = DECK.x0; x < DECK.x1; x += 18.5) boxes.push({ x0: x, x1: x + 18.5, z0: DECK.z0, z1: DECK.z1, top: DECK.top, base: DECK.top - 1.2, kind: 'deck', color: 0xaab0ba });
  boxes.push({ x0: 74, x1: 112, z0: -92, z1: -80, top: 4.5, base: -2, kind: 'ship', color: 0x34506b });
  add(104, -86, 9, 9, 11, 'office');
  for (let k = 0; k < 3; k++) add(80 + k * 7, -86, 6, 3, 7.5, 'container');
  // One block of the Foundry is cleared for the casting yard. It is done last, so the rest of the city stays where it was.
  const yard = blockRect(0, 1), out = boxes.filter((b) => b.kind === 'stack' || b.x0 < yard.x0 || b.x1 > yard.x1 || b.z0 < yard.z0 || b.z1 > yard.z1);
  out.push({ x0: PRESS.x - 3.5, x1: PRESS.x + 3.5, z0: PRESS.front, z1: PRESS.front + 5, top: 9, base: 0, kind: 'press', color: PALETTE.press[0] });
  // Two rings of hedge inside each walled garden, with their gaps on opposite sides. Also last, for the same reason.
  const hedge = (x0: number, x1: number, z0: number, z1: number) => out.push({ x0, x1, z0, z1, top: HEDGE, base: 0, kind: 'hedge', color: PALETTE.hedge[out.length % 2] });
  for (const m of MAZES) for (const [half, gap] of [[7.5, -1], [3.2, 1]]) for (const s of [-1, 1]) {
    const t = 0.55, side = m.z + s * half;
    hedge(m.x + s * half - t, m.x + s * half + t, m.z - half - t, m.z + half + t);
    if (s !== gap) hedge(m.x - half + t, m.x + half - t, side - t, side + t);
    else { const open = 1.7, mid = m.x + (half > 5 ? 3 : 0); hedge(m.x - half + t, mid - open, side - t, side + t); hedge(mid + open, m.x + half - t, side - t, side + t); }
  }
  return out.filter((b) => b.x1 - b.x0 > 0.3 && b.z1 - b.z0 > 0.3);
}
export const CITY: Box[] = buildCity();
/** The mainland's buildings, kept apart so the port never has to think about them. */
export const WEST: Box[] = buildWest((kind, roll) => PALETTE[kind][Math.floor(roll * PALETTE[kind].length * 0.999)]);

/** Nothing is left standing about on a railway line. */
const onRails = (z: number, pad: number) => [-66, -76, -96].some((t) => Math.abs(z - t) < 1.6 + pad);

/** Is the ground clear of buildings (and dry) in a circle? */
export function isOpen(x: number, z: number, pad: number): boolean {
  const west = x < SHORE;
  if ((west ? WEST : CITY).some((b) => b.base < 3 && x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad)) return false;
  if ((west ? SLOPES_WEST : SLOPES).some((s) => {
    const side = Math.abs(Math.sin(s.angle)) > 0.5;
    return Math.abs(x - s.x) < (side ? s.len : s.wid) / 2 + pad && Math.abs(z - s.z) < (side ? s.wid : s.len) / 2 + pad;
  })) return false;
  if (west && (LIFTS.some((r) => !r.y && Math.hypot(r.x - x, r.z - z) < LIFT_R + pad) || TABLES.some((t) => Math.hypot(t.x - x, t.z - z) < TABLE_R + pad) || onRails(z, pad))) return false;
  if (RIDES.some((r) => Math.hypot(r.x - x, r.z - z) < RIDE_R + pad)) return false;
  if (MOLTEN.some((m) => x > m.x0 - pad && x < m.x1 + pad && z > m.z0 - pad && z < m.z1 + pad)) return false;
  return !isWater(x, z) && !isWater(x + pad, z) && !isWater(x - pad, z) && !isWater(x, z + pad) && !isWater(x, z - pad);
}

/** Open areas big enough for a street fight. */
export const FIGHT_SPOTS = [
  { x: 0, z: 17 }, { x: -51, z: -34 }, { x: 51, z: 34 }, { x: 135, z: -20 }, { x: 135, z: 40 }, { x: -17, z: -72 }, { x: 30, z: -20 },
  { x: -125, z: 34 }, { x: 17, z: 60 }, { x: 0, z: 124 }, { x: -35, z: 123 }, { x: 122, z: 112 }, { x: -165, z: -34 }, { x: -85, z: 112 }, { x: 85, z: -34 }, { x: -125, z: -34 }, { x: 35.5, z: 122 },
];
/** Levy toll booths squatting on junctions. */
export const OUTPOSTS = [
  { x: -85, z: 34 }, { x: 85, z: 34 }, { x: -51, z: -68 }, { x: 122, z: -34 }, { x: -165, z: 34 }, { x: -125, z: 150 }, { x: 51, z: 112 }, { x: 85, z: 150 }, { x: -125, z: -68 }, { x: 51, z: -34 }, ...OUTPOSTS_WEST,
];
export const SHOPS = [{ x: -10, z: 24 }, { x: 133, z: 20 }, { x: -88, z: 100 }, { x: -26, z: 122 }, ...SHOPS_WEST];

/** Timed gate runs. Each gate is a hoop in the air or on the ground. */
export const TRIALS: { name: string; x: number; z: number; time: number; gates: { x: number; y: number; z: number }[] }[] = [
  { name: 'Skyline Sprint', x: 122, z: 72, time: 5, gates: [102, 70, 40, 10, -20, -48, -68, -90].map((x) => ({ x, y: x > 91 ? (113 - x) * 0.318 : x < -57 ? Math.max(0, (79 + x) * 0.318) : 7, z: 72 })) },
  { name: 'Canal Dash', x: -105, z: 0, time: 5, gates: [22, 50, 80, 100, 130].map((z) => ({ x: -105, y: 0, z })).concat([{ x: -105, y: 0, z: 172 }, { x: -60, y: 0, z: 182 }]) },
  { name: 'Harbor Hoops', x: 26, z: -73, time: 6, gates: [[26, 8, -88], [50, 14, -104], [90, 16, -98], [124, 18, -80], [135, 14, -48], [135, 9, -10]].map(([x, y, z]) => ({ x, y, z })) },
  { name: 'High Rise', x: -17, z: 20, time: 6, gates: [[-34, 12, 17], [-51, 18, 2], [-34, 24, -17], [0, 26, -17], [34, 20, -17], [34, 12, 17]].map(([x, y, z]) => ({ x, y, z })) },
  ...TRIALS_WEST,
];

/** Things the Levy has put up to charge, watch or nag people. All of it can be smashed, and stays smashed for the run. */
export interface Fixture { kind: 'meter' | 'camera' | 'billboard'; x: number; y: number; z: number; /** Which way it faces. */ a: number; /** Half its width, and its height. */ r: number; h: number }

function putUp(seed: number, RX: number[], RZ: number[], road: typeof hasRoad, boxes: Box[]): Fixture[] {
  const r = { rng: seed }, out: Fixture[] = [], busy = [...GLOVE_SPOTS, ...SHOPS, ...TRIALS, ...OUTPOSTS.map((o) => ({ x: o.x + 6.5, z: o.z + 6.5 }))];
  const add = (kind: Fixture['kind'], x: number, z: number, a: number, y = 0) => {
    if (!y && (!isOpen(x, z, 0.6) || busy.some((q) => Math.hypot(q.x - x, q.z - z) < 4.5))) return;
    if (out.some((q) => Math.hypot(q.x - x, q.z - z) < (kind === 'billboard' ? 26 : 3))) return;
    out.push({ kind, x, y, z, a, ...{ meter: { r: 0.45, h: 1.9 }, camera: { r: 0.5, h: 4.6 }, billboard: { r: 2, h: 4.4 } }[kind] });
  };
  // A row beside the starting street and another at the far end of the alley, so there is something to break at once.
  if (boxes === CITY) {
    for (const x of [-9, -5, 5, 9]) { add('meter', x, -28.4, Math.PI); add('meter', x, -5.6, 0); }
    add('camera', 6, 6, Math.PI * 0.75);
  }
  // Parking meters in short rows along the kerb.
  for (let i = 0; i < RX.length; i++) for (let j = 0; j < RZ.length; j++) for (const across of [0, 1]) {
    const i2 = i + across, j2 = j + 1 - across;
    if (i2 >= RX.length || j2 >= RZ.length || !road(i, j, i2, j2)) continue;
    const roll = nextRandom(r), side = nextRandom(r) < 0.5 ? 5.7 : -5.7, mx = (RX[i] + RX[i2]) / 2, mz = (RZ[j] + RZ[j2]) / 2;
    if (roll < 0.2) for (const k of [-4.5, 0, 4.5]) if (across) add('meter', mx + k, mz + side, side > 0 ? Math.PI : 0); else add('meter', mx + side, mz + k, side > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  // Cameras watching the junctions.
  for (const x of RX) for (const z of RZ) {
    const roll = nextRandom(r), sx = nextRandom(r) < 0.5 ? 1 : -1, sz = nextRandom(r) < 0.5 ? 1 : -1;
    if (roll < 0.4) add('camera', x + sx * 6, z + sz * 6, Math.atan2(-sx, -sz));
  }
  // Billboards on low roofs, facing the nearest street. A reason to go up.
  for (const b of boxes) {
    if (b.base || b.top < 4 || b.top > 15 || b.kind === 'portal' || b.kind === 'hq' || b.kind === 'vault' || b.kind === 'dome' || b.kind === 'silo' || b.kind === 'stack' || b.kind === 'press' || nextRandom(r) > 0.6) continue;
    const gap = (list: number[], v: number) => Math.min(...list.map((q) => Math.abs(q - v))), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const [side] = [
      { d: gap(RX, b.x0), x: b.x0 + 0.9, z: cz, a: -Math.PI / 2, wide: b.z1 - b.z0 }, { d: gap(RX, b.x1), x: b.x1 - 0.9, z: cz, a: Math.PI / 2, wide: b.z1 - b.z0 },
      { d: gap(RZ, b.z0), x: cx, z: b.z0 + 0.9, a: Math.PI, wide: b.x1 - b.x0 }, { d: gap(RZ, b.z1), x: cx, z: b.z1 - 0.9, a: 0, wide: b.x1 - b.x0 },
    ].filter((q) => q.wide >= 5.5).sort((p, q) => p.d - q.d);
    if (side && side.d < 9 && !GUNS.some((g) => Math.hypot(g.x - side.x, g.z - side.z) < 4) && !boxes.some((q) => q.top > b.top && side.x > q.x0 - 2 && side.x < q.x1 + 2 && side.z > q.z0 - 2 && side.z < q.z1 + 2)) add('billboard', side.x, side.z, side.a, b.top);
  }
  return out;
}
/** The port's come first. The mainland's follow, so a run that never crosses the bridge cannot tell they are there. */
export const FIXTURES: Fixture[] = [...putUp(4711, ROADS_X, ROADS_Z, hasRoad, CITY), ...putUp(5150, ROADS_WX, ROADS_WZ, hasRoadWest, WEST)];

/** Gantry cranes along the quay. Each one swings a box between the street and the water. */
export const CRANES = [-66, -27, 30, 70].map((x) => ({ x, z: -75 }));

/** The middle of the Canal Quarter. */
export const CANAL_QUARTER = { x: -108, z: 75 };
/** Rooftops of the Canal Quarter, and which others are within a leap of each. */
export const ROOFS = CITY.filter((b) => !b.base && (b.kind === 'house' || b.kind === 'brick') && districtAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) === 'oldtown')
  .map((b) => ({ x: (b.x0 + b.x1) / 2, y: b.top, z: (b.z0 + b.z1) / 2, hw: (b.x1 - b.x0) / 2, hd: (b.z1 - b.z0) / 2, near: [] as number[] }));
ROOFS.forEach((r) => { r.near = ROOFS.flatMap((q, i) => (q !== r && Math.hypot(q.x - r.x, q.z - r.z) < 21 ? [i] : [])); });

/** Cloth that throws people back up: awnings over the pavement, and washing strung across streets and canals. `a` points out from the wall, or along the rope. */
export interface Bouncer { kind: 'awning' | 'line'; x: number; y: number; z: number; a: number; /** Half its size along `a`, and across it. */ long: number; wide: number }

function hangOut(): Bouncer[] {
  const r = { rng: 1887 }, out: Bouncer[] = [], keep = [...SHOPS, ...OUTPOSTS, ...GLOVE_SPOTS];
  const near = (list: number[], v: number) => Math.min(...list.map((q) => Math.abs(q - v)));
  for (const h of ROOFS) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const edge = nx ? h.hw : h.hd, x = h.x + nx * (edge + 1.2), z = h.z + nz * (edge + 1.2);
    if (nextRandom(r) > 0.62 || near(nx ? ROADS_X : ROADS_Z, nx ? x : z) > 8 || !isOpen(x + nx * 1.4, z + nz * 1.4, 0.3) || keep.some((q) => Math.hypot(q.x - x, q.z - z) < 5)) continue;
    out.push({ kind: 'awning', x, y: 2.9, z, a: Math.atan2(nx, nz), long: 1.4, wide: 2.3 });
  }
  for (const p of ROOFS) for (const q of ROOFS) {
    const alongX = Math.abs(p.z - q.z) < 1.5 && q.x > p.x, alongZ = Math.abs(p.x - q.x) < 1.5 && q.z > p.z;
    if (!alongX && !alongZ) continue;
    const from = alongX ? p.x + p.hw : p.z + p.hd, to = alongX ? q.x - q.hw : q.z - q.hd, gap = to - from, x = alongX ? (from + to) / 2 : (p.x + q.x) / 2, z = alongX ? (p.z + q.z) / 2 : (from + to) / 2;
    if (gap < 9 || gap > 17 || nextRandom(r) > 0.6) continue;
    if (CITY.some((b) => b.top > 3 && x + (alongX ? gap / 2 - 0.3 : 1.2) > b.x0 && x - (alongX ? gap / 2 - 0.3 : 1.2) < b.x1 && z + (alongX ? 1.2 : gap / 2 - 0.3) > b.z0 && z - (alongX ? 1.2 : gap / 2 - 0.3) < b.z1)) continue; // something in the way
    if (SLOPES.some((s) => Math.abs(s.x - x) < 13 && Math.abs(s.z - z) < 13)) continue;
    out.push({ kind: 'line', x, y: Math.max(4, Math.min(6.4, Math.min(p.y, q.y) - 0.5)), z, a: alongX ? Math.PI / 2 : 0, long: gap / 2 - 0.4, wide: 1.3 });
  }
  return out;
}
export const BOUNCERS: Bouncer[] = hangOut();
