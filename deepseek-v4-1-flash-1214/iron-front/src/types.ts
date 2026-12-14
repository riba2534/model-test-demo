import type { Quality, Team } from './config.ts'
import type { ShellSpec, ShellType, TankClass, TankSpec, VehicleId } from './data/tanks.ts'

export type { ShellSpec, ShellType, TankClass, TankSpec, VehicleId }

export interface Vec3 {
  x: number
  y: number
  z: number
}

export type ModuleId = 'engine' | 'track' | 'gun' | 'ammo' | 'optics'
export type ArmorPart =
  | 'hullFront'
  | 'hullSide'
  | 'hullRear'
  | 'hullTop'
  | 'turretFront'
  | 'turretSide'
  | 'turretRear'
  | 'turretTop'
  | 'track'

export interface TankModules {
  engine: boolean
  track: boolean
  gun: boolean
  ammo: boolean
  optics: boolean
}

/**
 * Live state of one tank. Angles are radians; yaw convention: forward = (sin yaw, 0, cos yaw);
 * rotation.y = yaw maps a model whose local forward is +Z. turretYaw is relative to the hull,
 * gunPitch is relative to horizontal (positive = barrel up).
 */
export interface TankState {
  id: number
  team: Team
  spec: TankSpec
  name: string
  slot: number
  isPlayer: boolean
  alive: boolean
  deathTime: number

  x: number
  y: number
  z: number
  yaw: number
  turretYaw: number
  gunPitch: number

  /** signed forward speed in m/s (negative = reversing) */
  speed: number
  yawRate: number

  hp: number
  maxHp: number
  reload: number
  reloadTotal: number
  shell: ShellType
  ammo: Record<ShellType, number>
  /** current dispersion half-angle radius in radians */
  dispersion: number

  modules: TankModules
  repairCooldown: number
  repairCharges: number

  /** visible to the player's team (spotting result) */
  spottedByPlayer: boolean
  /** spotted by at least one enemy tank (used for the "you are spotted" lamp) */
  isSpotted: boolean
  inBush: boolean

  lastFireTime: number
  lastHitTime: number

  kills: number
  damageDealt: number
  damageBlocked: number
  assisted: number
  shotsFired: number
  shotsHit: number
  pens: number
}

export interface ProjectileState {
  id: number
  ownerId: number
  team: Team
  shell: ShellType
  spec: ShellSpec
  caliber: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  distance: number
  alive: boolean
}

export interface PlayerInput {
  /** -1..1 */
  throttle: number
  /** -1..1, positive = steer right */
  steer: number
  handbrake: boolean
  /** world point the player is aiming at (already raycast by the game layer) */
  aimPoint: Vec3 | null
  /** true only on the frame the fire button was pressed */
  fire: boolean
  /** select shell (edge), null = keep */
  selectShell: ShellType | null
  /** repair kit (edge) */
  useRepair: boolean
}

export type HitOutcome = 'penetrated' | 'nonPenetrated' | 'ricochet' | 'tracked' | 'heSplash'
export type BattleResultKind = 'victory' | 'defeat' | 'draw'
export type BattleEndReason = 'elimination' | 'capture' | 'timeout'

export interface ShotEvent {
  type: 'shot'
  tankId: number
  team: Team
  isPlayer: boolean
  name: string
  /** muzzle world position */
  x: number
  y: number
  z: number
  /** unit shell direction */
  dx: number
  dy: number
  dz: number
  shell: ShellType
  caliber: number
}

export interface ProjectileHitEvent {
  type: 'projectileHit'
  projectileId: number
  ownerId: number
  team: Team
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  kind: 'terrain' | 'water' | 'obstacle' | 'armor'
  shell: ShellType
  caliber: number
  speed: number
}

export interface ArmorEvent {
  type: 'armor'
  attackerId: number
  targetId: number
  attackerName: string
  targetName: string
  attackerIsPlayer: boolean
  targetIsPlayer: boolean
  shell: ShellType
  outcome: HitOutcome
  damage: number
  /** damage prevented by armor / tracks (counts toward blocked stat) */
  blocked: number
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  armorPart: ArmorPart
  effectiveArmor: number
  moduleHit: ModuleId | null
  destroyed: boolean
  targetHp: number
  targetMaxHp: number
}

export interface TankDestroyedEvent {
  type: 'tankDestroyed'
  tankId: number
  attackerId: number | null
  attackerName: string
  name: string
  team: Team
  vehicle: VehicleId
  isPlayer: boolean
  x: number
  y: number
  z: number
  byPlayer: boolean
}

export interface SpotEvent {
  type: 'spot'
  tankId: number
  team: Team
  spotted: boolean
}

export interface ModuleEvent {
  type: 'module'
  tankId: number
  module: ModuleId
  damaged: boolean
}

export interface CaptureEvent {
  type: 'capture'
  team: Team
  progress: number
  disputed: boolean
}

export interface BattleStartEvent {
  type: 'battleStart'
}

export interface BattleEndEvent {
  type: 'battleEnd'
  result: BattleResultKind
  reason: BattleEndReason
}

export type BattleEvent =
  | ShotEvent
  | ProjectileHitEvent
  | ArmorEvent
  | TankDestroyedEvent
  | SpotEvent
  | ModuleEvent
  | CaptureEvent
  | BattleStartEvent
  | BattleEndEvent

export type PenChance = 'high' | 'medium' | 'low' | 'none'

export interface AimRayResult {
  point: Vec3
  distance: number
  targetId: number | null
  targetPart: ArmorPart | null
  effectiveArmor: number | null
  penChance: PenChance | null
}

export interface PlayerBattleStats {
  tankId: number
  vehicle: VehicleId
  name: string
  kills: number
  damage: number
  blocked: number
  assisted: number
  shots: number
  hits: number
  penetrations: number
  survived: boolean
  hpLeft: number
  maxHp: number
  xp: number
  credits: number
}

export interface ScoreRow {
  tankId: number
  team: Team
  name: string
  vehicle: VehicleId
  vehicleName: string
  cls: TankClass
  isPlayer: boolean
  alive: boolean
  hp: number
  maxHp: number
  kills: number
  damage: number
  blocked: number
  score: number
}

export interface BattleResult {
  result: BattleResultKind
  reason: BattleEndReason
  duration: number
  player: PlayerBattleStats
  rows: ScoreRow[]
}

export interface Settings {
  quality: Quality
  /** 0..1 */
  master: number
  music: number
  sfx: number
  /** mouse sensitivity multiplier 0.3..3 */
  sensitivity: number
  invertY: boolean
  showFps: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 2,
  master: 0.8,
  music: 0.55,
  sfx: 0.85,
  sensitivity: 1,
  invertY: false,
  showFps: false,
}

export interface ScreenMarker {
  tankId: number
  team: Team
  cls: TankClass
  name: string
  vehicleName: string
  hpFrac: number
  distance: number
  /** CSS pixel coordinates relative to the viewport */
  x: number
  y: number
  onScreen: boolean
  isPlayer: boolean
  alive: boolean
}

export type BattlePhase = 'countdown' | 'running' | 'ended'

/** Per-frame snapshot passed to the HUD. */
export interface HudFrame {
  time: number
  timeLimit: number
  phase: BattlePhase
  countdown: number
  player: TankState
  tanks: TankState[]
  /** battle events drained since the previous frame (for kill feed, hit log, etc.) */
  events: BattleEvent[]
  aim: AimRayResult | null
  sniper: boolean
  zoom: number
  /** current camera vertical FOV in degrees (needed to size the dispersion circle) */
  fov: number
  camYaw: number
  fps: number
  playerSpotted: boolean
  capture: { ally: number; enemy: number }
  markers: ScreenMarker[]
  /** when the player is dead, the ally currently being observed (or own wreck) */
  observedTankId: number | null
}
