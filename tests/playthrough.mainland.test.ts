import { expect, it } from 'vitest';
import { clone, fingerprint } from '../src/net/coop';
import { over } from '../src/sim/combat';
import { HEROES } from '../src/sim/types';
import { step } from '../src/sim/world';
import { bot } from './bot';
import { atBridge } from './helpers';

/** Bots take a run over the bridge and play it to the end. They are clumsy, so losing now and then is fine: getting stuck is not. */
it.each(HEROES.map((h, i) => [h, i + 2] as const))('%s crosses and settles it with the Chief Collector', (hero, seed) => {
  const w = atBridge(seed, 1, hero, { rules: { count: 1 } }), did = new Set<string>(); let n = 0, floors = 0;
  for (; n < 3600 * 14 && !over(w); n++) { step(w, [bot(w, n, 'mixed', true)]); for (const e of w.events) { if (e.k === 'crimeWon') did.add(e.s); if (e.k === 'leap') floors++; } }
  console.log(`${hero} seed ${seed}: ${w.phase} on the ${w.area} after ${Math.round(w.time)}s, jobs ${[...did].join(' ')}, floors ${floors}, lives ${w.lives}`);
  expect(w.area).toBe('mainland'); expect(['won', 'lost']).toContain(w.phase); expect(w.score).toBeGreaterThanOrEqual(5000); if (w.phase === 'won') expect(floors).toBe(2);
}, 90000);

it('two players cross together and stay in step', () => {
  const w = atBridge(12, 2, 'plumbline', { mate: 'quickstep' }); let c = clone(w), n = 0;
  for (; n < 3600 * 14 && !over(w); n++) {
    const f = w.players.map((p, i) => { const o = bot({ ...w, players: [p, ...w.players.filter((q) => q !== p)] }, n + i * 7, 'mixed', true); return { ...o, pick: w.offer && w.chooser === i && n % 30 === 0 ? (w.offer[1] === 'cross' ? 1 : 0) : -1 }; });
    step(w, f); step(c, f); if (n % 600 === 0) { expect(fingerprint(c)).toBe(fingerprint(w)); expect(c).toEqual(w); c = clone(w); }
  }
  console.log(`pair: ${w.phase} on the ${w.area} after ${Math.round(w.time)}s`);
  expect(w.area).toBe('mainland'); expect(['won', 'lost']).toContain(w.phase);
}, 120000);
