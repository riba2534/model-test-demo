import { clamp, lerp, mod } from './math.ts'
import type { TrackDef } from './tracks.ts'

export interface Frame {
  x: number; y: number; z: number
  /** 切线（行进方向） */
  tx: number; ty: number; tz: number
  /** 路面右方向（含横坡） */
  rx: number; ry: number; rz: number
  /** 路面法线 */
  ux: number; uy: number; uz: number
  half: number
  /** 有符号平面曲率，正值向右弯 */
  curv: number
}

export const newFrame = (): Frame => ({
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, half: 9, curv: 0,
})

export interface Projection { s: number; t: number; ground: number }

const MAX_BANK = 0.3
/** 跃台的助跑坡长与台沿后的落差段长（米） */
export const RAMP_UP = 34
const RAMP_DOWN = 12

/** 由 B 样条生成的闭合赛道。所有数组按弧长等距采样，间距 ds 约 1 米。 */
export class Track {
  readonly def: TrackDef
  readonly n: number
  readonly ds: number
  readonly length: number
  readonly px: Float32Array; readonly py: Float32Array; readonly pz: Float32Array
  readonly tx: Float32Array; readonly ty: Float32Array; readonly tz: Float32Array
  readonly rx: Float32Array; readonly ry: Float32Array; readonly rz: Float32Array
  readonly ux: Float32Array; readonly uy: Float32Array; readonly uz: Float32Array
  readonly half: Float32Array
  readonly curv: Float32Array
  /** 赛车线：相对中心线的横向偏移 */
  readonly line: Float32Array
  /** 赛车线曲率 */
  readonly lineCurv: Float32Array

  constructor(def: TrackDef) {
    this.def = def
    const P = def.points
    const m = P.length
    const fine = m * 200
    const raw = new Float64Array((fine + 1) * 4)
    for (let i = 0; i <= fine; i++) {
      const g = (i / fine) * m
      const k = Math.floor(g)
      const f = g - k
      const w0 = (1 - f) ** 3 / 6
      const w1 = (3 * f ** 3 - 6 * f * f + 4) / 6
      const w2 = (-3 * f ** 3 + 3 * f * f + 3 * f + 1) / 6
      const w3 = f ** 3 / 6
      const a = P[mod(k - 1, m)], b = P[mod(k, m)], c = P[mod(k + 1, m)], d = P[mod(k + 2, m)]
      for (let j = 0; j < 4; j++) raw[i * 4 + j] = a[j] * w0 + b[j] * w1 + c[j] * w2 + d[j] * w3
    }
    const cum = new Float64Array(fine + 1)
    for (let i = 1; i <= fine; i++) {
      cum[i] = cum[i - 1] + Math.hypot(
        raw[i * 4] - raw[i * 4 - 4], raw[i * 4 + 1] - raw[i * 4 - 3], raw[i * 4 + 2] - raw[i * 4 - 2])
    }
    this.length = cum[fine]
    const n = (this.n = Math.round(this.length))
    this.ds = this.length / n
    const arr = () => new Float32Array(n)
    this.px = arr(); this.py = arr(); this.pz = arr()
    this.tx = arr(); this.ty = arr(); this.tz = arr()
    this.rx = arr(); this.ry = arr(); this.rz = arr()
    this.ux = arr(); this.uy = arr(); this.uz = arr()
    this.half = arr(); this.curv = arr(); this.line = arr(); this.lineCurv = arr()

    for (let i = 0, j = 0; i < n; i++) {
      const s = i * this.ds
      while (cum[j + 1] < s) j++
      const f = (s - cum[j]) / (cum[j + 1] - cum[j])
      const at = (c: number) => lerp(raw[j * 4 + c], raw[j * 4 + 4 + c], f)
      this.px[i] = at(0); this.py[i] = at(1); this.pz[i] = at(2); this.half[i] = at(3) / 2
    }
    for (const j of def.jumps ?? []) for (let i = 0; i < n; i++) {
      const d = this.delta(j.u * this.length, i * this.ds)
      if (d > -RAMP_UP && d <= 0) this.py[i] += j.rise * (1 + d / RAMP_UP) ** 2
      else if (d > 0 && d < RAMP_DOWN) { const q = 1 - d / RAMP_DOWN; this.py[i] += j.rise * q * q * (3 - 2 * q) }
    }
    for (let i = 0; i < n; i++) {
      const a = mod(i - 1, n), b = (i + 1) % n
      const dx = this.px[b] - this.px[a], dy = this.py[b] - this.py[a], dz = this.pz[b] - this.pz[a]
      const l = Math.hypot(dx, dy, dz)
      this.tx[i] = dx / l; this.ty[i] = dy / l; this.tz[i] = dz / l
    }
    this.measureCurvature(this.px, this.pz, this.curv, 4)
    const bank = arr()
    for (let i = 0; i < n; i++) bank[i] = clamp(this.curv[i] * 13, -MAX_BANK, MAX_BANK)
    smoothLoop(bank, 18, 3)
    for (let i = 0; i < n; i++) {
      const tx = this.tx[i], ty = this.ty[i], tz = this.tz[i]
      const h = Math.hypot(tx, tz)
      // 水平右方向 = 切线 × 世界上方向
      const hx = -tz / h, hz = tx / h
      const c = Math.cos(bank[i]), s = Math.sin(bank[i])
      // 路面法线 = 右 × 切线
      const vx = -hz * ty, vy = hz * tx - hx * tz, vz = hx * ty
      // 向右弯时右侧更低
      this.rx[i] = hx * c - vx * s; this.ry[i] = -vy * s; this.rz[i] = hz * c - vz * s
      this.ux[i] = vx * c + hx * s; this.uy[i] = vy * c; this.uz[i] = vz * c + hz * s
    }
    this.solveLine()
  }

  /** 每个采样点附近最高的路面高度（含上层匝道），前后抹平，供低空车流避让。reach 为水平范围（米） */
  roof(reach: number) {
    const { n } = this, top = new Float32Array(n), out = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      top[i] = this.py[i]
      for (let j = 0; j < n; j += 3) if (this.py[j] > top[i] && Math.hypot(this.px[j] - this.px[i], this.pz[j] - this.pz[i]) < reach) top[i] = this.py[j]
    }
    for (let i = 0; i < n; i++) { let m = 0; for (let k = -40; k <= 40; k += 2) m = Math.max(m, top[mod(i + k, n)]); out[i] = m }
    smoothLoop(out, 18, 2)
    return out
  }

  /** 立在 u 处、圆心高出路面 lift 米、半径 r 的竖环，会不会压到别的路段的行车空间 */
  ringBlocked(u: number, r: number, lift: number) {
    const c = Math.round(u * this.n) % this.n, h = Math.hypot(this.tx[c], this.tz[c])
    for (let i = 0; i < this.n; i++) {
      const dx = this.px[i] - this.px[c], dz = this.pz[i] - this.pz[c]
      if (Math.abs(this.delta(c * this.ds, i * this.ds)) < 60 || Math.abs(dx * this.tx[c] + dz * this.tz[c]) / h > this.half[i] + 3) continue
      const x = (dx * this.tz[c] - dz * this.tx[c]) / h, y = this.py[i] - this.py[c] - lift, w = this.half[i] + 1
      for (let a = -w; a <= w; a += 1.5) for (let b = 0; b <= 6; b += 1.5) if (Math.abs(Math.hypot(x + a, y + b) - r) < 3.2) return true
    }
    return false
  }

  private measureCurvature(x: ArrayLike<number>, z: ArrayLike<number>, out: Float32Array, k: number) {
    const n = this.n
    for (let i = 0; i < n; i++) {
      const a = mod(i - k, n), b = (i + k) % n
      const ax = x[i] - x[a], az = z[i] - z[a], bx = x[b] - x[i], bz = z[b] - z[i]
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz)
      // 右方向 = (-tz, tx)
      out[i] = (2 * (bx * -az + bz * ax)) / (la * lb * (la + lb))
    }
    smoothLoop(out, 5, 2)
  }

  /** 弹性带松弛：让路线尽量拉直，得到外-内-外的赛车线 */
  private solveLine() {
    const step = 6
    const m = Math.floor(this.n / step)
    const o = new Float64Array(m)
    const idx = Array.from({ length: m }, (_, i) => Math.round((i * this.n) / m) % this.n)
    for (let it = 0; it < 1400; it++) {
      for (let i = 0; i < m; i++) {
        const a = idx[(i + m - 1) % m], b = idx[(i + 1) % m], c = idx[i]
        const oa = o[(i + m - 1) % m], ob = o[(i + 1) % m]
        const mx = (this.px[a] + this.rx[a] * oa + this.px[b] + this.rx[b] * ob) / 2 - this.px[c] - this.rx[c] * o[i]
        const mz = (this.pz[a] + this.rz[a] * oa + this.pz[b] + this.rz[b] * ob) / 2 - this.pz[c] - this.rz[c] * o[i]
        const lim = this.half[c] - 4.2
        o[i] = clamp(o[i] + 0.8 * (mx * this.rx[c] + mz * this.rz[c]), -lim, lim)
      }
    }
    for (let i = 0; i < this.n; i++) {
      const g = (i * m) / this.n
      const k = Math.floor(g) % m
      this.line[i] = lerp(o[k], o[(k + 1) % m], g - Math.floor(g))
    }
    smoothLoop(this.line, 8, 2)
    const x = new Float64Array(this.n), z = new Float64Array(this.n)
    for (let i = 0; i < this.n; i++) {
      x[i] = this.px[i] + this.rx[i] * this.line[i]
      z[i] = this.pz[i] + this.rz[i] * this.line[i]
    }
    this.measureCurvature(x, z, this.lineCurv, 6)
  }

  wrap(s: number) { return mod(s, this.length) }

  /** 环上两点的有符号最短距离 b - a */
  delta(a: number, b: number) {
    const d = mod(b - a, this.length)
    return d > this.length / 2 ? d - this.length : d
  }

  at(arr: Float32Array, s: number) {
    const g = mod(s, this.length) / this.ds
    const i = Math.floor(g) % this.n
    return lerp(arr[i], arr[(i + 1) % this.n], g - Math.floor(g))
  }

  frame(s: number, o: Frame): Frame {
    const g = mod(s, this.length) / this.ds
    const i = Math.floor(g) % this.n, j = (i + 1) % this.n, f = g - Math.floor(g)
    o.x = lerp(this.px[i], this.px[j], f); o.y = lerp(this.py[i], this.py[j], f); o.z = lerp(this.pz[i], this.pz[j], f)
    o.tx = lerp(this.tx[i], this.tx[j], f); o.ty = lerp(this.ty[i], this.ty[j], f); o.tz = lerp(this.tz[i], this.tz[j], f)
    o.rx = lerp(this.rx[i], this.rx[j], f); o.ry = lerp(this.ry[i], this.ry[j], f); o.rz = lerp(this.rz[i], this.rz[j], f)
    o.ux = lerp(this.ux[i], this.ux[j], f); o.uy = lerp(this.uy[i], this.uy[j], f); o.uz = lerp(this.uz[i], this.uz[j], f)
    o.half = lerp(this.half[i], this.half[j], f); o.curv = lerp(this.curv[i], this.curv[j], f)
    return o
  }

  /**
   * 把世界坐标投影到赛道坐标。只在 hint 附近搜索，所以上下交叠的路段不会串线。
   * t 为横向偏移（右正），ground 为该处路面高度。
   */
  project(x: number, z: number, hint: number, out: Projection): Projection {
    const n = this.n
    let i = Math.round(mod(hint, this.length) / this.ds) % n
    const d2 = (k: number) => (this.px[k] - x) ** 2 + (this.pz[k] - z) ** 2
    let best = d2(i)
    for (let guard = 0; guard < 60; guard++) {
      const a = (i + 1) % n, b = (i + n - 1) % n
      const da = d2(a), db = d2(b)
      if (da < best && da <= db) { i = a; best = da } else if (db < best) { i = b; best = db } else break
    }
    const h = Math.hypot(this.tx[i], this.tz[i])
    const along = ((x - this.px[i]) * this.tx[i] + (z - this.pz[i]) * this.tz[i]) / h
    // 弯道内侧弧长会缩短，用曲率修正沿线位移
    const rxh = -this.tz[i] / h, rzh = this.tx[i] / h
    const lat = (x - this.px[i]) * rxh + (z - this.pz[i]) * rzh
    const shift = clamp(along / Math.max(0.35, 1 - lat * this.curv[i]) / h, -this.ds, this.ds)
    out.s = mod(i * this.ds + shift, this.length)
    const f = this.frame(out.s, scratch)
    const rh = Math.hypot(f.rx, f.rz)
    out.t = ((x - f.x) * f.rx + (z - f.z) * f.rz) / (rh * rh)
    out.ground = f.y + f.ry * out.t
    return out
  }

  inTunnel(s: number) {
    const u = mod(s, this.length) / this.length
    return this.def.tunnels.some(([a, b]) => u >= a && u <= b)
  }
}

const scratch = newFrame()

/** 环形数组的多次滑动平均 */
export function smoothLoop(a: Float32Array, radius: number, passes: number) {
  const n = a.length
  for (let p = 0; p < passes; p++) {
    const src = Float32Array.from(a)
    let sum = 0
    for (let k = -radius; k <= radius; k++) sum += src[mod(k, n)]
    for (let i = 0; i < n; i++) {
      a[i] = sum / (radius * 2 + 1)
      sum += src[(i + radius + 1) % n] - src[mod(i - radius, n)]
    }
  }
}

