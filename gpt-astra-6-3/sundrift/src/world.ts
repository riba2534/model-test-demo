import type { Group, Scene } from 'three'
export const BLOCK = 112
export const X = [-672, -560, -448, -336, -224, -112, 0]
export const Z = [-448, -336, -224, -112, 0, 112, 224, 336, 448]
export const START = { x: 5.16, z: 171.9, yaw: 0 }
export const ROAD = 8 // half width: two lanes per direction, right hand traffic
export const EDGE = 13 // sidewalk outer edge
export const BOUNDS = { minX: -688, maxX: 41, minZ: -464, maxZ: 464 }
export type Point = { x: number; z: number }
export type Obstacle = { x: number; z: number; hx: number; hz: number; height?: number } // half width and half depth
export type Scenery = { obstacles: Obstacle[]; update?: (t: number) => void }
export type BuildScene = (scene: Scene) => Scenery
export type CarType = 'sport' | 'sedan' | 'taxi' | 'police' | 'suv'
export type Vehicle = {
  root: Group
  // receives seconds since last frame, signed m/s, normalized steer (+1 left), brake, boost, time
  update: (dt: number, speed: number, steer: number, brake: boolean, boost: boolean, time: number) => void
}
export type BuildCar = (type: CarType, color?: number, hero?: boolean) => Vehicle
export function closest(grid: number[], p: number) {
  return grid.reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a))
}
export function onRoad(p: Point) {
  if (p.x < X[0] - ROAD || p.x > ROAD || Math.abs(p.z) > Z[Z.length - 1] + ROAD) return false
  return Math.min(Math.abs(p.x - closest(X, p.x)), Math.abs(p.z - closest(Z, p.z))) <= ROAD
}
export function rng(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
