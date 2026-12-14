import { clamp } from '../config.ts'
import type { TankState, Vec3 } from '../types.ts'

export interface Vec3Like {
  x: number
  y: number
  z: number
}

/** Wrap an angle to (-PI, PI]. */
export function wrapPi(a: number): number {
  let x = a % (Math.PI * 2)
  if (x > Math.PI) x -= Math.PI * 2
  if (x <= -Math.PI) x += Math.PI * 2
  return x
}

/** Move `value` toward `target` by at most `maxDelta`. */
export function approach(value: number, target: number, maxDelta: number): number {
  if (value < target) return Math.min(target, value + maxDelta)
  if (value > target) return Math.max(target, value - maxDelta)
  return target
}

export function rotateYaw(x: number, z: number, yaw: number): { x: number; z: number } {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return { x: x * c + z * s, z: -x * s + z * c }
}

/** Muzzle world position for the tank's current hull/turret yaw and gun elevation. */
export function muzzleWorldPosition(tank: TankState): Vec3 {
  const m = tank.spec.hitbox.muzzle
  const tb = tank.spec.hitbox.turret
  const yaw = tank.yaw + tank.turretYaw
  // approximate trunnion position at the turret front; barrel pivots around it with gunPitch
  const pivotZ = tb.cz + tb.sz * 0.45
  const reach = Math.max(0, m.z - pivotZ)
  const fwd = pivotZ + reach * Math.cos(tank.gunPitch)
  return {
    x: tank.x + Math.sin(yaw) * fwd,
    y: tank.y + m.y + reach * Math.sin(tank.gunPitch),
    z: tank.z + Math.cos(yaw) * fwd,
  }
}

/** Unit barrel direction for the tank's current turret yaw & gun pitch. */
export function barrelDirection(tank: TankState): Vec3 {
  const yaw = tank.yaw + tank.turretYaw
  const cp = Math.cos(tank.gunPitch)
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(tank.gunPitch),
    z: Math.cos(yaw) * cp,
  }
}

export interface BoxHit {
  /** fraction along the tested segment (0..1) */
  t: number
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  /** normal in the box's local frame */
  localNx: number
  localNy: number
  localNz: number
}

function segmentLocalBox(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  originX: number,
  originY: number,
  originZ: number,
  yaw: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): BoxHit | null {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const aox = ax - originX
  const aoy = ay - originY
  const aoz = az - originZ
  const box = bx - originX
  const boy = by - originY
  const boz = bz - originZ

  const l0x = aox * c - aoz * s
  const l0y = aoy
  const l0z = aox * s + aoz * c
  const l1x = box * c - boz * s
  const l1y = boy
  const l1z = box * s + boz * c
  const dx = l1x - l0x
  const dy = l1y - l0y
  const dz = l1z - l0z

  const orig = [l0x, l0y, l0z]
  const dir = [dx, dy, dz]
  const lo = [minX, minY, minZ]
  const hi = [maxX, maxY, maxZ]

  let tmin = 0
  let tmax = 1
  let axis = -1
  let sign = 0
  for (let i = 0; i < 3; i++) {
    const o = orig[i]
    const d = dir[i]
    if (Math.abs(d) < 1e-12) {
      if (o < lo[i] || o > hi[i]) return null
      continue
    }
    let t1: number
    let t2: number
    let entrySign: number
    if (d > 0) {
      t1 = (lo[i] - o) / d
      t2 = (hi[i] - o) / d
      entrySign = -1
    } else {
      t1 = (hi[i] - o) / d
      t2 = (lo[i] - o) / d
      entrySign = 1
    }
    if (t1 > tmin) {
      tmin = t1
      axis = i
      sign = entrySign
    }
    if (t2 < tmax) tmax = t2
    if (tmin > tmax) return null
  }
  let lnx = 0
  let lny = 0
  let lnz = 0
  if (axis < 0) {
    // origin is inside the box: report an immediate hit facing the incoming direction
    const dlen = Math.hypot(dx, dy, dz)
    if (dlen > 1e-12) {
      lnx = -dx / dlen
      lny = -dy / dlen
      lnz = -dz / dlen
      // snap to the dominant face axis so armor-part classification stays meaningful
      if (Math.abs(lnx) >= Math.abs(lny) && Math.abs(lnx) >= Math.abs(lnz)) {
        lnx = Math.sign(lnx) || 1
        lny = 0
        lnz = 0
      } else if (Math.abs(lny) >= Math.abs(lnz)) {
        lnx = 0
        lny = Math.sign(lny) || 1
        lnz = 0
      } else {
        lnx = 0
        lny = 0
        lnz = Math.sign(lnz) || 1
      }
    } else {
      lny = 1
    }
  } else if (axis === 0) lnx = sign
  else if (axis === 1) lny = sign
  else lnz = sign
  const nx = lnx * c + lnz * s
  const ny = lny
  const nz = -lnx * s + lnz * c
  const t = axis < 0 ? 0 : tmin
  return {
    t,
    x: ax + (bx - ax) * t,
    y: ay + (by - ay) * t,
    z: az + (bz - az) * t,
    nx,
    ny,
    nz,
    localNx: lnx,
    localNy: lny,
    localNz: lnz,
  }
}

export interface TankBoxHit extends BoxHit {
  box: 'hull' | 'turret'
}

export function segmentHullHit(
  tank: TankState,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): BoxHit | null {
  const h = tank.spec.hitbox.hull
  return segmentLocalBox(
    ax,
    ay,
    az,
    bx,
    by,
    bz,
    tank.x,
    tank.y,
    tank.z,
    tank.yaw,
    h.cx - h.sx / 2,
    h.cx + h.sx / 2,
    h.cy - h.sy / 2,
    h.cy + h.sy / 2,
    h.cz - h.sz / 2,
    h.cz + h.sz / 2,
  )
}

export function segmentTurretHit(
  tank: TankState,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): BoxHit | null {
  const tb = tank.spec.hitbox
  const t = tb.turret
  const pivotZ = tb.turretPivotZ
  const pivotX = tank.x + Math.sin(tank.yaw) * pivotZ
  const pivotZWorld = tank.z + Math.cos(tank.yaw) * pivotZ
  const yaw = tank.yaw + tank.turretYaw
  // local z is relative to the turret pivot; the box data uses the hull frame.
  const lcx = t.cx
  const lcy = t.cy
  const lcz = t.cz - pivotZ
  return segmentLocalBox(
    ax,
    ay,
    az,
    bx,
    by,
    bz,
    pivotX,
    tank.y,
    pivotZWorld,
    yaw,
    lcx - t.sx / 2,
    lcx + t.sx / 2,
    lcy - t.sy / 2,
    lcy + t.sy / 2,
    lcz - t.sz / 2,
    lcz + t.sz / 2,
  )
}

/** Nearest hit of the segment against a tank's hull and turret boxes. */
export function segmentTankHit(
  tank: TankState,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): TankBoxHit | null {
  const hull = segmentHullHit(tank, ax, ay, az, bx, by, bz)
  const turret = segmentTurretHit(tank, ax, ay, az, bx, by, bz)
  let best: BoxHit | null = null
  let box: 'hull' | 'turret' = 'hull'
  if (hull) {
    best = hull
    box = 'hull'
  }
  if (turret && (!best || turret.t < best.t)) {
    best = turret
    box = 'turret'
  }
  if (!best) return null
  return { ...best, box }
}

/** Clamp helper mirroring Number.isFinite safety for input axes. */
export function sanitizeAxis(v: number): number {
  return Number.isFinite(v) ? clamp(v, -1, 1) : 0
}
