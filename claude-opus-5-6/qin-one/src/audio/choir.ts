/**
 * 人声与弦乐的群体合成。每个声部是一名士兵：有自己的音准、气息与反应快慢；
 * 若干声部共用一条声道（共振峰滤波），几十条声道散布在声场里，再由脉冲响应摊成人海
 */
import { clamp, db, Drift, gauss, midi, mix, onePole, Pole, rng, smooth, Svf, TAU, type Rng } from './dsp.ts'
import { chant, F, hold, type Point } from './phonetics.ts'

export interface ChorusEvent { type: 'chorus'; at: number; syllables: readonly string[]; size: number; distance: number; root: number; seed: number }
export interface CheerEvent { type: 'cheer'; at: number; strength: number; seed: number }
/** 配乐里的长音：男声哼鸣或低音弦乐 */
export interface ToneEvent {
  type: 'tone'; at: number; timbre: 'hum' | 'string'; note: number; dur: number; gain: number
  attack: number; release: number; seed: number
  /** 明暗，0–1 */
  bright: number
  pan?: number; send?: number
  /** 哼鸣的口形序列，见 phonetics 的元音表 */
  vowels?: string
  /** 相对 note 的滑音曲线（秒，半音） */
  bend?: readonly Point[]
  /** 声部之间的失谐（音分） */
  spread?: number
  tag?: string
}
export interface StopEvent { type: 'stop'; at: number; tag: string; fade: number }
export type ChoirEvent = ChorusEvent | CheerEvent | ToneEvent | StopEvent

const BLOCK = 32, TABLE = 2048
const tables = new Map<number, Float32Array>()
/** 声门脉冲的单周期波形，按谐波数量分档以免混叠 */
function pulse(harmonics: number): Float32Array {
  const hit = tables.get(harmonics)
  if (hit) return hit
  const w = new Float32Array(TABLE + 1)
  let e = 0
  for (let k = 1; k <= harmonics; k++) {
    // 相位随阶次缓慢展开，波形不至于过尖
    const a = 1 / k * (1 - 0.6 * smooth(harmonics * 0.7, harmonics, k)), p = 0.35 * k ** 0.5
    for (let i = 0; i < TABLE; i++) w[i] += a * Math.sin(TAU * (k * i / TABLE) + p)
  }
  for (let i = 0; i < TABLE; i++) e += w[i] * w[i]
  const g = 1 / Math.sqrt(e / TABLE)
  for (let i = 0; i < TABLE; i++) w[i] *= g
  w[TABLE] = w[0]
  tables.set(harmonics, w)
  return w
}
const LADDER = [96, 64, 40, 24, 12]
const tableFor = (top: number, sr: number): Float32Array => pulse(LADDER.find(h => h * top < sr * 0.46) ?? 8)

const curve = (c: readonly Point[], t: number): number => {
  if (!c.length || t <= c[0][0]) return c.length ? c[0][1] : 0
  for (let i = 1; i < c.length; i++) if (t < c[i][0]) return mix(c[i - 1][1], c[i][1], smooth(c[i - 1][0], c[i][0], t))
  return c[c.length - 1][1]
}

interface Voice {
  /** 所唱的音（MIDI） */
  note: number
  gain: number
  phase: number; inc: number; amp: number
  drift: Drift; flutter: Drift; vib: number; rate: number
  /** 收声时刻与收声快慢 */
  end: number; fall: number
}

interface GroupSpec {
  notes: readonly { note: number; gain: number }[]
  frames: Float32Array
  pitch: readonly Point[]
  /** 反应时间 */
  offset: number
  /** 声道长短 */
  tract: number
  pan: number
  spread: number
  attack: number
  effort: number
  breath: number
  end: number
  endJitter: number
  fall: number
  vibrato: number
  body: boolean
  weight?: number
  /** 整组随时间的涨落 */
  swell?: (t: number) => number
}

/** 共用一条声道的几名士兵 */
class Group {
  readonly voices: Voice[]
  private readonly s: GroupSpec
  private readonly r: Rng
  private readonly sr: number
  private readonly table: Float32Array
  private readonly poles = [new Pole(), new Pole(), new Pole(), new Pole(), new Pole(), new Pole()]
  private readonly body = [new Svf(), new Svf(), new Svf(), new Svf()]
  private readonly hiss = new Svf(); private readonly hiss2 = new Svf()
  private readonly wander: Drift
  private readonly now = new Float32Array(F.SIZE)
  private readonly gl: number; private readonly gr: number
  private at = 0; private tilt = 0; private tone = 0.2
  private voice = 0; private breath = 0; private fric = 0; private gain = 0
  private readonly norm: number

  constructor(s: GroupSpec, r: Rng, sr: number) {
    this.s = s; this.r = r; this.sr = sr
    this.wander = new Drift(1.1, r)
    const w = s.weight ?? 1; this.gl = Math.cos((s.pan + 1) * Math.PI / 4) * w; this.gr = Math.sin((s.pan + 1) * Math.PI / 4) * w
    let top = 0
    for (const p of s.pitch) top = Math.max(top, p[1])
    this.voices = s.notes.map(({ note, gain }) => ({
      note: note + gauss(r) * s.spread / 100, gain, phase: r(), inc: 0, amp: 0,
      drift: new Drift(0.7 + r() * 0.8, r), flutter: new Drift(3 + 4 * r(), r), vib: r() * TAU, rate: 4.6 + 1.2 * r(),
      end: s.end + (r() * 2 - 1) * s.endJitter, fall: s.fall * (0.6 + 0.8 * r()),
    }))
    this.table = tableFor(midi(Math.max(...s.notes.map(n => n.note)) + top + 1), sr)
    this.norm = 1 / Math.sqrt(s.notes.length)
    this.poles[3].set(3350 * s.tract, 260, sr); this.poles[4].set(4150 * s.tract, 320, sr); this.poles[5].set(5400 * s.tract, 700, sr)
    if (s.body) [[235, 3.5], [470, 4], [920, 2.2], [1650, 1.6]].forEach(([f, q], i) => this.body[i].set(f * s.tract, q, sr))
  }

  /** 时刻 t（相对乐句起点）处的关键帧插值 */
  private frame(t: number): void {
    const f = this.s.frames, n = f.length / F.SIZE, now = this.now
    let i = this.at
    while (i < n - 2 && f[(i + 1) * F.SIZE] <= t) i++
    this.at = i
    const a = i * F.SIZE, b = Math.min(n - 1, i + 1) * F.SIZE, span = f[b] - f[a]
    const u = span > 0 ? clamp((t - f[a]) / span) : 0, v = u * u * (3 - 2 * u)
    for (let k = 1; k < F.SIZE; k++) now[k] = f[a + k] + (f[b + k] - f[a + k]) * (k <= 3 ? v : u)
  }

  /** 叠加 BLOCK 个样本到 out，返回是否仍在发声 */
  run(L: Float32Array, R: Float32Array, t0: number): boolean {
    const { s, sr, now, table, r } = this, t = t0 - s.offset, dt = BLOCK / sr
    if (t < -0.02) return true
    this.frame(t)
    const semis = curve(s.pitch, t) + this.wander.step(dt) * s.spread / 260
    const src = scratch; src.fill(0)
    const swell = s.swell ? s.swell(t) : 1
    let alive = false, sum = 0
    for (const v of this.voices) {
      const over = t - v.end, on = clamp(t / s.attack), tail = over > 0 ? Math.exp(-over / v.fall) : 1
      const amp = v.gain * (on * on * (3 - 2 * on)) * tail * swell * (1 + 0.22 * v.flutter.step(dt))
      if (over < 0 || tail > 0.0008) alive = true
      v.vib += TAU * v.rate * dt
      const deep = s.vibrato * smooth(0.25, 0.9, t) * Math.sin(v.vib)
      const c = v.drift.step(dt) * s.spread * 0.45 + deep + (r() - 0.5) * s.spread * 0.35 - (over > 0 ? Math.min(260, over * 190) : 0)
      const target = midi(v.note + semis + c / 100) / sr
      const inc0 = v.inc || target, di = (target - inc0) / BLOCK, da = (amp - v.amp) / BLOCK
      let p = v.phase, inc = inc0, a = v.amp
      for (let i = 0; i < BLOCK; i++) {
        p += inc; if (p >= 1) p -= 1
        const x = p * TABLE, k = x | 0, y = table[k]
        src[i] += (y + (table[k + 1] - y) * (x - k)) * a
        inc += di; a += da
      }
      v.phase = p; v.inc = target; v.amp = amp; sum += amp * amp
    }
    const level = Math.sqrt(sum) * this.norm
    // 越用力，声门关得越急，高频越多
    const effort = s.effort * mix(0.55, 1, now[F.VOICE]) * mix(0.45, 1, level)
    const cut = onePole(mix(340, 7500, clamp(effort) ** 1.7), sr), norm = this.norm
    if (s.body) return this.bow(L, R, cut, level) && alive

    const { poles, hiss, hiss2 } = this, nasal = now[F.NASAL], tr = s.tract
    poles[0].set(now[F.F1] * tr, mix(95, 130, effort), sr); poles[1].set(now[F.F2] * tr, 120 + 120 * nasal, sr); poles[2].set(now[F.F3] * tr, 170 + 220 * nasal, sr)
    const fq = now[F.FREQ] < 2200 ? 1.9 : 1.05; hiss.set(now[F.FREQ] * tr * 0.94, fq, sr); hiss2.set(now[F.FREQ] * tr * 1.06, fq, sr)
    const kv = (now[F.VOICE] - this.voice) / BLOCK, kb = (now[F.BREATH] * level + s.breath * now[F.VOICE] * level - this.breath) / BLOCK
    const kf = (now[F.FRIC] * Math.min(1, level + 0.4) - this.fric) / BLOCK, kg = (now[F.GAIN] - this.gain) / BLOCK
    const [p0, p1, p2, p3, p4, p5] = poles
    let tilt = this.tilt, tone = this.tone
    const dTone = (cut - tone) / BLOCK
    for (let i = 0; i < BLOCK; i++) {
      this.voice += kv; this.breath += kb; this.fric += kf; this.gain += kg; tone += dTone
      tilt += tone * (src[i] * norm - tilt)
      const n = r() * 2 - 1
      let y = tilt * this.voice + n * this.breath * 0.65
      y = p5.run(p4.run(p3.run(p2.run(p1.run(p0.run(y)))))) * this.gain
      hiss.run(n); hiss2.run(hiss.bp)
      // 声道之上残余的气声，给齐唱一层空气感
      y += hiss2.bp * this.fric + n * this.breath * 0.012
      L[i] += y * this.gl; R[i] += y * this.gr
    }
    this.tilt = tilt; this.tone = tone
    return alive
  }

  /** 弓弦：锯齿波经琴身共鸣，带一点松香的沙声 */
  private bow(L: Float32Array, R: Float32Array, cut: number, level: number): boolean {
    const [b0, b1, b2, b3] = this.body, { r, norm } = this
    let tilt = this.tilt, tone = this.tone, prev = this.voice
    const d = (cut - tone) / BLOCK
    for (let i = 0; i < BLOCK; i++) {
      tone += d; prev += (level - prev) * 0.002
      const x = scratch[i] * norm + (r() * 2 - 1) * 0.16 * prev
      tilt += tone * (x - tilt)
      b0.run(tilt); b1.run(tilt); b2.run(tilt); b3.run(tilt)
      const y = tilt * 0.45 + b0.bp * 0.8 + b1.bp * 0.65 + b2.bp * 0.7 + b3.bp * 0.5
      L[i] += y * this.gl; R[i] += y * this.gr
    }
    this.tilt = tilt; this.tone = tone; this.voice = prev
    return true
  }
}
const scratch = new Float32Array(BLOCK)

interface Phrase {
  at: number; groups: Group[]; end: number
  dry: number; send: number; music: boolean
  /** 空气吸收：两级一阶低通 */
  air: number; z: Float32Array
  tag?: string; fadeAt: number; fade: number
}

/** 同时存在的声道组上限。超出时配乐长音先让路，传令与欢呼减员但不会哑 */
const MAX_GROUPS = 72, MAX_MUSIC = 44, MIN_CROWD = 5

export class Choir {
  private phrases: Phrase[] = []
  private readonly sr: number
  private readonly bufL = new Float32Array(BLOCK); private readonly bufR = new Float32Array(BLOCK)

  constructor(sr: number) { this.sr = sr; for (const h of LADDER) pulse(h) }

  get active(): number { return this.phrases.reduce((n, p) => n + p.groups.length, 0) }

  add(e: ChoirEvent): void {
    if (e.type === 'stop') {
      for (const p of this.phrases) if (p.tag === e.tag && p.fadeAt === Infinity) { p.fadeAt = e.at; p.fade = Math.max(0.02, e.fade); p.end = Math.min(p.end, e.at + e.fade * 5) }
      return
    }
    const active = this.active, room = Math.max(MIN_CROWD, MAX_GROUPS - active)
    if (active > (e.type === 'tone' ? MAX_MUSIC : MAX_GROUPS + 24)) return
    if (e.type === 'chorus') this.chorus(e, room)
    else if (e.type === 'cheer') this.cheer(e, room)
    else this.tone(e)
  }

  private chorus(e: ChorusEvent, room: number): void {
    const r = rng(e.seed * 7919 + 17), c = chant(e.syllables, e.seed), near = 1 - e.distance
    if (!c.frames.length) return
    const frames = Float32Array.from(c.frames), n = Math.max(1, Math.min(room, Math.round(mix(3, mix(9, 16, near), e.size))))
    const groups: Group[] = [], members = e.size < 0.02 ? 1 : 5
    for (let i = 0; i < n; i++) {
      const notes = Array.from({ length: members }, (_, k) => {
        // 主音齐唱为主体，低八度托底，少数人唱上方五度与高八度
        const u = members === 1 ? 0 : (k + r()) / members
        return u < 0.5 ? { note: e.root, gain: 1 } : u < 0.8 ? { note: e.root - 12, gain: 1.15 } : u < 0.93 ? { note: e.root + 7, gain: 0.5 } : { note: e.root + 12, gain: 0.32 }
      })
      // 最前一排的传令官齐整而响亮，字音由他们咬清，气势由身后的人海托起
      const herald = i === n >> 1 && members > 1 && e.distance < 0.6, wide = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
      groups.push(new Group({
        notes, frames, pitch: c.pitch, weight: herald ? 2.1 * mix(1, 0.6, e.distance) : 1, offset: members === 1 || herald ? 0 : Math.abs(gauss(r)) * mix(0.016, 0.045, e.distance) + 0.0015 * i, tract: 1 + gauss(r) * 0.035,
        pan: herald ? 0 : clamp(wide * mix(0.9, 0.55, e.distance) + gauss(r) * 0.1, -1, 1), spread: members === 1 ? 6 : herald ? 13 : 26, attack: 0.02, effort: 1, breath: 0.1, end: c.hold, endJitter: 0.2, fall: 0.17, vibrato: 9, body: false,
      }, r, this.sr))
    }
    const level = db(-17 * e.distance) * (0.6 + 0.4 * e.size) * 0.45 / Math.sqrt(n)
    this.phrases.push(this.phrase(e.at, groups, c.duration + 1.4, level * (0.12 + 0.88 * near ** 1.3), level * mix(0.17, 0.62, e.distance), 750 + 15000 * near ** 2.2, false))
  }

  private cheer(e: CheerEvent, room: number): void {
    const r = rng(e.seed * 6151 + 3), n = Math.min(room, Math.round(mix(12, 22, e.strength))), groups: Group[] = [], cries = ['a', 'Ao', 'o', 'E', 'ea', 'AU', 'oa', 'ua']
    const long = mix(2.2, 4.2, e.strength)
    for (let i = 0; i < n; i++) {
      // 每群人各喊各的：两三声长呼，此起彼伏，合起来像潮水
      const frames: number[] = [], pitch: Point[] = [], shouts = 2 + Math.floor(r() * 2)
      let t = 0.02
      for (let k = 0; k < shouts; k++) {
        const d = (long / shouts) * (0.75 + 0.5 * r()), f = hold(cries[Math.floor(r() * cries.length)], d), top = 1 + 5 * r(), g = 0.75 + 0.25 * r()
        for (let j = 0; j < f.length; j += F.SIZE) {
          const u = f[j] / d; f[j] = t + f[j] * 0.96; f[j + F.VOICE] = g * smooth(-0.05, 0.12, u) * smooth(1.35, 0.7, u); f[j + F.BREATH] = 0.4 * g
          for (let m = 0; m < F.SIZE; m++) frames.push(f[j + m])
        }
        pitch.push([t, top - 4], [t + d * 0.25, top], [t + d * 0.65, top - 1], [t + d * 0.95, top - 6])
        t += d
      }
      // 人潮从一侧涌向另一侧，两起两落
      const side = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, c1 = 0.75 + 0.3 * side + 0.25 * r(), c2 = c1 + long * (0.42 + 0.1 * r()), w1 = 0.5 + 0.2 * r(), w2 = 0.7 + 0.3 * r()
      const swell = (t: number): number => 0.16 + 0.95 * Math.exp(-(((t - c1) / w1) ** 2)) + 0.8 * Math.exp(-(((t - c2) / w2) ** 2))
      groups.push(new Group({
        swell, notes: Array.from({ length: 4 }, () => ({ note: 53 + gauss(r) * 4.5, gain: 0.7 + 0.5 * r() })), frames: Float32Array.from(frames), pitch,
        offset: 0.35 * r() ** 1.6, tract: 1.03 + gauss(r) * 0.05, pan: side, spread: 60, attack: 0.22, effort: 1, breath: 0.32, end: t * (0.75 + 0.25 * r()), endJitter: 0.4, fall: 0.5, vibrato: 0, body: false,
      }, r, this.sr))
    }
    const level = mix(0.24, 0.72, e.strength) / Math.sqrt(n)
    this.phrases.push(this.phrase(e.at, groups, long + 5, level * 0.75, level * 0.6, 7000, false))
  }

  private tone(e: ToneEvent): void {
    const r = rng(e.seed * 4801 + 29), string = e.timbre === 'string', count = string ? 2 : 3, groups: Group[] = []
    const frames = Float32Array.from(hold(e.vowels ?? 'u', e.dur + e.release)), spread = e.spread ?? (string ? 7 : 11), pan = e.pan ?? 0
    for (let i = 0; i < count; i++) {
      groups.push(new Group({
        notes: Array.from({ length: string ? 4 : 4 }, () => ({ note: e.note, gain: 1 })), frames, pitch: e.bend ?? [[0, 0]],
        offset: 0.05 * r(), tract: 1 + gauss(r) * 0.03, pan: clamp(pan + (i / (count - 1) - 0.5) * 0.9, -1, 1), spread, attack: Math.max(0.02, e.attack), effort: e.bright, breath: string ? 0 : 0.05,
        end: Math.max(e.dur * 0.5, e.dur - e.release * 0.35), endJitter: Math.min(0.5, e.release * 0.2), fall: e.release / 2.6, vibrato: string ? 7 : 5, body: string,
      }, r, this.sr))
    }
    const level = e.gain / Math.sqrt(count), send = e.send ?? 0.4
    this.phrases.push(this.phrase(e.at, groups, e.dur + e.release * 2.6 + 0.4, level, level * send, 9000, true, e.tag))
  }

  private phrase(at: number, groups: Group[], length: number, dry: number, send: number, air: number, music: boolean, tag?: string): Phrase {
    return { at, groups, end: at + length, dry, send, air: onePole(Math.min(air, this.sr * 0.4), this.sr), z: new Float32Array(4), music, tag, fadeAt: Infinity, fade: 1 }
  }

  /**
   * 渲染 n 个样本（32 的倍数），time 为首个样本的时刻。
   * out 依次为：人声近声左右、人声远声左右、配乐近声左右、配乐远声左右，叠加写入
   */
  process(out: readonly Float32Array[], n: number, time: number): void {
    if (!this.phrases.length) return
    const { bufL, bufR, sr } = this
    let dead = false
    for (const p of this.phrases) {
      if (time + n / sr < p.at) continue
      const o = p.music ? 4 : 0, z = p.z, k = p.air
      for (let s = 0; s < n; s += BLOCK) {
        const now = time + s / sr, t = now - p.at
        if (t < 0) continue
        bufL.fill(0); bufR.fill(0)
        let alive = false
        for (const g of p.groups) if (g.run(bufL, bufR, t)) alive = true
        const f0 = now > p.fadeAt ? Math.exp(-(now - p.fadeAt) / p.fade * 2.3) : 1, f1 = now + BLOCK / sr > p.fadeAt ? Math.exp(-(now + BLOCK / sr - p.fadeAt) / p.fade * 2.3) : 1
        for (let i = 0; i < BLOCK; i++) {
          const f = f0 + (f1 - f0) * i / BLOCK
          z[0] += k * (bufL[i] * f - z[0]); z[1] += k * (z[0] - z[1]); z[2] += k * (bufR[i] * f - z[2]); z[3] += k * (z[2] - z[3])
          out[o][s + i] += z[1] * p.dry; out[o + 1][s + i] += z[3] * p.dry
          out[o + 2][s + i] += z[1] * p.send; out[o + 3][s + i] += z[3] * p.send
        }
        if (!alive || now > p.end) { p.end = -1; dead = true; break }
      }
    }
    if (dead) this.phrases = this.phrases.filter(p => p.end >= 0)
  }
}
