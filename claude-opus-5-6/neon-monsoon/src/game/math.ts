export const TAU = Math.PI * 2

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const smooth = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a), 0, 1)
  return x * x * (3 - 2 * x)
}
/** 与帧率无关的指数趋近系数 */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
/** 把角度折回 (-π, π] */
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU
  return a < 0 ? a + Math.PI : a - Math.PI
}
export const mod = (a: number, n: number) => ((a % n) + n) % n

/** mulberry32：可复现的随机数，赛道景物布局依赖它保持稳定 */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function formatTime(sec: number) {
  if (!Number.isFinite(sec)) return '--:--.---'
  const ms = Math.max(0, Math.round(sec * 1000))
  const m = Math.floor(ms / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}
