import { expect, it } from 'vitest';
import { clone, fingerprint } from '../src/net/coop';
import type { Mode } from '../src/sim/modes';
import { type BaseHero, HEROES, type World } from '../src/sim/types';
import { createWorld, step } from '../src/sim/world';
import { bot, playRun } from './bot';

const LEAST: Partial<Record<Mode, (w: World) => boolean>> = { rampage: (w) => w.phase === 'won' && w.bout.top >= 3, endless: (w) => w.bout.round >= 1, rush: (w) => w.phase === 'won' };

/** A mode played by each hero alone. Each mode has its own files so they run side by side. */
export function soloRuns(mode: Mode, heroes: BaseHero[] = HEROES) {
  it.each(heroes)(`${mode}: %s can play it alone`, (hero) => {
    const { w, line } = playRun(6, hero, 'mixed', mode === 'endless' ? 12 : 10, { mode });
    if (import.meta.env.VITE_VERBOSE) console.log(line);
    expect(LEAST[mode]!(w), line).toBe(true);
  }, 90000);
}

/** And by two bots together, one seat each, checked against a copy as they go. */
export function pairRun(mode: Mode) {
  it(`${mode}: two heroes stay in step`, () => {
    const w = createWorld(12, 2, { hero: 'plumbline', mate: 'tonnage', mode }); let c = clone(w);
    for (let n = 0; n < 60 * 150 && w.phase !== 'won' && w.phase !== 'lost'; n++) {
      const f = w.players.map((p, i) => ({ ...bot({ ...w, players: [p, ...w.players.filter((q) => q !== p)] }, n + i * 7, 'mixed'), pick: w.offer && w.chooser === i && n % 30 === 0 ? 0 : -1 }));
      step(w, f); step(c, f); if (n % 600 === 0) { expect(fingerprint(c)).toBe(fingerprint(w)); c = clone(w); }
    }
    expect(w.time).toBeGreaterThan(60); expect(Object.keys(w.up).length).toBeGreaterThan(1);
  }, 90000);
}
