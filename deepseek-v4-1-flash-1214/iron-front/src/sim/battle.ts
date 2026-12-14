import type { BattleApi, BattleCaptureState, BattleOptions } from '../contracts.ts'
import type {
  AimRayResult,
  BattleEvent,
  BattlePhase,
  BattleResult,
  PlayerInput,
  ProjectileState,
  TankState,
  Vec3,
} from '../types.ts'

/** Placeholder — replaced by the simulation implementation. */
export class Battle implements BattleApi {
  readonly tanks: TankState[] = []
  readonly player: TankState = null as unknown as TankState
  readonly projectiles: ProjectileState[] = []
  time = 0
  readonly timeLimit: number
  phase: BattlePhase = 'countdown'
  countdown = 0
  capture: BattleCaptureState = { ally: 0, enemy: 0, disputedAlly: false, disputedEnemy: false }
  playerSpotted = false
  result: BattleResult | null = null

  constructor(_opts: BattleOptions) {
    this.timeLimit = 600
  }

  step(_dt: number, _input: PlayerInput): void {}
  drainEvents(): BattleEvent[] {
    return []
  }
  aimRay(_origin: Vec3, _dir: Vec3, _maxDist: number, _shell: string): AimRayResult {
    return {
      point: { x: 0, y: 0, z: 0 },
      distance: 0,
      targetId: null,
      targetPart: null,
      effectiveArmor: null,
      penChance: null,
    }
  }
  isSpotted(_tankId: number): boolean {
    return false
  }
  getTank(_id: number): TankState | undefined {
    return undefined
  }
}
