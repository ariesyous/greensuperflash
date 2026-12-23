/**
 * Makes the recorded sounds. Needs ffmpeg, and ELEVENLABS_API_KEY in .env.
 *
 *   npm run sounds             make whatever is missing from audio-src, then pack everything
 *   npm run sounds hit boom    make these again (this spends credits), then pack everything
 *
 * The originals stay in audio-src, which git ignores: the licence does not allow sharing them as separate files.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const DRY = 'Punchy stylised arcade game sound effect, close and dry, starts instantly, no music, no voice.';
/** `ask` seconds are generated, at most `keep` are used, and `level` is how loud the loudest moment is, in dB. Sounds you hear all the time have several `takes`. A higher `edge` skips more of a slow start. */
const CLIPS = {
  hit: { takes: 3, ask: 0.5, keep: 0.22, level: -18, text: 'One sharp slap of a leather glove on a punching bag, bright cracking smack, crisp midrange, very little bass.' },
  heavy: { takes: 2, ask: 1, keep: 0.5, level: -16, text: 'Loud powerful superhero punch impact, hard meaty smack with a bright bone-crunching crack.' },
  dash: { takes: 3, ask: 0.5, keep: 0.32, level: -30.5, text: 'One very fast whoosh of a speedster dashing past, airy and sharp.' },
  throw: { ask: 0.7, keep: 0.45, level: -33, text: 'One heavy object hurled through the air, strong low whoosh.' },
  shock: { ask: 1.2, keep: 0.95, level: -12.5, text: 'One boulder slammed into a concrete road, loud cracking stone and scattering rubble over a heavy thump, gritty midrange.' },
  crash: { takes: 2, ask: 1.2, keep: 0.85, level: -18.5, text: 'One car smashing into a wall, crumpling metal and a little breaking glass.' },
  boom: { takes: 2, ask: 1.8, keep: 1.4, level: -11, text: 'One car exploding, deep fiery blast with a short scatter of debris.' },
  smash: { takes: 2, ask: 0.9, keep: 0.65, level: -14.5, text: 'One parking meter smashed open, metal crunch and a bright burst of coins spilling.' },
  boost: { ask: 0.9, keep: 0.65, level: -26.5, text: 'One freight train engine surging forward, burst of steam and power.' },
  merge: { ask: 2.2, keep: 1.9, level: -17.5, text: 'Heroic power-up transformation, rising energy that locks together with a huge metal clank and a short train horn blast.' },
  splash: { ask: 0.9, keep: 0.6, level: -24.5, text: 'One person hitting water at speed, a single crisp splash.' },
  yay: { takes: 2, ask: 1.2, keep: 1.0, level: -33, text: 'A small crowd of five people on a city street cheering happily, short burst.', plain: true },
  hurt: { takes: 2, ask: 0.6, keep: 0.35, level: -22.5, text: 'One instant painful smack on leather armour, sharp crunchy slap, bright midrange.' },
  ko: { ask: 1.5, keep: 1.2, level: -18, text: 'A superhero knocked out: a heavy body slams to the pavement, then a wobbling power-down that sinks in pitch.' },
  swing: { takes: 2, ask: 0.5, keep: 0.22, level: -35, text: 'One quick fist swinging through empty air, short light whoosh.' },
  jump: { takes: 2, ask: 0.5, keep: 0.25, level: -28.5, text: 'One springy superhero jump, a quick soft shoe push-off and a light upward whoosh.' },
  grab: { ask: 0.5, keep: 0.3, level: -29, text: 'Two strong gloved hands gripping a metal car body, one short metal clunk and creak.' },
  slam: { ask: 0.8, keep: 0.5, level: -27, text: 'One heavy superhero diving fast toward the ground, falling whoosh that gets louder.' },
  unmerge: { ask: 1.1, keep: 0.85, level: -23, text: 'One steam train letting out a long burst of steam as its couplings unlock with a metal clank.' },
  build: { ask: 0.6, keep: 0.4, level: -20, text: 'One instant crystal clink with a short sparkling shimmer, magical and crisp.' },
  burst: { ask: 0.9, keep: 0.7, level: -18, text: 'One oil barrel exploding, short sharp fiery pop with a crackle.' },
  down: { takes: 3, ask: 0.6, keep: 0.4, level: -28, text: 'One crook flopping onto the pavement, soft body thud with a small clatter of dropped tools.' },
  bossStart: { ask: 3, keep: 2.8, level: -17, text: 'A giant machine as tall as a building powering up and stomping forward, groaning metal, hydraulic hiss and a low warning horn.' },
  bossBreak: { ask: 1.6, keep: 1.3, level: -17, text: 'A big glass and steel tank bursting open, shattering glass and a flood of coins hitting concrete.' },
  bossDead: { ask: 3.5, keep: 3.3, level: -12, text: 'A giant machine as tall as a building breaking apart, chain of explosions, tearing metal and a final huge crash.' },
  slip: { ask: 1.2, keep: 0.95, level: -27, text: 'A swirling gust of wind pulling everything along behind a fast runner, rising rushing air.' },
  shoot: { edge: 0.5, ask: 0.5, keep: 0.28, level: -23, text: 'One instant toy air gun pop, very short, snappy and bright.' },
  dodge: { ask: 0.5, keep: 0.26, level: -34, text: 'One very quick sidestep, cloth swish and light air.' },
  perfect: { ask: 1.5, keep: 1.2, level: -18, text: 'One bright glass chime struck at once, its ringing tone bending slowly downward as time slows, airy and shimmering, no bass.' },
  block: { ask: 0.5, keep: 0.28, level: -28, text: 'One hard hit on a steel shield, instant bright metallic clang, short.' },
  resist: { ask: 0.6, keep: 0.35, level: -22.5, text: 'One punch bouncing off a thick rubber stamp, muted dead thunk.' },
  spring: { ask: 0.7, keep: 0.5, level: -25, text: 'One giant metal spring launching somebody high into the air, bouncy boing with a whoosh.' },
  beam: { ask: 0.6, keep: 0.4, level: -29, text: 'One beam of light switching on, a clean bright electric zap with a thin hum.' },
  tool: { ask: 0.7, keep: 0.5, level: -21.5, text: 'A giant steel ruler swinging down and slicing the air, metallic ring and a heavy whoosh.' },
  honk: { takes: 2, ask: 0.5, keep: 0.4, level: -29, text: 'One short annoyed car horn beep in a city street.' },
  honkTruck: { ask: 1, keep: 0.75, level: -31, text: 'One loud tow truck air horn blast.' },
  truck: { ask: 1.6, keep: 1.4, level: -25, text: 'A runaway truck roaring closer, screaming engine, squealing tyres and a panicked air horn.' },
  eek: { takes: 3, ask: 0.6, keep: 0.45, level: -31, text: 'One startled adult on a city street giving a short surprised yelp, cartoonish, not in pain.', plain: true },
  rivalFled: { ask: 1, keep: 0.75, level: -22, text: 'One villain vanishing in a puff of smoke and fluttering paper, quick swoosh.' },
  hook: { ask: 0.7, keep: 0.5, level: -24, text: 'One tow winch hook shot out on a steel cable, zipping line and a clank.' },
  surge: { ask: 1.1, keep: 0.85, level: -23, text: 'An electromagnet charging up, rising electric hum with crackling sparks.' },
  finale: { ask: 1.6, keep: 1.3, level: -11, text: 'Loud powerful superhero finishing punch, hard bright bone-crunching crack, then a ringing metallic shockwave.' },
  creak: { ask: 1, keep: 0.85, level: -21, text: 'A dockside crane hook slipping, rattling chain and groaning steel, then two short warning beeps.' },
  cargo: { ask: 1.4, keep: 1.1, level: -12, text: 'One steel shipping container dropped from a height onto a concrete dock, huge hollow metal crash with a rattle.' },
  bounce: { takes: 2, ask: 0.6, keep: 0.4, level: -25, text: 'One person bouncing off a tight canvas shop awning, springy fabric boing and a cloth flap.' },
  horn: { ask: 2, keep: 1.8, level: -20, text: 'One deep steam ship horn blast across a harbour as a freighter leaves the dock.' },
  engine: { ask: 1.5, keep: 1.2, level: -14, text: 'One ship boiler bursting, metal clang, small explosion and a long hiss of escaping steam.' },
  giveslip: { ask: 1, keep: 0.75, level: -22, text: 'One smoke bomb popping, quick puff and fluttering cloak, a thief darting away.' },
  sizzle: { takes: 2, ask: 0.8, keep: 0.6, level: -22, text: 'One splash of water on red-hot metal, sharp sizzle and hiss, short.' },
  press: { ask: 1, keep: 0.75, level: -15, text: 'One giant industrial stamping press slamming down, deep metallic ka-chunk with a hard steel clang.' },
  steam: { ask: 1.5, keep: 1.3, level: -20, text: 'One big release of high pressure steam from a factory valve, loud hiss fading out.' },
  alarm: { ask: 2, keep: 1.7, level: -24, text: 'An old bank alarm bell ringing urgently, clattering metal bell.' },
  getaway: { ask: 2, keep: 1.6, level: -19, text: 'One getaway van peeling away, tyres screeching and engine revving hard.' },
  whirl: { takes: 2, ask: 1, keep: 0.8, level: -20, text: 'One quick fairground ride whoosh with a cheerful whirl and spring release, playful, short.' },
  soak: { ask: 0.8, keep: 0.55, level: -23, text: 'One wet slapstick slip on soaked grass, squelch and splat, short.' },
  motor: { ask: 1.4, keep: 1.2, level: -17, text: 'One electric fairground motor smashed and dying, metal crunch then a whine winding down.' },
  breach: { ask: 0.9, keep: 0.7, level: -17, text: 'One wooden barricade smashed to pieces, sharp crack and planks clattering.' },
  chant: { ask: 1.6, keep: 1.4, level: -25, text: 'A small friendly crowd marching in the street shouting hey, hey, hey in unison with claps, no words.' },
};
const TRACKS = {
  city: { bpm: 112, bars: [32, 28, 24], ms: 78000, prompt: 'Instrumental funk jazz for a colourful superhero video game set in a sunny bay city. 112 BPM, 4/4, A minor. Walking electric bass, tight dry breakbeat drums, clavinet and Rhodes, short muted brass stabs. Playful, cheeky, confident caper energy. Full groove from the very first beat, constant energy and tempo throughout, no intro, no breakdown, no ending, no fade out, no vocals.' },
  boss: { bpm: 138, bars: [32, 28, 24], ms: 66000, prompt: 'Instrumental boss battle music for a colourful superhero video game, fighting a giant walking machine. 138 BPM, 4/4, A minor. Menacing low brass riffs, driving funk rock drums, growling distorted bass, frantic clavinet, stabbing trumpets. Urgent, dangerous, still fun. Full intensity from the very first beat, constant energy and tempo throughout, no intro, no breakdown, no ending, no fade out, no vocals.' },
  freight: { bpm: 138, bars: [16, 12], ms: 38000, prompt: 'Instrumental power-up music for a colourful superhero video game, the heroes have fused into an unstoppable freight train. 138 BPM, 4/4, A major. Chugging train-beat snare, pounding kick, blazing heroic brass section, slapped bass, wailing organ. Triumphant, unstoppable, joyful. Full intensity from the very first beat, constant energy and tempo throughout, no intro, no breakdown, no ending, no fade out, no vocals.' },
};
const RATE = 44100, SRC = 'audio-src', OUT = 'src/audio', GAP = 0.12;

async function ask(path, body, file) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('Put ELEVENLABS_API_KEY in .env first');
  for (let n = 0; ; n++) {
    const r = await fetch(`https://api.elevenlabs.io/v1/${path}`, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) { writeFileSync(file, Buffer.from(await r.arrayBuffer())); console.log('made', file, r.headers.get('character-cost') ? `(${r.headers.get('character-cost')} credits)` : ''); return; }
    const why = (await r.text()).slice(0, 400);
    if (n >= 3 || (r.status !== 429 && r.status < 500)) throw new Error(`${file}: ${r.status} ${why}`);
    await new Promise((ok) => setTimeout(ok, 2000 * 2 ** n));
  }
}

const read = (file, channels, filter = 'anull') => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-af', filter, '-ac', `${channels}`, '-ar', `${RATE}`, '-f', 'f32le', '-'], { maxBuffer: 2 ** 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const write = (data, channels, file, kbps) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ac', `${channels}`, '-ar', `${RATE}`, '-i', '-', '-map_metadata', '-1', '-b:a', `${kbps}k`, file], { input: Buffer.from(data.buffer) });
/** The loudest moment, counting only what a phone or laptop speaker can play: deep bass alone would come out silent there. */
const loudest = (whole) => {
  const d = new Float32Array(whole.length), k = Math.exp((-2 * Math.PI * 220) / RATE);
  for (let i = 1; i < d.length; i++) d[i] = k * (d[i - 1] + whole[i] - whole[i - 1]);
  return peakLevel(d);
};
const peakLevel = (d) => { const n = Math.round(RATE * 0.05); let top = 0; for (let i = 0; i < d.length; i += n >> 1) { let s = 0; const e = Math.min(d.length, i + n); for (let k = i; k < e; k++) s += d[k] * d[k]; top = Math.max(top, Math.sqrt(s / n)); } return top; };

/** Every effect in one file, trimmed to start at once and set to its level, with a table of where each one is. */
function packClips() {
  const parts = [], table = {}, quiet = []; let at = GAP;
  for (const [name, sound, c] of files) {
    const raw = read(`${SRC}/${name}.mp3`, 1, 'highpass=f=75'), // rumble below this only eats headroom
       peak = raw.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    const first = Math.max(0, raw.findIndex((v) => Math.abs(v) > peak * (c.edge ?? 0.15)) - 88), d = raw.slice(first, first + Math.round(c.keep * RATE));
    for (let i = 0; i < 88; i++) d[i] *= i / 88; // two milliseconds, so a trimmed start does not click
    const fade = Math.min(d.length, Math.round(RATE * Math.min(0.25, c.keep * 0.4)));
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= (i / fade) ** 1.5;
    const top = d.reduce((a, b) => Math.max(a, Math.abs(b)), 0), gain = Math.min(10 ** (c.level / 20) / loudest(d), 1.3 / top);
    if (gain > 8) quiet.push(name);
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * gain); // rounds off the odd spike instead of clipping it
    parts.push([at, d]); (table[sound] ??= []).push([+at.toFixed(4), +(d.length / RATE).toFixed(4)]);
    console.log(name.padEnd(11), `lead ${(first / RATE).toFixed(3)}s`, `kept ${(d.length / RATE).toFixed(2)}s of ${(raw.length / RATE).toFixed(2)}s`, `gain ${(20 * Math.log10(gain)).toFixed(1)}dB`, `peak ${d.reduce((a, b) => Math.max(a, Math.abs(b)), 0).toFixed(2)}`);
    at += d.length / RATE + GAP;
  }
  if (quiet.length) throw new Error(`Nearly silent, make these again: npm run sounds ${quiet.join(' ')}`);
  const all = new Float32Array(Math.ceil(at * RATE)); for (const [t, d] of parts) all.set(d, Math.round(t * RATE));
  write(all, 1, `${OUT}/clips.mp3`, 80);
  return table;
}

/** Cuts the track into a loop a whole number of bars long, where the end sounds most like the start. */
function packTrack(name, { bpm, bars: lengths }) {
  const d = read(`${SRC}/${name}.mp3`, 2), len = d.length / 2, bar = (60 / bpm) * 4 * RATE, mono = new Float32Array(len);
  for (let i = 0; i < len; i++) mono[i] = (d[2 * i] + d[2 * i + 1]) / 2;
  const span = Math.round(bar / 2), same = (a, b, skip) => { let x = 0, p = 0, q = 0; for (let i = 0; i < span; i += skip) { const u = mono[a + i], v = mono[b + i]; x += u * v; p += u * u; q += v * v; } return x / Math.sqrt(p * q + 1e-9); };
  let best = { s: -1 };
  for (const bars of lengths) for (let from = 0; from < 16; from++) {
    const a = Math.round((from / 4) * bar + 0.05 * RATE), b = a + Math.round(bars * bar); if (b + span > len - 2 * RATE) continue;
    for (let o = -2400; o <= 2400; o += 4) { const s = same(a, b + o, 16); if (s > best.s) best = { s, a, b: b + o, bars }; }
  }
  if (!best.bars) throw new Error('The track is too short to loop');
  let fine = best; for (let o = -6; o <= 6; o++) { const s = same(best.a, best.b + o, 1); if (o === -6 || s > fine.s) fine = { ...best, s, b: best.b + o }; }
  const { a, b } = fine, n = b - a, mix = Math.round(0.06 * RATE), pad = Math.round(0.2 * RATE), loop = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { let v = d[2 * (a + i) + c]; if (i < mix) { const k = i / mix; v = v * k + d[2 * (b + i) + c] * (1 - k); } loop[2 * i + c] = v; }
  const gain = 10 ** (-19 / 20) / Math.sqrt(loop.reduce((s, v) => s + v * v, 0) / loop.length);
  // A little of the loop is repeated on both sides, so it does not matter how much silence a browser adds when decoding.
  const out = new Float32Array((n + 2 * pad) * 2); for (let i = 0; i < n + 2 * pad; i++) for (let c = 0; c < 2; c++) out[2 * i + c] = Math.tanh(loop[2 * ((i - pad + n) % n) + c] * gain);
  write(out, 2, `${OUT}/${name}.mp3`, 112);
  console.log(`${name.padEnd(11)} ${fine.bars} bars from ${(a / RATE).toFixed(2)}s, ${(n / RATE).toFixed(3)}s (exact bars would be ${((fine.bars * bar) / RATE).toFixed(3)}s), seam match ${fine.s.toFixed(3)}, gain ${(20 * Math.log10(gain)).toFixed(1)}dB`);
  return { from: 0.1, length: +(n / RATE).toFixed(6) };
}

/** Every recording as [file name, sound, settings]. The first take is just the sound's name, the next is `name-2`. */
const files = Object.entries(CLIPS).flatMap(([sound, c]) => Array.from({ length: c.takes ?? 1 }, (_, n) => [n ? `${sound}-${n + 1}` : sound, sound, c]));
const jobs = files.map(([name, sound, c]) => [name, sound, () => ask('sound-generation?output_format=mp3_44100_128', { text: c.plain ? c.text : `${c.text} ${DRY}`, duration_seconds: c.ask, prompt_influence: 0.6 }, `${SRC}/${name}.mp3`)]);
for (const [name, t] of Object.entries(TRACKS)) jobs.push([name, name, () => ask('music?output_format=mp3_44100_128', { prompt: t.prompt, music_length_ms: t.ms, force_instrumental: true, model_id: 'music_v2_5' }, `${SRC}/${name}.mp3`)]);

const redo = process.argv.slice(2), odd = redo.find((n) => !jobs.some(([name, sound]) => n === name || n === sound));
if (odd) throw new Error(`No sound called ${odd}`);
mkdirSync(SRC, { recursive: true });
const todo = jobs.filter(([name, sound]) => redo.includes(name) || redo.includes(sound) || !existsSync(`${SRC}/${name}.mp3`)), failed = [];
await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await todo.shift()[2]().catch((e) => failed.push(e.message)); }));
if (failed.length) { console.error(failed.join('\n')); process.exit(1); }

const clips = packClips(), loops = Object.fromEntries(Object.entries(TRACKS).map(([name, t]) => [name, packTrack(name, t)]));
writeFileSync(`${OUT}/clips.ts`, `// Written by scripts/sounds.mjs. Each take is where it starts in clips.mp3 and how long it lasts, in seconds.\nexport const CLIPS: Record<string, [at: number, length: number][]> = ${JSON.stringify(clips)};\nexport const LOOPS = ${JSON.stringify(loops)};\n`);
console.log(['clips', ...Object.keys(TRACKS)].map((n) => `${n}.mp3 ${(readFileSync(`${OUT}/${n}.mp3`).length / 1024).toFixed(0)} KB`).join(', '));
