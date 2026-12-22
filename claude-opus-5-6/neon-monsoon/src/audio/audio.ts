import { clamp } from '../game/math.ts'
import type { MusicSpec } from '../game/tracks.ts'

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)

export interface Levels { music: number; sfx: number }

/** 全部声音实时合成：引擎、环境、音效与配乐音序器。不使用任何采样文件。 */
export class AudioEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private musicBus!: GainNode
  private duck!: GainNode
  private sfxBus!: GainNode
  private verb!: ConvolverNode
  private echo!: DelayNode
  private noise!: AudioBuffer
  private engine: { a: OscillatorNode; b: OscillatorNode; sub: OscillatorNode; whine: OscillatorNode; filter: BiquadFilterNode; gain: GainNode; whineGain: GainNode } | null = null
  private loops: Record<'skid' | 'rain' | 'wind' | 'water', { gain: GainNode; filter: BiquadFilterNode }> | null = null
  private song: MusicSpec | null = null
  private songStart = 0
  private step = 0
  private timer = 0
  /** 0 菜单（只有铺底与琶音），1 比赛，2 最后一圈 */
  intensity = 0
  levels: Levels = { music: 0.7, sfx: 0.8 }

  get running() { return this.ctx?.state === 'running' }
  /** 实际能听到的时刻：扣掉输出延迟，画面与判定才和耳朵对得上 */
  now() {
    const c = this.ctx!
    return c.currentTime - (c.outputLatency || c.baseLatency || 0)
  }

  /** 必须在用户手势里调用 */
  async unlock() {
    if (!this.ctx) this.build()
    if (this.ctx!.state !== 'running') await this.ctx!.resume()
  }

  private build() {
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.16
    this.master = c.createGain()
    this.master.connect(comp).connect(c.destination)
    this.musicBus = c.createGain(); this.duck = c.createGain(); this.sfxBus = c.createGain()
    this.duck.connect(this.musicBus); this.musicBus.connect(this.master); this.sfxBus.connect(this.master)
    const len = c.sampleRate * 2
    this.noise = c.createBuffer(1, len, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 2.6 }
    this.verb = c.createConvolver(); this.verb.buffer = ir
    const vg = c.createGain(); vg.gain.value = 0.32
    this.verb.connect(vg).connect(this.duck)
    this.echo = c.createDelay(1.5)
    const fb = c.createGain(), ef = c.createBiquadFilter()
    fb.gain.value = 0.38; ef.type = 'lowpass'; ef.frequency.value = 2600
    this.echo.connect(ef).connect(fb).connect(this.echo)
    ef.connect(this.duck)
    this.applyLevels()
    this.buildLoops()
  }

  applyLevels() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.musicBus.gain.setTargetAtTime(this.levels.music ** 1.6 * 0.62, t, 0.05)
    this.sfxBus.gain.setTargetAtTime(this.levels.sfx ** 1.6 * 0.95, t, 0.05)
  }

  private buildLoops() {
    const c = this.ctx!
    const loop = (type: BiquadFilterType, freq: number, q: number) => {
      const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
      s.buffer = this.noise; s.loop = true
      f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0
      s.connect(f).connect(g).connect(this.sfxBus); s.start(0, Math.random())
      return { gain: g, filter: f }
    }
    this.loops = { skid: loop('bandpass', 1500, 2.2), rain: loop('highpass', 2600, 0.4), wind: loop('lowpass', 500, 0.5), water: loop('bandpass', 3400, 0.8) }
    const osc = (type: OscillatorType) => { const o = c.createOscillator(); o.type = type; o.start(); return o }
    const filter = c.createBiquadFilter(), gain = c.createGain(), whineGain = c.createGain()
    filter.type = 'lowpass'; filter.Q.value = 3
    gain.gain.value = 0; whineGain.gain.value = 0
    const a = osc('sawtooth'), b = osc('square'), sub = osc('sine'), whine = osc('triangle')
    const bg = c.createGain(); bg.gain.value = 0.35
    a.connect(filter); b.connect(bg).connect(filter); sub.connect(gain); filter.connect(gain).connect(this.sfxBus)
    whine.connect(whineGain).connect(this.sfxBus)
    this.engine = { a, b, sub, whine, filter, gain, whineGain }
  }

  /** 每帧更新行驶声；active 为 false 时淡出 */
  drive(s: { active: boolean; speed: number; top: number; throttle: number; boost: number; slip: number; drifting: boolean; puddle: number; airborne: boolean; tunnel: boolean; rain: number }) {
    if (!this.ctx || !this.engine || !this.loops) return
    const t = this.ctx.currentTime, k = 0.045
    const on = s.active ? 1 : 0
    const v = clamp(Math.abs(s.speed) / s.top, 0, 1.4)
    // 六挡：转速在每挡内爬升再回落
    const g = Math.min(5, Math.floor(v * 6)), inGear = clamp(v * 6 - g, 0, 1)
    const rpm = 0.34 + inGear * 0.5 + g * 0.035 + s.boost * 0.14 + (s.airborne ? 0.12 : 0)
    const f = 46 + rpm * 116
    const e = this.engine
    e.a.frequency.setTargetAtTime(f, t, k); e.b.frequency.setTargetAtTime(f * 0.502, t, k); e.sub.frequency.setTargetAtTime(f * 0.5, t, k)
    e.filter.frequency.setTargetAtTime(260 + rpm * 1500 * (0.45 + s.throttle * 0.55) + s.boost * 1500, t, k)
    e.gain.gain.setTargetAtTime(on * (0.055 + 0.07 * s.throttle + 0.03 * v), t, 0.08)
    e.whine.frequency.setTargetAtTime(380 + v * 1500 + s.boost * 500, t, 0.1)
    e.whineGain.gain.setTargetAtTime(on * (0.004 + v * 0.012 + s.boost * 0.014), t, 0.1)
    const l = this.loops
    l.skid.gain.gain.setTargetAtTime(on * (s.drifting ? clamp(Math.abs(s.slip) * 0.42, 0.05, 0.26) : 0), t, 0.05)
    l.skid.filter.frequency.setTargetAtTime(1050 + v * 900 - s.puddle * 500, t, 0.08)
    l.water.gain.gain.setTargetAtTime(on * s.puddle * v * 0.2, t, 0.06)
    l.wind.gain.gain.setTargetAtTime(on * (v * v * 0.13 + s.boost * 0.12), t, 0.12)
    l.wind.filter.frequency.setTargetAtTime(300 + v * 900 + s.boost * 900, t, 0.12)
    l.rain.gain.gain.setTargetAtTime(s.rain * (s.tunnel ? 0.006 : 0.05), t, 0.25)
  }

  private tone(o: { f: number; to?: number; type?: OscillatorType; t?: number; dur: number; gain: number; wet?: number }) {
    if (!this.ctx) return
    const c = this.ctx, t = c.currentTime + (o.t ?? 0)
    const s = c.createOscillator(), g = c.createGain()
    s.type = o.type ?? 'sine'
    s.frequency.setValueAtTime(o.f, t)
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + o.dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur)
    s.connect(g).connect(this.sfxBus)
    if (o.wet) { const w = c.createGain(); w.gain.value = o.wet; g.connect(w).connect(this.verb) }
    s.start(t); s.stop(t + o.dur + 0.02)
  }

  private burst(o: { f: number; to?: number; q?: number; type?: BiquadFilterType; t?: number; dur: number; gain: number; attack?: number }) {
    if (!this.ctx) return
    const c = this.ctx, t = c.currentTime + (o.t ?? 0)
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; s.loop = true
    f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1
    f.frequency.setValueAtTime(o.f, t)
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur)
    s.connect(f).connect(g).connect(this.sfxBus)
    s.start(t, Math.random()); s.stop(t + o.dur + 0.02)
  }

  // —— 音效 ——
  click() { this.tone({ f: 1250, to: 1800, type: 'triangle', dur: 0.05, gain: 0.07 }) }
  hover() { this.tone({ f: 820, type: 'sine', dur: 0.03, gain: 0.03 }) }
  count(n: number) { this.tone({ f: 440, type: 'square', dur: 0.16, gain: 0.08, wet: 0.3 }); this.tone({ f: n === 1 ? 660 : 330, dur: 0.2, gain: 0.12 }) }
  go() { for (const [i, f] of [440, 660, 880, 1320].entries()) this.tone({ f, type: 'sawtooth', dur: 0.5, gain: 0.06, t: i * 0.018, wet: 0.5 }) }
  level(n: number) { this.tone({ f: 520 * 1.26 ** n, to: 780 * 1.26 ** n, type: 'triangle', dur: 0.16, gain: 0.11 }); this.tone({ f: 2080 * 1.12 ** n, dur: 0.1, gain: 0.03, t: 0.03 }) }
  pulse(level: number, sync: boolean) {
    this.burst({ f: 500, to: 3600, dur: 0.34 + level * 0.08, gain: 0.16 + level * 0.05, q: 0.7 })
    this.tone({ f: 150, to: 58, dur: 0.24, gain: 0.26 })
    if (sync) for (const [i, k] of [0, 4, 7, 12].entries()) this.tone({ f: midi(72 + k + (this.song ? (this.song.root % 12) : 0)), type: 'triangle', dur: 0.34, gain: 0.075, t: i * 0.035, wet: 0.6 })
  }
  overclock() { this.burst({ f: 260, to: 5200, dur: 0.85, gain: 0.34, q: 0.6 }); this.tone({ f: 74, to: 190, type: 'sawtooth', dur: 0.7, gain: 0.12 }); this.tone({ f: 130, to: 40, dur: 0.4, gain: 0.34 }) }
  denied() { this.tone({ f: 170, to: 120, type: 'square', dur: 0.12, gain: 0.05 }) }
  pad() { this.burst({ f: 900, to: 4200, dur: 0.42, gain: 0.2, q: 1.4 }); this.tone({ f: 420, to: 1260, type: 'sawtooth', dur: 0.26, gain: 0.06 }) }
  gate(charged: boolean) { this.burst({ f: 3200, to: 700, dur: charged ? 0.5 : 0.18, gain: charged ? 0.26 : 0.08, q: 3 }); if (charged) this.tone({ f: 660, to: 1760, type: 'square', dur: 0.3, gain: 0.05, wet: 0.6 }) }
  hit(force: number) { const k = clamp(force / 22, 0.15, 1); this.burst({ f: 900, to: 160, dur: 0.24, gain: 0.42 * k, q: 0.8, type: 'lowpass' }); this.burst({ f: 3800, to: 1900, dur: 0.16, gain: 0.12 * k, q: 4 }); this.tone({ f: 110, to: 42, dur: 0.2, gain: 0.4 * k }) }
  land(force: number) { this.tone({ f: 90, to: 38, dur: 0.22, gain: clamp(force / 26, 0.1, 0.5) }); this.burst({ f: 1800, to: 700, dur: 0.22, gain: 0.12 }) }
  lap() { for (const [i, k] of [0, 7, 12].entries()) this.tone({ f: midi(69 + k), type: 'square', dur: 0.26, gain: 0.05, t: i * 0.09, wet: 0.5 }) }
  finish(win: boolean) { for (const [i, k] of (win ? [0, 4, 7, 12, 16, 19] : [0, 3, 7, 10]).entries()) this.tone({ f: midi(64 + k), type: 'sawtooth', dur: 0.9, gain: 0.06, t: i * 0.1, wet: 0.8 }) }
  thunder(delay: number, strength: number) {
    this.burst({ f: 420, to: 70, type: 'lowpass', q: 0.3, t: delay, dur: 3.4, gain: 0.34 * strength, attack: 0.05 })
    this.burst({ f: 1500, to: 200, type: 'lowpass', q: 0.4, t: delay, dur: 0.5, gain: 0.16 * strength })
  }

  // —— 配乐 ——
  /** 从 at 时刻（音频时钟）起第 0 拍开始演奏 */
  playSong(song: MusicSpec, at: number, intensity: number) {
    if (!this.ctx) return
    this.stopSong()
    this.song = song; this.songStart = at; this.step = 0; this.intensity = intensity
    this.echo.delayTime.value = (60 / song.bpm) * 0.75
    this.duck.gain.cancelScheduledValues(0); this.duck.gain.value = 1
    this.timer = window.setInterval(() => this.schedule(), 40)
    this.schedule()
  }
  stopSong() { clearInterval(this.timer); this.timer = 0; this.song = null }
  get audioTime() { return this.ctx?.currentTime ?? 0 }
  get latency() { return this.ctx ? this.ctx.outputLatency || this.ctx.baseLatency || 0 : 0 }

  private schedule() {
    const { ctx, song } = this
    if (!ctx || !song || ctx.state !== 'running') return
    const dt = 60 / song.bpm / 4
    // 切后台回来时直接跳到当前位置，不补播积压的音符
    const behind = Math.floor((ctx.currentTime - this.songStart) / dt) - this.step
    if (behind > 4) this.step += behind
    while (this.songStart + this.step * dt < ctx.currentTime + 0.18) {
      const t = this.songStart + this.step * dt
      if (t >= ctx.currentTime - 0.01) this.note(this.step, Math.max(t, ctx.currentTime), dt, song)
      this.step++
    }
  }

  private voice(type: OscillatorType, f: number, t: number, dur: number, gain: number, cut: number, cutTo: number, out: AudioNode[], detune = 0, q = 1) {
    const c = this.ctx!
    const o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter()
    o.type = type; o.frequency.value = f; o.detune.value = detune
    l.type = 'lowpass'; l.Q.value = q
    l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(40, cutTo), t + dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.012, dur * 0.2)); g.gain.setValueAtTime(gain, t + dur * 0.55); g.gain.linearRampToValueAtTime(0.0001, t + dur)
    o.connect(l).connect(g)
    for (const n of out) g.connect(n)
    o.start(t); o.stop(t + dur + 0.02)
  }

  private hitNoise(t: number, dur: number, gain: number, type: BiquadFilterType, f: number) {
    const c = this.ctx!, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; l.type = type; l.frequency.value = f
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    s.connect(l).connect(g).connect(this.musicBus)
    s.start(t, Math.random()); s.stop(t + dur + 0.02)
  }

  private note(i: number, t: number, dt: number, m: MusicSpec) {
    const c = this.ctx!, q = i % 16, bar = Math.floor(i / 16)
    // 开场 1 小节对应倒计时：只有节拍和铺底
    const race = this.intensity > 0
    const section = race ? Math.floor(Math.max(0, bar - 1) / 8) % 4 : 0
    const full = race && bar >= 1
    const chord = m.chords[bar % m.chords.length]
    const root = m.root + chord.off
    const triad = [0, chord.major ? 4 : 3, 7, 12]
    const breakdown = full && section === 2 && Math.floor((bar - 1) % 8) < 4 && this.intensity < 2

    // 底鼓四踩，侧链压低其余声部
    if (race && q % 4 === 0 && (!breakdown || q === 0)) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.setValueAtTime(155, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11)
      g.gain.setValueAtTime(0.62, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
      o.connect(g).connect(this.musicBus); o.start(t); o.stop(t + 0.28)
      this.hitNoise(t, 0.012, 0.14, 'highpass', 3000)
      this.duck.gain.setValueAtTime(0.42, t); this.duck.gain.linearRampToValueAtTime(1, t + dt * 2.6)
    }
    if (full && !breakdown) {
      if (q === 4 || q === 12) { this.hitNoise(t, 0.19, 0.24, 'bandpass', 1900); this.hitNoise(t, 0.09, 0.14, 'highpass', 5200) }
      if (q % 2 === 0) this.hitNoise(t, q % 4 === 2 ? 0.09 : 0.03, q % 4 === 2 ? 0.1 : 0.05, 'highpass', 8200)
      else if (m.drive > 0.6 || this.intensity > 1) this.hitNoise(t, 0.022, 0.035, 'highpass', 9500)
    }
    // 贝斯
    if (full) {
      const oct = m.drive > 0.6 ? (q % 2 ? 12 : 0) : q % 8 === 6 ? 12 : 0
      const play = m.drive > 0.6 ? q % 4 !== 0 : [0, 3, 6, 8, 11, 14].includes(q)
      if (play && !breakdown) this.voice('sawtooth', midi(root - 12 + oct), t, dt * (m.drive > 0.6 ? 0.92 : 1.7), 0.17, 420 + m.drive * 900, 130, [this.duck], 0, 7)
    }
    // 铺底和弦
    if (q === 0) {
      for (const [k, n] of triad.slice(0, 3).entries()) for (const d of [-9, 8]) {
        this.voice('sawtooth', midi(root + 12 + n), t, dt * 16 * 0.98, race ? 0.02 : 0.028, breakdown ? 700 : 900 + k * 160, breakdown ? 2600 : 520, [this.duck, this.verb], d)
      }
    }
    // 琶音
    const arp = [0, 2, 1, 3, 2, 1, 3, 2][(i + (section === 1 ? 1 : 0)) % 8]
    if (race ? full && (q % 2 === 0 || section !== 0) : q % 2 === 0) {
      this.voice('square', midi(root + 24 + triad[arp]), t, dt * 0.8, race ? 0.026 : 0.02, 1500 + 900 * Math.sin(i * 0.05), 500, [this.duck, this.echo])
    }
    // 主旋律：第 2、4 段进入
    if (full && (section % 2 === 1 || breakdown || this.intensity > 1)) {
      const n = m.lead[i % m.lead.length]
      if (n >= 0) for (const d of [-7, 7]) this.voice('sawtooth', midi(m.root + 24 + n), t, dt * 2.4, 0.032, 3200, 1100, [this.duck, this.echo, this.verb], d)
    }
    // 段落衔接的上扬噪声
    if (full && (bar - 1) % 8 === 7 && q === 0) this.burstMusic(t, dt * 16)
  }

  private burstMusic(t: number, dur: number) {
    const c = this.ctx!, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.noise; s.loop = true; l.type = 'bandpass'; l.Q.value = 1.4
    l.frequency.setValueAtTime(400, t); l.frequency.exponentialRampToValueAtTime(7000, t + dur)
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.04)
    s.connect(l).connect(g).connect(this.musicBus); s.start(t); s.stop(t + dur + 0.06)
  }

  suspend() { void this.ctx?.suspend() }
  async resume() { await this.ctx?.resume() }
}
