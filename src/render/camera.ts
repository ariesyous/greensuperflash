import { AREAS, areaOf } from '../sim/area';
import type { Box } from '../sim/city';
import { toLocal } from '../sim/collision';
import type { Look, World } from '../sim/types';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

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
  private punch = 0; private area = AREAS.port;
  /** Lean in for a moment, for the hit that ends a fight. */
  lunge() { this.punch = 1; }
  private aim = 0.22; private lift = 0;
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
  snap(w: World) { const p = w.players[this.me] ?? w.players[0]; this.yaw = p.facing; this.pitch = this.aim = 0.22; this.lift = 0; this.pivot = { x: p.x, y: p.y + 2, z: p.z }; this.dist = 7; this.idle = 9; }

  /** The line through the middle of the screen. */
  sight(): Omit<Look, 'ease'> {
    const c = Math.cos(this.pitch);
    return { x: this.x, y: this.y, z: this.z, dx: Math.sin(this.yaw) * c, dy: -Math.sin(this.pitch), dz: Math.cos(this.yaw) * c };
  }

  /** How close the camera has been squeezed to the hero, in metres. */
  get gap() { return Math.hypot(this.x - this.pivot.x, this.y - this.pivot.y, this.z - this.pivot.z); }

  update(w: World, k: number, dt: number, title: boolean) {
    this.area = areaOf(w);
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

    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const ox = -sy * cp * want + cy * side, oy = sp * want, oz = -cy * cp * want - sy * side;
    const free = this.clear(q, ox, oy, oz), len = Math.hypot(ox, oy, oz);
    // Pull in at once so walls never cover the hero. Wait a moment, then ease back out, so a row of gaps does not pump the view.
    if (free * len < this.dist) { this.dist = free * len; this.hold = 0.3; }
    else if ((this.hold -= dt) <= 0) this.dist = Math.min(free * len, this.dist + dt * 9);
    const f = this.dist / len;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    const s = this.shake * this.shake * 0.55 * this.shaky;
    this.x = q.x + ox * f + Math.sin(this.t * 71) * s; this.y = Math.max(0.45, q.y + oy * f + Math.cos(this.t * 83) * s); this.z = q.z + oz * f;
  }

  /** Point a Babylon camera the same way. Roll stays at zero: changing it leaves Babylon's up vector stale, which tilts every later turn. */
  aimAt(cam: { position: Settable; rotation: Settable; fov: number }) {
    cam.position.set(this.x, this.y, this.z); cam.rotation.set(this.pitch, this.yaw, 0); cam.fov = this.fov;
  }

  /** Fraction of the way from the hero to the wanted spot before something solid is in the way. */
  private clear(q: { x: number; y: number; z: number }, ox: number, oy: number, oz: number) {
    let best = 1;
    const see = (b: Box) => {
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
