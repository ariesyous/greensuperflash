import { Engine } from '@babylonjs/core/Engines/engine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { T } from '../config/tuning';
import { BANK, CRANES, MOLTEN, PRESS, RIDES, SPRINKLERS, WHEEL, FIXTURES, GLOVE_SPOTS, isWater, OUTPOSTS, SHOPS, TRIALS } from '../sim/city';
import { exposed, truckAt } from '../sim/crimes/west';
import { seat } from '../sim/crimes/wheel';
import { GUNS, LIFTS, STANDS, TABLES, VAULT } from '../sim/mainland';
import { runawayPieces, tableAt, timetable } from '../sim/movers';
import { spraying } from '../sim/rigging';
import { ramShaking } from '../sim/crimes/press';
import { floorAt, RAMP, WALL } from '../sim/collision';
import { aimAt } from '../sim/combat';
import { winding } from '../sim/heroes/shared';
import { standing } from '../sim/memory';
import { nearestHero } from '../sim/who';
import { isOpenCore, weakSpot } from '../sim/weak';
import type { Build, Enemy, GameEvent, Player, World } from '../sim/types';
import { lv } from '../sim/upgrades';
import { ChaseCam } from './camera';
import { buildCityView, type CityView } from './city';
import { Effects } from './effects';
import { Geo } from './geo';
import { warning } from '../sim/wanted';
import { flat, HAZE, makeMaterials, type Materials, type Mood, MOODS, setMood, setResolution } from './materials';
import { Models, type Rig } from './models';
import { FAINT, inTheWay } from './sight';

/** The lights go out: only lamps, windows and drawn light still glow. */
/** A whole run after dark. Lighter than a blackout, so the streets stay easy to read. */
const DUSK: Mood = { fog: [0.2, 0.19, 0.38], top: [0.07, 0.08, 0.24], tint: [0.5, 0.53, 0.88] };
const NIGHT: Mood = { fog: [0.09, 0.09, 0.2], top: [0.03, 0.03, 0.1], tint: [0.4, 0.42, 0.7] };
interface Actor { rig: Rig; shadow: Mesh; phase: number; seen: number; kind: string; /** How far it has faded, being in the way. */ faint: number; /** The swing being acted out: which one, how much of it is left, and the cooldown it was spotted by. */ act?: { n: number; t: number; cd: number } }
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const NONE = { x: 0, y: 0, z: 0 };

export class View {
  readonly engine: Engine;
  private scene: Scene; private camera: FreeCamera; private mats: Materials; private city: CityView; private models: Models;
  readonly fx: Effects;
  private actors = new Map<number, Actor>(); private frame = 0; private time = 0; private turned = 0;
  private builds = new Map<number, Mesh>(); private buildSrc: Record<string, Mesh>;
  private shadowSrc: Mesh; private marker: Mesh[] = []; private altitude: Mesh; private halo: Mesh;
  private lit = 0;
  readonly cam = new ChaseCam(); private sky: Mesh; private aspect = 1; private mood: Mood = structuredClone(MOODS[0]); private tokens: Mesh; private tokenData = new Float32Array(16 * 160);
  private target: Mesh;
  private boss: Rig | null = null; private bossFor = 0; private bossSquash = 0;
  private glove: Rig; private crowd: number; private rays: Mesh[] = []; private bends: { x: number; y: number; z: number; tx: number; ty: number; tz: number; t: number }[] = []; private lane: Mesh; private floor: Mesh;
  /** Which player this screen follows. */
  me = 0;
  /** Leftover offsets from co-op corrections, so things ease across instead of jumping. */
  private slide = new Map<number, { x: number; y: number; z: number }>();
  private rings: Mesh[] = []; private ropes: Mesh[] = [];
  private wires: Mesh[] = []; private snaps: { x: number; y: number; z: number; tx: number; ty: number; tz: number; t: number }[] = []; private scars: Mesh[] = []; private scar = 0;

  constructor(canvas: HTMLCanvasElement, quality: number) {
    this.engine = new Engine(canvas, false, { stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' }, false);
    // Draw a small picture and let the browser blow it up with hard pixels. Cheap, and it is the look.
    const lines = quality > 0 ? 432 : 300;
    const s = (this.scene = new Scene(this.engine));
    s.clearColor = new Color4(0.99, 0.9, 0.72, 1);
    s.skipPointerMovePicking = true; s.autoClear = true;
    this.camera = new FreeCamera('cam', new Vector3(0, 4, -40), s);
    this.camera.minZ = 0.25; this.camera.maxZ = HAZE.far + 15; this.camera.inputs.clear();
    this.mats = makeMaterials(s);
    this.sky = new Geo(0).box(0, 0, 0, 2, 2, 2, 0xffffff).build('sky', s);
    this.sky.material = this.mats.sky; this.sky.alwaysSelectAsActiveMesh = true; this.sky.scaling.setAll(90); this.sky.renderingGroupId = 0; this.sky.alphaIndex = -1;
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
    for (let i = 0; i < 14; i++) {
      const m = this.shadowSrc.clone('warn' + i); m.isVisible = true;
      m.material = flat(s, 0.95, 0.2, 0.15, i % 2 ? 0.42 : 0.4); m.setEnabled(false); this.marker.push(m);
    }
    this.tokens = new Geo(0.07).cyl(0, 0, 0, 0.5, 0.5, 0.16, 8, 0xffd34d, { rx: Math.PI / 2, glow: true }).box(0, 0, 0, 0.18, 0.5, 0.24, 0xf47b35, { ink: 0, glow: true }).build('tokens', s);
    this.tokens.material = this.mats.solid; this.tokens.alwaysSelectAsActiveMesh = true;
    this.tokens.thinInstanceSetBuffer('matrix', this.tokenData, 16, false);

    const src = (name: string, g: Geo) => { const m = g.build(name, s); m.material = this.mats.draft; m.isVisible = false; return m; };
    this.buildSrc = {
      ramp: src('d.ramp', new Geo(0).wedge(0, 0, 0, RAMP.wid, RAMP.top, RAMP.len, 0)),
      wall: src('d.wall', new Geo(0).box(0, WALL.top / 2, 0, WALL.wid, WALL.top, WALL.len, 0)),
      cannon: src('d.cannon', new Geo(0).cyl(0, 0.35, 0, 1, 0.8, 0.7, 8, 0).box(0, 1.1, 0, 0.9, 0.9, 0.9, 0).cyl(0, 1.5, 0.9, 0.45, 0.34, 2, 8, 0, { rx: Math.PI / 2 })),
      hammer: src('d.hammer', new Geo(0).cyl(0, 0.2, -4, 0.3, 0.3, 8, 7, 0, { rx: Math.PI / 2 }).box(0, 0.2, 0, 2.6, 4.4, 2.6, 0)),
      spring: src('d.spring', new Geo(0).cyl(0, 0.14, 0, 1.6, 1.6, 0.28, 10, 0).cyl(0, 0.6, 0, 0.8, 1.1, 0.7, 8, 0).cyl(0, 1.05, 0, 1.7, 1.7, 0.22, 10, 0)),
      square: src('d.square', new Geo(0).box(0, 0, 3.4, 0.5, 0.35, 6.6, 0).box(2.1, 0, 0.4, 4.4, 0.35, 0.5, 0).box(2, 0, 3.4, 0.5, 0.35, 7.4, 0, { ry: -0.62 })),
      compass: src('d.compass', new Geo(0).cyl(0, 3.6, 0, 0.45, 0.45, 0.9, 8, 0).box(0, 1.9, 2.4, 0.4, 0.4, 5.6, 0, { rx: 0.62 }).box(0, 1.9, -2.4, 0.4, 0.4, 5.6, 0, { rx: -0.62 }).box(0, 0.4, 4.9, 0.7, 0.8, 0.7, 0).box(0, 0.4, -4.9, 0.7, 0.8, 0.7, 0)),
      crane: src('d.crane', new Geo(0).box(0, 12, 0.8, 0.7, 0.7, 8, 0).box(0, 6.2, 4.4, 0.8, 12.4, 0.8, 0).box(0, 10.8, 0, 0.2, 2.2, 0.2, 0).cyl(0, 9.5, 0, 1.2, 0.9, 0.9, 8, 0)),
      planes: src('d.planes', new Geo(0).box(0, 0.5, 0, 0.5, 0.5, 0.5, 0)),
    };
    this.glove = this.models.make('glove');
    this.crowd = quality > 0 ? T.sky.folk : 11;
    const beam = new Geo(0).box(0, 0, 0.5, 1, 1, 1, 0xffffff, { ink: 0 }).build('ray', s), outer = flat(s, 0.56, 0.32, 1, 0.55), core = flat(s, 0.95, 0.88, 1, 0.95);
    beam.setEnabled(false);
    for (let k = 0; k < 18; k++) { const m = beam.clone('ray' + k); m.material = k % 2 ? core : outer; m.alphaIndex = k % 2 ? 60 : 59; m.setEnabled(false); this.rays.push(m); }
    const sight = flat(s, 1, 0.25, 0.2, 0.5), rope = flat(s, 0.16, 0.14, 0.2, 1);
    for (let k = 0; k < 8; k++) { const m = beam.clone('wire' + k); m.material = k < 5 ? sight : rope; m.setEnabled(false); this.wires.push(m); }
    for (let k = 0; k < CRANES.length; k++) { const m = beam.clone('rope' + k); m.material = rope; m.setEnabled(false); this.ropes.push(m); const r = this.shadowSrc.clone('drop' + k); r.isVisible = true; r.material = flat(s, 0.95, 0.2, 0.15, 0.41); r.setEnabled(false); this.rings.push(r); }
    this.lane = new Geo(0).poly([[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]], 0).build('lane', s); this.lane.material = flat(s, 0.95, 0.2, 0.15, 0.42); this.lane.setEnabled(false);
    this.floor = this.shadowSrc.clone('floor'); this.floor.isVisible = true; this.floor.material = flat(s, 1, 0.75, 0.3, 0.34); this.floor.setEnabled(false);
    const mark = new Geo(0); // four brackets round whoever is next
    for (let k = 0; k < 4; k++) for (let i = 0; i < 5; i++) { const p = (n: number, r: number): [number, number] => { const a = k * 1.5708 + n * 0.2; return [Math.sin(a) * r, Math.cos(a) * r]; }; mark.poly([p(i, 1), p(i + 1, 1), p(i + 1, 0.76), p(i, 0.76)], 0); }
    this.target = mark.build('target', s); this.target.material = flat(s, 1, 0.45, 0.15, 0.95); this.target.setEnabled(false);
    const star = new Geo(0), pts2: [number, number][] = []; // a jagged scorch mark
    for (let i = 0; i < 18; i++) { const r = i % 2 ? 0.62 : 0.85 + ((i * 7) % 5) * 0.05; pts2.push([Math.sin((i / 18) * 6.2832) * r, Math.cos((i / 18) * 6.2832) * r]); }
    for (let i = 0; i < 18; i++) star.poly([[0, 0], pts2[i], pts2[(i + 1) % 18]], 0);
    const burn = star.build('scar', s); burn.material = flat(s, 0.1, 0.08, 0.14, 0.62); burn.setEnabled(false);
    for (let i = 0; i < (quality > 0 ? 40 : 20); i++) { const m = burn.clone('scar' + i); m.setEnabled(false); this.scars.push(m); }
    const fit = () => {
      this.engine.setHardwareScalingLevel(Math.max(1, canvas.clientHeight / lines));
      this.engine.resize();
      this.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      setResolution(this.engine.getRenderWidth(), this.engine.getRenderHeight());
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', () => setTimeout(fit, 250));
  }

  /** World position to CSS pixels. */
  project(x: number, y: number, z: number) {
    const c = this.engine.getRenderingCanvas()!, p = this.cam.project(x, y, z, this.aspect);
    return { x: p.x * c.clientWidth, y: p.y * c.clientHeight, front: p.front, side: p.side };
  }
  kick(n: number) { this.cam.kick(n); }

  /** A new run starts in its own light, without fading over from the last one. */
  private fresh = true;
  reset() {
    for (const a of this.actors.values()) { a.rig.dispose(); a.shadow.dispose(); }
    this.actors.clear();
    for (const b of this.builds.values()) b.dispose();
    this.builds.clear();
    this.boss?.dispose(); this.boss = null; this.bossFor = 0;
    this.city.rubble.reset(); this.fresh = true; this.bends = []; this.slide.clear(); for (const m of this.scars) m.setEnabled(false);
  }

  /** Counts down after a wall is hit, so a beam held on one does not shake the screen the whole time. */
  private tapped = 0;

  /** Something was moved by a correction. Draw it where it was, and let it drift to where it is. */
  nudge(id: number, x: number, y: number, z: number) { const o = this.slide.get(id); if (o) { o.x += x; o.y += y; o.z += z; } else this.slide.set(id, { x, y, z }); }

  /** Leave a mark on the road. The oldest one goes when they run out. */
  private scorch(x: number, z: number, r: number) {
    if (isWater(x, z)) return;
    const m = this.scars[this.scar++ % this.scars.length]; if (!m) return;
    m.setEnabled(true); m.position.set(x, 0.09, z); m.rotation.y = Math.random() * 6; m.scaling.set(r, 1, r);
  }

  events(list: GameEvent[]) {
    const f = this.fx;
    for (const e of list) switch (e.k) {
      case 'finale': f.burst('coin', e.x, e.y, e.z, 34, 19, 0.42, 14, 1); f.burst('spark', e.x, e.y, e.z, 30, 24, 0.5, 10, 0.8); f.ring(e.x, Math.max(0, e.y - 1), e.z, 13, [1, 0.95, 0.75], 0.6); this.kick(0.8); if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 40) this.cam.lunge(); break;
      case 'hit': f.burst('spark', e.x, e.y, e.z, 7, 9, 0.24); break;
      case 'heavy': f.burst('spark', e.x, e.y, e.z, 14, 14, 0.36); f.ring(e.x, Math.max(0, e.y - 1), e.z, 3, [1, 0.85, 0.4], 0.28); this.kick(0.35); break;
      case 'hurt': f.burst('hot', e.x, e.y, e.z, 8, 9, 0.24); this.kick(0.3); break;
      case 'ko': f.burst('hot', e.x, e.y, e.z, 18, 12, 0.34); this.kick(0.6); break;
      case 'dash': f.burst('teal', e.x, e.y, e.z, 5, 6, 0.2, 6); break;
      case 'boost': f.burst('dust', e.x, e.y, e.z, 12, 10, 0.5, 4); this.kick(0.3); break;
      case 'jump': f.burst('dust', e.x, e.y + 0.2, e.z, 5, 5, 0.24, 6, 0.4); break;
      case 'shock': if (e.n > 7 && e.y < 1) this.scorch(e.x, e.z, e.n * 0.35); f.ring(e.x, e.y, e.z, e.n, [1, 0.92, 0.7], 0.45); f.burst('dust', e.x, e.y + 0.3, e.z, 20, 5 + e.n * 1.6, 0.5, 14); this.kick(0.3 + e.n * 0.04); break;
      case 'stomp': f.burst('grit', e.x, e.y + 0.1, e.z, 26, 20, 0.6); this.kick(0.8); break;
      case 'crash': f.burst('grit', e.x, e.y, e.z, 12 + e.n * 12, 13, 0.45); f.burst('spark', e.x, e.y, e.z, 6 + e.n * 8, 12, 0.35); this.kick(0.3 + e.n * 0.25); break;
      case 'build': f.burst('violet', e.x, e.y, e.z, 12, 9, 0.24, 8); break;
      case 'fizzle': f.burst('violet', e.x, e.y, e.z, 10, 6, 0.28, 10); break;
      case 'burst': if (e.y < 3 && e.n > 4) this.scorch(e.x, e.z, e.n * 0.4); f.burst('hot', e.x, e.y, e.z, 24, 17, 0.45); f.burst('violet', e.x, e.y, e.z, 18, 14, 0.4); f.ring(e.x, 0, e.z, e.n, [1, 0.35, 0.6]); this.kick(0.6); break;
      case 'glove': f.burst('violet', e.x, e.y, e.z, 40, 14, 0.3, 8, 1.1); f.ring(e.x, 0, e.z, 9, [0.7, 0.45, 1], 0.8); break;
      case 'splash': f.burst('water', e.x, 0.1, e.z, e.n < 1 ? 4 : 20, e.n < 1 ? 6 : 12, 0.32); break;
      case 'swap': f.burst(e.s === 'tonnage' ? 'coin' : 'teal', e.x, e.y, e.z, 14, 8, 0.28, 8); f.ring(e.x, e.y - 1, e.z, 3, [1, 1, 0.9], 0.3); break;
      case 'merge': f.burst('teal', e.x, e.y, e.z, 26, 17, 0.4); f.burst('coin', e.x, e.y, e.z, 26, 17, 0.4); f.ring(e.x, 0, e.z, 11, [1, 0.8, 0.3], 0.7); this.kick(0.9); break;
      case 'unmerge': f.burst('dust', e.x, e.y, e.z, 22, 9, 0.5, 6); break;
      case 'coin': f.burst('coin', e.x, e.y, e.z, 12, 10, 0.34); f.ring(e.x, Math.max(0, e.y - 0.5), e.z, T.boss.coinR, [1, 0.8, 0.3], 0.3); break;
      case 'bossBreak': f.burst('coin', e.x, e.y, e.z, 60, 22, 0.42, 26, 1.3); this.kick(1); break;
      case 'bossDead': f.burst('coin', e.x, e.y, e.z, 80, 26, 0.5, 22, 1.8); f.burst('spark', e.x, e.y, e.z, 60, 22, 0.6, 20, 1.4); f.ring(e.x, 0, e.z, 24, [1, 0.85, 0.4], 1.1); this.kick(1.1); break;
      case 'crimeWon': f.burst('coin', e.x, e.y, e.z, 30, 15, 0.36, 20, 1.2); break;
      case 'shoot': f.burst('violet', e.x, e.y, e.z, 3, 5, 0.2); break;
      case 'dodge': f.burst('dust', e.x, e.y - 0.6, e.z, 8, 7, 0.28, 6, 0.4); break;
      case 'perfect': f.ring(e.x, e.y - 0.6, e.z, 7, [0.5, 1, 0.95], 0.6); f.burst('teal', e.x, e.y, e.z, 24, 13, 0.26, 4, 0.8); break;
      case 'block': f.burst('coin', e.x, e.y, e.z, 5, 9, 0.18); break;
      case 'ward': f.burst('green', e.x, e.y, e.z, 5, 7, 0.2, 4); break;
      case 'token': f.burst('coin', e.x, e.y, e.z, 4, 5, 0.18, 10, 0.35); break;
      case 'snack': case 'upgrade': f.burst('green', e.x, e.y, e.z, 26, 10, 0.3, 4, 1); f.ring(e.x, e.y - 1, e.z, 5, [0.55, 1, 0.7], 0.6); break;
      case 'gate': case 'trialStart': f.burst('coin', e.x, e.y, e.z, 20, 12, 0.3, 8); break;
      case 'trialWon': case 'outpost': f.burst('coin', e.x, e.y, e.z, 44, 17, 0.36, 20, 1.3); f.ring(e.x, 0, e.z, 9, [1, 0.85, 0.4], 0.7); this.kick(0.4); break;
      case 'lock': f.burst('grit', e.x, e.y + 1, e.z, 14, 12, 0.34); f.burst('spark', e.x, e.y + 1, e.z, 12, 12, 0.3); break;
      case 'smash': { const big = e.s === 'billboard'; f.burst('coin', e.x, e.y, e.z, big ? 34 : 14, big ? 15 : 11, 0.3, 18, 1); f.burst('spark', e.x, e.y, e.z, big ? 20 : 9, 12, 0.32); f.burst('grit', e.x, e.y, e.z, big ? 18 : 7, 10, 0.4); if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 30) this.kick(big ? 0.45 : 0.22); break; }
      case 'rescue': f.burst('green', e.x, e.y, e.z, 22, 11, 0.3, 10, 0.9); break;
      case 'beam': if (e.n) { const [tx, ty, tz] = e.s.split(',').map(Number); this.bends.push({ x: e.x, y: e.y, z: e.z, tx, ty, tz, t: 0.12 }); } else f.burst('violet', e.x, e.y, e.z, 8, 8, 0.24, 6); break;
      case 'tool': f.burst('violet', e.x, e.y, e.z, 16, 11, 0.28, 8); break;
      case 'stunt': f.burst('coin', e.x, e.y, e.z, 30, 14, 0.34, 10, 1); f.burst('teal', e.x, e.y, e.z, 18, 12, 0.28, 6, 0.8); break;
      case 'hook': { const [tx, ty, tz] = e.s.split(',').map(Number); this.snaps.push({ x: e.x, y: e.y, z: e.z, tx, ty, tz, t: 0.35 }); f.burst('grit', tx, ty, tz, 8, 8, 0.24); break; }
      case 'mine': f.ring(e.x, 0, e.z, T.mine.r, [1, 0.3, 0.2], 0.5); break;
      case 'surge': f.ring(e.x, 0.2, e.z, 12, [0.9, 0.35, 0.5], 0.7); this.kick(0.3); break;
      case 'boom': if (e.y < 3) this.scorch(e.x, e.z, e.n * 0.6); f.burst('spark', e.x, e.y, e.z, 34, 20, 0.6); f.burst('grit', e.x, e.y, e.z, 26, 15, 0.7, 10, 1); f.ring(e.x, Math.max(0, e.y - 1), e.z, e.n * 1.3, [1, 0.6, 0.25], 0.5); this.kick(0.7); break;
      case 'bail': f.burst('dust', e.x, 1, e.z, 8, 7, 0.3, 8); break;
      case 'squad': for (let n = 0; n < 4; n++) f.burst('dust', e.x + n * 2 - 3, 0.4, e.z, 7, 9, 0.6, 3); this.kick(0.35); break;
      case 'collector': f.burst('spark', e.x, e.y, e.z, 24, 14, 0.4, 4, 0.8); this.kick(0.25); break;
      case 'star': f.ring(e.x, e.y - 1.8, e.z, 5 + e.n, [1, 0.35, 0.3], 0.5); break;
      case 'hunterDown': f.burst('coin', e.x, e.y, e.z, 60, 19, 0.4, 14, 1.3); f.ring(e.x, 0, e.z, 13, [1, 0.8, 0.3], 0.8); this.kick(0.8); break;
      case 'hunter': case 'rival': case 'surprise': this.kick(0.4); break;
      case 'rivalFled': f.burst('grit', e.x, e.y, e.z, 40, 12, 0.7, 2, 1.1); break;
      case 'rivalDown': case 'fused': f.burst('violet', e.x, e.y, e.z, 50, 18, 0.4, 8, 1.3); f.burst('coin', e.x, e.y, e.z, 40, 16, 0.36, 12, 1.2); f.ring(e.x, 0, e.z, 12, [0.8, 0.6, 1], 0.8); this.kick(0.5); break;
      case 'resist': f.burst('grit', e.x, e.y, e.z, 7, 8, 0.24); break;
      case 'bag': case 'carry': f.burst('coin', e.x, e.y, e.z, 24, 13, 0.32, 16, 1); break;
      case 'cargo': this.scorch(e.x, e.z, e.y < 1 ? 2.4 : 0); f.burst('grit', e.x, e.y, e.z, 34, 16, 0.6, 14, 1); f.burst('spark', e.x, e.y, e.z, 20, 15, 0.4); f.ring(e.x, Math.max(0, e.y - 0.5), e.z, e.n * 1.2, [1, 0.8, 0.5], 0.45); if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 60) this.kick(0.7); break;
      case 'engine': f.burst('spark', e.x, e.y, e.z, 40, 19, 0.5); f.burst('grit', e.x, e.y, e.z, 26, 13, 0.7, 6, 1); f.ring(e.x, e.y - 1, e.z, 7, [1, 0.6, 0.25], 0.5); this.kick(0.6); break;
      case 'whirl': f.ring(e.x, Math.max(0, e.y - 0.5), e.z, 4.6, [1, 0.8, 0.4], 0.35); f.burst('coin', e.x, e.y, e.z, 12, 11, 0.26, 10); f.burst('dust', e.x, 0.3, e.z, 10, 9, 0.4, 3); break;
      case 'cross': f.burst('coin', e.x, e.y, e.z, 50, 18, 0.4, 14, 1.3); f.ring(e.x, 0, e.z, 14, [1, 0.85, 0.4], 0.9); break;
      case 'leap': f.burst('spark', e.x, e.y, e.z, 40, 20, 0.5, 4, 1); f.burst('dust', e.x, e.y - 3, e.z, 30, 15, 0.8, 2, 1.2); f.burst('coin', e.x, e.y, e.z, 50, 19, 0.4, 20, 1.3); f.ring(e.x, e.y - 4, e.z, 13, [1, 0.6, 0.3], 0.6); this.kick(0.9); break;
      case 'tired': f.burst('coin', e.x, e.y, e.z, 26, 12, 0.34, 14, 1); break;
      case 'gun': f.burst('spark', e.x, e.y, e.z, 12, 12, 0.4); break;
      case 'turned': f.burst('spark', e.x, e.y, e.z, 40, 18, 0.5); f.burst('teal', e.x, e.y, e.z, 26, 14, 0.34); this.kick(0.5); break;
      case 'toppled': case 'uncouple': f.burst('grit', e.x, e.y, e.z, 34, 15, 0.6, 12, 1); f.burst('spark', e.x, e.y, e.z, 26, 16, 0.4); this.kick(0.6); break;
      case 'disarm': f.burst('hot', e.x, e.y, e.z, 24, 14, 0.36); f.burst('grit', e.x, e.y, e.z, 16, 11, 0.4); this.kick(0.35); break;
      case 'soak': f.burst('water', e.x, e.y, e.z, 20, 9, 0.35, 12); break;
      case 'motor': f.burst('spark', e.x, e.y, e.z, 40, 18, 0.5); f.burst('grit', e.x, e.y, e.z, 22, 12, 0.6, 6, 1); f.ring(e.x, 0, e.z, 6, [1, 0.6, 0.25], 0.5); this.kick(0.5); break;
      case 'breach': f.burst('grit', e.x, e.y, e.z, 34, 16, 0.5, 12, 1); f.burst('spark', e.x, e.y, e.z, 18, 14, 0.35); f.ring(e.x, 0, e.z, 6, [1, 0.85, 0.5], 0.4); this.kick(0.5); break;
      case 'chant': for (let n = 0; n < 6; n++) f.puff('green', e.x - Math.random() * 4, e.y + 0.6, e.z + Math.random() * 4 - 2, 0.3, 4); break;
      case 'sizzle': f.burst('spark', e.x, e.y, e.z, 22, 13, 0.4, 14); f.burst('dust', e.x, e.y + 0.4, e.z, 10, 5, 0.6, -2); break;
      case 'press': f.ring(e.x, 0, e.z, e.n * 1.15, [1, 0.75, 0.35], 0.4); f.burst('spark', e.x, 1.2, e.z, 26, 15, 0.4, 8); f.burst('dust', e.x, 0.3, e.z, 18, 14, 0.5, 3); if (Math.hypot(e.x - this.cam.x, e.z - this.cam.z) < 40) this.kick(0.5); break;
      case 'steam': for (const s of [-3.6, 3.6]) f.burst('dust', e.x + s, e.y, e.z, 26, 15, 0.9, 1, 1); if (!e.n) { f.burst('coin', e.x, 6, e.z, 70, 22, 0.4, 16, 1.2); f.burst('spark', e.x, 5, e.z, 30, 18, 0.5); this.kick(0.7); } break;
      case 'getaway': f.burst('dust', e.x, 0.4, e.z, 26, 11, 0.7, 4); f.burst('coin', e.x, 2.4, e.z, 16, 10, 0.3, 14); break;
      case 'bounce': f.burst(e.n ? 'dust' : 'teal', e.x, e.y, e.z, 9, 8, 0.24, 5); f.ring(e.x, e.y + 0.1, e.z, 2.6, [1, 0.97, 0.85], 0.3); break;
      case 'giveslip': f.burst('grit', e.x, e.y, e.z, 40, 9, 0.7, 2, 1.1); f.burst('coin', e.x, e.y, e.z, 20, 13, 0.3, 14); break;
      case 'crack': { const close = Math.hypot(e.x - this.cam.x, e.z - this.cam.z), hard = !this.tapped; this.tapped = 0.12; f.burst('brick', e.x, e.y, e.z, hard ? 12 : 3, hard ? 13 : 7, 0.34, 26, 0.9); f.burst('dust', e.x, e.y, e.z, hard ? 7 : 2, 6, 0.5, 2, 0.7); if (hard && close < 40) this.kick(0.3 + (1 - e.n) * 0.25); break; }
      case 'sturdy': f.burst('grit', e.x, e.y, e.z, 5, 8, 0.22); break;
      case 'raze': { const close = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); f.burst('brick', e.x, e.y, e.z, 40, 22, 0.8, 22, 1.4); f.burst('spark', e.x, e.y, e.z, 14, 16, 0.4); if (close < 90) this.kick(1.1 - close / 120); if (close < 22) this.cam.lunge(); break; }
      case 'rubble': { const close = Math.hypot(e.x - this.cam.x, e.z - this.cam.z); for (let n = 0; n < 26; n++) { const a = (n / 26) * 6.283, s = Math.sin(a), c = Math.cos(a), v = 12 + Math.random() * 7; f.billow(e.x + s * e.n * 0.5, 0.8, e.z + c * e.n * 0.5, s * v, c * v, 1.1 + Math.random() * 1.3); } f.burst('brick', e.x, 1, e.z, 30, 18, 0.6, 22, 1.2); f.ring(e.x, 0, e.z, e.n * 1.5, [1, 0.9, 0.7], 0.6); if (close < 80) this.kick(0.9 - close / 110); break; }
      case 'finish': f.burst('coin', e.x, e.y, e.z, 16, 20, 0.34, 8, 0.7); f.burst('spark', e.x, e.y, e.z, 22, 24, 0.44, 8, 0.6); f.ring(e.x, Math.max(0, e.y - 1), e.z, 4 + e.n * 2.5, [1, 0.95, 0.8], 0.35); this.kick(0.35 + e.n * 0.25); break;
      case 'charged': f.ring(e.x, Math.max(0, e.y - 0.9), e.z, 2.6, [1, 0.8, 0.3], 0.3); break;
      case 'bonk': f.burst('dust', e.x, e.y, e.z, 5, 8, 0.3, 6); f.burst('coin', e.x, e.y, e.z, 4, 9, 0.2, 16); break;
      case 'milestone': f.burst('coin', e.x, e.y, e.z, 40, 16, 0.36, 12, 1.2); break;
      case 'flat': f.burst('coin', e.x, e.y, e.z, 80, 26, 0.5, 14, 1.8); f.ring(e.x, 0, e.z, 24, [1, 0.85, 0.4], 1.1); break;
      case 'spring': f.burst('violet', e.x, e.y, e.z, 16, 13, 0.26, 6); f.ring(e.x, e.y, e.z, 4, [0.7, 0.45, 1], 0.35); break;
    }
  }

  render(w: World, k: number, dt: number, title: boolean) {
    this.frame++; this.time += dt;
    this.mats.water.setFloat('time', this.time); this.mats.draft.setFloat('time', this.time); this.mats.hot.setFloat('time', this.time * 2); this.mats.sky.setFloat('time', this.time);
    const dark = w.dark > 0 && !title, now = dark ? NIGHT : w.sky === 'night' ? DUSK : MOODS[w.boss ? 2 : Math.min(2, w.act)], ease = this.fresh ? 1 : 1 - Math.exp(-dt * (dark ? 5 : this.lit > 0 ? 2.5 : 0.35));
    this.fresh = false; this.lit = dark ? 3 : this.lit - dt;
    for (const key of ['fog', 'top', 'tint'] as const) this.mood[key] = this.mood[key].map((v, i) => lerp(v, now[key][i], ease));
    setMood(this.mood);
    const spun = w.crimes.find((c) => c.kind === 'wheel' && c.after < 3);
    this.turned = spun ? spun.angle - spun.speed * (1 - k) * T.dt : this.turned + dt * 0.12;
    this.city.wheel.rotation.x = this.turned;
    for (const [id, o] of this.slide) { const f = Math.exp(-dt * 11); o.x *= f; o.y *= f; o.z *= f; if (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) < 0.01) this.slide.delete(id); }
    const self = w.players[this.me] ?? w.players[0]; this.cam.off = this.slide.get(self.rider >= 0 ? self.rider : self.id) ?? NONE; this.cam.me = this.me;
    for (const p of w.players) { this.hero(w, p, k, dt); if (title) this.actors.get(p.id)!.rig.root.rotation.y = Math.PI; } // face the camera, into the sun
    for (const e of w.enemies) this.enemy(w, e, k, dt);
    this.things(w, k, dt);
    this.drawBoss(w, k, dt);
    this.drafts(w);
    this.street(w, dt);
    if (!title) this.folk(w, k, dt);
    this.beams(w, dt);
    this.happenings(w, k, dt);
    this.hazards(w, dt);
    this.tapped -= dt; if (this.tapped < 0) this.tapped = 0;
    this.city.rubble.update(w, dt, this.fx, (x, z) => Math.hypot(x - this.cam.x, z - this.cam.z), (n) => this.kick(n));
    this.aim(w, title);
    for (const [id, a] of this.actors) if (a.seen !== this.frame) { a.rig.dispose(); a.shadow.dispose(); this.actors.delete(id); }

    const g = GLOVE_SPOTS[w.gloveSpot], hide = !w.gloveFound && !title;
    this.city.setTrail(w.gloveSpot, hide);
    this.glove.root.setEnabled(hide); this.halo.setEnabled(hide);
    this.glove.root.position.set(g.x, 1 + Math.sin(this.time * 2) * 0.25, g.z); this.glove.root.rotation.y = this.time * 1.4;
    const q = 1.8 + Math.sin(this.time * 3) * 0.2; this.halo.position.set(g.x, 0.12, g.z); this.halo.scaling.set(q, 1, q);
    if (hide && Math.random() < dt * 5) this.fx.puff('violet', g.x + Math.random() * 3 - 1.5, 0.3, g.z + Math.random() * 3 - 1.5, 0.16, 3);

    this.fx.update(dt, this.cam);
    this.cam.update(w, k, dt, title);
    const cam = this.camera, q2 = this.cam;
    q2.aimAt(cam);
    this.sky.position.set(q2.x, q2.y, q2.z);
    const mine = w.players[this.me] ?? w.players[0], h = w.players.find((q) => q.id === mine.rider) ?? mine, eye = q2.project(h.x, h.y + 1.3, h.z, this.aspect), H = this.engine.getRenderHeight();
    const peek = new Vector4(eye.x * this.engine.getRenderWidth(), (1 - eye.y) * H, eye.depth - (h.hero === 'quickstep' ? 1.3 : 1.9), H * 0.27);
    for (const m of [this.mats.solid, this.mats.city]) m.setVector4('peek', peek).setFloat('feet', h.y + 0.35);
    if (!title) this.unblock(w, h, k, dt);
    const me = this.actors.get(h.id), tight = q2.gap < 1.6; // squeezed against a wall
    if (tight) me?.rig.root.setEnabled(false);
    me?.shadow.setEnabled(!tight);
    this.scene.render();
  }

  /** Cars, lorries and the like turn faint while they hide the hero or fill the screen. */
  private unblock(w: World, h: Player, k: number, dt: number) {
    const at = { x: lerp(h.px, h.x, k), y: lerp(h.py, h.y, k), z: lerp(h.pz, h.z, k) }, held = w.props.find((o) => o.state === 'held')?.id;
    for (const [id, a] of this.actors) {
      const s = a.rig.size; if (!s) continue;
      const { x, y, z } = a.rig.root.position, block = id !== held && Math.hypot(x - this.cam.x, z - this.cam.z) < 26 && inTheWay(this.cam, at, { x, y, z, angle: a.rig.root.rotation.y, ...s });
      const next = block ? Math.min(FAINT, a.faint + dt * 7) : Math.max(0, a.faint - dt * 3.5);
      if (next !== a.faint) a.rig.fade((a.faint = next));
    }
  }

  private actor(id: number, kind: string, size: number): Actor {
    let a = this.actors.get(id);
    if (a && a.kind !== kind) { a.rig.dispose(); a.shadow.dispose(); a = undefined; }
    if (!a) {
      const shadow = this.shadowSrc.createInstance('s') as unknown as Mesh;
      shadow.scaling.set(size, 1, size);
      a = { rig: this.models.make(kind), shadow, phase: 0, seen: 0, kind, faint: 0 };
      this.actors.set(id, a);
    }
    a.seen = this.frame;
    return a;
  }

  /** A ring under whoever the next blow would go to, so attacks never come as a surprise. */
  private aim(w: World, title: boolean) {
    const p = w.players[this.me] ?? w.players[0], on = !title && p.ko <= 0 && p.rider < 0 && (p.hero === 'quickstep' || p.hero === 'tonnage') && !w.offer;
    const t = on ? aimAt(w, p, p.held >= 0 ? 38 : p.hero === 'tonnage' && p.ground ? T.tonnage.lunge + 1 : 14).t : null;
    this.target.setEnabled(!!t); if (!t) return;
    const r = (t.r + 0.75) * (1 + Math.sin(this.time * 9) * 0.06) * (winding(p) ? 1.35 - Math.min(0.35, p.hold * 0.4) : 1);
    this.target.position.set(t.x, floorAt(w, t.x, t.z, t.y) + 0.14, t.z); this.target.scaling.set(r, 1, r); this.target.rotation.y = this.time * 1.6;
  }

  private hero(w: World, p: Player, k: number, dt: number) {
    if (p.rider >= 0) return;
    const a = this.actor(p.id, p.hero, p.hero === 'quickstep' || p.hero === 'plumbline' ? 0.75 : 1.15), { root, body, parts: q } = a.rig;
    const o = this.slide.get(p.id) ?? NONE, x = lerp(p.px, p.x, k) + o.x, y = lerp(p.py, p.y, k) + o.y, z = lerp(p.pz, p.z, k) + o.z, v = Math.hypot(p.vx, p.vz);
    root.position.set(x, y, z);
    root.rotation.y = p.facing;
    root.setEnabled(!(p.invuln > 0 && p.ko <= 0 && p.hero !== 'freight' && Math.floor(this.time * 18) % 2 === 0 && p.hurtT < 0.6 && w.time > 1));
    const f = floorAt(w, x, z, y + 0.1);
    a.shadow.position.set(x, f + 0.12, z);
    if (p.slot === this.me) {
      const h = y - f;
      this.altitude.setEnabled(h > 1.5); this.altitude.position.set(x, f, z); this.altitude.scaling.y = Math.max(0.01, h);
    }
    if (p.ko > 0) { body.rotation.x = -1.45; body.position.y = 0.4; return; }
    body.position.y = 0;

    const top = p.hero === 'quickstep' ? 34 : p.hero === 'tonnage' ? 11 : p.hero === 'plumbline' ? 20 : 31, run = Math.min(1, v / top);
    a.phase += dt * (3 + v * (p.hero === 'quickstep' ? 0.95 : 1.15));
    const s = Math.sin(a.phase), moving = v > 0.8;
    let lean = run * (p.hero === 'quickstep' ? 0.62 : p.hero === 'freight' ? 0.5 : 0.14), legs = moving ? 0.5 + run * 0.7 : 0, arms = legs;
    const act = (a.act ??= { n: 0, t: 0, cd: 0 }); act.t = Math.max(0, act.t - dt * (act.n === 2 ? 2.6 : 3.8)); if (p.atkCd > act.cd + 0.04 && p.pow < 0) { act.n = p.chain; act.t = 1; } act.cd = p.atkCd;
    let turn = 0, spin = 0, armL = -s * arms, armR = s * arms, legL = s * legs, legR = -s * legs, roll = 0.08;
    if (!moving) { const b = Math.sin(this.time * 2.6) * 0.05; armL = armR = b; body.scaling.y = 1 + b * 0.3; } else body.scaling.y = 1;
    if (!p.ground && !p.wall) { legL = -0.7; legR = 0.45; armL = armR = -0.5; roll = 0.7; }
    if (p.wall) lean = -1.25;
    if (p.hero === 'tonnage') {
      roll = 0.14;
      if (p.flying) { // upright, pressing down on the air with both gauntlets
        const fast = Math.min(1, v / 26);
        lean = fast * 0.95; armL = armR = 0.35 + fast * 0.75 + Math.sin(this.time * 5) * 0.06; roll = 0.55 - fast * 0.2; legL = 0.25; legR = 0.45;
        if (Math.random() < dt * 26) this.fx.puff('coin', x + (Math.random() - 0.5) * 2, y + 0.4, z + (Math.random() - 0.5) * 2, 0.2, -7);
      }
      if (p.held >= 0) { armL = armR = -2.95; roll = 0.05; }
      if (p.slam === 1) { armL = armR = -0.4; roll = 0.1; lean = 0.5; legL = legR = -0.9; }
      if (winding(p) && p.held < 0) { armR = 1.5 + Math.sin(this.time * 40) * 0.06; armL = -0.9; lean = -0.25; turn = 0.7; legL = -0.5; legR = 0.5; } // one arm all the way back
      if (p.move === 'heavy' && p.pow >= 0) { armR = -1.75; armL = 0.9; lean = p.climb < -4 ? 1.3 : 0.7; turn = -0.5; roll = 0.1; }
      else if (act.t > 0 && p.move !== 'throw') { // out fast, back slowly
        const s = act.t > 0.75 ? (1 - act.t) * 4 : act.t / 0.75, j = -1.7 * s;
        if (p.move === 'charge') { armL = armR = -2.6 * s; lean = 1.25 * s; }
        else if (act.n === 2) { armL = armR = j * 1.5; lean += 0.35 * s; spin = act.t > 0.4 ? ((1 - act.t) / 0.6) * 6.283 : 0; }
        else if (act.n % 2) { armL = j; armR = 0.8 * s; turn = 0.75 * s; lean += 0.25 * s; } else { armR = j; armL = 0.8 * s; turn = -0.75 * s; lean += 0.25 * s; }
      } else if (act.t > 0) { armL = armR = -1.4 * act.t; lean = 0.35 * act.t; }
    } else if (p.hero === 'plumbline') { // stands on the sheet and leans into the wind; never walks
      lean = run * 0.42; roll = 0.16; legL = 0.12 + run * 0.35; legR = -0.18 + run * 0.35; armL = 0.25 + run * 0.7; armR = -0.35;
      body.position.y = 0.34 + Math.sin(this.time * 2.4) * 0.07;
      if (p.beam) { armR = -1.5 - Math.atan2(p.by - y - 1.5, Math.hypot(p.bx - x, p.bz - z)); armL = 0.5; lean = 0.08; roll = 0.1; } else if (p.atkT > 0) { armL = armR = -2.4; roll = 0.5; lean = -0.1; }
      q.sheet.position.y = -0.1; q.sheet.rotation.x = run * 0.1; q.sheet.scaling.setAll(1 + (p.flying ? 0.12 : 0) + Math.sin(this.time * 6) * 0.02);
      if (Math.random() < dt * (6 + v * 0.8)) this.fx.puff('violet', x + (Math.random() - 0.5) * 1.4, y + 0.1, z + (Math.random() - 0.5) * 1.2, 0.16, -2);
    } else if (p.hero === 'quickstep' && winding(p)) { lean = 0.85; armL = armR = 1.3; legL = -1; legR = 0.9; body.position.y = -0.12 + Math.sin(this.time * 50) * 0.02; } // on the blocks
    else if (p.hero === 'quickstep' && p.pow >= 0) { lean = 1.35; armL = armR = -2.9; roll = 0.05; legL = legR = 0.3; spin = this.time * 24; }
    else if (p.hero === 'quickstep' && act.t > 0) { // a punch, a flying kick, and a spin that clears the room
      const s = act.t > 0.75 ? (1 - act.t) * 4 : act.t / 0.75;
      if (act.n === 2) { lean = 0.3; armL = armR = -0.2; roll = 1.4 * s; legL = -1.5 * s; legR = 0.2; spin = (1 - act.t) * 12.566; }
      else if (act.n === 1) { lean = -0.55 * s; legR = -1.7 * s; legL = 0.5; armL = armR = 0.7 * s; roll = 0.5; turn = -0.5 * s; }
      else { lean = 0.75; armR = -1.7 * s; armL = 1.1 * s; roll = 0.15; turn = -0.55 * s; }
    } else if (p.atkT > 0) { lean = 0.9; armL = armR = p.hero === 'freight' ? -0.7 : 0.9; roll = 0.25; }
    if (p.dodgeT > 0 && p.hero === 'quickstep') { lean = 0.3; legL = legR = -1.5; armL = armR = -1.2; } else if (p.dodgeT > 0) { lean = -0.35; roll = 0.9; }
    body.rotation.y = p.dodgeT > 0 && p.hero === 'quickstep' ? (1 - p.dodgeT / T.dodge.time) * 6.28 : spin || lerp(body.rotation.y > 3 ? 0 : body.rotation.y, turn, Math.min(1, dt * 26));
    if (winding(p) && p.held < 0) { const full = Math.min(1, (p.hold - T.attack.hold) / (T.attack.full - T.attack.hold)); if (Math.random() < dt * (20 + full * 60)) { const o = Math.random() * 6.28, r = 2.2 - full; this.fx.puff(full > 0.9 ? 'hot' : 'coin', x + Math.sin(o) * r, y + 0.4 + Math.random() * 1.8, z + Math.cos(o) * r, 0.16 + full * 0.14, 2); } }
    if (p.pow >= 0) for (let n = 0; n < 2; n++) this.fx.streak(n ? 'coin' : 'spark', x + (Math.random() - 0.5) * 2, y + 0.4 + Math.random() * 2, z + (Math.random() - 0.5) * 2, p.facing, 4, 0.16);
    if (p.focus > 0 && Math.random() < dt * 30) this.fx.puff('teal', x + Math.random() * 1.6 - 0.8, y + Math.random() * 2, z + Math.random() * 1.6 - 0.8, 0.16, 2);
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
    const a = this.actor(e.id, e.kind === 'lieutenant' ? 'lt' + e.variant : e.team ? (e.kind === 'bruiser' ? 'towBig' : 'tow') : e.bag ? 'thief' : e.kind, e.kind === 'lieutenant' ? 1.6 : e.kind === 'bruiser' ? 1.1 : 0.7), { root, body, parts: q } = a.rig;
    const o = this.slide.get(e.id) ?? NONE, x = lerp(e.px, e.x, k) + o.x, y = lerp(e.py, e.y, k) + o.y, z = lerp(e.pz, e.z, k) + o.z, v = Math.hypot(e.vx, e.vz);
    root.position.set(x, y, z); root.rotation.y = e.facing;
    const tall = e.kind === 'lieutenant' ? 5 : e.kind === 'bruiser' ? 3.9 : e.kind === 'drone' ? 1.7 : e.kind === 'charger' ? 3.5 : e.kind === 'coner' ? 3.4 : e.kind === 'repo' || e.kind === 'collector' ? 3.1 : 2.8, up = e.state !== 'down' && e.state !== 'held';
    if (up && e.state === 'windup') { const m = this.actor(e.id + 0.5, 'bang', 0.01).rig.root; m.position.set(x, y + tall, z); m.rotation.y = this.cam.yaw; m.scaling.setAll(1 + Math.sin(this.time * 25) * 0.15); }
    else if (up && (e.elite || e.bag)) { const m = this.actor(e.id + 0.5, 'star', 0.01).rig.root; m.position.set(x, y + tall, z); m.rotation.y = this.time * 3; }
    if (up && e.ward) { const m = this.actor(e.id + 0.25, 'ward', 0.01).rig.root; m.position.set(x, y + 0.1, z); m.rotation.y = this.time * 2; }
    a.shadow.position.set(x, floorAt(w, x, z, y + 0.1) + 0.11, z);
    a.phase += dt * (2 + v * 1.4);
    const s = Math.sin(a.phase) * Math.min(0.8, v * 0.13), loose = e.state === 'flung' || e.state === 'held' || (e.state === 'down' && !e.ground);
    q.legL.rotation.x = s; q.legR.rotation.x = -s; q.armL.rotation.x = -s; q.armR.rotation.x = s - 0.2;
    q.armL.rotation.z = -0.12; q.armR.rotation.z = 0.12;
    body.rotation.x = 0; body.position.y = 0; body.rotation.y = 0;
    if (e.kind === 'barrier' && e.state !== 'stun') q.armL.rotation.x = -0.15;
    if (e.state === 'charge') { body.rotation.x = 0.7; q.armL.rotation.x = q.armR.rotation.x = 0.9; if (Math.random() < dt * 30) this.fx.puff('dust', x, y + 0.2, z, 0.4); }
    if (e.kind === 'drone' && e.state !== 'down') { for (const n of ['armL', 'armR', 'legL', 'legR']) q[n].rotation.set(0, this.time * 30, 0); body.rotation.x = Math.min(0.4, v * 0.04); }
    if (e.kind === 'collector' && up && e.state !== 'stun') { // legs trail behind, and the jets never stop
      q.legL.rotation.x = 0.35 + Math.sin(a.phase) * 0.1; q.legR.rotation.x = 0.6 - Math.sin(a.phase) * 0.1; if (e.state !== 'charge') body.rotation.x = Math.min(0.6, v * 0.03);
      if (Math.random() < dt * 45) this.fx.puff(Math.random() < 0.5 ? 'spark' : 'dust', x - Math.sin(e.facing) * 0.6, y + 0.4, z - Math.cos(e.facing) * 0.6, 0.34, -3);
    }
    if (e.state === 'windup' && e.kind !== 'drone') { const c = Math.min(1, e.t / 0.4); q.armR.rotation.x = -2.6 * c; if (e.kind === 'lieutenant') q.armL.rotation.x = -2.6 * c; body.rotation.x = -0.18 * c; body.rotation.y = 0.4 * c; }
    if (e.state === 'recover' && e.t < 0.25) { q.armR.rotation.x = -0.6; body.rotation.x = 0.3; }
    if (e.state === 'stun') { body.rotation.x = -0.3; q.armL.rotation.z = -0.9; q.armR.rotation.z = 0.9; q.head.rotation.z = Math.sin(this.time * 14) * 0.25; } else q.head.rotation.z = 0;
    if (loose) { body.rotation.x = -this.time * 9 % 6.28; q.armL.rotation.z = -1.6; q.armR.rotation.z = 1.6; }
    else if (e.state === 'down') { body.rotation.x = -1.5; body.position.y = 0.3; }
    const h = (e.hurt > 0 ? 1.18 : 1), gone = e.state === 'down' ? Math.max(0.01, Math.min(1, (1.6 - e.t) * 3)) : 1;
    const big = e.elite ? 1.15 : 1;
    root.scaling.set(h * gone * big, (2 - h) * gone * big, h * gone * big);
  }

  private things(w: World, k: number, dt: number) {
    for (const o of w.props) {
      if (o.y < -20 || this.far(o.x, o.z)) continue;
      const a = this.actor(o.id, o.burnt ? 'wreck' : o.kind === 'car' && o.color ? 'car' + o.color : o.kind, o.kind === 'car' ? 1.9 : 0.8);
      const x = lerp(o.px, o.x, k), y = lerp(o.py, o.y, k), z = lerp(o.pz, o.z, k);
      a.rig.root.position.set(x, y, z); a.rig.root.rotation.y = o.angle;
      a.rig.root.rotation.x = o.state === 'flying' ? o.angle * 0.7 : o.state === 'held' ? 0.1 : 0;
      if (o.kind === 'car') { const wail = o.alarm > 0 && o.state === 'rest' && Math.floor(this.time * 8) % 2 === 0; a.rig.root.position.y = y + (wail ? 0.08 : 0); if (wail && Math.random() < dt * 16) this.fx.puff('spark', x, y + 1.9, z, 0.3, 4); if (o.panic > 0 && Math.random() < dt * 24) this.fx.puff('dust', x, 0.3, z, 0.34, 3); if (o.hp === 1 && Math.random() < dt * 9) this.fx.puff('grit', x, y + 1.6, z, 0.36, 4); }
      if (o.burnt && Math.random() < dt * 3) this.fx.puff(Math.random() < 0.7 ? 'grit' : 'spark', x + Math.random() - 0.5, y + 1.3, z + Math.random() - 0.5, 0.3, 3);
      if (o.bounce && Math.random() < dt * 60) this.fx.puff('violet', x, y + 0.8, z, 0.5, 1);
      a.shadow.setEnabled(o.state !== 'held');
      if (o.state === 'flying') a.shadow.position.set(x, floorAt(w, x, z, y + 0.1) + 0.11, z); else a.shadow.position.set(x + 0.3, o.y + 0.11, z + 0.4);
    }
    for (const s of w.shots) {
      const a = this.actor(s.id, s.kind, 0.3), x = lerp(s.px, s.x, k), y = lerp(s.py, s.y, k), z = lerp(s.pz, s.z, k);
      a.rig.root.position.set(x, y, z);
      a.rig.root.rotation.y = s.kind === 'clamp' ? this.time * 12 : Math.atan2(s.vx, s.vz);
      if (s.kind === 'meteor') { this.fx.puff('spark', x, y + 1, z, 0.6, 3); a.shadow.scaling.set(2.6, 1, 2.6); }
      if (s.kind === 'plane') { a.rig.root.rotation.x = -Math.atan2(s.vy, Math.hypot(s.vx, s.vz)); if (Math.random() < dt * 30) this.fx.puff('violet', x, y, z, 0.12, 0); }
      a.shadow.position.set(x, 0.11, z);
    }
    for (const c of w.civs) {
      const a = this.actor(c.id, 'civ' + (c.id % 3), 0.6), q = a.rig.parts, dance = !c.safe && w.crimes.some((o) => o.id === c.crime && o.kind === 'party');
      if (!c.safe && w.crimes.some((o) => o.id === c.crime && o.kind === 'march')) { // marching, placard aloft
        const go = w.crimes.find((o) => o.id === c.crime)!, step = go.speed * 2.6 * this.time, bob = go.speed > 0.4 ? Math.abs(Math.sin(step + c.id)) * 0.16 : 0;
        a.rig.root.position.set(c.x, bob, c.z); a.rig.root.rotation.y = Math.PI / 2; a.shadow.position.set(c.x, 0.11, c.z); q.armR.rotation.x = q.armL.rotation.x = -2.5; q.legL.rotation.x = Math.sin(step + c.id) * Math.min(0.7, go.speed); q.legR.rotation.x = -q.legL.rotation.x;
        if (c.id % 3 !== 1) this.place(c.id + 0.5, 'placard' + (c.id % 3), c.x, bob, c.z, Math.PI / 2, 0.01);
        continue;
      }
      const hop = dance ? Math.abs(Math.sin(this.time * 6 + c.id)) * 0.45 : c.safe ? Math.abs(Math.sin(c.t * 8)) * 0.6 : 0;
      a.rig.root.position.set(c.x, c.y + hop, c.z); a.rig.root.rotation.y = Math.PI + (c.id % 3) * 0.5 + (c.safe ? 0 : dance ? this.time * 2.2 + c.id : Math.sin(c.t * 3) * 0.3);
      a.shadow.position.set(c.x, c.y + 0.11, c.z);
      q.armL.rotation.x = q.armR.rotation.x = c.safe ? -2.9 : -2.3 + Math.sin(c.t * 13) * 0.12;
    }
    this.docks(w, dt);
    this.foundry(w, dt);
    this.fair(w, dt);
    this.over(w, k, dt);
    for (const c of w.crimes) {
      if (c.kind === 'ship') this.ship(w, c, k, dt);
      if (c.kind === 'chase') this.burglar(w, c, k, dt);
      if (c.kind === 'heist' && c.waves && !c.wait && c.after <= 0 && Math.random() < dt * 26) this.fx.puff('spark', BANK.x + Math.random() - 0.5, 2.3 + Math.random() * 0.6, BANK.z - 1, 0.26, 4);
      if (c.kind === 'locks') for (const [i, o] of c.spots.entries()) this.place(c.id + 0.01 * (i + 1), o.done ? 'meterOff' : 'meter', o.x, o.y, o.z, i, 0.5);
      if (c.kind === 'roofs') for (const [i, o] of c.spots.entries()) if (!o.done && Math.random() < dt * 5) this.fx.puff('green', o.x + (i % 2) * 0.4, o.y + 2.6, o.z, 0.34, 5);
      if (c.kind === 'van' || c.kind === 'heist' || c.kind === 'tram' || c.kind === 'blimp') {
        const van = c.kind === 'van' || c.kind === 'heist';
        if (c.kind === 'blimp' && c.state === 'won' && c.after > 0.1) { if (c.after < 0.4) this.fx.burst('spark', c.x, c.y, c.z, 6, 16, 0.6); continue; }
        const a = this.actor(c.id, van ? 'van' : c.kind, c.kind === 'blimp' ? 3 : 0.01), x = lerp(c.px, c.x, k), z = lerp(c.pz, c.z, k), r = a.rig.root;
        const wob = c.hurt > 0 ? Math.sin(this.time * 70) * 0.07 : 0;
        r.position.set(x + wob, c.kind === 'blimp' ? c.y + Math.sin(this.time * 1.3) * 0.3 : van ? Math.abs(Math.sin(this.time * 17)) * 0.05 * Math.min(1, c.speed / 5) : 0, z + wob);
        a.shadow.position.set(x, 0.12, z);
        let d = (c.angle - r.rotation.y) % 6.2832; if (d > 3.1416) d -= 6.2832; if (d < -3.1416) d += 6.2832;
        r.rotation.y += a.phase ? d * Math.min(1, dt * 11) : d; a.phase = 1;
        if (a.rig.parts.prop) a.rig.parts.prop.rotation.z = this.time * 20;
        if (c.state === 'won' && van) a.rig.body.rotation.z = Math.min(0.32, c.after);
        if (c.wait || c.after > 0) continue;
        if (c.kind !== 'blimp' && c.speed > 4 && Math.random() < dt * 20) this.fx.puff(c.kind === 'tram' ? 'spark' : 'dust', x - Math.sin(c.angle) * (c.kind === 'tram' ? 6 : 2.6), 0.3, z - Math.cos(c.angle) * (c.kind === 'tram' ? 6 : 2.6) + Math.random() - 0.5, 0.3, 2);
        if (van && !(c.kind === 'heist' && c.waves) && Math.random() < dt * (c.kind === 'heist' ? 12 : 4)) this.fx.burst('coin', x, 2.8, z, 1, 6, 0.22);
        if (c.hp < c.max * 0.5 && c.kind !== 'tram' && Math.random() < dt * 14) this.fx.puff('grit', x, c.kind === 'blimp' ? c.y + 2 : 2, z, 0.5, 5);
      }
    }
  }

  /** The boxes swinging from the dock cranes, and a red ring under any that is about to come down. */
  private docks(w: World, dt: number) {
    w.cranes.forEach((c, i) => {
      const x = CRANES[i].x, up = c.state === 'hoist' ? T.crane.hoist - c.t : 0, warn = c.state === 'warn' || c.state === 'fall', seen = !this.far(x, c.z) && up < 1.6;
      this.rings[i].setEnabled(seen && warn); this.ropes[i].setEnabled(seen && c.state !== 'fall'); if (!seen) return;
      const f = floorAt(w, x, c.z, c.state === 'fall' ? c.y : 8, 1), y = c.y + (c.state === 'hoist' ? T.crane.y - c.y + up * 1.6 : 0), shake = c.state === 'warn' ? Math.sin(this.time * 55) * 0.12 : 0, r = this.place(-700 - i, 'cargo', x + shake, y, c.z, 0, 2);
      if (r) { this.actors.get(-700 - i)!.shadow.position.set(x, f + 0.11, c.z); r.root.rotation.z = c.state === 'hang' ? Math.sin(this.time * 1.1 + i) * 0.03 : 0; }
      if (c.state !== 'fall') this.ray(this.ropes[i], x, 14.2, c.z, x, y + 1.9, c.z, 0.12);
      if (warn) { const q = T.crane.r * (0.86 + Math.sin(this.time * 22) * 0.06); this.rings[i].position.set(x, f + 0.13, c.z); this.rings[i].scaling.set(q, 1, q); }
      if (c.state === 'warn' && Math.random() < dt * 30) this.fx.puff('spark', x, y + 1.6, c.z, 0.24, -3);
    });
  }

  /** The coin press and the troughs of metal, and the bank's vault while we are at it: they stand there whether or not there is a job on. */
  private foundry(w: World, dt: number) {
    const c = w.crimes.find((q) => q.kind === 'press' && !q.wait && q.after <= 0), t = c?.stall ?? 0, P = T.crimes.press, hot = c ? c.gauge / 100 : 0;
    // Up while the furnace is open, a shudder, then down in a blink and slowly back.
    const lift = !c ? 1 : t < P.open + P.warn ? Math.min(1, t * 2.2) : Math.max(0, 1 - (t - P.open - P.warn) * 14), shake = c && ramShaking(c) ? Math.sin(this.time * 60) * 0.09 : 0;
    this.place(-3000, 'ram', PRESS.x + shake, 1 + lift * 2.9, PRESS.front + 1.9, 0, 0.01);
    const door = this.place(-3001, 'furnace', PRESS.x, 1.4, PRESS.front + 0.1, 0, 0.01);
    if (door) door.root.scaling.y = c ? Math.max(0.02, lift * (1.5 + (c.hurt > 0 ? 0.5 : 0))) : 0.35;
    if (!this.far(PRESS.x, PRESS.front)) {
      if (Math.random() < dt * (c ? 8 + hot * 30 : 2)) this.fx.puff(hot > 0.6 ? 'grit' : 'dust', PRESS.x + (Math.random() < 0.5 ? -2.2 : 2.2), 11.4, PRESS.front + 3.7, 0.5 + hot * 0.5, 6);
      if (hot > 0.75 && Math.random() < dt * 24) this.fx.puff('spark', PRESS.x + (Math.random() - 0.5) * 7, 2 + Math.random() * 6, PRESS.front - 0.3, 0.4, 5);
    }
    for (const m of MOLTEN) { const x = m.x0 + Math.random() * (m.x1 - m.x0), z = m.z0 + Math.random() * (m.z1 - m.z0); if (!this.far(x, z) && Math.random() < dt * 4) this.fx.puff('spark', x, 0.2, z, 0.3, 4); }
    const h = w.crimes.find((q) => q.kind === 'heist' && !q.waves), v = this.place(-3002, h && h.gauge >= 100 ? 'vaultOff' : 'vault', BANK.x, 2.2, BANK.z - 0.4, Math.PI, 0.01);
    if (v) v.root.position.x += w.crimes.some((q) => q.kind === 'heist' && !q.wait && q.waves && q.after <= 0) ? Math.sin(this.time * 80) * 0.03 : 0;
  }

  /** Boardwalk rides, garden sprinklers, and what the two jobs there put on the ground. */
  private fair(w: World, dt: number) {
    RIDES.forEach((r, i) => { if (r.kind === 'cups') this.place(-3100 - i, 'cups', r.x, 0, r.z, this.time * 2.4, 0.01); });
    SPRINKLERS.forEach((q, i) => {
      if (!spraying(w, i) || this.far(q.x, q.z)) return;
      for (let n = dt * 150; n > 0; n--) if (Math.random() < n) { const a = this.time * 5 + (n % 2 ? 0 : Math.PI), r = Math.random() * T.sprinkler.r; this.fx.puff('water', q.x + Math.sin(a) * r, 0.6 + Math.sin((r / T.sprinkler.r) * 3.14) * 1.7, q.z + Math.cos(a) * r, 0.36, 2); }
    });
    for (const c of w.crimes) {
      if (c.kind !== 'wheel' && c.kind !== 'march') continue;
      c.spots.forEach((s, i) => {
        const id = c.id + 0.01 * (i + 1);
        if (s.hp === undefined) {
          if (s.done || c.state === 'lost') return;
          const at = seat(this.turned, i * 3), r = this.place(id, 'civ' + (i % 3), WHEEL.x - 1.2, at.y - 0.9, at.z, -Math.PI / 2, 0.01);
          if (r) r.parts.armL.rotation.x = r.parts.armR.rotation.x = -2.7 + Math.sin(this.time * 14 + i) * 0.35;
          if (Math.random() < dt * 9) this.fx.puff('green', WHEEL.x - 1.2, at.y + 1.6, at.z, 0.3, 3);
          return;
        }
        const wheel = c.kind === 'wheel', r = this.place(id, (wheel ? 'motor' : 'blockade') + (s.done ? 'Off' : ''), s.x, 0, s.z, wheel ? (s.x < WHEEL.x ? 1 : -1) * (Math.PI / 2) : 0, wheel ? 1.4 : 0.01);
        if (r && wheel && !s.done) r.root.scaling.setAll(1 + (c.hurt > 0 ? 0.05 : 0) + Math.sin(this.time * 30 + i) * 0.012);
        if (wheel && Math.random() < dt * (s.done ? 7 : 4)) this.fx.puff(s.done ? 'grit' : 'dust', s.x, 2.3, s.z, 0.45, 4);
      });
      if (c.kind === 'wheel' && c.gauge > 60 && c.after <= 0 && Math.random() < dt * c.gauge * 0.4) this.fx.puff('spark', WHEEL.x, WHEEL.y, WHEEL.z, 0.5, 6);
    }
  }

  /** Everything that moves on the mainland: lorries, trains, turntables, launch pads, guns and what its jobs are about. */
  private over(w: World, k: number, dt: number) {
    if (this.cam.x > -190 && w.area === 'port') return; // too far off to see
    const now = w.time - (1 - k) * T.dt;
    const run = w.crimes.find((q) => q.kind === 'runaway' && q.after <= 0);
    const list = timetable(now).concat(run ? runawayPieces(run).map((m) => ({ ...m, x: m.x - m.v * (1 - k) * T.dt })) : []);
    for (const m of list) {
      const loose = m.id >= 900, r = this.place(-4000 - m.id, m.kind === 'truck' ? 'lorry' : m.kind === 'engine' ? (loose ? 'engineHot' : 'engine') : 'wagon' + (m.id % 3), m.x, m.y, m.z, m.v > 0 ? Math.PI / 2 : -Math.PI / 2, 2.4);
      if (!r) continue;
      if (m.kind === 'engine' && Math.random() < dt * (loose ? 40 : 14)) this.fx.puff(loose && Math.random() < 0.4 ? 'spark' : 'dust', m.x + Math.sign(m.v) * 3, m.top + 1.2, m.z, 0.6, 6);
      if (loose && Math.random() < dt * 20) this.fx.puff('spark', m.x + Math.random() * 8 - 4, 0.3, m.z + (Math.random() < 0.5 ? -1.4 : 1.4), 0.3, 5);
    }
    TABLES.forEach((t, i) => this.place(-4900 - i, 'turntable', t.x, 0, t.z, tableAt(now, i).a, 0.01));
    LIFTS.forEach((l, i) => { const r = this.place(-4910 - i, 'lift', l.x, l.y, l.z, l.a, 0.01); if (r) r.parts.head.position.y = 0.55 + ((this.time * 1.6 + i * 0.3) % 1) * 0.9; });
    w.guns.forEach((g, i) => {
      const at = GUNS[i], ours = g.hp <= 0, r = this.place(-4930 - i, ours ? 'gunOurs' : 'gun', at.x, at.y, at.z, 0, 1.4); if (!r) return;
      const p = nearestHero(w, at), tx = g.aim >= 0 ? g.x : ours ? at.x + Math.sin(this.time * 0.6 + i) : p.x, tz = g.aim >= 0 ? g.z : ours ? at.z + Math.cos(this.time * 0.6 + i) : p.z;
      r.parts.head.rotation.y = Math.atan2(tx - at.x, tz - at.z); r.parts.head.position.z = g.aim > T.gun.warn - 0.15 ? -0.3 * Math.cos(r.parts.head.rotation.y) : 0;
      if (g.aim >= 0 && g.aim < 0.4) this.fx.streak(ours ? 'teal' : 'hot', g.x, g.y + g.aim * 60, g.z, 0, 0.6, 0.5);
      if (ours && Math.random() < dt * 4) this.fx.puff('teal', at.x, at.y + 2.6, at.z, 0.3, 4);
    });
    const robbed = w.crimes.find((c) => c.kind === 'breakin' && c.spots[3].done);
    this.place(-4950, robbed ? 'vaultOff' : 'vault', VAULT.x, 2.1, VAULT.z - 0.5, Math.PI, 0.01);
    for (const c of w.crimes) {
      const id = (i: number) => c.id + 0.01 * (i + 1), wob = c.hurt > 0 ? Math.sin(this.time * 70) * 0.08 : 0;
      if (c.kind === 'convoy') c.spots.forEach((s, i) => {
        if (s.done || c.state === 'lost') { if (s.done && c.after < 6) { this.place(id(i), 'convoyOff', s.x, 0, s.z, i * 1.3, 2); if (Math.random() < dt * 8) this.fx.puff(Math.random() < 0.6 ? 'grit' : 'spark', s.x, 2, s.z, 0.6, 5); } return; }
        const back = c.speed * (1 - k) * T.dt, a = truckAt(c, i).a, x = s.x - Math.sin(a) * back, z = s.z - Math.cos(a) * back, r = this.place(id(i), 'tollTruck', x + wob, Math.abs(Math.sin(this.time * 18 + i)) * 0.05 * Math.min(1, c.speed / 5), z, a, 2.2);
        if (r && c.speed > 3 && Math.random() < dt * 18) this.fx.puff('dust', x - Math.sin(a) * 3.4, 0.3, z - Math.cos(a) * 3.4, 0.5, 2);
        if (Math.random() < dt * 4) this.fx.burst('coin', x, 3.4, z, 1, 6, 0.22);
        if ((s.hp ?? 0) < T.crimes.convoy.hp * 0.5 && Math.random() < dt * 14) this.fx.puff('grit', x, 2.6, z, 0.5, 5);
      });
      if (c.kind === 'runaway' && c.after <= 0) for (const i of exposed(c)) { const s = c.spots[i], r = this.place(id(i), 'coupling', s.x - c.speed * (1 - k) * T.dt, s.y, s.z + wob, Math.PI / 2, 0.01); r?.root.scaling.setAll(1 + Math.sin(this.time * 9) * 0.12); if (Math.random() < dt * 20) this.fx.puff('spark', s.x, s.y + 0.6, s.z, 0.34, 6); }
      if (c.kind === 'breakin') c.spots.slice(0, 3).forEach((s, i) => { const r = this.place(id(i), s.done ? 'alarmOff' : 'alarm', s.x, s.y, s.z, 0, 0.7); if (r && !s.done) { r.parts.head.rotation.y = this.time * 7; if (Math.random() < dt * 6) this.fx.puff('hot', s.x, s.y + 2.9, s.z, 0.3, 4); } });
    }
  }

  private ship(w: World, c: World['crimes'][number], k: number, dt: number) {
    const z = lerp(c.pz, c.z, k), sunk = c.state === 'won' ? Math.max(0, c.after - 3) : 0, r = this.place(c.id, 'ship', c.x, -sunk * 1.6 + Math.sin(this.time * 1.1) * 0.04, z, Math.PI, 0.01);
    if (!r) return;
    r.root.rotation.z = sunk * 0.09;
    c.spots.forEach((s, i) => {
      const o = this.place(c.id + 0.01 * (i + 1), s.done ? 'boilerOff' : 'boiler', s.x, s.y - sunk * 1.6, s.z + z - c.z, Math.PI, 1.5), low = (s.hp ?? 0) < (c.max / c.spots.length) * 0.5;
      if (o && !s.done) o.root.scaling.setAll(1 + (c.hurt > 0 ? 0.05 : 0) + Math.sin(this.time * 14 + i) * 0.015);
      if (Math.random() < dt * (s.done ? 7 : low ? 12 : c.wait ? 2 : 5)) this.fx.puff(s.done || low ? 'grit' : 'dust', s.x, s.y + (s.done ? 1.3 : 3.8), s.z, 0.55, 5);
      if (s.done && Math.random() < dt * 4) this.fx.puff('spark', s.x, s.y + 1, s.z, 0.4, 5);
    });
    if (c.speed > 0.2) for (const x of [-4.6, 4.6]) if (Math.random() < dt * 16) this.fx.puff('water', c.x + x, 0.1, z - 12 + Math.random() * 24, 0.4, 3);
  }

  private burglar(w: World, c: World['crimes'][number], k: number, dt: number) {
    if (c.after > 0) return;
    const { root, body, parts: q } = this.actor(c.id, 'thief', 0.7).rig, a = this.actors.get(c.id)!, x = lerp(c.px, c.x, k), z = lerp(c.pz, c.z, k), f = floorAt(w, x, z, c.y + 0.4), air = c.y - f > 0.5, hurt = c.hurt > 0;
    const p = nearestHero(w, c), idle = c.wait || c.speed < 2; a.phase += dt * (3 + c.speed * 1.3);
    root.position.set(x, c.y, z); root.rotation.y = idle ? Math.atan2(p.x - x, p.z - z) : c.angle; a.shadow.position.set(x, f + 0.11, z); root.scaling.setAll(hurt ? 1.15 : 1);
    const s = Math.sin(a.phase) * (idle ? 0 : 1);
    q.legL.rotation.x = air ? -0.9 : s; q.legR.rotation.x = air ? 0.6 : -s; q.armL.rotation.x = air ? -2.4 : idle ? -2.7 + Math.sin(this.time * 9) * 0.4 : -s; q.armR.rotation.x = air ? -2.4 : s;
    q.armL.rotation.z = -0.15; q.armR.rotation.z = 0.15; body.rotation.x = hurt ? -0.4 : idle ? 0 : 0.35;
    const m = this.actor(c.id + 0.5, 'star', 0.01).rig.root; m.position.set(x, c.y + 3, z); m.rotation.y = this.time * 3;
    if (c.cd > 0) { if (Math.random() < dt * 50) this.fx.puff('grit', x, c.y + 1, z, 0.5, 2); } else if (!idle && Math.random() < dt * 8) this.fx.puff('coin', x, c.y + 1.4, z, 0.2, 3);
  }

  private far(x: number, z: number) { return Math.hypot(x - this.cam.x, z - this.cam.z) > HAZE.far; }
  /** A model that only needs to stand somewhere. */
  private place(id: number, kind: string, x: number, y: number, z: number, turn: number, shade: number): Rig | null {
    if (this.far(x, z)) return null;
    const a = this.actor(id, kind, shade);
    a.rig.root.position.set(x, y, z); a.rig.root.rotation.y = turn; a.shadow.position.set(x, y + 0.11, z);
    return a.rig;
  }

  /** Tokens, snacks, booths, carts, race hoops and burning ground. */
  private street(w: World, dt: number) {
    let n = 0;
    const d = this.tokenData, c = Math.cos(this.time * 3), s = Math.sin(this.time * 3);
    for (const p of w.pickups) {
      if (this.far(p.x, p.z)) continue;
      if (p.kind === 'snack') { this.place(p.id, 'snack', p.x, p.y + 0.2 + Math.sin(this.time * 3) * 0.12, p.z, this.time, 0.6); continue; }
      if (n >= 160 || (p.t < 3 && Math.floor(this.time * 12) % 2)) continue;
      const o = n++ * 16;
      d[o] = c; d[o + 1] = 0; d[o + 2] = -s; d[o + 3] = 0; d[o + 4] = 0; d[o + 5] = 1; d[o + 6] = 0; d[o + 7] = 0; d[o + 8] = s; d[o + 9] = 0; d[o + 10] = c; d[o + 11] = 0;
      d[o + 12] = p.x; d[o + 13] = p.y + 1 + Math.sin(this.time * 4 + p.id) * 0.12; d[o + 14] = p.z; d[o + 15] = 1;
    }
    this.tokens.setEnabled(n > 0); this.tokens.thinInstanceCount = n;
    if (n) this.tokens.thinInstanceBufferUpdated('matrix');
    OUTPOSTS.forEach((o, i) => { const r = this.place(-1000 - i, 'booth', o.x + 6.5, 0, o.z + 6.5, Math.PI, 1.9); if (r) r.parts.arm.rotation.z = lerp(r.parts.arm.rotation.z, w.outposts[i].done ? 1.35 : 0, Math.min(1, dt * 4)); });
    FIXTURES.forEach((f, i) => { this.place(-2000 - i, (f.kind === 'meter' ? 'toll' : f.kind) + (w.broken[i] ? 'Off' : ''), f.x, f.y, f.z, f.a, f.kind === 'billboard' ? 1.5 : 0.4); });
    SHOPS.forEach((o, i) => { this.place(-1100 - i, 'cart', o.x, 0, o.z + 1.6, Math.PI, 1.7); if (!this.far(o.x, o.z) && Math.random() < dt * 3) this.fx.puff('green', o.x + Math.random() * 3 - 1.5, 0.3, o.z - 0.5, 0.16, 3); });
    TRIALS.forEach((t, i) => {
      const live = w.trial?.i === i;
      if (!w.trial && !w.trialsDone[i] && w.phase === 'city') { const r = this.place(-1200 - i, 'hoopNext', t.x, 3, t.z, this.time, 0.01); r?.root.scaling.setAll(0.8); }
      if (live) for (const [n2, kind] of [[w.trial!.gate, 'hoop'], [w.trial!.gate + 1, 'hoopNext']] as const) {
        const g = t.gates[n2], from = t.gates[n2 - 1] ?? t; if (g) this.place(-1300 - n2, kind, g.x, g.y + 1.8, g.z, Math.atan2(g.x - from.x, g.z - from.z), 0.01);
      }
    });
    for (const z of w.zones) if (z.roam) for (let i = 0; i < 4; i++) { // a whirling column of fire
      const h = Math.random() * 6, a = this.time * 9 + h * 1.4 + i * 1.57, r = 0.7 + h * 0.5;
      this.fx.streak(i % 2 ? 'spark' : 'coin', z.x + Math.sin(a) * r, z.y + h, z.z + Math.cos(a) * r, a + 1.57, 1.8, 0.34);
    } else if (Math.random() < dt * 14) this.fx.puff('spark', z.x + (Math.random() - 0.5) * z.r * 1.6, z.y + 0.3, z.z + (Math.random() - 0.5) * z.r * 1.6, 0.5 * (1 - z.t / z.life) + 0.1, 4);
  }

  private drawBoss(w: World, k: number, dt: number) {
    const b = w.boss;
    let n = 0;
    this.fx.wave(b?.x ?? 0, b?.y ?? 0, b?.z ?? 0, b ? b.ring : -1);
    if (!b) { this.boss?.dispose(); this.boss = null; }
    else {
      if (!this.boss || this.bossFor !== b.id) { this.boss?.dispose(); this.boss = this.models.make(b.kind === 'toll' ? 'boss' : b.kind === 'chief' ? 'chief' : 'impounder'); this.bossFor = b.id; }
      if (b.kind === 'impound') n = this.crusher(w, k, dt);
      else if (b.kind === 'chief') n = this.tycoon(w, k, dt);
      else {
      const { root, body, parts: q } = this.boss, x = lerp(b.px, b.x, k), z = lerp(b.pz, b.z, k), t = this.time;
      const drop = b.state === 'intro' ? Math.max(0, 1.1 - b.t) * 45 : 0;
      this.bossSquash = lerp(this.bossSquash, b.hurt > 0 ? 0.05 : 0, Math.min(1, dt * 18));
      root.position.set(x + (b.state === 'stagger' ? Math.sin(t * 40) * 0.12 : 0), drop, z);
      root.scaling.set(1 + this.bossSquash, 1 - this.bossSquash, 1 + this.bossSquash);
      const crouch = b.state === 'stompWarn' ? Math.min(1, b.t / 0.5) * 1.1 : b.state === 'stagger' ? 0.8 : 0;
      body.position.y = -crouch * 0.6 + Math.sin(t * 2) * 0.08;
      body.rotation.x = b.state === 'dead' ? Math.min(1.35, b.t * b.t * 0.6) : b.state === 'stagger' ? 0.16 : 0;
      if (b.state === 'dead' && b.t < 3 && Math.random() < dt * 18) this.fx.burst('spark', x + Math.random() * 8 - 4, 1 + Math.random() * 7, z + Math.random() * 8 - 4, 8, 11, 0.4);
      const near = nearestHero(w, b); q.torso.rotation.y = Math.atan2(near.x - x, near.z - z);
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
    }
    for (const g of w.guns) if (g.aim >= 0 && g.hp > 0 && n < this.marker.length) { const m = this.marker[n++], r = T.gun.r * (1 - 0.25 * Math.max(0, g.aim / T.gun.warn)); m.setEnabled(true); m.position.set(g.x, g.y + 0.13, g.z); m.scaling.set(r, 1, r); }
    for (; n < this.marker.length; n++) this.marker[n].setEnabled(false);
  }

  /** The Impounder. Returns how many ground warnings it used. */
  private crusher(w: World, k: number, dt: number): number {
    const b = w.boss!, { root, body, parts: q } = this.boss!, x = lerp(b.px, b.x, k), z = lerp(b.pz, b.z, k), t = this.time, down = b.state === 'down' || b.state === 'dead';
    let n = 0;
    const warn = (mx: number, mz: number, r: number) => { if (n < this.marker.length) { const m = this.marker[n++]; m.setEnabled(true); m.position.set(mx, 0.13, mz); m.scaling.set(r, 1, r); } };
    this.bossSquash = lerp(this.bossSquash, b.hurt > 0 ? 0.05 : 0, Math.min(1, dt * 18));
    root.position.set(x + (b.state === 'stagger' || b.state === 'rushWarn' ? Math.sin(t * 45) * 0.12 : 0), b.state === 'intro' ? Math.max(0, 1.1 - b.t) * 45 : 0, z); root.rotation.y = b.angle;
    root.scaling.set(1 + this.bossSquash, 1 - this.bossSquash, 1 + this.bossSquash);
    const walk = b.state === 'walk' || b.state === 'rush', pace = b.state === 'rush' ? 22 : 7;
    body.position.y = lerp(body.position.y, down ? -2.1 : b.state === 'rushWarn' ? -0.7 : 0, Math.min(1, dt * 9)) + (walk ? Math.abs(Math.sin(t * pace)) * 0.02 : 0);
    body.rotation.x = b.state === 'dead' ? Math.min(0.5, b.t * 0.3) : b.state === 'rush' ? 0.12 : b.state === 'rushWarn' ? -0.14 : 0; body.rotation.z = b.state === 'dead' ? Math.min(0.35, b.t * 0.2) : 0;
    const open = isOpenCore(b);
    q.core.setEnabled(open); q.core.scaling.setAll(1.05 + Math.sin(t * 11) * 0.09);
    q.jaw.rotation.x = lerp(q.jaw.rotation.x, down ? 0.9 : b.state === 'coins' ? 0.55 : Math.sin(t * 3) * 0.05, Math.min(1, dt * 10));
    q.mast.rotation.y = b.state === 'pull' ? t * 9 : t * 0.4; q.mast.scaling.setAll(b.state === 'pull' ? 1.15 + Math.sin(t * 20) * 0.06 : 1);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, m = q['leg' + i], step2 = walk ? Math.max(0, Math.sin(t * pace + (i % 2) * 3.14)) : 0; // legs hang off the body, so undo its bobbing
      m.setEnabled(b.tanks[i] > 0); m.position.set(Math.sin(a) * T.impounder.legR, 1.7 + step2 * 0.7 - body.position.y, Math.cos(a) * T.impounder.legR); m.rotation.set(0, a, 0);
      if (b.tanks[i] > 0 && b.tanks[i] < b.tankMax * 0.5 && Math.random() < dt * 9) { const s = weakSpot(b, i); this.fx.puff('spark', s.x, 2, s.z, 0.3, 4); }
    }
    if (open && b.state !== 'dead' && Math.random() < dt * 18) this.fx.puff('spark', x + Math.sin(b.angle) * 3, 3, z + Math.cos(b.angle) * 3, 0.4, 6);
    if (b.state === 'dead' && b.t < 3 && Math.random() < dt * 18) this.fx.burst('spark', x + Math.random() * 8 - 4, 1 + Math.random() * 6, z + Math.random() * 8 - 4, 8, 11, 0.4);
    if (b.state === 'rush' && Math.random() < dt * 50) this.fx.puff('dust', x - b.dx * 3 + Math.random() * 4 - 2, 0.4, z - b.dz * 3 + Math.random() * 4 - 2, 0.6, 3);
    if (b.state === 'rushWarn') for (let i = 0; i < 6; i++) warn(b.x + b.dx * i * 3.2, b.z + b.dz * i * 3.2, 3.6);
    if (b.state === 'pull') {
      warn(x, z, T.impounder.r + 2.6);
      for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28, r = 6 + Math.random() * (T.impounder.pullR - 6); this.fx.streak('hot', x + Math.sin(a) * r, 0.6 + Math.random() * 3, z + Math.cos(a) * r, a, 2.4, 0.12); }
    }
    for (const c of b.coins) { warn(c.x, c.z, T.impounder.spitR * (c.t < 0.5 ? 1 : 0.8)); if (c.t < 0.5 && Math.random() < dt * 60) this.fx.streak('grit', c.x, c.t * 34, c.z, 0, 1.6, 1.4); }
    if (b.ring >= 0) for (let i = 0; i < 3; i++) { const o = Math.random() * 6.28; this.fx.puff('grit', x + Math.sin(o) * b.ring, 0.3, z + Math.cos(o) * b.ring, 0.5, 5); }
    return n;
  }

  /** The Chief Collector: walks, jets from floor to floor, and stops to count. Returns how many ground warnings it used. */
  private tycoon(w: World, k: number, dt: number): number {
    const b = w.boss!, { root, body, parts: q } = this.boss!, H = T.chief, x = lerp(b.px, b.x, k), z = lerp(b.pz, b.z, k), t = this.time, y = lerp(b.py, b.y, k) + (b.state === 'intro' ? Math.max(0, 1.1 - b.t) * 45 : 0), ease = Math.min(1, dt * 12);
    let n = 0;
    const warn = (mx: number, my: number, mz: number, r: number) => { if (n < this.marker.length) { const m = this.marker[n++]; m.setEnabled(true); m.position.set(mx, my + 0.13, mz); m.scaling.set(r, 1, r); } };
    this.bossSquash = lerp(this.bossSquash, b.hurt > 0 ? 0.05 : 0, Math.min(1, dt * 18));
    root.position.set(x + (b.state === 'rushWarn' ? Math.sin(t * 45) * 0.1 : 0), y, z); root.rotation.y = b.angle; root.scaling.set(1 + this.bossSquash, 1 - this.bossSquash, 1 + this.bossSquash);
    const walk = b.state === 'walk', up = b.state === 'leap' || b.state === 'rush', rest = b.state === 'down', s = walk ? Math.sin(t * 7) * 0.45 : 0;
    const pose = { lean: b.state === 'dead' ? -1.45 : up ? 0.75 : rest ? 0.4 : b.state === 'rushWarn' ? -0.25 : 0, l: -s, r: s };
    if (b.state === 'coins') pose.l = pose.r = -2.7 + Math.sin(t * 16) * 0.3;
    if (b.state === 'stompWarn') pose.l = pose.r = -2.9; if (up) pose.l = pose.r = 0.8; if (rest) { pose.l = -1.2 + Math.sin(t * 15) * 0.2; pose.r = -1.2 - Math.sin(t * 15) * 0.2; }
    body.rotation.x = lerp(body.rotation.x, pose.lean, ease); body.position.y = lerp(body.position.y, rest ? -0.8 : b.state === 'stompWarn' ? 1.6 : b.state === 'dead' ? 0.8 : 0, ease);
    q.armL.rotation.x = lerp(q.armL.rotation.x, pose.l, ease); q.armR.rotation.x = lerp(q.armR.rotation.x, pose.r, ease); q.armL.rotation.z = -0.15; q.armR.rotation.z = 0.15;
    q.legL.rotation.x = up ? 0.4 : rest ? -0.8 : s; q.legR.rotation.x = up ? 0.6 : rest ? -0.8 : -s; q.head.rotation.x = rest ? 0.35 : 0;
    if (up) for (let i = 0; i < 2; i++) if (Math.random() < dt * 60) this.fx.puff(i ? 'dust' : 'spark', x - Math.sin(b.angle) * 1.6 + Math.random() - 0.5, y + 1.6, z - Math.cos(b.angle) * 1.6 + Math.random() - 0.5, 0.7, -4);
    if (rest) { if (Math.random() < dt * 22) this.fx.puff('coin', x + Math.random() * 3 - 1.5, y + 3 + Math.random() * 3, z + Math.random() * 3 - 1.5, 0.3, 4); if (Math.floor(t * 4) % 2) warn(x, y, z, 3.4); }
    if (b.state === 'dead' && b.t < 3 && Math.random() < dt * 18) this.fx.burst('coin', x + Math.random() * 6 - 3, y + 1 + Math.random() * 4, z + Math.random() * 6 - 3, 8, 12, 0.4);
    if (b.state === 'rushWarn') for (let i = 0; i < 6; i++) warn(b.x + b.dx * i * 3.4, y, b.z + b.dz * i * 3.4, 2.7);
    if (b.state === 'stompWarn') warn(x, y, z, 3 + b.t * 3);
    if (b.state === 'leap' && b.rise < STANDS.length) warn(STANDS[b.rise].x, STANDS[b.rise].y, STANDS[b.rise].z, 5);
    for (const c of b.coins) { warn(c.x, c.y ?? 0, c.z, H.coinR * (c.t < 0.5 ? 1 : 0.8)); if (c.t < 0.45 && Math.random() < dt * 60) this.fx.streak('coin', c.x, (c.y ?? 0) + c.t * 40, c.z, 0, 0.5, 0.5); }
    if (b.ring >= 0) for (let i = 0; i < 3; i++) { const o = Math.random() * 6.28; this.fx.puff('grit', x + Math.sin(o) * b.ring, y + 0.3, z + Math.cos(o) * b.ring, 0.5, 5); }
    return n;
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
    m.setEnabled(left > 1.2 || b.kind === 'hammer' || b.kind === 'square' || b.kind === 'crane' || (b.kind === 'compass' && left > 0.4) || Math.floor(this.time * 14) % 2 === 0);
    if (b.kind === 'square') { m.position.y = b.y + 1.3; m.rotation.y = b.angle - 1.7 + Math.min(1, b.t / 0.3) * 3; m.scaling.setAll(s); }
    if (b.kind === 'compass') m.rotation.y = this.time * 9;
    if (b.kind === 'crane') { const down = b.t > 0.62; m.scaling.set(s, s * (down ? 0.34 : Math.max(0.05, grow)), s); }
    if (b.kind === 'hammer') {
      const k = Math.min(1, b.t / T.glove.hammerDelay);
      m.scaling.setAll(b.scale);
      // Swing down around the end of the handle.
      m.position.set(b.x - Math.sin(b.angle) * 0, b.y + 2 * b.scale + (1 - k * k) * 8, b.z);
      m.rotation.x = -(1 - k * k) * 1.1;
    }
  }

  /** The crowd: the simulation decides how they feel, this only acts it out. */
  private folk(w: World, k: number, dt: number) {
    let n = 0;
    for (const f of w.folk) {
      if (f.y < -20 || ++n > this.crowd || this.far(f.x, f.z)) continue;
      const a = this.actor(f.id, 'civ' + f.look, 0.6), { root, body, parts: q } = a.rig, x = lerp(f.px, f.x, k), y = lerp(f.py, f.y, k), z = lerp(f.pz, f.z, k), t = this.time * 1 + f.id;
      root.position.set(x, y + 0.05, z); root.rotation.y = f.facing; a.shadow.position.set(x, floorAt(w, x, z, y + 0.1) + 0.11, z);
      if (f.mood === 'flung') { // head over heels, then flat on their back
        const up = y > 0.35 && f.vy !== 0; body.rotation.x = up ? -this.time * 13 : -1.5; body.position.y = up ? 0.7 : 0.25; q.armL.rotation.x = q.armR.rotation.x = -2.6 + Math.sin(t * 25) * 0.6; q.armL.rotation.z = -0.8; q.armR.rotation.z = 0.8; q.legL.rotation.x = Math.sin(t * 22) * 0.8; q.legR.rotation.x = -q.legL.rotation.x; continue;
      }
      body.position.y = 0;
      const run = f.mood === 'flee', s = Math.sin(t * (run ? 19 : 5.2)) * (run ? 1 : f.mood === 'stroll' ? 0.5 : 0);
      q.legL.rotation.x = s; q.legR.rotation.x = -s; body.rotation.x = run ? 0.25 : f.mood === 'gawp' ? -0.25 : 0; body.rotation.y = 0;
      let l = -s, r = s;
      if (run) { l = -2.8 + Math.sin(t * 23) * 0.3; r = -2.8 - Math.sin(t * 23) * 0.3; }
      if (f.mood === 'cheer') { l = -2.9; r = -2.9 + Math.sin(t * 16) * 0.4; }
      if (f.mood === 'film') { l = 0; r = -1.55; if (Math.random() < dt * 0.5) this.fx.puff('water', x + Math.sin(f.facing) * 0.8, y + 1.5, z + Math.cos(f.facing) * 0.8, 0.34, 0); }
      if (f.mood === 'angry') { l = 0; r = -2.7 + Math.sin(t * 20) * 0.5; }
      if (f.mood === 'gawp') { l = r = -0.7; q.armL.rotation.z = -0.9; q.armR.rotation.z = 0.9; } else { q.armL.rotation.z = -0.08; q.armR.rotation.z = 0.08; }
      q.armL.rotation.x = l; q.armR.rotation.x = r;
      if (f.mood === 'cheer' && f.id % 2 && standing(w, x, z) === 'loved') { const m = this.actor(f.id + 0.5, 'sign' + w.players[f.id % w.players.length].hero, 0.01).rig.root; m.position.set(x, y + 1.9 + Math.sin(t * 9) * 0.1, z); m.rotation.y = f.facing; m.rotation.z = Math.sin(t * 7) * 0.2; }
    }
  }

  /** Point one of the pooled light beams from one place to another. */
  private ray(m: Mesh, x: number, y: number, z: number, tx: number, ty: number, tz: number, wide: number) {
    const dx = tx - x, dy = ty - y, dz = tz - z, flat = Math.hypot(dx, dz);
    m.setEnabled(true); m.position.set(x, y, z); m.rotation.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0); m.scaling.set(wide, wide, Math.max(0.1, Math.hypot(flat, dy)));
  }
  private beams(w: World, dt: number) {
    let n = 0;
    for (const p of w.players) if (p.beam && p.hero === 'plumbline' && p.rider < 0) {
      const rig = this.actors.get(p.id)?.rig.root.position; if (!rig) continue;
      const s = Math.sin(p.facing), c = Math.cos(p.facing), sx = rig.x + c * 0.45 + s * 0.2, sy = rig.y + 1.75, sz = rig.z - s * 0.45 + c * 0.2, far = Math.hypot(p.bx - sx, p.by - sy, p.bz - sz) || 1, arm = Math.min(1, 0.9 / far),
        x = sx + (p.bx - sx) * arm, y = sy + (p.by - sy) * arm, z = sz + (p.bz - sz) * arm, wide = (0.2 + lv(w, 'bold') * 0.07) * (0.85 + Math.sin(this.time * 60) * 0.15);
      this.ray(this.rays[n * 2], x, y, z, p.bx, p.by, p.bz, wide * 2.1); this.ray(this.rays[n * 2 + 1], x, y, z, p.bx, p.by, p.bz, wide * 0.8); n++;
      if (Math.random() < dt * 50) this.fx.burst('violet', p.bx, p.by, p.bz, 2, 8, 0.24, 10, 0.4);
    }
    for (const b of this.bends) if ((b.t -= dt) > 0 && n * 2 + 1 < this.rays.length) { this.ray(this.rays[n * 2], b.x, b.y, b.z, b.tx, b.ty, b.tz, 0.3); this.ray(this.rays[n * 2 + 1], b.x, b.y, b.z, b.tx, b.ty, b.tz, 0.12); n++; }
    this.bends = this.bends.filter((b) => b.t > 0);
    for (let i = n * 2; i < this.rays.length; i++) this.rays[i].setEnabled(false);
  }

  /** Where each winch is pointing, the ropes just fired, and live traffic cones. */
  private hazards(w: World, dt: number) {
    let a = 0, b = 5;
    for (const e of w.enemies) if (e.kind === 'collector' && e.state === 'windup' && a < 5) { const far = T.collector.dive * T.collector.time, sure = e.t > T.collector.lock * warning(w); this.ray(this.wires[a++], e.x, e.y + 1, e.z, e.x + e.dx * far, e.y + 1 + e.dy * far, e.z + e.dz * far, sure ? 0.24 : 0.07); }
    for (const e of w.enemies) if (e.kind === 'repo' && e.state === 'windup' && a < 5) { const far = Math.min(26, T.enemies.repo.range + 4), y = e.y + 1.4, sure = e.t > 0.6 * warning(w); this.ray(this.wires[a++], e.x, y, e.z, e.x + e.dx * far, y + e.dy * far, e.z + e.dz * far, sure ? 0.2 : 0.07); }
    for (const s of this.snaps) if ((s.t -= dt) > 0 && b < 8) this.ray(this.wires[b++], s.x, s.y, s.z, s.tx, s.ty, s.tz, 0.09);
    this.snaps = this.snaps.filter((s) => s.t > 0);
    for (let i = 0; i < 8; i++) if (i < 5 ? i >= a : i >= b) this.wires[i].setEnabled(false);
    for (const m of w.mines) { const r = this.place(m.id, 'mine', m.x, 0, m.z, 0, 0.6); if (r) { const hot = m.fuse >= 0; r.root.scaling.setAll(hot ? 1.15 + Math.sin(this.time * 50) * 0.15 : Math.min(1, m.t * 4)); if (hot && Math.random() < dt * 40) this.fx.puff('spark', m.x, 1.3, m.z, 0.3, 5); } }
  }

  /** Runaway trucks with the lane they are about to take, the party circle and the ticking parcel. */
  private happenings(w: World, k: number, dt: number) {
    const t = w.trucks[0];
    this.lane.setEnabled(!!t);
    for (const q of w.trucks) {
      const r = this.place(q.id, 'truck', lerp(q.px, q.x, k), 0, lerp(q.pz, q.z, k), Math.atan2(q.dx, q.dz), 2);
      if (r) r.root.position.y = Math.abs(Math.sin(this.time * 24)) * 0.07;
      if (Math.random() < dt * 30) this.fx.puff('dust', q.x - q.dx * 3, 0.4, q.z - q.dz * 3, 0.5, 3);
    }
    if (t) { const left = Math.max(0.1, (t.end - Math.max(t.t, T.surprise.truckWarn)) * T.surprise.truckSpeed); this.lane.position.set(t.x + (t.dx * left) / 2, 0.14, t.z + (t.dz * left) / 2); this.lane.rotation.y = Math.atan2(t.dx, t.dz); this.lane.scaling.set(4.4, 1, left); }
    const party = w.crimes.find((c) => c.kind === 'party' && c.after <= 0);
    this.floor.setEnabled(!!party);
    if (party) {
      this.floor.position.set(party.x, 0.12, party.z); this.floor.scaling.set(5.5, 1, 5.5);
      for (const tint of ['coin', 'teal', 'hot', 'green'] as const) if (Math.random() < dt * 5) this.fx.puff(tint, party.x + Math.random() * 9 - 4.5, 0.5, party.z + Math.random() * 9 - 4.5, 0.2, 6);
    }
    for (const c of w.crimes) if (c.kind === 'parcel' && c.after <= 0) {
      const r = this.place(c.id, 'parcel', c.x, c.y + (c.carrier >= 0 ? 2.75 : 0), c.z, this.time * 0.6, 0.8), late = 1 - c.t / Math.max(1, c.limit);
      if (r) r.root.scaling.setAll((c.carrier >= 0 ? 0.5 : 1) + Math.max(0, Math.sin(this.time * (6 + (1 - late) * 22))) * 0.12);
      if (!c.wait) this.place(c.id + 0.5, 'hoop', c.spots[0].x, 2.4, c.spots[0].z, this.time, 0.01);
    }
  }
}
