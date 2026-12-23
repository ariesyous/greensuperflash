import { Sound } from './audio/audio';
import { T } from './config/tuning';
import { Input } from './input/input';
import { LocalTransport } from './net/transport';
import { View } from './render/view';
import type { GameEvent, World } from './sim/types';
import { createWorld, step } from './sim/world';
import { Hud } from './ui/hud';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const coarse = matchMedia('(pointer: coarse)').matches;
const saved = localStorage.getItem('ml.quality');
const low = saved ? saved === 'low' : coarse;

const view = new View(canvas, low ? 0 : 1), input = new Input(canvas), hud = new Hud(input, view), sound = new Sound(), net = new LocalTransport();
const newSeed = () => (Math.random() * 2 ** 31) | 0;

let world: World = createWorld(newSeed(), net.playerCount);
let mode: 'title' | 'play' | 'pause' | 'end' = 'title';
let best = Number(localStorage.getItem('ml.best')) || 0;
let bank = 0, last = performance.now(), freeze = 0;

function title() {
  mode = 'title'; view.reset(); world = createWorld(newSeed(), net.playerCount); hud.show(false);
  hud.titleScreen(best, low, play, () => { localStorage.setItem('ml.quality', low ? 'high' : 'low'); location.reload(); });
}
function play() {
  sound.unlock(); view.reset(); world = createWorld(newSeed(), net.playerCount);
  input.clear(); hud.closeScreen(); hud.show(true); bank = 0; mode = 'play';
  if (input.device === 'touch') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}
function pause() {
  if (mode === 'pause') { hud.closeScreen(); input.clear(); mode = 'play'; }
  else if (mode === 'play') { mode = 'pause'; hud.pauseScreen(pause, title); }
}
function finish() {
  mode = 'end'; best = Math.max(best, world.score); localStorage.setItem('ml.best', String(best));
  hud.endScreen(world, best, play, title);
}
input.onPause = hud.onPause = pause;
hud.onMute = () => sound.toggle();
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

const HEAVY = new Set<GameEvent['k']>(['heavy', 'shock', 'bossBreak', 'merge']);

function advance(dt: number) {
  // A few frozen milliseconds on big impacts make them land. Display only: the simulation is unaffected.
  if (freeze > 0) { freeze -= dt; return; }
  bank = Math.min(bank + dt, 0.1);
  while (bank >= T.dt) {
    bank -= T.dt;
    step(world, net.collect(input.sample((x, y) => view.aim(world.players[0], x, y))));
    if (world.events.length) {
      view.events(world.events); hud.events(world.events); sound.events(world.events);
      if (world.events.some((e) => HEAVY.has(e.k))) freeze = 0.045;
    }
    if (world.phase === 'won') { finish(); break; }
  }
}

view.engine.runRenderLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'play') advance(dt);
  view.render(world, mode === 'play' ? bank / T.dt : 1, mode === 'pause' ? 0 : dt, mode === 'title');
  if (mode === 'play') hud.update(world, dt);
  sound.groove(mode === 'play' ? world : null);
});
title();

// Handy while developing: inspect or drive the game from the console.
if (import.meta.env.DEV) Object.assign(window, { ml: { get world() { return world; }, view, input, play, step, T } });
