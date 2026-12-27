import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { Geo } from './geo';
import { flat, type Materials } from './materials';

const COLORS = { dust: 0xf3ead6, spark: 0xff9a3d, teal: 0x4fd0c8, violet: 0x9a6bff, coin: 0xffd34d, grit: 0x6b7080, water: 0xd6f5f2, hot: 0xff4f7a, green: 0x8dffb0, brick: 0xb0654a, smoke: 0xcfc3ae } as const;
export type Tint = keyof typeof COLORS;
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; size: number; len: number; g: number; yaw: number; spin: number }

/** Chunky confetti-style particles: one draw call per colour. */
class Pool {
  bits: Bit[] = [];
  private data: Float32Array; private mesh: Mesh;
  constructor(scene: Scene, m: Materials, private name: Tint, private max: number) {
    this.mesh = (name === 'smoke' ? new Geo(0.05).ball(0, 0, 0, 0.8, 0.6, 0.8, COLORS[name], { n: 7, glow: true }) : new Geo(0.12).box(0, 0, 0, 1, 1, 1, COLORS[name], { glow: true })).build('bits.' + name, scene);
    this.mesh.material = m.solid; this.mesh.alwaysSelectAsActiveMesh = true;
    this.data = new Float32Array(max * 16);
    this.mesh.thinInstanceSetBuffer('matrix', this.data, 16, false);
    this.mesh.thinInstanceCount = 0; this.mesh.setEnabled(false);
  }
  add(b: Bit) { if (this.bits.length >= this.max) this.bits.shift(); this.bits.push(b); }
  update(dt: number, eye: { x: number; y: number; z: number }) {
    let n = 0;
    this.bits = this.bits.filter((b) => (b.t += dt) < b.life);
    for (const b of this.bits) {
      b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.yaw += b.spin * dt;
      if (b.y < 0.1 && b.g > 0) { b.y = 0.1; b.vy *= -0.4; b.vx *= 0.7; b.vz *= 0.7; }
      const near = Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
      if (near < (this.name === 'smoke' ? 6 : 2)) continue; // nothing should smack into the lens
      const k = 1 - b.t / b.life, s = 0.62 * Math.min(1, near / 7) * b.size * (b.len > 1 ? k : Math.min(1, k * 1.8)), c = Math.cos(b.yaw), q = Math.sin(b.yaw), d = this.data, o = n * 16;
      d[o] = c * s; d[o + 1] = 0; d[o + 2] = -q * s; d[o + 3] = 0;
      d[o + 4] = 0; d[o + 5] = s; d[o + 6] = 0; d[o + 7] = 0;
      d[o + 8] = q * s * b.len; d[o + 9] = 0; d[o + 10] = c * s * b.len; d[o + 11] = 0;
      d[o + 12] = b.x; d[o + 13] = b.y; d[o + 14] = b.z; d[o + 15] = 1;
      n++;
    }
    this.mesh.setEnabled(n > 0);
    this.mesh.thinInstanceCount = n;
    if (n) this.mesh.thinInstanceBufferUpdated('matrix');
  }
}

export class Effects {
  private pools = {} as Record<Tint, Pool>;
  private rings: { mesh: Mesh; mat: ShaderMaterial; t: number; life: number; r: number; c: number[] }[] = [];
  private front: Mesh;
  constructor(scene: Scene, m: Materials, private quality: number) {
    for (const k of Object.keys(COLORS) as Tint[]) this.pools[k] = new Pool(scene, m, k, (quality > 0 ? 90 : 40) * (k === 'smoke' || k === 'brick' ? 3 : 1));
    const ring = new Geo(0);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * 6.2832, b = ((i + 1) / 28) * 6.2832;
      ring.poly([[Math.sin(a), Math.cos(a)], [Math.sin(b), Math.cos(b)], [Math.sin(b) * 0.8, Math.cos(b) * 0.8], [Math.sin(a) * 0.8, Math.cos(a) * 0.8]], 0);
    }
    const src = ring.build('ring', scene);
    src.setEnabled(false);
    this.front = src.clone('wave'); this.front.material = flat(scene, 1, 0.42, 0.22, 0.9);
    for (let i = 0; i < 8; i++) {
      const mesh = src.clone('ring' + i), mat = flat(scene, 1, 1, 1, 1);
      mesh.material = mat; mesh.setEnabled(false);
      this.rings.push({ mesh, mat, t: 1, life: 1, r: 1, c: [1, 1, 1] });
    }
  }
  burst(tint: Tint, x: number, y: number, z: number, n: number, speed: number, size = 0.3, g = 26, life = 0.6) {
    n = Math.ceil(n * (this.quality > 0 ? 1 : 0.5));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, s = speed * (0.35 + Math.random() * 0.65);
      this.pools[tint].add({ x, y, z, vx: Math.sin(a) * s, vy: speed * (0.2 + Math.random() * 0.6), vz: Math.cos(a) * s, t: 0, life: life * (0.6 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), len: 1, g, yaw: a, spin: 8 });
    }
  }
  /** A wind line left hanging behind something fast. */
  streak(tint: Tint, x: number, y: number, z: number, yaw: number, len: number, size = 0.1) {
    this.pools[tint].add({ x, y, z, vx: 0, vy: 0, vz: 0, t: 0, life: 0.32, size, len: len / size, g: 0, yaw, spin: 0 });
  }
  puff(tint: Tint, x: number, y: number, z: number, size: number, up = 2) {
    this.pools[tint].add({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: up, vz: (Math.random() - 0.5) * 2, t: 0, life: 0.5, size, len: 1, g: 0, yaw: Math.random() * 6, spin: 2 });
  }
  /** A roll of dust off a falling building: big, slow and low. */
  billow(x: number, y: number, z: number, vx: number, vz: number, size: number) {
    if (this.quality <= 0 && Math.random() < 0.5) return;
    this.pools.smoke.add({ x, y, z, vx, vy: 1 + Math.random() * 2.5, vz, t: 0, life: 0.9 + Math.random() * 0.9, size, len: 1, g: 0, yaw: Math.random() * 6, spin: 1.5 });
  }
  /** One piece of masonry on its way somewhere. */
  chunk(tint: Tint, x: number, y: number, z: number, vx: number, vz: number, size: number) {
    this.pools[tint].add({ x, y, z, vx, vy: 4 + Math.random() * 9, vz, t: 0, life: 1 + Math.random() * 0.8, size, len: 1, g: 26, yaw: Math.random() * 6, spin: 9 });
  }
  ring(x: number, y: number, z: number, r: number, c: [number, number, number], life = 0.45) {
    const s = this.rings.reduce((a, b) => (b.t / b.life > a.t / a.life ? b : a));
    s.t = 0; s.life = life; s.r = r; s.c = c;
    s.mesh.position.set(x, y + 0.15, z);
  }
  /** The boss's stomp wave, held at an exact radius so it can be jumped. */
  wave(x: number, y: number, z: number, r: number) {
    this.front.setEnabled(r > 0);
    if (r > 0) { this.front.position.set(x, y + 0.2, z); this.front.scaling.set(r + 1, 1, r + 1); }
  }
  update(dt: number, eye: { x: number; y: number; z: number }) {
    for (const k in this.pools) this.pools[k as Tint].update(dt, eye);
    for (const s of this.rings) {
      s.t += dt;
      const k = s.t / s.life;
      s.mesh.setEnabled(k < 1);
      if (k >= 1) continue;
      const q = s.r * (1 - (1 - k) * (1 - k));
      s.mesh.scaling.set(q, 1, q);
      s.mat.setColor4('paint', new Color4(s.c[0], s.c[1], s.c[2], (1 - k) * 0.85));
    }
  }
}
