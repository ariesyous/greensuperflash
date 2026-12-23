import { expect, it } from 'vitest';
import { playRun } from './bot';

const verbose = import.meta.env.VITE_VERBOSE;

// One hero for the whole run: nothing may require the other one.
for (const hero of ['quickstep', 'tonnage'] as const) for (const seed of [1, 2, 3]) it(`${hero} can finish a full run alone (seed ${seed})`, () => {
  const r = playRun(seed, hero, 'mixed');
  if (verbose) console.log(r.line + '\n   ' + r.log.join(' | '));
  expect(r.w.phase).toBe('won');
}, 60000);

it('mixing moves beats mashing attack', () => {
  let mash = 0, mixed = 0;
  for (const seed of [1, 2, 3]) {
    const a = playRun(seed, 'quickstep', 'mash', 15), b = playRun(seed, 'quickstep', 'mixed', 15);
    if (verbose) console.log(a.line);
    mash += a.w.score / a.w.time; mixed += b.w.score / b.w.time;
  }
  expect(mixed).toBeGreaterThan(mash * 1.25);
}, 60000);
