/** 持续声：风、万旗、马蹄、火、地鸣、人海低语。每一种都由大量随机事件与缓慢游走的噪声构成，永不循环 */
import { clamp, Drift, mix, onePole, rng, smooth, Svf, TAU, type Rng } from './dsp.ts'

export const LAYERS = ['wind', 'flags', 'hoof', 'fire', 'rumble', 'crowd'] as const
export type Layer = (typeof LAYERS)[number]

const BLOCK = 32
const nl = new Float32Array(BLOCK), nr = new Float32Array(BLOCK)

/** 短促的颗粒：一声蹄、一次布响、一记火星、一片甲叶相碰 */
interface Grain { on: boolean; wait: number; age: number; rise: number; fall: number; env: number; gain: number; gl: number; gr: number; f: Svf; low: boolean; ring: number; phase: number; w: number; slide: number }

class Grains {
  private readonly pool: Grain[]
  private readonly r: Rng; private readonly sr: number
  live = 0
  constructor(size: number, r: Rng, sr: number) {
    this.r = r; this.sr = sr
    this.pool = Array.from({ length: size }, () => ({ on: false, wait: 0, age: 0, rise: 0, fall: 0, env: 0, gain: 0, gl: 0, gr: 0, f: new Svf(), low: false, ring: 0, phase: 0, w: 0, slide: 0 }))
  }
  /** freq 为噪声中心；tone 大于 0 时附加该频率的衰减正弦，ring 为其比重 */
  fire(gain: number, freq: number, q: number, rise: number, fall: number, pan: number, wait = 0, low = false, tone = 0, ring = 0, slide = 0): void {
    const g = this.pool.find(p => !p.on)
    if (!g) return
    g.on = true; g.wait = Math.round(wait * this.sr / BLOCK); g.age = 0; g.rise = Math.max(1, rise * this.sr); g.fall = Math.exp(-6.908 / (fall * this.sr)); g.env = 1
    g.gain = gain; g.gl = Math.cos((pan + 1) * Math.PI / 4); g.gr = Math.sin((pan + 1) * Math.PI / 4)
    g.f.set(freq, q, this.sr); g.f.s1 = g.f.s2 = 0; g.low = low; g.ring = ring; g.phase = 0; g.w = TAU * tone / this.sr; g.slide = slide
  }
  run(): void {
    const { r, pool } = this
    this.live = 0
    for (const g of pool) {
      if (!g.on) continue
      this.live++
      if (g.wait > 0) { g.wait--; continue }
      const f = g.f
      for (let i = 0; i < BLOCK; i++) {
        const up = g.age < g.rise ? g.age / g.rise : 1
        if (up === 1) g.env *= g.fall
        f.run(r() * 2 - 1)
        let y = (g.low ? f.lp : f.bp) * (1 - g.ring)
        if (g.ring > 0) { g.phase += g.w * (1 + g.slide * g.env); y += Math.sin(g.phase) * g.ring }
        y *= g.env * up * g.gain
        nl[i] += y * g.gl; nr[i] += y * g.gr
        g.age++
      }
      if (g.env < 0.0008 && g.age > g.rise) g.on = false
    }
  }
}

/** 粉红噪声（Kellet 近似） */
class Pink {
  private a = 0; private b = 0; private c = 0; private readonly r: Rng
  constructor(r: Rng) { this.r = r }
  next(): number {
    const w = this.r() * 2 - 1
    this.a = 0.99765 * this.a + w * 0.099046; this.b = 0.963 * this.b + w * 0.2965164; this.c = 0.57 * this.c + w * 1.0526913
    return (this.a + this.b + this.c + w * 0.1848) * 0.28
  }
}

abstract class Bed {
  /** 经平滑的强度 */
  level = 0
  protected readonly r: Rng; protected readonly sr: number; protected readonly dt: number
  /** 送往平原混响的比例 */
  abstract readonly send: number
  /** 强度上升与下降的时间常数 */
  protected rise = 0.25; protected fall = 0.7
  constructor(seed: number, sr: number) { this.r = rng(seed); this.sr = sr; this.dt = BLOCK / sr }
  /** 向 nl、nr 叠加一块；返回 false 表示已静默 */
  run(target: number): boolean {
    this.level += (target - this.level) * (1 - Math.exp(-this.dt / (target > this.level ? this.rise : this.fall)))
    if (target <= 0.0005 && this.level < 0.0006) { this.level = 0; return false }
    this.render(this.level)
    return true
  }
  protected abstract render(a: number): void
}

/** 高原的风：低沉的底、阵风的呼啸、偶尔擦过檐角的哨音 */
class Wind extends Bed {
  readonly send = 0.12
  private readonly pink = [new Pink(this.r), new Pink(this.r)]
  private readonly f = Array.from({ length: 6 }, () => new Svf())
  private readonly gust = new Drift(0.22, this.r); private readonly swirl = new Drift(0.9, this.r); private readonly side = new Drift(0.16, this.r); private readonly flutter = new Drift(5, this.r)
  private readonly whistle = new Drift(0.35, this.r); private readonly pitch = new Drift(0.5, this.r)
  private gl = 0; private gr = 0; private gw = 0
  protected render(a: number): void {
    const { f, dt, sr } = this, g = clamp(0.5 + 0.5 * this.gust.step(dt) + 0.22 * this.swirl.step(dt)), s = this.side.step(dt), fl = this.flutter.step(dt)
    const force = a * (0.35 + 0.65 * g), c = 170 + 620 * force * (0.6 + g)
    f[0].set(c * (1 + 0.15 * s), 0.75, sr); f[1].set(c * (1 - 0.15 * s), 0.75, sr); f[2].set(105, 0.7, sr); f[3].set(115, 0.7, sr)
    const wf = 610 + 260 * this.pitch.step(dt) + 220 * g
    f[4].set(wf, 14, sr); f[5].set(wf * 1.49, 16, sr)
    const gl = force * (1 + 0.45 * s) * (1 + 0.12 * fl), gr = force * (1 - 0.45 * s) * (1 - 0.12 * fl), gw = a * smooth(0.62, 1, g) * Math.max(0, this.whistle.step(dt) + 0.35) * 0.8
    for (let i = 0; i < BLOCK; i++) {
      const u = i / BLOCK, x = this.pink[0].next(), y = this.pink[1].next()
      f[0].run(x); f[1].run(y); f[2].run(x); f[3].run(y); f[4].run(x + y); f[5].run(x - y)
      const w = (f[4].bp + f[5].bp * 0.4) * mix(this.gw, gw, u)
      nl[i] += (f[0].bp * 0.8 + f[0].lp * 0.25 + f[2].lp * 0.7) * mix(this.gl, gl, u) + w * (0.7 + 0.3 * s)
      nr[i] += (f[1].bp * 0.8 + f[1].lp * 0.25 + f[3].lp * 0.7) * mix(this.gr, gr, u) + w * (0.7 - 0.3 * s)
    }
    this.gl = gl; this.gr = gr; this.gw = gw
  }
}

/**
 * 万旗：近处能分辨出一面面旗的抽响，远处连成一片，涨落像潮水漫过林梢。
 * 六个方位各有自己的起伏，翻动密集时更亮、更碎
 */
class Flags extends Bed {
  readonly send = 0.3
  protected override rise = 0.1; protected override fall = 0.55
  private readonly pink = Array.from({ length: 6 }, () => new Pink(this.r))
  private readonly f = Array.from({ length: 6 }, () => new Svf()); private readonly h = Array.from({ length: 6 }, () => new Svf())
  private readonly slow = Array.from({ length: 6 }, (_, i) => new Drift(0.35 + 0.09 * i, this.r)); private readonly fast = Array.from({ length: 6 }, (_, i) => new Drift(7 + 1.7 * i, this.r))
  private readonly surge = new Drift(0.55, this.r)
  private readonly g = new Float32Array(6)
  private readonly grains = new Grains(26, this.r, this.sr)
  protected render(a: number): void {
    const { r, dt, sr } = this, tide = 0.72 + 0.34 * this.surge.step(dt)
    // 单面旗的抽响
    if (r() < dt * (6 + 95 * a) * tide) {
      const near = r() ** 2.4, pan = r() * 2 - 1
      this.grains.fire(a * (0.08 + 0.55 * near) * (0.4 + 0.6 * r()), mix(420, 1500, r()) * (0.7 + 0.6 * near), 0.8, 0.003 + 0.006 * r(), 0.05 + 0.11 * r(), pan, 0, true)
      if (near > 0.45) this.grains.fire(a * near * 0.2, 2600 + 1400 * r(), 0.8, 0.002, 0.03 + 0.02 * r(), pan, 0.002)
    }
    for (let k = 0; k < 6; k++) {
      const s = 0.62 + 0.42 * this.slow[k].step(dt), q = 0.8 + 0.42 * this.fast[k].step(dt)
      const g = a ** 0.85 * tide * s * q * 0.6, bright = (0.55 + 0.6 * a) * (0.75 + 0.4 * s)
      const f = this.f[k], h = this.h[k], p = this.pink[k], pan = (k / 5) * 2 - 1, L = Math.cos((pan + 1) * Math.PI / 4), R = Math.sin((pan + 1) * Math.PI / 4)
      f.set((520 + 130 * k) * bright, 0.6, sr); h.set((2100 + 260 * k) * bright, 0.7, sr)
      const g0 = this.g[k], dg = (g - g0) / BLOCK
      for (let i = 0; i < BLOCK; i++) {
        const x = p.next()
        f.run(x); h.run(x)
        const y = (f.bp * 0.95 + h.bp * 0.5 * a) * (g0 + dg * i)
        nl[i] += y * L; nr[i] += y * R
      }
      this.g[k] = g
    }
    this.grains.run()
  }
}

interface Horse { period: number; next: number; pan: number; weight: number; beat: number }

/** 轻骑群奔：每匹马四蹄一腾空，步频各异，汇成滚雷 */
class Hoof extends Bed {
  readonly send = 0.22
  private readonly horses: Horse[] = Array.from({ length: 12 }, (_, i) => ({ period: 0.4 + 0.09 * this.r(), next: this.r() * 0.5, pan: this.r() * 1.8 - 0.9, weight: i < 2 ? 1.25 - i * 0.2 : 0.25 + 0.45 * this.r(), beat: 0 }))
  private readonly grains = new Grains(64, this.r, this.sr)
  private readonly pink = [new Pink(this.r), new Pink(this.r)]; private readonly f = [new Svf(), new Svf()]
  private readonly roll = new Drift(9, this.r); private readonly pass = new Drift(0.3, this.r)
  private g = 0
  protected render(a: number): void {
    const { r, dt, sr } = this, n = Math.ceil(a * this.horses.length)
    this.horses.forEach((h, i) => {
      h.next -= dt
      if (h.next > 0) return
      // 袭步的四个蹄点：后左、后右、前左、前右，最后一下最重
      const gap = [0.21, 0.13, 0.22, 0.44][h.beat], heavy = [0.75, 0.7, 0.85, 1][h.beat]
      h.next += h.period * gap * (0.94 + 0.12 * r()); h.beat = (h.beat + 1) % 4
      if (h.beat === 0) h.period = clamp(h.period * (0.985 + 0.03 * r()), 0.39, 0.5)
      if (i >= n) return
      const g = a ** 0.7 * h.weight * heavy * (0.7 + 0.6 * r()) * 0.75
      this.grains.fire(g, 210 + 90 * r(), 0.8, 0.002, 0.07 + 0.03 * r(), h.pan, 0, true, 78 + 34 * r(), 0.6, 0.7)
      this.grains.fire(g * 0.5, 620 + 700 * r(), 0.9, 0.0015, 0.03 + 0.025 * r(), h.pan, 0.001)
      if (r() < 0.05) this.grains.fire(g * 0.12, 4200 + 1800 * r(), 7, 0.001, 0.09, h.pan, 0.01)
    })
    const g = a ** 1.2 * (0.75 + 0.35 * this.roll.step(dt)) * (0.8 + 0.3 * this.pass.step(dt)) * 0.24
    this.f[0].set(150 + 60 * a, 0.7, sr); this.f[1].set(165 + 60 * a, 0.7, sr)
    for (let i = 0; i < BLOCK; i++) {
      const k = this.g + (g - this.g) * i / BLOCK
      this.f[0].run(this.pink[0].next()); this.f[1].run(this.pink[1].next()); nl[i] += this.f[0].lp * k; nr[i] += this.f[1].lp * k
    }
    this.g = g
    this.grains.run()
  }
}

/** 四鼎烈火：低沉的吼、不定的扑动、松脂的爆裂 */
class Fire extends Bed {
  readonly send = 0.08
  protected override rise = 0.4
  private readonly pink = [new Pink(this.r), new Pink(this.r)]
  private readonly f = Array.from({ length: 4 }, () => new Svf())
  private readonly lick = [new Drift(11, this.r), new Drift(8, this.r)]; private readonly breath = new Drift(1.6, this.r); private readonly gust = new Drift(0.4, this.r)
  private readonly grains = new Grains(20, this.r, this.sr)
  private gl = 0; private gr = 0
  protected render(a: number): void {
    const { f, dt, sr, r } = this, b = 0.8 + 0.28 * this.breath.step(dt) + 0.18 * this.gust.step(dt), l = this.lick[0].step(dt), m = this.lick[1].step(dt)
    f[0].set(230 * b + 90 * l * a, 0.65, sr); f[1].set(250 * b + 90 * m * a, 0.65, sr); f[2].set(900 + 300 * l, 0.6, sr); f[3].set(980 + 300 * m, 0.6, sr)
    const gl = a * b * (0.72 + 0.45 * l) * 0.6, gr = a * b * (0.72 + 0.45 * m) * 0.6
    for (let i = 0; i < BLOCK; i++) {
      const u = i / BLOCK, x = this.pink[0].next(), y = this.pink[1].next()
      f[0].run(x); f[1].run(y); f[2].run(x); f[3].run(y)
      nl[i] += (f[0].lp + f[2].bp * 0.42) * mix(this.gl, gl, u); nr[i] += (f[1].lp + f[3].bp * 0.42) * mix(this.gr, gr, u)
    }
    this.gl = gl; this.gr = gr
    if (r() < dt * (3 + 17 * a) * b) {
      const big = r() ** 5, pan = r() * 1.4 - 0.7
      this.grains.fire(a * (0.3 + 1.5 * big), mix(4800, 1100, big) * (0.7 + 0.6 * r()), 1.3, 0.0004, 0.01 + 0.04 * big + 0.01 * r(), pan)
      if (big > 0.3) for (let k = 0; k < 4; k++) this.grains.fire(a * 0.7 * r(), 2600 + 3000 * r(), 2, 0.0004, 0.008, pan, 0.02 + 0.12 * r())
    }
    this.grains.run()
  }
}

/**
 * 大地：贴着听觉下限的轰鸣，小扬声器上靠它的谐波被听到。
 * 0.3 以下是远处的震颤，往上夹着岩层断裂，0.7 以上有巨石接连坠落，塔崩即用此段
 */
class Rumble extends Bed {
  readonly send = 0.25
  protected override rise = 0.9; protected override fall = 1.4
  private readonly f = Array.from({ length: 4 }, () => new Svf())
  private readonly heave = new Drift(0.7, this.r); private readonly shake = [new Drift(13, this.r), new Drift(11, this.r)]; private readonly swell = new Drift(0.18, this.r)
  private readonly grains = new Grains(24, this.r, this.sr)
  private p = 0; private q = 0; private g = 0; private crack = 1.5; private stone = 0.4
  protected render(a: number): void {
    const { f, dt, sr, r } = this, h = 0.75 + 0.3 * this.heave.step(dt) + 0.2 * this.swell.step(dt), s0 = this.shake[0].step(dt), s1 = this.shake[1].step(dt)
    f[0].set(58 + 22 * h, 1.1, sr); f[1].set(62 + 22 * h, 1.1, sr); f[2].set(135, 0.8, sr); f[3].set(148, 0.8, sr)
    // 塔崩时持续的轰鸣退后一步，把位置让给一块块坠石
    const fall = smooth(0.68, 1, a), g = a * h * (1 - 0.45 * fall), wp = TAU * (34 + 5 * a) / sr, wq = TAU * (36.3 + 5.4 * a) / sr
    for (let i = 0; i < BLOCK; i++) {
      const k = this.g + (g - this.g) * i / BLOCK, x = (r() * 2 - 1) * 2.4, y = (r() * 2 - 1) * 2.4
      f[0].run(x); f[1].run(y); f[2].run(x); f[3].run(y)
      this.p += wp; this.q += wq
      const drone = (Math.sin(this.p) + Math.sin(this.q)) * 0.17
      // 轻度饱和，生出一百赫兹以上的谐波
      nl[i] += Math.tanh((f[0].lp * 2.2 * (1 + 0.5 * s0) + f[2].bp * 0.7 + drone) * k * 1.6) * 0.75
      nr[i] += Math.tanh((f[1].lp * 2.2 * (1 + 0.5 * s1) + f[3].bp * 0.7 + drone) * k * 1.6) * 0.75
    }
    this.g = g
    if (this.p > TAU * 64) { this.p -= TAU * 64 } if (this.q > TAU * 64) { this.q -= TAU * 64 }
    this.crack -= dt * a
    if (this.crack < 0) {
      this.crack = 0.5 + 2.6 * r()
      const pan = r() * 1.6 - 0.8, big = 0.4 + 0.6 * r(), n = 3 + Math.floor(r() * 6)
      this.grains.fire(a * big * 1.1, 260, 0.7, 0.004, 0.5 + 0.5 * r(), pan, 0, true, 44 + 20 * r(), 0.55, 0.8)
      for (let k = 0; k < n; k++) this.grains.fire(a * big * (0.3 + 0.7 * r()), 300 + 1300 * r() ** 2, 0.9, 0.001, 0.04 + 0.12 * r(), clamp(pan + r() * 0.5 - 0.25, -1, 1), 0.02 + 0.4 * r() ** 1.5, true)
    }
    if (fall > 0) this.stone -= dt * (0.3 + fall)
    if (this.stone < 0) { // 巨石坠地：沉闷的一砸，石面相碰，碎块四散
      this.stone = 0.25 + 1.1 * r()
      const pan = r() * 1.7 - 0.85, big = fall * (0.35 + 0.65 * r() ** 1.5)
      this.grains.fire(big * 1.9, 210, 0.7, 0.002, 0.45 + 0.35 * r(), pan, 0, true, 52 + 26 * r(), 0.6, 0.9)
      this.grains.fire(big * 1.5, 520 + 500 * r(), 1.8, 0.0008, 0.07 + 0.06 * r(), pan)
      this.grains.fire(big * 1, 1300 + 900 * r(), 0.6, 0.03, 0.6 + 0.5 * r(), pan, 0.02)
      for (let k = 0; k < 5; k++) this.grains.fire(big * 1.5 * r(), 700 + 1900 * r(), 2.4, 0.0006, 0.02 + 0.05 * r(), clamp(pan + r() * 0.8 - 0.4, -1, 1), 0.06 + 0.7 * r() ** 1.4)
    }
    this.grains.run()
  }
}

/** 一名低语的士兵：双共振峰的浊噪混合，字与字之间有停顿 */
interface Murmur { phase: number; inc: number; f1: Svf; f2: Svf; left: number; amp: number; goal: number; gl: number; gr: number; a: number; b: number; ta: number; tb: number; lp: number }

/** 人海：听不清词句的低语、甲叶轻碰、脚步挪动 */
class Crowd extends Bed {
  readonly send = 0.4
  protected override rise = 0.8; protected override fall = 1.2
  private readonly men: Murmur[] = Array.from({ length: 18 }, () => {
    const p = this.r() * Math.PI / 2
    return { phase: this.r(), inc: (88 + 62 * this.r()) / this.sr, f1: new Svf(), f2: new Svf(), left: this.r(), amp: 0, goal: 0, gl: Math.cos(p), gr: Math.sin(p), a: 450, b: 1200, ta: 450, tb: 1200, lp: 0 }
  })
  private readonly pink = [new Pink(this.r), new Pink(this.r)]; private readonly f = [new Svf(), new Svf()]
  private readonly mood = new Drift(0.25, this.r); private readonly talk = new Drift(3.1, this.r)
  private readonly grains = new Grains(24, this.r, this.sr)
  protected render(a: number): void {
    const { r, dt, sr } = this, mood = 0.8 + 0.3 * this.mood.step(dt), k = onePole(900, sr)
    for (const m of this.men) {
      m.left -= dt
      if (m.left < 0) {
        const pause = r() < 0.22
        m.left = pause ? 0.3 + 1.1 * r() : 0.09 + 0.15 * r(); m.goal = pause ? 0 : 0.45 + 0.55 * r()
        m.ta = 300 + 420 * r(); m.tb = 800 + 1300 * r() ** 1.3; m.inc = clamp(m.inc * (0.93 + 0.14 * r()), 80 / sr, 165 / sr)
      }
      m.a += (m.ta - m.a) * 0.018; m.b += (m.tb - m.b) * 0.018
      m.f1.set(m.a, 5, sr); m.f2.set(m.b, 7, sr)
      const goal = m.goal * mood * a, d = (goal - m.amp) * 0.02 / BLOCK
      for (let i = 0; i < BLOCK; i++) {
        m.phase += m.inc; if (m.phase >= 1) m.phase -= 1
        m.lp += k * ((m.phase * 2 - 1) + (r() - 0.5) * 0.9 - m.lp)
        m.f1.run(m.lp); m.f2.run(m.lp); m.amp += d
        const y = (m.f1.bp + m.f2.bp * 0.7) * m.amp * 0.3
        nl[i] += y * m.gl; nr[i] += y * m.gr
      }
    }
    const t = this.talk.step(dt), g = a * mood * 0.16
    this.f[0].set(430 + 90 * t, 0.7, sr); this.f[1].set(470 - 90 * t, 0.7, sr)
    for (let i = 0; i < BLOCK; i++) { this.f[0].run(this.pink[0].next()); this.f[1].run(this.pink[1].next()); nl[i] += this.f[0].bp * g; nr[i] += this.f[1].bp * g }
    if (r() < dt * (2 + 9 * a)) { // 甲叶
      const pan = r() * 2 - 1, n = 1 + Math.floor(r() * 4), base = 2300 + 2600 * r()
      for (let i = 0; i < n; i++) this.grains.fire(a * (0.03 + 0.09 * r() ** 2), base * (0.8 + 0.5 * r()), 6, 0.0008, 0.025 + 0.05 * r(), pan, i * (0.02 + 0.04 * r()))
    }
    if (r() < dt * (1 + 5 * a)) this.grains.fire(a * (0.08 + 0.14 * r()), 300 + 500 * r(), 0.8, 0.012, 0.09 + 0.08 * r(), r() * 2 - 1, 0, true) // 脚步
    this.grains.run()
  }
}

/** 各层在强度为 1 时的响度校准 */
const TRIM: Record<Layer, number> = { wind: 0.5, flags: 0.68, hoof: 0.75, fire: 0.85, rumble: 0.8, crowd: 0.7 }

export class Ambience {
  readonly target: Record<Layer, number> = { wind: 0, flags: 0, hoof: 0, fire: 0, rumble: 0, crowd: 0 }
  private readonly beds: [Layer, Bed][]
  constructor(sr: number, seed = 7) {
    const make = { wind: Wind, flags: Flags, hoof: Hoof, fire: Fire, rumble: Rumble, crowd: Crowd }
    this.beds = LAYERS.map((k, i) => [k, new make[k](seed + i * 101, sr)])
  }
  /** 叠加到 out：近声左右、远声左右。n 为 32 的倍数 */
  process(out: readonly Float32Array[], n: number): void {
    for (const [name, bed] of this.beds) {
      if (this.target[name] <= 0 && bed.level === 0) continue
      for (let s = 0; s < n; s += BLOCK) {
        nl.fill(0); nr.fill(0)
        if (!bed.run(this.target[name])) break
        const g = TRIM[name], w = g * bed.send
        for (let i = 0; i < BLOCK; i++) {
          out[0][s + i] += nl[i] * g; out[1][s + i] += nr[i] * g
          out[2][s + i] += nl[i] * w; out[3][s + i] += nr[i] * w
        }
      }
    }
  }
}
