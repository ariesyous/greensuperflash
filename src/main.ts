import { Sound } from './audio/audio';
import { T } from './config/tuning';
import { Input } from './input/input';
import { bank as bankRun, pool, save, store } from './meta';
import { LocalTransport } from './net/transport';
import { View } from './render/view';
import { type BaseHero, Btn, type GameEvent, type World } from './sim/types';
import { createWorld, step } from './sim/world';
import { Hud } from './ui/hud';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const coarse = matchMedia('(pointer: coarse)').matches;
const saved = localStorage.getItem('ml.quality');
const low = saved ? saved === 'low' : coarse;

const view = new View(canvas, low ? 0 : 1), input = new Input(canvas), hud = new Hud(input, view), sound = new Sound(), net = new LocalTransport();
const fresh = () => createWorld((Math.random() * 2 ** 31) | 0, net.playerCount, { hero: save.hero, heat: save.heat, pool: pool() });

let world: World = fresh();
let mode: 'title' | 'play' | 'pause' | 'end' = 'title';
let bank = 0, last = performance.now(), freeze = 0;

function setMode(m: typeof mode) { mode = m; input.playing = m === 'play'; if (m !== 'play') input.free(); }
/** The title backdrop: a fresh city with nothing parked between the camera and the hero. */
function stage() {
  const w = fresh(), p = w.players[0];
  w.props = w.props.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 16);
  return w;
}
function title() {
  if (mode === 'pause' && world.solved > 0) bankRun(world);
  setMode('title'); view.reset(); world = stage(); hud.show(false);
  hud.titleScreen(low, {
    play, quality: () => { localStorage.setItem('ml.quality', low ? 'high' : 'low'); location.reload(); },
    hero: (h: BaseHero) => { save.hero = h; store(); view.reset(); world = stage(); },
    heat: (n: number) => { save.heat = n; store(); view.reset(); world = stage(); },
  });
}
function play() {
  sound.unlock(); view.reset(); world = fresh(); view.cam.snap(world);
  input.clear(); hud.closeScreen(); hud.show(true); bank = 0; setMode('play');
  if (input.device === 'touch') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  input.capture(canvas);
}
function resume() { hud.closeScreen(); input.clear(); setMode('play'); if (!world.offer) input.capture(canvas); }
function pause() {
  if (mode === 'pause') resume();
  else if (mode === 'play') { setMode('pause'); hud.pauseScreen(world, resume, title, () => { resume(); input.press(Btn.Swap); setTimeout(() => input.release(Btn.Swap), 80); }); }
}
function finish() { setMode('end'); const best = save.best, news = bankRun(world); hud.endScreen(world, best, news, play, title); }
input.onPause = hud.onPause = pause;
hud.onMute = () => sound.toggle();
hud.onPicked = () => input.capture(canvas);
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

const HEAVY = new Set<GameEvent['k']>(['heavy', 'shock', 'bossBreak', 'merge', 'perfect']);

function advance(dt: number) {
  // A few frozen milliseconds on big impacts make them land. Display only: the simulation is unaffected.
  if (freeze > 0) { freeze -= dt; return; }
  bank = Math.min(bank + dt, 0.1);
  while (bank >= T.dt) {
    bank -= T.dt;
    const had = !!world.offer;
    input.choosing = had;
    step(world, net.collect(input.sample(view.cam.yaw, world.players[0].hero === 'plumbline' ? view.cam.sight() : undefined)));
    if (world.events.length) {
      view.events(world.events); hud.events(world.events); sound.events(world.events);
      if (world.events.some((e) => HEAVY.has(e.k))) freeze = 0.045;
    }
    if (!!world.offer !== had) { if (world.offer) { input.clear(); input.free(); } else if (input.device === 'keys') input.capture(canvas); }
    if (world.phase === 'won') { finish(); break; }
  }
}

view.engine.runRenderLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const turn = input.look(dt);
  view.cam.follow = input.device === 'touch' ? 1.7 : input.device === 'pad' ? 1.1 : 0.7;
  if (mode === 'play') { if (!world.offer) view.cam.look(turn.x, turn.y); advance(dt); }
  view.render(world, mode === 'play' ? bank / T.dt : 1, mode === 'pause' || world.offer ? 0 : dt, mode === 'title');
  if (mode === 'play') hud.update(world, dt);
  sound.groove(mode === 'play' ? world : null);
});
title();

// Handy while developing: inspect or drive the game from the console.
if (import.meta.env.DEV) Object.assign(window, { ml: { get world() { return world; }, get mode() { return mode; }, view, input, hud, play, step, T, save } });
