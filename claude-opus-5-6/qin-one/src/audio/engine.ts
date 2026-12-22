/** 混音台：把音色库、音频线程里的合成器与空间连成一张固定的图，节点数量不随时间增长 */
import workletUrl from './worklet.ts?worker&url'
import { LAYERS, type Layer } from './ambience.ts'
import { BANK_SR, BELL_NOTES, HARMONIC_NOTES, QIN_NOTES, QING_NOTES, VARIANTS, type Clip } from './bank.ts'
import type { ChoirEvent } from './choir.ts'
import { clamp, db, mix, rng } from './dsp.ts'
import { Composer, degree, type Instrument, type NoteStyle, type Sink } from './music.ts'
import { chant } from './phonetics.ts'
import type { MusicState } from './types.ts'
import type { SynthMessage } from './worklet.ts'

interface Strip { tone: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode; send: GainNode; busy: number; src: AudioBufferSourceNode | null; rank: number }
interface Shot extends NoteStyle { gain?: number; rate?: number; delay?: number; rank?: number }

/** 各音色在力度 1、近处时的增益 */
const LEVEL = { drum: db(-2.5), beat: [db(-7), db(-11), db(-10), db(-8), db(-14), db(-5)], bell: db(-12), horn: db(-9), sword: db(-10), flag: db(-8), scroll: db(-10), ui: { hover: db(-29), click: db(-18), confirm: db(-17), error: db(-17), type: db(-27) } }
const NOTES: Record<Instrument, readonly number[]> = { bell: BELL_NOTES, qin: QIN_NOTES, harmonic: HARMONIC_NOTES, qing: QING_NOTES }
const TRIM: Record<Instrument, number> = { bell: 0.8, qin: 0.78, harmonic: 0.66, qing: 0.85 }
const FULL_BAND = 18000

export class Engine implements Sink {
  readonly ctx: BaseAudioContext
  readonly composer: Composer
  private readonly clips = new Map<string, AudioBuffer>()
  private readonly fx: Strip[]; private readonly score: Strip[]
  private readonly synth: AudioWorkletNode
  private readonly plain: GainNode; private readonly near: GainNode; private readonly volume: GainNode
  private readonly music: GainNode; private readonly hall: GainNode; private readonly duck: GainNode; private readonly duckHall: GainNode; private readonly beds: GainNode
  private readonly rooms: Record<'ir.near' | 'ir.plain' | 'ir.throng', ConvolverNode>
  private readonly recent = new Map<string, number>()
  private readonly sent: Record<Layer, number> = { wind: 0, flags: 0, hoof: 0, fire: 0, rumble: 0, crowd: 0 }
  private readonly r = rng(20451)
  private seed = 1; private lastBeat = -1; private ducked = 0

  /** ctx 必须已经加载过音频线程模块，见 Engine.create */
  private constructor(ctx: BaseAudioContext) {
    this.ctx = ctx
    const gain = (v = 1): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g }
    const room = (): ConvolverNode => { const c = ctx.createConvolver(); c.normalize = false; return c }
    this.rooms = { 'ir.near': room(), 'ir.plain': room(), 'ir.throng': room() }
    const output = new AudioWorkletNode(ctx, 'output', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' })
    this.volume = gain(); output.connect(this.volume).connect(ctx.destination)
    const bus = gain(); bus.connect(output)
    this.near = gain(); this.near.connect(bus); this.near.connect(gain(0.16)).connect(this.rooms['ir.near']).connect(bus)
    this.plain = gain(); this.plain.connect(this.rooms['ir.plain']).connect(gain(0.85)).connect(bus)
    this.music = gain(0.8); this.hall = gain(0.8); this.duck = gain(); this.duckHall = gain(); this.beds = gain()
    this.music.connect(this.duck).connect(bus); this.hall.connect(this.duckHall).connect(this.plain)
    this.synth = new AudioWorkletNode(ctx, 'synth', { numberOfInputs: 0, numberOfOutputs: 5, outputChannelCount: [2, 2, 2, 2, 2] })
    this.synth.connect(this.rooms['ir.throng'], 0).connect(gain(0.72)).connect(bus)
    this.synth.connect(this.beds, 1).connect(bus); this.synth.connect(this.plain, 2); this.synth.connect(this.music, 3); this.synth.connect(this.hall, 4)
    this.fx = this.strips(30, this.near, this.plain); this.score = this.strips(34, this.music, this.hall)
    this.composer = new Composer(this)
  }

  static async create(ctx: BaseAudioContext): Promise<Engine> {
    await ctx.audioWorklet.addModule(workletUrl)
    return new Engine(ctx)
  }

  /** 音频线程已处理完此前的全部消息。离线渲染开始前用来对齐 */
  settle(): Promise<void> {
    return new Promise(done => { this.synth.port.onmessage = () => done(); this.post({ type: 'ping' }) })
  }

  /** 登记一段预先算好的声音 */
  load(name: string, clip: Clip): void {
    if (name in this.rooms) {
      // 卷积要求采样率与上下文一致
      const sr = this.ctx.sampleRate, n = Math.round(clip[0].length * sr / BANK_SR), b = this.ctx.createBuffer(clip.length, n, sr), k = BANK_SR / sr
      clip.forEach((c, ch) => {
        const out = b.getChannelData(ch)
        for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x); out[i] = mix(c[j] ?? 0, c[j + 1] ?? 0, x - j) * Math.sqrt(k) }
      })
      this.rooms[name as keyof typeof this.rooms].buffer = b
      return
    }
    const b = this.ctx.createBuffer(clip.length, clip[0].length, BANK_SR)
    clip.forEach((c, ch) => b.copyToChannel(c as Float32Array<ArrayBuffer>, ch))
    this.clips.set(name, b)
  }

  setVolume(master: number, music: number, seconds = 0.05): void {
    const t = this.ctx.currentTime
    this.volume.gain.setTargetAtTime(clamp(master), t, seconds)
    this.music.gain.setTargetAtTime(clamp(music), t, seconds); this.hall.gain.setTargetAtTime(clamp(music), t, seconds)
  }

  levels(want: Readonly<Record<Layer, number>>): void {
    let change: Partial<Record<Layer, number>> | null = null
    for (const k of LAYERS) {
      const v = want[k], old = this.sent[k]
      if (Math.abs(v - old) > 0.004 || (v !== old && (v === 0 || v === 1))) { this.sent[k] = v; (change ??= {})[k] = v }
    }
    if (change) this.post({ type: 'levels', levels: change })
  }

  setMusic(state: MusicState): void { this.composer.set(state) }
  advance(now = this.ctx.currentTime): void { this.composer.advance(now) }

  /* ------------------------------------------------------------ 单发 */

  drum(strength: number, delay = 0): void {
    const s = clamp(strength), level = s > 0.7 ? 2 : s > 0.36 ? 1 : 0
    this.shot(`drum.${level}`, { gain: LEVEL.drum * mix(0.3, 1, s), delay, rate: 1 + (this.r() - 0.5) * 0.024, tone: mix(1200, 12000, s ** 1.5), send: mix(0.35, 0.5, s), pan: 0, rank: 2 })
  }

  beat(phase: number, strength: number): void {
    const p = ((Math.round(phase) % 6) + 6) % 6, s = clamp(strength), now = this.ctx.currentTime
    if (now - this.lastBeat < 0.028) return // 节拍过密时连成一片反而没有鼓点
    const gap = now - this.lastBeat
    this.lastBeat = now
    // 节拍加快时收短余音、压低音量，保持颗粒分明
    this.shot(`beat.${p}`, { gain: LEVEL.beat[p] * mix(0.32, 1, s) * mix(0.55, 1, clamp(gap / 0.22)), rate: 1 + (this.r() - 0.5) * 0.018, tone: mix(1800, 15000, s), pan: [0, -0.35, 0.3, -0.12, 0.42, 0][p], send: [0.3, 0.22, 0.2, 0.26, 0.3, 0.42][p], dur: gap < 0.5 ? clamp(gap * 3.5, 0.2, 1.6) : undefined })
  }

  bell(step: number, strength: number, delay = 0): void {
    const s = clamp(strength)
    this.pitched(this.fx, 'bell', degree(clamp(Math.round(step), -10, 16)), this.ctx.currentTime + Math.max(0, delay), LEVEL.bell * mix(0.25, 1, s), { send: 0.42, tone: mix(1600, 14000, s), pan: clamp((step - 3) * 0.07, -0.5, 0.5) })
  }

  horn(kind: 'call' | 'answer' | 'alarm'): void {
    const g = LEVEL.horn
    if (kind === 'answer') this.shot('horn.answer', { gain: g * 0.24, send: 1.1, tone: 1500, pan: this.r() < 0.5 ? -0.55 : 0.55, rank: 2 })
    else this.shot(`horn.${kind}`, { gain: g * (kind === 'alarm' ? 0.95 : 0.9), send: 0.55, tone: 7000, pan: 0, rank: 2 })
  }

  sword(): void { this.shot('sword', { gain: LEVEL.sword, send: 0.3, pan: 0.08 }) }
  flag(pan = 0): void { this.shot('flag', { gain: LEVEL.flag * (0.8 + 0.35 * this.r()), pan: clamp(pan, -1, 1), rate: 0.88 + 0.26 * this.r(), send: 0.12 }) }
  scroll(): void { this.shot('scroll', { gain: LEVEL.scroll, rate: 0.96 + 0.08 * this.r(), send: 0.06 }) }
  ui(kind: 'hover' | 'click' | 'confirm' | 'error' | 'type'): void {
    this.shot(`ui.${kind}`, { gain: LEVEL.ui[kind], rate: kind === 'confirm' ? 1 : 0.95 + 0.1 * this.r(), send: kind === 'confirm' ? 0.12 : 0, pan: kind === 'type' ? this.r() * 0.3 - 0.15 : 0, rank: 0 })
  }

  chorus(syllables: readonly string[], size: number, distance: number, delay: number): void {
    const at = this.ctx.currentTime + Math.max(0, delay) + 0.012
    this.post({ type: 'chorus', at, syllables: [...syllables], size, distance, root: 52, seed: this.seed++ })
    this.lower(at, chant(syllables).duration, mix(0.5, 0.85, distance))
  }

  cheer(strength: number): void {
    const s = clamp(strength), at = this.ctx.currentTime + 0.012
    this.post({ type: 'cheer', at, strength: s, seed: this.seed++ }); this.lower(at, 3, mix(0.85, 0.6, s))
  }

  /** 人声响起时配乐与环境声让位 */
  private lower(at: number, seconds: number, to: number): void {
    const end = at + seconds
    if (end <= this.ducked) return
    for (const g of [this.duck.gain, this.duckHall.gain, this.beds.gain]) {
      if (this.ducked < at) g.cancelScheduledValues(at)
      g.setTargetAtTime(to, at, 0.08); g.setTargetAtTime(1, end, 0.6)
    }
    this.ducked = end
  }

  /* ------------------------------------------------------------ 配乐 */

  note(instrument: Instrument, pitch: number, at: number, gain: number, style?: NoteStyle): void { this.pitched(this.score, instrument, pitch, at, gain * TRIM[instrument], style ?? {}) }
  hit(name: string, at: number, gain: number, style?: NoteStyle & { rate?: number }): void { this.play(this.score, this.variant(name), at, gain, { ...style }) }
  tone(e: Parameters<Sink['tone']>[0]): void { this.post({ type: 'tone', seed: this.seed++, ...e, gain: e.gain * 0.17 }) }
  release(tag: string, at: number, fade: number): void { this.post({ type: 'stop', at, tag, fade }) }

  /* ------------------------------------------------------------ 声轨 */

  private post(m: SynthMessage | ChoirEvent): void { this.synth.port.postMessage(m) }

  private strips(n: number, dry: AudioNode, wet: AudioNode): Strip[] {
    return Array.from({ length: n }, () => {
      const tone = this.ctx.createBiquadFilter(), gain = this.ctx.createGain(), pan = this.ctx.createStereoPanner(), send = this.ctx.createGain()
      tone.type = 'lowpass'; tone.Q.value = 0.3; tone.frequency.value = FULL_BAND; gain.gain.value = 0
      tone.connect(gain).connect(pan).connect(dry); pan.connect(send).connect(wet)
      return { tone, gain, pan, send, busy: 0, src: null, rank: 0 }
    })
  }

  /** 同名声音有若干份，避免连续两次取到同一份 */
  private variant(name: string): string {
    const kind = name.startsWith('ui.') ? name.slice(3) : name.split('.')[0], n = VARIANTS[kind as keyof typeof VARIANTS]
    let i = Math.floor(this.r() * n)
    if (n > 1 && i === this.recent.get(name)) i = (i + 1) % n
    this.recent.set(name, i)
    return `${name}.${i}`
  }

  private shot(name: string, o: Shot): void { this.play(this.fx, this.variant(name), this.ctx.currentTime + Math.max(0, o.delay ?? 0), o.gain ?? 1, o) }

  private pitched(pool: Strip[], instrument: Instrument, pitch: number, at: number, gain: number, style: NoteStyle): void {
    const near = NOTES[instrument].reduce((a, b) => (Math.abs(b - pitch) < Math.abs(a - pitch) ? b : a))
    this.play(pool, `${instrument}.${near}`, at, gain, { ...style, rate: 2 ** ((pitch - near) / 12) })
  }

  private play(pool: Strip[], clip: string, at: number, gain: number, o: Shot): void {
    const buffer = this.clips.get(clip)
    if (!buffer) return
    const { ctx } = this, now = ctx.currentTime, rate = o.rate ?? 1, rank = o.rank ?? 1
    // 声轨用尽时，从级别不高于自己的里面挑最快结束的让出
    let s = pool.find(p => p.busy <= at)
    if (!s) {
      for (const p of pool) if (p.rank <= rank && (!s || p.busy < s.busy)) s = p
      if (!s) return
      s.gain.gain.cancelScheduledValues(now); s.gain.gain.setTargetAtTime(0, now, 0.003); s.src?.stop(now + 0.02)
      at = Math.max(at, now + 0.02)
    }
    const src = ctx.createBufferSource(), g = s.gain.gain, length = Math.min(buffer.duration / rate, o.dur ? o.dur + 0.5 : Infinity)
    src.buffer = buffer
    if (o.slide) { src.playbackRate.setValueAtTime(rate * 2 ** (o.slide / 12), at); src.playbackRate.setTargetAtTime(rate, at + 0.03, 0.055) } else src.playbackRate.setValueAtTime(rate, at)
    if (o.shake) {
      // 吟：揉弦由慢到稳，再渐渐止住
      const curve = new Float32Array(48), depth = o.shake / 1200
      for (let i = 0; i < 48; i++) { const u = i / 47; curve[i] = rate * 2 ** (depth * Math.sin(u * 38 * (0.85 + 0.15 * u)) * Math.sin(Math.PI * u)) }
      src.playbackRate.setValueCurveAtTime(curve, at + 0.42, 1.35)
    }
    if (at > now) g.setValueAtTime(gain, at); else { g.cancelScheduledValues(now); g.setValueAtTime(gain, now) }
    if (o.dur) g.setTargetAtTime(0, at + o.dur, 0.07)
    s.tone.frequency.setValueAtTime(o.tone ?? FULL_BAND, at); s.pan.pan.setValueAtTime(o.pan ?? 0, at); s.send.gain.setValueAtTime(o.send ?? 0.3, at)
    src.connect(s.tone); src.start(at); src.stop(at + length)
    s.busy = at + length + 0.01; s.src = src; s.rank = rank
    src.onended = () => { src.disconnect(); if (s.src === src) s.src = null }
  }
}
