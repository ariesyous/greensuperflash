/** Every gameplay number worth tweaking lives here. Units: metres, seconds, hit points. */
export const T = {
  dt: 1 / 60,
  gravity: 36,
  playerHp: 100,
  regenDelay: 6,
  regen: 4,
  koTime: 2.5,

  dodge: { speed: 25, time: 0.26, cd: 0.62, invuln: 0.32, slow: 1.5, slowTo: 0.28 },
  style: { decay: 4.5, ranks: [18, 40, 64, 88], stale: 0.12, fresh: 1.3, floor: 0.6 },
  /** `buffer` is how early a press still counts. Hold Attack for `hold` seconds to start winding up a heavy blow, which goes off by itself at `full`. `link` is how long a combination waits for its next press. */
  attack: { buffer: 0.24, hold: 0.26, full: 0.95, link: 0.75, sticky: 0.5 },

  quickstep: {
    max: 40, accel: 21, burst: 70, burstUntil: 14, grip: 6.5, brake: 75, friction: 34, jump: 14,
    dashSpeed: 52, dashTime: 0.17, dashCd: 0.24, dashDmg: 12, dashSpeedDmg: 17, dashKb: 9, finish: 1.7, finishKb: 23, finishCd: 0.42,
    heavyDmg: 34, heavyMore: 50, heavySpeed: 74, heavyTime: 0.2, heavyKb: 27, glide: 6.5,
    wallMin: 13, wallDrain: 9, vaultMin: 12, waterMin: 17,
    slipTime: 2.6, slipCd: 7, slipRadius: 6.5, slipFling: 26, slipDmg: 20,
  },
  tonnage: {
    max: 13, accel: 70, grip: 10, brake: 70, friction: 50, jump: 12,
    airMax: 27, airAccel: 40, rise: 15, sink: 19, ceiling: 34,
    punchDmg: 26, punchKb: 9, punchRange: 3.6, punchCd: 0.29, lunge: 7.5, lungeSpeed: 34, finish: 1.6, finishKb: 27, finishCd: 0.5, throwSpeed: 42, chargeDmg: 30, chargeSpeed: 46, chargeCd: 0.42,
    heavyDmg: 48, heavyMore: 62, heavySpeed: 62, heavyKb: 34, heavyR: 3.4,
    slamSpeed: 62, slamCd: 3.5, slamRadius: 5, slamDmg: 28,
  },
  plumbline: {
    max: 15, accel: 60, grip: 8, brake: 70, friction: 40, airMax: 24, airAccel: 44, rise: 15, sink: 18, ceiling: 34,
    // The ruled line: hits per second, reach, and how long the pen lasts before it runs dry.
    beamEvery: 0.1, beamDmg: 6.2, beamReach: 27, aimReach: 60, squareReach: 24, beamWidth: 0.75, beamKb: 3, penUse: 0.36, penFill: 0.5, penDry: 0.35,
    toolCd: 1.9, squareDmg: 40, squareR: 5.6, squareKb: 24, compassDmg: 13, compassR: 5.4, compassEvery: 0.26, craneDmg: 58, craneR: 4.8, craneReach: 22,
    life: { square: 0.42, compass: 3, crane: 1.15 },
  },
  freight: {
    time: 20, max: 36, accel: 34, grip: 3, brake: 40, friction: 14, jump: 14,
    ramDmg: 24, ramSpeedDmg: 1.1, ramKb: 26, boost: 50, boostTime: 0.5, boostCd: 1.1,
    stopCd: 3, stopRadius: 7, stopDmg: 42,
  },
  merge: { range: 9, window: 3 },

  glove: {
    ink: 100, regen: 11, debtFloor: -70, debtRegen: 7,
    cost: { ramp: 16, wall: 24, cannon: 38, hammer: 32, spring: 14, planes: 22 },
    life: { ramp: 9, wall: 10, cannon: 9, hammer: 0.9, spring: 10, planes: 0.5 },
    overScale: 1.5, burstRadius: 6.5, burstDmg: 38,
    hammerDmg: 56, hammerRadius: 4.8, hammerDelay: 0.42, cannonDmg: 13, cannonEvery: 0.42,
    planeDmg: 13, planes: 4, springUp: 27,
  },

  enemies: {
    attendant: { hp: 62, speed: 7.8, dmg: 10, r: 0.7, range: 1.9 },
    booter: { hp: 50, speed: 6, dmg: 11, r: 0.7, range: 17 },
    bruiser: { hp: 200, speed: 5.4, dmg: 22, r: 1.1, range: 2.8 },
    barrier: { hp: 90, speed: 5.6, dmg: 14, r: 0.9, range: 2.4 },
    drone: { hp: 34, speed: 9, dmg: 8, r: 0.8, range: 16 },
    charger: { hp: 120, speed: 6.4, dmg: 24, r: 0.9, range: 15 },
    clerk: { hp: 46, speed: 8.6, dmg: 0, r: 0.7, range: 0 },
    repo: { hp: 84, speed: 6, dmg: 9, r: 0.8, range: 24 },
    coner: { hp: 58, speed: 8.4, dmg: 0, r: 0.7, range: 14 },
    /** Sent at four stars. Flies on a jet pack, so roofs and water do not stop it. */
    collector: { hp: 130, speed: 15, dmg: 17, r: 0.8, range: 15 },
    lieutenant: { hp: 1050, speed: 7.4, dmg: 22, r: 1.5, range: 15 },
  },
  wardRange: 11,

  crimes: {
    perAct: 3, firstDelay: 0.4, gap: 5, answer: 42, expire: 100,
    van: { hp: 480, speed: 20, limit: 90 },
    shakedown: { safety: 100, drain: 1.5, limit: 140 },
    tram: { momentum: 100, warn: 9, speed: 7.5 },
    locks: { count: 6, each: 11 },
    roofs: { count: 5, limit: 85 },
    blimp: { hp: 520, speed: 5, y: 9, limit: 75 },
    party: { r: 9, time: 42, every: 7, drain: 5 },
    parcel: { time: 48, r: 2.6 },
    /** `moored` is the share of the time limit before it casts off, and `run` how far it has to sail. */
    ship: { limit: 85, moored: 0.2, run: 37, engine: 240 },
    chase: { limit: 95, hp: 130, catches: 3, speed: 12.5, dash: 24, slip: 1.5, gloat: 36, stall: 0.32, every: 2.6, dmg: 8 },
    /** A stroke of the press is `open`, then `warn`, then `shut`. Every stoker nearby adds `stoke` of the normal pressure on top. */
    press: { limit: 78, hp: 700, open: 2.3, warn: 0.7, shut: 1.3, closed: 0.15, stoke: 0.3, near: 16, relief: 15, r: 8.5, dmg: 18, hurt: 13, blast: 18, blastHurt: 30, coins: 24 },
    /** `drill` is percent of the vault a second, and `limit` how long the van needs to get away. */
    heist: { limit: 70, drill: 4.2, near: 14, van: 470, speed: 22 },
    /** Left alone, the big wheel comes loose after `share` of the limit. `slow` and `fast` are radians a second, and `settle` how quickly it calms down with both motors gone. */
    wheel: { limit: 95, share: 0.45, motor: 260, slow: 0.3, fast: 1.9, settle: 7, reach: 2.7, grab: 1.7 },
    /** A march walks at `walk`, or at `led` with a hero within `lead`. Each crook close by costs it `drain` nerve a second. */
    march: { limit: 105, walk: 1.5, led: 3, lead: 13, drain: 2.6, block: 130 },
    /** The mainland's jobs. A convoy is three trucks `gap` apart. The runaway gains `gain` metres a second for each carriage it loses. */
    convoy: { hp: 480, speed: 10, gap: 14, bump: 10, coins: 9 },
    runaway: { limit: 100, coupling: 150, engine: 260, speed: 11, gain: 1.5 },
    breakin: { limit: 110, alarm: 100, door: 360, coins: 34 },
    /** Jobs that only happen in one place are left for later when the heroes are further away than this. */
    trek: 150,
  },

  /**
   * The Levy's grip on the city, from 100 to 0. The boss comes out when it is gone. `havoc` is how much plain
   * smashing can add for each lieutenant's stretch of the run, so a wrecker needs seven jobs and a tidy hero nine.
   */
  grip: {
    job: 10, duel: 8, havoc: 6, car: 1.2, stunt: 1.2, booth: 2.5, bump: 8, tempt: 10, love: 0.2,
    meter: { grip: 0.6, score: 60, meter: 1.5, tokens: 1 }, camera: { grip: 0.8, score: 90, meter: 2, tokens: 1 }, billboard: { grip: 1.6, score: 200, meter: 4, tokens: 3 },
    wreck: { score: 120, meter: 2.5 },
  },

  /** Losing ground. How much grip the Levy wins back, `taken` being extra for a district that was free, and how far away things get rebuilt. */
  turf: { failed: 5, ignored: 3, taken: 3, ko: 1, unseen: 24, regen: 2.5, help: 0.04, koScore: 0.03, failScore: 0.05 },
  /** Final Notice: this many failed jobs bring the boss early and angry. In that fight only so many knockouts are allowed. */
  notice: { most: 3, mercy: 2, delay: 5, hp: 1.3, dmg: 1.25, chances: 3, duoChances: 5 },
  /** How strong the rules are. `hp` and `job` count once for each rank of Thick skin, `dmg` lists the ranks of Heavy hands, and `temper` is how much warning is left. */
  surcharge: { hp: 0.2, dmg: [0, 0.4, 0.8, 1.5], job: 0.15, time: 0.8, expire: 65, rematch: 0.55, temper: 0.74 },
  /**
   * The wanted level. The first line is what raises it by how much of a star, `steep` being how much harder each star is than the last.
   * It cools at `cool` a second after `calm` quiet seconds. Response squads come every `squad` seconds at three, four and five stars.
   */
  wanted: {
    knockout: 0.06, elite: 0.12, boss: 0.5, meter: 0.1, camera: 0.13, billboard: 0.22, wreck: 0.16, booth: 0.25, creep: 0.006, steep: 0.35,
    calm: 9, cool: 0.045, catchUp: 0.03, floor: 0.35, floorMost: 3, hot: 2, ko: 2, pay: 0.15, biteJob: 0.04, biteStar: 0.08, elites: 0.06, warn: 0.86, warnMost: 0.76,
    squad: [24, 20, 16], again: 14, most: 18, leave: 85, hunter: 0.7,
  },
  /** A Collector's dive: when it stops following you, when it goes, how fast and for how long. */
  collector: { lock: 0.45, warn: 0.75, dive: 40, time: 0.62, rest: 1.25, fast: 38 },
  /** City conditions. */
  sky: { light: 0.6, sight: 0.62, ambush: 1.5, barrels: 70, folk: 36, fans: 2 },
  /**
   * Rampage: `time` seconds on the clock. A chain of `every` hits wins `extra` more, and takes `dearer` more hits for each second already won. Beating a hunter wins `hunter`, up to `most` in all, and a knockout costs `ko`.
   * Crooks get tougher every `pace` seconds. `rage` and `creep` are how much faster stars come, and `squad` how often crews drop in at each star.
   */
  rampage: { time: 180, pace: 25, every: 30, dearer: 2, extra: 3, hunter: 9, most: 60, ko: 5, unseen: 40, rage: 2.2, creep: 4, squad: [9, 10, 10, 11, 12, 12], barrels: 45 },
  /** Endless: `count` is the rank of Counted out it always has. Rounds are shorter than a classic run, and each adds this share of toughness. */
  endless: { count: 2, perAct: 2, job: 16, rest: 3, picks: 1, hp: 0.22, dmg: 0.16, boss: 0.25, elites: 0.06 },
  /** Boss rush: seconds before the first fight and between fights, how tough each lieutenant is, and what a win brings. */
  rush: { first: 1.2, rest: 2.5, hp: [0.8, 1, 1.2], picks: 1, meter: 30, pace: 2 },
  /** Sandbox: an upgrade after `first` buildings, then after `more` extra each time. Crooks toughen up every `pace` buildings, and once `share` of the city is flat it all gets built again. `rage` is how much faster stars come. */
  sandbox: { first: 3, more: 1, pace: 9, share: 0.85, rage: 2.5, squad: [0, 22, 19, 17, 15, 14], barrels: 45 },
  /** What it takes to knock a building down: `base` plus `size` for its volume to the `power`. `tough` is how much harder that is when there is a city to save. A falling one leans on whatever is within `reach` for up to `shove` of its strength. */
  ruin: { base: 40, size: 5, power: 0.55, tough: 1.5, low: 1.6, delay: 0.55, reach: 3.5, shove: 0.55, crook: 18, dmg: 34, most: 15, score: 80, each: 0.8, anger: 0.2 },
  /** Passers-by who get in the way. */
  bonk: { up: 8, kb: 0.9, lie: 1.1, score: 20, anger: 0.05 },
  overtime: { coins: 12, help: 17 },
  bargain: { chance: 0.34, dmg: 2, special: 2, cost: 4, grip: 12, meter: 2, spill: 9, tokens: 3, crew: 2 },

  boss: {
    tankHp: 330, coreHp: 1500, r: 3.4, walk: 2.6, leash: 6, resist: 0.3,
    armLen: 13, sweepWarn: 1, sweepTime: 2.4, sweepDmg: 24,
    coinWarn: 1.15, coinR: 2.5, coinDmg: 18,
    stompWarn: 0.9, stompSpeed: 15, stompR: 18, stompDmg: 20,
  },

  /** The other way a run can end. Its engine is only open while it lies on the ground. */
  impounder: {
    legHp: 250, coreHp: 1050, r: 3.4, legR: 3.9, walk: 3.6, leash: 8,
    rushWarn: 0.85, rushSpeed: 24, rushTime: 0.75, rushDmg: 26, spitWarn: 1.2, spitR: 3, spitDmg: 18,
    pull: 11, pullR: 26, pullTime: 2.3, clampDmg: 24, downTime: 8,
  },
  /** The Chief Collector, at the end of the mainland. The lists run square, terrace, roof. `guard` is the share of damage that gets through while it is on its feet, and `rest` how long it stops for. */
  chief: {
    hp: 2500, r: 1.9, walk: 5.2, guard: 0.5, pause: [1.25, 1.05, 0.85], rest: 3, leap: 1.5,
    rushWarn: 0.75, rushSpeed: 31, rushTime: 0.7, rushDmg: 24, stompWarn: 0.75, coins: [5, 7, 8], coinWarn: 1.1, coinR: 2.5, coinDmg: 17,
  },
  /** Crossing to the mainland: where the grip starts, a free upgrade to go with, and what beating the Chief Collector pays. */
  bridge: { grip: 62, delay: 1.5, picks: 1, offer: 3, bonus: 20000 },
  /** Lorries and trains, the turntables in the yard, launch pads, and the guns over Levy Heights. */
  mover: { hurt: 15, dmg: 100, big: 45, kb: 24 },
  table: { dmg: 40, fling: 27, up: 12 },
  lift: { over: 3, out: 8, loose: 0.85 },
  gun: { hp: 95, every: 4.6, again: 2.2, warn: 1.15, reach: 46, r: 3.1, dmg: 14, foe: 44 },
  /** Dock cranes and the cloth of the Canal Quarter. */
  crane: { y: 10.5, swing: 0.45, reach: 9, trip: 2.7, warn: 0.95, hoist: 8, r: 4.4, dmg: 75, hurt: 22 },
  bounce: { up: 20, high: 26, push: 1.15, top: 40, style: 4 },
  /** Molten metal in the Foundry: `up` is how high it makes anyone jump. */
  molten: { dmg: 110, big: 45, hurt: 11, up: 15, out: 17, fling: 8 },
  /** Boardwalk rides, and the lawn sprinklers of the Gardens: `slip` is how many times a second a running crook loses their footing, `rush` how much further each stride carries a hero. */
  ride: { fling: 44, up: 13, high: 31, dmg: 34, throw: 25, toss: 24, style: 5, loose: 0.45 },
  sprinkler: { r: 6, every: 9, on: 5, slip: 1.6, rush: 0.35 },
  /** Traffic. Downtown is in more of a hurry and does not brake for crooks. */
  traffic: { speed: 9, city: 15, panic: 19, ram: 34, bump: 9, near: 45 },
  mine: { most: 12, life: 14, trip: 2.6, fuse: 0.55, r: 3.7, dmg: 34, hurt: 13 },
  /** Extra toughness when two heroes play. */
  duo: { hp: 1.35, boss: 1.55 },

  /** People and cars. */
  street: { hear: 17, run: 7.5, walk: 1.5, fanRange: 26, fanMeter: 0.35, honk: 0.9, boomR: 5.2, boomDmg: 26 },
  surprise: { min: 7, max: 15, dark: 15, darkDmg: 1.4, truckWarn: 1.7, truckSpeed: 36, truckDmg: 26 },
  /** The Adjuster. `resist` is what is left of a hit from the move they have studied. Each visit needs this many jobs done. */
  rival: { hp: 620, resist: 0.2, flee: 0.45, jobs: [2, 4, 6], stay: 50 },
  /** Showing off, and what the city remembers. */
  stunt: { first: 14, again: 4, gap: 5, jump: 58, skim: 75, snipe: 34 },
  memory: { loved: 2, feared: 3, wrecks: 16 },
  shop: { price: 35, step: 20 },
  trial: { tokens: 30, reach: 4 },
  outpost: { wake: 44, tokens: 10 },
};
