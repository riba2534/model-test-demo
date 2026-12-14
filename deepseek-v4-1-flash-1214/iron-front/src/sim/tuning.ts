/** Central tuning constants for the simulation. */

export const DEFAULT_SEED = 20261214

/** Circle radius used for tank-vs-tank separation (contract 4.2). */
export const TANK_TANK_RADIUS = 2.2

export const REPAIR_CHARGES = 2
export const REPAIR_COOLDOWN = 40

export const SPOT_INTERVAL = 0.2
export const SPOT_LOST_DELAY = 2.5

/** dispersion multiplier added right after firing, as a fraction of gun.dispersion */
export const FIRE_BLOOM_FACTOR = 1.4
/** how long after firing an enemy's camouflage bonus of soft cover is reduced */
export const FIRING_CONCEAL_DURATION = 2

export const MAX_PROJECTILE_AGE = 6
export const PROJECTILE_BOUND = 560

export const CAPTURE_DECAY_RATE = 0.02
export const TANK_REPAIR_DELAY = 2.5

/** AI tuning (kept together so balance is easy to reason about). */
export const AI = {
  targetCheckInterval: 0.25,
  targetMaxRange: 380,
  targetRangeFactor: 1.1,
  targetLostHold: 5,
  aimAlignRad: (1.2 * Math.PI) / 180,
  aimErrorMin: 1.0,
  aimErrorMax: 3.5,
  apcrChance: 0.1,
  stuckSpeed: 0.4,
  stuckTime: 1.2,
  reverseTime: 1.5,
  pathPointReach: 4,
  laneReach: 22,
  holdReach: 10,
  baseReach: 10,
  repathCooldown: 0.8,
  pushLateTime: 210,
  pushNoSpotTime: 75,
  noSpotDuration: 15,
} as const
