// How hard is each difficulty? Bots play whole runs, several at a time, and this counts who wins.
//   npm run sweep                      Standard and Hard, three cities each (about a minute)
//   npm run sweep -- "hard brutal" 4,5,6
// Aim for: Relaxed always won, Standard at least 80%, Hard 30 to 60%, Brutal under 10%. The bot is clumsy, so people do better.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const HEROES = ['quickstep', 'tonnage', 'plumbline'], [a, b, c, only] = process.argv.slice(2);
if (only === 'run') {
  const { createServer } = await import('vite');
  const v = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error', optimizeDeps: { noDiscovery: true } });
  const { playRun } = await v.ssrLoadModule('/tests/bot.ts'), { PRESETS } = await v.ssrLoadModule('/src/sim/surcharge.ts');
  const r = playRun(+c, b, 'mixed', 12, { rules: PRESETS[a].rules }), w = r.w;
  console.log(JSON.stringify({ preset: a, hero: b, seed: +c, sky: w.sky, end: w.phase, minutes: +(w.time / 60).toFixed(1), jobs: w.solved, kos: r.kos, stars: w.wanted.shown, score: Math.round(w.score) }));
  await v.close(); process.exit(0);
}
const presets = (a ?? 'standard hard').split(' '), seeds = (b ?? '1,2,3').split(','), out = [], queue = seeds.flatMap((s) => presets.flatMap((p) => HEROES.map((h) => [p, h, s])));
const play = (job) => new Promise((done) => {
  const q = spawn(process.execPath, [fileURLToPath(import.meta.url), ...job, 'run']); let text = '', bad = '';
  q.stdout.on('data', (d) => { text += d; }); q.stderr.on('data', (d) => { bad += d; });
  q.on('close', () => { const line = text.split('\n').find((l) => l.startsWith('{')); if (line) out.push(JSON.parse(line)); else console.error(job.join(' '), 'crashed\n', bad.slice(0, 600)); done(); });
});
const worker = async () => { while (queue.length) await play(queue.shift()); };
await Promise.all(Array.from({ length: Math.max(1, Math.min(10, availableParallelism() - 2)) }, worker));
console.table(out.sort((x, y) => presets.indexOf(x.preset) - presets.indexOf(y.preset) || x.hero.localeCompare(y.hero) || x.seed - y.seed));
for (const p of presets) { const r = out.filter((x) => x.preset === p); console.log(`${p}: won ${r.filter((x) => x.end === 'won').length} of ${r.length}, knockouts ${r.map((x) => x.kos).join(' ')}`); }
