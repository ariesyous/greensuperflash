import { T } from '../config/tuning';
import type { Device, Input } from '../input/input';
import type { View } from '../render/view';
import { BANK, BOUNCERS, BOUNDS, CITY, type District, districtAt, DISTRICT_NAMES, districtOf, FIXTURES, GLOVE_SPOTS, isWater, MOLTEN, OUTPOSTS, RIDES, SPRINKLERS, ROADS_X, ROADS_Z, SHOPS, TRIALS } from '../sim/city';
import { styleRank } from '../sim/combat';
import { noticesMax, patience } from '../sim/crimes/crimes';
import { castingOff, timeLeft } from '../sim/crimes/ship';
import { heldBy } from '../sim/crimes/march';
import { motors, riders } from '../sim/crimes/wheel';
import { stoking } from '../sim/crimes/press';
import { havocLeft } from '../sim/grip';
import { standing } from '../sim/memory';
import { shopPrice } from '../sim/street';
import { STUNTS } from '../sim/stunts';
import { SURCHARGES } from '../sim/surcharge';
import { DISTRICTS, isFree } from '../sim/turf';
import { type BaseHero, BLUEPRINTS, type CrimeKind, type GameEvent, HEROES, type Reward, type Tag, TOOLS, type Twist, type World } from '../sim/types';
import { raycast } from '../sim/collision';
import { isOpenCore } from '../sim/weak';
import { byId, chooser, lv, partners } from '../sim/upgrades';
import { maxHeat, save, settings, storeSettings, toNext } from '../meta';

const NAMES = { quickstep: 'Quickstep', tonnage: 'Tonnage', plumbline: 'Plumbline', freight: 'Freight Train' };
const JOBS: Record<CrimeKind, [string, string]> = {
  van: ['Smash-and-grab', 'Stop the getaway van'], shakedown: ['Shakedown', 'Clear the Levy off those citizens'], tram: ['Runaway tram', 'Get in front and push it back'],
  locks: ['Time locks', 'Smash every rigged meter'], roofs: ['Stranded', 'Reach everyone on the rooftops'], blimp: ['Clamp drop', 'Bring down the airship'],
  party: ['Street party', 'Keep the Levy out of the circle'], parcel: ['Ticking parcel', 'Grab it and get it out to sea'], duel: ['Lieutenant', 'Beat them one on one'],
  ship: ['Smuggler\'s ship', 'Board it and smash the engines'], chase: ['Cat burglar', 'Catch them on the rooftops'],
  press: ['Coin press', 'Shut it down before it blows'], heist: ['Bank heist', 'Stop them, then stop the van'],
  wheel: ['Runaway wheel', 'Get the riders down'], march: ['Protest march', 'See them safely across the Gardens'],
};
const LTS = ['Big Fine', 'Lady Late Fee', 'The Adjuster', 'Surge Price'];
const BOSSES = { toll: ['The Toll Collector', 'The Levy wants its city back', 'Toll waived!'], impound: ['The Impounder', 'The Levy is towing the whole city', 'Scrapped!'] } as const;
const MOVES: Record<Tag, string> = { dash: 'dashes', air: 'air strikes', slip: 'Slipstream', throw: 'throws', punch: 'punches', slam: 'Drop Load', charge: 'tackles', beam: 'your beam', tool: 'drafted tools', draft: 'glove drafts', counter: 'counters', ram: 'rams', burn: 'fire', env: 'accidents' };
const SURPRISES: Record<string, [string, string]> = { blackout: ['Blackout!', 'They cannot see you. Hit harder'], rivals: ['The Tow Crew!', 'A rival gang wants this street'], truck: ['Runaway truck!', 'Get off the red line'], spill: ['Look up!', 'A crane just dropped its cargo'] };
const TOOL_NAMES = { square: 'Set Square', compass: 'Compass', crane: 'Crane' };
const TWISTS: Record<Twist, string> = { '': '', rush: 'Rush job: less time', drones: 'Drones overhead', volatile: 'Volatile: crooks explode' };
const PAYS: Record<Reward, string> = { hero: 'Hero upgrade', glove: 'Glove upgrade', tokens: 'Tokens', merge: 'Full Merge meter' };
/** For phones, where two calls have to fit on two lines. */
const PAYS_SHORT: Record<Reward, string> = { hero: 'upgrade', glove: 'glove', tokens: 'tokens', merge: 'meter' };
/** Tips for phones: one short line each. A tip missing from here shows its first sentence. */
const BRIEF: Record<string, string> = {
  move: 'Sprint to run up walls and over water', hover: 'Aim, then hold <b>Beam</b>', smash: 'Smash meters, cameras and billboards', free: 'You heal faster in free districts',
  late: 'A call is about to run out', notice: 'Failed jobs bring the boss early', dodge: '<b>Dodge</b> as they swing to slow time', mix: 'Mix your moves for more style', enough: 'Nothing left to smash. Take a job',
  barrier: 'Hit barrier crooks from above', drone: 'Jump or fly up to hit drones', charger: '<b>Dodge</b> chargers into a wall', clerk: 'Catch the clerk in green first', repo: '<b>Dodge</b> when the red line turns thick',
  fans: 'A crowd fills your Merge meter faster', drop: '<b>Drop</b> from higher to hit harder', slip: '<b>Slip</b> past a crowd to drag it along', tram: 'Push the tram from the front', chase: 'Bounce off awnings to reach the roofs',
  crane: 'Get out of the red ring!', press: 'Hit the furnace while the ram is up', heist: 'Stop them drilling the vault', molten: 'Knock crooks into the metal', traffic: 'Knock crooks into the traffic',
  wheel: 'Smash both motors, then grab the riders', march: 'Stay close so they walk faster', rides: 'Step on a ride to be flung', sprinkler: 'Crooks slip on wet grass',
  merge2: 'Get close and both press <b>Merge</b>', merge: 'Meter full! Press <b>Merge</b>', glove: '<b>Draft</b> builds the chosen tool', chalk: 'Follow the violet chalk arrows', shop: 'Spend tokens at a ★ cart', race: 'Step into the teal hoop to race', post: 'Clear the toll booth crew',
};
const TINT = { quickstep: '#4fd0c8', tonnage: '#f6bf26', plumbline: '#b48bff', freight: '#f47b35' };
const RANKS = ['', 'Brisk', 'Bold', 'Blazing', 'Headline'];
const KINDS = { quickstep: 'Quickstep', tonnage: 'Tonnage', plumbline: 'Plumbline', any: 'Any hero', glove: 'Drafting Glove', merge: 'Freight Train' };
const SMASHED: Record<string, string[]> = { meter: ['Free parking!', 'Refund!', 'Time is up!'], camera: ['Smile!', 'No photos!', 'Click!'], billboard: ['Ad blocked!', 'Unsubscribed!', 'Skip ad!'] };
/** Names short enough for a pip, a marker or the map. */
const TURF: Record<District, string> = { foundry: 'Foundry', docks: 'Docks', downtown: 'Downtown', oldtown: 'Canals', gardens: 'Gardens', boardwalk: 'Boardwalk' };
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
  /** Which player this screen belongs to. */
  me = 0;
  self(w: World) { return w.players[this.me] ?? w.players[0]; }
  /** Co-op is running. */
  duo = false;
  private mate(w: World) { return this.duo ? w.players.find((q) => q !== this.self(w)) ?? null : null; }
  /** True if something at this spot happened to the partner rather than to you. */
  private theirs(e: GameEvent) { const w = this.world, m = w && this.mate(w); if (!w || !m) return false; const p = this.self(w); return Math.hypot(e.x - m.x, e.z - m.z) < Math.hypot(e.x - p.x, e.z - p.z); }
  private world: World | null = null; private flicked = 0;
  onSettings: () => void = () => {};
  private cards: HTMLElement | null = null; private zone = ''; private rank = 0;

  constructor(private input: Input, private view: View) {
    this.hud = el(`<div class="hud" hidden>
      <div class="hero panel" data-q="hero"><div class="name disp"><span data-q="name"></span><small data-q="special"></small></div>
        <div class="bar"><i data-q="hp"></i><span>HEALTH</span></div><div class="bar merge"><i data-q="merge"></i><span data-q="mergeL">MERGE</span></div>
        <div class="bar pen" data-q="penBar" hidden><i data-q="pen"></i><span data-q="penL">PEN</span></div>
        <div class="bar ink" data-q="inkBar" hidden><i data-q="ink"></i><span data-q="inkL">INK</span></div></div>
      <div class="grip" data-q="grip"><b class="disp">The Levy's grip</b><div class="bar"><u data-q="gripGhost"></u><i data-q="gripB"></i></div>
        <div class="turf" data-q="turf">${(Object.keys(TURF) as District[]).map((d) => `<span data-d="${d}">${TURF[d]}</span>`).join('')}</div><div class="stamps" data-q="stamps" hidden></div></div>
      <div class="job panel" data-q="job" hidden><div class="t disp" data-q="jobT"></div><div class="d" data-q="jobD"></div><div class="bar"><i data-q="jobB"></i></div>
        <div class="foe" data-q="foe" hidden><b data-q="foeT"></b><div class="bar"><i data-q="foeB"></i></div></div></div>
      <div class="score"><div class="n disp" data-q="score">0</div><div class="c disp" data-q="combo"></div><div class="s" data-q="solved"></div></div>
      <div class="style disp" data-q="style" hidden><span data-q="styleT"></span><div class="bar"><i data-q="styleB"></i></div></div>
      <div class="lines" data-q="lines"></div><div class="slow" data-q="slow"></div>
      <button class="round mute" data-q="mute" aria-label="Sound on or off">♪</button><button class="round pausebtn" data-q="pause" aria-label="Pause">II</button>
      <canvas class="map" width="304" height="304" data-q="map"></canvas>
      <div class="cross" data-q="cross" hidden><i></i><i></i><i></i><i></i></div>
      <div class="touch" data-q="touch"><div class="zone" data-q="zone"></div><div class="zone look" data-q="look"></div><div class="stick" data-q="stick" style="left:92px;top:calc(100% - 88px)"><i></i></div>
        <button class="pad big" data-btn="Attack" style="right:22px;bottom:20px" data-q="tAttack">Hit</button>
        <button class="pad" data-btn="Special" style="right:120px;bottom:16px" data-q="tSpecial">Slip</button>
        <button class="pad" data-btn="Jump" style="right:104px;bottom:88px">Jump</button>
        <button class="pad" data-btn="Dodge" style="right:22px;bottom:118px">Dodge</button>
        <button class="pad" data-btn="Down" style="right:174px;bottom:82px" data-q="tDown">Down</button>
        <button class="pad" data-btn="Merge" style="right:92px;bottom:158px" data-q="tMerge">Merge</button>
        <button class="pad" data-btn="Glove" style="right:190px;bottom:10px" data-q="tGlove">Draft</button></div>
      <div class="kit" data-q="kit" hidden></div>
      <div class="feed" data-q="feed"><div class="tip panel" data-q="tip" hidden></div><div class="place disp" data-q="place"></div></div></div>`);
    this.root.append(this.hud, el('<div class="screen turn"><div class="disp">Turn your phone sideways to play</div></div>'));
    for (const n of this.hud.querySelectorAll<HTMLElement>('[data-q]')) this.q[n.dataset.q!] = n;
    this.kit = BLUEPRINTS.map((b, i) => {
      const n = el<HTMLButtonElement>(`<button aria-label="${b}"><b>${({ planes: '➤', hammer: '◼', cannon: '◉', wall: '▬', ramp: '◢', spring: '⌁' } as Record<string, string>)[b]}</b><span class="disp">${b}</span></button>`);
      n.addEventListener('pointerdown', (e) => { e.stopPropagation(); input.select(i); });
      this.q.kit.append(n);
      return n;
    });
    this.arrows = [0, 1, 2, 3, 4, 5, 6, 7].map(() => { const n = el('<div class="mark" hidden><i></i><span></span></div>'); this.hud.append(n); return n; });
    // Callouts, tips and place names. On phones they stack up under the health panel, which grows as heroes gain bars.
    this.hud.append(this.q.feed);
    new ResizeObserver(() => { this.q.feed.style.top = `${this.q.hero.offsetTop + this.q.hero.offsetHeight + 10}px`; }).observe(this.q.hero);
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
    this.world = w;
    const own = this.self(w), ride = w.players.find((o) => o.id === own.rider), p = ride ?? own, q = this.q, mate = this.mate(w);
    this.text('name', ride ? 'Gunner' : NAMES[p.hero]);
    this.text('special', ride ? 'Partner steers' : p.hero === 'plumbline' ? `Next: ${TOOL_NAMES[TOOLS[p.tool]]}` : p.spCd > 0 ? `Special ${Math.ceil(p.spCd)}` : 'Special ready');
    q.penBar.hidden = p.hero !== 'plumbline'; this.fill('pen', p.pen); q.penBar.classList.toggle('debt', p.dry); this.text('penL', p.dry ? 'PEN DRY. HIT WITH A TOOL' : 'PEN');
    q.cross.hidden = p.hero !== 'plumbline' || p.ko > 0 || !!w.offer; q.cross.classList.toggle('on', p.lock >= 0); q.cross.classList.toggle('dry', p.dry);
    this.fill('hp', p.hp / T.playerHp);
    this.fill('merge', p.hero === 'freight' ? p.fuseT / (T.freight.time + lv(w, 'carriage') * 5) : w.meter / 100);
    const full = w.meter >= 100 && p.hero !== 'freight';
    this.text('mergeL', p.hero === 'freight' ? `MERGED ${Math.ceil(p.fuseT)}s` : full ? (mate ? (Math.hypot(mate.x - p.x, mate.y - p.y, mate.z - p.z) > T.merge.range ? 'GET CLOSE TO MERGE' : mate.mergeT > 0 ? 'PARTNER IS READY' : 'BOTH PRESS MERGE') : 'READY TO MERGE') : 'MERGE');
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
    this.text('solved', `${w.tokens} tokens`); this.grip(w);
    const rank = styleRank(w);
    q.style.hidden = w.style < 4 && !rank; this.text('styleT', RANKS[rank] || 'Style'); this.fill('styleB', w.style / 100); q.style.dataset.rank = String(rank);
    if (rank > this.rank) { q.style.classList.remove('pop'); void q.style.offsetWidth; q.style.classList.add('pop'); }
    this.rank = rank;
    q.lines.style.opacity = String(Math.max(0, Math.min(0.8, (Math.hypot(p.vx, p.vz) - 22) / 20)));
    q.slow.style.opacity = w.slow > 0 ? '1' : '0';
    const zone = p.y < 60 && !isWater(p.x, p.z) ? DISTRICT_NAMES[districtAt(p.x, p.z)] : this.zone;
    if (zone !== this.zone) { const m = standing(w, p.x, p.z), ours = isFree(w, p.x, p.z); this.zone = zone; q.place.classList.toggle('ours', ours); this.text('place', m === 'loved' ? `${zone} loves you` : m === 'feared' ? `${zone} fears you` : ours ? `${zone}, toll-free` : zone); q.place.classList.remove('pop'); void q.place.offsetWidth; q.place.classList.add('pop'); }
    this.offer(w);
    this.job(w);
    this.point(w);
    this.minimap(w);
    this.tips(w, dt);
  }

  /** The one thing to watch: how much of the city the Levy still holds. It jolts whenever it drops. */
  private grip(w: World) {
    const n = this.q.grip; n.hidden = w.phase !== 'city';
    this.turf(w);
    if (w.grip === this.held) return;
    const lost = this.held - w.grip; this.held = w.grip;
    this.fill('gripB', w.grip / 100); this.fill('gripGhost', w.grip / 100);
    if (lost > 0) { n.classList.remove('hit', 'big'); void n.offsetWidth; n.classList.add(lost > 5 ? 'big' : 'hit'); }
  }
  private held = 100;

  /** Six districts: who holds each, which are about to be lost, and how many failed jobs are on the record. */
  private turf(w: World) {
    const risk = this.risk(w);
    for (const n of this.q.turf.children as Iterable<HTMLElement>) { const d = n.dataset.d as District, s = `${w.free.includes(d) ? 'ours' : ''}${risk.includes(d) ? ' risk' : ''}`.trim(); if (n.className !== s) n.className = s; }
    const most = noticesMax(w), t = w.final ? 'Final notice' : w.notices ? `Notice ${w.notices} of ${most}` : '';
    this.q.stamps.hidden = !t; this.q.stamps.classList.toggle('last', w.final || w.notices === most - 1); this.text('stamps', t);
  }
  /** Free districts with a call that is about to run out. */
  private risk(w: World) { return w.crimes.filter((c) => c.wait && c.after <= 0 && c.kind !== 'duel' && w.free.includes(c.home) && patience(w, c) < 25).map((c) => c.home); }

  /** The opening line: who they are and what to do about it. Play carries on underneath. */
  opening() {
    this.hud.querySelectorAll('.shout').forEach((n) => n.remove());
    const n = el('<div class="shout opening disp"><small>The Levy charges for everything</small>Break their stuff</div>');
    this.q.feed.prepend(n); this.tipT = 3.4; this.q.tip.hidden = true; setTimeout(() => n.remove(), 3400);
  }

  /** Three upgrade cards. The city is frozen until one is taken. */
  private offer(w: World) {
    if (!w.offer) { this.cards?.remove(); this.cards = null; return; }
    if (this.cards) return;
    const picker = chooser(w), mine = picker === this.self(w), hint = this.input.device === 'pad' ? ['X', 'Y', 'B'] : ['1', '2', '3'];
    this.cards = el(`<div class="screen offer"><div class="deal"><h2 class="disp">${mine ? 'Pick an upgrade' : `${NAMES[picker.base]} is choosing`}</h2><div class="cards">${w.offer.map((id, i) => {
      const u = byId(id), n = lv(w, id);
      const pair = partners(w, id)[0], fuse = u.from ? `${byId(u.from[0]).name} + ${byId(u.from[1]).name}` : '';
      return `<button${mine ? '' : ' disabled'} class="up ${u.for}${u.from ? ' fusion' : ''}${u.cost ? ' bargain' : ''}" data-i="${i}"><small>${u.from ? 'Fusion' : u.cost ? "Devil's bargain" : KINDS[u.for]}</small><b class="disp">${u.name}</b><p>${u.text}</p>${u.cost ? `<p class="cost"><b>The catch:</b> ${u.cost}</p>` : ''}${pair && !n ? `<p class="pair${lv(w, pair.other) ? ' on' : ''}">${lv(w, pair.other) ? `Completes ${pair.into.name}!` : `Fuses with ${byId(pair.other).name}`}</p>` : ''}<em>${fuse || (u.cost ? 'For the rest of the run' : n ? `Level ${n + 1} of ${u.max}` : 'New')}</em>${this.input.device === 'touch' || !mine ? '' : `<kbd>${hint[i]}</kbd>`}</button>`;
    }).join('')}</div></div></div>`);
    if (mine) for (const b of this.cards.querySelectorAll<HTMLElement>('.up')) b.addEventListener('click', () => { this.input.choose(+b.dataset.i!); this.onPicked(); });
    this.root.append(this.cards);
  }

  private job(w: World) {
    const b = w.boss, q = this.q, adj = w.enemies.find((e) => e.kind === 'lieutenant' && e.variant === 2 && e.state !== 'down');
    q.foe.hidden = !adj; q.job.classList.remove('calls');
    if (adj) { this.text('foeT', `The Adjuster. Ready for ${MOVES[w.rival.guard]}`); this.fill('foeB', adj.hp / adj.max); if (!w.crimes.some((c) => c.after <= 0)) { q.job.hidden = false; this.text('jobT', 'Unfinished business'); this.text('jobD', w.rival.seen === 3 ? 'Settle it for good' : 'Drive them off'); this.fill('jobB', 1); return; } }
    if (b && b.state !== 'dead') {
      const open = isOpenCore(b), toll = b.kind === 'toll';
      q.job.hidden = false; this.text('jobT', BOSSES[b.kind][0]);
      const left = w.chances < 0 ? '' : w.chances ? `. ${w.chances} knockout${w.chances > 1 ? 's' : ''} left` : '. Out of chances';
      this.text('jobD', (toll ? (open ? 'Core exposed! Hit it with everything' : 'Smash the three coin tanks') : open ? `Engine open! ${Math.max(0, Math.ceil(T.impounder.downTime - b.t))}s to hit it` : b.state === 'pull' ? 'Magnet on! Get away from it' : b.rise ? 'It got up again. Break the legs' : 'Break all four legs') + left);
      this.fill('jobB', open || (!toll && b.rise) ? b.core / b.coreMax : b.tanks.reduce((s, t) => s + Math.max(0, t), 0) / (b.tankMax * b.tanks.length));
      return;
    }
    if (w.trial) {
      const t = TRIALS[w.trial.i];
      q.job.hidden = false; this.text('jobT', t.name); this.text('jobD', `Gate ${w.trial.gate + 1} of ${t.gates.length}`); this.fill('jobB', w.trial.t / t.time);
      return;
    }
    if (w.final && w.phase === 'city') { q.job.hidden = false; this.text('jobT', 'Final notice'); this.text('jobD', 'The boss is on its way to the plaza, and it is furious'); this.fill('jobB', 1 - w.bossT / T.notice.delay); return; }
    const live = w.crimes.filter((c) => c.after <= 0), c = live.find((k) => !k.wait);
    q.job.hidden = !live.length && w.grip > 0; if (!c && live.length && !live.some((k) => k.kind === 'duel')) q.job.classList.add('calls');
    if (!live.length) { if (w.grip <= 0) { this.text('jobT', 'Their grip is broken'); this.text('jobD', 'Something big is coming to the plaza'); this.fill('jobB', 1); } return; }
    if (!c) {
      const duel = live.find((k) => k.kind === 'duel');
      this.text('jobT', duel ? LTS[w.cast[w.act % 2]] : live.length > 1 ? 'Two calls. Pick one' : w.solved || w.lost ? 'Call coming in' : 'Trouble ahead');
      this.text('jobD', duel ? 'is waiting for you' : this.input.device === 'touch' ? live.map((k) => (live.length > 1 ? `${JOBS[k.kind][0]}: ${TURF[k.home]}, ${PAYS_SHORT[k.reward]}` : `${this.stake(w, k)}. ${PAYS[k.reward]}`)).join('\n') : live.length > 1 ? 'Follow a marker to take the job' : 'Follow the gold marker'); this.fill('jobB', 1);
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
    if (c.kind === 'ship') { const n = c.spots.filter((s) => !s.done).length, tied = castingOff(c); d = `${n} engine${n > 1 ? 's' : ''} to smash. ${tied ? `Casts off in ${Math.ceil(tied)}s` : `Out of the bay in ${Math.ceil(timeLeft(c))}s`}`; }
    if (c.kind === 'chase') d = `Catch them ${c.waves === T.crimes.chase.catches ? `${c.waves} times` : c.waves > 1 ? `${c.waves} more times` : 'once more'}. ${left}s left`;
    if (c.kind === 'press') { const n = stoking(w, c); d = `Smash the furnace. Pressure ${Math.floor(c.gauge)}%${n ? `, ${n} stoking it` : ''}`; }
    if (c.kind === 'heist') d = c.waves ? `Vault ${Math.floor(c.gauge)}% drilled. ${w.enemies.filter((e) => e.crime === c.id && e.state !== 'down').length} robbers left` : `Stop the getaway van. ${left}s left`;
    if (c.kind === 'wheel') { const n = riders(c).length, m = motors(c).length; d = `${n} rider${n > 1 ? 's' : ''} to catch. ${m ? `Speed ${Math.floor(c.gauge)}%, ${m} motor${m > 1 ? 's' : ''} running` : `Motors off. ${left}s left`}`; }
    if (c.kind === 'march') { const by = heldBy(w, c); d = `${Math.floor(c.gauge)}% of the way. ${by === 'barricade' ? 'Smash the barricade' : by ? 'Crooks in the way' : `${left}s left`}`; }
    const surge = c.kind === 'duel' && w.enemies.find((e) => e.crime === c.id && e.variant === 3 && e.kind === 'lieutenant');
    if (surge) d = `Going rate ×${surge.rate.toFixed(1)}. Solid hits bring it down`;
    if (c.kind === 'duel') { const boss = w.enemies.find((e) => e.crime === c.id && e.kind === 'lieutenant'); if (boss) v = boss.hp / boss.max; }
    if (c.twist) d += `. ${TWISTS[c.twist]}`;
    this.text('jobT', c.kind === 'duel' ? LTS[w.enemies.find((e) => e.crime === c.id && e.kind === 'lieutenant')?.variant ?? 0] : JOBS[c.kind][0]); this.text('jobD', d); this.fill('jobB', v);
  }

  /** Markers that sit over a goal, or slide along the screen edge when it is out of view. */
  private point(w: World) {
    const p = this.self(w), W = this.root.clientWidth, H = this.root.clientHeight, small = H < 520;
    type Spot = { x: number; y: number; z: number; label: string; tone: string };
    let spots: Spot[] = [];
    if (w.boss) spots.push({ x: w.boss.x, y: 13, z: w.boss.z, label: '', tone: 'hot' });
    else if (w.trial) { const g = TRIALS[w.trial.i].gates[w.trial.gate]; spots.push({ x: g.x, y: g.y + 5.6, z: g.z, label: '', tone: 'gold' }); }
    else {
      const on = w.crimes.find((c) => c.after <= 0 && !c.wait);
      for (const c of w.crimes) {
        if (c.after > 0 || (on && c !== on)) continue;
        if (!c.wait && (c.kind === 'locks' || c.kind === 'roofs' || c.kind === 'ship')) spots.push(...c.spots.filter((s) => !s.done && (c.kind !== 'ship' || Math.hypot(s.x - this.self(w).x, s.z - this.self(w).z) > 6)).map((s) => ({ x: s.x, y: s.y + (c.kind === 'ship' ? 2.4 : 4), z: s.z, label: '', tone: 'gold' })));
        else if (!c.wait && c.kind === 'parcel' && c.carrier >= 0) spots.push({ x: c.spots[0].x, y: 7, z: c.spots[0].z, label: 'Drop it here', tone: 'gold' });
        else if (!c.wait && c.kind === 'wheel') spots.push(...(motors(c).length ? motors(c).map((s) => ({ x: s.x, y: s.y + 3.4, z: s.z, label: '', tone: 'hot' })) : riders(c).sort((a, b) => a.y - b.y).slice(0, 2).map((s) => ({ x: s.x, y: s.y + 2, z: s.z, label: '', tone: 'gold' })))); // one thing at a time, or they pile up
        else if (!c.wait && c.kind === 'heist' && c.waves) spots.push({ x: BANK.x, y: 5, z: BANK.z - 1.5, label: '', tone: 'gold' });
        else spots.push({ x: c.x, y: c.kind === 'blimp' || c.kind === 'chase' ? c.y + 4 : c.kind === 'duel' ? 6.5 : 5, z: c.z, label: c.wait ? (c.kind === 'duel' ? LTS[w.cast[w.act % 2]] : this.call(w, c)) : '', tone: c.kind === 'duel' ? 'hot' : 'gold' });
      }
      const thief = w.enemies.find((e) => e.bag && e.state !== 'down'); if (thief && !on) spots.push({ x: thief.x, y: thief.y + 4, z: thief.z, label: 'Pickpocket', tone: 'hot' });
      if (!w.gloveFound && !on && w.solved) { const g = GLOVE_SPOTS[w.gloveSpot]; spots.push({ x: g.x, y: 4, z: g.z, label: 'Something violet', tone: 'violet' }); }
    }
    const dist = (s: Spot) => Math.hypot(s.x - p.x, s.z - p.z), m = this.mate(w);
    if (m && m.rider < 0 && p.rider < 0) { const s = { x: m.x, y: m.y + 3.6, z: m.z, label: m.ko > 0 ? 'Partner is down' : m.mergeT > 0 ? 'Wants to merge!' : NAMES[m.hero], tone: m.mergeT > 0 ? 'gold' : 'mate' }; if (dist(s) > 16 || m.ko > 0 || m.mergeT > 0) spots.push(s); }
    spots = spots.sort((a, b) => dist(a) - dist(b)).slice(0, this.arrows.length);
    const taken: { l: number; r: number; t: number; b: number }[] = [], job = this.q.job, jobLow = job.hidden ? 0 : job.offsetTop + job.offsetHeight + 4, jobL = job.hidden ? 0 : job.getBoundingClientRect().left, jobR = jobL + job.offsetWidth;
    const feed = this.input.device === 'touch' && this.q.feed.querySelector('.shout, .tip:not([hidden])') ? this.q.feed.getBoundingClientRect() : null;
    this.arrows.forEach((n, i) => {
      const s = spots[i];
      n.hidden = !s;
      if (!s) return;
      const a = this.view.project(s.x, s.y, s.z), mx = small ? 60 : 90, top = small ? 84 : 120, low = H - (small ? 70 : 110);
      let x = a.x, y = a.y, off = !a.front || x < mx || x > W - mx || y < top || y > low;
      if (off) { // slide round an ellipse in the direction you would have to turn
        const t = a.side; x = W / 2 + Math.sin(t) * (W * 0.36); y = Math.min(H * 0.5 - Math.cos(t) * (H * 0.27), H - (small ? 150 : 236)); // stay clear of the tips
      }
      (n.firstElementChild as HTMLElement).style.transform = off ? `rotate(${a.side}rad)` : 'rotate(3.1416rad)';
      const t = `${s.label ? s.label + '<br>' : ''}${Math.round(dist(s))} m`, m = n.lastElementChild as HTMLElement;
      if (this.lastText.get(m) !== t) { m.innerHTML = t; this.lastText.set(m, t); this.sizes.set(m, [m.offsetWidth, m.offsetHeight]); }
      // The nearest goal keeps its place. Anything that would cover it moves up, out of the way.
      const [wide, high] = this.sizes.get(m) ?? [80, 34], box = () => (off ? { l: x - wide / 2, r: x + wide / 2, t: y - 14, b: y + 19 + high } : { l: x - wide / 2, r: x + wide / 2, t: y - 19 - high, b: y + 14 });
      const b0 = box(); if (b0.t < jobLow && b0.r > jobL && b0.l < jobR) y += jobLow - b0.t; // keep clear of the job panel
      const b1 = box(); if (feed && b1.l < feed.right && b1.t < feed.bottom && b1.b > feed.top) x += feed.right + 6 - b1.l; // and of the callouts
      for (let k = 0; k < taken.length; k++) {
        const a2 = box(), hit = taken.find((q) => a2.l < q.r && a2.r > q.l && a2.t < q.b && a2.b > q.t);
        if (!hit) break;
        y -= a2.b - hit.t + 4;
      }
      taken.push(box());
      n.className = `mark ${s.tone}${off ? ' off' : ''}`;
      n.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    });
  }

  /** What a waiting call is, which district it decides, what it pays, and how long it will wait. */
  private call(w: World, c: World['crimes'][number]) {
    const left = Math.ceil(patience(w, c)), late = left <= 25 && w.solved > 0;
    if (this.input.device === 'touch') return `${JOBS[c.kind][0]}${late ? `<br><b>Gone in ${Math.max(0, left)}s</b>` : ''}`; // the job panel has the rest
    return `${JOBS[c.kind][0]}<br>${this.stake(w, c)}<br>${late ? `<b>Gone in ${Math.max(0, left)}s</b>` : PAYS[c.reward]}${c.twist ? `<br>${TWISTS[c.twist]}` : ''}`;
  }

  private stake(w: World, c: World['crimes'][number]) { return `${w.free.includes(c.home) ? 'Defends' : 'Frees'} ${TURF[c.home]}`; }

  private sizes = new Map<HTMLElement, [number, number]>();

  private minimap(w: World) {
    // Turns with the camera, so up on the map is always ahead of you.
    const c = this.map, me = this.self(w), W = 304, zoom = 0.92, yaw = this.view.cam.yaw, s = Math.sin(yaw), k = Math.cos(yaw);
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#3aa3b5'; c.fillRect(0, 0, W, W);
    c.translate(W / 2, W * 0.6); c.rotate(-yaw); c.scale(zoom, zoom);
    c.translate(-(me.x - BOUNDS.x0) * S, -(BOUNDS.z1 - me.z) * S); c.drawImage(this.mapBase, 0, 0);
    const risk = this.risk(w);
    for (const d of DISTRICTS) { c.fillStyle = risk.includes(d) && w.time % 0.8 < 0.4 ? 'rgb(246 191 38 / .55)' : w.free.includes(d) ? 'rgb(0 190 150 / .34)' : 'rgb(211 66 58 / .3)'; c.fill(this.areas[d]); }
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
    for (const m of w.mines) dot(m.x, m.z, 3, '#ffe08a');
    for (const e of w.enemies) if (e.state !== 'down') dot(e.x, e.z, 4, '#ff5b3a');
    for (const q of w.crimes) if (q.after <= 0) { dot(q.x, q.z, 9 + Math.sin(w.time * 7) * 2, q.kind === 'duel' ? '#ff4f7a' : '#f6bf26', true); if (!q.wait) for (const o of q.spots) if (!o.done) dot(o.x, o.z, 6, '#fff6e0'); }
    if (w.boss) dot(w.boss.x, w.boss.z, 13, '#d3423a', true);
    const pal = this.mate(w); if (pal && pal.rider < 0) dot(pal.x, pal.z, 9, TINT[pal.hero], true);
    c.translate(W / 2, W * 0.6); c.rotate(me.facing - yaw); c.beginPath(); c.moveTo(0, -14); c.lineTo(10, 11); c.lineTo(0, 5); c.lineTo(-10, 11); c.closePath();
    c.fillStyle = TINT[me.hero]; c.fill(); c.lineWidth = 4; c.strokeStyle = '#14142a'; c.stroke();
  }

  /** The ground each district covers on the map. */
  private areas = Object.fromEntries(DISTRICTS.map((d) => {
    const path = new Path2D(), add = (x0: number, x1: number, z0: number, z1: number) => path.rect((x0 - BOUNDS.x0) * S, (BOUNDS.z1 - z1) * S, (x1 - x0) * S, (z1 - z0) * S);
    for (let i = 0; i < ROADS_X.length - 1; i++) for (let j = 0; j < ROADS_Z.length - 1; j++) if (districtOf(i, j) === d) add(ROADS_X[i], ROADS_X[i + 1], ROADS_Z[j], ROADS_Z[j + 1]);
    if (d === 'boardwalk') add(ROADS_X[ROADS_X.length - 1], 142, -66, 156);
    return [d, path];
  })) as Record<District, Path2D>;

  /** One-time hints, shown when they become relevant. */
  private tips(w: World, dt: number) {
    if (this.input.device === 'touch' && this.q.feed.querySelector('.shout')) return; // the callout has the space, so the tip waits its turn
    this.tipT -= dt;
    if (this.tipT > 0) return;
    this.q.tip.hidden = true;
    const p = this.self(w), d = this.input.device, key = (k: string, t: string, g: string) => (d === 'touch' ? `<b>${t}</b>` : `<kbd>${d === 'pad' ? g : k}</kbd>`);
    const say = (id: string, when: boolean, html: string) => {
      if (!when || this.tipsSeen.has(id)) return false;
      const brief = d === 'touch'; // small screens get a short line, for a shorter time
      this.tipsSeen.add(id); this.q.tip.innerHTML = brief ? BRIEF[id] ?? html.match(/^.*?[.!](?=\s|$)/)?.[0] ?? html : html; this.q.tip.hidden = false; this.tipT = brief ? 4 : 6.5;
      return true;
    };
    const near = (kind: string) => w.enemies.some((e) => e.kind === kind && e.state !== 'down' && Math.hypot(e.x - p.x, e.z - p.z) < 22), quick = p.base === 'quickstep', line = p.base === 'plumbline', hit = key('Click', 'Hit', 'X'), dodge = key('Shift', 'Dodge', 'B');
    void (say('move', w.time > 0.5 && quick, `Keep moving to build speed. At a sprint you can run up walls and across water. ${hit} dashes into enemies.`)
      || say('hover', w.time > 0.5 && line, `Aim with the crosshair and hold ${hit} for the beam. ${key('Right click', 'Square', 'Y')} drafts a giant tool, and landing one refills your pen.`)
      || say('hover2', w.time > 9 && line, `Hold ${key('Space', 'Jump', 'A')} to rise. Look down and you can fire from the sky.`)
      || say('fly', w.time > 0.5 && !quick && !line, `Hold ${key('Space', 'Jump', 'A')} to fly. ${hit} next to a car picks it up, then throws it.`)
      || say('smash', w.time > 7 && w.phase === 'city' && FIXTURES.some((f, i) => !w.broken[i] && Math.hypot(f.x - p.x, f.z - p.z) < 16 && Math.abs(f.y - p.y) < 9), 'Levy meters, cameras and billboards are all yours to break. Wrecks and stunts loosen their grip too.')
      || say('free', w.free.length > 0 && w.picks < 1, 'You freed a district! You heal faster there, and every free district weakens the boss.')
      || say('late', w.solved > 0 && w.crimes.some((c) => c.wait && c.after <= 0 && c.kind !== 'duel' && patience(w, c) < 25), 'Nobody has answered that call. Leave it too long and the Levy tightens its grip.')
      || say('notice', w.notices > 0 && !w.final, `Failed jobs go on your record. ${noticesMax(w)} notices bring the boss early and angry. Beating a lieutenant clears one.`)
      || say('dodge', w.combo > 1, `${dodge} dodges. Time it as a crook swings and everything slows but you.`)
      || say('mix', w.combo > 7, 'Repeating one move makes it weaker. Mix them up to raise your style and fill the Merge meter faster.')
      || say('enough', w.phase === 'city' && w.havoc > 0 && havocLeft(w) < 0.05 && w.grip > 0, w.act < 2 ? 'You have smashed all you can for now. Take jobs until a lieutenant shows up, and beat them to loosen the rest.' : 'You have smashed all you can. Jobs will finish them off.')
      || say('barrier', near('barrier'), quick ? 'Barrier crooks block from the front. Get behind, strike from the air, or drag them with Slipstream.' : line ? 'Barrier crooks block the beam. Fire down on them from above, or use a tool.' : 'Barrier crooks block from the front. Throw something, or drop on them from above.')
      || say('drone', near('drone'), quick ? `${hit} aims upward by itself, so you can leap at drones.` : 'Fly up to drones, or throw something at them.')
      || say('charger', near('charger'), `Chargers run in a straight line. ${dodge} aside and let them hit a wall.`)
      || say('clerk', near('clerk'), 'The clerk in green protects the crew. Catch the clerk first.')
      || say('repo', near('repo'), `A repo crook aims a winch before firing. When the red line turns thick, ${dodge} off it.`)
      || say('coner', near('coner'), 'Those red cones blow up. Knock crooks into them, and watch your feet.')
      || say('fans', w.fans > 2 && w.solved > 0, 'People are filming. A crowd fills your Merge meter faster, so give them a show.')
      || say('drop', !quick && !line && p.flying && p.y > 6, `${key('Right click', 'Drop', 'Y')} in the air drops like an anvil. Higher hits harder.`)
      || say('slip', quick && w.time > 25, `${key('Right click', 'Slip', 'Y')} is Slipstream. Run past a crowd to drag it along, then fling it.`)
      || say('tram', w.crimes.some((c) => c.kind === 'tram' && !c.wait && c.after <= 0), 'Beat the tram to its nose and push the other way.')
      || say('ship', w.crimes.some((c) => c.kind === 'ship' && !c.wait && c.after <= 0), `Jump aboard and smash the engines. Each one you break slows the ship. ${quick ? 'At a sprint you can cross the water and run up its side.' : 'Knock the crew overboard if they get in the way.'}`)
      || say('chase', w.crimes.some((c) => c.kind === 'chase' && !c.wait && c.after <= 0), 'Use the awnings and washing lines to get up there. Three catches and the loot is yours.')
      || say('crane', w.cranes.some((c) => c.state === 'warn' && Math.abs(c.z - p.z) < 12) && districtAt(p.x, p.z) === 'docks', 'Cranes drop their box on anyone who lingers below. Get out of the red ring, and leave the crooks in it.')
      || say('bounce', BOUNCERS.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 7) && !p.flying && w.time > 12, `Awnings and washing lines are springy. Drop onto one, and hold ${key('Space', 'Jump', 'A')} to go higher.`)
      || say('press', w.crimes.some((c) => c.kind === 'press' && !c.wait && c.after <= 0), 'Hit the furnace while the ram is up, and jump when it shakes. Stokers push the pressure up, so knock them into the metal.')
      || say('heist', w.crimes.some((c) => c.kind === 'heist' && !c.wait && c.after <= 0), 'The less of the vault they drill, the weaker the van will be. Once it goes, chase it down.')
      || say('wheel', w.crimes.some((c) => c.kind === 'wheel' && !c.wait && c.after <= 0), quick || line ? 'Smash the two motors to slow the wheel, then hop up and grab each rider as they swing past.' : 'Smash the two motors to slow the wheel, or fly up and grab the riders one by one.')
      || say('march', w.crimes.some((c) => c.kind === 'march' && !c.wait && c.after <= 0), 'Stay close and the march walks faster. Keep crooks off it, and smash the barricades before it gets there.')
      || say('rides', !p.flying && RIDES.some((r) => Math.hypot(r.x - p.x, r.z - p.z) < 9), 'Step on the teacups to be flung the way you are heading, or on the striker to go straight up. Crooks fly off too, often into the sea.')
      || say('sprinkler', !p.flying && SPRINKLERS.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 10), 'Crooks slip on wet grass. You run faster on it.')
      || say('molten', !p.flying && MOLTEN.some((m) => p.x > m.x0 - 6 && p.x < m.x1 + 6 && p.z > m.z0 - 6 && p.z < m.z1 + 6), quick ? 'Molten metal! Knock crooks in. At a sprint you can skim across it.' : 'Molten metal! Knock crooks in, and stay out of it yourself.')
      || say('traffic', w.solved > 0 && w.phase === 'city' && near('attendant') && districtAt(p.x, p.z) === 'downtown', 'Downtown traffic does not stop for crooks. Knock them into the road.')
      || say('duo', this.duo && w.time > 16, 'You share the Merge meter and the upgrades. You take turns choosing.')
      || say('merge2', this.duo && w.meter >= 100 && p.hero !== 'freight', `Meter full! Get close to your partner, then both press ${key('E', 'Merge', 'RB')}. Whoever presses first steers. The other aims and attacks.`)
      || say('merge', !this.duo && w.meter >= 100 && p.hero !== 'freight', `Meter full! ${key('E', 'Merge', 'RB')} calls in your partner and fuses you into Freight Train.`)
      || say('glove', p.glove, `${key('F', 'Draft', 'RT')} drafts the chosen blueprint in solid light. Spend past empty to overcharge it, if you dare.`)
      || say('chalk', w.solved > 0 && !w.gloveFound, 'Those violet chalk arrows lead somewhere. Follow them.')
      || say('shop', w.tokens >= shopPrice(w) && w.solved > 0, `You have enough tokens for an extra upgrade. Find a ★ cart. Price: ${shopPrice(w)}.`)
      || say('race', TRIALS.some((t, i) => !w.trialsDone[i] && Math.hypot(t.x - p.x, t.z - p.z) < 16), 'Step into the teal hoop to start a race.')
      || say('post', OUTPOSTS.some((o, i) => !w.outposts[i].done && Math.hypot(o.x - p.x, o.z - p.z) < 26), 'A Levy toll booth. Clear the crew to open the road.'));
  }

  shout(big: string, small = '') {
    this.hud.querySelectorAll('.shout').forEach((n) => n.remove());
    const n = el('<div class="shout disp"></div>'); n.textContent = big;
    if (small) { const s = document.createElement('small'); s.textContent = small; n.append(s); }
    this.q.feed.prepend(n); setTimeout(() => n.remove(), 1900);
  }

  private pow(e: GameEvent, text: string, color: string, size: number) {
    const touch = this.input.device === 'touch'; // small screens get smaller words, and fewer at once
    if (touch) size = Math.max(13, size * 0.45);
    if (this.pows.length > (touch ? 2 : 9)) this.pows.shift()!.remove();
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
    const c = this.view.cam, dx = e.x - c.x, dy = e.y + 0.6 - c.y, dz = e.z - c.z, d = Math.hypot(dx, dy, dz) || 1;
    if (this.world && raycast(this.world, c.x, c.y, c.z, dx / d, dy / d, dz / d, d) < d - 0.5) return; // there is a building in the way
    this.said = now;
    const n = el('<div class="bubble"></div>'); n.textContent = text; n.style.left = `${p.x}px`; n.style.top = `${p.y}px`;
    this.hud.append(n); setTimeout(() => n.remove(), 1100);
  }
  private said = 0; private swept = -1e9;

  /** Kick the crosshair when a shot lands, and harder when it finishes someone. */
  private flick(e: GameEvent, down: boolean) {
    const w = this.world, p = w && this.self(w);
    if (!p || p.hero !== 'plumbline' || !(p.beam || p.atkT > 0)) return;
    const near = down || Math.hypot(e.x - p.bx, e.z - p.bz) < 4 || Math.hypot(e.x - p.x, e.z - p.z) < 9, now = performance.now();
    if (!near || (!down && now - this.flicked < 90)) return;
    this.flicked = now;
    this.q.cross.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    for (const i of this.q.cross.children) {
      const at = getComputedStyle(i).transform, to = `${at === 'none' ? '' : at} translateY(${down ? -13 : -6}px)`;
      i.animate([{ transform: to, background: down ? 'var(--hot)' : 'var(--gold)' }, { transform: at === 'none' ? 'none' : at }], { duration: down ? 260 : 130, easing: 'ease-out' });
    }
  }

  events(list: GameEvent[]) {
    const any = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    const turf = list.find((e) => e.k === 'freed' || e.k === 'retake'), where = turf ? DISTRICT_NAMES[turf.s as District] : '';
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
      case 'stunt': this.shout(STUNTS[e.s][0], e.n ? 'New stunt' : 'Stunt'); break;
      case 'finale': this.pow(e, any(['Lights out!', 'And stay down!', 'That is a wrap!']), '#f6bf26', 58); break;
      case 'down': this.flick(e, true); break;
      case 'hit': this.flick(e, false); if (Math.random() < 0.45) this.pow(e, any(['Pock!', 'Thwip!', 'Bonk!', 'Tak!']), '#fff6e0', 24); break;
      case 'heavy': this.flick(e, false); this.pow(e, any(['Ka-chunk!', 'Whomp!', 'Clang!', 'Skrunch!']), '#f6bf26', 38); break;
      case 'hurt': this.pow(e, 'Oof!', '#ff4f7a', 24); break;
      case 'burst': this.pow(e, 'Overload!', '#ff4f7a', 42); break;
      case 'denied': this.pow(e, e.s, '#fff6e0', 20); break;
      case 'merge': this.shout('Freight Train!', 'All power to the wheels'); break;
      case 'glove': this.shout('Drafting Glove', 'If you can sketch it, you can build it'); break;
      case 'smash': this.pow(e, any(SMASHED[e.s]), '#ffd34d', e.s === 'billboard' ? 46 : 32); break;
      case 'crimeStart': if (!this.hud.querySelector('.opening')) this.shout(e.s === 'duel' ? 'One on one!' : JOBS[e.s as CrimeKind][0] + '!'); break;
      case 'freed': if (e.n) { this.shout('Every district is free!', 'Extra upgrade, and a full Merge meter'); this.swept = performance.now(); } break;
      case 'retake': if (e.n < 2) this.shout(e.n ? 'They moved back in' : 'Nobody answered', e.n ? `The Levy took ${where}` : 'The Levy tightens its grip'); break;
      case 'final': this.shout('Final notice!', 'The Levy is sending the boss early'); break;
      case 'beaten': this.shout('Repossessed', 'The city is theirs. For now'); break;
      case 'bargain': this.shout(byId(e.s).name, 'A deal is a deal'); break;
      case 'crimeWon': if (performance.now() - this.swept < 500) break; this.shout(e.s === 'duel' ? 'Lieutenant down!' : 'Case closed', where ? `Toll-free: ${where}` : this.world && this.world.grip <= 0 ? 'The Levy has lost its grip' : 'The Levy is losing its grip'); break;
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
      case 'whirl': if (e.n) this.pow(e, any(['Wheee!', 'Whoooa!', 'Next!']), '#ff8fb0', 34); else if (e.s === 'striker') this.pow(e, 'Ding!', '#f6bf26', 34); break;
      case 'soak': this.pow(e, any(['Splat!', 'Whoops!', 'Slip!']), '#7fe0ff', 30); break;
      case 'motor': this.shout(e.n ? 'Motor down!' : 'Motors off!', e.n ? 'One to go' : 'The wheel is slowing'); break;
      case 'breach': this.pow(e, any(['Clear!', 'Let them through!']), '#f6bf26', 44); break;
      case 'sizzle': this.pow(e, any(e.n ? ['Tsss!', 'Hot hot hot!', 'Yowch!'] : ['Hot foot!', 'Yowch!']), '#ff9a3d', 34); break;
      case 'press': this.pow(e, 'Ka-chunk!', '#f6bf26', 46); break;
      case 'steam': if (e.n) this.shout('Pressure drops!', 'More stokers on the way'); else this.pow(e, 'Jackpot!', '#f6bf26', 58); break;
      case 'getaway': this.shout(e.n ? 'The vault is open!' : 'They are running for it!', 'Stop that van'); break;
      case 'bounce': if (!e.n) this.pow(e, any(['Boing!', 'Sproing!', 'Fwump!']), '#7fe0d8', 26); break;
      case 'creak': if (!e.n && !this.theirs(e)) this.pow(e, 'Look up!', '#ff4f7a', 34); break;
      case 'cargo': this.pow(e, any(['Ka-wham!', 'Special delivery!']), '#ff9a3d', 52); break;
      case 'engine': if (e.n) this.shout('Engine down!', `${e.n} to go`); else this.pow(e, 'Ka-boom!', '#ff9a3d', 54); break;
      case 'horn': this.shout('It is casting off!', 'Smash the engines to slow it down'); break;
      case 'giveslip': this.shout('They slipped away!', e.n > 1 ? `Catch them ${e.n} more times` : 'One more catch'); break;
      case 'spring': this.pow(e, 'Boing!', '#c9a4ff', 30); break;
      case 'crimeLost': this.shout('They got away', `Notice ${e.n} of ${this.world ? noticesMax(this.world) : T.notice.most}${turf && turf.n & 1 ? `. The Levy took ${where}` : ''}`); break;
      case 'backup': this.shout('Backup!', 'The Levy sent more'); break;
      case 'ko': if (this.theirs(e)) this.shout('Partner down', 'They will be back in a moment'); else this.shout('Knocked out', 'Back in a moment'); break;
      case 'bossStart': this.shout(...(BOSSES[e.s as keyof typeof BOSSES].slice(0, 2) as [string, string])); break;
      case 'bossBreak': this.pow(e, 'Ka-ching!', '#f6bf26', 60); break;
      case 'bossDead': this.shout(BOSSES[e.s as keyof typeof BOSSES][2]); break;
    }
  }

  closeScreen() { this.screen?.remove(); this.screen = null; }

  /** A strip across the screen for things that hold up the game, such as a partner's pause. */
  banner(text: string) { this.root.querySelector('.banner')?.remove(); if (text) { const n = el('<div class="banner disp"></div>'); n.textContent = text; this.root.append(n); } }

  /** Everything between the title and a co-op game. `code` fills in the join box, `wait` shows a room or progress. */
  lobbyScreen(on: { host: () => void; join: (code: string) => void; back: () => void }, o: { code?: string; room?: string; wait?: string; error?: string } = {}) {
    if (o.room || o.wait) {
      const link = o.room ? `${location.href.split('#')[0]}#join=${o.room}` : '';
      this.open(`<div class="screen"><div class="card panel lobby"><h2 class="disp">${o.room ? 'Your room' : 'Play together'}</h2>
        ${o.room ? `<div class="code disp">${o.room}</div><p>Send your friend the link, or have them choose Play together and type this code. Keep this page open.</p>` : ''}
        <p class="wait" role="status">${o.wait ?? 'Waiting for your friend'}</p>
        <div class="row">${o.room ? `<button class="btn" data-a="copy">Copy link</button>` : ''}<button class="btn alt" data-a="back">Cancel</button></div></div></div>`, {
        back: on.back,
        copy: () => { const b = this.screen?.querySelector<HTMLElement>('[data-a=copy]'); navigator.clipboard?.writeText(link).then(() => { if (b) b.textContent = 'Link copied'; }, () => { if (b) b.textContent = 'Use the code instead'; }); },
      });
      return;
    }
    this.open(`<div class="screen"><div class="card panel lobby"><h2 class="disp">Play together</h2>
      ${o.error ? '<p class="error" role="alert"></p>' : ''}
      <p>Two players, one city. You are playing as <b>${NAMES[save.hero]}</b>; change that on the title screen. Share the meter, then fuse: one steers, one attacks.</p>
      <div class="two"><div><h3 class="disp">Start a room</h3><button class="btn" data-a="host">Get a code</button></div>
      <form><h3 class="disp"><label for="room">Join a friend</label></h3><div class="row"><input id="room" class="disp" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Code"><button class="btn">Join</button></div></form></div>
      <p class="small">A free service called PeerJS introduces your two browsers, then they connect to each other. That lets each of you see the other's internet address, so play with people you know.</p>
      <button class="btn alt" data-a="back">Back</button></div></div>`, { host: on.host, back: on.back });
    if (o.error) this.screen!.querySelector('.error')!.textContent = o.error;
    const box = this.screen!.querySelector<HTMLInputElement>('#room')!; box.value = o.code ?? ''; if (o.code) box.focus();
    this.screen!.querySelector('form')!.addEventListener('submit', (e) => { e.preventDefault(); if (box.value.trim().length === 5) on.join(box.value); else box.focus(); });
  }

  private open(html: string, on: Record<string, () => void>) {
    this.closeScreen();
    const n = (this.screen = el(html));
    for (const [k, f] of Object.entries(on)) n.querySelector(`[data-a="${k}"]`)?.addEventListener('click', f);
    this.root.append(n);
    n.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }

  titleScreen(low: boolean, on: { play: () => void; quality: () => void; hero: (h: BaseHero) => void; heat: (n: number) => void; duo: () => void }) {
    const again = () => this.titleScreen(low, on), h = save.hero;
    const card = (k: BaseHero, name: string, text: string) => `<button class="pick ${k}${h === k ? ' sel' : ''}" data-a="${k}" aria-pressed="${h === k}"><b class="disp">${name}</b><span>${text}</span></button>`;
    this.open(`<div class="screen title"><div class="in"><div class="logo disp"><span>Merge</span><span>Lane</span></div>
      <p>The Levy charges this city for everything. Pick a hero and break their stuff until they let go.</p>
      <div class="picks">${card('quickstep', 'Quickstep', 'Runs up walls, strikes at speed')}${card('tonnage', 'Tonnage', 'Flies, throws cars, lands hard')}${card('plumbline', 'Plumbline', 'Hovers, fires a beam, drafts giant tools')}</div>
      <div class="row"><button class="btn" data-a="play">Play</button><button class="btn" data-a="duo">Play together</button><button class="btn alt" data-a="how">How to play</button><button class="btn alt" data-a="set">Settings</button><button class="btn alt" data-a="q">Graphics: ${low ? 'light' : 'full'}</button>
      ${maxHeat() ? `<button class="btn alt" data-a="heat">Surcharge: ${save.heat} of ${maxHeat()}</button>` : ''}</div>
      ${save.heat ? `<div class="rules"><b>${SURCHARGES[save.heat - 1][0]}.</b> ${SURCHARGES[save.heat - 1][1]}.${save.heat > 1 ? `<br>Also ${SURCHARGES.slice(0, save.heat - 1).map(([n]) => n.toLowerCase()).join(', ')}.` : ''}</div>` : ''}
      <div class="best">${save.best ? `Best score ${save.best.toLocaleString('en-US')}. ` : ''}${save.rep && toNext() ? `${toNext()} more reputation unlocks an upgrade.` : ''}</div></div></div>`, {
      play: on.play, duo: on.duo, q: on.quality, how: () => this.howScreen(again), set: () => this.settingsScreen(again),
      quickstep: () => { on.hero('quickstep'); again(); }, tonnage: () => { on.hero('tonnage'); again(); }, plumbline: () => { on.hero('plumbline'); again(); },
      heat: () => { on.heat((save.heat + 1) % (maxHeat() + 1)); again(); },
    });
  }

  settingsScreen(back: () => void) {
    const s = settings, touch = this.input.device === 'touch';
    const slide = (k: 'mouse' | 'music' | 'sfx' | 'shake', label: string, lo: number, hi: number) => `<label><span>${label}</span><input type="range" data-s="${k}" min="${lo}" max="${hi}" step="5" value="${Math.round(s[k] * 100)}"><output>${Math.round(s[k] * 100)}%</output></label>`;
    const tick = (k: 'invert' | 'rumble' | 'recorded', label: string) => `<label><span>${label}</span><input type="checkbox" data-s="${k}"${s[k] ? ' checked' : ''}><output></output></label>`;
    this.open(`<div class="screen"><div class="card panel" style="width:min(560px,100%)"><h2 class="disp">Settings</h2><div class="prefs">
      ${slide('mouse', touch ? 'Look speed' : 'Mouse and look speed', 20, 300)}${tick('invert', 'Invert up and down')}${slide('music', 'Music', 0, 100)}${slide('sfx', 'Sound effects', 0, 100)}${tick('recorded', touch ? 'New recorded sounds' : 'New recorded sounds (N)')}${slide('shake', 'Screen shake', 0, 150)}${tick('rumble', touch ? 'Vibration' : 'Gamepad vibration')}</div>
      <button class="btn" data-a="back">Done</button></div></div>`, { back });
    for (const n of this.screen!.querySelectorAll<HTMLInputElement>('[data-s]')) n.addEventListener('input', () => {
      const k = n.dataset.s as keyof typeof s;
      if (k === 'invert' || k === 'rumble' || k === 'recorded') s[k] = n.checked; else { s[k] = +n.value / 100; n.nextElementSibling!.textContent = `${n.value}%`; }
      storeSettings(); this.onSettings();
      if (k === 'rumble' && n.checked) this.input.rumble(0.7, 160);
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
      <p style="font-size:14px"><b>Break the Levy's grip:</b> smash their meters, cameras, billboards and toll booths, wreck cars and show off. Jobs loosen it most and earn upgrades, and some pairs fuse into something wild. Beat two lieutenants and empty the bar, and one of two bosses comes out.</p><p style="font-size:14px"><b>Hold your ground:</b> every job decides a district. Win and it is free: you heal faster there and the boss gets weaker. Fail, or leave a call too long, and the Levy moves back in. ${T.notice.most} failed jobs bring the boss early, and that is a fight you can lose.</p><p style="font-size:14px"><b>Playing together:</b> stand close with a full meter and both press Merge. Whoever pressed first steers, the other aims and attacks. You take turns choosing upgrades.</p><button class="btn" data-a="back">Got it</button></div></div>`, { back });
  }

  pauseScreen(w: World, resume: () => void, quit: () => void, change: () => void) {
    const did = Object.keys(STUNTS).filter((k) => w.stunts[k]).length, again = () => this.pauseScreen(w, resume, quit, change), other = NAMES[HEROES[(HEROES.indexOf(this.self(w).base) + 1) % HEROES.length]], ups = Object.entries(w.up);
    this.open(`<div class="screen"><div class="card panel" style="width:min(620px,100%)"><h2 class="disp">Paused</h2><div class="row"><button class="btn" data-a="go">Resume</button><button class="btn alt" data-a="how">How to play</button><button class="btn alt" data-a="set">Settings</button>${this.self(w).hero === 'freight' ? '' : `<button class="btn alt" data-a="change">Switch to ${other}</button>`}<button class="btn alt" data-a="quit">Quit to title</button></div>
      ${ups.length ? `<h3 class="disp">Your upgrades</h3><ul class="ups">${ups.map(([id, n]) => `<li><b>${byId(id).name}${n > 1 ? ` ×${n}` : ''}</b> ${byId(id).text}${byId(id).cost ? ` <i>${byId(id).cost}</i>` : ''}</li>`).join('')}</ul>` : ''}
      ${w.heat ? `<h3 class="disp">Surcharge ${w.heat}</h3><ul class="ups">${SURCHARGES.slice(0, w.heat).map(([n, t]) => `<li><b>${n}</b> ${t}</li>`).join('')}</ul>` : ''}
      <h3 class="disp">Stunts: ${did} of ${Object.keys(STUNTS).length}</h3><ul class="ups stunts">${Object.entries(STUNTS).map(([k, [name, how]]) => `<li class="${w.stunts[k] ? 'done' : ''}"><b>${name}</b> ${how}</li>`).join('')}</ul></div></div>`, { go: resume, quit, change, how: () => this.howScreen(again), set: () => this.settingsScreen(again) });
  }

  /** The partner left while the results were up, so this player can start their own run. */
  canRestart(again: () => void) { const row = this.screen?.querySelector('.row'); if (!row) return; const b = el('<button class="btn">Play again</button>'); b.addEventListener('click', again); row.querySelector('[data-a=again], span')?.replaceWith(b); }

  endScreen(w: World, old: number, news: string[], again: (() => void) | null, quit: () => void) {
    const m = Math.floor(w.time / 60), s = String(Math.floor(w.time % 60)).padStart(2, '0');
    const lost = w.phase === 'lost', rank = lost ? '' : w.score > 120000 ? 'S' : w.score > 90000 ? 'A' : w.score > 60000 ? 'B' : 'C';
    this.open(`<div class="screen"><div class="card panel" style="width:min(520px,100%)"><div class="rank disp">${rank}</div><h2 class="disp">${lost ? 'The Levy keeps the city' : 'Port Meridian is toll-free'}</h2>${lost ? `<p>${w.final ? 'Too many jobs got away, and the boss finished it.' : 'So close. The boss got the last word.'} You keep the reputation you earned.</p>` : w.final ? '<p>They came early, they came angry, and you still won.</p>' : ''}
      <div class="stats"><span>Score</span><b>${w.score.toLocaleString('en-US')}</b><span>Best score</span><b>${Math.max(old, w.score).toLocaleString('en-US')}${w.score > old ? ' (new!)' : ''}</b><span>Time</span><b>${m}:${s}</b><span>Best combo</span><b>${w.bestCombo}</b><span>Best style</span><b>${RANKS[w.bestStyle] || 'None'}</b><span>Free districts</span><b>${w.free.length} of ${DISTRICTS.length}</b><span>Got away</span><b>${w.lost}</b></div>
      ${news.length ? `<p class="news"><b>Unlocked for next time:</b> ${news.join(', ')}</p>` : ''}
      <div class="row">${again ? `<button class="btn" data-a="again">${lost ? 'Try again' : 'Play again'}</button>` : '<span>Your partner can start another run.</span>'}<button class="btn alt" data-a="quit">Title</button></div></div></div>`, { again: again ?? (() => {}), quit });
  }
}
