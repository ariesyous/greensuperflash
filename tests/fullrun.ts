import { expect, it } from 'vitest';
import type { BaseHero } from '../src/sim/types';
import { playRun } from './bot';

/** One hero for the whole run: nothing may require another. Each hero has its own file so they run side by side. */
export function fullRuns(hero: BaseHero) {
  for (const seed of [1, 2, 3]) it(`${hero} can finish a full run alone (seed ${seed})`, () => {
    const r = playRun(seed, hero, 'mixed');
    if (import.meta.env.VITE_VERBOSE) console.log(r.line + '\n   ' + r.log.join(' | '));
    expect(r.w.phase).toBe('won');
  }, 60000);
}
