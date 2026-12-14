import type { PerspectiveCamera, Scene } from 'three'

export const FPS = 24
export const FRAMES = 8525
export const DURATION = FRAMES / FPS
export const chapters = [
  [0, '尘光', 'First light'], [52, '冰脊', 'The ridge'], [110, '同行', 'Caravan'],
  [170, '风暴', 'Whiteout'], [232, '星海', 'Starfall'], [295, '新巢', 'The nest'],
] as const
export type Frame = {
  t: number // film time, seconds
  x: number // hero world position, walking in +X. Z=0
  speed: number // world units / s
  chapter: number // 0..5
  progress: number // within chapter
  storm: number // 0 to 1
  dawn: number // 0 to 1
  camera: PerspectiveCamera
}
export type Layer = (scene: Scene, low: boolean) => (frame: Frame) => void
export function smooth(a: number,b: number,x: number) {
  const u = Math.max(0, Math.min(1,(x-a)/(b-a)))
  return u*u*(3-2*u)
}
// Coordinates of the basalt path. Feet follow this surface in world units.
export function floorY(x:number,z:number) {
  return .19*Math.sin(.47*x)+.32*Math.sin(.20*x)+.038*Math.sin(1.7*x+z)
    +.027*Math.cos(2.5*z-.86*x)+.009*Math.sin(5*x+2*z)-.028*z*z
}
