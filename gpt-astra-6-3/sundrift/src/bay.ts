import type { Point } from './world'
export const waterline = -0.26
export const offshore = { minX: 43, maxX: 332, minZ: -359, maxZ: 431 }
// A calm beach, rolling swells further out. Keep the phase in sync with the ocean shader.
export function waterY(x: number, z: number, t: number) {
  const k = Math.min(1, Math.max(0, (x - 41) / 22))
  return (
    waterline +
    k *
      (0.105 * Math.sin(x * 0.123 + z * 0.075 - t * 1.68) + 0.052 * Math.sin(z * 0.211 - x * 0.057 + t * 2.13))
  )
}
export const gridStart = { x: 74, z: 182, yaw: 0 }
export const gates: Point[] = [
  [74, 142],
  [74, 78],
  [100, 24],
  [160, 2],
  [193, -57],
  [190, -156],
  [216, -241],
  [271, -269],
  [305, -225],
  [300, -124],
  [265, -45],
  [256, 64],
  [283, 178],
  [270, 268],
  [223, 337],
  [151, 352],
  [95, 310],
  [74, 253],
  [74, 182],
].map(([x, z]) => ({ x, z }))
export const gateRadius = 16
// The low end of each 12 m wide by 11 m long ramp is 5.5 m behind its centre.
export const ramps = [
  { x: 74, z: 113, yaw: 0 },
  { x: 191.5, z: -104, yaw: 0 },
  { x: 259, z: 28, yaw: Math.PI - 0.083 },
  { x: 187, z: 344.5, yaw: Math.PI / 2 + 0.205 },
]
export const moorings: Point[] = [
  [120, 113],
  [155, 240],
  [193, 90],
  [250, 210],
  [102, -135],
  [144, -238],
  [241, -166],
  [128, 415],
  [309, 369],
  [345, 151],
  [365, 65],
  [370, -74],
  [375, 328],
  [355, -240],
  [391, -292],
  [389, -15],
  [360, 235],
  [103, -329],
  [265, 409],
  [377, -153],
].map(([x, z]) => ({ x, z }))
export type Boat = Point & {
  yaw: number
  speed: number
  steer: number
  bank: number
  pitch: number
  lift: number
  splash: number
  boost: boolean
}
export type CourseResult = { place: number; seconds: number }
export function craft(x: number, z: number, yaw = 0): Boat {
  return { x, z, yaw, speed: 0, steer: 0, bank: 0, pitch: 0, lift: 0, splash: 0, boost: false }
}
