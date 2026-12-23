import { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { T } from '../config/tuning';
import { GLOVE_SPOTS, ROADS_X, ROADS_Z } from '../sim/city';
import { floorAt, RAMP, WALL } from '../sim/collision';
import type { Build, Enemy, GameEvent, Player, World } from '../sim/types';
import { buildCityView, type CityView } from './city';
import { Effects } from './effects';
import { Geo } from './geo';
import { flat, makeMaterials, type Materials } from './materials';
import { Models, type Rig } from './models';

const PITCH = 0.82, DIAG = Math.SQRT1_2;
/** Screen axes on the ground: up the screen is +x+z, right is +x-z. */
export const toWorld = (sx: number, sy: number) => ({ x: (sx + sy) * DIAG, z: (sy - sx) * DIAG });

interface Actor { rig: Rig; shadow: Mesh; phase: number; seen: number; kind: string }
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class View {
  readonly engine: Engine;
  private scene: Scene; private camera: FreeCamera; private mats: Materials; private city: CityView; private models: Models;
  readonly fx: Effects;
  private actors = new Map<number, Actor>(); private frame = 0; private time = 0;
  private builds = new Map<number, Mesh>(); private buildSrc: Record<string, Mesh>;
  private shadowSrc: Mesh; private marker: Mesh[] = []; private altitude: Mesh; private halo: Mesh;
  private focus = { x: 0, y: 0, z: -20 }; private zoom = 17; private shake = 0;
  private boss: Rig | null = null; private bossFor = 0; private bossSquash = 0;
  private glove: Rig; private walkers: { rig: Rig; road: number; along: number; dir: number; vertical: boolean }[] = [];
  private pings: { mesh: Mesh; id: number }[] = [];
  half = { w: 20, h: 17 };

  constructor(canvas: HTMLCanvasElement, quality: number) {
    this.engine = new Engine(canvas, quality > 0, { stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, false);
    const cap = quality > 0 ? 2 : 1.25;
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.engine.setHardwareScalingLevel(1 / dpr);
    const s = (this.scene = new Scene(this.engine));
    s.clearColor = new Color4(0.15, 0.55, 0.66, 1);
    s.skipPointerMovePicking = true; s.autoClear = true;
    this.camera = new FreeCamera('cam', new Vector3(0, 60, -60), s);
    this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA; this.camera.minZ = 1; this.camera.maxZ = 420;
    this.camera.inputs.clear();
    this.mats = makeMaterials(s, 5.2 * dpr);
    this.city = buildCityView(s, this.mats);
    this.models = new Models(s, this.mats);
    this.fx = new Effects(s, this.mats, quality);

    const disc = new Geo(0), pts: [number, number][] = [];
    for (let i = 0; i < 14; i++) pts.push([Math.sin((i / 14) * 6.2832), Math.cos((i / 14) * 6.2832)]);
    this.shadowSrc = disc.poly(pts, 0).build('blob', s);
    this.shadowSrc.material = flat(s, 0.1, 0.08, 0.25, 0.5); this.shadowSrc.isVisible = false;
    this.altitude = new Geo(0).box(0, 0.5, 0, 0.07, 1, 0.07, 0xffffff, { ink: 0 }).build('alt', s);
    this.altitude.material = flat(s, 1, 0.9, 0.5, 0.75);
    this.halo = this.shadowSrc.clone('halo'); this.halo.isVisible = true; this.halo.material = flat(s, 0.6, 0.35, 1, 0.4);
    for (let i = 0; i < 9; i++) {
      const m = this.shadowSrc.clone('warn' + i); m.isVisible = true;
      m.material = flat(s, 0.95, 0.2, 0.15, i % 2 ? 0.42 : 0.4); m.setEnabled(false); this.marker.push(m);
    }
    for (let i = 0; i < 2; i++) {
      const m = new Geo(0.12).cyl(0, 0.7, 0, 0, 0.8, 1.4, 4, 0xffd34d, { glow: true }).build('ping' + i, s);
      m.material = this.mats.solid; m.setEnabled(false); this.pings.push({ mesh: m, id: -1 });
    }

    const src = (name: string, g: Geo) => { const m = g.build(name, s); m.material = this.mats.draft; m.isVisible = false; return m; };
    this.buildSrc = {
      ramp: src('d.ramp', new Geo(0).wedge(0, 0, 0, RAMP.wid, RAMP.top, RAMP.len, 0)),
      wall: src('d.wall', new Geo(0).box(0, WALL.top / 2, 0, WALL.wid, WALL.top, WALL.len, 0)),
      cannon: src('d.cannon', new Geo(0).cyl(0, 0.35, 0, 1, 0.8, 0.7, 8, 0).box(0, 1.1, 0, 0.9, 0.9, 0.9, 0).cyl(0, 1.5, 0.9, 0.45, 0.34, 2, 8, 0, { rx: Math.PI / 2 })),
      hammer: src('d.hammer', new Geo(0).cyl(0, 0.2, -4, 0.3, 0.3, 8, 7, 0, { rx: Math.PI / 2 }).box(0, 0.2, 0, 2.6, 4.4, 2.6, 0)),
    };
    this.glove = this.models.make('glove');
    const n = quality > 0 ? 26 : 10;
    for (let i = 0; i < n; i++) {
      const vertical = i % 2 === 0;
      this.walkers.push({ rig: this.models.make('civ' + (i % 3)), vertical, road: (i * 7) % (vertical ? ROADS_X.length : ROADS_Z.length), along: (i * 37.7) % 130 - 65, dir: i % 4 < 2 ? 1 : -1 });
    }
    const fit = () => this.engine.resize();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 250));
  }

  /** Ground position to CSS pixels. */
  project(x: number, y: number, z: number) {
    const dx = x - this.focus.x, dy = y - this.focus.y, dz = z - this.focus.z;
    const right = (dx - dz) * DIAG, up = (dx + dz) * DIAG * Math.sin(PITCH) + dy * Math.cos(PITCH);
    const c = this.engine.getRenderingCanvas()!;
    return { x: (0.5 + right / (2 * this.half.w)) * c.clientWidth, y: (0.5 - up / (2 * this.half.h)) * c.clientHeight };
  }
  /** Screen offset from a hero turned into a direction on the ground. */
  aim(from: { x: number; y: number; z: number }, px: number, py: number) {
    const c = this.project(from.x, from.y + 1, from.z);
    const d = toWorld(px - c.x, (c.y - py) / Math.sin(PITCH)), l = Math.hypot(d.x, d.z) || 1;
    return { x: d.x / l, z: d.z / l };
  }
  kick(n: number) { this.shake = Math.min(1.1, Math.max(this.shake, n)); }

  reset() {
    for (const a of this.actors.values()) { a.rig.dispose(); a.shadow.dispose(); }
    this.actors.clear();
    for (const b of this.builds.values()) b.dispose();
    this.builds.clear();
    this.boss?.dispose(); this.boss = null; this.bossFor = 0;
  }

  events(list: GameEvent[]) {
    const f = this.fx;
    for (const e of list) switch (e.k) {
      case 'hit': f.burst('spark', e.x, e.y, e.z, 7, 9, 0.24); break;
      case 'heavy': f.burst('spark', e.x, e.y, e.z, 14, 14, 0.36); f.ring(e.x, Math.max(0, e.y - 1), e.z, 3, [1, 0.85, 0.4], 0.28); this.kick(0.35); break;
      case 'hurt': f.burst('hot', e.x, e.y, e.z, 8, 9, 0.24); this.kick(0.3); break;
      case 'ko': f.burst('hot', e.x, e.y, e.z, 18, 12, 0.34); this.kick(0.6); break;
      case 'dash': f.burst('teal', e.x, e.y, e.z, 5, 6, 0.2, 6); break;
      case 'boost': f.burst('dust', e.x, e.y, e.z, 12, 10, 0.5, 4); this.kick(0.3); break;
      case 'jump': f.burst('dust', e.x, e.y + 0.2, e.z, 5, 5, 0.24, 6, 0.4); break;
      case 'shock': f.ring(e.x, e.y, e.z, e.n, [1, 0.92, 0.7], 0.45); f.burst('dust', e.x, e.y + 0.3, e.z, 20, 5 + e.n * 1.6, 0.5, 14); this.kick(0.3 + e.n * 0.04); break;
      case 'stomp': f.burst('grit', e.x, 0.4, e.z, 26, 20, 0.6); this.kick(0.8); break;
      case 'crash': f.burst('grit', e.x, e.y, e.z, 12 + e.n * 12, 13, 0.45); f.burst('spark', e.x, e.y, e.z, 6 + e.n * 8, 12, 0.35); this.kick(0.3 + e.n * 0.25); break;
      case 'build': f.burst('violet', e.x, e.y, e.z, 12, 9, 0.24, 8); break;
      case 'fizzle': f.burst('violet', e.x, e.y, e.z, 10, 6, 0.28, 10); break;
      case 'burst': f.burst('hot', e.x, e.y, e.z, 24, 17, 0.45); f.burst('violet', e.x, e.y, e.z, 18, 14, 0.4); f.ring(e.x, 0, e.z, e.n, [1, 0.35, 0.6]); this.kick(0.6); break;
      case 'glove': f.burst('violet', e.x, e.y, e.z, 40, 14, 0.3, 8, 1.1); f.ring(e.x, 0, e.z, 9, [0.7, 0.45, 1], 0.8); break;
      case 'splash': f.burst('water', e.x, 0.1, e.z, e.n < 1 ? 4 : 20, e.n < 1 ? 6 : 12, 0.32); break;
      case 'swap': f.burst(e.s === 'tonnage' ? 'coin' : 'teal', e.x, e.y, e.z, 14, 8, 0.28, 8); f.ring(e.x, e.y - 1, e.z, 3, [1, 1, 0.9], 0.3); break;
      case 'merge': f.burst('teal', e.x, e.y, e.z, 26, 17, 0.4); f.burst('coin', e.x, e.y, e.z, 26, 17, 0.4); f.ring(e.x, 0, e.z, 11, [1, 0.8, 0.3], 0.7); this.kick(0.9); break;
      case 'unmerge': f.burst('dust', e.x, e.y, e.z, 22, 9, 0.5, 6); break;
      case 'coin': f.burst('coin', e.x, e.y, e.z, 12, 10, 0.34); f.ring(e.x, 0, e.z, T.boss.coinR, [1, 0.8, 0.3], 0.3); break;
      case 'bossBreak': f.burst('coin', e.x, e.y, e.z, 60, 22, 0.42, 26, 1.3); this.kick(1); break;
      case 'bossDead': f.burst('coin', e.x, e.y, e.z, 80, 26, 0.5, 22, 1.8); f.burst('spark', e.x, e.y, e.z, 60, 22, 0.6, 20, 1.4); f.ring(e.x, 0, e.z, 24, [1, 0.85, 0.4], 1.1); this.kick(1.1); break;
      case 'crimeWon': f.burst('coin', e.x, e.y, e.z, 30, 15, 0.36, 20, 1.2); break;
      case 'shoot': f.burst('violet', e.x, e.y, e.z, 3, 5, 0.2); break;
    }
  }

  render(w: World, k: number, dt: number, attract: boolean) {
    this.frame++; this.time += dt;
    this.mats.water.setFloat('time', this.time); this.mats.draft.setFloat('time', this.time); this.mats.hot.setFloat('time', this.time * 2);
    for (const p of w.players) this.hero(w, p, k, dt);
    for (const e of w.enemies) this.enemy(w, e, k, dt);
    this.things(w, k, dt);
    this.drawBoss(w, k, dt);
    this.drafts(w);
    this.walk(w, dt);
    for (const [id, a] of this.actors) if (a.seen !== this.frame) { a.rig.dispose(); a.shadow.dispose(); this.actors.delete(id); }

    const g = GLOVE_SPOTS[w.gloveSpot], hide = !w.gloveFound && !attract;
    this.city.setTrail(w.gloveSpot, hide);
    this.glove.root.setEnabled(hide); this.halo.setEnabled(hide);
    this.glove.root.position.set(g.x, 1 + Math.sin(this.time * 2) * 0.25, g.z); this.glove.root.rotation.y = this.time * 1.4;
    const q = 1.8 + Math.sin(this.time * 3) * 0.2; this.halo.position.set(g.x, 0.12, g.z); this.halo.scaling.set(q, 1, q);
    if (hide && Math.random() < dt * 5) this.fx.puff('violet', g.x + Math.random() * 3 - 1.5, 0.3, g.z + Math.random() * 3 - 1.5, 0.16, 3);

    this.fx.update(dt);
    this.moveCamera(w, k, dt, attract);
    this.fade(w);
    this.scene.render();
  }

  private actor(id: number, kind: string, size: number): Actor {
    let a = this.actors.get(id);
    if (a && a.kind !== kind) { a.rig.dispose(); a.shadow.dispose(); a = undefined; }
    if (!a) {
      const shadow = this.shadowSrc.createInstance('s') as unknown as Mesh;
      shadow.scaling.set(size, 1, size);
      a = { rig: this.models.make(kind), shadow, phase: 0, seen: 0, kind };
      this.actors.set(id, a);
    }
    a.seen = this.frame;
    return a;
  }

  private hero(w: World, p: Player, k: number, dt: number) {
    if (p.rider >= 0) return;
    const a = this.actor(p.id, p.hero, p.hero === 'quickstep' ? 0.75 : 1.15), { root, body, parts: q } = a.rig;
    const x = lerp(p.px, p.x, k), y = lerp(p.py, p.y, k), z = lerp(p.pz, p.z, k), v = Math.hypot(p.vx, p.vz);
    root.position.set(x, y, z);
    root.rotation.y = p.facing;
    root.setEnabled(!(p.invuln > 0 && p.ko <= 0 && p.hero !== 'freight' && Math.floor(this.time * 18) % 2 === 0 && p.hurtT < 0.6));
    const f = floorAt(w, x, z, y + 0.1);
    a.shadow.position.set(x, f + 0.12, z);
    if (p.slot === 0) {
      const h = y - f;
      this.altitude.setEnabled(h > 1.5); this.altitude.position.set(x, f, z); this.altitude.scaling.y = Math.max(0.01, h);
    }
    if (p.ko > 0) { body.rotation.x = -1.45; body.position.y = 0.4; return; }
    body.position.y = 0;

    const top = p.hero === 'quickstep' ? 34 : p.hero === 'tonnage' ? 11 : 31, run = Math.min(1, v / top);
    a.phase += dt * (3 + v * (p.hero === 'quickstep' ? 0.95 : 1.15));
    const s = Math.sin(a.phase), moving = v > 0.8;
    let lean = run * (p.hero === 'quickstep' ? 0.62 : p.hero === 'freight' ? 0.5 : 0.14), legs = moving ? 0.5 + run * 0.7 : 0, arms = legs;
    let armL = -s * arms, armR = s * arms, legL = s * legs, legR = -s * legs, roll = 0.08;
    if (!moving) { const b = Math.sin(this.time * 2.6) * 0.05; armL = armR = b; body.scaling.y = 1 + b * 0.3; } else body.scaling.y = 1;
    if (!p.ground && !p.wall) { legL = -0.7; legR = 0.45; armL = armR = -0.5; roll = 0.7; }
    if (p.wall) lean = -1.25;
    if (p.hero === 'tonnage') {
      roll = 0.14;
      if (p.flying) { // upright, pressing down on the air with both gauntlets
        lean = (v / 21) * 0.34; armL = armR = 0.35 + Math.sin(this.time * 5) * 0.06; roll = 0.55; legL = 0.25; legR = 0.45;
        if (Math.random() < dt * 26) this.fx.puff('coin', x + (Math.random() - 0.5) * 2, y + 0.4, z + (Math.random() - 0.5) * 2, 0.2, -7);
      }
      if (p.held >= 0) { armL = armR = -2.95; roll = 0.05; }
      if (p.slam === 1) { armL = armR = -0.4; roll = 0.1; lean = 0.5; legL = legR = -0.9; }
      if (p.atkT > 0) { const j = 1.5 * Math.sin((p.atkT / 0.2) * 3.14) + 0.2; if (p.chain % 2) armL = -j; else armR = -j; if (p.chain === 2) armL = armR = -j * 1.3; lean += 0.2; }
    } else if (p.atkT > 0) { lean = 0.9; armL = armR = p.hero === 'freight' ? -0.7 : 0.9; roll = 0.25; }
    const m = Math.min(1, dt * 20);
    body.rotation.x = lerp(body.rotation.x, lean, m);
    q.armL.rotation.x = lerp(q.armL.rotation.x, armL, m); q.armR.rotation.x = lerp(q.armR.rotation.x, armR, m);
    q.armL.rotation.z = -roll; q.armR.rotation.z = roll;
    q.legL.rotation.x = legL; q.legR.rotation.x = legR;
    q.head.rotation.x = -body.rotation.x * 0.6;
    if (q.scarf0) for (let i = 0; i < 4; i++) { // scarf droops at rest, streams out at speed
      const sc = q['scarf' + i], wave = Math.sin(this.time * (6 + v * 0.5) - i * 1.1);
      sc.rotation.x = (i ? 0 : -(1 - run) * 1.25 - lean * 0.75) + wave * (0.08 + run * 0.12); sc.rotation.y = wave * 0.16;
    }

    if (p.hero === 'quickstep' && v > 15) {
      for (const tint of ['teal', 'spark'] as const) if (Math.random() < dt * 60 * run) this.fx.streak(tint, x + (Math.random() - 0.5) * 1.2, y + 0.4 + Math.random() * 1.6, z + (Math.random() - 0.5) * 1.2, p.facing, 1.5 + run * 2.5, 0.09);
      if (p.ground && Math.random() < dt * 22) this.fx.puff('dust', x, f + 0.2, z, 0.3);
    }
    if (p.spT > 0 && Math.random() < dt * 50) { const o = Math.random() * 6.28; this.fx.streak('dust', x + Math.sin(o) * 3, y + 0.5 + Math.random() * 2, z + Math.cos(o) * 3, p.facing + Math.sin(o) * 0.5, 3, 0.12); }
    if (p.hero === 'freight') {
      if (Math.random() < dt * (12 + v)) this.fx.puff('dust', x - Math.sin(p.facing) * 0.9, y + 2.9, z - Math.cos(p.facing) * 0.9, 0.42, 5);
      if (v > 12 && p.ground && Math.random() < dt * 40) this.fx.burst('spark', x, f + 0.2, z, 1, 6, 0.2);
    }
    if (p.glove && p.ink < 0 && Math.random() < dt * 20) this.fx.puff('hot', x + (Math.random() - 0.5) * 1.4, y + 1 + Math.random(), z + (Math.random() - 0.5) * 1.4, 0.2, 3);
  }

  private enemy(w: World, e: Enemy, k: number, dt: number) {
    const a = this.actor(e.id, e.kind, e.kind === 'bruiser' ? 1.1 : 0.7), { root, body, parts: q } = a.rig;
    const x = lerp(e.px, e.x, k), y = lerp(e.py, e.y, k), z = lerp(e.pz, e.z, k), v = Math.hypot(e.vx, e.vz);
    root.position.set(x, y, z); root.rotation.y = e.facing;
    a.shadow.position.set(x, floorAt(w, x, z, y + 0.1) + 0.11, z);
    a.phase += dt * (2 + v * 1.4);
    const s = Math.sin(a.phase) * Math.min(0.8, v * 0.13), loose = e.state === 'flung' || e.state === 'held' || (e.state === 'down' && !e.ground);
    q.legL.rotation.x = s; q.legR.rotation.x = -s; q.armL.rotation.x = -s; q.armR.rotation.x = s - 0.2;
    q.armL.rotation.z = -0.12; q.armR.rotation.z = 0.12;
    body.rotation.x = 0; body.position.y = 0; body.rotation.y = 0;
    if (e.state === 'windup') { const c = Math.min(1, e.t / 0.4); q.armR.rotation.x = -2.6 * c; body.rotation.x = -0.18 * c; body.rotation.y = 0.4 * c; }
    if (e.state === 'recover' && e.t < 0.25) { q.armR.rotation.x = -0.6; body.rotation.x = 0.3; }
    if (e.state === 'stun') { body.rotation.x = -0.3; q.armL.rotation.z = -0.9; q.armR.rotation.z = 0.9; q.head.rotation.z = Math.sin(this.time * 14) * 0.25; } else q.head.rotation.z = 0;
    if (loose) { body.rotation.x = -this.time * 9 % 6.28; q.armL.rotation.z = -1.6; q.armR.rotation.z = 1.6; }
    else if (e.state === 'down') { body.rotation.x = -1.5; body.position.y = 0.3; }
    const h = e.hurt > 0 ? 1.18 : 1, gone = e.state === 'down' ? Math.max(0.01, Math.min(1, (1.6 - e.t) * 3)) : 1;
    root.scaling.set(h * gone, (2 - h) * gone, h * gone);
  }

  private things(w: World, k: number, dt: number) {
    for (const o of w.props) {
      if (o.y < -20) continue;
      const a = this.actor(o.id, o.kind === 'car' && o.color ? 'car' + o.color : o.kind, o.kind === 'car' ? 1.9 : 0.8);
      const x = lerp(o.px, o.x, k), y = lerp(o.py, o.y, k), z = lerp(o.pz, o.z, k);
      a.rig.root.position.set(x, y, z); a.rig.root.rotation.y = o.angle;
      a.rig.root.rotation.x = o.state === 'flying' ? o.angle * 0.7 : o.state === 'held' ? 0.1 : 0;
      a.shadow.setEnabled(o.state !== 'held');
      if (o.state === 'flying') a.shadow.position.set(x, floorAt(w, x, z, y + 0.1) + 0.11, z); else a.shadow.position.set(x + 0.3, o.y + 0.11, z + 0.4);
    }
    for (const s of w.shots) {
      const a = this.actor(s.id, s.kind, 0.3), x = lerp(s.px, s.x, k), y = lerp(s.py, s.y, k), z = lerp(s.pz, s.z, k);
      a.rig.root.position.set(x, y, z);
      a.rig.root.rotation.y = s.kind === 'bolt' ? Math.atan2(s.vx, s.vz) : this.time * 12;
      a.shadow.position.set(x, 0.11, z);
    }
    for (const c of w.civs) {
      const a = this.actor(c.id, 'civ' + (c.id % 3), 0.6), q = a.rig.parts;
      const hop = c.safe ? Math.abs(Math.sin(c.t * 8)) * 0.6 : 0;
      a.rig.root.position.set(c.x, hop, c.z); a.rig.root.rotation.y = Math.PI + (c.id % 3) * 0.5 + (c.safe ? 0 : Math.sin(c.t * 3) * 0.3);
      a.shadow.position.set(c.x, 0.11, c.z);
      q.armL.rotation.x = q.armR.rotation.x = c.safe ? -2.9 : -2.3 + Math.sin(c.t * 13) * 0.12;
    }
    let ping = 0;
    for (const c of w.crimes) {
      if (c.kind !== 'shakedown') {
        const a = this.actor(c.id, c.kind, 0.01), x = lerp(c.px, c.x, k), z = lerp(c.pz, c.z, k), r = a.rig.root;
        const wob = c.hurt > 0 ? Math.sin(this.time * 70) * 0.07 : 0;
        r.position.set(x + wob, c.kind === 'van' ? Math.abs(Math.sin(this.time * 17)) * 0.05 * Math.min(1, c.speed / 5) : 0, z + wob);
        let d = (c.angle - r.rotation.y) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832;
        r.rotation.y += a.phase ? d * Math.min(1, dt * 11) : d; a.phase = 1;
        if (c.state === 'won' && c.kind === 'van') a.rig.body.rotation.z = Math.min(0.32, c.after);
        if (c.after <= 0 && c.speed > 4 && Math.random() < dt * 20) this.fx.puff(c.kind === 'tram' ? 'spark' : 'dust', x - Math.sin(c.angle) * (c.kind === 'tram' ? 6 : 2.6), 0.3, z - Math.cos(c.angle) * (c.kind === 'tram' ? 6 : 2.6) + Math.random() - 0.5, 0.3, 2);
        if (c.after <= 0 && c.kind === 'van' && Math.random() < dt * 4) this.fx.burst('coin', x, 2.8, z, 1, 6, 0.22);
        if (c.after <= 0 && c.hp < 90 && c.kind === 'van' && Math.random() < dt * 14) this.fx.puff('grit', x, 2, z, 0.5, 5);
      }
      if (c.after <= 0 && ping < 2) {
        const m = this.pings[ping++].mesh, y = c.kind === 'tram' ? 6 : c.kind === 'van' ? 5.4 : 5;
        m.setEnabled(true); m.position.set(lerp(c.px, c.x, k), y + Math.sin(this.time * 5) * 0.4, lerp(c.pz, c.z, k)); m.rotation.y = this.time * 2;
      }
    }
    for (; ping < 2; ping++) this.pings[ping].mesh.setEnabled(false);
  }

  private drawBoss(w: World, k: number, dt: number) {
    const b = w.boss;
    let n = 0;
    this.fx.wave(b?.x ?? 0, b?.z ?? 0, b ? b.ring : -1);
    if (!b) { this.boss?.dispose(); this.boss = null; }
    else {
      if (!this.boss || this.bossFor !== b.id) { this.boss?.dispose(); this.boss = this.models.make('boss'); this.bossFor = b.id; }
      const { root, body, parts: q } = this.boss, x = lerp(b.px, b.x, k), z = lerp(b.pz, b.z, k), t = this.time;
      const drop = b.state === 'intro' ? Math.max(0, 1.1 - b.t) * 45 : 0;
      this.bossSquash = lerp(this.bossSquash, b.hurt > 0 ? 0.05 : 0, Math.min(1, dt * 18));
      root.position.set(x + (b.state === 'stagger' ? Math.sin(t * 40) * 0.12 : 0), drop, z);
      root.scaling.set(1 + this.bossSquash, 1 - this.bossSquash, 1 + this.bossSquash);
      const crouch = b.state === 'stompWarn' ? Math.min(1, b.t / 0.5) * 1.1 : b.state === 'stagger' ? 0.8 : 0;
      body.position.y = -crouch * 0.6 + Math.sin(t * 2) * 0.08;
      body.rotation.x = b.state === 'dead' ? Math.min(1.35, b.t * b.t * 0.6) : b.state === 'stagger' ? 0.16 : 0;
      if (b.state === 'dead' && b.t < 3 && Math.random() < dt * 18) this.fx.burst('spark', x + Math.random() * 8 - 4, 1 + Math.random() * 7, z + Math.random() * 8 - 4, 8, 11, 0.4);
      const near = w.players[0]; q.torso.rotation.y = Math.atan2(near.x - x, near.z - z);
      const open = b.tanks.every((v) => v <= 0);
      q.core.scaling.setAll(open ? 1.06 + Math.sin(t * 9) * 0.06 : 0.8);
      if (open && b.state !== 'dead' && Math.random() < dt * 14) this.fx.puff('spark', x + Math.random() * 5 - 2.5, 4.5, z + Math.random() * 5 - 2.5, 0.36, 6);
      for (let i = 0; i < 3; i++) {
        const a = b.angle + (i * Math.PI * 2) / 3, m = q['tank' + i];
        m.setEnabled(b.tanks[i] > 0); m.position.set(Math.sin(a) * T.boss.r, 3.4 + (body.position.y < -0.3 ? 0.3 : 0), Math.cos(a) * T.boss.r); m.rotation.y = a;
      }
      for (let i = 0; i < 4; i++) q['foot' + i].rotation.set(b.state === 'walk' ? Math.max(0, Math.sin(t * 5 + (i % 2) * 3.14)) * -0.25 : 0, Math.PI / 4 + (i * Math.PI) / 2, 0);
      const low = b.state === 'sweep' ? 1 : b.state === 'sweepWarn' ? Math.min(1, b.t / 0.8) : 0;
      q.arms.position.y = lerp(5.6, 1.2, low) - body.position.y; q.arms.rotation.y = b.arm;
      q.armA.rotation.set(-(1 - low) * 1.35, 0, 0); q.armB.rotation.set(-(1 - low) * 1.35, Math.PI, 0);
      const warn = (mx: number, mz: number, r: number) => { if (n < this.marker.length) { const m = this.marker[n++]; m.setEnabled(true); m.position.set(mx, 0.13, mz); m.scaling.set(r, 1, r); } };
      if (b.state === 'sweepWarn') warn(x, z, T.boss.armLen * (0.6 + 0.4 * low));
      if (b.state === 'stompWarn') warn(x, z, 4 + 3 * crouch);
      for (const c of b.coins) {
        warn(c.x, c.z, T.boss.coinR * (c.t < 0.5 ? 1 : 0.8));
        if (c.t < 0.45 && Math.random() < dt * 60) this.fx.streak('coin', c.x, c.t * 40, c.z, 0, 0.5, 0.5);
      }
      if (b.ring >= 0) {
        for (let i = 0; i < 3; i++) { const o = Math.random() * 6.28; this.fx.puff('grit', x + Math.sin(o) * b.ring, 0.3, z + Math.cos(o) * b.ring, 0.5, 5); }
      }
    }
    for (; n < this.marker.length; n++) this.marker[n].setEnabled(false);
  }

  private drafts(w: World) {
    const live = new Set<number>();
    for (const b of w.builds) {
      live.add(b.id);
      let m = this.builds.get(b.id);
      if (!m) { m = this.buildSrc[b.kind].clone('build'); m.isVisible = true; m.material = b.over ? this.mats.hot : this.mats.draft; this.builds.set(b.id, m); }
      this.pose(m, b);
    }
    for (const [id, m] of this.builds) if (!live.has(id)) { m.dispose(); this.builds.delete(id); }
  }
  private pose(m: Mesh, b: Build) {
    const grow = Math.min(1, b.t / 0.12), left = b.life - b.t, s = b.scale * (1 + (1 - grow) * 0.25);
    const wob = b.over ? Math.sin(this.time * 30) * 0.05 * (b.t / b.life) : 0;
    m.position.set(b.x, b.y + 0.02, b.z); m.rotation.set(0, b.angle, wob);
    m.scaling.set(s * (1 + wob), s * Math.max(0.02, grow), s);
    m.setEnabled(left > 1.2 || b.kind === 'hammer' || Math.floor(this.time * 14) % 2 === 0);
    if (b.kind === 'hammer') {
      const k = Math.min(1, b.t / T.glove.hammerDelay);
      m.scaling.setAll(b.scale);
      // Swing down around the end of the handle.
      m.position.set(b.x - Math.sin(b.angle) * 0, b.y + 2 * b.scale + (1 - k * k) * 8, b.z);
      m.rotation.x = -(1 - k * k) * 1.1;
    }
  }

  private walk(w: World, dt: number) {
    const p = w.players[0];
    for (const c of this.walkers) {
      c.along += c.dir * 1.5 * dt;
      if (Math.abs(c.along) > 66) c.dir *= -1;
      const side = c.dir > 0 ? 5.7 : -5.7, base = c.vertical ? ROADS_X[c.road] : ROADS_Z[c.road];
      const x = c.vertical ? base + side : c.along * 1.2, z = c.vertical ? c.along : base + side;
      const near = Math.hypot(x - this.focus.x, z - this.focus.z) < 46;
      c.rig.root.setEnabled(near && w.phase !== 'boss');
      if (!near) continue;
      const rush = Math.hypot(x - p.x, z - p.z) < 5 && Math.hypot(p.vx, p.vz) > 16, s = Math.sin(c.along * 3.4) * 0.5, q = c.rig.parts;
      c.rig.root.position.set(x, 0.05, z);
      c.rig.root.rotation.y = (c.vertical ? 0 : Math.PI / 2) + (c.dir > 0 ? 0 : Math.PI);
      c.rig.body.rotation.x = rush ? -0.35 : 0;
      q.legL.rotation.x = s; q.legR.rotation.x = -s; q.armL.rotation.x = rush ? -2.8 : -s; q.armR.rotation.x = rush ? -2.8 : s;
    }
  }

  private moveCamera(w: World, k: number, dt: number, attract: boolean) {
    const p = w.players[0], v = Math.hypot(p.vx, p.vz);
    let x = lerp(p.px, p.x, k) + p.vx * 0.17, y = lerp(p.py, p.y, k), z = lerp(p.pz, p.z, k) + p.vz * 0.17, want = 11.5 + Math.min(6, v * 0.17) + Math.min(3, y * 0.12);
    if (w.boss && w.phase !== 'city') { x = lerp(x, w.boss.x, 0.35); z = lerp(z, w.boss.z, 0.35); y = lerp(y, 2.5, 0.4); want = 16.5; }
    if (attract) { x = Math.sin(this.time * 0.06) * 45; z = Math.cos(this.time * 0.05) * 24 + 4; y = 0; want = 21; }
    const c = this.engine.getRenderingCanvas()!, aspect = c.clientWidth / Math.max(1, c.clientHeight);
    if (c.clientHeight < 520) want *= 0.86;
    const m = 1 - Math.exp(-dt * (attract ? 1.5 : 7)), f = this.focus;
    f.x = lerp(f.x, x, m); f.y = lerp(f.y, y, m * 0.8); f.z = lerp(f.z, z, m);
    this.zoom = lerp(this.zoom, want, 1 - Math.exp(-dt * 2.4));
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const s = this.shake * this.shake * 1.1, jx = Math.sin(this.time * 71) * s, jy = Math.cos(this.time * 83) * s;
    this.half.h = this.zoom; this.half.w = this.zoom * aspect;
    const cam = this.camera, D = 150, flatD = Math.cos(PITCH) * D * DIAG;
    cam.orthoTop = this.half.h; cam.orthoBottom = -this.half.h; cam.orthoLeft = -this.half.w; cam.orthoRight = this.half.w;
    const tx = f.x + jx * DIAG, tz = f.z - jx * DIAG, ty = f.y + jy;
    cam.position.set(tx - flatD, ty + Math.sin(PITCH) * D, tz - flatD);
    cam.setTarget(new Vector3(tx, ty, tz));
  }

  /** Dissolve any building standing between the camera and something the player needs to see. */
  private fade(w: World) {
    const pts = w.players.map((p) => ({ x: p.x, y: p.y + 1, z: p.z }));
    for (const e of w.enemies) if (e.state !== 'down') pts.push({ x: e.x, y: e.y + 1, z: e.z });
    for (const c of w.crimes) if (c.after <= 0) pts.push({ x: c.x, y: 1.5, z: c.z });
    if (!w.gloveFound) { const g = GLOVE_SPOTS[w.gloveSpot]; pts.push({ x: g.x, y: 1, z: g.z }); }
    const near = pts.filter((p) => Math.hypot(p.x - this.focus.x, p.z - this.focus.z) < 45);
    const slope = Math.tan(PITCH) * Math.SQRT2; // height gained per unit moved along x (and z) toward the camera
    for (const b of this.city.buildings) {
      const q = b.box;
      const hide = near.some((p) => {
        if (p.y > q.top + 0.6) return false;
        // Ray p + t * (-1, slope, -1): when is it over the footprint, and is it still below the roof?
        const t0 = Math.max(0, p.x - q.x1 - 0.7, p.z - q.z1 - 0.7), t1 = Math.min(p.x - q.x0 + 0.7, p.z - q.z0 + 0.7);
        return t1 > t0 && p.y + t0 * slope < q.top + 0.8;
      });
      if (hide !== b.ghosted) { b.ghosted = hide; b.mesh.material = hide ? this.mats.ghost : this.mats.solid; }
    }
  }
}
