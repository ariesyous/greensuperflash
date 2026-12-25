import { T } from '../config/tuning';
import { pick, SKY, stream } from './rng';
import type { World } from './types';

export type Condition = 'clear' | 'night' | 'light' | 'barrels' | 'gridlock' | 'festival';
/** What sort of day it is. Each seed has one, for the whole run. */
export const CONDITIONS: Record<Condition, [name: string, what: string]> = {
  clear: ['Clear day', 'Nothing unusual in the forecast'],
  night: ['Night shift', 'Crooks see less far, so you strike first'],
  light: ['Light gravity', 'Everything jumps higher and falls slower'],
  barrels: ['Barrel delivery', 'Somebody left explosive barrels everywhere'],
  gridlock: ['Gridlock', 'Twice the traffic to throw'],
  festival: ['Street festival', 'Bigger crowds fill your Merge meter faster'],
};
export const conditionFor = (seed: number) => pick(stream(seed, SKY), Object.keys(CONDITIONS) as Condition[]);
export const gravity = (w: World) => (w.sky === 'light' ? T.gravity * T.sky.light : T.gravity);
