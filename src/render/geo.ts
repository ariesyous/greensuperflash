import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';

type V = [number, number, number];
export interface PartOpts { rx?: number; ry?: number; rz?: number; ink?: number; glow?: boolean }

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * Collects flat-shaded convex shapes into one mesh. Each shape also gets an inside-out, slightly
 * larger black copy, which reads as an ink outline without a second draw call.
 * Vertex alpha tells the shader what it is drawing: 0 ink, 0.75 glowing, 1 normal.
 */
export class Geo {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private idx: number[] = [];
  constructor(public ink = 0.05) {}

  private tri(a: V, b: V, c: V, n: V, col: number[]) {
    // Babylon treats (a-b)x(c-b) as the front side.
    const flip = dot(cross(sub(a, b), sub(c, b)), n) < 0;
    const k = this.pos.length / 3;
    for (const v of flip ? [a, c, b] : [a, b, c]) { this.pos.push(...v); this.nor.push(...n); this.col.push(...col); }
    this.idx.push(k, k + 1, k + 2);
  }

  convex(verts: V[], faces: number[][], at: V, color: number, o: PartOpts = {}) {
    const { rx = 0, ry = 0, rz = 0 } = o;
    const [sx, cx, sy, cy, sz, cz] = [Math.sin(rx), Math.cos(rx), Math.sin(ry), Math.cos(ry), Math.sin(rz), Math.cos(rz)];
    const turn = ([x, y, z]: V): V => {
      [x, y] = [x * cz - y * sz, x * sz + y * cz];
      [y, z] = [y * cx - z * sx, y * sx + z * cx];
      [x, z] = [x * cy + z * sy, z * cy - x * sy];
      return [x + at[0], y + at[1], z + at[2]];
    };
    const vs = verts.map(turn);
    const mid = vs.reduce<V>((m, v) => [m[0] + v[0] / vs.length, m[1] + v[1] / vs.length, m[2] + v[2] / vs.length], [0, 0, 0]);
    const c = [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, o.glow ? 0.75 : 1];
    const push: V[] = vs.map(() => [0, 0, 0]);
    const normals = faces.map((f) => {
      let n = unit(cross(sub(vs[f[1]], vs[f[0]]), sub(vs[f[2]], vs[f[0]])));
      if (dot(n, sub(vs[f[0]], mid)) < 0) n = [-n[0], -n[1], -n[2]];
      for (const i of f) push[i] = [push[i][0] + n[0], push[i][1] + n[1], push[i][2] + n[2]];
      return n;
    });
    faces.forEach((f, k) => { for (let i = 1; i < f.length - 1; i++) this.tri(vs[f[0]], vs[f[i]], vs[f[i + 1]], normals[k], c); });
    const ink = o.ink ?? this.ink;
    if (ink <= 0) return this;
    const hull = vs.map((v, i): V => { const u = unit(push[i]), k = ink * Math.min(1.8, Math.hypot(...push[i])); return [v[0] + u[0] * k, v[1] + u[1] * k, v[2] + u[2] * k]; });
    faces.forEach((f, k) => { const n = normals[k].map((q) => -q) as V; for (let i = 1; i < f.length - 1; i++) this.tri(hull[f[0]], hull[f[i]], hull[f[i + 1]], n, [0, 0, 0, 0]); });
    return this;
  }

  /** Box centred at x,y,z. `taper` shrinks the top. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: PartOpts & { taper?: number } = {}) {
    const a = w / 2, b = h / 2, c = d / 2, t = o.taper ?? 1;
    return this.convex(
      [[-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c], [-a * t, b, -c * t], [a * t, b, -c * t], [a * t, b, c * t], [-a * t, b, c * t]],
      [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], [x, y, z], color, o);
  }

  /** Upright cylinder or cone centred at x,y,z. */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, color: number, o: PartOpts = {}) {
    const vs: V[] = [], low: number[] = [], high: number[] = [], faces: number[][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      vs.push([Math.sin(a) * r0, -h / 2, Math.cos(a) * r0], [Math.sin(a) * r1, h / 2, Math.cos(a) * r1]);
      low.push(i * 2); high.push(i * 2 + 1);
      const j = (i + 1) % n;
      faces.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]);
    }
    return this.convex(vs, [low, high, ...faces], [x, y, z], color, o);
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number, o: PartOpts & { n?: number } = {}) {
    const n = o.n ?? 8, m = Math.max(3, Math.floor(n / 2)), vs: V[] = [[0, ry, 0], [0, -ry, 0]], faces: number[][] = [];
    for (let j = 1; j < m; j++) for (let i = 0; i < n; i++) {
      const p = (j / m) * Math.PI, a = (i / n) * Math.PI * 2;
      vs.push([Math.sin(p) * Math.sin(a) * rx, Math.cos(p) * ry, Math.sin(p) * Math.cos(a) * rz]);
    }
    const at = (j: number, i: number) => 2 + (j - 1) * n + (i % n);
    for (let i = 0; i < n; i++) {
      faces.push([0, at(1, i), at(1, i + 1)], [1, at(m - 1, i), at(m - 1, i + 1)]);
      for (let j = 1; j < m - 1; j++) faces.push([at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)]);
    }
    return this.convex(vs, faces, [x, y, z], color, o);
  }

  /** Ramp rising toward +z. */
  wedge(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: PartOpts = {}) {
    const a = w / 2, c = d / 2;
    return this.convex([[-a, 0, -c], [a, 0, -c], [a, 0, c], [-a, 0, c], [a, h, c], [-a, h, c]],
      [[0, 1, 2, 3], [0, 1, 4, 5], [2, 3, 5, 4], [1, 2, 4], [0, 3, 5]], [x, y, z], color, o);
  }

  /** Flat ground rectangle. */
  slab(x0: number, x1: number, z0: number, z1: number, y: number, color: number) {
    const c = [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, 1], n: V = [0, 1, 0];
    this.tri([x0, y, z0], [x1, y, z0], [x1, y, z1], n, c); this.tri([x0, y, z0], [x1, y, z1], [x0, y, z1], n, c);
    return this;
  }

  /** Upright rectangle facing along nx,nz. Cheap flat detail for walls. */
  quad(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, color: number, glow = false) {
    const c = [((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, glow ? 0.75 : 1], n: V = [nx, 0, nz];
    const a = (u: number, v: number): V => [x + (nz * u * w) / 2, y + (v * h) / 2, z - (nx * u * w) / 2];
    this.tri(a(-1, -1), a(1, -1), a(1, 1), n, c); this.tri(a(-1, -1), a(1, 1), a(-1, 1), n, c);
    return this;
  }

  /** Flat convex polygon in one colour, with optional walls dropping from its edge. */
  plate(points: [number, number][], y: number, color: number, drop = 0, wall = color) {
    const rgb = (q: number) => [((q >> 16) & 255) / 255, ((q >> 8) & 255) / 255, (q & 255) / 255, 1], c = rgb(color), d = rgb(wall);
    const v = points.map(([x, z]): V => [x, y, z]);
    for (let i = 1; i < v.length - 1; i++) this.tri(v[0], v[i], v[i + 1], [0, 1, 0], c);
    if (drop) {
      const mx = points.reduce((s, p) => s + p[0], 0) / points.length, mz = points.reduce((s, p) => s + p[1], 0) / points.length;
      v.forEach((a, i) => {
        const b = v[(i + 1) % v.length]; let n = unit([b[2] - a[2], 0, a[0] - b[0]]);
        if (n[0] * (a[0] - mx) + n[2] * (a[2] - mz) < 0) n = [-n[0], 0, -n[2]];
        const lo = (q: V): V => [q[0], y - drop, q[2]];
        this.tri(a, b, lo(b), n, d); this.tri(a, lo(b), lo(a), n, d);
      });
    }
    return this;
  }

  /** Flat convex polygon on the ground. */
  poly(points: [number, number][], y: number) {
    const v = points.map(([x, z]): V => [x, y, z]);
    for (let i = 1; i < v.length - 1; i++) this.tri(v[0], v[i], v[i + 1], [0, 1, 0], [0, 0, 0, 1]);
    return this;
  }

  /** How wide, long and tall it is, measured from the ground. */
  get size() {
    let wid = 0, len = 0, tall = 0;
    for (let i = 0; i < this.pos.length; i += 3) { wid = Math.max(wid, Math.abs(this.pos[i]) * 2); tall = Math.max(tall, this.pos[i + 1]); len = Math.max(len, Math.abs(this.pos[i + 2]) * 2); }
    return { wid, len, tall };
  }

  get empty() { return !this.idx.length; }

  /** How much has been drawn so far. Corners are never shared, so this counts both corners and indices. */
  get count() { return this.idx.length; }
  get indices(): readonly number[] { return this.idx; }
  /** A copy of one stretch, moved so that x, z becomes its middle. */
  cut(from: number, to: number, x: number, z: number): Geo {
    const g = new Geo(this.ink);
    g.pos = this.pos.slice(from * 3, to * 3).map((v, i) => (i % 3 === 0 ? v - x : i % 3 === 2 ? v - z : v));
    g.nor = this.nor.slice(from * 3, to * 3); g.col = this.col.slice(from * 4, to * 4); g.idx = this.idx.slice(from, to).map((i) => i - from);
    return g;
  }

  /** `open` keeps the indices changeable, for taking pieces out later. */
  build(name: string, scene: Scene, open = false): Mesh {
    const m = new Mesh(name, scene), d = new VertexData();
    d.positions = this.pos; d.normals = this.nor; d.colors = this.col; d.indices = this.idx;
    d.applyToMesh(m, open);
    m.isPickable = false;
    return m;
  }
}
