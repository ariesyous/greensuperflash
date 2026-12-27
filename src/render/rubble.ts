import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { type Box, BOUNCERS, CITY, WEST } from '../sim/city';
import { HUNG, strength, strung } from '../sim/ruin';
import type { World } from '../sim/types';
import type { Effects } from './effects';
import { Geo } from './geo';
import type { Materials } from './materials';

/** A stretch of a baked mesh that belongs to one building or awning, and can be taken out of it. */
export interface Slot { tile: Tile; from: number; to: number }
export class Tile {
  mesh: Mesh | null = null; private dirty = false; private live: number[] | null = null;
  constructor(readonly geo: Geo) {}
  bake(name: string, scene: Scene) { return (this.mesh = this.geo.build(name, scene, true)); }
  show(s: Slot, on: boolean) {
    const live = (this.live ??= this.geo.indices.slice());
    for (let i = s.from; i < s.to; i++) live[i] = on ? this.geo.indices[i] : s.from; // three times the same corner draws nothing
    this.dirty = true;
  }
  flush() { if (!this.dirty) return; this.dirty = false; this.mesh!.updateIndices(this.live!); }
}
const noise = (seed: number) => (n: number) => { const s = Math.sin(seed * 57.3 + n * 91.1) * 43758.5; return s - Math.floor(s); };
const shade = (c: number, k: number) => [16, 8, 0].reduce((a, s) => a | (Math.round(((c >> s) & 255) * k) << s), 0);

interface Wreck { b: Box; body: Mesh | null; cracks: Mesh | null; pile: Mesh | null; level: number; hp: number; shake: number; /** Seconds since it started to fall, or -1. */ fall: number; /** Seconds since the builders came back, or -1. */ rise: number; turn: number }

/** Draws what heroes do to the city. The simulation only says how much of each building is left. */
export class Rubble {
  private list = new Map<number, Wreck>(); private down = new Set<number>();
  constructor(private scene: Scene, private m: Materials, private slots: Slot[], private shade: Slot[], private cloth: Slot[]) {}

  reset() { for (const [i, q] of this.list) { this.drop(q); this.whole(i, true); } this.list.clear(); for (const n of this.down) this.cloth[n].tile.show(this.cloth[n], true); this.down.clear(); this.flush(); }
  private drop(q: Wreck) { q.body?.dispose(); q.cracks?.dispose(); q.pile?.dispose(); q.body = q.cracks = q.pile = null; }
  private whole(i: number, on: boolean) { this.slots[i].tile.show(this.slots[i], on); this.shade[i].tile.show(this.shade[i], on); }
  private flush() { for (const s of [this.slots, this.shade, this.cloth]) for (const q of s) q.tile.flush(); }

  update(w: World, dt: number, fx: Effects, near: (x: number, z: number) => number, kick: (n: number) => void) {
    const off = w.area === 'port' ? 0 : CITY.length;
    for (const k in w.walls) {
      const i = +k + off, hp = w.walls[k]; let q = this.list.get(i);
      if (!q) {
        const b = i < CITY.length ? CITY[i] : WEST[i - CITY.length], s = this.slots[i], x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
        q = { b, body: s.tile.geo.cut(s.from, s.to, x, z).build('wreck' + i, this.scene), cracks: null, pile: null, level: 0, hp: 1e9, shake: 0, fall: -1, rise: -1, turn: noise(i)(1) * 6.28 };
        q.body!.material = this.m.city; q.body!.position.set(x, 0, z); this.list.set(i, q); s.tile.show(s, false);
      }
      if (hp < q.hp) { if (q.hp < 1e9 || hp > 0) q.shake = 0.3; q.hp = hp; if (hp === 0 && q.fall < 0) { q.fall = 0; q.rise = -1; this.shade[i].tile.show(this.shade[i], false); } }
    }
    for (const [i, q] of this.list) {
      const { b } = q, x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, wide = b.x1 - b.x0, deep = b.z1 - b.z0, tall = b.top - b.base, own = i >= off && i < off + (off ? WEST.length : CITY.length), left = own ? w.walls[i - off] : undefined;
      if (left === undefined && q.rise < 0) { q.rise = 0; q.cracks?.dispose(); q.cracks = null; q.pile?.dispose(); q.pile = null; if (q.fall < 0) q.rise = 9; else this.shade[i].tile.show(this.shade[i], true); q.body?.setEnabled(true); }
      if (q.rise >= 0) { // up it goes again, floor by floor
        q.rise += dt * 1.4; const k = Math.min(1, q.rise);
        if (q.body) { q.body.position.set(x, -(tall + 1) * (1 - k) ** 2, z); q.body.rotation.set(0, 0, 0); }
        if (k >= 1) { this.drop(q); this.slots[i].tile.show(this.slots[i], true); this.list.delete(i); }
        continue;
      }
      if (q.fall >= 0) {
        if (!q.body) continue;
        const time = 0.55 + Math.min(1.3, tall * 0.03), k = Math.min(1, (q.fall += dt) / time), lean = k * k * 0.16, jolt = (1 - k) * 0.25;
        q.body.position.set(x + (Math.random() - 0.5) * jolt, -(tall + 1.5) * k ** 2.2, z + (Math.random() - 0.5) * jolt); q.body.rotation.set(Math.cos(q.turn) * lean, 0, Math.sin(q.turn) * lean);
        if (q.cracks) { q.cracks.position.copyFrom(q.body.position); q.cracks.rotation.copyFrom(q.body.rotation); }
        const far = near(x, z);
        if (far < 90) for (let n = (wide + deep) * dt * 5; n > Math.random(); n--) { // dust rolls out from under every wall
          const side = Math.random() < wide / (wide + deep), u = Math.random() - 0.5, s = Math.random() < 0.5 ? -1 : 1, px = x + (side ? u * wide : s * wide * 0.5), pz = z + (side ? s * deep * 0.5 : u * deep);
          fx.billow(px, 0.4 + Math.random() * 1.6, pz, side ? u * 5 : s * 9, side ? s * 9 : u * 5, 0.9 + Math.random() * 1.3);
          if (Math.random() < 0.35) fx.chunk(Math.random() < 0.5 ? 'brick' : 'grit', px, Math.max(1, tall * (1 - k) * Math.random()), pz, side ? u * 9 : s * 12, side ? s * 12 : u * 9, 0.4 + Math.random() * 0.7);
        }
        if (far < 60) kick(0.35 * (1 - far / 60));
        if (k >= 1) { q.body.dispose(); q.body = null; q.cracks?.dispose(); q.cracks = null; if (b.base < 1) { q.pile = this.pile(b, i); q.pile.material = this.m.city; q.pile.freezeWorldMatrix(); } }
        continue;
      }
      if (!q.body) continue;
      const full = strength(w, i - off), level = left! < full * 0.34 ? 2 : left! < full * 0.75 ? 1 : 0;
      if (level !== q.level) { q.level = level; q.cracks?.dispose(); q.cracks = this.cracks(b, i, level); q.cracks.material = this.m.city; q.cracks.position.copyFrom(q.body.position); }
      if (q.shake > 0) { q.shake -= dt; const j = Math.max(0, q.shake) * 0.55; q.body.position.set(x + (Math.random() - 0.5) * j, 0, z + (Math.random() - 0.5) * j); if (q.cracks) q.cracks.position.copyFrom(q.body.position); }
      if (level === 2 && Math.random() < dt * 5 && near(x, z) < 70) fx.puff('grit', x + (Math.random() - 0.5) * wide, b.top, z + (Math.random() - 0.5) * deep, 0.7, 3);
    }
    if (w.area === 'port') for (let n = 0; n < HUNG.length; n++) {
      const up = strung(w, n); if (up !== this.down.has(n)) continue;
      this.cloth[n].tile.show(this.cloth[n], up); if (up) this.down.delete(n); else { this.down.add(n); fx.burst('dust', BOUNCERS[n].x, BOUNCERS[n].y, BOUNCERS[n].z, 6, 6, 0.3); }
    }
    this.flush();
  }

  /** Splits and holes, drawn over the walls. Relative to the middle of the building, like its body. */
  private cracks(b: Box, seed: number, level: number): Mesh {
    const g = new Geo(0), r = noise(seed), w = b.x1 - b.x0, d = b.z1 - b.z0, dark = 0x20243c, warm = shade(b.color, 0.55);
    const faces = [{ x: 0, z: -d / 2, nx: 0, nz: -1, len: w }, { x: 0, z: d / 2, nx: 0, nz: 1, len: w }, { x: -w / 2, z: 0, nx: -1, nz: 0, len: d }, { x: w / 2, z: 0, nx: 1, nz: 0, len: d }];
    faces.forEach((f, k) => {
      const area = f.len * (b.top - b.base), many = Math.min(9, Math.ceil((area / 45) * level));
      for (let n = 0; n < many; n++) {
        const id = k * 40 + n * 5, u = (r(id) - 0.5) * Math.max(0, f.len - 2.4), y = b.base + 1 + r(id + 1) * Math.max(0.3, b.top - b.base - 2), s = 0.7 + r(id + 2) * 0.8, on = (du: number, dy: number, ww: number, hh: number, c: number, out: number) => { if (Math.abs(u + du) + ww / 2 < f.len / 2 + 0.05 && y + dy - hh / 2 > b.base && y + dy + hh / 2 < b.top) g.quad(f.x + f.nz * (u + du) + f.nx * out, y + dy, f.z - f.nx * (u + du) + f.nz * out, f.nx, f.nz, ww, hh, c); };
        on(0, 0, s * 1.7, s * 1.3, warm, 0.14); on(0, 0, s * 1.2, s * 0.9, dark, 0.17); on(s * 0.5, s * 0.6, s * 0.9, s * 0.6, warm, 0.13);
        for (let c = 1, cu = 0, cy = 0; c < 5; c++) { cu += (r(id + c * 7) - 0.4) * 0.8; cy += (n % 2 ? -1 : 1) * 0.55 * s; on(cu, cy, 0.22, 0.7 * s, dark, 0.15); }
      }
    });
    return g.build('cracks', this.scene);
  }

  /** What is left: a low heap that nobody has to climb over. */
  private pile(b: Box, seed: number): Mesh {
    const g = new Geo(0.05), r = noise(seed + 0.5), w = b.x1 - b.x0, d = b.z1 - b.z0, many = Math.min(34, 7 + Math.round((w * d) / 9)), tint = [b.color, shade(b.color, 0.7), 0x8b8577, 0x6b7080, 0xb9b2a4];
    g.slab(b.x0, b.x1, b.z0, b.z1, 0.1, 0x6f675c);
    for (let n = 0; n < many; n++) {
      const u = r(n) - 0.5, v = r(n + 50) - 0.5, mid = 1 - Math.max(Math.abs(u), Math.abs(v)) * 1.5, s = 0.5 + r(n + 100) * 1.1, h = (0.25 + r(n + 150) * 0.55) * (0.6 + mid);
      g.box((b.x0 + b.x1) / 2 + u * (w - 0.6), h * 0.35, (b.z0 + b.z1) / 2 + v * (d - 0.6), s * 1.5, h, s, tint[n % 5], { ry: r(n + 200) * 6, rx: (r(n + 250) - 0.5) * 0.7, rz: (r(n + 300) - 0.5) * 0.7 });
    }
    return g.build('pile', this.scene);
  }
}
