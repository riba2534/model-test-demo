import type { Group, Scene, Vector3 } from 'three'

export type Theme = 'bay' | 'sunset' | 'night'
export interface Frame {
  point: Vector3
  forward: Vector3 // unit tangent incl slope, starts near -Z
  right: Vector3 // horizontal right, forward cross world up
  up: Vector3
  curvature: number // horizontal bend in radians/metre, positive right
}
export interface Track {
  theme: Theme
  length: number // metres
  halfWidth: number
  pads: { s: number; x: number }[] // boost strip centres, 5 m wide by 9 m long
  at(s: number): Frame // metres along spline. wraps. returns fresh vectors
}
export interface World {
  update(t: number, s: number): void // elapsed seconds, player distance
}
export type WorldFactory = (scene: Scene, track: Track) => World
export interface Model {
  root: Group // rests on ground, +Y up, nose -Z, right +X, length ~4.6m
  update(dt: number, speed: number, steer: number, drift: number, boost: number, braking: boolean): void // m/s, right +1, drift -1..1, boost 0..1
}
export type CarFactory = (color: number, detailed: boolean) => Model

export interface Controls {
  throttle: boolean
  brake: boolean
  steer: number // right +1
  drift: boolean
  nitro: boolean
  reset: boolean // one frame
}
export interface Driver {
  s: number // absolute metres, start player s=0, line s=0, others ahead by <24m
  x: number // lateral metres, +right
  yaw: number // radians right of track
  speed: number // m/s
  steer: number
  drift: number // signed intensity, -1..1
  boost: number // intensity, 0..1
  finish: number // seconds, 0 until finished
}
export interface Race {
  drivers: Driver[] // index 0 player
  time: number // seconds incl racing only
  charge: number // 0..1
  bottles: number // 0..2
  lap: number // 1-based
  place: number // 1-based
  flash: string // short Chinese notice e.g. 小喷, empty when inactive
  hit: number // collision intensity, 0..1
  step(dt: number, input: Controls): void // called at fixed 1/120s while playing
}
export type RaceFactory = (track: Track, laps: number, rivals: number, difficulty: 0 | 1 | 2) => Race
