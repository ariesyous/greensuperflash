import { Sound } from './audio/audio';
import { T } from './config/tuning';
import { Input } from './input/input';
import { newSeed, poolFor, readCode, type RunCode } from './sim/code';
import { bank as bankRun, bestOf, counts, noteDaily, openDaily, pool, save, settings, store, storeSettings } from './meta';
import { dailyFor, today } from './sim/daily';
import { carryOn, Guest, Host } from './net/coop';
import { cleanCode, Line, type Trouble } from './net/peer';
import { View } from './render/view';
import { type BaseHero, Btn, type GameEvent, type World } from './sim/types';
import { over } from './sim/combat';
import { createWorld, step } from './sim/world';
import { Hud } from './ui/hud';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const coarse = matchMedia('(pointer: coarse)').matches;
const saved = localStorage.getItem('ml.quality');
const low = saved ? saved === 'low' : coarse;

const view = new View(canvas, low ? 0 : 1), input = new Input(canvas), hud = new Hud(input, view), sound = new Sound();
/** The run somebody typed in or followed a link to. The next game uses it once. */
let code: RunCode | null = null;
function fresh(mate?: BaseHero): World {
  const day = !code && !mate && save.mode === 'daily' ? today() : 0, set = day ? dailyFor(day) : code;
  if (set) return createWorld(set.seed, mate ? 2 : 1, { hero: day ? dailyFor(day).hero : save.hero, mate, rules: set.rules, mode: set.mode, pool: poolFor(set.unlocked), day });
  return createWorld(newSeed(), mate ? 2 : 1, { hero: save.hero, mate, rules: save.rules, mode: save.mode === 'daily' ? 'classic' : save.mode, pool: pool() }); // the day's run is for one
}

let world: World = fresh();
let mode: 'title' | 'play' | 'pause' | 'end' = 'title';
let bank = 0, last = performance.now(), freeze = 0, drag = 0;
/** Co-op: the rules of the connection, the wire itself, and whether the partner has paused. All empty when alone. */
let link: Host | Guest | null = null, line: Line | null = null, held = false;

function setMode(m: typeof mode) { mode = m; input.playing = m === 'play'; if (m !== 'play') input.free(); }
/** The title backdrop: a fresh city with nothing parked between the camera and the hero. */
function stage() {
  const w = fresh(), p = w.players[0];
  w.props = w.props.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 16);
  return w;
}
function title() {
  if (mode === 'pause' && (world.score > 0 || world.day)) bankRun(world);
  hangUp(); setMode('title'); view.reset(); world = stage(); hud.show(false);
  hud.titleScreen(low, {
    play, duo: () => lobby(), quality: () => { localStorage.setItem('ml.quality', low ? 'high' : 'low'); location.reload(); },
    hero: (h: BaseHero) => { save.hero = h; store(); view.reset(); world = stage(); },
    rules: (r) => { save.rules = r; store(); },
    mode: (m) => { save.mode = m; store(); view.reset(); world = stage(); },
    code: (typed) => { const c = typed === null ? null : readCode(typed); if (typed !== null && !c) return false; code = c; view.reset(); world = stage(); return true; },
  }, () => code);
}
function play() { begin(fresh(), 0); }
function begin(w: World, me: number) {
  openDaily(w); sound.unlock(); view.reset(); world = w; view.me = hud.me = view.cam.me = me; hud.duo = !!link; held = false; hud.banner(''); view.cam.snap(world);
  input.clear(); hud.closeScreen(); hud.show(true); hud.opening(w); code = null; bank = 0; setMode('play');
  if (input.device === 'touch') document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
  input.capture(canvas); if (input.device === 'pad') setTimeout(() => { if (sound.waiting) hud.note('Click or press any key once to turn the sound on'); }, 1500);
  if (link && document.hidden) pause(); // busy sending the code to a friend, most likely
}

const TROUBLE: Record<Trouble, string> = {
  nobody: 'Nobody is waiting in that room. Check the code, and make sure your friend still has the page open.',
  blocked: 'Could not connect. Try again, or try another network: some schools, offices and phone networks block this.',
  lost: 'The connection dropped.', old: 'You two have different versions of the game. Refresh the page on both sides, then try again.',
};
function hangUp() { line?.close(); line = null; link = null; held = false; hud.duo = false; hud.me = view.me = view.cam.me = 0; hud.banner(''); }
function lobby(o: { code?: string; error?: string } = {}) { hangUp(); hud.lobbyScreen({ host: hostGame, join: joinGame, back: title }, o); }
function hostGame() {
  sound.unlock(); hangUp();
  const on = { host: hostGame, join: joinGame, back: () => lobby() };
  hud.lobbyScreen(on, { wait: 'Getting a code' });
  const l: Line = (line = new Line({
    code: (room) => { if (!(link as Host | null)?.world) hud.lobbyScreen(on, { room }); },
    open: () => {
      const h = new Host(l, __BUILD__); link = h;
      h.onPause = partnerPaused;
      h.onReady = () => { h.start(fresh(h.mate!)); begin(h.world!, 0); };
    },
    text: (t) => link?.hear(t), closed: gone,
  }));
  void l.host();
}
function joinGame(typed: string) {
  sound.unlock(); hangUp();
  hud.lobbyScreen({ host: hostGame, join: joinGame, back: () => lobby() }, { wait: 'Connecting' });
  const l: Line = (line = new Line({
    code: () => {},
    open: () => {
      const g = new Guest(l, __BUILD__, save.hero); link = g;
      g.onPause = partnerPaused; g.onNudge = (id, x, y, z) => view.nudge(id, x, y, z);
      g.onStart = () => begin(g.world!, 1); g.onRefused = () => gone('old');
    },
    text: (t) => link?.hear(t), closed: gone,
  }));
  void l.join(cleanCode(typed));
}
function partnerPaused(on: boolean) { held = on; hud.banner(on && mode === 'play' ? 'Partner paused' : ''); if (!on) input.clear(); }
/** The partner has gone. In a game, carry on alone. In the lobby, say what happened. */
function gone(why: Trouble) {
  const was = link;
  if ((mode === 'play' || mode === 'pause') && was?.world) {
    world = carryOn(was); hangUp(); view.events(world.events);
    if (mode === 'play') hud.shout('Partner left', 'The city is all yours');
  } else if (mode === 'end') { hangUp(); hud.canRestart(play); } else lobby({ error: TROUBLE[why] });
}

function resume() { link?.pause(false); hud.banner(held ? 'Partner paused' : ''); hud.closeScreen(); input.clear(); setMode('play'); if (!world.offer) input.capture(canvas); }
function pause() {
  if (mode === 'pause') resume();
  else if (mode === 'play') { setMode('pause'); noteDaily(world); link?.pause(true); hud.banner(''); hud.pauseScreen(world, resume, title, () => { resume(); input.press(Btn.Swap); setTimeout(() => input.release(Btn.Swap), 80); }); }
}
function finish() { setMode('end'); const best = bestOf(world), counted = counts(world), news = bankRun(world); hud.endScreen(world, best, news, counted, link instanceof Guest ? null : again, title); }
/** Another go: the very same run, or a new city in the same mode. */
function again(same: boolean) {
  code = world.day ? null : same ? { seed: world.seed, mode: world.mode, rules: world.rules, unlocked: world.pool.length - poolFor(0).length } : { seed: newSeed(), mode: world.mode, rules: save.rules, unlocked: pool().length - poolFor(0).length };
  if (link instanceof Host) { link.start(fresh(link.mate!)); begin(link.world!, 0); } else play();
}
input.onPause = hud.onPause = pause;
hud.onMute = () => sound.toggle();
function prefer() { input.sensitivity = settings.mouse; input.invert = settings.invert; input.rumbling = settings.rumble; sound.volume(settings.music, settings.sfx); sound.recorded = settings.recorded; view.cam.shaky = settings.shake; }
hud.onSettings = prefer; prefer();
input.onCompare = () => { settings.recorded = !settings.recorded; storeSettings(); prefer(); hud.shout(settings.recorded ? 'New sounds' : 'Old sounds', 'N switches'); };
hud.onPicked = () => input.capture(canvas);
// A browser may not count a controller's button as permission to make noise. Any key or click does.
for (const k of ['keydown', 'pointerdown']) addEventListener(k, () => { if (sound.waiting) sound.unlock(); });
addEventListener('pagehide', () => { if (mode === 'play' || mode === 'pause') noteDaily(world); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

const HEAVY = new Set<GameEvent['k']>(['heavy', 'shock', 'bossBreak', 'merge', 'perfect']);

/** Knocks you can feel, for things that happen to you or right beside you. */
function feel(list: GameEvent[]) {
  const p = hud.self(world); let power = 0, ms = 0;
  const knock = (a: number, t: number) => { if (a > power) { power = a; ms = t; } };
  for (const e of list) {
    const d = Math.hypot(e.x - p.x, e.y - p.y - 1, e.z - p.z);
    if (e.k === 'finale') knock(0.9, 240); else if (e.k === 'merge' || e.k === 'bossBreak' || e.k === 'bossDead') knock(1, 380);
    else if (e.k === 'hurt' && d < 3) knock(0.6, 130); else if (e.k === 'ko' && d < 3) knock(1, 420); else if (e.k === 'perfect' && d < 4) knock(0.4, 80);
    else if (e.k === 'heavy' && d < 7) knock(0.42, 70); else if (e.k === 'finish' && d < 7) knock(0.75, 120); else if (e.k === 'raze' && d < 50) knock(1 - d * 0.012, 420); else if (e.k === 'crack' && d < 9) knock(0.35, 60); else if (e.k === 'charged' && d < 3) knock(0.2, 40); else if (e.k === 'hit' && d < 6) knock(0.16, 35); else if (e.k === 'shock' && d < 14) knock(0.7, 170); else if (e.k === 'boom' && d < 18) knock(0.65 - d * 0.02, 190);
  }
  if (power) input.rumble(power, ms);
}

/** Show, play and feel what has just happened. */
function report(list: GameEvent[]) {
  if (!list.length) return;
  view.events(list); hud.events(list); sound.events(list); feel(list);
  if (list.some((e) => e.k === 'cross')) view.cam.snap(world); // look where you are going
  if (link) return; // two players share one clock, so it cannot stop for either of them
  if (list.some((e) => HEAVY.has(e.k))) freeze = 0.045;
  const end = list.find((e) => e.k === 'finish'); if (end) freeze = 0.05 + end.n * 0.02; // the last blow of a combination hangs in the air
  if (list.some((e) => e.k === 'raze' && Math.hypot(e.x - view.cam.x, e.z - view.cam.z) < 40)) freeze = 0.07;
  if (list.some((e) => e.k === 'finale')) { freeze = 0.07; drag = 0.5; }
}
function offerChanged(had: boolean) {
  if (!!world.offer === had) return;
  if (world.offer) { input.clear(); input.free(); } else if (input.device === 'keys') input.capture(canvas);
}
const local = () => { input.choosing = !!world.offer; const p = hud.self(world); return input.sample(view.cam.yaw, p.rider < 0 && p.hero !== 'freight' ? view.cam.sight() : undefined, p.hero === 'plumbline' && p.rider < 0); };

function advanceDuo(dt: number) {
  const l = link!; bank = Math.min(bank + dt, 0.1);
  if (l instanceof Guest) {
    l.refresh(); let had = !!world.offer; world = l.world!; offerChanged(had);
    while (bank >= T.dt) {
      bank -= T.dt; if (l.waiting) { bank = 0; break; } // too far ahead of the host: wait for word
      had = !!world.offer; l.tick(local()); world = l.world!; offerChanged(had);
    }
    report(l.drain());
    if (l.done) finish();
  } else while (bank >= T.dt) {
    bank -= T.dt;
    const had = !!world.offer; l.tick(local()); report(world.events); offerChanged(had);
    if (over(world)) { finish(); break; }
  }
}

function advance(dt: number) {
  if (link) { if (held) bank = 0; else advanceDuo(dt); return; }
  // The last crook of a big fight goes down in slow motion.
  if (drag > 0) { drag -= dt; dt *= 0.35; }
  // A few frozen milliseconds on big impacts make them land. Display only: the simulation is unaffected.
  if (freeze > 0) { freeze -= dt; return; }
  bank = Math.min(bank + dt, 0.1);
  while (bank >= T.dt) {
    bank -= T.dt;
    const had = !!world.offer;
    step(world, [local()]); report(world.events); offerChanged(had);
    if (over(world)) { finish(); break; }
  }
}

view.engine.runRenderLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.poll(dt);
  const turn = input.look(dt);
  view.cam.follow = input.device === 'touch' ? 1.7 : input.device === 'pad' ? 1.1 : 0.7;
  if (mode === 'play') { if (!world.offer) view.cam.look(turn.x, turn.y); advance(dt); }
  view.render(world, mode === 'play' ? bank / T.dt : 1, mode === 'pause' || held || world.offer ? 0 : dt, mode === 'title');
  if (mode === 'play') hud.update(world, dt);
  sound.groove(mode === 'play' || mode === 'pause' ? world : null, mode === 'pause');
});
title();
// A friend's link opens the lobby with their code filled in.
const invited = /^#join=([A-Za-z0-9]{5})$/.exec(location.hash)?.[1];
if (invited) { history.replaceState(null, '', location.pathname + location.search); lobby({ code: cleanCode(invited) }); }
// And a link to a run puts that run on the title screen, ready to play.
const shared = /^#run=([\w-]{12,16})$/.exec(location.hash)?.[1];
if (shared) { history.replaceState(null, '', location.pathname + location.search); code = readCode(shared); if (code) title(); else hud.codeScreen(title, (t) => !!(code = readCode(t)), shared); }

// Handy while developing: inspect or drive the game from the console.
if (import.meta.env.DEV) Object.assign(window, { ml: { get world() { return world; }, get mode() { return mode; }, get link() { return link; }, get line() { return line; }, view, input, hud, play, step, T, save } });
