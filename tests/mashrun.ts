import { expect, it } from 'vitest';
import { playRun } from './bot';

/**
 * Single runs vary a lot, so this is checked over 24 cities, split into files that run side by side. Everyone plays for the same three
 * minutes: mistakes make a run longer, and the late game pays best, so whole runs would flatter whoever makes more of them.
 */
export function mixBeatsMash(seeds: number[]) {
  it(`mixing moves beats mashing attack (cities ${seeds.join(', ')})`, () => {
    let mash = 0, mixed = 0;
    for (const seed of seeds) {
      const a = playRun(seed, 'quickstep', 'mash', 3), b = playRun(seed, 'quickstep', 'mixed', 3);
      mash += a.w.score / a.w.time; mixed += b.w.score / b.w.time;
    }
    if (import.meta.env.VITE_VERBOSE) console.log(`mixed ${mixed.toFixed(0)} mash ${mash.toFixed(0)} ratio ${(mixed / mash).toFixed(2)}`);
    expect(mixed).toBeGreaterThan(mash * 1.1);
  }, 180000);
}
