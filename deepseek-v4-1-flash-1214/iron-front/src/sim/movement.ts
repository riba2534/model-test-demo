import { GRAVITY, clamp, degToRad } from '../config.ts'
import type { TankState } from '../types.ts'
import { groundHeightAt } from '../world/heightfield.ts'
import { resolveTankMove, TANK_COLLISION_RADIUS } from '../world/collision.ts'
import { approach, wrapPi } from './geometry.ts'
import { TANK_TANK_RADIUS } from './tuning.ts'

export interface MoveCommand {
  throttle: number
  steer: number
  handbrake: boolean
}

/**
 * Advance one tank's hull for a simulation step: throttle/brake/slope, steering,
 * handbrake, module effects, world collision and terrain height.
 */
export function stepTankMovement(tank: TankState, cmd: MoveCommand, dt: number): void {
  if (!tank.alive) return
  if (tank.modules.track) {
    tank.speed = 0
    tank.yawRate = 0
    return
  }

  const mob = tank.spec.mobility
  const engineFactor = tank.modules.engine ? 0.55 : 1
  const maxSpeed = (mob.maxSpeed / 3.6) * engineFactor
  const reverseMax = (mob.reverseSpeed / 3.6) * engineFactor
  const accel = mob.accel * engineFactor

  const throttle = Number.isFinite(cmd.throttle) ? clamp(cmd.throttle, -1, 1) : 0
  const steer = Number.isFinite(cmd.steer) ? clamp(cmd.steer, -1, 1) : 0

  const sy = Math.sin(tank.yaw)
  const cy = Math.cos(tank.yaw)
  const hFront = groundHeightAt(tank.x + sy, tank.z + cy)
  const hBack = groundHeightAt(tank.x - sy, tank.z - cy)
  const slopeForward = (hFront - hBack) / 2

  if (cmd.handbrake) {
    tank.speed = approach(tank.speed, 0, 16 * dt)
    tank.yawRate = 0
  } else {
    let a: number | null = null
    if (Math.abs(throttle) < 0.001) {
      tank.speed = approach(tank.speed, 0, 5 * dt)
    } else if (throttle > 0) {
      if (tank.speed < -0.05) a = 9 * throttle
      else a = accel * throttle
    } else {
      if (tank.speed > 0.05) a = 9 * throttle
      else a = accel * throttle
    }
    if (a !== null) {
      a -= GRAVITY * slopeForward * 0.6
      tank.speed = clamp(tank.speed + a * dt, -reverseMax, maxSpeed)
    }

    const maxYawRate = degToRad(mob.traverseSpeed)
    const baseMaxSpeed = mob.maxSpeed / 3.6
    const speedFactor = 0.75 + 0.25 * Math.min(1, Math.abs(tank.speed) / Math.max(baseMaxSpeed, 0.001))
    const yawTarget = -steer * maxYawRate * speedFactor
    tank.yawRate = approach(tank.yawRate, yawTarget, 4 * dt)
    if (Math.abs(steer) > 0.001 && Math.abs(tank.speed) > 0.05) {
      tank.speed *= 1 - 0.25 * Math.min(1, Math.abs(steer)) * dt
    }
    tank.yaw = wrapPi(tank.yaw + tank.yawRate * dt)
  }

  const nx = tank.x + Math.sin(tank.yaw) * tank.speed * dt
  const nz = tank.z + Math.cos(tank.yaw) * tank.speed * dt
  const res = resolveTankMove(tank.x, tank.z, nx, nz, TANK_COLLISION_RADIUS)
  if (res.hit === 'water' || res.hit === 'slope' || res.hit === 'obstacle') {
    tank.speed *= 0.2
  }
  tank.x = res.x
  tank.z = res.z
  tank.y = groundHeightAt(res.x, res.z)
}

/** Resolve circular hull overlaps between all surviving tanks. */
export function separateTanks(tanks: TankState[]): void {
  const minDist = TANK_TANK_RADIUS * 2
  for (let i = 0; i < tanks.length; i++) {
    const a = tanks[i]
    if (!a.alive) continue
    for (let j = i + 1; j < tanks.length; j++) {
      const b = tanks[j]
      if (!b.alive) continue
      let dx = b.x - a.x
      let dz = b.z - a.z
      let d = Math.hypot(dx, dz)
      if (d >= minDist) continue
      let ux: number
      let uz: number
      if (d < 1e-4) {
        ux = 1
        uz = 0
        d = 0
      } else {
        ux = dx / d
        uz = dz / d
      }
      const push = (minDist - d) / 2
      const ra = resolveTankMove(a.x, a.z, a.x - ux * push, a.z - uz * push, TANK_COLLISION_RADIUS)
      const rb = resolveTankMove(b.x, b.z, b.x + ux * push, b.z + uz * push, TANK_COLLISION_RADIUS)
      a.x = ra.x
      a.z = ra.z
      a.y = groundHeightAt(a.x, a.z)
      b.x = rb.x
      b.z = rb.z
      b.y = groundHeightAt(b.x, b.z)
    }
  }
}
