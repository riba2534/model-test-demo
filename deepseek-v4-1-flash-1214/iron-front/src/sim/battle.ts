import type { BattleApi, BattleOptions } from '../contracts.ts'
import type { BattleEvent, PlayerInput, ProjectileState, TankState } from '../types.ts'

/** Placeholder — replaced by the simulation implementation. */
export class Battle implements BattleApi {
  readonly tanks: TankState[] = []
  readonly player: TankState
  readonly projectiles: ProjectileState[] = []
  readonly time = 0
  readonly timeLimit: number
  readonly phase = 'countdown' as const
  readonly countdown = 0
  readonly capture = { ally: 0, enemy: 0, disputedAlly: false, disputedEnemy: false }
  readonly playerSpotted = false
  readonly result = null

  constructor(_opts: BattleOptions) {
    this.timeLimit = 600
    this.player = this.tanks[0]
  }

  step(_dt: number, _input: PlayerInput): void {}
  drainEvents(): BattleEvent[] {
    return []
  }
  aimRay() {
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
}
