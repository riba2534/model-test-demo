import { MAP_HALF, WATER_LEVEL, mulberry32, smoothstep } from '../config.ts'
import type { Quality } from '../config.ts'
import {
  BRIDGES,
  FIELDS as FIELDS_LOCAL,
  RIVER,
  bridgeHeightAt,
  fieldAt,
  groundKindAt,
  isOnBridge,
  isWater,
  nearestOnPolyline,
  nearestRoad,
  terrainHeightAt,
  type BridgeDef,
  type PolylinePoint,
} from './heightfield.ts'
import { BASES, BUILDINGS } from './mapLayout.ts'

/* ------------------------------------------------------------------ *
 * Pure layout / geometry helpers for the world renderer.
 * No THREE or DOM dependency so they can be unit-tested with Node.
 * ------------------------------------------------------------------ */

export interface WorldQuality {
  shadowMapSize: 1024 | 2048 | 4096
  shadowExtent: number
  terrainRes: number
  grassCount: number
  grassRadius: number
  cropFactor: number
  flowerCount: number
  stoneCount: number
  bushDensity: number
  hangarDust: number
}

export function worldQuality(q: Quality): WorldQuality {
  switch (q) {
    case 0:
      return {
        shadowMapSize: 1024,
        shadowExtent: 55,
        terrainRes: 160,
        grassCount: 4200,
        grassRadius: 26,
        cropFactor: 0.3,
        flowerCount: 180,
        stoneCount: 120,
        bushDensity: 0.6,
        hangarDust: 120,
      }
    case 1:
      return {
        shadowMapSize: 2048,
        shadowExtent: 68,
        terrainRes: 208,
        grassCount: 13000,
        grassRadius: 37,
        cropFactor: 0.6,
        flowerCount: 360,
        stoneCount: 220,
        bushDensity: 0.8,
        hangarDust: 220,
      }
    case 2:
      return {
        shadowMapSize: 2048,
        shadowExtent: 82,
        terrainRes: 272,
        grassCount: 26000,
        grassRadius: 46,
        cropFactor: 0.95,
        flowerCount: 620,
        stoneCount: 340,
        bushDensity: 1,
        hangarDust: 320,
      }
    default:
      return {
        shadowMapSize: 4096,
        shadowExtent: 100,
        terrainRes: 336,
        grassCount: 38000,
        grassRadius: 54,
        cropFactor: 1.25,
        flowerCount: 900,
        stoneCount: 460,
        bushDensity: 1,
        hangarDust: 420,
      }
  }
}

/* ------------------------------------------------------------------ *
 * Terrain grid
 * ------------------------------------------------------------------ */

export const TERRAIN_INNER = 520
export const TERRAIN_OUTER = 1500

/** Non-uniform grid coordinate: dense (±3.5 m) over the playable map, stretched out to the horizon. */
export function terrainCoord(u: number): number {
  const a = Math.abs(u)
  const v = TERRAIN_INNER * a + (TERRAIN_OUTER - TERRAIN_INNER) * a * a * a
  return u < 0 ? -v : v
}

/** Trailing ridge ring so the world does not end in a flat plane at the horizon. */
export function farTerrainBonus(x: number, z: number): number {
  const r = Math.hypot(x, z)
  if (r <= 540) return 0
  const t = smoothstep(540, 1250, r)
  const ang = Math.atan2(z, x)
  const ridge =
    34 +
    20 * Math.sin(ang * 3.0 + 0.7) +
    12 * Math.sin(ang * 6.0 + 1.9) +
    8 * Math.sin(ang * 11.0 + 2.1) +
    4 * Math.sin(ang * 19.0 + 0.4)
  return t * ridge
}

export function renderedTerrainHeightAt(x: number, z: number): number {
  return terrainHeightAt(x, z) + farTerrainBonus(x, z)
}

export interface TerrainGridData {
  res: number
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: Uint32Array
}

export function buildTerrainGrid(res: number): TerrainGridData {
  const n = res + 1
  const count = n * n
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  const coords = new Float32Array(n)
  for (let i = 0; i < n; i++) coords[i] = terrainCoord((i / res) * 2 - 1)

  const heights = new Float32Array(count)
  for (let j = 0; j < n; j++) {
    const z = coords[j]
    for (let i = 0; i < n; i++) {
      const x = coords[i]
      const h = renderedTerrainHeightAt(x, z)
      const k = j * n + i
      heights[k] = h
      positions[k * 3] = x
      positions[k * 3 + 1] = h
      positions[k * 3 + 2] = z
      uvs[k * 2] = (x + MAP_HALF) / (2 * MAP_HALF)
      uvs[k * 2 + 1] = (z + MAP_HALF) / (2 * MAP_HALF)
    }
  }

  for (let j = 0; j < n; j++) {
    const j0 = Math.max(0, j - 1)
    const j1 = Math.min(n - 1, j + 1)
    const dz = coords[j1] - coords[j0]
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1)
      const i1 = Math.min(n - 1, i + 1)
      const dx = coords[i1] - coords[i0]
      const dhdx = (heights[j * n + i1] - heights[j * n + i0]) / dx
      const dhdz = (heights[j1 * n + i] - heights[j0 * n + i]) / dz
      let nx = -dhdx
      let ny = 1
      let nz = -dhdz
      const len = Math.hypot(nx, ny, nz) || 1
      nx /= len
      ny /= len
      nz /= len
      const k = (j * n + i) * 3
      normals[k] = nx
      normals[k + 1] = ny
      normals[k + 2] = nz
    }
  }

  const indices = new Uint32Array(res * res * 6)
  let p = 0
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * n + i
      const b = a + 1
      const c = a + n
      const d = c + 1
      // counter-clockwise when viewed from above (+y)
      indices[p++] = a
      indices[p++] = c
      indices[p++] = b
      indices[p++] = b
      indices[p++] = c
      indices[p++] = d
    }
  }

  return { res, positions, normals, uvs, indices }
}

/* ------------------------------------------------------------------ *
 * Bridges
 * ------------------------------------------------------------------ */

export interface BridgeDeckPoint {
  x: number
  y: number
  z: number
  s: number
}

/** Centreline samples of a bridge deck following bridgeHeightAt() exactly. */
export function sampleBridgeDeck(b: BridgeDef, segments: number): BridgeDeckPoint[] {
  const out: BridgeDeckPoint[] = []
  const ax = Math.sin(b.yaw)
  const az = Math.cos(b.yaw)
  for (let i = 0; i <= segments; i++) {
    const s = -b.halfLength + (2 * b.halfLength * i) / segments
    out.push({
      x: b.x + ax * s,
      y: bridgeHeightAt(b, s),
      z: b.z + az * s,
      s,
    })
  }
  return out
}

/** World point on a bridge deck at longitudinal s and lateral offset u (positive = left/E? uses local x axis). */
export function bridgeDeckPoint(b: BridgeDef, s: number, u: number, lift = 0): { x: number; y: number; z: number } {
  const ax = Math.sin(b.yaw)
  const az = Math.cos(b.yaw)
  // lateral axis = (cos yaw, -sin yaw) matches heightfield's bridgeLocal u
  return {
    x: b.x + ax * s + Math.cos(b.yaw) * u,
    y: bridgeHeightAt(b, s) + lift,
    z: b.z + az * s - Math.sin(b.yaw) * u,
  }
}

/** Deck sample for tests / water piers: height offset from terrain at the bridge ends must be zero. */
export function bridgeEndsGrounded(b: BridgeDef): boolean {
  const north = bridgeDeckPoint(b, -b.halfLength, 0).y
  const south = bridgeDeckPoint(b, b.halfLength, 0).y
  return Math.abs(north - terrainHeightAt(b.x - Math.sin(b.yaw) * b.halfLength, b.z - Math.cos(b.yaw) * b.halfLength)) < 0.01 &&
    Math.abs(south - terrainHeightAt(b.x + Math.sin(b.yaw) * b.halfLength, b.z + Math.cos(b.yaw) * b.halfLength)) < 0.01
}

/* ------------------------------------------------------------------ *
 * River ribbon
 * ------------------------------------------------------------------ */

export interface RiverSample {
  x: number
  z: number
  nx: number
  nz: number
  arc: number
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t
  const t3 = t2 * t
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
}

/** Smooth ribbon centreline along RIVER, extended beyond the map so the river reaches the horizon. */
export function sampleRiverRibbon(step = 12): RiverSample[] {
  const pts: PolylinePoint[] = RIVER.slice()
  const first = pts[0]
  const second = pts[1]
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]
  const ext = 420
  const d0x = first[0] - second[0]
  const d0z = first[1] - second[1]
  const l0 = Math.hypot(d0x, d0z) || 1
  const d1x = last[0] - prev[0]
  const d1z = last[1] - prev[1]
  const l1 = Math.hypot(d1x, d1z) || 1
  const extPts: PolylinePoint[] = [
    [first[0] + (d0x / l0) * ext, first[1] + (d0z / l0) * ext],
    ...pts,
    [last[0] + (d1x / l1) * ext, last[1] + (d1z / l1) * ext],
  ]

  const dense: PolylinePoint[] = []
  for (let i = 0; i < extPts.length - 1; i++) {
    const p0 = extPts[Math.max(0, i - 1)]
    const p1 = extPts[i]
    const p2 = extPts[i + 1]
    const p3 = extPts[Math.min(extPts.length - 1, i + 2)]
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const n = Math.max(2, Math.ceil(segLen / step))
    for (let k = 0; k < n; k++) {
      const t = k / n
      dense.push([catmull(p0[0], p1[0], p2[0], p3[0], t), catmull(p0[1], p1[1], p2[1], p3[1], t)])
    }
  }
  dense.push(extPts[extPts.length - 1])

  const out: RiverSample[] = []
  let arc = 0
  for (let i = 0; i < dense.length; i++) {
    const a = dense[Math.max(0, i - 1)]
    const b = dense[Math.min(dense.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const len = Math.hypot(dx, dz) || 1
    if (i > 0) {
      const p = dense[i - 1]
      arc += Math.hypot(dense[i][0] - p[0], dense[i][1] - p[1])
    }
    // lateral normal (perpendicular in xz)
    out.push({ x: dense[i][0], z: dense[i][1], nx: -dz / len, nz: dx / len, arc })
  }
  return out
}

/* ------------------------------------------------------------------ *
 * Ground masks and splat
 * ------------------------------------------------------------------ */

export type SplatChannel = 0 | 1 | 2 | 3

/**
 * Continuous splat weights at (x,z):
 * 0 dirt road, 1 cobblestone, 2 riverbank sand, 3 village mud.
 * The terrain fragment shader combines these with analytic fields/rock in GLSL.
 */
export function splatWeightsAt(x: number, z: number): [number, number, number, number] {
  if (isOnBridge(x, z)) return [0, 0, 0, 0]
  const kind = groundKindAt(x, z)
  let dirt = 0
  let cobble = 0
  let sand = 0
  let mud = 0
  const r = nearestRoad(x, z)
  const halfW = r.road.width / 2
  if (r.d < halfW + 2.2) {
    const edge = 1 - smoothstep(halfW - 0.5, halfW + 2.2, r.d)
    if (r.road.kind === 'cobble') cobble = Math.max(cobble, edge)
    else dirt = Math.max(dirt, edge)
  }
  const inVillage = Math.hypot(x + 305, z + 115) < 96
  if (inVillage) {
    const vr = Math.hypot(x + 305, z + 115)
    const edgeV = 1 - smoothstep(78, 96, vr)
    if (r.d < 12) mud = Math.max(mud, edgeV * (1 - smoothstep(7, 12, r.d)))
  }
  const rd = nearestOnPolyline(RIVER, x, z).d
  if (rd < 21) sand = Math.max(sand, 1 - smoothstep(13, 21, rd))
  if (kind === 'cobble') cobble = Math.max(cobble, 0.9)
  if (kind === 'dirt') dirt = Math.max(dirt, 0.9)
  if (isWater(x, z)) {
    // river bed: sand / mud mix
    sand = Math.max(sand, 0.7)
  }
  return [dirt, cobble, sand, mud]
}

/** Ground mask used by procedural grass/crop placement (cheap lookup after baking). */
export function grassBakeValue(x: number, z: number): number {
  if (Math.abs(x) > 492 || Math.abs(z) > 492) return 0
  if (isOnBridge(x, z)) return 0
  const h = terrainHeightAt(x, z)
  if (h < WATER_LEVEL + 0.25) return 0
  if (fieldAt(x, z)) return 0
  const kind = groundKindAt(x, z)
  if (kind !== 'grass') return 0
  for (const b of [BASES.ally, BASES.enemy]) {
    const d = Math.hypot(x - b.x, z - b.z)
    // keep the flag pole plinth clear and mow a clean track where the capture ring sits
    if (d < 3.0 || (d > 27.2 && d < 33.6)) return 0
  }
  for (const b of BUILDINGS) {
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    const wx = x - b.x
    const wz = z - b.z
    const lx = wx * c - wz * s
    const lz = wx * s + wz * c
    if (Math.abs(lx) < b.w / 2 + 0.6 && Math.abs(lz) < b.d / 2 + 0.6) return 0
  }
  return 1
}

export interface GroundMaskData {
  size: number
  /** 1 = grass/small plants allowed, 0 = not */
  allow: Uint8Array
  /** terrain height sampled at the mask centre, quantised to 1/32 m */
  height: Uint8Array
}

export const GROUND_MASK_SIZE = 256
const GROUND_MASK_HALF = 500
const GROUND_MASK_H_MIN = -8
const GROUND_MASK_H_MAX = 56

export function buildGroundMask(): GroundMaskData {
  const size = GROUND_MASK_SIZE
  const allow = new Uint8Array(size * size)
  const height = new Uint8Array(size * size)
  for (let j = 0; j < size; j++) {
    const z = -GROUND_MASK_HALF + ((j + 0.5) / size) * 2 * GROUND_MASK_HALF
    for (let i = 0; i < size; i++) {
      const x = -GROUND_MASK_HALF + ((i + 0.5) / size) * 2 * GROUND_MASK_HALF
      const k = j * size + i
      allow[k] = grassBakeValue(x, z)
      const h = terrainHeightAt(x, z)
      height[k] = Math.max(0, Math.min(255, Math.round(((h - GROUND_MASK_H_MIN) / (GROUND_MASK_H_MAX - GROUND_MASK_H_MIN)) * 255)))
    }
  }
  return { size, allow, height }
}

export function sampleGroundMask(mask: GroundMaskData, x: number, z: number): { allow: boolean; height: number } {
  const fx = ((x + GROUND_MASK_HALF) / (2 * GROUND_MASK_HALF)) * mask.size
  const fz = ((z + GROUND_MASK_HALF) / (2 * GROUND_MASK_HALF)) * mask.size
  const i = Math.floor(fx)
  const j = Math.floor(fz)
  if (i < 0 || j < 0 || i >= mask.size || j >= mask.size) return { allow: false, height: 0 }
  const k = j * mask.size + i
  return {
    allow: mask.allow[k] === 1,
    height: GROUND_MASK_H_MIN + (mask.height[k] / 255) * (GROUND_MASK_H_MAX - GROUND_MASK_H_MIN),
  }
}

/* ------------------------------------------------------------------ *
 * Crop placement
 * ------------------------------------------------------------------ */

export interface CropInstance {
  x: number
  y: number
  z: number
  yaw: number
  scale: number
  /** 0 wheat, 2 green crop */
  kind: 0 | 2
}

export function buildCropPlacements(cropFactor: number): CropInstance[] {
  const rng = mulberry32(0x51f15e)
  const out: CropInstance[] = []
  const wheatDensity = 0.5 * cropFactor
  const greenDensity = 0.75 * cropFactor
  for (const f of FIELDS_LOCAL) {
    if (f.crop === 1) continue
    const density = f.crop === 0 ? wheatDensity : greenDensity
    const target = Math.round(f.w * f.d * density)
    const c = Math.cos(f.yaw)
    const s = Math.sin(f.yaw)
    let placed = 0
    for (let attempt = 0; attempt < target * 4 && placed < target; attempt++) {
      const lx = (rng() * 2 - 1) * (f.w / 2 - 1.2)
      const lz = (rng() * 2 - 1) * (f.d / 2 - 1.2)
      const x = f.x + lx * c + lz * s
      const z = f.z - lx * s + lz * c
      if (isWater(x, z)) continue
      const nr = nearestRoad(x, z)
      if (nr.d < nr.road.width / 2 + 0.8) continue
      out.push({
        x,
        y: terrainHeightAt(x, z),
        z,
        yaw: f.yaw + (rng() - 0.5) * 0.5,
        scale: 0.75 + rng() * 0.5,
        kind: f.crop === 0 ? 0 : 2,
      })
      placed++
    }
  }
  return out
}

/* ------------------------------------------------------------------ *
 * Misc
 * ------------------------------------------------------------------ */

export function bridgePierPositions(b: BridgeDef): number[] {
  // longitudinal s positions where piers are planted in the river bed
  return [-12, 0, 12].filter((s) => {
    const p = bridgeDeckPoint(b, s, 0)
    return terrainHeightAt(p.x, p.z) < WATER_LEVEL - 0.3
  })
}

export function bridgeList(): readonly BridgeDef[] {
  return BRIDGES
}

/** Samples around a circle conforming to terrain height (base capture rings). */
export function baseRingPoints(x: number, z: number, radius: number, segments: number, lift: number): Array<{ x: number; y: number; z: number }> {
  const out: Array<{ x: number; y: number; z: number }> = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const px = x + Math.cos(a) * radius
    const pz = z + Math.sin(a) * radius
    out.push({ x: px, y: terrainHeightAt(px, pz) + lift, z: pz })
  }
  return out
}
