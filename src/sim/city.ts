import { nextRandom } from './rng';

export type BoxKind = 'tower' | 'office' | 'brick' | 'house' | 'shop' | 'warehouse' | 'container';
export interface Box { x0: number; x1: number; z0: number; z1: number; top: number; kind: BoxKind; color: number }

/** Centre lines of the streets. Blocks sit between them. */
export const ROADS_X = [-85, -51, -17, 17, 51, 85];
export const ROADS_Z = [-68, -34, 0, 34, 68];
export const ROAD_W = 10;
export const BLOCK = 24;
export const BOUNDS = { x0: -91, x1: 116, z0: -112, z1: 74 };
export const PLAZA = { x: 0, z: 17 };
export const PIERS = [
  { x0: -60, x1: -48, z0: -101, z1: -76 },
  { x0: -6, x1: 6, z0: -101, z1: -76 },
  { x0: 44, x1: 56, z0: -101, z1: -76 },
];
export const WATER_Z = -76;
export const WATER_X = 108;
export const TRAM_START = -88;
export const TRAM_END = 88;

export function isWater(x: number, z: number): boolean {
  if (x > WATER_X) return true;
  if (z >= WATER_Z) return false;
  return !PIERS.some((p) => x > p.x0 && x < p.x1 && z > p.z0);
}

/** Places the Drafting Glove can be hidden, one per run. */
export const GLOVE_SPOTS = [
  { x: -54, z: -97, name: 'the west pier' },
  { x: 50, z: -97, name: 'the east pier' },
  { x: 98, z: 62, name: 'the far end of the boardwalk' },
  { x: -34, z: -17, name: 'a downtown alley' },
  { x: 34, z: 51, name: 'an uptown alley' },
];

/** Chalk arrows leading from the plaza to the glove, following the streets. */
export function chalkTrail(spot: number): { x: number; z: number; a: number }[] {
  const g = GLOVE_SPOTS[spot];
  const near = (list: number[], v: number) => list.reduce((b, r) => (Math.abs(r - v) < Math.abs(b - v) ? r : b));
  const rx = g.x > 90 ? 97 : near(ROADS_X, g.x);
  const corners = [{ x: 0, z: 3.4 }, { x: rx, z: 3.4 }, { x: rx, z: g.z < -76 ? -73 : g.z }, { x: g.x, z: g.z < -76 ? -73 : g.z }, g];
  const out: { x: number; z: number; a: number }[] = [];
  let carry = 10;
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 0.5) continue;
    let d = carry;
    for (; d < len - 1; d += 9) {
      out.push({ x: a.x + ((b.x - a.x) * d) / len, z: a.z + ((b.z - a.z) * d) / len, a: Math.atan2(b.x - a.x, b.z - a.z) });
    }
    carry = Math.max(1, d - len);
  }
  return out;
}

const PALETTE: Record<BoxKind, number[]> = {
  tower: [0x6fa8c9, 0x8d9fc4, 0x5f8fa8],
  office: [0xd9c7a3, 0xc9a58b, 0xb7c4b1],
  brick: [0xc46a4a, 0xb0563f, 0xd08a5b],
  house: [0xe8b86d, 0xe59a86, 0x9cc6a5, 0xf0d9a0],
  shop: [0xf2c14e, 0xf08a5d, 0x6cc4a1, 0xe6d5b8],
  warehouse: [0x7d8b99, 0xa35d4c, 0x5f7f86],
  container: [0xd95d39, 0x2f7f86, 0xe3a72f, 0x4c6a92],
};

function buildCity(): Box[] {
  const r = { rng: 90210 };
  const rand = (a: number, b: number) => a + (b - a) * nextRandom(r);
  const boxes: Box[] = [];
  const add = (cx: number, cz: number, w: number, d: number, top: number, kind: BoxKind) => {
    const pal = PALETTE[kind];
    boxes.push({
      x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2,
      top: Math.round(top * 2) / 2, kind, color: pal[Math.floor(rand(0, pal.length - 0.001))],
    });
  };
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 4; j++) {
      const cx = (ROADS_X[i] + ROADS_X[i + 1]) / 2;
      const cz = (ROADS_Z[j] + ROADS_Z[j + 1]) / 2;
      if (i === 2 && j === 2) continue; // Meridian Plaza
      if (i === 3 && j === 1) { // pocket park with a single kiosk
        add(cx + 6, cz + 6, 6, 5, 4, 'shop');
        continue;
      }
      if (j === 0) {
        if (i % 2 === 0) {
          add(cx, cz + 5, 20, 10, rand(6, 8), 'warehouse');
          add(cx - 6, cz - 7, 7, 3, 3, 'container');
          add(cx + 3, cz - 7, 7, 3, 6, 'container');
        } else {
          add(cx - 5.5, cz, 9, 19, rand(5.5, 7.5), 'warehouse');
          add(cx + 6, cz + 6, 3, 7, 6, 'container');
          add(cx + 6, cz - 5, 7, 3, 3, 'container');
        }
        continue;
      }
      const kinds: BoxKind[] = i === 4 ? ['shop'] : j === 3 ? ['house', 'brick'] : ['office', 'brick', 'tower'];
      const [lo, hi] = i === 4 ? [4.5, 7] : j === 3 ? [6, 10] : [8, 17];
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const kind = kinds[Math.floor(rand(0, kinds.length - 0.001))];
        add(cx + sx * 5.9, cz + sz * 5.9, 8.6, 8.6, rand(lo, hi) + (kind === 'tower' ? 3 : 0), kind);
      }
    }
  }
  return boxes;
}

export const CITY: Box[] = buildCity();

/** Open areas big enough for a street fight. */
export const FIGHT_SPOTS = [
  { x: 0, z: 17 }, { x: -51, z: -34 }, { x: 51, z: 34 }, { x: 97, z: -20 }, { x: 97, z: 34 },
  { x: -17, z: -72 }, { x: 30, z: -20 }, { x: -85, z: 34 }, { x: 17, z: 68 }, { x: 0, z: -90 },
];
