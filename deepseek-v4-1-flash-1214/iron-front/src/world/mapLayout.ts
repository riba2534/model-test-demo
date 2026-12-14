import { BASE_RADIUS } from '../config.ts'
import { BRIDGES, groundHeightAt, terrainHeightAt, type BridgeDef } from './heightfield.ts'

/**
 * Hand-placed map layout for MALINOVKA: village on the west, windmill hill on the east,
 * a river across the middle with two bridges, farmsteads, rocks, bases and spawns.
 * Shared by the renderer (exact positions), the simulation (colliders / LOS) and the minimap.
 */

export type BuildingKind = 'house' | 'church' | 'barn' | 'shed' | 'ruin' | 'windmill' | 'farmhouse'

export interface BuildingDef {
  id: number
  x: number
  z: number
  yaw: number
  /** width along local x */
  w: number
  /** depth along local z */
  d: number
  /** total height including roof */
  h: number
  kind: BuildingKind
  variant: number
}

export interface RockDef {
  x: number
  z: number
  r: number
  h: number
  yaw: number
}

export interface BaseDef {
  x: number
  z: number
  radius: number
}

export interface SpawnDef {
  x: number
  z: number
  yaw: number
}

export type ObstacleKind = 'building' | 'rock' | 'rail'

export interface ObstacleDef {
  shape: 'box' | 'circle'
  x: number
  z: number
  yaw: number
  /** box half extents in local x / z (0 for circles) */
  hw: number
  hd: number
  /** circle radius (0 for boxes) */
  r: number
  /** world-space elevation of the obstacle base (terrain or bridge deck height) */
  baseY: number
  height: number
  blocksLOS: boolean
  kind: ObstacleKind
}

const rawBuildings: Array<Omit<BuildingDef, 'id'>> = [
  // --- village (west) ---
  { x: -345, z: -80, yaw: 0.1, w: 12, d: 24, h: 17, kind: 'church', variant: 0 },
  { x: -318, z: -52, yaw: 0.15, w: 10, d: 8, h: 5.2, kind: 'house', variant: 0 },
  { x: -236, z: -90, yaw: -1.45, w: 9.5, d: 8, h: 5.0, kind: 'house', variant: 1 },
  { x: -258, z: -132, yaw: 0.3, w: 11, d: 8, h: 5.2, kind: 'house', variant: 2 },
  { x: -392, z: -78, yaw: 0.05, w: 10, d: 8, h: 4.8, kind: 'house', variant: 3 },
  { x: -368, z: -152, yaw: -0.2, w: 11, d: 8.5, h: 5.2, kind: 'house', variant: 0 },
  { x: -338, z: -190, yaw: 0.8, w: 9, d: 7.5, h: 4.8, kind: 'house', variant: 1 },
  { x: -270, z: -238, yaw: 0.6, w: 10, d: 8, h: 5.0, kind: 'house', variant: 2 },
  { x: -190, z: -120, yaw: 1.2, w: 9, d: 7, h: 4.6, kind: 'house', variant: 3 },
  { x: -412, z: -130, yaw: 0.9, w: 10, d: 8, h: 5.0, kind: 'house', variant: 0 },
  { x: -205, z: -205, yaw: 0.15, w: 17, d: 11, h: 7.2, kind: 'barn', variant: 0 },
  { x: -370, z: -28, yaw: 0.5, w: 6, d: 5, h: 3.4, kind: 'shed', variant: 0 },
  { x: -308, z: -242, yaw: 0.35, w: 11, d: 8, h: 4.0, kind: 'ruin', variant: 0 },
  { x: -228, z: -40, yaw: 0.9, w: 8, d: 6, h: 3.2, kind: 'ruin', variant: 1 },
  // --- north farmstead (center-east) ---
  { x: 130, z: -215, yaw: 0.25, w: 11, d: 8, h: 5.2, kind: 'farmhouse', variant: 1 },
  { x: 105, z: -228, yaw: -0.4, w: 15, d: 10, h: 6.8, kind: 'barn', variant: 1 },
  // --- south farmstead ---
  { x: 92, z: 248, yaw: -0.2, w: 11, d: 8, h: 5.0, kind: 'farmhouse', variant: 2 },
  { x: 112, z: 232, yaw: 0.5, w: 6, d: 5, h: 3.2, kind: 'shed', variant: 1 },
  // --- windmill hill (east) ---
  { x: 300, z: -130, yaw: 0.35, w: 8, d: 8, h: 17, kind: 'windmill', variant: 0 },
]

export const BUILDINGS: BuildingDef[] = rawBuildings.map((b, id) => ({ ...b, id }))

export const ROCKS: RockDef[] = [
  { x: 40, z: 150, r: 3.2, h: 2.8, yaw: 0.4 },
  { x: -35, z: 120, r: 2.6, h: 2.2, yaw: 1.1 },
  { x: 100, z: 62, r: 3.8, h: 3.4, yaw: 0.2 },
  { x: 150, z: 230, r: 2.4, h: 2.0, yaw: 2.0 },
  { x: -60, z: 290, r: 3.0, h: 2.6, yaw: 0.7 },
  { x: 250, z: 180, r: 3.5, h: 3.0, yaw: 1.5 },
  { x: 330, z: 60, r: 2.8, h: 2.4, yaw: 0.9 },
  { x: -140, z: -40, r: 3.0, h: 2.6, yaw: 2.4 },
  { x: -100, z: -180, r: 3.6, h: 3.0, yaw: 0.3 },
  { x: 10, z: -160, r: 2.5, h: 2.0, yaw: 1.7 },
  { x: 350, z: -260, r: 3.2, h: 2.8, yaw: 0.5 },
  { x: 180, z: -100, r: 2.2, h: 1.8, yaw: 2.2 },
  { x: -20, z: 70, r: 2.4, h: 2.0, yaw: 1.0 },
  { x: 140, z: 330, r: 3.0, h: 2.6, yaw: 0.1 },
  { x: -200, z: 330, r: 2.6, h: 2.2, yaw: 1.3 },
  { x: 400, z: 150, r: 3.4, h: 3.0, yaw: 0.8 },
  { x: 280, z: 300, r: 2.6, h: 2.2, yaw: 2.6 },
  { x: 60, z: -300, r: 3.2, h: 2.8, yaw: 0.6 },
  { x: -150, z: -300, r: 2.4, h: 2.0, yaw: 1.9 },
  { x: 380, z: -40, r: 3.0, h: 2.6, yaw: 0.2 },
  { x: 210, z: -30, r: 2.8, h: 2.4, yaw: 1.4 },
  { x: -330, z: -330, r: 3.4, h: 3.0, yaw: 2.8 },
]

export const BASES: { ally: BaseDef; enemy: BaseDef } = {
  ally: { x: 0, z: 395, radius: BASE_RADIUS },
  enemy: { x: 0, z: -395, radius: BASE_RADIUS },
}

export const SPAWNS: { ally: SpawnDef[]; enemy: SpawnDef[] } = {
  ally: [
    { x: -72, z: 440, yaw: Math.PI },
    { x: -48, z: 450, yaw: Math.PI },
    { x: -24, z: 444, yaw: Math.PI },
    { x: 0, z: 454, yaw: Math.PI },
    { x: 24, z: 444, yaw: Math.PI },
    { x: 48, z: 450, yaw: Math.PI },
    { x: 72, z: 440, yaw: Math.PI },
  ],
  enemy: [
    { x: -72, z: -440, yaw: 0 },
    { x: -48, z: -450, yaw: 0 },
    { x: -24, z: -444, yaw: 0 },
    { x: 0, z: -454, yaw: 0 },
    { x: 24, z: -444, yaw: 0 },
    { x: 48, z: -450, yaw: 0 },
    { x: 72, z: -440, yaw: 0 },
  ],
}

function buildObstacles(): ObstacleDef[] {
  const list: ObstacleDef[] = []
  for (const b of BUILDINGS) {
    list.push({
      shape: 'box',
      x: b.x,
      z: b.z,
      yaw: b.yaw,
      hw: b.w / 2,
      hd: b.d / 2,
      r: 0,
      baseY: terrainHeightAt(b.x, b.z),
      height: b.h * 0.92,
      blocksLOS: true,
      kind: 'building',
    })
  }
  for (const r of ROCKS) {
    list.push({
      shape: 'circle',
      x: r.x,
      z: r.z,
      yaw: 0,
      hw: 0,
      hd: 0,
      r: r.r * 0.88,
      baseY: terrainHeightAt(r.x, r.z),
      height: r.h,
      blocksLOS: r.h >= 1.6 && r.r >= 2.3,
      kind: 'rock',
    })
  }
  for (const b of BRIDGES) {
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    for (const side of [-1, 1]) {
      const off = side * (b.halfWidth - 0.2)
      const rx = b.x + c * off
      const rz = b.z - s * off
      list.push({
        shape: 'box',
        x: rx,
        z: rz,
        yaw: b.yaw,
        hw: 0.15,
        hd: b.halfLength,
        r: 0,
        baseY: groundHeightAt(rx, rz),
        height: 1.15,
        blocksLOS: false,
        kind: 'rail',
      })
    }
  }
  return list
}

export const OBSTACLES: ObstacleDef[] = buildObstacles()

export function bridgeAtPoint(x: number, z: number): BridgeDef | null {
  for (const b of BRIDGES) {
    const dx = x - b.x
    const dz = z - b.z
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    const along = dx * s + dz * c
    const lat = dx * c - dz * s
    if (Math.abs(along) <= b.halfLength && Math.abs(lat) <= b.halfWidth) return b
  }
  return null
}

export function buildingGroundY(b: BuildingDef): number {
  return terrainHeightAt(b.x, b.z)
}
