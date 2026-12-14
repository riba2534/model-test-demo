export const GAME_NAME = 'IRON FRONT'
export const GAME_NAME_CN = '钢铁前线'
export const GAME_TAGLINE = '装甲对决 · 7v7 团队战斗'
export const GAME_VERSION = '1.0.0'
export const MAP_NAME = '马利诺夫卡'
export const MAP_NAME_EN = 'MALINOVKA'

export const MAP_HALF = 500
export const MAP_SIZE = 1000
export const TEAM_SIZE = 7
export const BATTLE_TIME_LIMIT = 600
export const COUNTDOWN_TIME = 4
export const WATER_LEVEL = -1.6
export const GRAVITY = 9.81
export const BASE_RADIUS = 32
export const CAPTURE_TIME = 40

export type Team = 'ally' | 'enemy'
export type Quality = 0 | 1 | 2 | 3
export const QUALITY_LABELS: Record<Quality, string> = {
  0: '低',
  1: '中',
  2: '高',
  3: '极致',
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export function degToRad(d: number): number {
  return (d * Math.PI) / 180
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
