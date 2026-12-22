/** 距离场图元与「泥塑」组合器。坐标以米计，角度以度计 */
export type F3 = (x: number, y: number, z: number) => number
export type V3 = readonly [number, number, number]
export type Box = [number, number, number, number, number, number]

/** 图元带包围球与包围盒，组合时据此跳过影响不到的部分 */
export interface Prim { f: F3; cx: number; cy: number; cz: number; r: number; box: Box }

export const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** 固定种子的随机数，保证每次雕刻的结果一致 */
export const dice = (seed: number) => { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 } }
export const smin = (a: number, b: number, k: number) => { const h = k - Math.abs(a - b); return h > 0 ? Math.min(a, b) - h * h / (4 * k) : Math.min(a, b) }
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)

export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
/** 距离场在 p 处的单位梯度，即曲面法线。e 为差分步长 */
export const gradient = (f: F3, p: V3, e: number): V3 => { const [x, y, z] = p; return unit([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]) }

type M3 = [number, number, number, number, number, number, number, number, number]
/** 依次绕 x、y、z 旋转的矩阵 */
export function euler(rx = 0, ry = 0, rz = 0): M3 {
  const d = Math.PI / 180, a = Math.cos(rx * d), b = Math.sin(rx * d), c = Math.cos(ry * d), e = Math.sin(ry * d), g = Math.cos(rz * d), h = Math.sin(rz * d)
  return [c * g, b * e * g - a * h, a * e * g + b * h, c * h, b * e * h + a * g, a * e * h - b * g, -e, b * c, a * c]
}

function placed(c: V3, r: number, half: V3, rot: V3 | undefined, g: F3): Prim {
  const [cx, cy, cz] = c
  if (!rot) return { cx, cy, cz, r, box: [cx - half[0], cy - half[1], cz - half[2], cx + half[0], cy + half[1], cz + half[2]], f: (x, y, z) => g(x - cx, y - cy, z - cz) }
  const m = euler(...rot)
  const e = [0, 1, 2].map(i => Math.abs(m[i * 3]!) * half[0] + Math.abs(m[i * 3 + 1]!) * half[1] + Math.abs(m[i * 3 + 2]!) * half[2]) as [number, number, number]
  const [a, b, c2, d, e2, f, g2, h, i] = m
  return {
    cx, cy, cz, r, box: [cx - e[0], cy - e[1], cz - e[2], cx + e[0], cy + e[1], cz + e[2]],
    f: (x, y, z) => { x -= cx; y -= cy; z -= cz; return g(a * x + d * y + g2 * z, b * x + e2 * y + h * z, c2 * x + f * y + i * z) },
  }
}

export const ball = (c: V3, r: number): Prim => placed(c, r, [r, r, r], undefined, (x, y, z) => Math.sqrt(x * x + y * y + z * z) - r)

/** 椭球 */
export function ell(c: V3, s: V3, rot?: V3): Prim {
  const [a, b, d] = s, ia = 1 / a, ib = 1 / b, id = 1 / d, ia2 = ia * ia, ib2 = ib * ib, id2 = id * id, m = Math.min(a, b, d)
  return placed(c, Math.max(a, b, d), s, rot, (x, y, z) => {
    const u = x * ia, v = y * ib, w = z * id, k0 = Math.sqrt(u * u + v * v + w * w)
    if (k0 < 0.35) return (k0 - 1) * m
    const p = x * ia2, q = y * ib2, r = z * id2
    return k0 * (k0 - 1) / Math.sqrt(p * p + q * q + r * r)
  })
}

/** 两端半径不同的胶囊；flat 沿 nrm 方向压扁（比例 < 1） */
export function cap(a: V3, b: V3, ra: number, rb = ra, nrm?: V3, flat = 1): Prim {
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, i = 1 / (dx * dx + dy * dy + dz * dz || 1), dr = rb - ra, R = Math.max(ra, rb)
  const box: Box = [Math.min(ax, b[0]) - R, Math.min(ay, b[1]) - R, Math.min(az, b[2]) - R, Math.max(ax, b[0]) + R, Math.max(ay, b[1]) + R, Math.max(az, b[2]) + R]
  const base = { cx: ax + dx / 2, cy: ay + dy / 2, cz: az + dz / 2, r: Math.hypot(dx, dy, dz) / 2 + R, box }
  if (!nrm) return { ...base, f: (x, y, z) => {
    x -= ax; y -= ay; z -= az
    const t = clamp((x * dx + y * dy + z * dz) * i, 0, 1), u = x - dx * t, v = y - dy * t, w = z - dz * t
    return Math.sqrt(u * u + v * v + w * w) - ra - dr * t
  } }
  const l = Math.hypot(...nrm), nx = nrm[0] / l, ny = nrm[1] / l, nz = nrm[2] / l, g = 1 / flat
  return { ...base, f: (x, y, z) => {
    x -= ax; y -= ay; z -= az
    const t = clamp((x * dx + y * dy + z * dz) * i, 0, 1), u = x - dx * t, v = y - dy * t, w = z - dz * t
    const n = u * nx + v * ny + w * nz, s = u * u + v * v + w * w - n * n, k = Math.sqrt(Math.max(s, 0) + n * n * g * g), q = ra + dr * t
    return (k - q) * (k > 1e-6 ? Math.max(flat, Math.sqrt((s + n * n) / (k * k))) : flat)
  } }
}

export function box(c: V3, h: V3, round = 0, rot?: V3): Prim {
  const a = h[0] - round, b = h[1] - round, d = h[2] - round
  return placed(c, Math.hypot(...h), h, rot, (x, y, z) => {
    x = Math.abs(x) - a; y = Math.abs(y) - b; z = Math.abs(z) - d
    const u = Math.max(x, 0), v = Math.max(y, 0), w = Math.max(z, 0)
    return Math.sqrt(u * u + v * v + w * w) + Math.min(Math.max(x, y, z), 0) - round
  })
}

/** 圆环，轴为局部 y；sx、sz 为椭圆比例 */
export function ring(c: V3, R: number, r: number, rot?: V3, sx = 1, sz = 1, sy = 1): Prim {
  return placed(c, R * Math.max(sx, sz) + r * Math.max(1, sy), [R * sx + r, r * sy, R * sz + r], rot, (x, y, z) => {
    const u = x / sx, w = z / sz, l = Math.sqrt(u * u + w * w) || 1e-9, g = Math.sqrt((u * u) / (sx * sx) + (w * w) / (sz * sz)) / l, q = (l - R) / g
    const v = y / sy
    return Math.sqrt(q * q + v * v) - r
  })
}

/** 圆柱，轴为局部 y */
export function cyl(c: V3, r: number, h: number, round = 0, rot?: V3): Prim {
  return placed(c, Math.hypot(r, h), [r, h, r], rot, (x, y, z) => {
    const u = Math.sqrt(x * x + z * z) - r + round, v = Math.abs(y) - h + round
    return Math.min(Math.max(u, v), 0) + Math.sqrt(Math.max(u, 0) ** 2 + Math.max(v, 0) ** 2) - round
  })
}

/** 折线管 */
export function tube(pts: V3[], r: number | number[]): Prim[] {
  const R = (i: number) => typeof r === 'number' ? r : r[Math.min(i, r.length - 1)]!
  return pts.slice(1).map((p, i) => cap(pts[i]!, p, R(i), R(i + 1)))
}

export const fn = (f: F3, b: Box): Prim => ({ f, cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: (b[2] + b[5]) / 2, r: Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2, box: b })

/** 按键值取平滑曲线（单调三次） */
export function curve(keys: readonly (readonly number[])[], col: number): (t: number) => number {
  const n = keys.length, X = keys.map(k => k[0]!), Y = keys.map(k => k[col]!), D: number[] = [], M: number[] = []
  for (let i = 0; i < n - 1; i++) D.push((Y[i + 1]! - Y[i]!) / (X[i + 1]! - X[i]!))
  for (let i = 0; i < n; i++) M.push(i === 0 ? D[0]! : i === n - 1 ? D[n - 2]! : D[i - 1]! * D[i]! <= 0 ? 0 : 2 * D[i - 1]! * D[i]! / (D[i - 1]! + D[i]!))
  return t => {
    if (t <= X[0]!) return Y[0]!
    if (t >= X[n - 1]!) return Y[n - 1]!
    let i = 0
    while (t > X[i + 1]!) i++
    const h = X[i + 1]! - X[i]!, s = (t - X[i]!) / h, s2 = s * s, s3 = s2 * s
    return (2 * s3 - 3 * s2 + 1) * Y[i]! + (s3 - 2 * s2 + s) * h * M[i]! + (3 * s2 - 2 * s3) * Y[i + 1]! + (s3 - s2) * h * M[i + 1]!
  }
}

/** 沿 y 放样的椭圆截面体：keys 为 [y, 半宽, 半厚, 中心 z]，按 y 递增；off 为随 (y, 角度) 变化的外扩量 */
export function loft(keys: readonly (readonly [number, number, number, number])[], round = 0.01, off?: (y: number, a: number, x: number, z: number) => number): Prim {
  // 查表代替逐点求样条
  const y0 = keys[0]![0], y1 = keys[keys.length - 1]![0], N = 128, T = new Float64Array((N + 2) * 3)
  const A = curve(keys, 1), B = curve(keys, 2), C = curve(keys, 3)
  for (let i = 0; i <= N + 1; i++) { const y = y0 + (y1 - y0) * i / N; T[i * 3] = A(y); T[i * 3 + 1] = B(y); T[i * 3 + 2] = C(y) }
  // 肩颈处轮廓斜得厉害，按斜率把水平距离折成真实距离
  const S = new Float64Array(N + 2).fill(1), dy = (y1 - y0) / N
  for (let i = 0; i <= N; i++) { const p = Math.max(i - 1, 0) * 3, q = (i + 1) * 3, w = (i + 1 - Math.max(i - 1, 0)) * dy; S[i] = 1 / Math.hypot(1, Math.max(Math.abs(T[q]! - T[p]!), Math.abs(T[q + 1]! - T[p + 1]!) + Math.abs(T[q + 2]! - T[p + 2]!)) / w) }
  let ma = 0, zb = 0
  for (const k of keys) { ma = Math.max(ma, k[1]); zb = Math.max(zb, k[2] + Math.abs(k[3])) }
  ma += 0.03; zb += 0.03
  return fn((x, y, z) => {
    const t = clamp((y - y0) / (y1 - y0), 0, 1) * N, i = t | 0, s = t - i, j = i * 3
    const a = T[j]! + (T[j + 3]! - T[j]!) * s, b = T[j + 1]! + (T[j + 4]! - T[j + 1]!) * s, c = T[j + 2]! + (T[j + 5]! - T[j + 2]!) * s
    const w = z - c, u = x / a, v = w / b, k = Math.sqrt(u * u + v * v)
    let d: number
    if (k < 0.3) d = (k - 1) * Math.min(a, b)
    else { const g = Math.sqrt((u / a) ** 2 + (v / b) ** 2); d = k * (k - 1) / g }
    if (off && d > -0.05 && d < 0.05) d -= off(y, Math.atan2(u, v), x, z)
    d *= S[i]! + (S[i + 1]! - S[i]!) * s
    const e = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2
    if (round <= 0) return Math.max(d, e)
    const p = d + round, q = e + round
    return Math.min(Math.max(p, q), 0) + Math.sqrt(Math.max(p, 0) ** 2 + Math.max(q, 0) ** 2) - round
  }, [-ma, y0, -zb, ma, y1, zb])
}

interface Op { p: Prim; m: 0 | 1 | 2; k: number; mir: boolean }

/** 泥塑：按次序平滑地加、减、交图元 */
export class Clay {
  private ops: Op[] = []
  private post: ((x: number, y: number, z: number, d: number) => number) | null = null
  private bounds: Box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]

  private grow(p: Prim, k: number, mir: boolean) {
    const b = this.bounds, q = p.box, e = k * 0.25
    const x0 = mir ? Math.min(q[0], -q[3]) : q[0], x1 = mir ? Math.max(q[3], -q[0]) : q[3]
    b[0] = Math.min(b[0], x0 - e); b[1] = Math.min(b[1], q[1] - e); b[2] = Math.min(b[2], q[2] - e)
    b[3] = Math.max(b[3], x1 + e); b[4] = Math.max(b[4], q[4] + e); b[5] = Math.max(b[5], q[5] + e)
  }
  /** 并入；mir 为真时左右对称 */
  add(p: Prim | Prim[], k = 0, mir = false): this { for (const q of Array.isArray(p) ? p : [p]) { this.ops.push({ p: q, m: 0, k, mir }); this.grow(q, k, mir) } return this }
  sub(p: Prim | Prim[], k = 0, mir = false): this { for (const q of Array.isArray(p) ? p : [p]) this.ops.push({ p: q, m: 1, k, mir }); return this }
  cut(p: Prim, k = 0, mir = false): this { this.ops.push({ p, m: 2, k, mir }); return this }
  /** 收尾的位移或裁剪 */
  shape(f: (x: number, y: number, z: number, d: number) => number): this { const g = this.post; this.post = g ? (x, y, z, d) => f(x, y, z, g(x, y, z, d)) : f; return this }

  get box(): Box { return this.bounds.slice() as Box }
  get prim(): Prim { return fn(this.build(), this.box) }

  build(): F3 {
    const ops = this.ops, n = ops.length, post = this.post
    const F = ops.map(o => o.p.f), M = Uint8Array.from(ops, o => o.m), S = Uint8Array.from(ops, o => o.mir ? 1 : 0)
    const K = Float64Array.from(ops, o => o.k), X = Float64Array.from(ops, o => o.p.cx), Y = Float64Array.from(ops, o => o.p.cy), Z = Float64Array.from(ops, o => o.p.cz), R = Float64Array.from(ops, o => o.p.r)
    return (x, y, z) => {
      let d = 1e3
      const m = Math.abs(x)
      for (let i = 0; i < n; i++) {
        const px = S[i] ? m : x, k = K[i]!, ux = px - X[i]!, uy = y - Y[i]!, uz = z - Z[i]!, mode = M[i]!
        if (mode !== 2) {
          const reach = (mode === 0 ? d + k : k - d) + R[i]!
          if (reach <= 0 || ux * ux + uy * uy + uz * uz > reach * reach) continue
        }
        const e = F[i]!(px, y, z)
        if (mode === 0) { const h = k - Math.abs(d - e); d = (d < e ? d : e) - (h > 0 ? h * h / (4 * k) : 0) }
        else { const g = mode === 1 ? -e : e, h = k - Math.abs(d - g); d = (d > g ? d : g) + (h > 0 ? h * h / (4 * k) : 0) }
      }
      return post ? post(x, y, z, d) : d
    }
  }
}
