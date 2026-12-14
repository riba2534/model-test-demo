import type { Scene, PerspectiveCamera } from 'three'

export type Team = 0 | 1 // cyan vs vermilion
export type Slot = 0 | 1 | 2
export type Difficulty = 0 | 1 | 2
export const GEAR = [
  { name: 'VX-7', label: '突击步枪', mag: 30, reserve: 120, reload: 1.75, interval: 0.095 },
  { name: 'LANCE', label: '狙击步枪', mag: 6, reserve: 30, reload: 2.2, interval: 1 },
  { name: 'K-12', label: '手枪', mag: 12, reserve: 60, reload: 1.2, interval: 0.18 },
] as const
export const LIMIT = 40,
  DURATION = 300,
  RESPAWN = 2.5,
  HALF_X = 15,
  HALF_Z = 27
export type V = { x: number; y: number; z: number }
// axis-aligned box, xyz = bottom center. w along x, d along z, h upward. Deck y=0.
export type Box = V & {
  w: number
  h: number
  d: number
  kind: 'container' | 'crate' | 'barrier' | 'cabin'
  color: number
}
export type Actor = V & {
  id: number
  team: Team
  name: string
  yaw: number
  pitch: number
  hp: number
  kills: number
  deaths: number
  streak: number
  respawn: number
  shield: number // seconds remaining
  slot: Slot
  speed: number
  crouch: boolean
  eyeHeight: number
  flash: number // flash 0-1
}
export type Controls = {
  forward: number
  right: number
  yaw: number
  pitch: number
  fire: boolean
  aim: boolean
  jump: boolean
  crouch: boolean
  reload: boolean
  slot: Slot | null
}
export type Event =
  | { type: 'shot'; id: number; slot: Slot; from: V; to: V; hit: number | null; head: boolean; damage: number }
  | { type: 'kill'; id: number; victim: number; streak: number; head: boolean; slot: Slot }
  | { type: 'respawn' | 'reload' | 'switch'; id: number }
export type Match = {
  actors: Actor[]
  player: Actor
  score: [number, number]
  time: number // seconds left
  ammo: number[]
  reserve: number[]
  reload: number // seconds left
  over: boolean
  step: (dt: number, input: Controls) => Event[]
}
export type Arena = { update: (dt: number, time: number) => void }
export type Models = {
  // camera at world space, render scene and then clear depth and render fpScene with fpCamera
  fpScene: Scene
  fpCamera: PerspectiveCamera
  update: (actors: Actor[], dt: number, aim: number, reloadProgress: number, time: number) => void
}
export const eye = (a: Actor) => a.y + a.eyeHeight
// Three.js YXZ rotation, camera + actor look down -Z, positive pitch up, positive yaw left
export function forward(yaw: number, pitch = 0): V {
  const c = Math.cos(pitch)
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }
}
