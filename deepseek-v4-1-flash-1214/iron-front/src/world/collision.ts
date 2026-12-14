import { MAP_HALF, WATER_LEVEL, clamp } from '../config.ts'
import { groundHeightAt, groundNormalAt, isOnBridge, isWater, terrainHeightAt } from './heightfield.ts'
import { OBSTACLES, type ObstacleDef, type ObstacleKind } from './mapLayout.ts'

export const TANK_COLLISION_RADIUS = 2.4
/** max drivable rise/run (~35.8 degrees) */
export const MAX_DRIVE_SLOPE = 0.72
export const MIN_GROUND_NORMAL_Y = 1 / Math.sqrt(1 + MAX_DRIVE_SLOPE * MAX_DRIVE_SLOPE)

export type MoveHit = 'none' | 'bound' | 'water' | 'slope' | 'obstacle'

export interface MoveResult {
  x: number
  z: number
  hit: MoveHit
}

function pushOutOfObstacle(x: number, z: number, radius: number, o: ObstacleDef): [number, number, boolean] {
  if (o.shape === 'circle') {
    const dx = x - o.x
    const dz = z - o.z
    const d = Math.hypot(dx, dz)
    const min = radius + o.r
    if (d >= min) return [x, z, false]
    if (d < 1e-4) return [x + min, z, true]
    return [o.x + (dx / d) * min, o.z + (dz / d) * min, true]
  }
  const c = Math.cos(o.yaw)
  const s = Math.sin(o.yaw)
  const wx = x - o.x
  const wz = z - o.z
  // local: x' along lateral axis (cos, -sin), z' along forward axis (sin, cos)
  const lx = wx * c - wz * s
  const lz = wx * s + wz * c
  const qx = clamp(lx, -o.hw, o.hw)
  const qz = clamp(lz, -o.hd, o.hd)
  let dx = lx - qx
  let dz = lz - qz
  let d = Math.hypot(dx, dz)
  if (d >= radius) return [x, z, false]
  let nlx: number
  let nlz: number
  if (d > 1e-4) {
    nlx = qx + (dx / d) * radius
    nlz = qz + (dz / d) * radius
  } else {
    // centre is inside the box: push out along the nearest face
    const penX = o.hw - Math.abs(lx)
    const penZ = o.hd - Math.abs(lz)
    if (penX < penZ) {
      nlx = Math.sign(lx || 1) * (o.hw + radius)
      nlz = lz
    } else {
      nlx = lx
      nlz = Math.sign(lz || 1) * (o.hd + radius)
    }
  }
  // back to world
  const nx = o.x + nlx * c + nlz * s
  const nz = o.z - nlx * s + nlz * c
  return [nx, nz, true]
}

/** Resolve a tank's circular footprint moving from (x,z) toward (nx,nz). Returns the allowed position. */
export function resolveTankMove(x: number, z: number, nx: number, nz: number, radius: number): MoveResult {
  let hit: MoveHit = 'none'
  const limit = MAP_HALF - 8
  if (nx < -limit || nx > limit || nz < -limit || nz > limit) hit = 'bound'
  nx = clamp(nx, -limit, limit)
  nz = clamp(nz, -limit, limit)

  if (isWater(nx, nz)) return { x, z, hit: 'water' }
  if (groundNormalAt(nx, nz).y < MIN_GROUND_NORMAL_Y) return { x, z, hit: 'slope' }

  let px = nx
  let pz = nz
  for (let iter = 0; iter < 3; iter++) {
    let pushed = false
    for (const o of OBSTACLES) {
      const r = pushOutOfObstacle(px, pz, radius, o)
      px = r[0]
      pz = r[1]
      if (r[2]) pushed = true
    }
    if (!pushed) break
    hit = 'obstacle'
  }
  if (px < -limit || px > limit || pz < -limit || pz > limit) {
    px = clamp(px, -limit, limit)
    pz = clamp(pz, -limit, limit)
    hit = 'bound'
  }
  if (isWater(px, pz)) return { x, z, hit: 'water' }
  return { x: px, z: pz, hit }
}

export function circleHitsObstacle(x: number, z: number, radius: number): boolean {
  for (const o of OBSTACLES) {
    if (o.kind === 'rail') continue
    if (pushOutOfObstacle(x, z, radius, o)[2]) return true
  }
  return false
}

export interface SegmentHit {
  t: number
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  kind: ObstacleKind
}

function segmentBoxHit(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  o: ObstacleDef,
): SegmentHit | null {
  const c = Math.cos(o.yaw)
  const s = Math.sin(o.yaw)
  const ox = ax - o.x
  const oz = az - o.z
  const oy = ay
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az
  // local axes: lateral (c,0,-s), vertical (0,1,0), forward (s,0,c)
  const lox = ox * c - oz * s
  const loz = ox * s + oz * c
  const ldx = dx * c - dz * s
  const ldz = dx * s + dz * c
  const minX = -o.hw
  const maxX = o.hw
  const minY = o.baseY
  const maxY = o.baseY + o.height
  const minZ = -o.hd
  const maxZ = o.hd

  let tmin = 0
  let tmax = 1
  let nAxis = -1
  let nSign = 0
  const origin = [lox, oy, loz]
  const dir = [ldx, dy, ldz]
  const lo = [minX, minY, minZ]
  const hi = [maxX, maxY, maxZ]

  // ray starts inside the box (e.g. muzzle clipped into a wall, or camera inside a building):
  // report an immediate hit with a normal pointing back along the ray
  if (
    origin[0] >= lo[0] && origin[0] <= hi[0] &&
    origin[1] >= lo[1] && origin[1] <= hi[1] &&
    origin[2] >= lo[2] && origin[2] <= hi[2]
  ) {
    let axis = 0
    if (Math.abs(dir[1]) > Math.abs(dir[axis])) axis = 1
    if (Math.abs(dir[2]) > Math.abs(dir[axis])) axis = 2
    const sgn = dir[axis] >= 0 ? -1 : 1
    let nlx = 0
    let nly = 0
    let nlz = 0
    if (axis === 0) nlx = sgn
    else if (axis === 1) nly = sgn
    else nlz = sgn
    const nx = nlx * c + nlz * s
    const nz = -nlx * s + nlz * c
    return { t: 0, x: ax, y: ay, z: az, nx, ny: nly, nz, kind: o.kind }
  }

  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-9) {
      if (origin[i] < lo[i] || origin[i] > hi[i]) return null
    } else {
      let t1 = (lo[i] - origin[i]) / dir[i]
      let t2 = (hi[i] - origin[i]) / dir[i]
      let sign = -1
      if (t1 > t2) {
        const tmp = t1
        t1 = t2
        t2 = tmp
        sign = 1
      }
      if (t1 > tmin) {
        tmin = t1
        nAxis = i
        nSign = sign
      }
      if (t2 < tmax) tmax = t2
      if (tmin > tmax) return null
    }
  }
  if (nAxis < 0 || tmin < 0) return null
  let nlx = 0
  let nly = 0
  let nlz = 0
  if (nAxis === 0) nlx = nSign
  else if (nAxis === 1) nly = nSign
  else nlz = nSign
  // normal back to world
  const nx = nlx * c + nlz * s
  const nz = -nlx * s + nlz * c
  const t = tmin
  return { t, x: ax + dx * t, y: ay + dy * t, z: az + dz * t, nx, ny: nly, nz, kind: o.kind }
}

function segmentCircleHit(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  o: ObstacleDef,
): SegmentHit | null {
  const dx = bx - ax
  const dz = bz - az
  const fx = ax - o.x
  const fz = az - o.z
  const a = dx * dx + dz * dz
  if (a < 1e-9) return null
  const b = 2 * (fx * dx + fz * dz)
  const c = fx * fx + fz * fz - o.r * o.r
  const disc = b * b - 4 * a * c
  if (disc < 0) return null
  const sq = Math.sqrt(disc)
  let t = (-b - sq) / (2 * a)
  if (t < 0) t = (-b + sq) / (2 * a)
  if (t < 0 || t > 1) return null
  const y = ay + (by - ay) * t
  if (y < o.baseY || y > o.baseY + o.height) return null
  const hx = ax + dx * t - o.x
  const hz = az + dz * t - o.z
  const len = Math.hypot(hx, hz) || 1
  return { t, x: ax + dx * t, y, z: az + dz * t, nx: hx / len, ny: 0, nz: hz / len, kind: o.kind }
}

/** Nearest obstacle hit on segment a->b. `losOnly` skips obstacles that do not block sight. */
export function segmentObstacleHit(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  losOnly = false,
): SegmentHit | null {
  let best: SegmentHit | null = null
  for (const o of OBSTACLES) {
    if (losOnly && !o.blocksLOS) continue
    const hit = o.shape === 'box' ? segmentBoxHit(ax, ay, az, bx, by, bz, o) : segmentCircleHit(ax, ay, az, bx, by, bz, o)
    if (hit && (!best || hit.t < best.t)) best = hit
  }
  return best
}

export interface GroundHit {
  t: number
  x: number
  y: number
  z: number
  water: boolean
}

/** First point along the segment where the line goes below the ground (terrain or bridge deck). */
export function segmentGroundHit(ax: number, ay: number, az: number, bx: number, by: number, bz: number): GroundHit | null {
  const dist = Math.hypot(bx - ax, by - ay, bz - az)
  const steps = Math.max(1, Math.ceil(dist / 1.5))
  let prevT = 0
  let prevAbove = ay - groundHeightAt(ax, az)
  if (prevAbove <= 0) return { t: 0, x: ax, y: ay, z: az, water: isWater(ax, az) }
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const x = ax + (bx - ax) * t
    const y = ay + (by - ay) * t
    const z = az + (bz - az) * t
    const above = y - groundHeightAt(x, z)
    if (above <= 0) {
      const frac = prevAbove / (prevAbove - above)
      const ht = prevT + (t - prevT) * frac
      const hx = ax + (bx - ax) * ht
      const hy = ay + (by - ay) * ht
      const hz = az + (bz - az) * ht
      return { t: ht, x: hx, y: hy, z: hz, water: isWater(hx, hz) }
    }
    prevT = t
    prevAbove = above
  }
  return null
}

/** True if terrain / bridge / building blocks the line from a to b. */
export function losBlockedByTerrain(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, bz - az)
  const steps = Math.max(2, Math.ceil(dist / 4))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const x = ax + (bx - ax) * t
    const z = az + (bz - az) * t
    const y = ay + (by - ay) * t
    if (groundHeightAt(x, z) > y - 0.2) return true
  }
  return false
}

export function lineOfSight(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
  if (losBlockedByTerrain(ax, ay, az, bx, by, bz)) return false
  return segmentObstacleHit(ax, ay, az, bx, by, bz, true) === null
}

/** Convenience for cover placement and spawning: is this point comfortably dry and above water? */
export function isDryGround(x: number, z: number, margin = 0.5): boolean {
  return !isOnBridge(x, z) && !isWater(x, z) && terrainHeightAt(x, z) > WATER_LEVEL + margin
}
