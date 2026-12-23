import { T } from '../config/tuning';
import type { Device, Input } from '../input/input';
import type { View } from '../render/view';
import { BOUNDS, CITY, GLOVE_SPOTS, isWater, ROADS_X, ROADS_Z } from '../sim/city';
import { BLUEPRINTS, type Crime, type GameEvent, type World } from '../sim/types';

const NAMES = { quickstep: 'Quickstep', tonnage: 'Tonnage', freight: 'Freight Train' };
const JOBS = {
  van: ['Smash-and-grab', 'Stop the getaway van'], shakedown: ['Shakedown', 'Clear the Levy off those citizens'], tram: ['Runaway tram', 'Get in front and push it back'],
};
const el = <E extends HTMLElement = HTMLElement>(html: string): E => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as E; };

const KEY_ROWS = `
<tr><th></th><th>Keyboard and mouse</th><th>Gamepad</th></tr>
<tr><td>Move</td><td><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></td><td>Left stick</td></tr>
<tr><td>Attack, grab, throw</td><td>Left click or <kbd>J</kbd></td><td>X</td></tr>
<tr><td>Special move</td><td>Right click or <kbd>K</kbd></td><td>Y</td></tr>
<tr><td>Jump, fly up / fly down</td><td><kbd>Space</kbd> / <kbd>Ctrl</kbd> or <kbd>C</kbd></td><td>A / B</td></tr>
<tr><td>Swap hero</td><td><kbd>Q</kbd></td><td>Left bumper</td></tr>
<tr><td>Merge when the meter is full</td><td><kbd>E</kbd></td><td>Right bumper</td></tr>
<tr><td>Draft a blueprint / pick one</td><td><kbd>F</kbd> / <kbd>1</kbd> to <kbd>4</kbd></td><td>Right / left trigger</td></tr>`;

export class Hud {
  readonly root = document.getElementById('ui')!;
  private hud: HTMLElement; private q: Record<string, HTMLElement> = {};
  private map: CanvasRenderingContext2D; private mapBase: HTMLCanvasElement;
  private kit: HTMLButtonElement[]; private arrows: HTMLElement[]; private pows: HTMLElement[] = [];
  private screen: HTMLElement | null = null; private tipT = 0; private tipsSeen = new Set<string>(); private lastText = new Map<HTMLElement, string>();
  onMute: () => boolean = () => false; onPause: () => void = () => {};

  constructor(private input: Input, private view: View) {
    this.hud = el(`<div class="hud" hidden>
      <div class="hero panel" data-q="hero"><div class="name disp"><span data-q="name"></span><small data-q="special"></small></div>
        <div class="bar"><i data-q="hp"></i><span>HEALTH</span></div><div class="bar merge"><i data-q="merge"></i><span data-q="mergeL">MERGE</span></div>
        <div class="bar ink" data-q="inkBar" hidden><i data-q="ink"></i><span data-q="inkL">INK</span></div></div>
      <div class="job panel" data-q="job" hidden><div class="t disp" data-q="jobT"></div><div class="d" data-q="jobD"></div><div class="bar"><i data-q="jobB"></i></div></div>
      <div class="score"><div class="n disp" data-q="score">0</div><div class="c disp" data-q="combo"></div><div class="s" data-q="solved"></div></div>
      <button class="round mute" data-q="mute" aria-label="Sound on or off">♪</button><button class="round pausebtn" data-q="pause" aria-label="Pause">II</button>
      <canvas class="map" width="352" height="304" data-q="map"></canvas>
      <div class="tip panel" data-q="tip" hidden></div>
      <div class="touch" data-q="touch"><div class="zone" data-q="zone"></div><div class="stick" data-q="stick" style="left:92px;top:calc(100% - 88px)"><i></i></div>
        <button class="pad big" data-btn="Attack" style="right:22px;bottom:20px" data-q="tAttack">Hit</button>
        <button class="pad" data-btn="Special" style="right:120px;bottom:16px" data-q="tSpecial">Slip</button>
        <button class="pad" data-btn="Jump" style="right:104px;bottom:88px">Jump</button>
        <button class="pad" data-btn="Down" style="right:180px;bottom:56px" data-q="tDown">Down</button>
        <button class="pad" data-btn="Swap" style="right:28px;bottom:118px">Swap</button>
        <button class="pad" data-btn="Merge" style="right:98px;bottom:160px" data-q="tMerge">Merge</button>
        <button class="pad" data-btn="Glove" style="right:190px;bottom:126px" data-q="tGlove">Draft</button></div>
      <div class="kit" data-q="kit" hidden></div></div>`);
    this.root.append(this.hud, el('<div class="screen turn"><div class="disp">Turn your phone sideways to play</div></div>'));
    for (const n of this.hud.querySelectorAll<HTMLElement>('[data-q]')) this.q[n.dataset.q!] = n;
    this.kit = BLUEPRINTS.map((b, i) => {
      const n = el<HTMLButtonElement>(`<button aria-label="${b}"><b>${['◢', '▬', '◉', '◼'][i]}</b><span class="disp">${b}</span></button>`);
      n.addEventListener('pointerdown', (e) => { e.stopPropagation(); input.select(i); });
      this.q.kit.append(n);
      return n;
    });
    this.arrows = [0, 1, 2].map(() => { const n = el('<div class="arrow" hidden><i></i><span></span></div>'); this.hud.append(n); return n; });
    this.q.mute.addEventListener('click', () => { this.q.mute.style.opacity = this.onMute() ? '.45' : '1'; this.q.mute.blur(); });
    this.q.pause.addEventListener('click', () => { this.q.pause.blur(); this.onPause(); });
    input.bindTouch(this.q.zone, this.q.stick, this.q.stick.firstElementChild as HTMLElement, this.hud.querySelectorAll<HTMLElement>('.pad'));
    const dev = (d: Device) => document.body.classList.toggle('is-touch', d === 'touch');
    input.onDevice = dev; dev(input.device);

    this.map = (this.q.map as HTMLCanvasElement).getContext('2d')!;
    this.mapBase = document.createElement('canvas'); this.mapBase.width = 352; this.mapBase.height = 304;
    const c = this.mapBase.getContext('2d')!;
    for (let x = 0; x < 352; x += 4) for (let y = 0; y < 304; y += 4) { const w = this.fromMap(x + 2, y + 2); c.fillStyle = isWater(w.x, w.z) || w.z > 76 || w.x < -93 ? '#3aa3b5' : '#e9dcbd'; c.fillRect(x, y, 4, 4); }
    c.strokeStyle = '#8d8fa0'; c.lineWidth = 11; c.beginPath();
    for (const x of ROADS_X) { const a = this.toMap(x, -73), b = this.toMap(x, 73); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
    for (const z of ROADS_Z) { const a = this.toMap(-90, z), b = this.toMap(90, z); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
    c.stroke();
    c.fillStyle = '#b49a78';
    for (const b of CITY) { const p = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].map(([x, z]) => this.toMap(x, z)); c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.fill(); }
  }

  // The map is turned 45 degrees so "up" matches the camera.
  private readonly cx = (BOUNDS.x0 + BOUNDS.x1) / 2; private readonly cz = (BOUNDS.z0 + BOUNDS.z1) / 2; private readonly ms = 1.17;
  private toMap(x: number, z: number) { const a = x - this.cx, b = z - this.cz; return { x: 176 + (a - b) * 0.7071 * this.ms, y: 152 - (a + b) * 0.7071 * this.ms * 0.94 }; }
  private fromMap(px: number, py: number) { const u = (px - 176) / this.ms / 0.7071, v = (152 - py) / this.ms / 0.7071 / 0.94; return { x: (u + v) / 2 + this.cx, z: (v - u) / 2 + this.cz }; }

  private text(k: string, s: string) { const n = this.q[k]; if (this.lastText.get(n) !== s) { n.textContent = s; this.lastText.set(n, s); } }
  private fill(k: string, v: number) { this.q[k].style.transform = `scaleX(${Math.max(0, Math.min(1, v)).toFixed(3)})`; }

  show(on: boolean) { this.hud.hidden = !on; }

  update(w: World, dt: number) {
    const p = w.players[0], q = this.q;
    this.text('name', NAMES[p.hero]);
    this.text('special', p.spCd > 0 ? `Special ${Math.ceil(p.spCd)}` : 'Special ready');
    this.fill('hp', p.hp / T.playerHp);
    this.fill('merge', p.hero === 'freight' ? p.fuseT / T.freight.time : w.meter / 100);
    const full = w.meter >= 100 && p.hero !== 'freight';
    this.text('mergeL', p.hero === 'freight' ? `MERGED ${Math.ceil(p.fuseT)}s` : full ? 'READY TO MERGE' : 'MERGE');
    q.hero.classList.toggle('full', full); q.tMerge.classList.toggle('ready', full);
    q.inkBar.hidden = q.kit.hidden = !p.glove; q.tGlove.hidden = !p.glove; q.tDown.hidden = !p.flying;
    this.text('tSpecial', p.hero === 'quickstep' ? 'Slip' : p.hero === 'tonnage' ? 'Drop' : 'Stop');
    this.text('tAttack', p.held >= 0 ? 'Throw' : p.hero === 'freight' ? 'Ram' : 'Hit');
    if (p.glove) {
      const debt = p.ink < 0;
      this.fill('ink', debt ? p.ink / T.glove.debtFloor : p.ink / 100); q.inkBar.classList.toggle('debt', debt); this.text('inkL', debt ? 'OVERCHARGED' : 'INK');
      this.kit.forEach((b, i) => b.classList.toggle('sel', i === p.bp));
    }
    this.text('score', w.score.toLocaleString('en-US')); this.text('combo', w.combo > 1 ? `${w.combo} hit combo` : '');
    this.text('solved', w.phase === 'city' ? `Crimes stopped ${w.solved} of ${T.crimes.toBoss}` : '');
    this.job(w);
    this.point(w);
    this.minimap(w);
    this.tips(w, dt);
  }

  private job(w: World) {
    const b = w.boss, q = this.q;
    if (b && b.state !== 'dead') {
      const open = b.tanks.every((t) => t <= 0);
      q.job.hidden = false; this.text('jobT', 'The Toll Collector');
      this.text('jobD', open ? 'Core exposed! Merge and ram it' : 'Smash the three coin tanks');
      this.fill('jobB', open ? b.core / T.boss.coreHp : b.tanks.reduce((s, t) => s + Math.max(0, t), 0) / (T.boss.tankHp * 3));
      return;
    }
    const p = w.players[0], live = w.crimes.filter((c) => c.after <= 0).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z)), c = live[0];
    q.job.hidden = !c;
    if (!c) return;
    let d = JOBS[c.kind][1], v = c.hp / 100;
    if (c.kind === 'van') { v = c.hp / T.crimes.van.hp; d += `. ${Math.ceil(c.limit - c.t)}s left`; }
    if (c.kind === 'tram') d = c.t < c.limit ? `Brakes fail in ${Math.ceil(c.limit - c.t)}s. Get to the line` : d;
    if (c.kind === 'shakedown') { const n = w.enemies.filter((e) => e.crime === c.id && e.state !== 'down').length; d += `. ${n} left`; }
    this.text('jobT', JOBS[c.kind][0] + (live.length > 1 ? ' (+1 more)' : '')); this.text('jobD', d); this.fill('jobB', v);
  }

  private point(w: World) {
    const p = w.players[0], W = this.root.clientWidth, H = this.root.clientHeight;
    const spots: { x: number; z: number }[] = w.boss ? [w.boss] : w.crimes.filter((c: Crime) => c.after <= 0);
    this.arrows.forEach((n, i) => {
      const s = spots[i];
      n.hidden = true;
      if (!s) return;
      const a = this.view.project(s.x, 1, s.z);
      if (a.x > 50 && a.x < W - 50 && a.y > 50 && a.y < H - 50) return;
      const c = this.view.project(p.x, p.y + 1, p.z), dx = a.x - c.x, dy = a.y - c.y, r = Math.min(W * 0.3, H * 0.3), l = Math.hypot(dx, dy) || 1;
      n.hidden = false;
      n.style.transform = `translate(${c.x + (dx / l) * r}px, ${c.y + (dy / l) * r}px)`;
      (n.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
      const t = n.lastElementChild as HTMLElement; t.textContent = `${Math.round(Math.hypot(s.x - p.x, s.z - p.z))} m`;
      t.style.left = `${(-dx / l) * 30}px`; t.style.top = `${(-dy / l) * 26}px`;
    });
  }

  private minimap(w: World) {
    const c = this.map, dot = (x: number, z: number, r: number, f: string) => { const m = this.toMap(x, z); c.beginPath(); c.arc(m.x, m.y, r, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = 3; c.strokeStyle = '#14142a'; c.stroke(); };
    c.drawImage(this.mapBase, 0, 0);
    const g = GLOVE_SPOTS[w.gloveSpot];
    if (!w.gloveFound) { const m = this.toMap(g.x, g.z); c.font = '900 30px system-ui'; c.textAlign = 'center'; c.fillStyle = '#8a5cf0'; c.strokeStyle = '#fff6e0'; c.lineWidth = 6; c.strokeText('?', m.x, m.y + 10); c.fillText('?', m.x, m.y + 10); }
    for (const e of w.enemies) if (e.state !== 'down') dot(e.x, e.z, 4, '#a23b3b');
    for (const k of w.crimes) if (k.after <= 0) dot(k.x, k.z, 9 + Math.sin(w.time * 7) * 2, '#f6bf26');
    if (w.boss) dot(w.boss.x, w.boss.z, 13, '#d3423a');
    for (const p of w.players) if (p.rider < 0) dot(p.x, p.z, 8, p.hero === 'tonnage' ? '#3a3d47' : p.hero === 'freight' ? '#f47b35' : '#1f9e9a');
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
    void (say('move', w.time > 0.5, `Keep moving to build speed. At a sprint you can run up walls and across water. ${key('Click', 'Hit', 'X')} dashes into enemies.`)
      || say('swap', w.time > 9, `${key('Q', 'Swap', 'LB')} swaps to Tonnage, who can fly and throw cars.`)
      || say('fly', p.hero === 'tonnage', `Hold ${key('Space', 'Jump', 'A')} to fly. ${key('Click', 'Hit', 'X')} next to a car picks it up, then throws it.`)
      || say('drop', p.hero === 'tonnage' && p.flying && p.y > 6, `${key('Right click', 'Drop', 'Y')} in the air drops like an anvil. Higher hits harder.`)
      || say('tram', w.crimes.some((c) => c.kind === 'tram' && c.after <= 0), 'Beat the tram to its nose and push the other way. Tonnage is strongest.')
      || say('merge', w.meter >= 100 && p.hero !== 'freight', `Meter full! ${key('E', 'Merge', 'RB')} fuses both heroes into Freight Train.`)
      || say('glove', p.glove, `${key('F', 'Draft', 'RT')} drafts the chosen blueprint. Spend past empty to overcharge it, if you dare.`)
      || say('chalk', w.time > 26 && !w.gloveFound, 'Those violet chalk arrows lead somewhere. Follow them to the ? on your map.'));
  }

  shout(big: string, small = '') {
    this.hud.querySelectorAll('.shout').forEach((n) => n.remove());
    const n = el(`<div class="shout disp">${big}${small ? `<small>${small}</small>` : ''}</div>`);
    this.hud.append(n); setTimeout(() => n.remove(), 1900);
  }

  private pow(e: GameEvent, text: string, color: string, size: number) {
    if (this.pows.length > 9) this.pows.shift()!.remove();
    const s = this.view.project(e.x, e.y + 1.2, e.z), n = el('<div class="pow disp"></div>');
    n.textContent = text; n.style.cssText = `left:${s.x}px;top:${s.y}px;color:${color};font-size:${size}px;--r:${Math.random() * 24 - 12}deg`;
    this.hud.append(n); this.pows.push(n);
    setTimeout(() => { n.remove(); this.pows = this.pows.filter((q) => q !== n); }, 600);
  }

  events(list: GameEvent[]) {
    const any = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    for (const e of list) switch (e.k) {
      case 'hit': if (Math.random() < 0.45) this.pow(e, any(['Pock!', 'Thwip!', 'Bonk!', 'Tak!']), '#fff6e0', 24); break;
      case 'heavy': this.pow(e, any(['Ka-chunk!', 'Whomp!', 'Clang!', 'Skrunch!']), '#f6bf26', 38); break;
      case 'hurt': this.pow(e, 'Oof!', '#ff4f7a', 24); break;
      case 'burst': this.pow(e, 'Overload!', '#ff4f7a', 42); break;
      case 'denied': this.pow(e, e.s, '#fff6e0', 20); break;
      case 'merge': this.shout('Freight Train!', 'All aboard'); break;
      case 'glove': this.shout('Drafting Glove', 'If you can sketch it, you can build it'); break;
      case 'crimeStart': this.shout(JOBS[e.s as keyof typeof JOBS][0] + '!'); break;
      case 'crimeWon': this.shout('Case closed', 'Merge meter boosted'); break;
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

  titleScreen(best: number, low: boolean, play: () => void, quality: () => void) {
    const again = () => this.titleScreen(best, low, play, quality);
    this.open(`<div class="screen title"><div class="in"><div class="logo disp"><span>Merge</span><span>Lane</span></div>
      <p>Two heroes, one bay city, and a gang that charges for everything. Run it, lift it, or fuse and flatten it.</p>
      <div class="row"><button class="btn" data-a="play">Play</button><button class="btn alt" data-a="how">How to play</button><button class="btn alt" data-a="q">Graphics: ${low ? 'light' : 'full'}</button></div>
      ${best ? `<div class="best">Best score ${best.toLocaleString('en-US')}</div>` : ''}</div></div>`, { play, q: quality, how: () => this.howScreen(again) });
  }

  howScreen(back: () => void) {
    this.open(`<div class="screen"><div class="card panel"><h2 class="disp">How to play</h2><div class="how">
      <div><h3 class="disp" style="color:var(--teal)">Quickstep</h3><p>Fast. Speed makes every hit stronger. Special: Slipstream drags a crowd behind you, then flings it.</p></div>
      <div><h3 class="disp" style="color:#a87800">Tonnage</h3><p>Flies, punches, throws cars. Special: Drop Load, a slam that grows with height.</p></div>
      <div><h3 class="disp" style="color:#c2521a">Freight Train</h3><p>Both at once, for ${T.freight.time} seconds. Runs through nearly anything. Special: Full Stop shockwave.</p></div>
      <div><h3 class="disp" style="color:#6a3fd0">Drafting Glove</h3><p>Hidden in the city. Builds ramps, walls, cannons and hammers from light.</p></div></div>
      ${this.input.device === 'touch' ? '<p style="font-size:14px">Left thumb moves. Buttons on the right act. Drag the big button to aim, or tap it to hit the nearest target.</p>' : `<table class="keys">${KEY_ROWS}</table>`}
      <p style="font-size:14px">Stop ${T.crimes.toBoss} crimes to draw out the Toll Collector.</p><button class="btn" data-a="back">Got it</button></div></div>`, { back });
  }

  pauseScreen(resume: () => void, quit: () => void) {
    const again = () => this.pauseScreen(resume, quit);
    this.open(`<div class="screen"><div class="card panel" style="width:auto"><h2 class="disp">Paused</h2><div class="row"><button class="btn" data-a="go">Resume</button><button class="btn alt" data-a="how">How to play</button><button class="btn alt" data-a="quit">Quit to title</button></div></div></div>`, { go: resume, quit, how: () => this.howScreen(again) });
  }

  endScreen(w: World, best: number, again: () => void, quit: () => void) {
    const m = Math.floor(w.time / 60), s = String(Math.floor(w.time % 60)).padStart(2, '0');
    const rank = w.score > 60000 ? 'S' : w.score > 42000 ? 'A' : w.score > 26000 ? 'B' : 'C';
    this.open(`<div class="screen"><div class="card panel" style="width:min(520px,100%)"><div class="rank disp">${rank}</div><h2 class="disp">Port Meridian is toll-free</h2>
      <div class="stats"><span>Score</span><b>${w.score.toLocaleString('en-US')}</b><span>Best score</span><b>${best.toLocaleString('en-US')}</b><span>Time</span><b>${m}:${s}</b><span>Best combo</span><b>${w.bestCombo}</b><span>Got away</span><b>${w.lost}</b></div>
      <div class="row"><button class="btn" data-a="again">Play again</button><button class="btn alt" data-a="quit">Title</button></div></div></div>`, { again, quit });
  }
}
