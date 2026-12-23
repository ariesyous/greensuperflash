export type HeroKind = 'quickstep' | 'tonnage' | 'freight';
export type BaseHero = 'quickstep' | 'tonnage';
export type Blueprint = 'ramp' | 'wall' | 'cannon' | 'hammer' | 'spring' | 'planes';
export const BLUEPRINTS: Blueprint[] = ['planes', 'hammer', 'cannon', 'wall', 'ramp', 'spring'];

export const Btn = {
  Attack: 1, Special: 2, Jump: 4, Down: 8, Swap: 16, Merge: 32, Glove: 64, NextBlueprint: 128, Dodge: 256,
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
  /** Which offered upgrade to take (0 to 2), or -1. */
  pick: number;
}
export const NO_INPUT: InputFrame = { mx: 0, mz: 0, ax: 0, az: 0, buttons: 0, blueprint: -1, pick: -1 };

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
  atkT: number; atkCd: number; chain: number; chainT: number; keepSpeed: number; move: Tag;
  spT: number; spCd: number; slam: number; slamY: number;
  dodgeT: number; dodgeCd: number; focus: number; echoT: number; echoR: number;
  hits: number[]; ramT: number;
  held: number;
  swapCd: number; mergeT: number; fuseT: number;
  /** In a co-op merge: the driver's id, for the player riding along as the gunner. */
  rider: number;
  glove: boolean; ink: number; bp: number; gloveCd: number; autoT: number; wind: boolean;
}

/** What kind of move landed a hit. Repeating one makes it weaker, mixing them makes them stronger. */
export type Tag = 'dash' | 'air' | 'slip' | 'throw' | 'punch' | 'slam' | 'charge' | 'counter' | 'draft' | 'ram' | 'burn' | 'env';

export type EnemyKind = 'attendant' | 'booter' | 'bruiser' | 'barrier' | 'drone' | 'charger' | 'clerk' | 'lieutenant';
export interface Enemy extends Body {
  kind: EnemyKind; hp: number; max: number; facing: number;
  state: 'chase' | 'windup' | 'recover' | 'stun' | 'held' | 'flung' | 'down' | 'charge';
  t: number; crime: number; hurt: number; mad: boolean; ground: boolean;
  elite: boolean; ward: boolean; variant: number; next: number; dx: number; dz: number;
}

export type PropKind = 'car' | 'crate' | 'barrel' | 'cone';
export interface Prop extends Body {
  kind: PropKind; angle: number; color: number;
  state: 'rest' | 'held' | 'flying' | 'drive' | 'gone'; hp: number; by: number;
  homeX: number; homeZ: number; homeA: number;
  /** Traffic: 0 parked, 1 drives along x, 2 drives along z. */
  route: number; dir: number;
}

export interface Build {
  id: number; kind: Blueprint; x: number; y: number; z: number; angle: number;
  scale: number; over: boolean; t: number; life: number; cd: number; hp: number; by: number;
}

export interface Shot extends Body { kind: 'clamp' | 'bolt' | 'plane' | 'wave'; dmg: number; t: number; by: number }
export interface Civ { id: number; x: number; y: number; z: number; crime: number; t: number; safe: boolean }
export interface Zone { x: number; y: number; z: number; r: number; t: number; life: number; dmg: number }
export interface Pickup { id: number; x: number; y: number; z: number; kind: 'token' | 'snack'; t: number }

export type CrimeKind = 'van' | 'shakedown' | 'tram' | 'locks' | 'roofs' | 'blimp' | 'duel';
export type Twist = '' | 'rush' | 'drones' | 'volatile';
export type Reward = 'hero' | 'glove' | 'tokens' | 'merge';
export interface Crime {
  id: number; kind: CrimeKind; state: 'active' | 'won' | 'lost'; t: number; after: number;
  /** A call nobody has answered yet. It starts when a hero gets close. */
  wait: boolean; idle: number;
  x: number; y: number; z: number; px: number; pz: number; angle: number; speed: number;
  hp: number; max: number; limit: number; hurt: number; cd: number;
  fromI: number; fromJ: number; toI: number; toJ: number; stall: number;
  /** Reinforcement waves still to come in a shakedown. */
  waves: number;
  twist: Twist; reward: Reward;
  spots: { x: number; y: number; z: number; done: boolean }[];
}

export interface Boss {
  id: number; x: number; z: number; px: number; pz: number; angle: number;
  tanks: number[]; core: number; tankMax: number; coreMax: number; hurt: number;
  state: 'intro' | 'walk' | 'sweepWarn' | 'sweep' | 'coins' | 'stompWarn' | 'stomp' | 'stagger' | 'dead';
  t: number; next: number; arm: number; ring: number; ringHit: number[];
  coins: { x: number; z: number; t: number }[];
}

export type EventKind =
  | 'hit' | 'heavy' | 'hurt' | 'jump' | 'dash' | 'swing' | 'throw' | 'grab' | 'slam' | 'shock' | 'swap'
  | 'merge' | 'unmerge' | 'build' | 'burst' | 'fizzle' | 'glove' | 'splash' | 'ko' | 'down' | 'crash'
  | 'crimeStart' | 'crimeWon' | 'crimeLost' | 'bossStart' | 'bossBreak' | 'bossDead' | 'coin' | 'stomp'
  | 'backup' | 'shoot' | 'slip' | 'denied' | 'boost' | 'dodge' | 'perfect' | 'block' | 'ward' | 'token' | 'snack'
  | 'offer' | 'upgrade' | 'gate' | 'trialStart' | 'trialWon' | 'trialLost' | 'outpost' | 'lock' | 'rescue' | 'spring' | 'call';
export interface GameEvent { k: EventKind; x: number; y: number; z: number; n: number; s: string }

export interface World {
  seed: number; rng: number; tick: number; time: number; nextId: number;
  phase: 'city' | 'boss' | 'won';
  players: Player[]; enemies: Enemy[]; props: Prop[]; builds: Build[]; shots: Shot[]; civs: Civ[];
  zones: Zone[]; pickups: Pickup[];
  crimes: Crime[]; boss: Boss | null;
  gloveSpot: number; gloveFound: boolean;
  score: number; combo: number; comboT: number; bestCombo: number;
  style: number; moves: Tag[]; bestStyle: number;
  meter: number; solved: number; lost: number; act: number; crimeT: number; bag: CrimeKind[]; bossT: number;
  /** Seconds of slow motion left for everyone except the heroes. */
  slow: number;
  tokens: number; bought: number; atShop: number;
  up: Record<string, number>; pool: string[]; picks: number; offerT: number; bias: Reward; offer: string[] | null;
  outposts: { spawned: boolean; done: boolean }[];
  trial: { i: number; gate: number; t: number } | null; trialsDone: boolean[];
  heat: number;
  events: GameEvent[];
}
