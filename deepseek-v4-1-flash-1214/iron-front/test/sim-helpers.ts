import { degToRad } from '../src/config.ts'
import { VEHICLES } from '../src/data/tanks.ts'
import type { VehicleId } from '../src/data/tanks.ts'
import type { Battle } from '../src/sim/battle.ts'
import type { PlayerInput, TankState } from '../src/types.ts'
import { groundHeightAt } from '../src/world/heightfield.ts'

export function neutralInput(over: Partial<PlayerInput> = {}): PlayerInput {
  return {
    throttle: 0,
    steer: 0,
    handbrake: false,
    aimPoint: null,
    fire: false,
    selectShell: null,
    useRepair: false,
    ...over,
  }
}

export function stepUntilRunning(battle: Battle, dt = 0.05): void {
  const input = neutralInput()
  for (let i = 0; i < 400 && battle.phase === 'countdown'; i++) battle.step(dt, input)
}

export function advance(battle: Battle, seconds: number, input: PlayerInput = neutralInput(), dt = 1 / 60): void {
  let elapsed = 0
  while (elapsed < seconds - 1e-9 && battle.phase !== 'ended') {
    const d = Math.min(dt, seconds - elapsed)
    battle.step(d, input)
    elapsed += d
  }
}

export function makeTank(
  vehicle: VehicleId,
  x: number,
  z: number,
  yaw = 0,
  opts: { team?: 'ally' | 'enemy'; id?: number; isPlayer?: boolean; name?: string } = {},
): TankState {
  const spec = VEHICLES[vehicle]
  const team = opts.team ?? 'ally'
  return {
    id: opts.id ?? 0,
    team,
    spec,
    name: opts.name ?? spec.name,
    slot: 0,
    isPlayer: opts.isPlayer ?? false,
    alive: true,
    deathTime: 0,
    x,
    y: groundHeightAt(x, z),
    z,
    yaw,
    turretYaw: 0,
    gunPitch: 0,
    speed: 0,
    yawRate: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    reload: 0,
    reloadTotal: spec.gun.reload,
    shell: 'AP',
    ammo: { ...spec.ammo },
    dispersion: degToRad(spec.gun.dispersion),
    modules: { engine: false, track: false, gun: false, ammo: false, optics: false },
    repairCooldown: 0,
    repairCharges: 2,
    spottedByPlayer: false,
    isSpotted: false,
    inBush: false,
    lastFireTime: -999,
    lastHitTime: -999,
    kills: 0,
    damageDealt: 0,
    damageBlocked: 0,
    assisted: 0,
    shotsFired: 0,
    shotsHit: 0,
    pens: 0,
  }
}

/**
 * Park all tanks except `keepIds` in far corners (immobilised, no repair charges)
 * so focused integration tests are not disturbed by the bot battle.
 */
export function parkOtherTanks(battle: Battle, keepIds: number[]): void {
  const allySpots: Array<[number, number]> = [
    [-460, 470],
    [-430, 470],
    [-400, 470],
    [-460, 440],
    [-430, 440],
    [-400, 440],
    [-460, 410],
  ]
  const enemySpots: Array<[number, number]> = [
    [460, -470],
    [430, -470],
    [400, -470],
    [460, -440],
    [430, -440],
    [400, -440],
    [460, -410],
  ]
  let ai = 0
  let ei = 0
  for (const t of battle.tanks) {
    if (keepIds.includes(t.id)) continue
    const spot = t.team === 'ally' ? allySpots[ai++ % allySpots.length] : enemySpots[ei++ % enemySpots.length]
    t.x = spot[0]
    t.z = spot[1]
    t.y = groundHeightAt(t.x, t.z)
    t.speed = 0
    t.yawRate = 0
    t.modules.track = true
    t.repairCharges = 0
    t.reload = 0
  }
}

/** Place a tank at a coordinate and zero its motion. */
export function placeTank(tank: TankState, x: number, z: number, yaw = tank.yaw): void {
  tank.x = x
  tank.z = z
  tank.y = groundHeightAt(x, z)
  tank.yaw = yaw
  tank.speed = 0
  tank.yawRate = 0
}
