import { GRAVITY, clamp, degToRad } from '../config.ts'
import { shellSpec } from '../data/tanks.ts'
import type { ShellType, TankState, Vec3 } from '../types.ts'
import { approach, wrapPi } from './geometry.ts'
import { FIRE_BLOOM_FACTOR } from './tuning.ts'

/**
 * Rotate the turret (clamped for TDs) and elevate the gun toward `aimPoint`.
 * Returns the absolute turret angular rate (rad/s) actually achieved this step.
 */
export function updateTurretAndGun(tank: TankState, aimPoint: Vec3 | null, dt: number): number {
  if (!tank.alive || !aimPoint) return 0
  const gun = tank.spec.gun
  const targetWorldYaw = Math.atan2(aimPoint.x - tank.x, aimPoint.z - tank.z)
  let desired = wrapPi(targetWorldYaw - tank.yaw)
  if (gun.traverseArc > 0) desired = clamp(desired, -gun.traverseArc, gun.traverseArc)

  const maxRate = degToRad(gun.traverse) * (tank.modules.gun ? 0.5 : 1)
  const oldYaw = tank.turretYaw
  let delta = wrapPi(desired - oldYaw)
  const maxStep = maxRate * dt
  if (delta > maxStep) delta = maxStep
  else if (delta < -maxStep) delta = -maxStep
  let newYaw = wrapPi(oldYaw + delta)
  if (gun.traverseArc > 0) newYaw = clamp(newYaw, -gun.traverseArc, gun.traverseArc)
  tank.turretYaw = newYaw
  const turretRate = dt > 0 ? Math.abs(wrapPi(newYaw - oldYaw)) / dt : 0

  const dx = aimPoint.x - tank.x
  const dz = aimPoint.z - tank.z
  const d = Math.hypot(dx, dz)
  const minPitch = degToRad(gun.elevationMin)
  const maxPitch = degToRad(gun.elevationMax)
  if (d > 0.05) {
    const dy = aimPoint.y - (tank.y + tank.spec.hitbox.muzzle.y)
    const v = shellSpec(tank.spec, tank.shell).velocity
    const g = GRAVITY
    const v2 = v * v
    const disc = v2 * v2 - g * (g * d * d + 2 * dy * v2)
    let theta = disc < 0 ? maxPitch : Math.atan((v2 - Math.sqrt(disc)) / (g * d))
    theta = clamp(theta, minPitch, maxPitch)
    tank.gunPitch = approach(tank.gunPitch, theta, degToRad(20) * dt)
  }
  tank.gunPitch = clamp(tank.gunPitch, minPitch, maxPitch)
  return turretRate
}

/** Current dispersion half-cone (radians) including movement, turn, turret and bloom penalties. */
export function computeDispersion(tank: TankState, turretRate: number, bloom: number): number {
  const gun = tank.spec.gun
  const mob = tank.spec.mobility
  const base = degToRad(gun.dispersion)
  const maxSpeed = mob.maxSpeed / 3.6
  const movePen = degToRad(0.06) * Math.min(1, Math.abs(tank.speed) / Math.max(maxSpeed, 0.001))
  const maxYawRate = degToRad(mob.traverseSpeed)
  const turnPen = degToRad(0.05) * Math.min(1, Math.abs(tank.yawRate) / Math.max(maxYawRate, 0.001))
  const maxTurretRate = degToRad(gun.traverse) * (tank.modules.gun ? 0.5 : 1)
  const turretPen = degToRad(0.04) * Math.min(1, Math.abs(turretRate) / Math.max(maxTurretRate, 0.001))
  let d = base + movePen + turnPen + turretPen + Math.max(0, bloom)
  if (tank.modules.gun) d *= 1.4
  return d
}

export function fireBloomPeak(tank: TankState): number {
  return degToRad(tank.spec.gun.dispersion * FIRE_BLOOM_FACTOR)
}

/**
 * Unit shell direction: barrel direction perturbed uniformly inside a cone of half-angle
 * `dispersion`. Always consumes two RNG values (polar then azimuth).
 */
export function computeShotDirection(
  turretWorldYaw: number,
  gunPitch: number,
  dispersion: number,
  rng: () => number,
): Vec3 {
  const cp = Math.cos(gunPitch)
  const dx = Math.sin(turretWorldYaw) * cp
  const dy = Math.sin(gunPitch)
  const dz = Math.cos(turretWorldYaw) * cp

  const polar = Math.max(0, dispersion) * Math.sqrt(rng())
  const az = rng() * Math.PI * 2
  if (polar < 1e-9) return { x: dx, y: dy, z: dz }

  // orthonormal basis around the barrel direction
  let ux = -dz
  let uz = dx
  const ulen = Math.hypot(ux, uz) || 1
  ux /= ulen
  uz /= ulen
  const vx = dy * uz
  const vy = dz * ux - dx * uz
  const vz = -dy * ux

  const sinP = Math.sin(polar)
  const cosP = Math.cos(polar)
  const ca = Math.cos(az)
  const sa = Math.sin(az)
  const ox = dx * cosP + (ux * ca + vx * sa) * sinP
  const oy = dy * cosP + (vy * sa) * sinP
  const oz = dz * cosP + (uz * ca + vz * sa) * sinP
  const len = Math.hypot(ox, oy, oz) || 1
  return { x: ox / len, y: oy / len, z: oz / len }
}

/** Ballistic low-arc elevation solution used by AI alignment checks (and tests). */
export function solveGunPitchForAim(tank: TankState, aim: Vec3, shell: ShellType = tank.shell): number {
  const gun = tank.spec.gun
  const minPitch = degToRad(gun.elevationMin)
  const maxPitch = degToRad(gun.elevationMax)
  const d = Math.hypot(aim.x - tank.x, aim.z - tank.z)
  if (d <= 0.05) return clamp(0, minPitch, maxPitch)
  const dy = aim.y - (tank.y + tank.spec.hitbox.muzzle.y)
  const v = shellSpec(tank.spec, shell).velocity
  const g = GRAVITY
  const v2 = v * v
  const disc = v2 * v2 - g * (g * d * d + 2 * dy * v2)
  const theta = disc < 0 ? maxPitch : Math.atan((v2 - Math.sqrt(disc)) / (g * d))
  return clamp(theta, minPitch, maxPitch)
}
