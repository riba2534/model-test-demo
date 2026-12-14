import { MAP_HALF, WATER_LEVEL, clamp, lerp, smoothstep } from '../config.ts'

/**
 * Analytic terrain + map topology for MALINOVKA.
 * Pure TypeScript (no THREE dependency) so simulation, rendering, minimap and tests share one source of truth.
 *
 * World frame: x east, z south, y up. 1 unit = 1 meter. Map spans [-500, 500] on both axes.
 * Ally spawns are south (+z) and face north (yaw = PI). Enemy spawns are north (-z) and face south (yaw = 0).
 */

export type PolylinePoint = [number, number]

export interface RoadDef {
  kind: 'dirt' | 'cobble'
  width: number
  points: PolylinePoint[]
}

export interface FieldDef {
  x: number
  z: number
  w: number
  d: number
  yaw: number
  /** 0 = wheat/gold, 1 = plowed earth, 2 = green crop */
  crop: number
}

export interface BridgeDef {
  x: number
  z: number
  /** direction of the span: axis = (sin yaw, cos yaw). yaw = 0 spans along z. */
  yaw: number
  halfLength: number
  halfWidth: number
  deckA: number
  deckB: number
}

export const RIVER: PolylinePoint[] = [
  [-520, 30],
  [-380, 42],
  [-240, 40],
  [-100, 12],
  [50, 18],
  [230, 50],
  [360, 34],
  [520, 58],
]

export const RIVER_HALF_WIDTH = 9

export const ROADS: RoadDef[] = [
  {
    kind: 'dirt',
    width: 6,
    points: [
      [-70, 440],
      [-120, 360],
      [-180, 250],
      [-220, 160],
      [-240, 74],
      [-240, 6],
      [-268, -42],
      [-290, -100],
      [-262, -200],
      [-180, -300],
      [-90, -390],
      [-30, -440],
    ],
  },
  {
    kind: 'dirt',
    width: 6,
    points: [
      [70, 440],
      [120, 360],
      [170, 260],
      [210, 160],
      [230, 84],
      [230, 16],
      [252, -48],
      [287, -108],
      [252, -185],
      [180, -275],
      [100, -355],
      [30, -440],
    ],
  },
  { kind: 'dirt', width: 4.5, points: [[0, 440], [8, 330], [-20, 230], [-70, 150], [-120, 95]] },
  { kind: 'dirt', width: 4.5, points: [[0, -440], [-12, -330], [26, -230], [40, -150], [58, -75]] },
  { kind: 'cobble', width: 7, points: [[-232, -70], [-280, -100], [-330, -115], [-385, -105]] },
  { kind: 'cobble', width: 5.5, points: [[-290, -30], [-300, -80], [-310, -140], [-305, -200]] },
  { kind: 'dirt', width: 4, points: [[-120, 95], [-40, 60], [30, 80], [120, 120], [200, 150], [210, 160]] },
  { kind: 'dirt', width: 4, points: [[58, -75], [140, -90], [220, -110], [287, -108]] },
  { kind: 'dirt', width: 4, points: [[-262, -200], [-160, -160], [-80, -130], [0, -110], [58, -75]] },
]

export const FIELDS: FieldDef[] = [
  { x: 70, z: 190, w: 120, d: 85, yaw: 0.18, crop: 0 },
  { x: -110, z: 230, w: 100, d: 75, yaw: -0.28, crop: 1 },
  { x: 190, z: -140, w: 80, d: 70, yaw: 0.08, crop: 2 },
  { x: -45, z: -235, w: 105, d: 70, yaw: 0.3, crop: 0 },
  { x: 330, z: 190, w: 90, d: 105, yaw: -0.2, crop: 1 },
  { x: -175, z: 355, w: 95, d: 60, yaw: 0.1, crop: 2 },
  { x: 165, z: 345, w: 80, d: 55, yaw: -0.12, crop: 1 },
]

export const BRIDGES: BridgeDef[] = [
  { x: -240, z: 40, yaw: 0, halfLength: 34, halfWidth: 8, deckA: 0, deckB: 0 },
  { x: 230, z: 50, yaw: 0, halfLength: 34, halfWidth: 8, deckA: 0, deckB: 0 },
]

interface FlattenPad {
  x: number
  z: number
  r: number
  blend: number
  h: number
}

function gauss(x: number, z: number, cx: number, cz: number, sx: number, sz: number): number {
  const dx = (x - cx) / sx
  const dz = (z - cz) / sz
  return Math.exp(-0.5 * (dx * dx + dz * dz))
}

function rawTerrain(x: number, z: number): number {
  let h = 2.6
  h += 4.2 * Math.sin(x * 0.0042 + 0.6) * Math.cos(z * 0.0036 - 0.3)
  h += 2.2 * Math.sin((x - z) * 0.0065 + 1.1)
  h += 1.1 * Math.sin(x * 0.013 + 2.1) * Math.sin(z * 0.011 + 0.4)
  // strategic hills and ridges
  h += 24 * gauss(x, z, 305, -150, 90, 88) // east hill with windmill
  h += 3.5 * gauss(x, z, -30, 140, 80, 70) // small central knoll
  h += 7 * gauss(x, z, 0, -455, 280, 75) // north ridge
  h += 7 * gauss(x, z, 0, 455, 280, 75) // south ridge
  h += 4.5 * gauss(x, z, -310, -120, 140, 130) // west village rise
  return h
}

const PADS: FlattenPad[] = [
  { x: -305, z: -115, r: 115, blend: 45, h: rawTerrain(-305, -115) }, // village
  { x: 300, z: -130, r: 16, blend: 28, h: rawTerrain(300, -130) }, // windmill hilltop (300,-130) near peak
  { x: 0, z: 425, r: 95, blend: 35, h: rawTerrain(0, 430) }, // ally base + spawn plateau
  { x: 0, z: -425, r: 95, blend: 35, h: rawTerrain(0, -430) }, // enemy base + spawn plateau
  // bridge approach aprons (endpoint heights come from raw terrain; river carve is zero there)
  { x: -240, z: 6, r: 8, blend: 8, h: rawTerrain(-240, 6) },
  { x: -240, z: 74, r: 8, blend: 8, h: rawTerrain(-240, 74) },
  { x: 230, z: 16, r: 8, blend: 8, h: rawTerrain(230, 16) },
  { x: 230, z: 84, r: 8, blend: 8, h: rawTerrain(230, 84) },
]

export interface PolyNearest {
  d: number
  seg: number
  t: number
  px: number
  pz: number
}

export function nearestOnPolyline(points: readonly PolylinePoint[], x: number, z: number): PolyNearest {
  let best: PolyNearest = { d: Infinity, seg: 0, t: 0, px: x, pz: z }
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0]
    const az = points[i][1]
    const bx = points[i + 1][0]
    const bz = points[i + 1][1]
    const dx = bx - ax
    const dz = bz - az
    const len2 = dx * dx + dz * dz
    let t = len2 > 0 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0
    t = clamp(t, 0, 1)
    const px = ax + dx * t
    const pz = az + dz * t
    const d = Math.hypot(x - px, z - pz)
    if (d < best.d) best = { d, seg: i, t, px, pz }
  }
  return best
}

export function terrainHeightAt(x: number, z: number): number {
  let h = rawTerrain(x, z)
  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z)
    if (d < p.r + p.blend) {
      const w = 1 - smoothstep(p.r, p.r + p.blend, d)
      h = lerp(h, p.h, w)
    }
  }
  const rn = nearestOnPolyline(RIVER, x, z)
  // river channel: carve down to a fixed riverbed level so the river never dries up over rises
  if (rn.d < 30) {
    const w = 1 - smoothstep(7, 30, rn.d)
    h = lerp(h, -4.6, w)
  }
  return h
}

export function mapClamp(x: number, z: number): [number, number] {
  return [clamp(x, -MAP_HALF + 5, MAP_HALF - 5), clamp(z, -MAP_HALF + 5, MAP_HALF - 5)]
}

export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}

function bridgeLocal(b: BridgeDef, x: number, z: number): { s: number; u: number } {
  const dx = x - b.x
  const dz = z - b.z
  const c = Math.cos(b.yaw)
  const sn = Math.sin(b.yaw)
  return { s: dx * sn + dz * c, u: dx * c - dz * sn }
}

export function bridgeHeightAt(b: BridgeDef, s: number): number {
  const t = clamp((s + b.halfLength) / (2 * b.halfLength), 0, 1)
  return lerp(b.deckA, b.deckB, t) + 0.55 * Math.sin(Math.PI * t)
}

export function onBridgeAt(x: number, z: number): BridgeDef | null {
  for (const b of BRIDGES) {
    const { s, u } = bridgeLocal(b, x, z)
    if (Math.abs(s) <= b.halfLength && Math.abs(u) <= b.halfWidth) return b
  }
  return null
}

export function isOnBridge(x: number, z: number): boolean {
  return onBridgeAt(x, z) !== null
}

/** Terrain height without bridge decks (what the terrain mesh and props sit on). */
export function groundHeightAt(x: number, z: number): number {
  for (const b of BRIDGES) {
    const { s, u } = bridgeLocal(b, x, z)
    if (Math.abs(s) <= b.halfLength && Math.abs(u) <= b.halfWidth) return bridgeHeightAt(b, s)
  }
  return terrainHeightAt(x, z)
}

export function isWater(x: number, z: number): boolean {
  if (isOnBridge(x, z)) return false
  return terrainHeightAt(x, z) < WATER_LEVEL - 0.05
}

export function waterDepthAt(x: number, z: number): number {
  if (isOnBridge(x, z)) return 0
  return Math.max(0, WATER_LEVEL - terrainHeightAt(x, z))
}

/** Unit surface normal. */
export function groundNormalAt(x: number, z: number): { x: number; y: number; z: number } {
  for (const b of BRIDGES) {
    const { s, u } = bridgeLocal(b, x, z)
    if (Math.abs(s) <= b.halfLength && Math.abs(u) <= b.halfWidth) {
      const t = clamp((s + b.halfLength) / (2 * b.halfLength), 0, 1)
      const slope = (b.deckB - b.deckA) / (2 * b.halfLength) + (0.55 * Math.PI * Math.cos(Math.PI * t)) / (2 * b.halfLength)
      const nx = -slope * Math.sin(b.yaw)
      const nz = -slope * Math.cos(b.yaw)
      const len = Math.hypot(nx, 1, nz)
      return { x: nx / len, y: 1 / len, z: nz / len }
    }
  }
  const e = 0.7
  const hx = terrainHeightAt(x + e, z) - terrainHeightAt(x - e, z)
  const hz = terrainHeightAt(x, z + e) - terrainHeightAt(x, z - e)
  const nx = -hx / (2 * e)
  const nz = -hz / (2 * e)
  const len = Math.hypot(nx, 1, nz)
  return { x: nx / len, y: 1 / len, z: nz / len }
}

export function slopeAt(x: number, z: number): number {
  const n = groundNormalAt(x, z)
  return Math.sqrt(Math.max(0, 1 - n.y * n.y)) / Math.max(n.y, 0.01)
}

export interface RoadNearest {
  road: RoadDef
  roadIndex: number
  d: number
  px: number
  pz: number
}

export function nearestRoad(x: number, z: number): RoadNearest {
  let best: RoadNearest | null = null
  for (let i = 0; i < ROADS.length; i++) {
    const road = ROADS[i]
    const n = nearestOnPolyline(road.points, x, z)
    if (!best || n.d < best.d) best = { road, roadIndex: i, d: n.d, px: n.px, pz: n.pz }
  }
  return best as RoadNearest
}

export function fieldAt(x: number, z: number): FieldDef | null {
  for (const f of FIELDS) {
    const dx = x - f.x
    const dz = z - f.z
    const c = Math.cos(f.yaw)
    const s = Math.sin(f.yaw)
    const lx = dx * c - dz * s
    const lz = dx * s + dz * c
    if (Math.abs(lx) <= f.w / 2 && Math.abs(lz) <= f.d / 2) return f
  }
  return null
}

export type GroundKind = 'water' | 'bridge' | 'cobble' | 'dirt' | 'field' | 'sand' | 'grass'

export function groundKindAt(x: number, z: number): GroundKind {
  if (isOnBridge(x, z)) return 'bridge'
  if (isWater(x, z)) return 'water'
  const r = nearestRoad(x, z)
  if (r.d <= r.road.width / 2 + 0.5) return r.road.kind
  const inVillage = Math.hypot(x + 305, z + 115) < 92
  if (inVillage && r.d <= 11) return nearestOnPolyline(ROADS[4].points, x, z).d < 8 ? 'cobble' : 'dirt'
  if (fieldAt(x, z)) return 'field'
  if (nearestOnPolyline(RIVER, x, z).d < 17) return 'sand'
  return 'grass'
}

// initialise bridge deck heights from the terrain at both approaches
for (const b of BRIDGES) {
  const ax = Math.sin(b.yaw)
  const az = Math.cos(b.yaw)
  b.deckA = terrainHeightAt(b.x - ax * b.halfLength, b.z - az * b.halfLength)
  b.deckB = terrainHeightAt(b.x + ax * b.halfLength, b.z + az * b.halfLength)
}
