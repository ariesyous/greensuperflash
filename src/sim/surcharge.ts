import type { World } from './types';

/** Each Surcharge level keeps every rule before it and adds one more. Crooks also get a little tougher each time. */
export const SURCHARGES: [name: string, what: string][] = [
  ['Rush hour', 'Jobs have less time, and calls do not wait as long'],
  ['Tough patrols', 'Elite crooks from the start, and a bruiser at every toll booth'],
  ['No sick pay', 'Wounds only close by themselves in districts you have freed'],
  ['Rematch', 'The second lieutenant brings the first one back'],
  ['No mercy', 'Two failed jobs bring the boss, and any boss can end your run'],
];
/** Whether the rule that arrives at this level is on. */
export const rule = (w: World, level: number) => w.heat >= level;
export const RUSH = 1, PATROLS = 2, SICK = 3, REMATCH = 4, MERCY = 5;
