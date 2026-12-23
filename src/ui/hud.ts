import { T } from '../config/tuning';
import type { Device, Input } from '../input/input';
import type { View } from '../render/view';
import { BOUNDS, CITY, districtAt, DISTRICT_NAMES, GLOVE_SPOTS, isWater, OUTPOSTS, ROADS_X, ROADS_Z, SHOPS, TRIALS } from '../sim/city';
import { styleRank } from '../sim/combat';
import { shopPrice } from '../sim/street';
import { type BaseHero, BLUEPRINTS, type CrimeKind, type GameEvent, HEROES, type Reward, type Tag, TOOLS, type Twist, type World } from '../sim/types';
import { byId, lv, partners } from '../sim/upgrades';
import { maxHeat, save, toNext } from '../meta';

const NAMES = { quickstep: 'Quickstep', tonnage: 'Tonnage', plumbline: 'Plumbline', freight: 'Freight Train' };
const JOBS: Record<CrimeKind, [string, string]> = {
  van: ['Smash-and-grab', 'Stop the getaway van'], shakedown: ['Shakedown', 'Clear the Levy off those citizens'], tram: ['Runaway tram', 'Get in front and push it back'],
  locks: ['Time locks', 'Smash every rigged meter'], roofs: ['Stranded', 'Reach everyone on the rooftops'], blimp: ['Clamp drop', 'Bring down the airship'],
  party: ['Street party', 'Keep the Levy out of the circle'], parcel: ['Ticking parcel', 'Grab it and get it out to sea'], duel: ['Lieutenant', 'Beat them one on one'],
};
const LTS = ['Big Fine', 'Lady Late Fee', 'The Adjuster'];
const MOVES: Record<Tag, string> = { dash: 'dashes', air: 'air strikes', slip: 'Slipstream', throw: 'throws', punch: 'punches', slam: 'Drop Load', charge: 'tackles', beam: 'your beam', tool: 'drafted tools', draft: 'glove drafts', counter: 'counters', ram: 'rams', burn: 'fire', env: 'accidents' };
const SURPRISES: Record<string, [string, string]> = { blackout: ['Blackout!', 'They cannot see you. Hit harder'], rivals: ['The Tow Crew!', 'A rival gang wants this street'], truck: ['Runaway truck!', 'Get off the red line'], spill: ['Look up!', 'A crane just dropped its cargo'] };
const TOOL_NAMES = { square: 'Set Square', compass: 'Compass', crane: 'Crane' };
const TWISTS: Record<Twist, string> = { '': '', rush: 'Rush job: less time', drones: 'Drones overhead', volatile: 'Volatile: crooks explode' };
const PAYS: Record<Reward, string> = { hero: 'Hero upgrade', glove: 'Glove upgrade', tokens: 'Tokens', merge: 'Full Merge meter' };
const RANKS = ['', 'Brisk', 'Bold', 'Blazing', 'Headline'];
const KINDS = { quickstep: 'Quickstep', tonnage: 'Tonnage', plumbline: 'Plumbline', any: 'Any hero', glove: 'Drafting Glove', merge: 'Freight Train' };
const S = 2.4; // map pixels per metre
const el = <E extends HTMLElement = HTMLElement>(html: string): E => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as E; };

const KEY_ROWS = `
<tr><th></th><th>Keyboard and mouse</th><th>Gamepad</th></tr>
<tr><td>Move</td><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Left stick</td></tr>
<tr><td>Attack, grab, throw</td><td>Left click or <kbd>J</kbd></td><td>X</td></tr>
<tr><td>Special move</td><td>Right click or <kbd>K</kbd></td><td>Y</td></tr>
<tr><td>Jump, fly up / fly down</td><td><kbd>Space</kbd> / <kbd>C</kbd></td><td>A / Left bumper</td></tr>
<tr><td>Dodge. At the last moment it slows time</td><td><kbd>Shift</kbd></td><td>B</td></tr>
<tr><td>Look around</td><td>Mouse or arrow keys</td><td>Right stick</td></tr>
<tr><td>Merge when the meter is full</td><td><kbd>E</kbd></td><td>Right bumper</td></tr>
<tr><td>Draft a blueprint / pick one</td><td><kbd>F</kbd> / <kbd>1</kbd> to <kbd>6</kbd>, wheel</td><td>Right / left trigger</td></tr>`;

export class Hud {
  readonly root = document.getElementById('ui')!;
  private hud: HTMLElement; private q: Record<string, HTMLElement> = {};
  private map: CanvasRenderingContext2D; private mapBase: HTMLCanvasElement;
  private kit: HTMLButtonElement[]; private arrows: HTMLElement[]; private pows: HTMLElement[] = [];
  private screen: HTMLElement | null = null; private tipT = 0; private tipsSeen = new Set<string>(); private lastText = new Map<HTMLElement, string>();
  onMute: () => boolean = () => false; onPause: () => void = () => {}; onPicked: () => void = () => {};
  private cards: HTMLElement | null = null; private zone = ''; private rank = 0;

  constructor(private input: Input, private view: View) {
    this.hud = el(`<div class="hud" hidden>
      <div class="hero panel" data-q="hero"><div class="name disp"><span data-q="name"></span><small data-q="special"></small></div>
        <div class="bar"><i data-q="hp"></i><span>HEALTH</span></div><div class="bar merge"><i data-q="merge"></i><span data-q="mergeL">MERGE</span></div>
        <div class="bar pen" data-q="penBar" hidden><i data-q="pen"></i><span data-q="penL">PEN</span></div>
        <div class="bar ink" data-q="inkBar" hidden><i data-q="ink"></i><span data-q="inkL">INK</span></div></div>
      <div class="job panel" data-q="job" hidden><div class="t disp" data-q="jobT"></div><div class="d" data-q="jobD"></div><div class="bar"><i data-q="jobB"></i></div>
        <div class="foe" data-q="foe" hidden><b data-q="foeT"></b><div class="bar"><i data-q="foeB"></i></div></div></div>
      <div class="score"><div class="n disp" data-q="score">0</div><div class="c disp" data-q="combo"></div><div class="s" data-q="solved"></div></div>
      <div class="style disp" data-q="style" hidden><span data-q="styleT"></span><div class="bar"><i data-q="styleB"></i></div></div>
      <div class="lines" data-q="lines"></div><div class="slow" data-q="slow"></div><div class="place disp" data-q="place"></div>
      <button class="round mute" data-q="mute" aria-label="Sound on or off">♪</button><button class="round pausebtn" data-q="pause" aria-label="Pause">II</button>
      <canvas class="map" width="304" height="304" data-q="map"></canvas>
      <div class="cross" data-q="cross" hidden><i></i><i></i><i></i><i></i></div>
      <div class="tip panel" data-q="tip" hidden></div>
      <div class="touch" data-q="touch"><div class="zone" data-q="zone"></div><div class="zone look" data-q="look"></div><div class="stick" data-q="stick" style="left:92px;top:calc(100% - 88px)"><i></i></div>
        <button class="pad big" data-btn="Attack" style="right:22px;bottom:20px" data-q="tAttack">Hit</button>
        <button class="pad" data-btn="Special" style="right:120px;bottom:16px" data-q="tSpecial">Slip</button>
        <button class="pad" data-btn="Jump" style="right:104px;bottom:88px">Jump</button>
        <button class="pad" data-btn="Dodge" style="right:22px;bottom:118px">Dodge</button>
        <button class="pad" data-btn="Down" style="right:174px;bottom:82px" data-q="tDown">Down</button>
        <button class="pad" data-btn="Merge" style="right:92px;bottom:158px" data-q="tMerge">Merge</button>
        <button class="pad" data-btn="Glove" style="right:190px;bottom:10px" data-q="tGlove">Draft</button></div>
      <div class="kit" data-q="kit" hidden></div></div>`);
    this.root.append(this.hud, el('<div class="screen turn"><div class="disp">Turn your phone sideways to play</div></div>'));
    for (const n of this.hud.querySelectorAll<HTMLElement>('[data-q]')) this.q[n.dataset.q!] = n;
    this.kit = BLUEPRINTS.map((b, i) => {
      const n = el<HTMLButtonElement>(`<button aria-label="${b}"><b>${({ planes: '➤', hammer: '◼', cannon: '◉', wall: '▬', ramp: '◢', spring: '⌁' } as Record<string, string>)[b]}</b><span class="disp">${b}</span></button>`);
      n.addEventListener('pointerdown', (e) => { e.stopPropagation(); input.select(i); });
      this.q.kit.append(n);
      return n;
    });
    this.arrows = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const n = el('<div class="mark" hidden><i></i><span></span></div>'); this.hud.append(n); return n; });
    this.q.mute.addEventListener('click', () => { this.q.mute.style.opacity = this.onMute() ? '.45' : '1'; this.q.mute.blur(); });
    this.q.pause.addEventListener('click', () => { this.q.pause.blur(); this.onPause(); });
    input.bindTouch(this.q.zone, this.q.look, this.q.stick, this.q.stick.firstElementChild as HTMLElement, this.hud.querySelectorAll<HTMLElement>('.pad'));
    const dev = (d: Device) => document.body.classList.toggle('is-touch', d === 'touch');
    input.onDevice = dev; dev(input.device);

    this.map = (this.q.map as HTMLCanvasElement).getContext('2d')!;
    this.mapBase = document.createElement('canvas'); this.mapBase.width = Math.ceil((BOUNDS.x1 - BOUNDS.x0) * S); this.mapBase.height = Math.ceil((BOUNDS.z1 - BOUNDS.z0) * S);
    const c = this.mapBase.getContext('2d')!, W = this.mapBase.width, H = this.mapBase.height;
    for (let x = 0; x < W; x += 4) for (let y = 0; y < H; y += 4) { c.fillStyle = isWater(BOUNDS.x0 + (x + 2) / S, BOUNDS.z1 - (y + 2) / S) ? '#3aa3b5' : '#e9dcbd'; c.fillRect(x, y, 4, 4); }
    c.fillStyle = '#9a9aa6';
    for (const x of ROADS_X) for (let z = -70; z < 152; z += 2) if (!CITY.some((q) => q.kind === 'dome' && Math.abs(x) < 20 && z > 76 && z < 146)) c.fillRect((x - 4.5 - BOUNDS.x0) * S, (BOUNDS.z1 - z - 2) * S, 9 * S, 2 * S);
    for (const z of ROADS_Z) c.fillRect((-168 - BOUNDS.x0) * S, (BOUNDS.z1 - z - 4.5) * S, 293 * S, 9 * S);
    c.fillStyle = '#9cc67a'; c.fillRect((-46 - BOUNDS.x0) * S, (BOUNDS.z1 - 145) * S, 92 * S, 68 * S);
    for (const q of CITY) { c.fillStyle = q.kind === 'deck' ? '#c9ccd6' : q.kind === 'hedge' ? '#5d9a48' : '#b49a78'; c.fillRect((q.x0 - BOUNDS.x0) * S, (BOUNDS.z1 - q.z1) * S, (q.x1 - q.x0) * S, (q.z1 - q.z0) * S); }
  }

  private text(k: string, s: string) { const n = this.q[k]; if (this.lastText.get(n) !== s) { n.textContent = s; this.lastText.set(n, s); } }
  private fill(k: string, v: number) { this.q[k].style.transform = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`; }

  show(on: boolean) { this.hud.hidden = !on; }

  update(w: World, dt: number) {
    const p = w.players[0], q = this.q;
    this.text('name', NAMES[p.hero]);
    this.text('special', p.hero === 'plumbline' ? `Next: ${TOOL_NAMES[TOOLS[p.tool]]}` : p.spCd > 0 ? `Special ${Math.ceil(p.spCd)}` : 'Special ready');
    q.penBar.hidden = p.hero !== 'plumbline'; this.fill('pen', p.pen); q.penBar.classList.toggle('debt', p.dry); this.text('penL', p.dry ? 'PEN DRY. HIT WITH A TOOL' : 'PEN');
    q.cross.hidden = p.hero !== 'plumbline' || p.ko > 0 || !!w.offer; q.cross.classList.toggle('on', p.lock >= 0); q.cross.classList.toggle('dry', p.dry);
    this.fill('hp', p.hp / T.playerHp);
    this.fill('merge', p.hero === 'freight' ? p.fuseT / (T.freight.time + lv(w, 'carriage') * 5) : w.meter / 100);
    const full = w.meter >= 100 && p.hero !== 'freight';
    this.text('mergeL', p.hero === 'freight' ? `MERGED ${Math.ceil(p.fuseT)}s` : full ? 'READY TO MERGE' : 'MERGE');
    q.hero.classList.toggle('full', full); q.tMerge.classList.toggle('ready', full);
    q.inkBar.hidden = q.kit.hidden = !p.glove; q.tGlove.hidden = !p.glove; q.tDown.hidden = !p.flying;
    this.text('tSpecial', p.hero === 'quickstep' ? 'Slip' : p.hero === 'tonnage' ? 'Drop' : p.hero === 'plumbline' ? { square: 'Square', compass: 'Spin', crane: 'Crane' }[TOOLS[p.tool]] : 'Stop');
    this.text('tAttack', p.held >= 0 ? 'Throw' : p.hero === 'freight' ? 'Ram' : p.hero === 'plumbline' ? 'Beam' : 'Hit');
    if (p.glove) {
      const debt = p.ink < 0;
      this.fill('ink', debt ? p.ink / T.glove.debtFloor : p.ink / 100); q.inkBar.classList.toggle('debt', debt); this.text('inkL', debt ? 'OVERCHARGED' : 'INK');
      this.kit.forEach((b, i) => b.classList.toggle('sel', i === p.bp));
    }
    this.text('score', w.score.toLocaleString('en-US')); this.text('combo', w.combo > 1 ? `${w.combo} hits${w.fans > 1 ? ` · ${w.fans} watching` : ''}` : '');
    this.text('solved', w.phase === 'city' ? `${w.tokens} tokens · ${w.solved} of ${T.crimes.toBoss} jobs` : `${w.tokens} tokens`);
    const rank = styleRank(w);
    q.style.hidden = w.style < 4 && !rank; this.text('styleT', RANKS[rank] || 'Style'); this.fill('styleB', w.style / 100); q.style.dataset.rank = String(rank);
    if (rank > this.rank) { q.style.classList.remove('pop'); void q.style.offsetWidth; q.style.classList.add('pop'); }
    this.rank = rank;
    q.lines.style.opacity = String(Math.max(0, Math.min(0.8, (Math.hypot(p.vx, p.vz) - 22) / 20)));
    q.slow.style.opacity = w.slow > 0 ? '1' : '0';
    const zone = p.y < 60 && !isWater(p.x, p.z) ? DISTRICT_NAMES[districtAt(p.x, p.z)] : this.zone;
    if (zone !== this.zone) { this.zone = zone; this.text('place', zone); q.place.classList.remove('pop'); void q.place.offsetWidth; q.place.classList.add('pop'); }
    this.offer(w);
    this.job(w);
    this.point(w);
    this.minimap(w);
    this.tips(w, dt);
  }

  /** Three upgrade cards. The city is frozen until one is taken. */
  private offer(w: World) {
    if (!w.offer) { this.cards?.remove(); this.cards = null; return; }
    if (this.cards) return;
    const hint = this.input.device === 'pad' ? ['X', 'Y', 'B'] : ['1', '2', '3'];
    this.cards = el(`<div class="screen offer"><div class="deal"><h2 class="disp">Pick an upgrade</h2><div class="cards">${w.offer.map((id, i) => {
      const u = byId(id), n = lv(w, id);
      const pair = partners(w, id)[0], fuse = u.from ? `${byId(u.from[0]).name} + ${byId(u.from[1]).name}` : '';
      return `<button class="up ${u.for}${u.from ? ' fusion' : ''}" data-i="${i}"><small>${u.from ? 'Fusion' : KINDS[u.for]}</small><b class="disp">${u.name}</b><p>${u.text}</p>${pair && !n ? `<p class="pair${lv(w, pair.other) ? ' on' : ''}">${lv(w, pair.other) ? `Completes ${pair.into.name}!` : `Fuses with ${byId(pair.other).name}`}</p>` : ''}<em>${fuse || (n ? `Level ${n + 1} of ${u.max}` : 'New')}</em>${this.input.device === 'touch' ? '' : `<kbd>${hint[i]}</kbd>`}</button>`;
    }).join('')}</div></div></div>`);
    for (const b of this.cards.querySelectorAll<HTMLElement>('.up')) b.addEventListener('click', () => { this.input.choose(+b.dataset.i!); this.onPicked(); });
    this.root.append(this.cards);
  }

  private job(w: World) {
    const b = w.boss, q = this.q, adj = w.enemies.find((e) => e.kind === 'lieutenant' && e.variant === 2 && e.state !== 'down');
    q.foe.hidden = !adj;
    if (adj) { this.text('foeT', `The Adjuster. Ready for ${MOVES[w.rival.guard]}`); this.fill('foeB', adj.hp / adj.max); if (!w.crimes.some((c) => c.after <= 0)) { q.job.hidden = false; this.text('jobT', 'Unfinished business'); this.text('jobD', w.rival.seen === 3 ? 'Settle it for good' : 'Drive them off'); this.fill('jobB', 1); return; } }
    if (b && b.state !== 'dead') {
      const open = b.tanks.every((t) => t <= 0);
      q.job.hidden = false; this.text('jobT', 'The Toll Collector');
      this.text('jobD', open ? 'Core exposed! Hit it with everything' : 'Smash the three coin tanks');
      this.fill('jobB', open ? b.core / b.coreMax : b.tanks.reduce((s, t) => s + Math.max(0, t), 0) / (b.tankMax * 3));
      return;
    }
    if (w.trial) {
      const t = TRIALS[w.trial.i];
      q.job.hidden = false; this.text('jobT', t.name); this.text('jobD', `Gate ${w.trial.gate + 1} of ${t.gates.length}`); this.fill('jobB', w.trial.t / t.time);
      return;
    }
    const live = w.crimes.filter((c) => c.after <= 0), c = live.find((k) => !k.wait);
    q.job.hidden = !live.length;
    if (!live.length) return;
    if (!c) {
      const duel = live.find((k) => k.kind === 'duel');
      this.text('jobT', duel ? LTS[w.act % 2] : live.length > 1 ? 'Two calls. Pick one' : 'Call coming in');
      this.text('jobD', duel ? 'is waiting for you' : 'Follow a marker to take the job'); this.fill('jobB', 1);
      return;
    }
    let d = JOBS[c.kind][1], v = c.hp / c.max;
    const left = Math.max(0, Math.ceil(c.limit - c.t));
    if (c.kind === 'van' || c.kind === 'blimp' || c.kind === 'locks' || c.kind === 'roofs') d += `. ${left}s left`;
    if (c.kind === 'locks' || c.kind === 'roofs') d = `${c.hp} to go. ${left}s left`;
    if (c.kind === 'tram') d = c.t < c.limit ? `Brakes fail in ${left}s. Get to the line` : d;
    if (c.kind === 'party') d += `. ${left}s of music left`;
    if (c.kind === 'parcel') d = c.carrier < 0 ? `Pick it up. ${left}s left` : `Get it to the gold ring at sea. ${left}s left`;
    if (c.kind === 'shakedown') { const n = w.enemies.filter((e) => e.crime === c.id && e.state !== 'down').length; d += `. ${n} left`; }
    if (c.twist) d += `. ${TWISTS[c.twist]}`;
    this.text('jobT', c.kind === 'duel' ? LTS[w.enemies.find((e) => e.crime === c.id && e.kind === 'lieutenant')?.variant ?? 0] : JOBS[c.kind][0]); this.text('jobD', d); this.fill('jobB', v);
  }

  /** Markers that sit over a goal, or slide along the screen edge when it is out of view. */
  private point(w: World) {
    const p = w.players[0], W = this.root.clientWidth, H = this.root.clientHeight, small = H < 520;
    type Spot = { x: number; y: number; z: number; label: string; tone: string };
    let spots: Spot[] = [];
    if (w.boss) spots.push({ x: w.boss.x, y: 13, z: w.boss.z, label: '', tone: 'hot' });
    else if (w.trial) { const g = TRIALS[w.trial.i].gates[w.trial.gate]; spots.push({ x: g.x, y: g.y + 5.6, z: g.z, label: '', tone: 'gold' }); }
    else {
      const on = w.crimes.find((c) => c.after <= 0 && !c.wait);
      for (const c of w.crimes) {
        if (c.after > 0 || (on && c !== on)) continue;
        if (!c.wait && (c.kind === 'locks' || c.kind === 'roofs')) spots.push(...c.spots.filter((s) => !s.done).map((s) => ({ x: s.x, y: s.y + 4, z: s.z, label: '', tone: 'gold' })));
        else if (!c.wait && c.kind === 'parcel' && c.carrier >= 0) spots.push({ x: c.spots[0].x, y: 7, z: c.spots[0].z, label: 'Drop it here', tone: 'gold' });
        else spots.push({ x: c.x, y: c.kind === 'blimp' ? c.y + 4 : c.kind === 'duel' ? 6.5 : 5, z: c.z, label: c.wait ? (c.kind === 'duel' ? LTS[w.act % 2] : `${JOBS[c.kind][0]}<br>${PAYS[c.reward]}${c.twist ? `<br>${TWISTS[c.twist]}` : ''}`) : '', tone: c.kind === 'duel' ? 'hot' : 'gold' });
      }
      const thief = w.enemies.find((e) => e.bag && e.state !== 'down'); if (thief && !on) spots.push({ x: thief.x, y: thief.y + 4, z: thief.z, label: 'Pickpocket', tone: 'hot' });
      if (!w.gloveFound && !on) { const g = GLOVE_SPOTS[w.gloveSpot]; spots.push({ x: g.x, y: 4, z: g.z, label: 'Something violet', tone: 'violet' }); }
    }
    const dist = (s: Spot) => Math.hypot(s.x - p.x, s.z - p.z);
    spots = spots.sort((a, b) => dist(a) - dist(b)).slice(0, this.arrows.length);
    this.arrows.forEach((n, i) => {
      const s = spots[i];
      n.hidden = !s;
      if (!s) return;
      const a = this.view.project(s.x, s.y, s.z), mx = small ? 60 : 90, top = small ? 84 : 120, low = H - (small ? 70 : 110);
      let x = a.x, y = a.y, off = !a.front || x < mx || x > W - mx || y < top || y > low;
      if (off) { // slide round an ellipse in the direction you would have to turn
        const t = a.side; x = W / 2 + Math.sin(t) * (W * 0.36); y = Math.min(H * 0.5 - Math.cos(t) * (H * 0.27), H - (small ? 150 : 236)); // stay clear of the tips
      }
      n.className = `mark ${s.tone}${off ? ' off' : ''}`;
      n.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      (n.firstElementChild as HTMLElement).style.transform = off ? `rotate(${a.side}rad)` : 'rotate(3.1416rad)';
      const t = `${s.label ? s.label + '<br>' : ''}${Math.round(dist(s))} m`, m = n.lastElementChild as HTMLElement;
      if (this.lastText.get(m) !== t) { m.innerHTML = t; this.lastText.set(m, t); }
    });
  }

  private minimap(w: World) {
    // Turns with the camera, so up on the map is always ahead of you.
    const c = this.map, me = w.players[0], W = 304, zoom = 0.92, yaw = this.view.cam.yaw, s = Math.sin(yaw), k = Math.cos(yaw);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#3aa3b5'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W * 0.6); c.rotate(-yaw); c.scale(zoom, zoom);
    c.drawImage(this.mapBase, -(me.x - BOUNDS.x0) * S, -(BOUNDS.z1 - me.z) * S);
    c.setTransform(1, 0, 0, 1, 0, 0);
    const at = (x: number, z: number, hold: boolean) => {
      const dx = (x - me.x) * S * zoom, dz = (z - me.z) * S * zoom; let u = dx * k - dz * s, v = -(dx * s + dz * k);
      const over = Math.max(Math.abs(u) / (W / 2 - 14), v > 0 ? v / (W * 0.4 - 14) : -v / (W * 0.6 - 14));
      if (over > 1) { if (!hold) return null; u /= over; v /= over; }
      return { x: W / 2 + u, y: W * 0.6 + v };
    };
    const dot = (x: number, z: number, r: number, f: string, hold = false) => { const m = at(x, z, hold); if (!m) return; c.beginPath(); c.arc(m.x, m.y, r, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = 3; c.strokeStyle = '#14142a'; c.stroke(); };
    const sign = (x: number, z: number, t: string, f: string, hold = false) => { const m = at(x, z, hold); if (!m) return; c.font = '900 26px system-ui'; c.textAlign = 'center'; c.fillStyle = f; c.strokeStyle = '#14142a'; c.lineWidth = 6; c.strokeText(t, m.x, m.y + 9); c.fillText(t, m.x, m.y + 9); };
    OUTPOSTS.forEach((o, i) => { if (!w.outposts[i].done) sign(o.x, o.z, '⚑', '#ff7a5a'); });
    SHOPS.forEach((o) => sign(o.x, o.z, '★', '#8dffb0'));
    TRIALS.forEach((o, i) => { if (!w.trialsDone[i]) sign(o.x, o.z, '○', '#7fe0d8'); });
    if (!w.gloveFound) { const g = GLOVE_SPOTS[w.gloveSpot]; sign(g.x, g.z, '?', '#c9a4ff', true); }
    for (const e of w.enemies) if (e.state !== 'down') dot(e.x, e.z, 4, '#ff5b3a');
    for (const q of w.crimes) if (q.after <= 0) { dot(q.x, q.z, 9 + Math.sin(w.time * 7) * 2, q.kind === 'duel' ? '#ff4f7a' : '#f6bf26', true); if (!q.wait) for (const o of q.spots) if (!o.done) dot(o.x, o.z, 6, '#fff6e0'); }
    if (w.boss) dot(w.boss.x, w.boss.z, 13, '#d3423a', true);
    c.translate(W / 2, W * 0.6); c.rotate(me.facing - yaw); c.beginPath(); c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath();
    c.fillStyle = me.hero === 'plumbline' ? '#b48bff' : me.hero === 'tonnage' ? '#f6bf26' : me.hero === 'freight' ? '#f47b35' : '#4fd0c8'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#14142a'; c.stroke();
  }

  /** One-time hints, shown when they become relevant. */
  private tips(w: World, dt: number) {
    this.tipT -= dt;
    if (this.tipT > 0) return;
    this.q.tip.hidden = true;
    const p = w.players[0], d = this.input.device, key = (k: string, t: string, g: string) => (d === 'touch' ? `<b>${t}</b>` : `<kbd>${d === 'pad' ? g : k}</kbd>`);
    const say = (id: string, when: boolean, html: string) => {
      if (!when || this.tipsSeen.has(id)) return false;
      this.tipsSeen.add(id); this.q.tip.innerHTML = html; this.q.tip.hidden = false; this.tipT = 6.5;
      return true;
    };
    const near = (kind: string) => w.enemies.some((e) => e.kind === kind && e.state !== 'down' && Math.hypot(e.x - p.x, e.z - p.z) < 22), quick = p.base === 'quickstep', line = p.base === 'plumbline', hit = key('Click', 'Hit', 'X'), dodge = key('Shift', 'Dodge', 'B');
    void (say('move', w.time > 0.5 && quick, `Keep moving to build speed. At a sprint you can run up walls and across water. ${hit} dashes into enemies.`)
      || say('hover', w.time > 0.5 && line, `Aim with the crosshair and hold ${hit} for the beam. ${key('Right click', 'Square', 'Y')} drafts a giant tool, and landing one refills your pen.`)
      || say('hover2', w.time > 9 && line, `Hold ${key('Space', 'Jump', 'A')} to rise. Look down and you can fire from the sky.`)
      || say('fly', w.time > 0.5 && !quick && !line, `Hold ${key('Space', 'Jump', 'A')} to fly. ${hit} next to a car picks it up, then throws it.`)
      || say('dodge', w.combo > 1, `${dodge} dodges. Time it as a crook swings and everything slows but you.`)
      || say('mix', w.combo > 7, 'Repeating one move makes it weaker. Mix them up to raise your style and fill the Merge meter faster.')
      || say('barrier', near('barrier'), quick ? 'Barrier crooks block from the front. Get behind, strike from the air, or drag them with Slipstream.' : line ? 'Barrier crooks block the beam. Fire down on them from above, or use a tool.' : 'Barrier crooks block from the front. Throw something, or drop on them from above.')
      || say('drone', near('drone'), quick ? `${hit} aims upward by itself, so you can leap at drones.` : 'Fly up to drones, or throw something at them.')
      || say('charger', near('charger'), `Chargers run in a straight line. ${dodge} aside and let them hit a wall.`)
      || say('clerk', near('clerk'), 'The clerk in green protects the crew. Catch the clerk first.')
      || say('fans', w.fans > 2 && w.solved > 0, 'People are filming. A crowd fills your Merge meter faster, so give them a show.')
      || say('drop', !quick && !line && p.flying && p.y > 6, `${key('Right click', 'Drop', 'Y')} in the air drops like an anvil. Higher hits harder.`)
      || say('slip', quick && w.time > 25, `${key('Right click', 'Slip', 'Y')} is Slipstream. Run past a crowd to drag it along, then fling it.`)
      || say('tram', w.crimes.some((c) => c.kind === 'tram' && !c.wait && c.after <= 0), 'Beat the tram to its nose and push the other way.')
      || say('merge', w.meter >= 100 && p.hero !== 'freight', `Meter full! ${key('E', 'Merge', 'RB')} calls in your partner and fuses you into Freight Train.`)
      || say('glove', p.glove, `${key('F', 'Draft', 'RT')} drafts the chosen blueprint in solid light. Spend past empty to overcharge it, if you dare.`)
      || say('chalk', w.time > 14 && !w.gloveFound, 'Those violet chalk arrows lead somewhere. Follow them.')
      || say('shop', w.tokens >= shopPrice(w) && w.solved > 0, `You have enough tokens for an extra upgrade. Find a ★ cart. Price: ${shopPrice(w)}.`)
      || say('race', TRIALS.some((t, i) => !w.trialsDone[i] && Math.hypot(t.x - p.x, t.z - p.z) < 16), 'Step into the teal hoop to start a race.')
      || say('post', OUTPOSTS.some((o, i) => !w.outposts[i].done && Math.hypot(o.x - p.x, o.z - p.z) < 26), 'A Levy toll booth. Clear the crew to open the road.'));
  }

  shout(big: string, small = '') {
    this.hud.querySelectorAll('.shout').forEach((n) => n.remove());
    const n = el(`<div class="shout disp">${big}${small ? `<small>${small}</small>` : ''}</div>`);
    this.hud.append(n); setTimeout(() => n.remove(), 1900);
  }

  private pow(e: GameEvent, text: string, color: string, size: number) {
    if (this.pows.length > 9) this.pows.shift()!.remove();
    const s = this.view.project(e.x, e.y + 1.2, e.z); if (!s.front) return;
    const n = el('<div class="pow disp"></div>');
    n.textContent = text; n.style.cssText = `left:${s.x}px;top:${s.y}px;color:${color};font-size:${size}px;--r:${Math.random() * 24 - 12}deg`;
    this.hud.append(n); this.pows.push(n);
    setTimeout(() => { n.remove(); this.pows = this.pows.filter((q) => q !== n); }, 600);
  }

  /** A speech bubble over somebody in the crowd. */
  private say(e: GameEvent, text: string) {
    const now = performance.now(), p = this.view.project(e.x, e.y + 0.8, e.z);
    if (!p.front || now - this.said < 280 || Math.hypot(e.x - this.view.cam.x, e.z - this.view.cam.z) > 42) return;
    this.said = now;
    const n = el('<div class="bubble"></div>'); n.textContent = text; n.style.left = `${p.x}px`; n.style.top = `${p.y}px`;
    this.hud.append(n); setTimeout(() => n.remove(), 1100);
  }
  private said = 0;

  events(list: GameEvent[]) {
    const any = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    for (const e of list) switch (e.k) {
      case 'surprise': this.shout(...SURPRISES[e.s]); break;
      case 'rival': this.shout('The Adjuster', `Ready for ${MOVES[e.s as Tag]}. Try something else`); break;
      case 'rivalFled': this.shout('Claim denied!', e.n ? 'They will be back' : 'The Adjuster slips away'); break;
      case 'rivalDown': this.shout('Case dismissed!', 'You won the Loophole'); break;
      case 'fused': this.shout(byId(e.s).name, 'Upgrades fused'); break;
      case 'resist': if (Math.random() < 0.6) this.pow(e, 'Expected!', '#b9c1c9', 26); break;
      case 'eek': this.say(e, any(['Eek!', 'Run!', 'Not again!', 'My sandwich!'])); break;
      case 'yay': this.say(e, any(['Woo!', 'Yeah!', 'That was amazing!', 'Encore!'])); break;
      case 'hey': this.say(e, e.s); break;
      case 'bail': this.say(e, any(['My car!', 'I just paid that off!', 'Hey!'])); break;
      case 'honk': if (e.n < 2) this.say(e, any(['Honk!', 'Beeeep!', 'Move it!'])); break;
      case 'boom': this.pow(e, 'Ba-boom!', '#ff9a3d', 54); break;
      case 'tool': this.pow(e, TOOL_NAMES[e.s as keyof typeof TOOL_NAMES] + '!', '#c9a4ff', 28); break;
      case 'bag': this.shout('Bag returned!', 'The owner tips well'); break;
      case 'carry': this.shout('Got it!', 'Now get it out to sea'); break;
      case 'hit': if (Math.random() < 0.45) this.pow(e, any(['Pock!', 'Thwip!', 'Bonk!', 'Tak!']), '#fff6e0', 24); break;
      case 'heavy': this.pow(e, any(['Ka-chunk!', 'Whomp!', 'Clang!', 'Skrunch!']), '#f6bf26', 38); break;
      case 'hurt': this.pow(e, 'Oof!', '#ff4f7a', 24); break;
      case 'burst': this.pow(e, 'Overload!', '#ff4f7a', 42); break;
      case 'denied': this.pow(e, e.s, '#fff6e0', 20); break;
      case 'merge': this.shout('Freight Train!', 'All power to the wheels'); break;
      case 'glove': this.shout('Drafting Glove', 'If you can sketch it, you can build it'); break;
      case 'crimeStart': this.shout(e.s === 'duel' ? 'One on one!' : JOBS[e.s as CrimeKind][0] + '!'); break;
      case 'crimeWon': this.shout('Case closed'); break;
      case 'perfect': this.pow(e, 'Whoosh!', '#7fe0d8', 44); break;
      case 'block': if (Math.random() < 0.6) this.pow(e, 'Clonk', '#b9c1c9', 22); break;
      case 'ward': if (Math.random() < 0.4) this.pow(e, 'Protected', '#8dffb0', 20); break;
      case 'snack': this.pow(e, e.s, '#8dffb0', 30); break;
      case 'gate': this.pow(e, `${e.n}!`, '#f6bf26', 40); break;
      case 'trialStart': this.shout(e.s, 'Through the hoops, fast'); break;
      case 'trialWon': this.shout('Race won!', `${e.n} tokens`); break;
      case 'trialLost': this.shout('Too slow', 'Step in again to retry'); break;
      case 'outpost': this.shout('Toll booth cleared'); break;
      case 'lock': this.pow(e, e.n ? `${e.n} left` : 'All clear!', '#f6bf26', 32); break;
      case 'rescue': this.pow(e, 'Thank you!', '#8dffb0', 28); break;
      case 'spring': this.pow(e, 'Boing!', '#c9a4ff', 30); break;
      case 'crimeLost': this.shout('They got away', 'Another job is coming'); break;
      case 'backup': this.shout('Backup!', 'The Levy sent more'); break;
      case 'ko': this.shout('Knocked out', 'Back in a moment'); break;
      case 'bossStart': this.shout('The Toll Collector', 'Meridian Plaza is closed'); break;
      case 'bossBreak': this.pow(e, 'Ka-ching!', '#f6bf26', 60); break;
      case 'bossDead': this.shout('Toll waived!'); break;
    }
  }

  closeScreen() { this.screen?.remove(); this.screen = null; }
  private open(html: string, on: Record<string, () => void>) {
    this.closeScreen();
    const n = (this.screen = el(html));
    for (const [k, f] of Object.entries(on)) n.querySelector(`[data-a="${k}"]`)?.addEventListener('click', f);
    this.root.append(n);
    n.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }

  titleScreen(low: boolean, on: { play: () => void; quality: () => void; hero: (h: BaseHero) => void; heat: (n: number) => void }) {
    const again = () => this.titleScreen(low, on), h = save.hero;
    const card = (k: BaseHero, name: string, text: string) => `<button class="pick ${k}${h === k ? ' sel' : ''}" data-a="${k}" aria-pressed="${h === k}"><b class="disp">${name}</b><span>${text}</span></button>`;
    this.open(`<div class="screen title"><div class="in"><div class="logo disp"><span>Merge</span><span>Lane</span></div>
      <p>A bay city, and a gang that charges for everything. Choose who goes out tonight.</p>
      <div class="picks">${card('quickstep', 'Quickstep', 'Runs up walls, strikes at speed')}${card('tonnage', 'Tonnage', 'Flies, throws cars, lands hard')}${card('plumbline', 'Plumbline', 'Hovers, fires a beam, drafts giant tools')}</div>
      <div class="row"><button class="btn" data-a="play">Play</button><button class="btn alt" data-a="how">How to play</button><button class="btn alt" data-a="q">Graphics: ${low ? 'light' : 'full'}</button>
      ${maxHeat() ? `<button class="btn alt" data-a="heat">Surcharge: ${save.heat}</button>` : ''}</div>
      <div class="best">${save.best ? `Best score ${save.best.toLocaleString('en-US')}. ` : ''}${save.rep && toNext() ? `${toNext()} more reputation unlocks an upgrade.` : ''}</div></div></div>`, {
      play: on.play, q: on.quality, how: () => this.howScreen(again),
      quickstep: () => { on.hero('quickstep'); again(); }, tonnage: () => { on.hero('tonnage'); again(); }, plumbline: () => { on.hero('plumbline'); again(); },
      heat: () => { on.heat((save.heat + 1) % (maxHeat() + 1)); again(); },
    });
  }

  howScreen(back: () => void) {
    this.open(`<div class="screen"><div class="card panel"><h2 class="disp">How to play</h2><div class="how">
      <div><h3 class="disp" style="color:var(--teal)">Quickstep</h3><p>Fast. Speed makes every hit stronger. Special: Slipstream drags a crowd behind you, then flings it.</p></div>
      <div><h3 class="disp" style="color:#a87800">Tonnage</h3><p>Flies, punches, throws cars. Special: Drop Load, a slam that grows with height.</p></div>
      <div><h3 class="disp" style="color:#6a48c8">Plumbline</h3><p>Hovers over anything. Aim with the crosshair, up or down, and hold attack for a beam of light. Special drafts a set square, a compass, then a crane. Landing one refills the pen.</p></div>
      <div><h3 class="disp" style="color:#c2521a">Freight Train</h3><p>A full meter fuses you with the crew for ${T.freight.time} seconds. Runs through nearly anything. Special: Full Stop shockwave.</p></div>
      <div><h3 class="disp" style="color:#6a3fd0">Drafting Glove</h3><p>Hidden nearby in every run. Follow the violet chalk, then draft planes, hammers, cannons, walls, ramps and springs out of light.</p></div></div>
      ${this.input.device === 'touch' ? '<p style="font-size:14px">Left thumb moves. Drag on the right to look around. Hits go where you push the stick.</p>' : `<table class="keys">${KEY_ROWS}</table>`}
      <p style="font-size:14px">Every job you finish earns an upgrade, and some pairs fuse into something wild. After ${T.crimes.toBoss} jobs and two lieutenants, the Toll Collector comes out.</p><button class="btn" data-a="back">Got it</button></div></div>`, { back });
  }

  pauseScreen(w: World, resume: () => void, quit: () => void, change: () => void) {
    const again = () => this.pauseScreen(w, resume, quit, change), other = NAMES[HEROES[(HEROES.indexOf(w.players[0].base) + 1) % HEROES.length]], ups = Object.entries(w.up);
    this.open(`<div class="screen"><div class="card panel" style="width:min(620px,100%)"><h2 class="disp">Paused</h2><div class="row"><button class="btn" data-a="go">Resume</button><button class="btn alt" data-a="how">How to play</button>${w.players[0].hero === 'freight' ? '' : `<button class="btn alt" data-a="change">Switch to ${other}</button>`}<button class="btn alt" data-a="quit">Quit to title</button></div>
      ${ups.length ? `<h3 class="disp">Your upgrades</h3><ul class="ups">${ups.map(([id, n]) => `<li><b>${byId(id).name}${n > 1 ? ` ×${n}` : ''}</b> ${byId(id).text}</li>`).join('')}</ul>` : ''}</div></div>`, { go: resume, quit, change, how: () => this.howScreen(again) });
  }

  endScreen(w: World, old: number, news: string[], again: () => void, quit: () => void) {
    const m = Math.floor(w.time / 60), s = String(Math.floor(w.time % 60)).padStart(2, '0');
    const rank = w.score > 120000 ? 'S' : w.score > 90000 ? 'A' : w.score > 60000 ? 'B' : 'C';
    this.open(`<div class="screen"><div class="card panel" style="width:min(520px,100%)"><div class="rank disp">${rank}</div><h2 class="disp">Port Meridian is toll-free</h2>
      <div class="stats"><span>Score</span><b>${w.score.toLocaleString('en-US')}</b><span>Best score</span><b>${Math.max(old, w.score).toLocaleString('en-US')}${w.score > old ? ' (new!)' : ''}</b><span>Time</span><b>${m}:${s}</b><span>Best combo</span><b>${w.bestCombo}</b><span>Best style</span><b>${RANKS[w.bestStyle] || 'None'}</b><span>Got away</span><b>${w.lost}</b></div>
      ${news.length ? `<p class="news"><b>Unlocked for next time:</b> ${news.join(', ')}</p>` : ''}
      <div class="row"><button class="btn" data-a="again">Play again</button><button class="btn alt" data-a="quit">Title</button></div></div></div>`, { again, quit });
  }
}
