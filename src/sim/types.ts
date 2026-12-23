export type HeroKind = 'quickstep' | 'tonnage' | 'freight';
export type BaseHero = 'quickstep' | 'tonnage';
export type Blueprint = 'ramp' | 'wall' | 'cannon' | 'hammer';
export const BLUEPRINTS: Blueprint[] = ['ramp', 'wall', 'cannon', 'hammer'];

export const Btn = {
  Attack: 1, Special: 2, Jump: 4, Down: 8, Swap: 16, Merge: 32, Glove: 64, NextBlueprint: 128,
} as const;

/** One player's intent for one simulation step. The only thing a remote player needs to send. */
export interface InputFrame {
  /** Desired movement on the ground plane, length 0..1. */
  mx: number; mz: number;
  /** Aim direction, or 0,0 to let the game pick a target. */
  ax: number; az: number;
  buttons: number;
  /** Blueprint index to select, or -1 for no change. */
  blueprint: number;
}
export const NO_INPUT: InputFrame = { mx: 0, mz: 0, ax: 0, az: 0, buttons: 0, blueprint: -1 };

export interface Body {
  id: number;
  x: number; y: number; z: number;
  /** Position one step ago, so drawing can be smoothed between steps. */
  px: number; py: number; pz: number;
  vx: number; vy: number; vz: number;
}

export interface Player extends Body {
  slot: number;
  hero: HeroKind; base: BaseHero;
  facing: number; aimX: number; aimZ: number;
  hp: number; hurtT: number; invuln: number; ko: number;
  ground: boolean; flying: boolean; wall: boolean; wallSpeed: number;
  safeX: number; safeZ: number;
  prev: number;
  atkT: number; atkCd: number; chain: number; chainT: number; dashY: number; keepSpeed: number;
  spT: number; spCd: number; slam: number; slamY: number;
  hits: number[]; ramT: number;
  held: number;
  swapCd: number; mergeT: number; fuseT: number;
  /** In a co-op merge: the driver's id, for the player riding along as the gunner. */
  rider: number;
  glove: boolean; ink: number; bp: number; gloveCd: number;
}

export type EnemyKind = 'attendant' | 'booter' | 'bruiser';
export interface Enemy extends Body {
  kind: EnemyKind; hp: number; facing: number;
  state: 'chase' | 'windup' | 'recover' | 'stun' | 'held' | 'flung' | 'down';
  t: number; crime: number; hurt: number; mad: boolean; ground: boolean;
}

export type PropKind = 'car' | 'crate' | 'barrel' | 'cone';
export interface Prop extends Body {
  kind: PropKind; angle: number; color: number;
  state: 'rest' | 'held' | 'flying'; hp: number; by: number;
  homeX: number; homeZ: number; homeA: number;
}

export interface Build {
  id: number; kind: Blueprint; x: number; y: number; z: number; angle: number;
  scale: number; over: boolean; t: number; life: number; cd: number; hp: number; by: number;
}

export interface Shot extends Body { kind: 'clamp' | 'bolt'; dmg: number; t: number; by: number }
export interface Civ { id: number; x: number; z: number; crime: number; t: number; safe: boolean }

export type CrimeKind = 'van' | 'shakedown' | 'tram';
export interface Crime {
  id: number; kind: CrimeKind; state: 'active' | 'won' | 'lost'; t: number; after: number;
  x: number; z: number; px: number; pz: number; angle: number; speed: number;
  hp: number; limit: number; hurt: number;
  fromI: number; fromJ: number; toI: number; toJ: number; stall: number;
  /** Reinforcement waves still to come in a shakedown. */
  waves: number;
}

export interface Boss {
  id: number; x: number; z: number; px: number; pz: number; angle: number;
  tanks: number[]; core: number; hurt: number;
  state: 'intro' | 'walk' | 'sweepWarn' | 'sweep' | 'coins' | 'stompWarn' | 'stomp' | 'stagger' | 'dead';
  t: number; next: number; arm: number; ring: number; ringHit: number[];
  coins: { x: number; z: number; t: number }[];
}

export type EventKind =
  | 'hit' | 'heavy' | 'hurt' | 'jump' | 'dash' | 'swing' | 'throw' | 'grab' | 'slam' | 'shock' | 'swap'
  | 'merge' | 'unmerge' | 'build' | 'burst' | 'fizzle' | 'glove' | 'splash' | 'ko' | 'down' | 'crash'
  | 'crimeStart' | 'crimeWon' | 'crimeLost' | 'bossStart' | 'bossBreak' | 'bossDead' | 'coin' | 'stomp'
  | 'backup' | 'shoot' | 'slip' | 'denied' | 'boost';
export interface GameEvent { k: EventKind; x: number; y: number; z: number; n: number; s: string }

export interface World {
  seed: number; rng: number; tick: number; time: number; nextId: number;
  phase: 'city' | 'boss' | 'won';
  players: Player[]; enemies: Enemy[]; props: Prop[]; builds: Build[]; shots: Shot[]; civs: Civ[];
  crimes: Crime[]; boss: Boss | null;
  gloveSpot: number; gloveFound: boolean;
  score: number; combo: number; comboT: number; bestCombo: number;
  meter: number; solved: number; lost: number; crimeT: number; bag: CrimeKind[]; bossT: number;
  events: GameEvent[];
}
