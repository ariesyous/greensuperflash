import { T } from '../config/tuning';
import { emit, heal, score } from './combat';
import { newGuns } from './guns';
import { endMerge } from './heroes/merge';
import { dropHeld } from './heroes/tonnage';
import { ENTRY } from './mainland';
import { livesFor } from './modes';
import { ACROSS, nextRandom, stream } from './rng';
import { rule } from './surcharge';
import type { CrimeKind, World } from './types';
import { chooser } from './upgrades';
import { furnish } from './world';

/** What you are asked once the port is won. Staying is first, because it is the safe answer. */
export const CHOICE = ['cash', 'cross'];
export const choosing = (w: World) => w.offer?.[1] === 'cross';
/** Only a classic run has a road out. Everyone on a day's run has to be playing the same thing. */
export const canCross = (w: World) => w.mode === 'classic' && !w.day && w.area === 'port';

export function openBridge(w: World) {
  const p = chooser(w);
  w.offer = [...CHOICE]; w.picks = 0; w.banked = w.score; // won, whatever happens next
  emit(w, 'bridge', p.x, p.y + 2, p.z);
}

export function decide(w: World, n: number) {
  if (n !== 0 && n !== 1) return;
  w.offer = null;
  if (n === 0) w.phase = 'won'; else cross(w);
}

/** A run that ends over there still counts as the win it was when it left. */
export function lose(w: World) {
  w.phase = 'lost';
  if (w.banked >= 0) w.score = Math.max(w.score, w.banked);
}

/** Every job the mainland has. The convoy comes first, since it is right there, and its other two of its own never wait long. */
export function bagWest(w: World): CrimeKind[] {
  const s = stream(w.seed, ACROSS, w.bags++), mix = (list: CrimeKind[]) => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(nextRandom(s) * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
  const own = mix(['runaway', 'breakin']), rest = mix(['shakedown', 'locks', 'roofs', 'blimp', 'van', 'party']);
  return ['convoy', own[0], rest[0], own[1], ...rest.slice(1)];
}

/** Over the bridge with everything you have learned, everything you have earned, and everyone still after you. */
function cross(w: World) {
  const B = T.bridge;
  w.area = 'mainland'; w.banked = w.score; w.phase = 'city';
  w.boss = null; w.bossT = 0; w.chances = -1; w.final = false; w.notices = 0; w.finale = 'chief';
  w.grip = B.grip; w.havoc = 0; w.act = 1; w.bout.before = w.solved - T.crimes.perAct; w.free = []; w.swept = false;
  w.cast = [w.cast[0], [0, 1, 3].find((v) => !w.cast.includes(v)) ?? 0]; // the lieutenant you have not met yet
  w.enemies = []; w.builds = []; w.shots = []; w.zones = []; w.mines = []; w.trucks = []; w.crimes = []; w.civs = []; w.pickups = []; w.props = []; w.trial = null; w.dark = 0; w.walls = {}; w.falls = [];
  w.wanted.hunter = 0; w.wanted.squad = 14; w.wanted.hunt = 12; w.crimeT = B.delay; // a few quiet seconds on the bridge
  w.bag = bagWest(w); w.trail = [{ x: ENTRY.x - 70, z: ENTRY.z, kind: '', reward: 'tokens' }];
  if (w.lives >= 0) w.lives = Math.min(livesFor(w.mode, rule(w, 'count'), w.players.length), w.lives + 1); // a win is worth a second wind
  for (const f of w.folk) { f.y = f.py = -50; }
  for (const p of w.players) {
    dropHeld(w, p); if (p.hero === 'freight') endMerge(w, p);
    p.ko = 0; p.hp = Math.max(p.hp, 1); heal(w, p, T.playerHp); p.x = p.px = p.safeX = ENTRY.x; p.z = p.pz = p.safeZ = ENTRY.z + (p.slot * 2 - (w.players.length - 1)) * 1.5; p.y = p.py = 0; p.vx = p.vy = p.vz = 0;
    p.facing = -Math.PI / 2; p.flying = p.wall = false; p.slam = 0; p.atkT = p.spT = 0; p.invuln = 2; p.rider = -1; p.beam = false;
  }
  if (!w.gloveFound) { w.gloveFound = true; for (const p of w.players) p.glove = true; } // it was hidden back in the port, so take it along
  w.guns = newGuns(1 + rule(w, 'skin') * T.surcharge.job);
  furnish(w); w.picks += B.picks; w.offerT = B.offer;
  emit(w, 'cross', ENTRY.x, 3, ENTRY.z);
}

/** The Levy has nobody left to send. */
export function finished(w: World) { score(w, T.bridge.bonus); w.phase = 'won'; }
