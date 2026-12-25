import { type Box, BOUNDS, canDrive, CITY, type District, FIGHT_SPOTS, hasRoad, PLAZA, ROADS_X, ROADS_Z, SEA, type Slope, SLOPES, WEST } from './city';
import { FORECOURT, hasRoadWest, ROADS_WX, ROADS_WZ, SEA_WEST, SLOPES_WEST, SPOTS_WEST } from './mainland';
import { Near } from './near';

export type AreaId = 'port' | 'mainland';
type Rect = { x0: number; x1: number; z0: number; z1: number };
type Roads = (i: number, j: number, i2: number, j2: number) => boolean;

/** A part of the world a run can be in. Only one is ever awake. */
export interface Area {
  near: Near; slopes: Slope[];
  /** Past `sea` a current carries people back, and nothing gets past `bounds`. */
  sea: Rect; bounds: Rect;
  roadsX: number[]; roadsZ: number[]; hasRoad: Roads; canDrive: Roads;
  /** Where fights break out, and where the last one does. */
  spots: { x: number; z: number }[]; plaza: { x: number; z: number };
  districts: District[];
  /** An airship circles the middle of this and never leaves it. */
  sky: Rect & { x: number; z: number };
}
const boxes = (list: Box[]) => new Near(list);

export const AREAS: Record<AreaId, Area> = {
  port: {
    near: boxes(CITY), slopes: SLOPES, sea: SEA, bounds: BOUNDS, roadsX: ROADS_X, roadsZ: ROADS_Z, hasRoad, canDrive, spots: FIGHT_SPOTS, plaza: PLAZA,
    districts: ['downtown', 'docks', 'boardwalk', 'oldtown', 'foundry', 'gardens'], sky: { x0: -120, x1: 90, z0: -40, z1: 130, x: -20, z: 40 },
  },
  mainland: {
    near: boxes(WEST), slopes: SLOPES_WEST, sea: SEA_WEST, bounds: { x0: SEA_WEST.x0 - 14, x1: SEA_WEST.x1, z0: SEA_WEST.z0 - 14, z1: SEA_WEST.z1 + 14 }, roadsX: ROADS_WX, roadsZ: ROADS_WZ, hasRoad: hasRoadWest, canDrive: hasRoadWest, spots: SPOTS_WEST, plaza: FORECOURT,
    districts: ['interchange', 'railyard', 'heights'], sky: { x0: -480, x1: -285, z0: -70, z1: 105, x: -380, z: 25 },
  },
};
export const areaOf = (w: { area: AreaId }) => AREAS[w.area];
