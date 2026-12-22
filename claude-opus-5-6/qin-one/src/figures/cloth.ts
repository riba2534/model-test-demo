/**
 * 布料：构建时把衣片当作一筒布，挂在身上受重力下垂，与身体相碰，褶皱由此自然形成。
 * 布筒按 rows × cols 的网格排布，行自上而下，列绕一周。
 */
import type { Tri } from './mesh.ts'
import { clamp, smooth, type F3, type V3 } from './sdf.ts'

export interface Cloth { pos: Float64Array; rows: number; cols: number }
interface Garment {
  rows: number; cols: number
  /** 初始形状：t 为自上而下 0–1，a 为绕行角度 */
  at: (t: number, a: number) => V3
  /** 总长与各高度的周长（米）。比初始形状长、宽出的部分会堆成褶 */
  length: number; girth: (t: number) => number
  /** 各方位的长度倍率，默认处处等长 */
  reach?: (a: number) => number
  /** 富余的宽度先均匀折成多少道褶 */
  pleats: number
  body: F3
  /** 布与身体的间距 */
  gap?: number
  /** 下缘也固定，如袖口、束在腰带里的衣身 */
  hold?: boolean
  /** 上端固定的比例，默认只固定上缘 */
  pin?: number
  /** 不得越出的外廓，f 负值在内 */
  shell?: { from: number; f: F3 }
  /** 抗弯：越大越软 */
  soft?: number
  seconds?: number
  seed: number
}

const rand = (s: number) => { let x = (s * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 } }

/** 扩展位置动力学：先用粗网格定下大褶，再加密一倍补出细褶 */
export function drape(g: Garment): Cloth {
  const rnd = rand(g.seed), R = g.rows >> 1, C = g.cols >> 1, P = new Float64Array((R + 1) * C * 3), ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]
  for (let j = 0; j <= R; j++) {
    const t = j / R, ring: V3[] = Array.from({ length: C }, (_, i) => g.at(t, i / C * Math.PI * 2)), c = [0, 1, 2].map(k => ring.reduce((s, p) => s + p[k]!, 0) / C) as [number, number, number]
    let l = 0
    for (let i = 0; i < C; i++) { const p = ring[i]!, q = ring[(i + 1) % C]!; l += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) }
    const amp = 2 * l / 6.2832 / g.pleats * Math.sqrt(Math.max(0, g.girth(t) / l - 1)) * smooth(0, 0.05, t) * (g.hold ? smooth(1, 0.95, t) : 1)
    ring.forEach((p, i) => {
      const a = i / C * Math.PI * 2, w = 1 + 0.35 * Math.sin(a * 3 + ph[0]!), s = Math.sin(a * g.pleats + 1.6 * Math.sin(a * 2 + ph[1]!) + 1.1 * Math.sin(a * 5 + ph[2]!)) * amp * w, d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]] as const, k = s / (Math.hypot(...d) || 1), o = (j * C + i) * 3
      for (let e = 0; e < 3; e++) P[o + e] = p[e]! + d[e]! * k + (rnd() - 0.5) * 0.003
    })
  }
  run(g, P, R, C, g.seconds ?? 1.6, 2)
  const r2 = R * 2, c2 = C * 2, Q = new Float64Array((r2 + 1) * c2 * 3)
  for (let j = 0; j <= r2; j++) for (let i = 0; i < c2; i++) {
    const a = j >> 1, b = Math.min((j + 1) >> 1, R), u = (i >> 1) % C, v = ((i + 1) >> 1) % C
    for (let e = 0; e < 3; e++) Q[(j * c2 + i) * 3 + e] = (P[(a * C + u) * 3 + e]! + P[(a * C + v) * 3 + e]! + P[(b * C + u) * 3 + e]! + P[(b * C + v) * 3 + e]!) / 4
  }
  run(g, Q, r2, c2, (g.seconds ?? 1.6) * 0.3, 1)
  return { pos: Q, rows: r2, cols: c2 }
}

function run(g: Garment, P: Float64Array, rows: number, cols: number, seconds: number, grain: number): void {
  const n = (rows + 1) * cols, V = new Float64Array(n * 3), O = P.slice(), W = new Float64Array(n).fill(1), D = new Float64Array(n), gap = g.gap ?? 0.006, h = 1 / 300, steps = Math.round(seconds / h)
  const warp = Float64Array.from({ length: cols }, (_, i) => g.length / rows * (g.reach?.(i / cols * Math.PI * 2) ?? 1)), weft = Float64Array.from({ length: rows + 1 }, (_, j) => g.girth(j / rows) / cols), fixed = Math.max(1, Math.round(rows * (g.pin ?? 0.02)))
  for (let j = 0; j <= rows; j++) if (j < fixed || (g.hold && j > rows - Math.max(1, Math.round(rows * 0.02)))) W.fill(0, j * cols, (j + 1) * cols)
  const link = (a: number, b: number, l: number, c: number) => {
    const wa = W[a]!, wb = W[b]!
    if (wa + wb === 0) return
    a *= 3; b *= 3
    const x = P[a]! - P[b]!, y = P[a + 1]! - P[b + 1]!, z = P[a + 2]! - P[b + 2]!, d = Math.sqrt(x * x + y * y + z * z) || 1e-9, s = (d - l) / d / (wa + wb + c)
    P[a]! -= x * s * wa; P[a + 1]! -= y * s * wa; P[a + 2]! -= z * s * wa; P[b]! += x * s * wb; P[b + 1]! += y * s * wb; P[b + 2]! += z * s * wb
  }
  /** 与同列固定端的距离不得超过布长，迭代不足时也不会越拉越长 */
  const tether = (row: number) => {
    for (let j = fixed; j <= rows - (g.hold ? fixed : 0); j++) { const w = Math.abs(j - row) * 1.004; for (let i = 0; i < cols; i++) { const m = w * warp[i]!, m2 = m * m, o = (j * cols + i) * 3, q = (row * cols + i) * 3, x = P[o]! - P[q]!, y = P[o + 1]! - P[q + 1]!, z = P[o + 2]! - P[q + 2]!, d2 = x * x + y * y + z * z; if (d2 > m2) { const k = m / Math.sqrt(d2); P[o] = P[q]! + x * k; P[o + 1] = P[q + 1]! + y * k; P[o + 2] = P[q + 2]! + z * k } } }
  }
  const bend = 2.5 * (g.soft ?? 1) * grain, shear = 0.6, e = 0.0015
  for (let s = 0; s < steps; s++) {
    const calm = s > steps * 0.7 ? 0.94 : 0.985
    for (let i = 0; i < n; i++) if (W[i]) for (let c = 0; c < 3; c++) { const o = i * 3 + c; V[o] = V[o]! * calm - (c === 1 ? 9.8 * h : 0); O[o] = P[o]!; P[o]! += V[o]! * h }
    for (let it = 0; it < 3; it++) {
      // 隔次换向，避免偏向一侧
      for (let jj = 0; jj <= rows; jj++) {
        const j = (s + it) & 1 ? rows - jj : jj, r = j * cols
        for (let i = 0; i < cols; i++) link(r + i, r + (i + 1) % cols, weft[j]!, 0.002)
        if (j < rows) for (let i = 0; i < cols; i++) link(r + i, r + cols + i, warp[i]!, 0.0005)
      }
      if (it) continue
      for (let j = 0; j < rows; j++) { const r = j * cols; for (let i = 0; i < cols; i++) { const i1 = (i + 1) % cols, l = Math.hypot(warp[i]!, weft[j]!); link(r + i, r + cols + i1, l, shear); link(r + i1, r + cols + i, l, shear) } }
      for (let j = 0; j <= rows; j++) { const r = j * cols; for (let i = 0; i < cols; i++) link(r + i, r + (i + 2) % cols, weft[j]! * 2, bend); if (j < rows - 1) for (let i = 0; i < cols; i++) link(r + i, r + 2 * cols + i, warp[i]! * 2, bend) }
    }
    tether(g.pin ? fixed - 1 : 0)
    if (g.hold) tether(rows)
    for (let i = 0; i < n; i++) {
      if (!W[i]) continue
      const o = i * 3
      let x = P[o]!, y = P[o + 1]!, z = P[o + 2]!
      if (g.shell && y > g.shell.from) {
        const f = g.shell.f, d = f(x, y, z)
        if (d > 0) { const gx = f(x + e, y, z) - f(x - e, y, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gz) || 1; x -= gx / l * d; z -= gz / l * d }
      }
      // 离身体尚远时不必每步都求距离
      D[i]! -= Math.hypot(x - O[o]!, y - O[o + 1]!, z - O[o + 2]!)
      if (D[i]! < gap) {
        const f = g.body, d = f(x, y, z)
        D[i] = d
        if (d < gap) {
          const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1, q = (gap - d) / l
          x += gx * q; y += gy * q; z += gz * q
          // 贴着身体的部分受摩擦
          x += (O[o]! - x) * 0.12; y += (O[o + 1]! - y) * 0.3; z += (O[o + 2]! - z) * 0.12
          D[i] = gap
        }
      }
      P[o] = x; P[o + 1] = y; P[o + 2] = z
      for (let c = 0; c < 3; c++) V[o + c] = clamp((P[o + c]! - O[o + c]!) / h, -3, 3)
    }
  }
}

/** 带法线与附加通道的曲面。ch 每点四个：凹陷程度（负为凸棱）、g、b、a */
export interface Skin {
  tri: Tri; nor: Float64Array; ch: Float32Array
  /** 缝上去的镶边：不参与简化，按级给出。lod 为 -1 时是特写级 */
  trims?: (lod: number) => Skin[]
}

/** 布筒转成曲面。凹陷程度由邻域的平均位置高出切面多少估得，逐圈扩大 */
export function sheet(c: Cloth): Skin {
  const { pos, rows, cols } = c, n = pos.length / 3, idx: number[] = [], ch = new Float32Array(n * 4)
  // 列随角度增加（自 +z 转向 +x），行自上而下，按此绕向法线朝外
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * cols + i, b = j * cols + (i + 1) % cols; idx.push(a, a + cols, b + cols, a, b + cols, b) }
  const tri: Tri = { pos, idx: Uint32Array.from(idx) }, nor = normals(tri)
  const A = pos.slice(), B = new Float64Array(n * 3)
  for (let r = 1; r <= 14; r++) {
    for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const o = (j * cols + i) * 3, l = (j * cols + (i + cols - 1) % cols) * 3, q = (j * cols + (i + 1) % cols) * 3, u = (Math.max(j - 1, 0) * cols + i) * 3, d = (Math.min(j + 1, rows) * cols + i) * 3; for (let k = 0; k < 3; k++) B[o + k] = (A[l + k]! + A[q + k]! + A[u + k]! + A[d + k]!) / 4 }
    A.set(B)
    if (r === 3 || r === 7 || r === 14) for (let i = 0; i < n; i++) { const h = (A[i * 3]! - pos[i * 3]!) * nor[i * 3]! + (A[i * 3 + 1]! - pos[i * 3 + 1]!) * nor[i * 3 + 1]! + (A[i * 3 + 2]! - pos[i * 3 + 2]!) * nor[i * 3 + 2]!; ch[i * 4]! += clamp(h / (0.0011 * r), -1, 1) / 3 }
  }
  return { tri, nor, ch }
}
/** 按面积加权的顶点法线 */
export function normals(t: Tri): Float64Array {
  const { pos, idx } = t, nor = new Float64Array(pos.length)
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, d = idx[i + 2]! * 3, ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[d]! - pos[a]!, vy = pos[d + 1]! - pos[a + 1]!, vz = pos[d + 2]! - pos[a + 2]!
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (const q of [a, b, d]) { nor[q]! += x; nor[q + 1]! += y; nor[q + 2]! += z }
  }
  for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i]!, nor[i + 1]!, nor[i + 2]!) || 1; nor[i]! /= l; nor[i + 1]! /= l; nor[i + 2]! /= l }
  return nor
}

/** 缝在布上的一条镶边：path 给出 [t, a]（t 可小于 0，沿上缘续出），half 为半宽，thick 为厚 */
export function band(c: Cloth, path: (s: number) => readonly [number, number], n: number, half: number, thick: number, ch: readonly [number, number, number], lod = -1, blur = 5): Skin {
  // 越粗的级段数越少，并垫高一些，免得陷进简化后的底布
  n = Math.max(6, Math.round(n * [1, 0.5, 0.2][lod + 1]!)); thick += [0, 0.0015, 0.004][lod + 1]!
  const { pos, rows, cols } = c, at = (t: number, a: number): V3 => {
    // 取邻域平均，镶边硬挺，不随细褶起伏
    const u = ((a / 6.283185 % 1) + 1) % 1 * cols, v = clamp(t, 0, 1) * rows, o = [0, 0, 0]
    let w = 0
    for (let j = -blur; j <= blur; j += 2) for (let i = -blur; i <= blur; i += 2) { const k = clamp(Math.round(v + j), 0, rows) * cols + (Math.round(u + i) + cols) % cols, q = Math.exp(-((Math.round(v + j) - v) ** 2 + (Math.round(u + i) - u) ** 2) / (blur * blur * 0.35)); w += q; for (let e = 0; e < 3; e++) o[e]! += pos[k * 3 + e]! * q }
    return [o[0]! / w, o[1]! / w + (t < 0 ? -t : 0), o[2]! / w]
  }
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
  const frame = (s: number) => {
    const [t, a] = path(s), p = at(t, a), T = unit(sub(at(...path(Math.min(1, s + 0.01))), at(...path(Math.max(0, s - 0.01))))), da = 0.05
    const N = unit(cross(sub(at(Math.max(t, 0) + 0.02, a), at(Math.max(t, 0), a)), sub(at(t, a + da), at(t, a - da)))), S = unit(cross(T, N))
    return { p, N, S, t, a }
  }
  const F = Array.from({ length: n + 1 }, (_, i) => frame(i / n)), sign = (() => { const q = F[n >> 1]!, c = at(q.t, q.a + 3.1416), o = sub(q.p, c); return o[0] * q.N[0] + o[1] * q.N[1] + o[2] * q.N[2] < 0 ? -1 : 1 })()
  const high = F.map(({ p, N, t, a }) => {
    let m = 0
    const v = clamp(t, 0, 1) * rows, u = ((a / 6.283185 % 1) + 1) % 1 * cols
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const k = (clamp(Math.round(v + j), 0, rows) * cols + (Math.round(u + i) + cols) % cols) * 3, d = [pos[k]! - p[0], pos[k + 1]! - p[1], pos[k + 2]! - p[2]] as const, h = (d[0] * N[0] + d[1] * N[1] + d[2] * N[2]) * sign, w = Math.sqrt(Math.max(0, d[0] ** 2 + d[1] ** 2 + d[2] ** 2 - h * h)); if (w < half * 0.9 && h < 0.02) m = Math.max(m, h - w * w / half * 0.1) }
    return Math.min(m, 0.007)
  }), raised = high.map((_, i) => { let s = 0, w = 0; for (let k = -8; k <= 8; k++) { const q = high[clamp(i + k, 0, n)]!, g = Math.exp(-k * k / 24); s += q * g; w += g } return s / w * 1.15 })
  // 法线沿带子抹匀，颈侧急转处不致打结
  const calm = F.map((_, i) => { const o = [0, 0, 0]; for (let k = -5; k <= 5; k++) { const q = F[clamp(i + k, 0, n)]!.N, g = Math.exp(-k * k / 12); for (let e = 0; e < 3; e++) o[e]! += q[e]! * g } return unit(o as unknown as V3) })
  F.forEach((f, i) => { const T = cross(f.N, f.S); f.N = calm[i]!; f.S = unit(cross(T, f.N)) })
  const P: number[] = [], C: number[] = [], I: number[] = [], prof: [number, number][] = lod > 0 ? [[-1, -0.6], [-0.85, 1], [0.85, 1], [1, -0.6]] : lod === 0 ? [[-1, -0.6], [-0.92, 0.9], [0, 1.05], [0.92, 0.9], [1, -0.6]] : [[-1, -0.6], [-0.96, 0.7], [-0.8, 1], [0, 1.08], [0.8, 1], [0.96, 0.7], [1, -0.6]], m = prof.length
  for (let i = 0; i <= n; i++) {
    const { p, N, S } = F[i]!
    for (const [w, h] of prof) { for (let e = 0; e < 3; e++) P.push(p[e]! + S[e]! * w * half + N[e]! * sign * (h > 0 ? raised[i]! + h * thick : h * thick)); C.push(0, ...ch) }
    if (i < n) for (let k = 0; k < m - 1; k++) { const o = i * m + k; I.push(o, o + 1, o + m + 1, o, o + m + 1, o + m) }
  }
  const tri: Tri = { pos: Float64Array.from(P), idx: Uint32Array.from(I) }, nor = normals(tri), mid = ((n >> 1) * m + (m >> 1)) * 3, N = F[n >> 1]!.N
  // 朝向以离开布面为正
  if ((nor[mid]! * N[0] + nor[mid + 1]! * N[1] + nor[mid + 2]! * N[2]) * sign < 0) { for (let i = 0; i < nor.length; i++) nor[i]! *= -1; for (let i = 0; i < tri.idx.length; i += 3) { const x = tri.idx[i + 1]!; tri.idx[i + 1] = tri.idx[i + 2]!; tri.idx[i + 2] = x } }
  return { tri, nor, ch: Float32Array.from(C) }
}

export function merge(list: Skin[]): Skin {
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], add = (o: number[], v: ArrayLike<number>, k = 0) => { for (let i = 0; i < v.length; i++) o.push(v[i]! + k) }
  for (const s of list) { const n = P.length / 3; add(P, s.tri.pos); add(N, s.nor); add(C, s.ch); add(I, s.tri.idx, n) }
  return { tri: { pos: Float64Array.from(P), idx: Uint32Array.from(I) }, nor: Float64Array.from(N), ch: Float32Array.from(C), trims: lod => list.flatMap(s => s.trims?.(lod) ?? []) }
}
