import { type BaseHero, HEROES, type InputFrame, NO_INPUT, type World } from '../sim/types';
import { over } from '../sim/combat';
import { removePlayer, step } from '../sim/world';

/**
 * Two-player co-op. Both browsers run the same simulation, which gives the same result for the same inputs.
 * The host decides which inputs belong to each step and sends only those. The guest replays them to get the true
 * world, then runs a few steps ahead with its own newest inputs, so its hero answers at once.
 * Browsers can differ in the last digit of their maths, so the host also sends a fingerprint every so often,
 * and the whole world again if the two have drifted apart.
 */
export interface Pipe { send(text: string): void }
type Msg =
  | { k: 'hi'; v: string; hero: BaseHero }
  | { k: 'no'; why: string }
  | { k: 'go'; world: World }
  | { k: 'in'; s: number; f: InputFrame[] }
  | { k: 'tick'; n: number; a: number; f: [InputFrame, InputFrame][]; h?: number }
  | { k: 'lost' }
  | { k: 'sync'; world: World; a: number }
  | { k: 'pause'; on: boolean };

const BATCH = 3, CHECK = 60, SLACK = 5, AHEAD = 40;

/** A copy that shares nothing. Much quicker than going through JSON. */
export function clone<V>(v: V): V {
  if (typeof v !== 'object' || v === null) return v;
  if (Array.isArray(v)) { const out = new Array(v.length); for (let i = 0; i < v.length; i++) out[i] = clone(v[i]); return out as V; }
  const out: Record<string, unknown> = {};
  for (const k in v) out[k] = clone(v[k]);
  return out as V;
}

const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 1e4) / 1e4 + 0 : 0);
const whole = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : -1);
/** Round to what is sent, so both sides use exactly the same numbers. Also the only gate for input from outside. */
export function tidy(i: InputFrame): InputFrame {
  const o: InputFrame = { mx: num(i?.mx, -1, 1), mz: num(i?.mz, -1, 1), ax: num(i?.ax, -1, 1), az: num(i?.az, -1, 1), buttons: Math.max(0, whole(i?.buttons, 0, 511)), blueprint: whole(i?.blueprint, 0, 5), pick: whole(i?.pick, 0, 2) };
  const m = Math.hypot(o.mx, o.mz); if (m > 1) { o.mx /= m; o.mz /= m; }
  const l = i?.look;
  if (l && typeof l === 'object') {
    const d = Math.hypot(num(l.dx, -1, 1), num(l.dy, -1, 1), num(l.dz, -1, 1));
    if (d > 0.5) o.look = { x: num(l.x, -700, 500), y: num(l.y, -50, 500), z: num(l.z, -500, 500), dx: num(l.dx, -1, 1) / d, dy: num(l.dy, -1, 1) / d, dz: num(l.dz, -1, 1) / d, ease: num(l.ease, 0, 0.1) };
  }
  return o;
}

/** Enough of the world to notice when the two copies disagree, but not over a stray last digit. */
export function fingerprint(w: World): number {
  let h = 7;
  const add = (v: number) => { h = (Math.imul(h, 31) + Math.round(v * 10)) | 0; };
  add(w.tick); add(w.rng % 1e6); add(w.nextId); add(w.meter); add(w.solved); add(w.grip); add(w.free.length); add(w.notices);
  add(w.wanted.level * 10); add(w.wanted.hunter); add(w.lives); add(w.calls); add(w.offers); add(w.bout.clock); add(w.bout.round); add(w.bout.stage);
  add(w.area === 'port' ? 0 : 1); add(w.banked); for (const g of w.guns) add(g.hp); for (const c of w.crimes) add(c.stall);
  for (const p of w.players) { add(p.x); add(p.y); add(p.z); add(p.hp); }
  for (const e of w.enemies) { add(e.id); add(e.x); add(e.z); add(e.hp); }
  add(w.razed); add(w.bonked); for (const i in w.walls) add(w.walls[i]);
  if (w.boss) { add(w.boss.x); add(w.boss.y); add(w.boss.core); }
  return h;
}

interface Common {
  /** Which player this browser is. */
  readonly me: number;
  world: World | null;
  onPause: (on: boolean) => void;
  hear(text: string): void;
  pause(on: boolean): void;
}

/** Nothing the game sends contains markup, so anything that does is not from the game. */
const read = (text: string): Msg | null => { if (/<|\\u/.test(text)) return null; try { const m = JSON.parse(text); return m && typeof m === 'object' ? m : null; } catch { return null; } };

export class Host implements Common {
  readonly me = 0;
  world: World | null = null;
  /** Set once a compatible partner has said hello. */
  mate: BaseHero | null = null;
  onReady: () => void = () => {}; onPause: (on: boolean) => void = () => {};
  private queue: InputFrame[] = []; private seq = 0; private last: InputFrame = NO_INPUT; private out: [InputFrame, InputFrame][] = []; private resync = 0;
  constructor(private pipe: Pipe, private version: string) {}

  private say(m: Msg) { this.pipe.send(JSON.stringify(m)); }
  hear(text: string) {
    const m = read(text); if (!m) return;
    if (m.k === 'hi') {
      if (m.v !== this.version) { this.say({ k: 'no', why: 'version' }); return; }
      this.mate = HEROES.includes(m.hero) ? m.hero : 'quickstep'; this.onReady();
    } else if (m.k === 'in' && Array.isArray(m.f) && this.world) {
      // Nothing gets lost or reordered on this channel, so anything out of step belongs to an earlier game.
      if (m.s !== this.seq + this.queue.length || m.f.length > 60 || this.queue.length > 240) return;
      for (const f of m.f) this.queue.push(tidy(f));
    } else if (m.k === 'pause') this.onPause(!!m.on);
    else if (m.k === 'lost' && this.world && this.sent - this.resync > 12) { this.flush(); this.resync = this.sent; // counted in messages, because the game clock stops while an upgrade is chosen
      this.say({ k: 'sync', world: this.world, a: this.seq }); }
  }
  /** Begin a run. Both sides start from the same text, so they start from exactly the same numbers. */
  start(w: World) { const text = JSON.stringify(w); this.world = JSON.parse(text); this.queue = []; this.seq = 0; this.last = NO_INPUT; this.out = []; this.resync = this.sent = 0; this.pipe.send(`{"k":"go","world":${text}}`); }
  pause(on: boolean) { this.flush(); this.say({ k: 'pause', on }); }

  private take(): InputFrame {
    const q = this.queue;
    if (!q.length) return (this.last = { ...this.last, pick: -1, blueprint: -1 }); // late: carry on doing the same thing
    let f = q.shift()!; this.seq++;
    while (q.length > SLACK) { // fallen behind: merge two steps, keeping every press
      const g = q.shift()!; this.seq++;
      f = { ...g, buttons: f.buttons | g.buttons, blueprint: g.blueprint >= 0 ? g.blueprint : f.blueprint, pick: g.pick >= 0 ? g.pick : f.pick };
    }
    return (this.last = f);
  }
  /** Run one step with this browser's input. */
  tick(local: InputFrame) {
    const w = this.world!, pair: [InputFrame, InputFrame] = [tidy(local), this.take()];
    step(w, pair); this.out.push(pair);
    if (this.out.length >= BATCH || over(w)) this.flush();
  }
  private flush() {
    const w = this.world; if (!w || !this.out.length) return;
    const n = ++this.sent, m: Msg = { k: 'tick', n: this.out.length, a: this.seq, f: this.out };
    if (n % (CHECK / BATCH) === 0) m.h = fingerprint(w);
    this.out = []; this.say(m);
  }
  private sent = 0;
}

/** Things your own hero does, which you should see and hear at once rather than when the host confirms them. */
const MINE = new Set(['dash', 'jump', 'dodge', 'swing', 'boost', 'throw', 'grab', 'slam', 'tool', 'build', 'slip', 'swap', 'denied', 'beam']);

export class Guest implements Common {
  readonly me = 1;
  /** What to draw: the confirmed world plus everything this player has done since. */
  world: World | null = null;
  onStart: () => void = () => {}; onRefused: (why: string) => void = () => {}; onPause: (on: boolean) => void = () => {};
  /** How far things jumped at the last correction, so the picture can ease across instead. */
  onNudge: (id: number, x: number, y: number, z: number) => void = () => {};
  events: World['events'] = [];
  /** How many full worlds had to be sent again, for testing. */
  syncs = 0;
  private stale = false;
  /** The run is over for certain, not just in this browser's guess. */
  get done() { return !!this.real && over(this.real); }
  private real: World | null = null; private pending: InputFrame[] = []; private acked = 0; private sent = 0; private out: InputFrame[] = []; private other: InputFrame = NO_INPUT;
  constructor(private pipe: Pipe, version: string, hero: BaseHero) { this.say({ k: 'hi', v: version, hero }); }

  private say(m: Msg) { this.pipe.send(JSON.stringify(m)); }
  pause(on: boolean) { this.say({ k: 'pause', on }); }
  get waiting() { return this.pending.length >= AHEAD; }
  hear(text: string) {
    const m = read(text); if (!m) return;
    if (m.k === 'no') this.onRefused(String(m.why));
    else if (m.k === 'go') { this.real = m.world; this.world = clone(m.world); this.pending = []; this.out = []; this.acked = this.sent = 0; this.other = NO_INPUT; this.events = []; this.stale = false; this.onStart(); }
    else if (m.k === 'pause') this.onPause(!!m.on);
    else if (m.k === 'sync' && this.real) { this.syncs++; this.real = m.world; this.settle(m.a); this.stale = true; }
    else if (m.k === 'tick' && this.real) {
      for (const pair of m.f) {
        step(this.real, pair);
        for (const e of this.real.events) if (!(MINE.has(e.k) && this.near(this.real, e))) this.events.push(e);
        this.other = pair[0];
      }
      this.settle(m.a);
      if (m.h !== undefined && m.h !== fingerprint(this.real)) this.say({ k: 'lost' }); // the host ignores repeats
      this.stale = true;
    }
  }
  /** Catch up with whatever has arrived. Once per drawn frame is enough. */
  refresh() { if (this.stale && this.real) { this.stale = false; this.ahead(); } }
  private settle(a: number) { while (this.acked < a && this.pending.length) { this.pending.shift(); this.acked++; } this.acked = a; }
  private near(w: World, e: { x: number; y: number; z: number }) { const p = w.players[1]; return !!p && Math.hypot(e.x - p.x, e.y - p.y - 1, e.z - p.z) < 5 && !(w.players[0] && Math.hypot(e.x - w.players[0].x, e.y - w.players[0].y - 1, e.z - w.players[0].z) < Math.hypot(e.x - p.x, e.y - p.y - 1, e.z - p.z)); }
  /** Replay everything the host has not seen yet on top of what it has confirmed. */
  private ahead() {
    const was = this.world, w = clone(this.real!);
    for (const f of this.pending) step(w, [{ ...this.other, pick: -1, blueprint: -1 }, f]);
    w.events = []; this.world = w;
    if (was) for (const [now, old] of [[w.players, was.players], [w.enemies, was.enemies]] as const) for (const o of now) {
      const q = old.find((r) => r.id === o.id); if (!q) continue;
      const dx = q.x - o.x, dy = q.y - o.y, dz = q.z - o.z, d = Math.hypot(dx, dy, dz);
      if (d > 0.02 && d < 6) this.onNudge(o.id, dx, dy, dz);
    }
  }
  /** Run one step ahead with this browser's input, and send it on. */
  tick(local: InputFrame) {
    this.refresh(); const w = this.world!; if (this.waiting) return;
    const f = tidy(local);
    this.pending.push(f); this.out.push(f); this.sent++;
    if (this.out.length >= BATCH || f.pick >= 0) { this.say({ k: 'in', s: this.sent - this.out.length, f: this.out }); this.out = []; }
    step(w, [{ ...this.other, pick: -1, blueprint: -1 }, f]);
    for (const e of w.events) if (MINE.has(e.k) && this.near(w, e)) this.events.push(e);
  }
  /** Everything that has happened since last asked. */
  drain() { const e = this.events; this.events = []; return e; }
}

/** The other player has gone. Whoever is left carries on alone from where they are. */
export function carryOn(link: Host | Guest): World {
  const w = clone(link.world!);
  removePlayer(w, 1 - link.me);
  return w;
}
