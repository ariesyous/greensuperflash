import { expect, it } from 'vitest';
import { clone, fingerprint } from '../src/net/coop';
import { type BaseHero } from '../src/sim/types';
import { over } from '../src/sim/combat';
import { createWorld, step } from '../src/sim/world';
import { bot } from './bot';

/** Two bots play whole runs together, one seat each, while a copy is checked against the original as they go. */
const pairs: [BaseHero, BaseHero, number][] = [['quickstep', 'tonnage', 11], ['plumbline', 'quickstep', 12]];
it.each(pairs)('%s and %s finish a run together', (a, b, seed) => {
  const w = createWorld(seed, 2, { hero: a, mate: b }); let kos = 0, merges = 0, n = 0, c = clone(w); const picks = [0, 0];
  for (; n < 60 * 900 && !over(w); n++) {
    const f = w.players.map((p, i) => { const view = { ...w, players: [p, ...w.players.filter((q) => q !== p)] }; const o = bot(view, n + i * 7, 'mixed'); return { ...o, pick: w.offer && w.chooser === i && n % 30 === 0 ? 0 : -1 }; });
    if (w.offer && n % 30 === 0) picks[w.chooser]++;
    step(w, f); if (n < 9000) { step(c, f); if (n % 600 === 0) { expect(fingerprint(c)).toBe(fingerprint(w)); c = clone(w); } }
    for (const e of w.events) { if (e.k === 'ko') kos++; if (e.k === 'merge') merges++; }
  }
  console.log(`${a}+${b} seed ${seed}: ${w.phase} ${Math.round(w.time)}s ${w.finale} kos ${kos} merges ${merges} picks ${picks} solved ${w.solved} lost ${w.lost} stunts ${JSON.stringify(w.stunts)}`);
  expect(w.phase).toBe('won'); expect(Math.min(...picks)).toBeGreaterThan(2); expect(kos).toBeLessThan(25);
}, 90000);
