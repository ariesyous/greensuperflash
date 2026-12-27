import type { AreaId } from './area';
import type { District } from './city';
import type { Condition } from './conditions';
import type { Gun } from './guns';
import type { Crane } from './rigging';
import type { Bout, Mode } from './modes';
import type { Rules } from './surcharge';

export type BaseHero = 'quickstep' | 'tonnage' | 'plumbline';
export type HeroKind = BaseHero | 'freight';
export const HEROES: BaseHero[] = ['quickstep', 'tonnage', 'plumbline'];
export type Blueprint = 'ramp' | 'wall' | 'cannon' | 'hammer' | 'spring' | 'planes';
export const BLUEPRINTS: Blueprint[] = ['planes', 'hammer', 'cannon', 'wall', 'ramp', 'spring'];

/** Plumbline's own drafts: attacks that appear in this order, one per press of Special. */
export type Tool = 'square' | 'compass' | 'crane';
export const TOOLS: Tool[] = ['square', 'compass', 'crane'];

export const Btn = {
  Attack: 1, Special: 2, Jump: 4, Down: 8, Swap: 16, Merge: 32, Glove: 64, NextBlueprint: 128, Dodge: 256,
} as const;

/** One player's intent for one simulation step. The only thing a remote player needs to send. */
/** Where the player is looking: a line from the camera through the crosshair. `ease` is how far off, in radians, still counts as on target. */
export interface Look { x: number; y: number; z: number; dx: number; dy: number; dz: number; ease: number }

export interface InputFrame {
  /** Desired movement on the ground plane, length 0..1. */
  mx: number; mz: number;
  /** Aim direction, or 0,0 to let the game pick a target. */
  ax: number; az: number;
  /** Full 3D aim, for heroes with a crosshair. */
  look?: Look;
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
  /** Plumbline: whether the ruled line is on, where it ends, how hot the pen is, and which tool comes next. */
  beam: boolean; bx: number; by: number; bz: number; pen: number; dry: boolean; tool: number;
  /** Plumbline: id of whatever the crosshair is on, or -1. */
  lock: number;
  /** Seconds left in which an early press of Attack still counts, how long the button has been held, how hard the wound-up blow under way is (0 to 1), and how fast it climbs. */
  buf: number; hold: number; pow: number; climb: number;
  /** Whoever was hit last, so a combination stays on them, and whether the jump in mid-air has been used. */
  mark: number; hopped: boolean;
  /** Running tallies for stunts: time in the air and where it began, distance on water, and cars slipped past. */
  run: { t: number; x: number; z: number; downs: number; wet: number; cars: number; carT: number; seen: number[]; flew: boolean };
}

/** What kind of move landed a hit. Repeating one makes it weaker, mixing them makes them stronger. */
export type Tag = 'dash' | 'air' | 'slip' | 'throw' | 'punch' | 'slam' | 'charge' | 'counter' | 'draft' | 'ram' | 'burn' | 'env' | 'beam' | 'tool' | 'heavy';

export type EnemyKind = 'attendant' | 'booter' | 'bruiser' | 'barrier' | 'drone' | 'charger' | 'clerk' | 'repo' | 'coner' | 'collector' | 'lieutenant';
export interface Enemy extends Body {
  kind: EnemyKind; hp: number; max: number; facing: number;
  state: 'chase' | 'windup' | 'recover' | 'stun' | 'held' | 'flung' | 'down' | 'charge';
  t: number; crime: number; hurt: number; mad: boolean; ground: boolean;
  elite: boolean; ward: boolean; variant: number; next: number; dx: number; dz: number;
  /** Where a winch is pointing, and Surge Price's going rate: how much harder everything of theirs hits. */
  dy: number; rate: number;
  /** 0 for the Levy, 1 for the Tow Crew, who fight everyone. */
  team: number;
  /** A pickpocket with a full bag, who runs instead of fighting. */
  bag: boolean;
}

export type PropKind = 'car' | 'crate' | 'barrel' | 'cone';
export interface Prop extends Body {
  kind: PropKind; angle: number; color: number;
  state: 'rest' | 'held' | 'flying' | 'drive' | 'gone'; hp: number; by: number;
  homeX: number; homeZ: number; homeA: number;
  /** Traffic: 0 parked, 1 drives along x, 2 drives along z. */
  route: number; dir: number;
  /** The street this car belongs to, and whether somebody is still at the wheel. */
  lane: number; driver: boolean;
  /** Seconds left of panicked speeding, of honking, and of a car alarm. */
  panic: number; stuck: number; alarm: number;
  /** Wrecking Ball: how many more times it bounces on to someone new. */
  bounce?: number;
  /** Already flown through a gap this throw. A burnt-out hull stays where it landed for the rest of the run. */
  threaded?: boolean; burnt?: boolean;
}

/** A passer-by. They react to whatever happens around them. A hero can send them flying, but they always get up and complain about it. */
export interface Folk {
  id: number; x: number; y: number; z: number; px: number; py: number; pz: number; vy: number; facing: number; look: number;
  mood: 'stroll' | 'flee' | 'cheer' | 'film' | 'gawp' | 'angry' | 'throw' | 'flung'; t: number;
  /** The pavement they were walking along. */
  road: number; dir: number; vertical: boolean; dx: number; dz: number; cd: number;
}

/** Something that turns up in the middle of a job. */
export type Surprise = '' | 'blackout' | 'rivals' | 'truck' | 'spill';
export interface Truck { id: number; x: number; z: number; px: number; pz: number; dx: number; dz: number; t: number; end: number; hits: number[] }

export interface Build {
  id: number; kind: Blueprint | Tool; x: number; y: number; z: number; angle: number;
  scale: number; over: boolean; t: number; life: number; cd: number; hp: number; by: number;
  /** Whoever a crane has hooked, or whoever a set square was drafted on. */
  hook: number;
}

export interface Shot extends Body { kind: 'clamp' | 'bolt' | 'plane' | 'wave' | 'tomato' | 'meteor'; dmg: number; t: number; by: number }
export interface Civ { id: number; x: number; y: number; z: number; crime: number; t: number; safe: boolean }
export interface Zone { x: number; y: number; z: number; r: number; t: number; life: number; dmg: number;
  /** Set on fire devils, which wander after crooks and lift them. */
  roam?: boolean;
}
export interface Pickup { id: number; x: number; y: number; z: number; kind: 'token' | 'snack'; t: number }

export type CrimeKind = 'van' | 'shakedown' | 'tram' | 'locks' | 'roofs' | 'blimp' | 'party' | 'parcel' | 'duel' | 'ship' | 'chase' | 'press' | 'heist' | 'wheel' | 'march' | 'convoy' | 'runaway' | 'breakin';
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
  /** From 0 to 100: pressure in the coin press, how much of the vault is drilled, how close the big wheel is to coming loose, or how far a march has got. */
  gauge: number;
  twist: Twist; reward: Reward;
  /** Seconds until something unplanned happens, or -1 when it already has. */
  surprise: number;
  /** The hero carrying the ticking parcel, or -1. */
  carrier: number;
  /** The district it began in, which is what is at stake. */
  home: District;
  /** What is left to reach or break. Engines, motors and barricades have `hp`; people do not. */
  spots: { x: number; y: number; z: number; done: boolean; hp?: number }[];
}

export type BossKind = 'toll' | 'impound' | 'chief';
export interface Boss {
  /** `dx`, `dz` and `again` steer a charge. `rise` counts how often the Impounder has got back up, or which floor the Chief Collector is on. */
  kind: BossKind; dx: number; dz: number; again: number; rise: number;
  id: number; x: number; y: number; z: number; px: number; py: number; pz: number; angle: number;
  tanks: number[]; core: number; tankMax: number; coreMax: number; hurt: number;
  state: 'intro' | 'walk' | 'sweepWarn' | 'sweep' | 'coins' | 'stompWarn' | 'stomp' | 'stagger' | 'dead' | 'rushWarn' | 'rush' | 'pull' | 'down' | 'leap';
  t: number; next: number; arm: number; ring: number; ringHit: number[];
  coins: { x: number; z: number; t: number; y?: number }[];
  /** Overtime bosses only: whether a second shock ring is still to come, and seconds until help arrives. */
  echo: boolean; help: number;
}

export type EventKind =
  | 'hit' | 'heavy' | 'hurt' | 'jump' | 'dash' | 'swing' | 'throw' | 'grab' | 'slam' | 'shock' | 'swap'
  | 'merge' | 'unmerge' | 'build' | 'burst' | 'fizzle' | 'glove' | 'splash' | 'ko' | 'down' | 'crash'
  | 'crimeStart' | 'crimeWon' | 'crimeLost' | 'bossStart' | 'bossBreak' | 'bossDead' | 'coin' | 'stomp'
  | 'backup' | 'shoot' | 'slip' | 'denied' | 'boost' | 'dodge' | 'perfect' | 'block' | 'ward' | 'token' | 'snack'
  | 'offer' | 'upgrade' | 'gate' | 'trialStart' | 'trialWon' | 'trialLost' | 'outpost' | 'lock' | 'rescue' | 'spring' | 'call'
  | 'beam' | 'tool' | 'honk' | 'eek' | 'yay' | 'hey' | 'boom' | 'bail' | 'surprise' | 'rival' | 'rivalFled' | 'rivalDown' | 'resist' | 'fused' | 'bag' | 'carry' | 'truck' | 'finale' | 'stunt' | 'smash' | 'wreck' | 'mine' | 'hook' | 'surge'
  | 'freed' | 'retake' | 'final' | 'beaten' | 'bargain' | 'join' | 'leave'
  | 'creak' | 'cargo' | 'bounce' | 'horn' | 'engine' | 'giveslip'
  | 'sizzle' | 'press' | 'steam' | 'alarm' | 'getaway'
  | 'whirl' | 'soak' | 'motor' | 'breach' | 'chant'
  | 'tick' | 'timeup' | 'extra' | 'round' | 'bout' | 'boutWon'
  | 'bridge' | 'cross' | 'leap' | 'tired' | 'gun' | 'turned' | 'toppled' | 'uncouple' | 'disarm'
  | 'star' | 'cool' | 'squad' | 'collector' | 'hunter' | 'hunterDown'
  | 'crack' | 'raze' | 'rubble' | 'sturdy' | 'finish' | 'charged' | 'bonk' | 'flat' | 'milestone';
export interface GameEvent { k: EventKind; x: number; y: number; z: number; n: number; s: string }

export interface World {
  seed: number; rng: number; tick: number; time: number; nextId: number;
  phase: 'city' | 'boss' | 'won' | 'lost';
  players: Player[]; enemies: Enemy[]; props: Prop[]; builds: Build[]; shots: Shot[]; civs: Civ[];
  zones: Zone[]; pickups: Pickup[]; folk: Folk[];
  /** How many passers-by are filming or cheering nearby. A crowd fills the Merge meter faster. */
  fans: number;
  crimes: Crime[]; boss: Boss | null; cranes: Crane[];
  gloveSpot: number; gloveFound: boolean;
  /** Which side of the bridge this is, the score a first win was worth, or -1 before there is one, and the rooftop guns over there. */
  area: AreaId; banked: number; guns: Gun[];
  score: number; combo: number; comboT: number; bestCombo: number;
  style: number; moves: Tag[]; bestStyle: number;
  meter: number; solved: number; lost: number; act: number; crimeT: number; bag: CrimeKind[]; bossT: number;
  /** Seconds of slow motion left for everyone except the heroes. */
  slow: number;
  tokens: number; bought: number; atShop: number;
  up: Record<string, number>; pool: string[]; picks: number; offerT: number; bias: Reward; offer: string[] | null;
  /** Which player gets the next upgrade. In co-op they take turns. */
  chooser: number;
  outposts: { spawned: boolean; done: boolean }[];
  trial: { i: number; gate: number; t: number } | null; trialsDone: boolean[];
  /** The extra rules this run is played under, and what sort of day it is. */
  rules: Rules; sky: Condition;
  /** What kind of run this is, what it has to keep track of, and which day's run it is, or 0. */
  mode: Mode; bout: Bout; day: number;
  /** Knockouts left before the whole run is over, or -1 when they are not being counted. */
  lives: number;
  /** How badly the Levy wants the heroes gone. `level` runs from 0 to just under 6, whole numbers being stars. `calm` is how long since anyone
   *  caused trouble, `squad` and `hunt` count down to the next arrivals, and `hunter` is the id of the lieutenant on their trail, or 0. */
  wanted: { level: number; shown: number; calm: number; squad: number; hunt: number; hunter: number; beaten: number };
  /** How many calls, bags of jobs and upgrade offers there have been. Each gets its own random stream, so the same seed gives the same run. */
  calls: number; bags: number; offers: number;
  /** Where the last few calls were. The next one is placed by these, not by where the heroes happen to be. */
  trail: { x: number; z: number; kind: CrimeKind | ''; reward: Reward }[];
  /** The Levy's hold on the city, 100 down to 0, and how much of that came from plain smashing. */
  grip: number; havoc: number;
  /** Districts the Levy has been thrown out of, and whether all of them have been free at once. */
  free: District[]; swept: boolean;
  /** Failed jobs held against you. Too many and `final` brings the boss early. */
  notices: number; final: boolean;
  /** Knockouts left before a boss fight is lost, or -1 when it cannot be. */
  chances: number;
  /** Which pieces of Levy property have been smashed, in the order of FIXTURES. */
  broken: boolean[];
  /** Strength left in every damaged building, by its place in this area's list: 0 once it is down, missing while it is untouched. `falls` are the ones on their way to the ground. */
  walls: Record<string, number>; falls: { i: number; t: number; by: number }[];
  /** Buildings brought down and passers-by sent flying so far. */
  razed: number; bonked: number;
  /** Which boss ends this run, which two lieutenants turn up on the way, and live traffic cones. */
  finale: BossKind; cast: number[]; mines: { id: number; x: number; z: number; t: number; fuse: number }[];
  /** Seconds of blackout left, and runaway tow trucks. */
  dark: number; trucks: Truck[]; lastSurprise: Surprise; bagT: number;
  /** The Adjuster, who keeps coming back: how often they have shown up, and the move they are ready for. */
  rival: { seen: number; beaten: boolean; guard: Tag; t: number };
  /** How often each move has landed this run. */
  used: Partial<Record<Tag, number>>;
  /** What each district remembers, the stunts pulled off so far, and two short timers for them. */
  places: Record<string, { love: number; dread: number; last: CrimeKind | '' }>; stunts: Record<string, number>; stuntT: number; boomT: number;
  events: GameEvent[];
}
