import type { GameEvent, World } from '../sim/types';
import { CLIPS, LOOPS } from './clips';
import clipsUrl from './clips.mp3';
import cityUrl from './city.mp3';
import bossUrl from './boss.mp3';
import freightUrl from './freight.mp3';

const SONGS = { city: cityUrl, boss: bossUrl, freight: freightUrl };
type Song = keyof typeof SONGS;
interface Track { data: AudioBuffer | null; level: GainNode; from: AudioBufferSourceNode | null }
/** Recordings with a tune or a long shape, which sound wrong when their pitch wanders. */
const STEADY = new Set(['merge', 'bossStart', 'bossDead', 'ko', 'perfect', 'finale', 'horn', 'alarm', 'press']);

/** Impacts, machines, crowds and the music are recordings. Short tunes are synthesised so they stay in key, and synthesised versions of the rest stand in until the recordings arrive. */
export class Sound {
  private ctx: AudioContext | null = null; private out!: GainNode; private fx!: GainNode; private music!: GainNode; private noise!: AudioBuffer;
  private next = 0; private beat = 0; private last: Record<string, number> = {};
  muted = localStorage.getItem('ml.mute') === '1';

  /** The browser has not let any sound out yet. */
  get waiting() { return this.ctx?.state === 'suspended'; }
  /** Browsers only allow audio after a tap or key press. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    const squash = c.createDynamicsCompressor(); squash.connect(c.destination);
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.5; this.out.connect(squash);
    this.music = c.createGain(); this.music.connect(this.out); this.fx = c.createGain(); this.fx.connect(this.out); this.levels();
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.next = c.currentTime + 0.1;
    this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 1400;
    void this.load(clipsUrl).then((d) => { this.clips = d; }); if (this.recorded) this.ready('city');
  }

  /** Use the recordings. Turned off, everything is synthesised. */
  recorded = true;
  private clips: AudioBuffer | null = null; private lastTake: Record<string, number> = {};
  private tracks: Partial<Record<Song, Track>> = {}; private muffle!: BiquadFilterNode; private song: Song | null = null; private heat = -1; private hushed = false;
  private async load(url: string) { try { const r = await fetch(url); return r.ok ? await this.ctx!.decodeAudioData(await r.arrayBuffer()) : null; } catch { return null; } }

  /** Play a recording if there is one. Returns false if the synthesised version should be used instead. */
  private clip(e: GameEvent): boolean {
    const k = e.k === 'stomp' ? 'shock' : e.k === 'honk' && e.n === 1 ? 'honkTruck' : e.k, takes = CLIPS[k];
    if (!this.recorded || !this.clips || !takes) return false;
    if (k === 'beam' && e.n) return true; // the beam hopping to its next target makes no sound of its own
    // Never the same take twice running, and never at quite the same pitch.
    const was = this.lastTake[k], n = was === undefined || takes.length < 2 ? Math.floor(Math.random() * takes.length) : (was + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length;
    this.lastTake[k] = n;
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(), pitch = STEADY.has(k) ? 1 : 0.91 + Math.random() * 0.18;
    s.buffer = this.clips; s.playbackRate.value = pitch;
    g.gain.value = k === 'splash' && e.n < 1 ? 0.2 : k === 'honk' && e.n === 2 ? 0.6 : 1; // skimming over water is a patter of tiny splashes
    s.connect(g).connect(this.fx); s.start(0, takes[n][0], takes[n][1]);
    return true;
  }

  /** Fetch a track the first time it looks like being needed. */
  private ready(song: Song) {
    if (this.tracks[song]) return;
    const c = this.ctx!, t: Track = (this.tracks[song] = { data: null, level: c.createGain(), from: null });
    t.level.gain.value = 0; t.level.connect(this.music);
    void this.load(SONGS[song]).then((b) => { t.data = b; });
  }

  /** Play the recorded track for this moment. Returns false if there is none yet, so the generated groove should play instead. */
  private roll(w: World | null, song: Song, hot: number, hush: boolean): boolean {
    if (!this.recorded) { this.turnTo(null, 0, false); return false; }
    this.ready('city');
    if (w && (song === 'boss' || w.grip < 45)) this.ready('boss');
    if (w && (song === 'freight' || w.meter > 40)) this.ready('freight');
    const t = this.tracks[song]!;
    if (!t.data) { this.turnTo(null, 0, false); return false; }
    if (!t.from) {
      const s = (t.from = this.ctx!.createBufferSource()), { from, length } = LOOPS[song];
      s.buffer = t.data; s.loop = true; s.loopStart = from; s.loopEnd = from + length;
      if (song === 'city') s.connect(this.muffle).connect(t.level); else s.connect(t.level);
      s.start(0, from);
    }
    this.turnTo(song, hot, hush);
    return true;
  }

  /** Fade over to a track, or to nothing. */
  private turnTo(song: Song | null, hot: number, hush: boolean) {
    if (song === this.song && hot === this.heat && hush === this.hushed) return;
    const now = this.ctx!.currentTime;
    for (const [k, t] of Object.entries(this.tracks) as [Song, Track][]) {
      t.level.gain.setTargetAtTime((k !== song ? 0 : k === 'city' ? [0.7, 0.9, 1][hot] : 1) * (hush ? 0.4 : 1), now, k !== song ? 0.12 : k === 'city' ? 0.3 : 0.03);
      if (song && k !== song && k !== 'city' && t.from) { t.from.stop(now + 0.7); t.from = null; } // the big moments start from the top each time
    }
    if (song === 'city') this.muffle.frequency.setTargetAtTime([1400, 6000, 16000][hot], now, 0.35);
    this.song = song; this.heat = hot; this.hushed = hush;
  }
  toggle() { this.muted = !this.muted; localStorage.setItem('ml.mute', this.muted ? '1' : '0'); if (this.ctx) this.out.gain.value = this.muted ? 0 : 0.5; return this.muted; }

  private want = { music: 0.7, sfx: 1 };
  /** Set the two volumes, each from 0 to 1. */
  volume(music: number, sfx: number) { this.want = { music, sfx }; if (this.ctx) this.levels(); }
  private levels() { this.music.gain.value = this.want.music * 0.49; this.fx.gain.value = this.want.sfx; }

  private tone(type: OscillatorType, f0: number, f1: number, len: number, vol: number, at = 0, to: AudioNode = this.fx) {
    const c = this.ctx!, t = Math.max(c.currentTime, at || c.currentTime), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(to); o.start(t); o.stop(t + len);
  }
  private hiss(f0: number, f1: number, len: number, vol: number, at = 0, to: AudioNode = this.fx, type: BiquadFilterType = 'bandpass') {
    const c = this.ctx!, t = Math.max(c.currentTime, at || c.currentTime), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = 0.9;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.5); s.stop(t + len);
  }
  private tune(notes: number[], gap: number, type: OscillatorType = 'triangle', vol = 0.25) {
    notes.forEach((n, i) => this.tone(type, 220 * 2 ** (n / 12), 220 * 2 ** (n / 12), gap * 2.2, vol, this.ctx!.currentTime + i * gap));
  }

  events(list: GameEvent[]) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (const e of list) {
      if (now - (this.last[e.k] ?? -1) < (e.k === 'crack' || e.k === 'sturdy' ? 0.09 : 0.045)) continue; // avoid stacking identical sounds
      this.last[e.k] = now;
      if (this.clip(e)) continue;
      const v = 0.94 + Math.random() * 0.12;
      switch (e.k) {
        case 'hit': this.tone('square', 240 * v, 90, 0.09, 0.2); this.hiss(1800, 500, 0.08, 0.3); break;
        case 'heavy': this.tone('sawtooth', 170 * v, 45, 0.2, 0.35); this.hiss(1200, 200, 0.18, 0.5); break;
        case 'hurt': this.tone('sawtooth', 320, 110, 0.18, 0.22); break;
        case 'ko': this.tune([7, 3, 0, -5], 0.13, 'square', 0.13); break;
        case 'dash': this.hiss(700, 3600, 0.15, 0.32); break;
        case 'boost': this.hiss(300, 1500, 0.4, 0.5); this.tone('sawtooth', 90, 210, 0.4, 0.2); break;
        case 'swing': this.hiss(1100, 400, 0.12, 0.16); break;
        case 'finish': this.tone('sine', 190, 34, 0.42, 0.9); this.hiss(3400, 240, 0.3, 0.6); this.tone('square', 130, 48, 0.22, 0.3); break;
        case 'charged': this.tone('triangle', 330, 990, 0.16, 0.2); break;
        case 'crack': this.hiss(1500, 220, 0.2, 0.4); this.tone('square', 150 - (1 - e.n) * 50, 52, 0.12, 0.18); break;
        case 'sturdy': this.tone('square', 420, 260, 0.07, 0.08); break;
        case 'raze': this.tone('sine', 78, 22, 1.5, 1); this.hiss(900, 70, 1.7, 0.8); this.hiss(3200, 300, 0.5, 0.35); break;
        case 'rubble': this.tone('sine', 62, 20, 0.9, 1); this.hiss(520, 60, 1.3, 0.7); break;
        case 'bonk': this.tone('sine', 520 * v, 170, 0.16, 0.22); this.tone('triangle', 900 * v, 1500, 0.2, 0.07); break;
        case 'milestone': this.tune([0, 4, 7, 12], 0.07); break;
        case 'flat': this.tune([0, 4, 7, 12, 16, 19, 24], 0.09); break;
        case 'jump': this.tone('triangle', 260 * v, 480, 0.12, 0.13); break;
        case 'grab': this.tone('square', 130, 190, 0.1, 0.16); break;
        case 'throw': this.hiss(500, 1700, 0.22, 0.32); break;
        case 'slam': this.tone('sawtooth', 620, 140, 0.25, 0.14); break;
        case 'shock': case 'stomp': this.tone('sine', 130, 32, 0.5, 0.75); this.hiss(500, 80, 0.45, 0.6, 0, this.fx, 'lowpass'); break;
        case 'crash': this.hiss(2600, 160, 0.42, 0.55); this.tone('square', 95, 38, 0.3, 0.25); break;
        case 'swap': this.tune([12, 19], 0.05, 'triangle', 0.18); break;
        case 'merge': this.tone('sawtooth', 70, 420, 0.7, 0.3); this.tune([0, 7, 12, 16, 19, 24], 0.08, 'square', 0.13); break;
        case 'unmerge': this.hiss(2400, 200, 0.6, 0.4); break;
        case 'build': this.tune([24, 31, 36], 0.035, 'sine', 0.16); break;
        case 'fizzle': this.tone('sine', 900, 300, 0.2, 0.08); break;
        case 'burst': this.tone('sawtooth', 500, 40, 0.5, 0.35); this.hiss(3000, 150, 0.5, 0.5); break;
        case 'glove': this.tune([12, 16, 19, 24, 28, 31, 36], 0.09, 'triangle', 0.24); break;
        case 'splash': this.hiss(900, 300, e.n < 1 ? 0.08 : 0.4, e.n < 1 ? 0.07 : 0.4); break;
        case 'down': this.tone('square', 420 * v, 120, 0.2, 0.1); break;
        case 'coin': this.tone('square', 990, 990, 0.06, 0.09); this.tone('square', 1320, 1320, 0.16, 0.09, now + 0.06); break;
        case 'backup': case 'crimeStart': this.tune([7, 12, 7, 12], 0.12, 'square', 0.12); break;
        case 'crimeWon': this.tune([0, 4, 7, 12, 16], 0.09, 'triangle', 0.26); break;
        case 'crimeLost': this.tune([4, 1, -3], 0.18, 'triangle', 0.22); break;
        case 'smash': this.hiss(3400, 500, 0.22, 0.42); this.tone('square', 1175 * v, 1175, 0.06, 0.1, now + 0.05); this.tone('square', 1568 * v, 1568, 0.18, 0.1, now + 0.11); break;
        case 'bossStart': this.tone('sawtooth', 60, 40, 1.6, 0.5); this.tune([-12, -11, -12, -6], 0.3, 'sawtooth', 0.14); break;
        case 'bossBreak': this.hiss(4000, 200, 0.7, 0.55); this.tune([24, 19, 28, 16, 31], 0.05, 'square', 0.1); break;
        case 'bossDead': this.tone('sine', 110, 24, 1.6, 0.9); this.hiss(2400, 60, 1.6, 0.7); break;
        case 'slip': this.hiss(300, 2600, 0.7, 0.35); break;
        case 'shoot': this.tone('triangle', 900 * v, 260, 0.1, 0.14); break;
        case 'dodge': this.hiss(900, 2600, 0.13, 0.22); break;
        case 'perfect': this.tone('sine', 1400, 180, 0.7, 0.3); this.hiss(5000, 300, 0.6, 0.25); break;
        case 'block': this.tone('square', 640 * v, 420, 0.07, 0.14); this.hiss(3200, 2200, 0.05, 0.25); break;
        case 'ward': this.tone('sine', 1100, 1300, 0.1, 0.1); break;
        case 'token': this.tone('square', 1180 + (this.beat % 5) * 90, 1500, 0.07, 0.07); break;
        case 'snack': this.tune([12, 16, 19], 0.06, 'triangle', 0.2); break;
        case 'offer': this.tune([0, 7, 12], 0.07, 'triangle', 0.22); break;
        case 'upgrade': this.tune([12, 19, 24, 31], 0.06, 'square', 0.12); break;
        case 'call': this.tune([19, 24], 0.1, 'triangle', 0.16); break;
        case 'gate': case 'lock': case 'rescue': this.tune([12 + (e.n % 6) * 2, 19 + (e.n % 6) * 2], 0.06, 'triangle', 0.22); break;
        case 'trialStart': this.tune([12, 12, 19], 0.13, 'square', 0.13); break;
        case 'trialWon': case 'outpost': this.tune([12, 16, 19, 24, 28], 0.07, 'triangle', 0.24); break;
        case 'trialLost': this.tune([7, 3], 0.15, 'triangle', 0.18); break;
        case 'spring': this.tone('sine', 180, 900, 0.25, 0.3); break;
        case 'beam': if (!e.n) { this.tone('sawtooth', 1500 * v, 900, 0.22, 0.09); this.hiss(4200, 2600, 0.2, 0.12); } break;
        case 'tool': this.tune([19, 26, 31], 0.03, 'sine', 0.18); this.hiss(500, 2200, 0.2, 0.25); break;
        case 'honk': this.tone('square', e.n === 1 ? 196 : 349, e.n === 1 ? 190 : 345, e.n === 2 ? 0.16 : 0.26, 0.07); this.tone('square', e.n === 1 ? 247 : 440, e.n === 1 ? 240 : 436, e.n === 2 ? 0.16 : 0.26, 0.06); break;
        case 'eek': this.tone('sine', 900 * v, 1500, 0.16, 0.07); break;
        case 'yay': this.tone('triangle', 520 * v, 780, 0.2, 0.1); break;
        case 'boom': this.tone('sine', 110, 26, 0.7, 0.8); this.hiss(2200, 90, 0.7, 0.7); break;
        case 'surprise': case 'truck': this.tune([6, 0, 6, 0], 0.09, 'sawtooth', 0.12); break;
        case 'rival': this.tune([-5, -4, 1, 2, -5], 0.13, 'sawtooth', 0.14); break;
        case 'rivalFled': this.hiss(3000, 300, 0.6, 0.35); this.tune([2, 1, -4], 0.12, 'square', 0.1); break;
        case 'rivalDown': case 'fused': this.tune([0, 7, 12, 19, 24, 31], 0.07, 'square', 0.14); break;
        case 'resist': this.tone('square', 210, 180, 0.12, 0.16); break;
        case 'bag': case 'carry': this.tune([12, 19, 24], 0.06, 'triangle', 0.22); break;
        case 'mine': this.tone('square', 1250, 1250, 0.07, 0.14); this.tone('square', 1250, 1250, 0.07, 0.14, now + 0.16); this.tone('square', 1500, 1500, 0.1, 0.14, now + 0.32); break;
        case 'hook': this.hiss(2600, 700, 0.22, 0.4); this.tone('square', 480, 160, 0.16, 0.18); break;
        case 'surge': this.tone('sawtooth', 90, 360, 0.6, 0.24); break;
        case 'finale': this.tone('sine', 150, 28, 0.9, 0.85); this.hiss(3800, 120, 0.7, 0.55); this.tune([12, 19, 24], 0.09, 'square', 0.12); break;
        case 'stunt': this.tune([19, 24, 31, 36], 0.05, 'triangle', 0.24); break;
        case 'retake': this.tune([3, 2, -4, -9], 0.12, 'sawtooth', 0.11); break;
        case 'tick': this.tone('square', 880, 880, 0.08, 0.14); break;
        case 'extra': this.tune([12, 19, 24], 0.05, 'square', 0.13); break;
        case 'timeup': this.tune([12, 12, 12, 0], 0.16, 'sawtooth', 0.15); this.tone('sine', 110, 34, 1.2, 0.5); break;
        case 'round': this.tune([-12, 0, -5, 7, 0, 12], 0.12, 'sawtooth', 0.14); break;
        case 'bout': this.tune([-12, -5, 0, -12], 0.13, 'sawtooth', 0.15); this.tone('sine', 85, 36, 0.8, 0.45); break;
        case 'boutWon': this.tune([0, 4, 7, 12, 16, 19], 0.07, 'square', 0.13); break;
        case 'star': this.tune([0, 7, 12, 7, 12, 19].slice(0, 2 + e.n).map((n) => n + e.n), 0.07, 'square', 0.13); break;
        case 'squad': this.tune([12, 7, 12, 7, 12], 0.1, 'sawtooth', 0.09); break;
        case 'collector': this.tone('sawtooth', 140, 620, 0.7, 0.16); this.hiss(900, 3200, 0.7, 0.3); break;
        case 'hunter': this.tune([-12, -5, -6, -12, -11, -12], 0.14, 'sawtooth', 0.16); this.tone('sine', 80, 34, 1, 0.5); break;
        case 'hunterDown': this.tune([0, 7, 12, 16, 19, 24], 0.08, 'square', 0.14); break;
        case 'final': this.tune([-12, -11, -12, -11, -6], 0.17, 'sawtooth', 0.16); this.tone('sine', 90, 34, 1.2, 0.5); break;
        case 'beaten': this.tune([7, 3, 0, -5, -12], 0.22, 'sawtooth', 0.13); break;
        case 'bargain': this.tune([0, 1, 6, 12], 0.09, 'sawtooth', 0.12); break;
        case 'creak': this.tone('sawtooth', 190, 120, 0.4, 0.13); this.tone('square', 740, 740, 0.1, 0.09, now + 0.1); this.tone('square', 740, 740, 0.1, 0.09, now + 0.3); break;
        case 'cargo': this.tone('sine', 120, 28, 0.6, 0.8); this.hiss(2800, 140, 0.5, 0.6); this.tone('square', 310, 90, 0.3, 0.16); break;
        case 'whirl': this.tone('triangle', 300, 1100, 0.3, 0.2); this.hiss(900, 3200, 0.3, 0.2); break;
        case 'soak': this.hiss(3800, 900, 0.22, 0.24); this.tone('sine', 500, 180, 0.16, 0.14); break;
        case 'motor': this.tone('sawtooth', 240, 40, 0.8, 0.26); this.hiss(3200, 300, 0.5, 0.45); break;
        case 'breach': this.tone('square', 190, 60, 0.2, 0.22); this.hiss(2400, 260, 0.35, 0.5); break;
        case 'chant': for (let j = 0; j < 3; j++) this.tone('sawtooth', 196, 220, 0.13, 0.05, now + j * 0.24); break;
        case 'sizzle': this.hiss(5200, 1400, 0.5, 0.36); this.tone('triangle', 420, 900, 0.16, 0.12); break;
        case 'press': this.tone('sine', 95, 26, 0.5, 0.75); this.hiss(1800, 200, 0.25, 0.45); this.tone('square', 220, 160, 0.12, 0.12); break;
        case 'steam': this.hiss(6200, 1800, 1, 0.42); break;
        case 'alarm': for (let k = 0; k < 6; k++) this.tone('square', k % 2 ? 660 : 880, k % 2 ? 660 : 880, 0.12, 0.09, now + k * 0.13); break;
        case 'getaway': this.hiss(1500, 2600, 0.7, 0.3); this.tone('sawtooth', 70, 190, 0.9, 0.2); break;
        case 'bounce': this.tone('triangle', 170 * v, 520, 0.2, 0.26); this.hiss(500, 1500, 0.12, 0.16); break;
        case 'horn': this.tone('sawtooth', 110, 108, 1.3, 0.2); this.tone('sawtooth', 138, 136, 1.3, 0.16); break;
        case 'engine': this.tone('sine', 140, 30, 0.6, 0.7); this.hiss(3600, 300, 0.9, 0.55); break;
        case 'giveslip': this.hiss(2600, 400, 0.45, 0.35); this.tune([12, 11, 16], 0.08, 'square', 0.1); break;
        case 'bridge': this.tune([0, 4, 7, 12, 7, 12, 16, 19], 0.11, 'triangle', 0.26); break;
        case 'cross': this.tune([0, 7, 12, 16, 19, 24, 28], 0.09, 'square', 0.13); this.tone('sine', 90, 40, 0.8, 0.4); break;
        case 'leap': this.tone('sawtooth', 90, 640, 1.1, 0.26); this.hiss(500, 3600, 1.2, 0.5); break;
        case 'tired': this.tune([9, 7, 5, 4, 2], 0.09, 'triangle', 0.24); break;
        case 'gun': this.tone('sine', 220, 50, 0.3, 0.45); this.hiss(1600, 300, 0.2, 0.35); this.tone('sine', 1500, 500, 0.9, 0.06, now + 0.1); break;
        case 'turned': this.hiss(3200, 300, 0.5, 0.5); this.tune([12, 19, 24], 0.07, 'square', 0.13); break;
        case 'toppled': case 'uncouple': this.tone('sine', 120, 30, 0.6, 0.7); this.hiss(3000, 160, 0.6, 0.55); this.tone('square', 260, 80, 0.25, 0.18); break;
        case 'disarm': this.tone('square', 880, 220, 0.4, 0.14); this.hiss(3800, 500, 0.3, 0.4); break;
        case 'denied': this.tone('square', 150, 120, 0.12, 0.1); break;
      }
    }
  }

  /** The music. Without the recordings it is a small walking-bass groove, generated bar by bar, that fills out as things heat up. Pausing turns the music down; with no city, as on the title screen, the calm city music plays. */
  groove(w: World | null, paused = false) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, boss = w?.phase === 'boss', fused = w?.players.some((p) => p.hero === 'freight') ?? false;
    const hot = fused ? 3 : boss ? 2 : w?.crimes.some((q) => q.after <= 0 && !q.wait) ? (w.style > 40 ? 2 : 1) : 0, len = 60 / (boss || fused ? 138 : 112) / 2;
    if (this.roll(w, fused ? 'freight' : boss ? 'boss' : 'city', Math.min(2, hot), paused)) return;
    if (paused) { this.next = c.currentTime + 0.1; return; }
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.12) {
      const b = this.beat++, s = b % 8, bar = Math.floor(b / 8) % 4, t = this.next, hz = (n: number) => 55 * 2 ** (n / 12);
      const root = (boss ? [0, 1, 0, -2] : [0, 5, 3, -2])[bar], walk = [0, 0, 7, 3, 10, 7, 12, 10][s];
      if (s % 2 === 0 || hot) this.tone('triangle', hz(root + walk), hz(root + walk), len * 1.5, 0.5, t, this.music);
      if (s % 2 === 1) this.hiss(7000, 5000, 0.04, 0.16, t, this.music, 'highpass');
      if (hot && s % 4 === 0) this.tone('sine', 120, 40, 0.16, 0.8, t, this.music);
      if (hot && s % 4 === 2) this.hiss(1700, 800, 0.11, 0.4, t, this.music);
      if (hot >= 2 && (s * 3 + bar) % 5 < 2) this.tone('square', hz(root + 24 + [0, 3, 7, 10][(s + bar) % 4]), hz(root + 24 + [0, 3, 7, 10][(s + bar) % 4]), len, 0.12, t, this.music);
      this.next += len;
    }
  }
}
