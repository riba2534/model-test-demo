/**
 * 生成式配乐。音高取自 D 宫五声（D E F♯ A B），变徵 G♯ 作经过色彩；
 * 同一组音换不同的主音就换了情绪，因此各状态之间可以在小节线上直接相接。旋律均为本作原创，
 * 全曲只有一个动机：上行五度的一声「令」，再经变徵落回，各状态对它拆解、放慢或倒置
 */
import type { ToneEvent } from './choir.ts'
import { clamp, mix, rng, type Rng } from './dsp.ts'
import type { MusicState } from './types.ts'

export type Instrument = 'bell' | 'qin' | 'harmonic' | 'qing'
export interface NoteStyle {
  pan?: number; send?: number
  /** 截短时值（秒），不填则自然衰减 */
  dur?: number
  /** 起音前的绰音：从几个半音之外滑入 */
  slide?: number
  /** 吟：按弦的揉动，音分 */
  shake?: number
  /** 低通频率 */
  tone?: number
}
export interface Sink {
  note(instrument: Instrument, pitch: number, at: number, gain: number, style?: NoteStyle): void
  /** name 为音色库中的鼓名，如 drum.0、beat.2 */
  hit(name: string, at: number, gain: number, style?: NoteStyle & { rate?: number }): void
  tone(e: Omit<ToneEvent, 'type' | 'seed'>): void
  release(tag: string, at: number, fade: number): void
}

type Tone = Omit<ToneEvent, 'type' | 'seed' | 'at' | 'tag'>
const SCALE = [0, 2, 4, 7, 9]
/** 五声音级转 MIDI，0 为 D4 */
export const degree = (i: number): number => 62 + SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)
const D2 = 38, E2 = 40, FS2 = 42, GS2 = 44, A2 = 45, B2 = 47, D3 = 50, E3 = 52, FS3 = 54, A3 = 57, B3 = 59, A1 = 33, B1 = 35, D4 = 62, E4 = 64, FS4 = 66, GS4 = 68, A4 = 69, B4 = 71, D5 = 74, E5 = 76, FS5 = 78, A5 = 81

/** 主题：[拍位, 音高, 时值]。前句问，后句答 */
const THEME: readonly (readonly [number, number, number])[][] = [
  [[0, E4, 2], [2, B4, 2]], [[0, A4, 1], [1, GS4, 0.5], [1.5, FS4, 0.5], [2, E4, 2]], [[0, D4, 1], [1, E4, 1], [2, A4, 2]], [[0, B3, 4]],
  [[0, E4, 2], [2, D5, 2]], [[0, B4, 1], [1, A4, 0.5], [1.5, GS4, 0.5], [2, B4, 2]], [[0, FS4, 1], [1, E4, 1], [2, D4, 1], [3, B3, 1]], [[0, E4, 4]],
]

interface Bar {
  /** 进入本状态后的小节序号 */
  n: number
  beat: number
  r: Rng
  pick<T>(list: readonly T[]): T
  chance(p: number): boolean
  note(i: Instrument, pitch: number, beat: number, gain: number, style?: NoteStyle): void
  hit(name: string, beat: number, gain: number, style?: NoteStyle & { rate?: number }): void
  tone(beat: number, e: Tone): void
}

interface Section { bpm: number; beats: number; fade: number; level: number; compose(b: Bar): void }

const hum = (note: number, dur: number, gain: number, vowels = 'mUoU', o: Partial<Tone> = {}): Tone => ({ timbre: 'hum', note, dur, gain, attack: dur * 0.35, release: dur * 0.35, bright: 0.32, vowels, send: 0.7, ...o })
const bow = (note: number, dur: number, gain: number, o: Partial<Tone> = {}): Tone => ({ timbre: 'string', note, dur, gain, attack: dur * 0.3, release: dur * 0.3, bright: 0.35, send: 0.5, ...o })

const SECTIONS: Record<Exclude<MusicState, 'silent'>, Section> = {
  /** 天未亮：空五度的底，零星泛音，远处一声钟 */
  dawn: {
    bpm: 58, beats: 3, fade: 3, level: 0.85, compose(b) {
      const { n, beat } = b, phrase = n % 8
      if (n % 4 === 0) { b.tone(0, hum(E2, beat * 10, 0.17, 'mUm')); b.tone(0.8, hum(n % 8 ? A2 : B2, beat * 9, 0.11, 'mUm')) }
      if (n % 8 === 4) b.tone(0, bow(E3, beat * 9, 0.07, { bright: 0.2 }))
      if (phrase === 0) b.note('bell', E3, 0, 0.42, { send: 0.9 })
      else if (phrase === 5) b.note('bell', b.pick([B2, A2, D3]), 0, 0.3, { send: 0.9 })
      if (phrase === 3 && n > 3) b.hit('drum.0', 1, 0.16, { send: 0.9, tone: 500 })
      const cell = [[[0.5, E4], [1.5, B4]], [], [[1, A4], [2.5, FS4]], [], [[0, D4], [1.5, E4]], [[2, A4]], [[0.5, B3]], []][phrase]
      cell.forEach(([at, p], i) => {
        if (n < 1 || !b.chance(0.86)) return
        if (b.chance(0.62)) b.note('harmonic', p + (b.chance(0.3) ? 12 : 0), at, 0.3 - i * 0.05, { send: 0.75, pan: b.r() * 0.6 - 0.3 })
        else b.note('qin', p - 12, at, 0.3, { send: 0.6, slide: b.chance(0.5) ? -2 : 0, shake: 16 })
      })
    },
  },
  /** 演示门部件：两个节奏型甲与乙，第三个声部奏出它们的「与、或、异或」 */
  gate: {
    bpm: 92, beats: 4, fade: 1.6, level: 1.1, compose(b) {
      const { n, beat } = b, k = Math.floor(n / 4), root = [D3, B2, E3, A2][k % 4]
      const A = [0b10010010, 0b10100100, 0b10001010, 0b11001000][k % 4], B = [0b10101001, 0b01010010, 0b11000101, 0b10010110][Math.floor(n / 2) % 4]
      const gate = [A & B, A | B, A ^ B, ~(A & B) & 255][n % 4], on = (m: number, i: number): boolean => ((m >> (7 - i)) & 1) === 1
      const lo = [0, 7, 12, 7, 0, 5, 7, 12], hi = [0, 1, 3, 2, 4, 3, 1, 2], top = [4, 6, 5, 8, 7, 5, 6, 4], turn = Math.floor(b.r() * 3)
      if (n % 4 === 0) { b.note('bell', root + 12, 0, 0.26, { send: 0.7 }); if (n) b.tone(0, hum(root - 12, beat * 14, 0.1, 'mUm', { bright: 0.25 })) }
      for (let i = 0; i < 8; i++) {
        const soft = i % 2 ? 0.75 : 1
        if (on(A, i)) b.note('qin', root + (lo[i] === 5 ? 7 : lo[i]) - (i === 0 ? 12 : 0), i / 2, 0.3 * soft, { dur: 0.5, pan: -0.35, send: 0.18 })
        if (on(B, i) && n > 0) b.note('qin', degree(hi[(i + turn) % 8]), i / 2, 0.22 * soft, { dur: 0.4, pan: 0.3, send: 0.2 })
        if (on(gate, i) && n > 1) b.note(b.chance(0.2) ? 'harmonic' : 'qing', degree(top[(i + turn) % 8]), i / 2, 0.13 * soft, { pan: 0.05, send: 0.4 })
      }
      if (n > 7 && n % 2) b.hit('beat.1', 3.5, 0.05, { send: 0.3, pan: 0.5 })
    },
  },
  /** 统帅全军：低音逐级上行，主题由钟奏出，八小节为一层，层层抬高 */
  command: {
    bpm: 76, beats: 4, fade: 2.2, level: 0.95, compose(b) {
      const { n, beat } = b, k = n % 8, bass = [E2, FS2, A2, B2, D3, B2, GS2, A2][k], lift = mix(0.58, 1.12, k / 7) * (n < 2 ? 0.75 : 1), second = n % 16 >= 8
      b.tone(0, bow(bass, beat * 3.6, 0.24 * lift, { attack: 0.35, release: 1.5, bright: 0.42 + 0.02 * k }))
      b.tone(0, bow(bass - 12, beat * 3.6, 0.2 * lift, { attack: 0.3, release: 1.4, bright: 0.36 }))
      if (n > 1) b.tone(0, hum([B2, D3, E3, FS3, FS3, E3, E3, E3][k], beat * 3.8, 0.17 * lift, k > 3 ? 'oao' : 'Uo', { attack: 0.7, release: 1.8, bright: 0.45 + 0.04 * k }))
      if (n > 7) b.tone(0, hum([E3, A3, A3, B3, A3, B3, B3, FS3][k], beat * 3.8, 0.11 * lift, 'oaA', { attack: 0.9, release: 1.8, bright: 0.55 }))
      for (const [at, p, d] of THEME[k]) {
        b.note('bell', p, at, 0.3 * lift, { send: 0.6, pan: 0.15 })
        if (d >= 1) b.note('bell', p - 12, at, 0.26 * lift, { send: 0.5, pan: -0.15 })
        if (second && d >= 1) b.note('qing', p + 12, at, 0.06, { send: 0.6 })
      }
      b.note('qin', bass, 0, 0.36, { send: 0.3 }); b.note('qin', bass + (bass === GS2 ? 3 : 7), 2, 0.22, { send: 0.3 })
      b.hit('drum.1', 0, 0.3 * lift, { send: 0.5, tone: 1600 })
      if (k === 7) for (let i = 0; i < 4; i++) b.hit('drum.0', 2 + i / 2, 0.12 + 0.05 * i, { send: 0.5, tone: 900 })
      else if (k % 2) b.hit('drum.0', 2.5, 0.17, { send: 0.5, tone: 900 })
    },
  },
  /** 全速运行：三三二的固定音型，层次随时间加厚，每四十小节退潮一次再重新涨起 */
  run: {
    bpm: 116, beats: 4, fade: 1.4, level: 0.95, compose(b) {
      const { n, beat } = b, cycle = n % 40, layer = n < 4 ? 0 : n < 8 ? 1 : cycle < 2 && n >= 40 ? 1 : cycle < 16 ? 2 : cycle < 30 ? 3 : cycle < 36 ? 4 : 1
      const h = Math.floor(n / 2) % 8, root = [E2, E2, D2, D2, A1, A1, B1, n % 32 > 23 ? GS2 - 12 : B1][h], fifth = root === GS2 - 12 ? root + 3 : root + 7
      const grid = [[0, 3, 6, 8, 11, 14], [0, 3, 6, 10, 12, 14], [0, 2, 6, 8, 11, 13]][Math.floor(n / 4) % 3], tones = [root + 12, fifth + 12, root + 24, root + 12, root + 24, fifth + 12]
      grid.forEach((s, i) => {
        const p = i === 5 && b.chance(0.35) ? root + 22 : tones[(i + (n % 2)) % 6]
        b.note('qin', p, s / 4, (i === 0 ? 0.4 : 0.27) * (0.9 + 0.2 * b.r()), { dur: 0.3, pan: -0.2 + 0.08 * i, send: 0.12 })
      })
      for (let s = 0; s < 16; s += layer > 2 ? 1 : 2) if (!grid.includes(s) && b.chance(layer > 2 ? 0.5 : 0.32)) b.note('qin', degree([-4, -3, -1, 1, 0][s % 5]), s / 4, 0.11, { dur: 0.18, pan: 0.4, send: 0.15 })
      if (layer > 0) {
        b.hit('drum.1', 0, 0.26, { tone: 1400, send: 0.25 }); b.hit('drum.0', 2.5, 0.2, { tone: 1100, send: 0.25 })
        if (layer > 1) for (const s of [3, 6, 11, 14]) b.hit('beat.2', s / 4, 0.045 + 0.025 * b.r(), { pan: 0.35, send: 0.2, rate: 0.84 })
      }
      if (layer > 1) for (const [at, d] of [[0, 1.3], [1.5, 1.3], [3, 0.8]]) b.tone(at, bow(root + 12, beat * d, 0.2, { attack: 0.03, release: 0.3, bright: 0.5 + 0.05 * layer, send: 0.2 }))
      if (layer > 1 && n % 2 === 0) b.tone(0, bow(root, beat * 7.4, 0.16, { attack: 0.5, release: 1.2, bright: 0.4 }))
      if (layer > 2 && n % 2 === 0) { b.tone(0, hum(fifth + 12, beat * 7.4, 0.14, 'oaU', { attack: 0.8, release: 1.4, bright: 0.5 })); b.tone(0, hum(root + 24, beat * 7.4, 0.12, 'Uoa', { attack: 1, release: 1.4, bright: 0.55 })) }
      if (layer > 1 && n % 4 < 2) { // 主题压缩一倍时值，随机取前句或后句
        const line = THEME[(Math.floor(n / 4) % 2 ? 4 : 0) + (n % 4) * (b.chance(0.5) ? 1 : 2)] ?? THEME[0]
        for (const [at, p] of line) b.note('bell', p + (layer > 3 ? 12 : 0), at, 0.24, { send: 0.45, pan: 0.2 })
      } else if (layer > 2 && b.chance(0.7)) for (const [i, d] of [3, 4, 6, 5].entries()) b.note('qing', degree(d + (h % 2)), i + 0.5, 0.075, { send: 0.5, pan: -0.4 })
    },
  },
  /** 夜：火边的独奏。琴在低处走手，余下是呼吸 */
  night: {
    bpm: 54, beats: 3, fade: 3, level: 0.85, compose(b) {
      const { n, beat } = b, k = n % 8
      if (n % 2 === 0) { b.tone(0, hum([B1 + 12, A2, FS2, B1 + 12][(n / 2) % 4], beat * 5.6, 0.15, 'mUm', { bright: 0.24 })); if (n % 4 === 2) b.tone(0.6, hum([D3, E3][(n >> 2) % 2], beat * 5, 0.075, 'mU', { bright: 0.22 })) }
      if (k === 6) b.tone(0, bow(FS2, beat * 5.5, 0.12, { bright: 0.22 }))
      const line = [[[0, B2, 0], [1.5, D3, -2], [2.5, E3, 0]], [[0, FS3, -2]], [[0.5, E3, 0], [1.5, D3, 0], [2, B2, 2]], [], [[0, A2, 0], [1, B2, -2], [2.5, FS3, 0]], [[0.5, E3, -2]], [[0, D3, 0], [1, B2, 0], [2, A2, 0]], [[0, B2 - 12, 0]]][k]
      line.forEach(([at, p, s], i) => { if (i === 0 || b.chance(0.85)) b.note('qin', p + (n % 16 > 8 && b.chance(0.4) ? 12 : 0), at + b.r() * 0.05, 0.4 - 0.06 * i, { slide: s, shake: at === 0 || i === line.length - 1 ? 26 : 10, send: 0.4, tone: 2600 }) })
      if (k === 3 && b.chance(0.8)) b.note('harmonic', b.pick([B4, FS5, D5]), 1, 0.16, { send: 0.9, pan: 0.4 })
      if (k === 7) b.note('bell', FS2 + 12, 1.5, 0.16, { send: 1, tone: 1500 })
    },
  },
  /** 算出来了：转到宫调，大三度第一次站稳，钟声逐级展开后归于平静 */
  result: {
    bpm: 72, beats: 4, fade: 2.4, level: 0.9, compose(b) {
      const { n, beat } = b, k = n % 4, calm = clamp((n - 6) / 6), root = [D3, B2, E3, A2][k], g = mix(1, 0.62, calm)
      b.tone(0, bow(root - 12, beat * 4.1, 0.2 * g, { attack: 0.8, release: 1.8, bright: 0.38 })); b.tone(0, bow([A3, FS3, B3, E3][k], beat * 4.1, 0.12 * g, { attack: 1, release: 1.8, bright: 0.45 }))
      b.tone(0.2, hum([D3, D3, E3, E3][k], beat * 3.9, 0.15 * g, 'oaA', { attack: 0.9, release: 1.9, bright: 0.5 })); b.tone(0.2, hum([FS3, FS3, A3, A3][k], beat * 3.9, 0.11 * g, 'oaA', { attack: 1.1, release: 1.9, bright: 0.5 }))
      if (n === 0) [D4, FS4, A4, B4, D5, FS5, A5].forEach((p, i) => b.note('bell', p, i * 0.25, 0.3 - i * 0.015, { send: 0.7, pan: -0.4 + i * 0.13 }))
      else if (b.chance(1 - 0.55 * calm)) {
        const shape = b.pick([[0, 2, 3, 5], [3, 4, 2, 5], [5, 4, 3, 2], [2, 3, 5, 7]]), base = [0, -1, 1, -2][k]
        shape.forEach((d, i) => { if (i % 2 === 0 || b.chance(0.75)) b.note(i % 2 ? 'qin' : 'bell', degree(base + d), i + (i === 3 ? -0.25 : 0), 0.24 * g, { send: 0.55, pan: (i - 1.5) * 0.25 }) })
      }
      b.note('qin', root - 12, 0, 0.34 * g, { send: 0.3 })
      if (k === 0 && n < 9) b.hit('drum.1', 0, 0.24, { send: 0.6, tone: 1000 })
    },
  },
  /** 三日连珠：从一个低音开始，每小节叠上一个半音或三全音，所有声部极慢地上滑，像地面在离开 */
  syzygy: {
    bpm: 60, beats: 4, fade: 2.5, level: 1, compose(b) {
      const { n, beat } = b, x = clamp(n / 14), stack = [E2, B1 + 12, 41, GS2 + 2, 48, FS3, 55, 61, 65, 70], voices = Math.min(3 + Math.floor(n / 2), 7)
      const rise = mix(0.4, 2.2, x), long = beat * 7.4
      if (n % 2 === 0) {
        for (let i = 0; i < voices; i += 2) b.tone(i * 0.12, bow(stack[(i + (n >> 1)) % Math.min(stack.length, voices + 2)], long, 0.29 * mix(0.75, 1, x), { attack: 2, release: 3.4, bright: mix(0.28, 0.62, x), bend: [[0, 0], [long + 3, rise]], spread: mix(9, 26, x), pan: (i % 3 - 1) * 0.5 }))
      } else for (let i = 1; i < voices; i += 2) b.tone(i * 0.12, hum(stack[(i + (n >> 1)) % Math.min(stack.length, voices + 2)], long, 0.29 * mix(0.7, 1.1, x), x < 0.35 ? 'mUU' : x < 0.7 ? 'Uoo' : 'oaa', { attack: 2.2, release: 3.4, bright: mix(0.3, 0.75, x), bend: [[0, 0], [long + 3, rise]], spread: mix(10, 34, x), pan: (i % 3 - 1) * 0.6 }))
      if (n % 4 === 1) b.tone(0, bow(E2, beat * 15, 0.32, { attack: 5, release: 5, bright: 0.3, bend: [[0, 0], [beat * 17, 12]] })) // 贯穿的长滑音，一升就是八度
      if (n > 5 && n % 2) b.tone(1, bow(b.pick([E5, 77, 75, 82]), beat * 5, 0.06 + 0.05 * x, { attack: 2.4, release: 2.6, bright: 0.7, spread: 18, send: 0.9 }))
      if (n % 2 === 0) { b.note('bell', n % 4 ? 46 : E2, 0, 0.3 + 0.12 * x, { send: 0.8 }); if (n > 7) b.note('bell', 41 + 12, 2, 0.2, { send: 0.9, pan: 0.4 }) }
      // 心跳由缓渐急
      const beats = x < 0.35 ? [0] : x < 0.7 ? [0, 2] : [0, 1, 2, 3]
      for (const at of beats) { b.hit('drum.1', at, 0.2 + 0.14 * x, { send: 0.6, tone: 700 }); b.hit('drum.0', at + 0.28, 0.13 + 0.08 * x, { send: 0.6, tone: 500 }) }
    },
  },
  /** 散场：只剩一个音 */
  end: {
    bpm: 40, beats: 3, fade: 5, level: 0.9, compose(b) {
      const { n } = b
      if (n === 0) b.tone(0, hum(E2, 9, 0.09, 'mUm', { bright: 0.2, release: 6 }))
      if (n === 0 || (n > 1 && n % 3 === 2)) b.note('qin', n % 9 === 8 ? B2 : E3, 0.2, 0.34, { shake: 22, send: 0.7, slide: n % 2 ? -2 : 0, tone: 2200 })
      if (n % 6 === 4) b.note('harmonic', b.pick([E5, B4]), 1, 0.16, { send: 1 })
      if (n % 9 === 6) b.note('bell', E3, 0, 0.16, { send: 1, tone: 1200 })
    },
  },
}

export class Composer {
  private state: MusicState = 'silent'; private want: MusicState = 'silent'
  private bar = 0; private next = 0
  private queue: { at: number; late: number; play: (at: number) => void }[] = []
  private readonly sink: Sink; private readonly r: Rng
  /** 提前安排的时长，足以跨过主线程的短暂卡顿 */
  readonly horizon = 0.7

  constructor(sink: Sink, seed = 1) { this.sink = sink; this.r = rng(seed) }
  get current(): MusicState { return this.state }
  set(state: MusicState): void { this.want = state }

  /** 推进到 now；fresh 为真时忽略进行中的小节立即开始 */
  advance(now: number): void {
    if (this.state === 'silent' && this.want !== 'silent') this.next = now + 0.08
    // 长时间没有推进（页面被挂起），从现在重新起拍
    if (this.next < now - 0.5) { this.next = now + 0.08; this.queue.length = 0 }
    while (this.next <= now + this.horizon) {
      if (this.want !== this.state) {
        if (this.state !== 'silent') this.sink.release(this.state, this.next, SECTIONS[this.state].fade)
        this.state = this.want; this.bar = 0
      }
      if (this.state === 'silent') { this.next = now + this.horizon + 1; break }
      this.compose(SECTIONS[this.state], this.next)
      this.next += SECTIONS[this.state].beats * 60 / SECTIONS[this.state].bpm
      this.bar++
    }
    if (!this.queue.length) return
    const due = now + this.horizon
    let i = 0
    for (; i < this.queue.length && this.queue[i].at <= due; i++) { const e = this.queue[i]; if (e.at > now - e.late) e.play(Math.max(e.at, now)) }
    if (i) this.queue.splice(0, i)
  }

  private compose(s: Section, t0: number): void {
    const { r, sink, queue } = this, beat = 60 / s.bpm, tag = this.state
    const at = (b: number, loose: number): number => t0 + b * beat + (r() - 0.5) * loose
    const pan = (style?: NoteStyle): NoteStyle => ({ ...style, pan: style?.pan ?? r() * 0.3 - 0.15 })
    s.compose({
      n: this.bar, beat, r, pick: l => l[Math.floor(r() * l.length)], chance: p => r() < p,
      note: (i, p, b, g, style) => { const st = pan(style), v = g * s.level * (0.9 + 0.2 * r()); queue.push({ at: at(b, 0.014), late: 0.12, play: t => sink.note(i, p, t, v, st) }) },
      hit: (name, b, g, style) => { const st = pan(style), v = g * s.level * (0.92 + 0.16 * r()); queue.push({ at: at(b, 0.008), late: 0.08, play: t => sink.hit(name, t, v, st) }) },
      tone: (b, e) => queue.push({ at: at(b, 0.03), late: 2, play: t => sink.tone({ ...e, gain: e.gain * s.level, at: t, tag }) }),
    })
    queue.sort((a, b) => a.at - b.at)
  }
}
