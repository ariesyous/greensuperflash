/** Every gameplay number worth tweaking lives here. Units: metres, seconds, hit points. */
export const T = {
  dt: 1 / 60,
  gravity: 36,
  playerHp: 100,
  regenDelay: 5,
  regen: 5,
  koTime: 2.5,

  quickstep: {
    max: 34, accel: 24, burst: 70, burstUntil: 12, grip: 7, brake: 75, friction: 34, jump: 14,
    dashSpeed: 50, dashTime: 0.17, dashCd: 0.3, dashDmg: 13, dashSpeedDmg: 17, dashKb: 11,
    wallMin: 13, wallDrain: 9, vaultMin: 12, waterMin: 17,
    slipTime: 2.6, slipCd: 7, slipRadius: 6.5, slipFling: 26, slipDmg: 16,
  },
  tonnage: {
    max: 11, accel: 70, grip: 10, brake: 70, friction: 50, jump: 12,
    airMax: 21, airAccel: 46, rise: 14, sink: 18, ceiling: 28,
    punchDmg: 25, punchKb: 17, punchRange: 3.6, punchCd: 0.36, throwSpeed: 40,
    slamSpeed: 62, slamCd: 3.5, slamRadius: 5, slamDmg: 26,
  },
  freight: {
    time: 20, max: 31, accel: 34, grip: 2.7, brake: 40, friction: 14, jump: 13,
    ramDmg: 22, ramSpeedDmg: 1.1, ramKb: 26, boost: 46, boostTime: 0.5, boostCd: 1.1,
    stopCd: 3, stopRadius: 7, stopDmg: 38,
  },
  merge: { range: 7, window: 1.2 },

  glove: {
    ink: 100, regen: 9, debtFloor: -70, debtRegen: 6,
    cost: { ramp: 20, wall: 28, cannon: 42, hammer: 36 },
    life: { ramp: 9, wall: 10, cannon: 9, hammer: 0.9 },
    overScale: 1.5, burstRadius: 6.5, burstDmg: 34,
    hammerDmg: 52, hammerRadius: 4.6, hammerDelay: 0.42, cannonDmg: 12, cannonEvery: 0.42,
  },

  enemies: {
    attendant: { hp: 58, speed: 7.6, dmg: 11, r: 0.7, range: 1.9 },
    booter: { hp: 46, speed: 6, dmg: 12, r: 0.7, range: 15 },
    bruiser: { hp: 190, speed: 5.4, dmg: 24, r: 1.1, range: 2.8 },
  },

  crimes: {
    toBoss: 10, firstDelay: 3, gap: 6,
    van: { hp: 420, speed: 19, limit: 90 },
    shakedown: { safety: 100, drain: 1.5, limit: 120 },
    tram: { momentum: 100, warn: 9, speed: 7.5 },
  },

  boss: {
    tankHp: 260, coreHp: 1100, r: 3.4, walk: 2.6, leash: 6, resist: 0.15,
    armLen: 13, sweepWarn: 1, sweepTime: 2.4, sweepDmg: 24,
    coinWarn: 1.15, coinR: 2.5, coinDmg: 18,
    stompWarn: 0.9, stompSpeed: 15, stompR: 18, stompDmg: 20,
  },
};
