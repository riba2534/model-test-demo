import { WATER_LEVEL, mulberry32 } from '../config.ts'
import {
  RIVER,
  ROADS,
  fieldAt,
  groundNormalAt,
  isOnBridge,
  nearestRoad,
  terrainHeightAt,
  type PolylinePoint,
} from './heightfield.ts'
import { BASES, BUILDINGS, ROCKS, SPAWNS } from './mapLayout.ts'

/**
 * Deterministic vegetation / soft cover placement for MALINOVKA.
 * The renderer instantiates exactly these trees, bushes and haystacks;
 * the simulation uses the same bush circles for concealment.
 */

export type TreeKind = 'pine' | 'birch' | 'oak' | 'poplar'

export interface TreeDef {
  x: number
  z: number
  kind: TreeKind
  scale: number
  yaw: number
}

export type BushKind = 'bush' | 'reeds'

export interface BushDef {
  x: number
  z: number
  r: number
  kind: BushKind
}

export interface HaystackDef {
  x: number
  z: number
  r: number
  yaw: number
}

interface ForestBlob {
  x: number
  z: number
  r: number
  count: number
  kinds: TreeKind[]
}

const FORESTS: ForestBlob[] = [
  { x: -390, z: -370, r: 112, count: 130, kinds: ['birch', 'oak', 'pine'] },
  { x: 410, z: -360, r: 96, count: 96, kinds: ['pine', 'pine', 'birch'] },
  { x: 385, z: 365, r: 118, count: 122, kinds: ['oak', 'birch', 'poplar'] },
  { x: -390, z: 365, r: 86, count: 70, kinds: ['pine', 'birch'] },
]

const SPOTS: Array<[number, number]> = [
  ...SPAWNS.ally.map((s): [number, number] => [s.x, s.z]),
  ...SPAWNS.enemy.map((s): [number, number] => [s.x, s.z]),
]

function distanceToBuilding(x: number, z: number): number {
  let best = Infinity
  for (const b of BUILDINGS) {
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    const wx = x - b.x
    const wz = z - b.z
    const lx = wx * c - wz * s
    const lz = wx * s + wz * c
    const dx = Math.max(Math.abs(lx) - b.w / 2, 0)
    const dz = Math.max(Math.abs(lz) - b.d / 2, 0)
    const d = Math.hypot(dx, dz)
    if (d < best) best = d
  }
  return best
}

function baseClearance(x: number, z: number): number {
  let best = Infinity
  for (const key of ['ally', 'enemy'] as const) {
    const b = BASES[key]
    const d = Math.hypot(x - b.x, z - b.z) - b.radius
    if (d < best) best = d
  }
  return best
}

function spawnClearance(x: number, z: number): number {
  let best = Infinity
  for (const [sx, sz] of SPOTS) {
    const d = Math.hypot(x - sx, z - sz)
    if (d < best) best = d
  }
  return best
}

function rockClearance(x: number, z: number): number {
  let best = Infinity
  for (const r of ROCKS) {
    const d = Math.hypot(x - r.x, z - r.z) - r.r
    if (d < best) best = d
  }
  return best
}

function validTree(x: number, z: number): boolean {
  if (Math.abs(x) > 478 || Math.abs(z) > 478) return false
  if (isOnBridge(x, z)) return false
  if (terrainHeightAt(x, z) < WATER_LEVEL + 0.75) return false
  if (groundNormalAt(x, z).y < 0.86) return false
  if (fieldAt(x, z)) return false
  if (nearestRoad(x, z).d < nearestRoad(x, z).road.width / 2 + 2.6) return false
  if (distanceToBuilding(x, z) < 4.5) return false
  if (rockClearance(x, z) < 2.5) return false
  if (baseClearance(x, z) < 14) return false
  if (spawnClearance(x, z) < 13) return false
  return true
}

function validBush(x: number, z: number, reeds: boolean): boolean {
  if (Math.abs(x) > 482 || Math.abs(z) > 482) return false
  if (isOnBridge(x, z)) return false
  if (terrainHeightAt(x, z) < WATER_LEVEL + (reeds ? 0.18 : 0.5)) return false
  if (reeds && terrainHeightAt(x, z) > WATER_LEVEL + 3.2) return false
  if (!reeds && fieldAt(x, z)) return false
  if (!reeds && nearestRoad(x, z).d < nearestRoad(x, z).road.width / 2 + 1.4) return false
  if (distanceToBuilding(x, z) < 3) return false
  if (rockClearance(x, z) < 1.5) return false
  if (baseClearance(x, z) < 6) return false
  if (spawnClearance(x, z) < 9) return false
  return true
}

function validHaystack(x: number, z: number): boolean {
  if (Math.abs(x) > 460 || Math.abs(z) > 460) return false
  if (isOnBridge(x, z)) return false
  if (terrainHeightAt(x, z) < WATER_LEVEL + 1) return false
  if (groundNormalAt(x, z).y < 0.9) return false
  if (nearestRoad(x, z).d < nearestRoad(x, z).road.width / 2 + 4) return false
  if (distanceToBuilding(x, z) < 10) return false
  if (rockClearance(x, z) < 4) return false
  if (baseClearance(x, z) < 10) return false
  if (spawnClearance(x, z) < 16) return false
  return true
}

function alongPolyline(points: readonly PolylinePoint[], rng: () => number): { x: number; z: number; px: number; pz: number } {
  const i = Math.floor(rng() * (points.length - 1))
  const t = rng()
  const ax = points[i][0]
  const az = points[i][1]
  const bx = points[i + 1][0]
  const bz = points[i + 1][1]
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, px: pxNormal(points, i), pz: pzNormal(points, i) }
}

function pxNormal(points: readonly PolylinePoint[], i: number): number {
  const dx = points[i + 1][0] - points[i][0]
  const dz = points[i + 1][1] - points[i][1]
  const len = Math.hypot(dx, dz) || 1
  return -dz / len
}

function pzNormal(points: readonly PolylinePoint[], i: number): number {
  const dx = points[i + 1][0] - points[i][0]
  const dz = points[i + 1][1] - points[i][1]
  const len = Math.hypot(dx, dz) || 1
  return dx / len
}

function generate(): { trees: TreeDef[]; bushes: BushDef[]; haystacks: HaystackDef[] } {
  const rng = mulberry32(20261214)
  const trees: TreeDef[] = []
  const bushes: BushDef[] = []
  const haystacks: HaystackDef[] = []

  const addTree = (kind: TreeKind, x: number, z: number, scale: number, yaw: number) => {
    if (trees.length >= 600) return
    trees.push({ x, z, kind, scale, yaw })
  }

  // 1. forest blobs
  for (const f of FORESTS) {
    let placed = 0
    for (let attempt = 0; attempt < f.count * 14 && placed < f.count; attempt++) {
      const ang = rng() * Math.PI * 2
      const rad = Math.sqrt(rng()) * f.r
      const x = f.x + Math.cos(ang) * rad
      const z = f.z + Math.sin(ang) * rad
      if (!validTree(x, z)) continue
      const kind = f.kinds[Math.floor(rng() * f.kinds.length)]
      const scale = 0.85 + rng() * 0.55
      const yaw = rng() * Math.PI * 2
      addTree(kind, x, z, scale, yaw)
      placed++
    }
  }

  // 2. tree lines along the river banks
  let riverPlaced = 0
  for (let attempt = 0; attempt < 900 && riverPlaced < 72; attempt++) {
    const p = alongPolyline(RIVER, rng)
    const side = rng() < 0.5 ? -1 : 1
    const off = 17 + rng() * 15
    const x = p.x + p.px * off * side
    const z = p.z + p.pz * off * side
    if (!validTree(x, z)) continue
    const kind: TreeKind = rng() < 0.45 ? 'birch' : rng() < 0.7 ? 'poplar' : 'oak'
    addTree(kind, x, z, 0.9 + rng() * 0.45, rng() * Math.PI * 2)
    riverPlaced++
  }

  // 3. scattered meadow trees
  let scattered = 0
  for (let attempt = 0; attempt < 1400 && scattered < 58; attempt++) {
    const x = (rng() * 2 - 1) * 462
    const z = (rng() * 2 - 1) * 462
    if (!validTree(x, z)) continue
    const kind: TreeKind = rng() < 0.4 ? 'oak' : rng() < 0.7 ? 'birch' : 'poplar'
    addTree(kind, x, z, 0.95 + rng() * 0.5, rng() * Math.PI * 2)
    scattered++
  }

  const addBush = (x: number, z: number, r: number, kind: BushKind) => {
    if (bushes.length >= 420) return
    bushes.push({ x, z, r, kind })
  }

  // 4. reeds along the river
  let reeds = 0
  for (let attempt = 0; attempt < 900 && reeds < 74; attempt++) {
    const p = alongPolyline(RIVER, rng)
    const side = rng() < 0.5 ? -1 : 1
    const off = 10.5 + rng() * 6.5
    const x = p.x + p.px * off * side
    const z = p.z + p.pz * off * side
    if (!validBush(x, z, true)) continue
    addBush(x, z, 2.2 + rng() * 1.1, 'reeds')
    reeds++
  }

  // 5. bush ring around forests
  let edge = 0
  for (let attempt = 0; attempt < 1400 && edge < 96; attempt++) {
    const f = FORESTS[Math.floor(rng() * FORESTS.length)]
    const ang = rng() * Math.PI * 2
    const rad = f.r * (0.78 + rng() * 0.42)
    const x = f.x + Math.cos(ang) * rad
    const z = f.z + Math.sin(ang) * rad
    if (!validBush(x, z, false)) continue
    addBush(x, z, 2.1 + rng() * 1.3, 'bush')
    edge++
  }

  // 6. roadside bushes and field hedges
  let roadside = 0
  for (let attempt = 0; attempt < 1100 && roadside < 84; attempt++) {
    const road = ROADS[Math.floor(rng() * ROADS.length)]
    const p = alongPolyline(road.points, rng)
    const side = rng() < 0.5 ? -1 : 1
    const off = road.width / 2 + 2.2 + rng() * 3.2
    const x = p.x + p.px * off * side
    const z = p.z + p.pz * off * side
    if (!validBush(x, z, false)) continue
    addBush(x, z, 2.0 + rng() * 1.2, 'bush')
    roadside++
  }

  // 7. scattered bushes
  let scatterBush = 0
  for (let attempt = 0; attempt < 1400 && scatterBush < 66; attempt++) {
    const x = (rng() * 2 - 1) * 465
    const z = (rng() * 2 - 1) * 465
    if (!validBush(x, z, false)) continue
    addBush(x, z, 2.1 + rng() * 1.4, 'bush')
    scatterBush++
  }

  // 8. haystacks
  for (let attempt = 0; attempt < 900 && haystacks.length < 14; attempt++) {
    const x = (rng() * 2 - 1) * 420
    const z = (rng() * 2 - 1) * 420
    if (!validHaystack(x, z)) continue
    haystacks.push({ x, z, r: 2.1 + rng() * 0.8, yaw: rng() * Math.PI })
  }

  return { trees, bushes, haystacks }
}

const generated = generate()

export const TREES: TreeDef[] = generated.trees
export const BUSHES: BushDef[] = generated.bushes
export const HAYSTACKS: HaystackDef[] = generated.haystacks

/** Soft cover value 0..1 at a point (bush 0.5, haystack 0.3). */
export function concealmentAt(x: number, z: number): number {
  let cover = 0
  for (const b of BUSHES) {
    const dx = x - b.x
    const dz = z - b.z
    const r = b.r + 0.8
    if (dx * dx + dz * dz < r * r) {
      const v = b.kind === 'reeds' ? 0.42 : 0.5
      if (v > cover) cover = v
    }
  }
  for (const h of HAYSTACKS) {
    const dx = x - h.x
    const dz = z - h.z
    const r = h.r + 0.6
    if (dx * dx + dz * dz < r * r && cover < 0.3) cover = 0.3
  }
  return cover
}
