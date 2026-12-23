import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { build } from 'vite';
import { expect, it } from 'vitest';

/** Plays these cities both ways on a thread of its own, and gives back the points per second of each. */
function play(bot, seeds) {
  const code = `const { parentPort, workerData: d } = require('node:worker_threads');
    import(d.bot).then(({ playRun }) => { const rate = (s, style) => { const { w } = playRun(s, 'quickstep', style, 3); return w.score / w.time; };
      parentPort.postMessage(d.seeds.map((s) => ({ s, mash: rate(s, 'mash'), mixed: rate(s, 'mixed') }))); });`;
  return new Promise((done, fail) => { new Worker(code, { eval: true, workerData: { bot, seeds } }).on('message', done).on('error', fail); });
}

/**
 * Single runs vary a lot, and even eight cities can be swung by one lucky run, so all 24 are judged together. Everyone plays for the same
 * three minutes: mistakes make a run longer, and the late game pays best, so whole runs would flatter whoever makes more of them.
 */
it('mixing moves beats mashing attack (24 cities)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mash-'));
  try {
    await build({ configFile: false, logLevel: 'silent', build: { ssr: 'tests/bot.ts', outDir: dir, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'bot.mjs' } } } });
    const bot = pathToFileURL(join(dir, 'bot.mjs')).href, runs = (await Promise.all([0, 1, 2, 3].map((k) => play(bot, Array.from({ length: 6 }, (_, i) => 1 + k + i * 4))))).flat();
    const mash = runs.reduce((n, r) => n + r.mash, 0), mixed = runs.reduce((n, r) => n + r.mixed, 0);
    if (import.meta.env.VITE_VERBOSE) console.log(`mixed ${mixed.toFixed(0)} mash ${mash.toFixed(0)} ratio ${(mixed / mash).toFixed(2)}`);
    expect(runs.length).toBe(24);
    expect(mixed).toBeGreaterThan(mash * 1.1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 240000);
