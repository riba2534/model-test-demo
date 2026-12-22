/** 预先算好的单发声音：鼓、钟、弦、号角、剑、旗、竹简、界面声，以及三种空间的脉冲响应 */
import { burst, cents, clamp, Drift, finish, gauss, midi, mix, modal, onePole, pluckEnv, rng, smooth, Svf, TAU, type Mode, type Rng } from './dsp.ts'

export const BANK_SR = 48000
export type Clip = [Float32Array] | [Float32Array, Float32Array]
export interface Recipe { name: string; make: () => Clip }

const SR = BANK_SR
const buffer = (sec: number): Float32Array => new Float32Array(Math.round(sec * SR))
const saturate = (x: Float32Array, drive: number): void => { for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * drive) / drive }

/* ---------------------------------------------------------------- 鼓 */

/** 圆膜各振型相对基频的比例。低阶振型受空气负载压低，近似谐音，因此大鼓能听出音高 */
const SKIN = [1, 1.48, 1.95, 2.27, 2.43, 2.88, 3.05, 3.42, 3.94, 4.45, 5.12, 5.9, 6.7]

interface Skin {
  f0: number
  /** 力度 0–1，越重高阶振型越多、起始音高越高 */
  hit: number
  /** 基频衰减 60 dB 的时间 */
  ring: number
  /** 起始音高上冲的比例 */
  bend: number
  /** 击点：0 为鼓心，1 为鼓边 */
  edge?: number
  /** 鼓腔共鸣强弱 */
  cavity?: number
  /** 鼓槌触皮的脆度 */
  slap?: number
}

function skin(out: Float32Array, r: Rng, at: number, s: Skin): void {
  const edge = s.edge ?? 0.25, cavity = s.cavity ?? 1, slap = s.slap ?? 1
  const modes: Mode[] = []
  SKIN.forEach((ratio, i) => {
    const ring = i === 0 || i === 3 || i === 8
    // 鼓心只激发环形振型，鼓边激发带径向节线的振型
    const place = ring ? mix(1, 0.45, edge) : mix(0.35, 1, Math.sqrt(edge))
    const a = place * (0.35 + 0.65 * s.hit) ** (ratio - 1) * ratio ** -0.75 * (0.8 + 0.4 * r())
    const f = s.f0 * ratio * (1 + gauss(r) * 0.006), t = s.ring * (i === 1 ? 1.25 : 1) / (1 + (ratio - 1) * 0.62)
    // 双面鼓皮略有差异，每个振型分裂成一对，产生缓慢的拍
    modes.push({ f, a: a * 0.72, t }, { f: f * (1.012 + 0.02 * r()), a: a * 0.4, t: t * 0.8 })
  })
  const fast = s.bend * (0.4 + 0.6 * s.hit)
  modal(out, SR, modes, at, t => 1 + fast * (0.65 * Math.exp(-t / 0.022) + 0.35 * Math.exp(-t / 0.12)), 0.0012)
  // 槌头压皮的一推，给出胸口能感到的低频
  const push = 0.007 + 0.006 * (1 - s.hit), start = Math.round(at * SR)
  for (let i = 0; i < push * SR && start + i < out.length; i++) out[start + i] += Math.sin(Math.PI * i / (push * SR)) ** 2 * 0.7 * s.hit
  burst(out, SR, r, at, 0.09, t => mix(900, 3400, s.hit) * (0.35 + 0.65 * Math.exp(-t / 0.008)), 0.8, pluckEnv(0.0006, 0.045, 0.75 * slap * (0.25 + 0.75 * s.hit)))
  burst(out, SR, r, at, 0.25, s.f0 * 5.5, 1.1, pluckEnv(0.002, 0.16, 0.45 * (0.3 + 0.7 * s.hit)))
  for (const [f, t, a] of [[176, 0.32, 0.5], [262, 0.24, 0.34], [418, 0.15, 0.2]]) burst(out, SR, r, at, t * 1.3, f * (0.98 + 0.04 * r()), 9, pluckEnv(0.003, t, a * cavity * s.hit * 1.6))
}

function drumClip(level: number, seed: number): Clip {
  const r = rng(seed), out = buffer(3), s = [0.3, 0.65, 1][level]
  skin(out, r, 0, { f0: mix(60, 55, s) * (1 + gauss(r) * 0.006), hit: s, ring: mix(1.5, 2.5, s), bend: 0.3, edge: 0.12 + 0.18 * r() })
  if (level === 2) skin(out, r, 0.004, { f0: 82 * (1 + gauss(r) * 0.006), hit: 0.8, ring: 1.3, bend: 0.22, edge: 0.4, cavity: 0.5, slap: 0.6 })
  saturate(out, 0.55 + level * 0.25)
  return [finish(out, SR, 0.9, 0.4)]
}

const wood = (r: Rng, f: number, gain: number, t = 0.07): Mode[] =>
  [[1, 1, 1], [1.83, 0.62, 0.8], [2.71, 0.5, 0.62], [3.66, 0.3, 0.5], [5.3, 0.2, 0.36], [7.4, 0.1, 0.25]].map(([k, a, d]) => ({ f: f * k * (1 + gauss(r) * 0.008), a: a * gain * (0.8 + 0.4 * r()), t: t * d }))

/** 钲、磬等板体的非谐分音 */
const plate = (r: Rng, f: number, gain: number, t: number, ratios: readonly number[], dull: number): Mode[] =>
  ratios.flatMap((k, i) => {
    const a = gain * k ** -dull * (0.8 + 0.4 * r()), d = t / (1 + 0.55 * i)
    return [{ f: f * k, a: a * 0.7, t: d }, { f: f * k * (1.0016 + 0.003 * r()), a: a * 0.35, t: d * 0.85 }]
  })

function beatClip(phase: number, seed: number): Clip {
  const r = rng(seed), j = 1 + gauss(r) * 0.004
  if (phase === 0) { // 大鼓：取令
    const out = buffer(2)
    skin(out, r, 0, { f0: 73.4 * j, hit: 0.8, ring: 1.35, bend: 0.26, edge: 0.15 + 0.15 * r() })
    saturate(out, 0.7); return [finish(out, SR, 0.9, 0.3)]
  }
  if (phase === 1) { // 边击：槌敲鼓沿的木声，鼓皮随之轻颤
    const out = buffer(0.6)
    modal(out, SR, wood(r, 430 * j, 1, 0.11), 0, undefined, 0.0004)
    burst(out, SR, r, 0, 0.02, 3000, 0.9, pluckEnv(0.0003, 0.012, 0.5))
    skin(out, r, 0.001, { f0: 147 * j, hit: 0.22, ring: 0.3, bend: 0.05, edge: 0.95, slap: 0.2, cavity: 0.6 })
    return [finish(out, SR, 0.9, 0.1)]
  }
  if (phase === 2) { // 小鼓：紧、短、亮
    const out = buffer(0.7)
    skin(out, r, 0, { f0: 196 * j, hit: 0.75, ring: 0.36, bend: 0.16, edge: 0.3 + 0.2 * r(), slap: 1.2, cavity: 0.5 })
    return [finish(out, SR, 0.9, 0.12)]
  }
  if (phase === 3) { // 双槌：左右两面鼓前后相叠，后一槌更重
    const out = buffer(1.5)
    skin(out, r, 0, { f0: 123.5 * j, hit: 0.6, ring: 0.7, bend: 0.2, edge: 0.4, cavity: 0.7 })
    skin(out, r, 0.062 + 0.008 * r(), { f0: 92.5 * j, hit: 0.95, ring: 0.95, bend: 0.24, edge: 0.25 })
    saturate(out, 0.6); return [finish(out, SR, 0.9, 0.25)]
  }
  if (phase === 4) { // 铜钲：软槌击铜，闷亮之间
    const out = buffer(1.8)
    modal(out, SR, plate(r, 392 * j, 1, 1.25, [1, 1.51, 2.13, 2.76, 3.42, 4.27, 5.39, 6.8], 0.75), 0, t => 1 + 0.006 * Math.exp(-t / 0.05), 0.0022)
    modal(out, SR, wood(r, 210, 0.5, 0.06), 0, undefined, 0.001)
    return [finish(out, SR, 0.9, 0.4)]
  }
  const out = buffer(2.8) // 收束的重鼓：一面极低的大鼓压住一面战鼓
  skin(out, r, 0, { f0: 49 * j, hit: 1, ring: 2.1, bend: 0.36, edge: 0.1 + 0.1 * r(), slap: 0.8 })
  skin(out, r, 0.006, { f0: 98 * j, hit: 0.9, ring: 0.8, bend: 0.2, edge: 0.35, cavity: 0.4 })
  saturate(out, 0.9); return [finish(out, SR, 0.9, 0.4)]
}

/* ---------------------------------------------------------------- 编钟、磬、琴 */

/**
 * 合瓦形钟体没有整数倍泛音，正面敲击时侧鼓音（高小三度）也会隐约跟着响。
 * 高次分音衰减远快于基音，因此先是一声铜响，随后只剩一个澄净的音
 */
function bellClip(note: number, seed: number): Clip {
  const r = rng(seed), f0 = midi(note), t0 = clamp(7.5 * (220 / f0) ** 0.45, 2.6, 9), out = buffer(t0 * 0.95)
  const table: [number, number, number][] = [
    [1, 1, 1], [1.194, 0.085, 0.55], [2.02, 0.42, 0.42], [2.41, 0.3, 0.3], [2.92, 0.27, 0.24], [3.27, 0.12, 0.2], [3.83, 0.2, 0.16],
    [4.55, 0.13, 0.12], [5.36, 0.12, 0.09], [6.31, 0.08, 0.07], [7.6, 0.06, 0.05], [9.2, 0.04, 0.04], [11.1, 0.025, 0.03]]
  const modes = table.flatMap(([k, a, t], i) => {
    const f = f0 * k * (i ? 1 + gauss(r) * 0.004 : 1), split = 0.35 + 0.9 * r()
    // 钟越大，高次分音相对越强，低音钟才有铜的光泽
    const g = a * (i ? k ** clamp((66 - note) / 30, -0.2, 0.75) : 1)
    return [{ f: f - split * 0.3, a: g * 0.74, t: t * t0 }, { f: f + split * 0.7, a: g * 0.26, t: t * t0 * 0.9 }]
  })
  modal(out, SR, modes, 0, undefined, 0.0025)
  modal(out, SR, wood(r, 240, 0.22, 0.05), 0, undefined, 0.001)
  burst(out, SR, r, 0, 0.03, Math.min(6000, f0 * 6), 1, pluckEnv(0.0008, 0.014, 0.16))
  return [finish(out, SR, 0.9, 0.5)]
}

function qingClip(note: number, seed: number): Clip {
  const r = rng(seed), out = buffer(1.8)
  modal(out, SR, plate(r, midi(note), 1, 1.5, [1, 1.506, 2.27, 2.94, 3.6, 4.9, 6.2], 1.15), 0, undefined, 0.0008)
  burst(out, SR, r, 0, 0.01, 3200, 1.2, pluckEnv(0.0004, 0.006, 0.3))
  return [finish(out, SR, 0.9, 0.3)]
}

/** 古琴：带色散与损耗的弦回路，两个振动方向略微失谐，形成先快后慢的衰减。node > 1 时为泛音 */
function qinClip(note: number, node: number, seed: number): Clip {
  const r = rng(seed), f = midi(note) / node, sec = node > 1 ? 4 : clamp(6.5 - (note - 36) * 0.07, 3.4, 6.5), out = buffer(sec)
  for (const [detune, gain, sustain] of [[-0.4, 0.62, 0.78], [0.7, 0.4, 1.12]]) {
    const freq = f * cents(detune), t60 = clamp(9 * (110 / f) ** 0.35, 3.5, 11) * sustain
    const damp = clamp(0.2 + f / 2600, 0.2, 0.5), AP = -0.32
    // 回路总延时 = 整数延时 + 分数延时 + 低通相位延时 + 两级全通的低频相位延时
    const w = TAU * freq / SR, lpDelay = Math.atan2(damp * Math.sin(w), 1 - damp + damp * Math.cos(w)) / w
    const apDelay = 2 * (w - 2 * Math.atan2(AP * Math.sin(w), 1 + AP * Math.cos(w))) / w
    const total = SR / freq - lpDelay - apDelay, N = Math.floor(total - 0.5), frac = total - N, eta = (1 - frac) / (1 + frac)
    const g = Math.exp(-6.908 / (t60 * freq)), line = new Float32Array(N)
    // 指甲拨弦：弦被拉成折线后释放，再加一点触弦噪声
    const pluck = node > 1 ? 0.5 / node : 0.13 + 0.04 * r()
    let lp = 0
    for (let i = 0; i < N; i++) {
      const u = i / N
      lp += 0.42 * ((r() * 2 - 1) - lp)
      line[i] = (u < pluck ? 1 : -pluck / (1 - pluck)) * 0.8 + lp * 0.55 * (u < pluck * 2 ? 1 : 0.35)
    }
    if (node > 1) { // 手指轻触节点：只留下 node 倍数的分音
      const src = line.slice()
      for (let i = 0; i < N; i++) { let s = 0; for (let k = 0; k < node; k++) s += src[(i + Math.round(k * N / node)) % N]; line[i] = s / node }
    }
    let p = 0, x1 = 0, l1 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0, z = 0
    for (let i = 0; i < out.length; i++) {
      const x = line[p]
      out[i] += x * gain
      const low = g * ((1 - damp) * x + damp * l1); l1 = x
      const y1 = AP * low + a1 - AP * b1; a1 = low; b1 = y1
      const y2 = AP * y1 + a2 - AP * b2; a2 = y1; b2 = y2
      z = eta * (y2 - z) + x1; x1 = y2
      line[p] = z; p = p + 1 === N ? 0 : p + 1
    }
  }
  // 桐木面板与琴腔
  const body = [[98, 5, 0.5], [187, 7, 0.55], [276, 8, 0.4], [415, 9, 0.35], [690, 7, 0.25]].map(([bf, q, a]) => { const s = new Svf(); s.set(bf, q, SR); return { s, a } })
  let lp = 0
  const k = onePole(node > 1 ? 5200 : 3600, SR)
  for (let i = 0; i < out.length; i++) {
    lp += k * (out[i] - lp)
    let y = lp * 0.7
    for (const b of body) { b.s.run(lp); y += b.s.bp * b.a }
    out[i] = y
  }
  burst(out, SR, r, 0, 0.03, 1900, 1.4, pluckEnv(0.0005, 0.018, 0.12))
  return [finish(out, SR, 0.9, 0.6)]
}

/* ---------------------------------------------------------------- 牛角号 */

type Curve = readonly (readonly [number, number])[]
const at = (c: Curve, t: number): number => {
  if (t <= c[0][0]) return c[0][1]
  for (let i = 1; i < c.length; i++) if (t < c[i][0]) return mix(c[i - 1][1], c[i][1], smooth(c[i - 1][0], c[i][0], t))
  return c[c.length - 1][1]
}

const HORN: Record<string, { sec: number; players: number; dark: number; pitch: Curve; amp: Curve; growl: number }> = {
  // 低音起，喉头一紧跳上五度，长音渐强，末尾坠落
  call: { sec: 4.4, players: 4, dark: 1, growl: 0.35,
    pitch: [[0, 46], [0.16, 50.2], [0.3, 50], [1.05, 50], [1.2, 57.35], [1.36, 57], [3.3, 57.1], [3.95, 53.5]],
    amp: [[0, 0], [0.1, 0.55], [0.5, 0.7], [1.03, 0.6], [1.16, 0.5], [1.4, 0.8], [2.7, 1], [3.3, 0.85], [4.1, 0]] },
  // 远处的回应：一个音，慢起慢落
  answer: { sec: 4.2, players: 3, dark: 0.55, growl: 0.22,
    pitch: [[0, 47.5], [0.3, 50.1], [0.5, 50], [2.9, 50], [3.6, 47.5]],
    amp: [[0, 0], [0.35, 0.6], [1.7, 1], [2.8, 0.75], [3.9, 0]] },
  // 急促的警讯：短、短、长，越吹越高
  alarm: { sec: 3.1, players: 5, dark: 1.25, growl: 0.55,
    pitch: [[0, 54], [0.06, 57.2], [0.2, 57], [0.24, 54.5], [0.31, 57.2], [0.46, 57], [0.5, 54.5], [0.58, 58.3], [1.1, 58], [1.18, 55], [1.26, 58.3], [1.4, 58], [1.45, 55.5], [1.52, 58.3], [1.66, 58], [1.7, 55.5], [1.8, 59.4], [2.4, 59.1], [2.85, 55]],
    amp: [[0, 0], [0.04, 0.9], [0.17, 0.8], [0.22, 0.08], [0.28, 0.95], [0.42, 0.85], [0.48, 0.08], [0.56, 1], [1, 0.9], [1.14, 0.06], [1.22, 0.95], [1.36, 0.9], [1.43, 0.08], [1.5, 1], [1.62, 0.9], [1.68, 0.08], [1.78, 1], [2.35, 0.95], [2.85, 0]] },
}

function hornClip(kind: string, seed: number): Clip {
  const h = HORN[kind], L = buffer(h.sec), R = buffer(h.sec), r = rng(seed)
  for (let p = 0; p < h.players; p++) {
    const lag = p ? 0.012 + 0.05 * r() : 0, tune = cents(gauss(r) * 9), pan = h.players > 1 ? p / (h.players - 1) : 0.5
    const wander = new Drift(5.2, r), slow = new Drift(1.3, r), breath = new Drift(9, r), out = new Float32Array(L.length)
    const tube = [[430, 2.2, 0.9], [980, 3, 0.75], [1750, 3.2, 0.42], [2900, 3, 0.16]].map(([f, q, a]) => { const s = new Svf(); s.set(f * (0.96 + 0.08 * r()), q, SR); return { s, a } })
    const wind = new Svf(); wind.set(1300, 0.9, SR)
    let phase = r(), sub = r(), inc = 0, amp = 0, idx = 0, growl = 0
    for (let i = 0; i < out.length; i++) {
      if ((i & 31) === 0) {
        const t = i / SR - lag, dt = 32 / SR
        const c = wander.step(dt) * 11 + slow.step(dt) * 9
        inc = midi(at(h.pitch, t)) * tune * cents(c) / SR
        amp = at(h.amp, t) * (0.93 + 0.07 * breath.step(dt))
        idx = (0.5 + 3.1 * amp ** 1.4) * h.dark
        // 起音与收尾时声门不稳，出现半频的喉音
        growl = h.growl * (0.35 + 0.65 * smooth(0.45, 0, Math.abs(amp - 0.35)))
      }
      phase += inc; if (phase >= 1) phase -= 1
      sub += inc * 0.5; if (sub >= 1) sub -= 1
      const s = Math.sin(TAU * phase), throat = 1 - growl * (0.5 + 0.5 * Math.sin(TAU * sub))
      const lips = Math.sin(TAU * phase + idx * s + 0.35 * idx * Math.sin(2 * TAU * phase))
      wind.run(r() * 2 - 1)
      const x = lips * throat + wind.bp * 0.34 * (0.25 + Math.max(0, s) ** 2)
      let y = x * 0.32
      for (const b of tube) { b.s.run(x); y += b.s.bp * b.a }
      out[i] = y * amp
    }
    const gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2)
    for (let i = 0; i < out.length; i++) { L[i] += out[i] * mix(0.7, gl, 0.6); R[i] += out[i] * mix(0.7, gr, 0.6) }
  }
  return stereo(L, R, 0.2)
}

function stereo(L: Float32Array, R: Float32Array, fade: number, peak = 0.9): Clip {
  let l = 0, r = 0
  for (let i = 0; i < L.length; i++) { l = Math.max(l, Math.abs(L[i])); r = Math.max(r, Math.abs(R[i])) }
  const m = Math.max(l, r, 1e-9)
  return [finish(L, SR, peak * l / m, fade), finish(R, SR, peak * r / m, fade)]
}

/* ---------------------------------------------------------------- 剑、旗、竹简 */

function swordClip(seed: number): Clip {
  const r = rng(seed), out = buffer(3), draw = 0.34 + 0.05 * r()
  // 出鞘：青铜贴着鞘口的铜镶滑出，刮擦声越来越高
  const grit = new Drift(140, r)
  burst(out, SR, r, 0, draw + 0.05, t => 1500 + 4200 * (t / draw) ** 1.6, 2.6, t => (0.1 + 0.5 * (t / draw) ** 2) * smooth(draw + 0.05, draw - 0.01, t) * smooth(0, 0.05, t) * (0.65 + 0.35 * grit.step(1 / SR)))
  burst(out, SR, r, 0, draw, t => 620 + 700 * t / draw, 5, t => 0.35 * smooth(0, 0.08, t) * smooth(draw, draw - 0.05, t))
  // 剑身自由后长鸣，弯曲振型为主
  const f = 640 * (1 + gauss(r) * 0.01)
  const ring: Mode[] = [[1, 0.16, 1.6], [2.756, 0.6, 3], [4.1, 0.16, 1.5], [5.404, 0.42, 2.3], [6.9, 0.1, 1.1], [8.933, 0.14, 1.2]].flatMap(([k, a, t]) =>
    [{ f: f * k, a, t }, { f: f * k + 1.5 + 3 * r(), a: a * 0.55, t: t * 0.9 }])
  modal(out, SR, ring, draw - 0.03, undefined, 0.02)
  return [finish(out, SR, 0.9, 0.5)]
}

function flagClip(seed: number): Clip {
  const r = rng(seed), out = buffer(1.5), n = 2 + Math.floor(r() * 2)
  // 挥出的风声，随后布帛猛地绷直，余下几下渐弱的抖动
  burst(out, SR, r, 0, 0.36, t => 260 + 900 * Math.sin(Math.PI * clamp(t / 0.36)), 0.9, t => 0.32 * Math.sin(Math.PI * clamp(t / 0.36)) ** 2)
  let t0 = 0.19 + 0.03 * r()
  for (let i = 0; i < n + 3; i++) {
    const g = i < n ? 1 / (1 + i * 0.45) : 0.32 / (1 + (i - n) * 0.7), f = 900 + 900 * r()
    burst(out, SR, r, t0, 0.14, t => f * (0.4 + 0.6 * Math.exp(-t / 0.02)), 0.75, pluckEnv(0.0022, 0.085, g), true)
    burst(out, SR, r, t0, 0.05, 2900 + 1200 * r(), 0.9, pluckEnv(0.0012, 0.03, g * 0.4))
    modal(out, SR, [{ f: 92 + 30 * r(), a: g * 0.5, t: 0.13 }], t0, t => 1 + 0.5 * Math.exp(-t / 0.02), 0.003)
    t0 += 0.075 + 0.05 * r() + i * 0.012
  }
  return [finish(out, SR, 0.9, 0.2)]
}

function scrollClip(seed: number): Clip {
  const r = rng(seed), L = buffer(1.5), R = buffer(1.5), n = 19
  // 竹简逐片展开相碰，由疏到密再收住，底下是编绳与绢的摩擦
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), t = 0.03 + 0.98 * (0.5 - 0.5 * Math.cos(Math.PI * u ** 0.85)) + 0.012 * r()
    const side = u, g = (0.35 + 0.65 * r()) * (0.6 + 0.4 * Math.sin(Math.PI * u)), hit = buffer(0.12)
    modal(hit, SR, wood(r, 1150 + 700 * r(), g, 0.035), 0, undefined, 0.0003)
    burst(hit, SR, r, 0, 0.008, 4200, 1, pluckEnv(0.0002, 0.005, g * 0.4))
    const o = Math.round(t * SR)
    for (let j = 0; j < hit.length && o + j < L.length; j++) { L[o + j] += hit[j] * (0.85 - 0.5 * side); R[o + j] += hit[j] * (0.35 + 0.5 * side) }
  }
  const rub = new Drift(26, r), env = (t: number): number => 0.13 * smooth(0, 0.15, t) * smooth(1.25, 0.85, t) * (0.7 + 0.3 * rub.step(1 / SR))
  burst(L, SR, r, 0, 1.3, 2600, 0.7, env); burst(R, SR, r, 0, 1.3, 3000, 0.7, env)
  return stereo(L, R, 0.15)
}

/* ---------------------------------------------------------------- 界面：竹、木、玉、铜 */

function uiClip(kind: string, seed: number): Clip {
  const r = rng(seed)
  if (kind === 'hover') { // 指尖掠过竹片
    const out = buffer(0.12)
    modal(out, SR, wood(r, 1420, 0.8, 0.03), 0, undefined, 0.0012)
    burst(out, SR, r, 0, 0.05, 2400, 0.8, pluckEnv(0.006, 0.03, 0.18)); return [finish(out, SR, 0.9, 0.03)]
  }
  if (kind === 'type') { // 笔锋落在简上
    const out = buffer(0.1)
    burst(out, SR, r, 0, 0.045, 1700 + 900 * r(), 0.9, pluckEnv(0.003, 0.028, 0.5))
    modal(out, SR, wood(r, 760 + 260 * r(), 0.7, 0.025), 0, undefined, 0.0008); return [finish(out, SR, 0.9, 0.03)]
  }
  if (kind === 'click') { // 木击
    const out = buffer(0.3)
    modal(out, SR, wood(r, 620 * (0.98 + 0.04 * r()), 1, 0.09), 0, undefined, 0.0006)
    modal(out, SR, [{ f: 205, a: 0.6, t: 0.09 }], 0, t => 1 + 0.2 * Math.exp(-t / 0.01), 0.001); return [finish(out, SR, 0.9, 0.08)]
  }
  if (kind === 'confirm') { // 两片玉相叩，后一声高四度
    const out = buffer(1.7)
    const jade = [1, 1.62, 2.44, 3.3, 4.6]
    modal(out, SR, plate(r, midi(81), 0.7, 0.9, jade, 1.3), 0, undefined, 0.0008)
    modal(out, SR, plate(r, midi(86), 0.9, 1.4, jade, 1.3), 0.105, undefined, 0.0008)
    modal(out, SR, wood(r, 900, 0.25, 0.04), 0); return [finish(out, SR, 0.9, 0.4)]
  }
  const out = buffer(0.75) // 驳回：手按住的铜，闷响两下
  for (const [t, g] of [[0, 1], [0.13, 0.8]]) {
    modal(out, SR, plate(r, 174 - t * 90, g, 0.3, [1, 1.47, 2.09, 2.83, 3.9], 0.9), t, undefined, 0.002)
    modal(out, SR, wood(r, 330, 0.5 * g, 0.06), t)
  }
  return [finish(out, SR, 0.9, 0.2)]
}

/* ---------------------------------------------------------------- 空间 */

/** 四个频带分别衰减的扩散尾声；early(t) 为随时间变化的附加增益 */
function tail(sec: number, seed: number, t60: readonly number[], gain: readonly number[], early: (t: number) => number): Float32Array {
  const r = rng(seed), out = buffer(sec), bands = [140, 520, 1900, 5200].map((f, i) => { const s = new Svf(); s.set(f, i === 0 ? 0.6 : 0.7, SR); return s })
  for (let i = 0; i < out.length; i++) {
    const t = i / SR, x = r() * 2 - 1, e = early(t)
    let y = 0
    for (let b = 0; b < 4; b++) { bands[b].run(x); y += (b ? bands[b].bp : bands[b].lp) * gain[b] * Math.exp(-6.908 * t / t60[b]) }
    out[i] = y * e
  }
  return out
}

function energy(L: Float32Array, R: Float32Array, target: number): Clip {
  let e = 0
  for (let i = 0; i < L.length; i++) e += L[i] * L[i] + R[i] * R[i]
  const k = target / Math.sqrt(e / 2)
  for (let i = 0; i < L.length; i++) { L[i] *= k; R[i] *= k }
  return [L, R]
}

/**
 * 开阔平原：几乎没有早期反射，声音在三千万人身上漫散开来，
 * 高频很快被空气吸收，零点几秒后从远处的阵列与山影折回几团模糊的回声
 */
function plainClip(): Clip {
  const side = (seed: number, skew: number): Float32Array => {
    const echoes = [[0.41, 0.045, 1.5], [0.73, 0.07, 1.25], [1.22, 0.1, 1.3], [1.95, 0.15, 1.1]]
    const out = tail(5.2, seed, [5.4, 4.3, 2.5, 1.05], [0.75, 1, 0.8, 0.5], t => {
      let g = smooth(0.004, 0.07, t) * (0.55 + 0.45 * Math.exp(-t / 0.5))
      for (const [c, w, a] of echoes) { const d = (t - c * skew) / w; if (d > -1 && d < 4) g += a * (d < 0 ? 1 + d : Math.exp(-d * 1.4)) * 0.55 }
      return g
    })
    return finish(out, SR, 1, 0.6)
  }
  return energy(side(101, 1), side(202, 1.055), 1)
}

/** 近处：石台与人墙的短促反射 */
function nearClip(): Clip {
  const side = (seed: number): Float32Array => {
    const r = rng(seed), out = tail(0.5, seed, [0.42, 0.42, 0.32, 0.2], [0.4, 1, 0.9, 0.6], t => smooth(0.002, 0.012, t) * 0.35)
    for (let i = 0; i < 9; i++) burst(out, SR, r, 0.006 + 0.055 * r() ** 1.4, 0.004, 1500 + 1500 * r(), 0.5, pluckEnv(0.0004, 0.004, 0.9 - i * 0.07))
    return finish(out, SR, 1, 0.1)
  }
  return energy(side(303), side(404), 1)
}

/** 把几十个声部摊成人海：每个人离听者远近不同，声音先后到达 */
function throngClip(): Clip {
  const side = (seed: number): Float32Array => {
    const r = rng(seed), out = buffer(0.42)
    out[Math.round(0.001 * SR)] = 2
    for (let i = 0; i < 900; i++) {
      const t = -Math.log(1 - r() * 0.985) * 0.062
      out[Math.min(out.length - 1, Math.round((0.003 + t) * SR))] += (r() < 0.5 ? -1 : 1) * (0.2 + 0.8 * r()) * 0.16 * Math.exp(-t / 0.12)
    }
    // 越远的人越闷
    let y = 0
    for (let i = 0; i < out.length; i++) { y += onePole(14000 * Math.exp(-i / SR / 0.075) + 1400, SR) * (out[i] - y); out[i] = y }
    return finish(out, SR, 1, 0.1)
  }
  return energy(side(505), side(606), 1)
}

/* ---------------------------------------------------------------- 清单 */

/** 截去听不见的尾巴，省内存 */
function trim(clip: Clip): Clip {
  const first = clip[0]
  let n = first.length
  while (n > 2400 && clip.every(c => Math.abs(c[n - 1]) < 0.0005)) n--
  if (n > first.length - 2400) return clip
  return clip.map(c => { const o = c.slice(0, n); for (let i = 0; i < 480; i++) o[n - 1 - i] *= i / 480; return o }) as unknown as Clip
}

export const VARIANTS = { drum: 4, beat: 5, sword: 2, flag: 6, scroll: 2, hover: 3, type: 6, click: 3, confirm: 1, error: 1, horn: 2 } as const
export const BELL_NOTES = [38, 41, 44, 47, 50, 53, 56, 59, 62, 65, 68, 71, 74, 77, 81, 85, 89]
export const QING_NOTES = [66, 71, 76, 81, 86]
export const QIN_NOTES = [31, 34, 37, 40, 43, 46, 49, 52, 55, 58, 61, 64, 67, 70, 73, 77]
export const HARMONIC_NOTES = [62, 66, 70, 74, 78, 82]

/** 按使用的先后排列：先是界面与空间，再是鼓与乐器 */
export function recipes(): Recipe[] {
  const list: Recipe[] = [], add = (name: string, make: () => Clip): void => { list.push({ name, make: name.startsWith('ir.') ? make : () => trim(make()) }) }
  const many = (name: string, n: number, make: (seed: number) => Clip): void => { for (let i = 0; i < n; i++) add(`${name}.${i}`, () => make(name.length * 977 + i * 7919 + 13)) }
  add('ir.near', nearClip); add('ir.plain', plainClip); add('ir.throng', throngClip)
  for (const k of ['hover', 'click', 'confirm', 'error', 'type'] as const) many(`ui.${k}`, VARIANTS[k], s => uiClip(k, s))
  many('scroll', VARIANTS.scroll, scrollClip)
  for (let l = 2; l >= 0; l--) many(`drum.${l}`, VARIANTS.drum, s => drumClip(l, s + l * 31))
  for (let p = 0; p < 6; p++) many(`beat.${p}`, VARIANTS.beat, s => beatClip(p, s + p * 57))
  many('flag', VARIANTS.flag, flagClip)
  for (const n of BELL_NOTES) add(`bell.${n}`, () => bellClip(n, n * 131))
  for (const n of QIN_NOTES) add(`qin.${n}`, () => qinClip(n, 1, n * 171))
  for (const n of HARMONIC_NOTES) add(`harmonic.${n}`, () => qinClip(n, n > 72 ? 4 : 3, n * 191))
  for (const n of QING_NOTES) add(`qing.${n}`, () => qingClip(n, n * 151))
  for (const k of ['call', 'answer', 'alarm']) many(`horn.${k}`, VARIANTS.horn, s => hornClip(k, s))
  many('sword', VARIANTS.sword, swordClip)
  return list
}
