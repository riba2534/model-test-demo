import type * as THREE from 'three'
import type { Quality } from './config.ts'
import type { ShellType, TankSpec, VehicleId } from './data/tanks.ts'
import type {
  AimRayResult,
  BattleEvent,
  BattlePhase,
  BattleResult,
  BattleResultKind,
  BattleEndReason,
  HudFrame,
  PlayerInput,
  ProjectileState,
  Settings,
  TankState,
  Vec3,
} from './types.ts'

/* ------------------------------------------------------------------ *
 * Scene modules
 * ------------------------------------------------------------------ */

export interface WorldHandle {
  /** called every frame before rendering; advances wind, water, clouds, rotating sails */
  update(dt: number, time: number, camera: THREE.Camera): void
  setQuality(q: Quality): void
  dispose(): void
}

/* ------------------------------------------------------------------ *
 * Tank visuals (src/tanks/tankView.ts)
 * ------------------------------------------------------------------ */

export interface TankView {
  readonly root: THREE.Group
  /** sync pose / tracks / turret / gun / destroyed look from simulation state */
  update(tank: TankState, dt: number, time: number): void
  onFire(shell: ShellType): void
  setVisible(visible: boolean): void
  setDestroyed(destroyed: boolean): void
  getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3
  getTurretWorldPosition(out: THREE.Vector3): THREE.Vector3
  dispose(): void
}

/* ------------------------------------------------------------------ *
 * Rendering pipeline / camera / effects / audio
 * ------------------------------------------------------------------ */

export interface RendererHandle {
  readonly canvas: HTMLCanvasElement
  render(scene: THREE.Scene, camera: THREE.Camera, dt: number, time: number): void
  setSize(width: number, height: number, pixelRatio: number): void
  setQuality(q: Quality): void
  dispose(): void
}

export type CameraMode = 'third' | 'sniper' | 'dead' | 'hangar'

export interface CameraRigHandle {
  readonly camera: THREE.PerspectiveCamera
  /**
   * aimYaw / aimPitch define the look direction: (sin yaw * cos pitch, sin pitch, cos yaw * cos pitch).
   * hangarOrbit (radians) rotates the garage showcase camera around the tank.
   */
  update(
    dt: number,
    time: number,
    target: TankState | null,
    mode: CameraMode,
    aimYaw: number,
    aimPitch: number,
    zoom: number,
    hangarOrbit: number,
  ): void
  addShake(amount: number): void
  setAspect(aspect: number): void
  dispose(): void
}

export interface EffectsSystem {
  update(dt: number, time: number, camera: THREE.Camera): void
  /** create / advance / remove shell tracers (call every frame with battle.projectiles) */
  syncProjectiles(projectiles: readonly ProjectileState[]): void
  /** react to a battle event (shots, impacts, armor hits, kills) */
  onEvent(ev: BattleEvent): void
  /** per-frame tank emitters: dust, exhaust smoke, track marks, burning wreck fire */
  updateTank(tank: TankState, dt: number, time: number): void
  /** clear per-battle state (track marks, emitter memory, tracers) when a new battle starts */
  reset(): void
  setQuality(q: Quality): void
  dispose(): void
}

export type AudioScene = 'none' | 'garage' | 'battle' | 'results'

export interface AudioSystem {
  /** must be called from a user gesture before any sound plays */
  unlock(): void
  isReady(): boolean
  setVolumes(master: number, music: number, sfx: number): void
  setPaused(paused: boolean): void
  setScene(scene: AudioScene): void
  /** listenerYaw = aim yaw (radians, same convention as camera) */
  update(dt: number, time: number, player: TankState | null, cameraPos: Vec3, listenerYaw: number): void
  onEvent(ev: BattleEvent, cameraPos: Vec3): void
  onUiClick(): void
  dispose(): void
}

/* ------------------------------------------------------------------ *
 * Simulation (src/sim/battle.ts)
 * ------------------------------------------------------------------ */

export interface BattleOptions {
  playerVehicle: VehicleId
  seed?: number
  timeLimit?: number
}

export interface BattleCaptureState {
  /** 0..1 capture progress of the ally team on the enemy base */
  ally: number
  /** 0..1 capture progress of the enemy team on the ally base */
  enemy: number
  disputedAlly: boolean
  disputedEnemy: boolean
}

export interface BattleApi {
  readonly tanks: TankState[]
  readonly player: TankState
  readonly projectiles: ProjectileState[]
  readonly time: number
  readonly timeLimit: number
  readonly phase: BattlePhase
  /** remaining seconds until the battle starts (0 once running) */
  readonly countdown: number
  readonly capture: BattleCaptureState
  readonly playerSpotted: boolean
  readonly result: BattleResult | null
  step(dt: number, input: PlayerInput): void
  drainEvents(): BattleEvent[]
  /** probe what the aim ray hits; used for the reticle penetration indicator + aim point */
  aimRay(origin: Vec3, dir: Vec3, maxDist: number, shell: ShellType): AimRayResult
  /** whether the tank is currently spotted by the player's team (for render/UI visibility) */
  isSpotted(tankId: number): boolean
}

export type { BattleEndReason, BattleResultKind }

/* ------------------------------------------------------------------ *
 * UI (src/ui/ui.ts)
 * ------------------------------------------------------------------ */

export interface UIActions {
  onStartBattle(vehicle: VehicleId): void
  onSelectVehicle(vehicle: VehicleId): void
  onSettingsChange(settings: Settings): void
  onResume(): void
  onRestart(): void
  onQuitToGarage(): void
  /** horizontal drag in the garage showcase (pixels) */
  onGarageRotate(dx: number): void
  /** first user gesture — unlock audio */
  onUnlockAudio(): void
}

export interface GameUI {
  readonly settings: Settings
  showLoading(progress: number, label: string): void
  hideLoading(): void
  showGarage(selected: VehicleId): void
  updateGarageSelection(selected: VehicleId): void
  hideGarage(): void
  showBattle(player: TankState, tanks: TankState[]): void
  hideBattle(): void
  update(frame: HudFrame): void
  showPause(show: boolean): void
  showResults(result: BattleResult): void
  hideResults(): void
  toast(text: string, kind?: 'info' | 'kill' | 'warn'): void
  dispose(): void
}

/** exported factory signatures required by game.ts */
export type CreateTankView = (spec: TankSpec, quality: Quality) => TankView
export type CreateUI = (root: HTMLElement, actions: UIActions, initial: Settings) => GameUI
export type CreateEffects = (scene: THREE.Scene, quality: Quality) => EffectsSystem
export type CreateCameraRig = (camera: THREE.PerspectiveCamera, aspect: number) => CameraRigHandle
export type CreateRenderer = (canvas: HTMLCanvasElement, quality: Quality) => RendererHandle
export type CreateWorld = (scene: THREE.Scene, quality: Quality) => WorldHandle
export type CreateAudio = () => AudioSystem
