/** 合成用的基本运算。纯计算，不依赖浏览器，可在 Node、Worker 与 AudioWorklet 中运行 */

export const TAU = Math.PI * 2
export type Rng = () => number

/** mulberry32 */
export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x)
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12)
export const cents = (c: number): number => 2 ** (c / 1200)
export const db = (d: number): number => 10 ** (d / 20)
/** 近似正态分布，标准差 1 */
export const gauss = (r: Rng): number => (r() + r() + r() + r() + r() + r() - 3) * 1.414

/** 二阶谐振器，直流增益为 1（Klatt 形式），级联后即声道的全极点模型 */
export class Pole {
  a = 1; b = 0; c = 0; y1 = 0; y2 = 0
  set(freq: number, bandwidth: number, sr: number): void {
    const r = Math.exp(-Math.PI * bandwidth / sr)
    this.c = -r * r; this.b = 2 * r * Math.cos(TAU * freq / sr); this.a = 1 - this.b - this.c
  }
  run(x: number): number {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2
    this.y2 = this.y1; this.y1 = y
    return y
  }
}

/** 状态变量滤波器（TPT），一次得到低通与带通；带通峰值增益为 1 */
export class Svf {
  g = 0.1; k = 1; d = 1; s1 = 0; s2 = 0; lp = 0; bp = 0
  set(freq: number, q: number, sr: number): void {
    this.g = Math.tan(Math.PI * Math.min(freq, sr * 0.46) / sr); this.k = 1 / q
    this.d = 1 / (1 + this.g * (this.g + this.k))
  }
  run(x: number): void {
    const hp = (x - (this.g + this.k) * this.s1 - this.s2) * this.d
    const b = this.g * hp + this.s1; this.s1 = this.g * hp + b
    const l = this.g * b + this.s2; this.s2 = this.g * b + l
    this.bp = b * this.k; this.lp = l
  }
}

/** 一阶低通系数 */
export const onePole = (freq: number, sr: number): number => 1 - Math.exp(-TAU * freq / sr)

/** 缓慢游走的随机量，取值约在 -1 到 1，rate 为每秒变化的次数 */
export class Drift {
  private a = 0; private b = 0; private t = 1; private readonly rate: number; private readonly r: Rng
  constructor(rate: number, r: Rng) { this.rate = rate; this.r = r; this.b = r() * 2 - 1 }
  step(dt: number): number {
    this.t += dt * this.rate
    if (this.t >= 1) { this.t -= Math.floor(this.t); this.a = this.b; this.b = this.r() * 2 - 1 }
    const u = this.t * this.t * (3 - 2 * this.t)
    return this.a + (this.b - this.a) * u
  }
}

export interface Mode {
  /** 频率（赫兹） */
  f: number
  a: number
  /** 衰减 60 dB 的时间（秒） */
  t: number
  /** 初相，默认 0（正弦起始，无爆点） */
  p?: number
}

/** 把一组衰减正弦叠加到 out。bend(t) 返回频率倍率 */
export function modal(out: Float32Array, sr: number, modes: readonly Mode[], at = 0, bend?: (t: number) => number, attack = 0.001): void {
  const start = Math.round(at * sr), BLOCK = 32
  for (const m of modes) {
    if (m.f >= sr * 0.45 || m.a === 0) continue
    const end = Math.min(out.length, start + Math.ceil(m.t * 1.25 * sr))
    const decay = Math.exp(-6.908 / (m.t * sr))
    let re = Math.sin(m.p ?? 0) * m.a, im = Math.cos(m.p ?? 0) * m.a, cr = 0, ci = 0
    if (!bend) { const w = TAU * m.f / sr; cr = Math.cos(w) * decay; ci = Math.sin(w) * decay }
    for (let i = start; i < end; i += BLOCK) {
      if (bend) { const w = TAU * m.f * bend((i - start) / sr) / sr; cr = Math.cos(w) * decay; ci = Math.sin(w) * decay }
      const stop = Math.min(end, i + BLOCK)
      for (let j = i; j < stop; j++) {
        const up = (j - start) / (attack * sr)
        out[j] += up < 1 ? re * up : re
        const nr = re * cr + im * ci; im = im * cr - re * ci; re = nr
      }
    }
  }
}

/** 经带通整形的噪声脉冲，叠加到 out。amp(t) 为包络，freq(t) 为中心频率 */
export function burst(out: Float32Array, sr: number, r: Rng, at: number, dur: number, freq: number | ((t: number) => number), q: number, amp: (t: number) => number, low = false): void {
  const f = new Svf(), start = Math.round(at * sr), n = Math.round(dur * sr)
  for (let i = 0; i < n && start + i < out.length; i++) {
    const t = i / sr
    if ((i & 31) === 0) f.set(typeof freq === 'number' ? freq : freq(t), q, sr)
    f.run(r() * 2 - 1)
    if (start + i >= 0) out[start + i] += (low ? f.lp : f.bp) * amp(t)
  }
}

/** 起音 a 秒、按 60 dB 衰减时间 d 指数下降 */
export const pluckEnv = (a: number, d: number, gain = 1) => (t: number): number => (t < a ? t / a : Math.exp(-6.908 * (t - a) / d)) * gain

/** 去直流、尾部淡出并按峰值归一 */
export function finish(x: Float32Array, sr: number, peak = 0.9, fade = 0.05): Float32Array {
  let prevIn = 0, prevOut = 0, max = 0
  const k = Math.exp(-TAU * 18 / sr), n = Math.min(x.length, Math.round(fade * sr))
  for (let i = 0; i < x.length; i++) {
    const y = x[i] - prevIn + k * prevOut
    prevIn = x[i]; prevOut = y; x[i] = y
  }
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n
  for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i]))
  if (max > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / max
  return x
}
