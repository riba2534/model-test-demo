/** 几何构建器：所有构件写进少数几个大网格。顶点带材质编号、遮蔽、随机数与活动部件编号，塔身另带石块中心 */
import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three'

/** 塔身石块中心的量化范围（米） */
export const BLK_RANGE = 420

export type V3 = [number, number, number]
type M = Float64Array

const IDENT = () => new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])

export class Geo {
  n = 0
  ni = 0
  /** 当前材质编号、遮蔽、随机数、活动部件 */
  mat = 0
  ao = 1
  seed = 0
  part = 0
  /** 按局部坐标给出附加遮蔽 */
  shade: ((x: number, y: number, z: number) => number) | null = null
  private pos: Float32Array
  private nor: Int8Array
  private uv: Float32Array
  private key: Uint8Array
  private blk: Int16Array | null
  private idx: Uint32Array
  private m: M = IDENT()
  private stack: M[] = []
  private b0 = 0
  private b1 = 0
  private b2 = 0
  private b3 = 0

  constructor(cap = 60000, blocks = false) {
    this.pos = new Float32Array(cap * 3)
    this.nor = new Int8Array(cap * 4)
    this.uv = new Float32Array(cap * 2)
    this.key = new Uint8Array(cap * 4)
    this.blk = blocks ? new Int16Array(cap * 4) : null
    this.idx = new Uint32Array(cap * 3)
  }

  private grow(): void {
    const g = <A extends Float32Array | Int8Array | Uint8Array | Int16Array>(a: A): A => {
      const b = new (a.constructor as new (n: number) => A)(Math.ceil(a.length * 1.7 / 12) * 12)
      b.set(a as never)
      return b
    }
    this.pos = g(this.pos); this.nor = g(this.nor)
    this.uv = g(this.uv); this.key = g(this.key)
    if (this.blk) this.blk = g(this.blk)
  }

  // —— 变换栈 ——
  push(): this { this.stack.push(this.m.slice()); return this }
  pop(): this { this.m = this.stack.pop()!; return this }
  reset(): this { this.m = IDENT(); return this }
  private mul(a: ArrayLike<number>): this {
    const m = this.m, r = new Float64Array(12)
    for (let c = 0; c < 4; c++) for (let i = 0; i < 3; i++) {
      r[c * 3 + i] = m[i] * a[c * 3] + m[3 + i] * a[c * 3 + 1] + m[6 + i] * a[c * 3 + 2] + (c === 3 ? m[9 + i] : 0)
    }
    this.m = r
    return this
  }
  move(x: number, y: number, z: number): this { return this.mul([1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z]) }
  scale(x: number, y = x, z = x): this { return this.mul([x, 0, 0, 0, y, 0, 0, 0, z, 0, 0, 0]) }
  rotX(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.mul([1, 0, 0, 0, c, s, 0, -s, c, 0, 0, 0]) }
  rotY(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, 0, -s, 0, 1, 0, s, 0, c, 0, 0, 0]) }
  rotZ(a: number): this { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, s, 0, -s, c, 0, 0, 0, 1, 0, 0, 0]) }
  /** 把局部 +y 转到给定方向并移动到起点 */
  aim(from: V3, to: V3): number {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], L = Math.hypot(d[0], d[1], d[2]) || 1
    const y = [d[0] / L, d[1] / L, d[2] / L]
    const r = Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
    let x = [r[1] * y[2] - r[2] * y[1], r[2] * y[0] - r[0] * y[2], r[0] * y[1] - r[1] * y[0]]
    const l = Math.hypot(x[0], x[1], x[2]); x = [x[0] / l, x[1] / l, x[2] / l]
    const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
    this.mul([...x, ...y, ...z, ...from])
    return L
  }
  /** 局部点变换到网格坐标 */
  at(x: number, y: number, z: number): V3 {
    const m = this.m
    return [m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]]
  }
  use(mat: number, seed = this.seed): this { this.mat = mat; this.seed = seed; return this }
  /** 其后的顶点不参与崩解 */
  still(seed: number): void { this.b0 = this.b2 = 0; this.b1 = -32767; this.b3 = seed * 32767; this.seed = seed }
  /** 其后的顶点同属一块石头，给出中心（局部坐标）与随机数 */
  block(x: number, y: number, z: number, seed: number): void {
    const m = this.m, k = 32767 / BLK_RANGE
    this.b0 = (m[0] * x + m[3] * y + m[6] * z + m[9]) * k
    this.b1 = (m[1] * x + m[4] * y + m[7] * z + m[10]) * k
    this.b2 = (m[2] * x + m[5] * y + m[8] * z + m[11]) * k
    this.b3 = seed * 32767
    this.seed = seed
  }

  // —— 顶点与面 ——
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, ao = 1): number {
    const i = this.n++
    if (i * 3 + 3 > this.pos.length) this.grow()
    const m = this.m, p = this.pos, q = this.nor, k = this.key
    p[i * 3] = m[0] * x + m[3] * y + m[6] * z + m[9]
    p[i * 3 + 1] = m[1] * x + m[4] * y + m[7] * z + m[10]
    p[i * 3 + 2] = m[2] * x + m[5] * y + m[8] * z + m[11]
    const a = m[0] * nx + m[3] * ny + m[6] * nz, b = m[1] * nx + m[4] * ny + m[7] * nz, c = m[2] * nx + m[5] * ny + m[8] * nz
    const d = Math.sqrt(a * a + b * b + c * c), l = 127 / (d || 1)
    // 极点等退化处法线为零，归一化会得到 NaN，改用向上的法线
    q[i * 4] = a * l; q[i * 4 + 1] = d > 1e-9 ? b * l : 127; q[i * 4 + 2] = c * l
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = w
    let o = ao * this.ao
    if (this.shade) o *= this.shade(x, y, z)
    k[i * 4] = this.mat; k[i * 4 + 1] = o <= 0 ? 0 : o >= 1 ? 255 : o * 255; k[i * 4 + 2] = this.seed * 255; k[i * 4 + 3] = this.part
    if (this.blk) { const g = this.blk; g[i * 4] = this.b0; g[i * 4 + 1] = this.b1; g[i * 4 + 2] = this.b2; g[i * 4 + 3] = this.b3 }
    return i
  }
  tri(a: number, b: number, c: number): void {
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(Math.ceil(this.idx.length * 1.7 / 3) * 3); n.set(this.idx); this.idx = n }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c
  }
  quad(a: number, b: number, c: number, d: number): void { this.tri(a, b, c); this.tri(a, c, d) }

  /** 平面四边形，逆时针给出四角，法线自动求出 */
  face(p: ArrayLike<number>, uv: ArrayLike<number>, a0 = 1, a1 = a0, a2 = a1, a3 = a0): void {
    const ax = p[6] - p[0], ay = p[7] - p[1], az = p[8] - p[2], bx = p[9] - p[3], by = p[10] - p[4], bz = p[11] - p[5]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const i = this.v(p[0], p[1], p[2], nx, ny, nz, uv[0], uv[1], a0)
    this.v(p[3], p[4], p[5], nx, ny, nz, uv[2], uv[3], a1)
    this.v(p[6], p[7], p[8], nx, ny, nz, uv[4], uv[5], a2)
    this.v(p[9], p[10], p[11], nx, ny, nz, uv[6], uv[7], a3)
    this.quad(i, i + 1, i + 2, i + 3)
  }

  /** 六面体，八角按 x、y、z 三位编号；bevel 为倒角宽度。skip 按位略去 -x +x -y +y -z +z 面 */
  rock(c: ArrayLike<number>, bevel = 0, skip = 0, edgeAo = 1): void {
    const F = ROCK_FACES
    const ins = ROCK_TMP, nn = ROCK_N
    for (let f = 0; f < 6; f++) {
      const q = F[f]
      const a = q[0] * 3, b = q[1] * 3, d = q[2] * 3, e = q[3] * 3
      const ax = c[d] - c[a], ay = c[d + 1] - c[a + 1], az = c[d + 2] - c[a + 2], bx = c[e] - c[b], by = c[e + 1] - c[b + 1], bz = c[e + 2] - c[b + 2]
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      nx /= l; ny /= l; nz /= l
      nn[f * 3] = nx; nn[f * 3 + 1] = ny; nn[f * 3 + 2] = nz
      for (let i = 0; i < 4; i++) {
        const o = q[i] * 3, p = q[(i + 3) & 3] * 3, r = q[(i + 1) & 3] * 3, w = (f * 8 + q[i]) * 3
        for (let k = 0; k < 3; k++) ins[w + k] = c[o + k]
        if (bevel) for (const s of [p, r]) {
          const x = c[s] - c[o], y = c[s + 1] - c[o + 1], z = c[s + 2] - c[o + 2], t = bevel / Math.max(Math.sqrt(x * x + y * y + z * z), bevel * 2.5)
          ins[w] += x * t; ins[w + 1] += y * t; ins[w + 2] += z * t
        }
      }
      if (skip & (1 << f)) continue
      const ua = f < 2 ? 2 : 0, va = f === 2 || f === 3 ? 2 : 1
      let base = 0
      for (let i = 0; i < 4; i++) {
        const w = (f * 8 + q[i]) * 3
        const id = this.v(ins[w], ins[w + 1], ins[w + 2], nx, ny, nz, ins[w + ua], ins[w + va])
        if (!i) base = id
      }
      this.quad(base, base + 1, base + 2, base + 3)
    }
    if (!bevel) return
    for (const [p, q, f, g] of ROCK_EDGES) {
      if (skip & ((1 << f) | (1 << g))) continue
      const nx = nn[f * 3] + nn[g * 3], ny = nn[f * 3 + 1] + nn[g * 3 + 1], nz = nn[f * 3 + 2] + nn[g * 3 + 2]
      const a = (f * 8 + p) * 3, b = (f * 8 + q) * 3, d = (g * 8 + q) * 3, e = (g * 8 + p) * 3
      const i = this.v(ins[a], ins[a + 1], ins[a + 2], nx, ny, nz, ins[a], ins[a + 1], edgeAo)
      this.v(ins[b], ins[b + 1], ins[b + 2], nx, ny, nz, ins[b], ins[b + 1], edgeAo)
      this.v(ins[d], ins[d + 1], ins[d + 2], nx, ny, nz, ins[d], ins[d + 1], edgeAo)
      this.v(ins[e], ins[e + 1], ins[e + 2], nx, ny, nz, ins[e], ins[e + 1], edgeAo)
      // 按法线决定绕向
      const ux = ins[d] - ins[a], uy = ins[d + 1] - ins[a + 1], uz = ins[d + 2] - ins[a + 2], vx = ins[e] - ins[b], vy = ins[e + 1] - ins[b + 1], vz = ins[e + 2] - ins[b + 2]
      const s = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz
      if (s > 0) this.quad(i, i + 1, i + 2, i + 3); else this.quad(i, i + 3, i + 2, i + 1)
    }
    for (let k = 0; k < 8; k++) {
      const f = k & 1 ? 1 : 0, g = k & 2 ? 3 : 2, h = k & 4 ? 5 : 4
      if (skip & (1 << f) || skip & (1 << g) || skip & (1 << h)) continue
      const nx = nn[f * 3] + nn[g * 3] + nn[h * 3], ny = nn[f * 3 + 1] + nn[g * 3 + 1] + nn[h * 3 + 1], nz = nn[f * 3 + 2] + nn[g * 3 + 2] + nn[h * 3 + 2]
      const a = (f * 8 + k) * 3, b = (g * 8 + k) * 3, d = (h * 8 + k) * 3
      const i = this.v(ins[a], ins[a + 1], ins[a + 2], nx, ny, nz, ins[a], ins[a + 1], edgeAo)
      this.v(ins[b], ins[b + 1], ins[b + 2], nx, ny, nz, ins[b], ins[b + 1], edgeAo)
      this.v(ins[d], ins[d + 1], ins[d + 2], nx, ny, nz, ins[d], ins[d + 1], edgeAo)
      if (((k & 1) + ((k >> 1) & 1) + ((k >> 2) & 1)) & 1) this.tri(i, i + 1, i + 2); else this.tri(i, i + 2, i + 1)
    }
  }

  /** 贴在 z = 0 面上的条石：外露面朝 +z，四边倒角，侧面向里伸到 zb。uv 取局部 xy */
  slab(x0: number, x1: number, y0: number, y1: number, zb: number, zf: number, b: number, dark = 0.3): void {
    const z = zf - b, X0 = x0 + b, X1 = x1 - b, Y0 = y0 + b, Y1 = y1 - b
    const i = this.v(X0, Y0, zf, 0, 0, 1, X0, Y0)
    this.v(X1, Y0, zf, 0, 0, 1, X1, Y0); this.v(X1, Y1, zf, 0, 0, 1, X1, Y1); this.v(X0, Y1, zf, 0, 0, 1, X0, Y1)
    this.quad(i, i + 1, i + 2, i + 3)
    const e = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, nx: number, ny: number) => {
      if (b > 0) {
        const j = this.v(ax, ay, z, nx, ny, 1, ax, ay, dark)
        this.v(bx, by, z, nx, ny, 1, bx, by, dark); this.v(cx, cy, zf, nx, ny, 1, cx, cy); this.v(dx, dy, zf, nx, ny, 1, dx, dy)
        this.quad(j, j + 1, j + 2, j + 3)
      }
      const u = nx ? ay : ax, w = nx ? by : bx
      const k = this.v(ax, ay, zb, nx, ny, 0, u, zb, dark)
      this.v(bx, by, zb, nx, ny, 0, w, zb, dark); this.v(bx, by, z, nx, ny, 0, w, z, dark); this.v(ax, ay, z, nx, ny, 0, u, z, dark)
      this.quad(k, k + 1, k + 2, k + 3)
    }
    e(x0, y0, x1, y0, X1, Y0, X0, Y0, 0, -1)
    e(x1, y0, x1, y1, X1, Y1, X1, Y0, 1, 0)
    e(x1, y1, x0, y1, X0, Y1, X1, Y1, 0, 1)
    e(x0, y1, x0, y0, X0, Y0, X0, Y1, -1, 0)
  }

  /** 轴对齐盒体，中心与尺寸 */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, bevel = 0, skip = 0): void {
    const c = BOX_TMP
    for (let k = 0; k < 8; k++) { c[k * 3] = cx + (k & 1 ? w : -w) / 2; c[k * 3 + 1] = cy + (k & 2 ? h : -h) / 2; c[k * 3 + 2] = cz + (k & 4 ? d : -d) / 2 }
    this.rock(c, bevel, skip)
  }
  /** 方台：底面与顶面尺寸不同 */
  frustum(cx: number, y0: number, cz: number, w0: number, d0: number, y1: number, w1: number, d1: number, bevel = 0, skip = 0): void {
    const c = BOX_TMP
    for (let k = 0; k < 8; k++) { const t = k & 2; c[k * 3] = cx + ((k & 1 ? 1 : -1) * (t ? w1 : w0)) / 2; c[k * 3 + 1] = t ? y1 : y0; c[k * 3 + 2] = cz + ((k & 4 ? 1 : -1) * (t ? d1 : d0)) / 2 }
    this.rock(c, bevel, skip)
  }
  /** 两点之间的方木 */
  beam(a: V3, b: V3, w: number, d = w, bevel = 0): void {
    this.push()
    const L = this.aim(a, b)
    this.box(0, L / 2, 0, w, L, d, bevel)
    this.pop()
  }
  /** 两点之间的圆杆 */
  rod(a: V3, b: V3, r0: number, r1 = r0, seg = 8, cap = true): void {
    this.push()
    const L = this.aim(a, b)
    this.lathe(cap ? [[0, 0], [r0, 0], [r1, L], [0, L]] : [[r0, 0], [r1, L]], seg)
    this.pop()
  }

  /** 回转体。剖面自下而上为外表面；转折超过约 35 度处断开法线。uv 为（弧长比例 × uScale，剖面弧长） */
  lathe(prof: ArrayLike<number>[], seg: number, o: { a0?: number; a1?: number; uScale?: number; sx?: number; sz?: number; ao?: (i: number) => number } = {}): void {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, us = o.uScale ?? 1, sx = o.sx ?? 1, sz = o.sz ?? 1
    const n = prof.length
    let run = 0
    const tx: number[] = [], ty: number[] = []
    for (let i = 0; i + 1 < n; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; tx.push(dr / l); ty.push(dy / l) }
    let prev = -1
    for (let i = 0; i + 1 < n; i++) {
      const L = Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1])
      if (L < 1e-7) continue
      const smoothA = i > 0 && tx[i] * tx[i - 1] + ty[i] * ty[i - 1] > 0.82
      const smoothB = i + 2 < n && tx[i] * tx[i + 1] + ty[i] * ty[i + 1] > 0.82
      const row = (j: number, ex: number, ey: number, v: number) => {
        const r = prof[j][0], y = prof[j][1], ao = o.ao ? o.ao(j) : 1
        let first = 0
        for (let k = 0; k <= seg; k++) {
          const t = k / seg, a = a0 + (a1 - a0) * t, s = Math.sin(a), c = Math.cos(a)
          const id = this.v(s * r * sx, y, c * r * sz, s * ey / sx, -ex, c * ey / sz, t * us, v, ao)
          if (!k) first = id
        }
        return first
      }
      const A = smoothA && prev >= 0 ? prev : row(i, tx[i], ty[i], run)
      run += L
      const ex = smoothB ? tx[i] + tx[i + 1] : tx[i], ey = smoothB ? ty[i] + ty[i + 1] : ty[i]
      const B = row(i + 1, ex, ey, run)
      for (let k = 0; k < seg; k++) {
        if (prof[i][0] > 1e-6) this.tri(A + k, A + k + 1, B + k + 1)
        if (prof[i + 1][0] > 1e-6) this.tri(A + k, B + k + 1, B + k)
      }
      prev = B
    }
  }
  /** 矩形截面圆环，绕 y 轴；w 为径向宽，t 为轴向厚。uv.x 为角度比例 */
  ring(R: number, w: number, t: number, seg: number): void {
    const a = R - w / 2, b = R + w / 2, h = t / 2
    this.lathe([[a, -h], [b, -h], [b, h], [a, h], [a, -h]], seg)
  }

  /** 沿折线放样的圆管 */
  tube(path: V3[], radius: number | ((t: number) => number), seg = 8, o: { closed?: boolean; cap?: boolean; flat?: number; uScale?: number } = {}): void {
    const n = path.length, closed = o.closed ?? false, flat = o.flat ?? 1
    const T: V3[] = path.map((_, i) => {
      const a = path[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)], b = path[closed ? (i + 1) % n : Math.min(i + 1, n - 1)]
      const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1
      return [d[0] / l, d[1] / l, d[2] / l]
    })
    let N: V3 = Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const rows: number[] = []
    let run = 0
    const total = closed ? n + 1 : n
    const N0: V3[] = []
    for (let j = 0; j < total; j++) {
      const i = j % n, t = T[i], d = N[0] * t[0] + N[1] * t[1] + N[2] * t[2]
      N = [N[0] - d * t[0], N[1] - d * t[1], N[2] - d * t[2]]
      const l = Math.hypot(...N) || 1; N = [N[0] / l, N[1] / l, N[2] / l]
      if (closed && j === n) N = N0[0]
      N0.push(N)
      const bx = t[1] * N[2] - t[2] * N[1], by = t[2] * N[0] - t[0] * N[2], bz = t[0] * N[1] - t[1] * N[0]
      const r = typeof radius === 'number' ? radius : radius(j / (total - 1))
      if (j) { const q = path[(j - 1) % n]; run += Math.hypot(path[i][0] - q[0], path[i][1] - q[1], path[i][2] - q[2]) }
      const p = path[i]
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a) * flat
        const x = N[0] * c + bx * s, y = N[1] * c + by * s, z = N[2] * c + bz * s
        const id = this.v(p[0] + x * r, p[1] + y * r, p[2] + z * r, N[0] * c + bx * s / flat / flat, N[1] * c + by * s / flat / flat, N[2] * c + bz * s / flat / flat, (k / seg) * (o.uScale ?? 1), run)
        if (!k) rows.push(id)
      }
    }
    for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < seg; k++) this.quad(rows[j] + k, rows[j] + k + 1, rows[j + 1] + k + 1, rows[j + 1] + k)
    if (!closed && (o.cap ?? true)) for (const e of [0, n - 1]) {
      const t = T[e], s = e ? 1 : -1, c = this.v(path[e][0], path[e][1], path[e][2], t[0] * s, t[1] * s, t[2] * s, 0.5, 0)
      const base = rows[e], ids: number[] = []
      for (let k = 0; k <= seg; k++) { const p = this.pos, q = (base + k) * 3; ids.push(this.raw(p[q], p[q + 1], p[q + 2], c)) }
      for (let k = 0; k < seg; k++) if (e) this.tri(c, ids[k], ids[k + 1]); else this.tri(c, ids[k + 1], ids[k])
    }
  }
  /** 复制一个已变换的位置，其余属性取自顶点 ref */
  private raw(x: number, y: number, z: number, ref: number): number {
    const i = this.v(0, 0, 0, 0, 1, 0, 0, 0)
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
    for (let k = 0; k < 4; k++) { this.nor[i * 4 + k] = this.nor[ref * 4 + k]; this.key[i * 4 + k] = this.key[ref * 4 + k] }
    return i
  }

  /** 参数曲面。f 写入局部坐标，法线由相邻点差分得到 */
  surf(nu: number, nv: number, f: (u: number, v: number, o: Float64Array) => void, o: { wrapU?: boolean; flip?: boolean; uv?: (u: number, v: number) => [number, number]; ao?: (u: number, v: number) => number } = {}): void {
    const W = nu + 1, P = new Float64Array(W * (nv + 1) * 3), t = new Float64Array(3)
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { f(i / nu, j / nv, t); P.set(t, (j * W + i) * 3) }
    const base = this.n, s = o.flip ? -1 : 1
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const il = i > 0 ? i - 1 : o.wrapU ? nu - 1 : 0, ir = i < nu ? i + 1 : o.wrapU ? 1 : nu, jl = j > 0 ? j - 1 : 0, jr = j < nv ? j + 1 : nv
      const a = (j * W + il) * 3, b = (j * W + ir) * 3, c = (jl * W + i) * 3, d = (jr * W + i) * 3
      const ax = P[b] - P[a], ay = P[b + 1] - P[a + 1], az = P[b + 2] - P[a + 2], bx = P[d] - P[c], by = P[d + 1] - P[c + 1], bz = P[d + 2] - P[c + 2]
      const q = (j * W + i) * 3, uv = o.uv ? o.uv(i / nu, j / nv) : [i / nu, j / nv]
      this.v(P[q], P[q + 1], P[q + 2], (ay * bz - az * by) * s, (az * bx - ax * bz) * s, (ax * by - ay * bx) * s, uv[0], uv[1], o.ao ? o.ao(i / nu, j / nv) : 1)
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * W + i
      if (o.flip) this.quad(a, a + W, a + W + 1, a + 1); else this.quad(a, a + 1, a + W + 1, a + W)
    }
  }

  /** 平面轮廓挤出，轮廓逆时针位于 xy 平面，厚度沿 z 居中 */
  prism(pts: [number, number][], depth: number, holes: [number, number][][] = []): void {
    const h = depth / 2
    const tris = ShapeUtils.triangulateShape(pts.map(p => new Vector2(p[0], p[1])), holes.map(q => q.map(p => new Vector2(p[0], p[1]))))
    const all = [...pts, ...holes.flat()]
    for (const s of [1, -1]) {
      const b = this.n
      for (const p of all) this.v(p[0], p[1], h * s, 0, 0, s, p[0], p[1])
      for (const t of tris) if (s > 0) this.tri(b + t[0], b + t[1], b + t[2]); else this.tri(b + t[0], b + t[2], b + t[1])
    }
    for (const loop of [pts, ...holes]) for (let i = 0; i < loop.length; i++) {
      const a = loop[i], b = loop[(i + 1) % loop.length]
      const L = Math.hypot(b[0] - a[0], b[1] - a[1])
      this.face([a[0], a[1], -h, b[0], b[1], -h, b[0], b[1], h, a[0], a[1], h], [0, 0, L, 0, L, depth, 0, depth])
    }
  }

  /** 追加一份独立网格（距离场雕刻的构件） */
  add(g: { position: Float32Array; normal: Float32Array; index: ArrayLike<number>; ao?: Float32Array }): void {
    const b = this.n, p = g.position, q = g.normal
    for (let i = 0; i < p.length; i += 3) this.v(p[i], p[i + 1], p[i + 2], q[i], q[i + 1], q[i + 2], p[i] + p[i + 2], p[i + 1], g.ao ? g.ao[i / 3] : 1)
    for (let i = 0; i < g.index.length; i += 3) this.tri(b + g.index[i], b + g.index[i + 1], b + g.index[i + 2])
  }

  build(): BufferGeometry {
    const g = new BufferGeometry(), n = this.n
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3))
    g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, n * 4), 4, true))
    g.setAttribute('aUv', new BufferAttribute(this.uv.slice(0, n * 2), 2))
    g.setAttribute('aKey', new BufferAttribute(this.key.slice(0, n * 4), 4))
    if (this.blk) g.setAttribute('aBlk', new BufferAttribute(this.blk.slice(0, n * 4), 4, true))
    g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1))
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
}

const ROCK_FACES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]
/** 棱：两端角编号与相邻两面 */
const ROCK_EDGES = (() => {
  const e: [number, number, number, number][] = []
  for (let a = 0; a < 8; a++) for (let k = 0; k < 3; k++) {
    if (a & (1 << k)) continue
    const b = a | (1 << k), o = [0, 1, 2].filter(i => i !== k)
    e.push([a, b, o[0] * 2 + ((a >> o[0]) & 1), o[1] * 2 + ((a >> o[1]) & 1)])
  }
  return e
})()
const ROCK_TMP = new Float64Array(6 * 8 * 3), ROCK_N = new Float64Array(18), BOX_TMP = new Float64Array(24)

/** 可复现的随机数 */
export function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const h2 = (x: number, y: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** 二维值噪声 0–1 */
export function vnoise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g)
  const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1)
  return a + (b - a) * f + (c - a) * g + (a - b - c + d) * f * g
}
