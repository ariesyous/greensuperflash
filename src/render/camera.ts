import { AREAS, areaOf } from '../sim/area';
import type { Box } from '../sim/city';
import { toLocal } from '../sim/collision';
import type { Look, World } from '../sim/types';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

/** Closer than this to the hero, the camera looks for a better place to stand. */
const CROWDED = 3.4;
const HOME = [0, 0];
/** The steepest the camera may look down by itself, in radians. */
const STEEP = 1.3;
/** How much of a climb goes into looking ahead over the hero's head, to see who is coming, instead of down at them. */
const OUTLOOK = 0.25;
/** Places to try when crowded: how much further round to the side, and how much higher. */
const OVER = [0.2, 0.4, 0.6, 0.8, 1, 1.2].map((up) => [0, up]);
/** With a crosshair the view must stay where the player points it, so only small steps that keep the hero on screen. */
const ASIDE = [[0, 0.15], [0.3, 0], [-0.3, 0], [0.3, 0.15], [-0.3, 0.15], [0.55, 0], [-0.55, 0], [0.55, 0.15], [-0.55, 0.15]];

/** How far ahead to feel for corners, in seconds of travel and in radians to each side, and how close that alone may pull the camera. */
const AHEAD = 0.2, FEEL = 0.2, CLOSE = 3.6;

interface Settable { set(x: number, y: number, z: number): unknown }

/** Follows behind the hero's shoulder. Turned by the player, and drifts back behind them when left alone. */
export class ChaseCam {
  /** There is no roll on purpose: the horizon always stays level. `pitch` is the player's aim plus the wall-run tilt. */
  yaw = 0; pitch = 0.22; fov = 1;
  x = 0; y = 4; z = -40;
  /** How strongly it swings behind the hero by itself. Touch players rely on this most. */
  follow = 1;
  /** Which player this screen belongs to, and how much of the shake to show. */
  me = 0; shaky = 1;
  private punch = 0; private area = AREAS.port; private walls: World['walls'] = {};
  /** Lean in for a moment, for the hit that ends a fight. */
  lunge() { this.punch = 1; }
  private aim = 0.22; private lift = 0;
  /** With a wall close behind, the camera climbs over the hero's shoulder, or slips to one side of a hero who aims. */
  private climb = 0; private slip = 0; private spot: number[] = HOME; private stay = 0;
  /** How far up and down the player may look. Wider for a hero with a crosshair, who shoots from the sky. */
  private up = -0.75; private low = 1.15;
  private idle = 9; private dist = 7; private hold = 0; private pivot = { x: 0, y: 2, z: -31 }; private shake = 0; private t = 0;

  look(dx: number, dy: number) {
    if (!dx && !dy) return;
    this.yaw = wrap(this.yaw + dx); this.aim = Math.max(this.up, Math.min(this.low, this.aim + dy)); this.idle = 0;
  }
  kick(n: number) { this.shake = Math.min(1, Math.max(this.shake, n)); }
  /** How far the followed hero is being drawn from where they are, while a co-op correction settles. */
  off = { x: 0, y: 0, z: 0 };
  snap(w: World) { const p = w.players[this.me] ?? w.players[0]; this.yaw = p.facing; this.pitch = this.aim = 0.22; this.lift = this.climb = this.slip = this.stay = 0; this.spot = HOME; this.pivot = { x: p.x, y: p.y + 2, z: p.z }; this.dist = 7; this.idle = 9; }

  /** The line through the middle of the screen. */
  sight(): Omit<Look, 'ease'> {
    const c = Math.cos(this.pitch);
    return { x: this.x, y: this.y, z: this.z, dx: Math.sin(this.yaw) * c, dy: -Math.sin(this.pitch), dz: Math.cos(this.yaw) * c };
  }

  /** How close the camera has been squeezed to the hero, in metres. */
  get gap() { return Math.hypot(this.x - this.pivot.x, this.y - this.pivot.y, this.z - this.pivot.z); }

  update(w: World, k: number, dt: number, title: boolean) {
    this.area = areaOf(w); this.walls = w.walls;
    const own = w.players[this.me] ?? w.players[0], p = w.players.find((q) => q.id === own.rider) ?? own; // riding along: watch the driver
    const v = Math.hypot(p.vx, p.vz), big = p.hero !== 'quickstep', aims = p.hero === 'plumbline' && !title;
    this.up = aims ? -1.05 : -0.75; this.low = aims ? 1.4 : 1.15; this.aim = Math.max(this.up, Math.min(this.low, this.aim));
    this.t += dt; this.idle += dt;
    const hx = lerp(p.px, p.x, k) + this.off.x, hy = lerp(p.py, p.y, k) + this.off.y, hz = lerp(p.pz, p.z, k) + this.off.z;
    let want = big ? 7.6 : 6.2, side = 0.55, lens = 0.98;
    if (title) { this.yaw = Math.sin(this.t * 0.25) * 0.4 + 0.25; this.aim = 0.06; want = 6.4; side = -2.1; lens = 0.85; }
    else {
      want += Math.min(2.2, v * 0.05) + (w.boss ? 4.5 : 0) + (p.hero === 'freight' ? 1.6 : 0);
      lens += Math.min(0.34, Math.max(0, v - 10) * 0.0115); // the street stretches at speed
      if (aims) side = 1.5; // hero to the left, clear view of the crosshair
      // With a mouse and a crosshair, the view only ever goes where the player puts it.
      if (this.idle > (this.follow > 1 ? (aims ? 1.2 : 0.5) : 1.3) && v > 4 && p.atkT <= 0 && (!aims || this.follow > 1)) {
        const d = wrap(Math.atan2(p.vx, p.vz) - this.yaw);
        // Ease round for gentle turns. Running straight at the camera should not spin it.
        this.yaw = wrap(this.yaw + Math.sin(d) * Math.min(1, v / 16) * 1.9 * this.follow * dt);
        if (!aims) this.aim = lerp(this.aim, p.flying ? 0.26 : 0.2, 1 - Math.exp(-dt * 1.3));
      }
    }
    // Look up the wall while running up it, then always come back to where the player was aiming.
    this.lift = lerp(this.lift, p.wall && !title ? -0.6 : 0, 1 - Math.exp(-dt * (p.wall ? 4 : 5)));
    this.pitch = Math.max(this.up, this.aim + this.lift);
    const m = title ? 1 : 1 - Math.exp(-dt * 15), q = this.pivot;
    if (Math.hypot(hx - q.x, hz - q.z) > 25) { q.x = hx; q.z = hz; }
    q.x = lerp(q.x, hx, m); q.z = lerp(q.z, hz, m); q.y = lerp(q.y, hy + (title ? 1.35 : aims ? 2.9 : big ? 2.5 : 2), title ? 1 : 1 - Math.exp(-dt * 12));
    this.punch = Math.max(0, this.punch - dt * 1.9);
    this.fov = lerp(this.fov, lens - Math.sin(this.punch * Math.PI) * 0.2, 1 - Math.exp(-dt * (this.punch > 0 ? 14 : 4)));

    if (title) this.spot = HOME; else this.settle(q, want, side, aims, p.wall, dt);
    const ease = 1 - Math.exp(-dt * (this.spot === HOME ? 3.5 : 10));
    this.slip = lerp(this.slip, this.spot[0], ease); this.climb = lerp(this.climb, this.spot[1], ease);
    const [ox, oy, oz] = this.boom(want, side, this.slip, this.climb), free = this.clear(q, ox, oy, oz), len = Math.hypot(ox, oy, oz);
    if (!aims) this.pitch = Math.min(Math.max(STEEP, this.pitch), this.pitch + this.climb) - this.climb * OUTLOOK;
    // Feel for corners about to cut in, from where the hero is heading and from a little to each side, and start pulling in early.
    let soon = free;
    if (!title) {
      soon = Math.min(soon, this.clear({ x: q.x + p.vx * AHEAD, y: q.y + p.vy * AHEAD, z: q.z + p.vz * AHEAD }, ox, oy, oz));
      for (const turn of [-FEEL, FEEL]) soon = Math.min(soon, this.clear(q, ...this.boom(want, side, this.slip + turn, this.climb)));
    }
    const most = free * len, aimFor = lerp(most, Math.max(soon * len, Math.min(most, CLOSE)), 0.7);
    if (aimFor < this.dist) { this.dist = lerp(this.dist, aimFor, 1 - Math.exp(-dt * 9)); this.hold = this.dist < CROWDED ? 0 : 0.3; }
    else if ((this.hold -= dt) <= 0) this.dist = Math.min(aimFor, this.dist + dt * (this.dist < CROWDED ? 16 : 9));
    this.dist = Math.min(this.dist, most); // whatever happens, no wall ever covers the hero
    const f = this.dist / len;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const s = this.shake * this.shake * 0.55 * this.shaky;
    this.x = q.x + ox * f + Math.sin(this.t * 71) * s; this.y = Math.max(0.45, q.y + oy * f + Math.cos(this.t * 83) * s); this.z = q.z + oz * f;
  }

  /** From the hero to a camera `want` behind them, `slip` further round and `climb` higher than the player is looking from. */
  private boom(want: number, side: number, slip: number, climb: number) {
    const a = this.yaw + slip, up = Math.min(Math.max(STEEP, this.pitch), this.pitch + climb), c = Math.cos(up) * want;
    return [-Math.sin(a) * c + Math.cos(a) * side, Math.sin(up) * want, -Math.cos(a) * c - Math.sin(a) * side] as const;
  }

  /** Choose where to stand. Straight behind whenever there is room, otherwise wherever gives the most of it for the least turning. */
  private settle(q: { x: number; y: number; z: number }, want: number, side: number, aims: boolean, wall: boolean, dt: number) {
    const room = ([slip, climb]: number[]) => { const b = this.boom(want, side, slip, climb); return Math.min(CROWDED, this.clear(q, ...b) * Math.hypot(...b)); };
    const straight = room(HOME);
    if (straight >= CROWDED) { if ((this.stay -= dt) <= 0) this.spot = HOME; return; }
    let best = straight, pick = HOME; this.stay = 0.35;
    for (const s of aims ? ASIDE : OVER) {
      if (wall && s[1] > 0.6) break; // running up a wall: keep looking where they are going
      const r = room(s), worth = r - Math.abs(s[0]) - s[1] * 1.2 + (s === this.spot ? 0.4 : 0);
      if (worth > best && (!aims || this.shows(want, side, s, r))) { best = worth; pick = s; }
    }
    this.spot = pick;
  }

  /** Would the hero still be on screen from there, with the view left pointing where it is? */
  private shows(want: number, side: number, [slip, climb]: number[], room: number) {
    const b = this.boom(want, side, slip, climb), k = room / Math.hypot(...b), x = -b[0] * k, y = -b[1] * k - 1.3, z = -b[2] * k;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), f = (x * sy + z * cy) * cp - y * sp;
    return f > 0.5 && Math.abs(x * cy - z * sy) < f * 0.75 && Math.abs((x * sy + z * cy) * sp + y * cp) < f * 0.5;
  }

  /** Point a Babylon camera the same way. Roll stays at zero: changing it leaves Babylon's up vector stale, which tilts every later turn. */
  aimAt(cam: { position: Settable; rotation: Settable; fov: number }) {
    cam.position.set(this.x, this.y, this.z); cam.rotation.set(this.pitch, this.yaw, 0); cam.fov = this.fov;
  }

  /** Fraction of the way from the hero to the wanted spot before something solid is in the way. */
  private clear(q: { x: number; y: number; z: number }, ox: number, oy: number, oz: number) {
    let best = 1;
    const see = (b: Box, i: number) => {
      if (this.walls[i] === 0) return; // no longer there
      // Keep off walls, by less when the hero is hugging one: starting inside the margin would skip the wall entirely.
      const apart = Math.max(b.x0 - q.x, q.x - b.x1, b.z0 - q.z, q.z - b.z1, b.base - q.y, q.y - b.top);
      if (apart <= 0) return;
      const pad = Math.min(0.4, apart * 0.8);
      let t0 = 0, t1 = best;
      for (const [o, d, lo, hi] of [[q.x, ox, b.x0 - pad, b.x1 + pad], [q.y, oy, b.base - pad, b.top + pad], [q.z, oz, b.z0 - pad, b.z1 + pad]] as const) {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t0 = 9; break; } continue; }
        const a = (lo - o) / d, c = (hi - o) / d; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
      }
      if (t0 < t1 && t0 > 0) best = t0;
    };
    this.area.near.along(q.x, q.z, ox, oz, () => best, see);
    for (const s of this.area.slopes) if (Math.hypot(s.x - q.x, s.z - q.z) < 24) for (let t = 0.1; t < best; t += 0.1) {
      const l = toLocal(s, q.x + ox * t, q.z + oz * t), y = s.top * Math.max(0, Math.min(1, l.u / s.len + 0.5));
      if (Math.abs(l.u) < s.len / 2 + 0.3 && Math.abs(l.v) < s.wid / 2 + 0.3 && q.y + oy * t < y + 0.3) best = t;
    }
    return Math.max(0.03, best);
  }

  /** World position to a 0..1 screen position. `front` is false for anything behind the camera. */
  project(x: number, y: number, z: number, aspect: number) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const f = dx * sy * cp - dy * sp + dz * cy * cp, r = dx * cy - dz * sy, u = dx * sy * sp + dy * cp + dz * cy * sp;
    const d = Math.max(0.1, Math.abs(f)) * Math.tan(this.fov / 2) * 2;
    return { x: 0.5 + r / d / aspect, y: 0.5 - u / d, front: f > 0.1, depth: f, side: Math.atan2(r, f) };
  }
}
