/** 札甲：一片片带厚度、圆角、相互叠压的甲片，连同甲钉、甲带与包边 */
import { CUIRASS, PLATE } from './armor.ts'
import { emptyRaw, faced, type BoneFn, type Raw } from './part.ts'
import { Clay, clamp, curve, ell, type F3, type V3 } from './sdf.ts'
import { J } from './joints.ts'
import { Mat } from './types.ts'

const E = 0.0012
const grad = (f: F3, p: V3): [number, number, number] => { const [x, y, z] = p, a = f(x + E, y, z) - f(x - E, y, z), b = f(x, y + E, z) - f(x, y - E, z), c = f(x, y, z + E) - f(x, y, z - E), l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l] }
/** 落到曲面上，并退到开口（领、袖笼）之外 */
function settle(f: F3, cuts: readonly F3[], p: V3): V3 {
  let q = p
  for (let i = 0; i < 7; i++) {
    const n = grad(f, q), d = f(...q)
    q = [q[0] - n[0] * d, q[1] - n[1] * d, q[2] - n[2] * d]
    for (const c of cuts) { const e = c(...q); if (e < 0) { let g = grad(c, q); const k = g[0] * n[0] + g[1] * n[1] + g[2] * n[2]; g = [g[0] - n[0] * k, g[1] - n[1] * k, g[2] - n[2] * k]; const l = Math.max(0.3, Math.hypot(...g)); q = [q[0] - g[0] / l * e, q[1] - g[1] / l * e, q[2] - g[2] / l * e] } }
  }
  return q
}

/** 甲片的种类，写在附加通道里供着色器识别：胸腹固定片、下腹活动片、披膊片 */
type Sort = 0 | 1 | 2
interface Row { /** 片内 (u, v) ∈ [-1, 1] → 曲面附近的点，v 向上 */ at: (u: number, v: number) => V3; w: number; h: number; sort: Sort; /** 压在外面的一端：1 上端、-1 下端 */ lip: 1 | -1; seed: number }

/** 圆角矩形的轮廓 */
const outline = (w: number, h: number, r: number, k: number): [number, number][] => { const o: [number, number][] = []; for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]] as const) for (let i = 0; i < k; i++) { const a = (a0 + (k === 1 ? 0.5 : i / (k - 1))) * Math.PI / 2, c = k === 1 ? 0.6 : 1; o.push([sx * (w - r) + Math.cos(a) * r * c, sy * (h - r) + Math.sin(a) * r * c]) } return o }

function plate(out: Raw, f: F3, cuts: readonly F3[], row: Row, bone: BoneFn, fine: boolean): void {
  const c = row.at(0, 0)
  for (const q of cuts) if (q(...c) < -0.004) return
  const hw = row.w / 2, hh = row.h / 2, rig: [number, number, number] = [0, 0, 0], centre = settle(f, cuts, c), thick = 0.0024, jig = (n: number) => { const s = Math.sin(row.seed * 91.7 + n * 47.3) * 43758.5; return s - Math.floor(s) - 0.5 }
  bone(...centre, rig)
  const id = 1 + row.sort * 84 + Math.floor((jig(1) + 0.5) * 83), w8 = Math.round(rig[2] * 255), tilt = jig(2) * 0.0012, lift = jig(3) * 0.0007, spin = jig(4) * 0.03
  const put = (u: number, v: number, h: number, ao: number, lean: readonly [number, number] = [0, 0]): number => {
    const x = u + v * spin * hh / hw, y = v, p = settle(f, cuts, row.at(x, y)), n = grad(f, p)
    // 压在外面的一端翘起一层，片面略拱
    const out0 = 0.0012 + 0.0046 * (0.5 + 0.5 * v * row.lip) + 0.0013 * u + tilt * u + lift + 0.0016 * (1 - u * u) * (1 - v * v) + h
    out.pos.push(p[0] + n[0] * out0, p[1] + n[1] * out0, p[2] + n[2] * out0)
    const q = row.at(x + 0.1, y), q2 = row.at(x, y + 0.1), a = [q[0] - row.at(x, y)[0], q[1] - row.at(x, y)[1], q[2] - row.at(x, y)[2]], b = [q2[0] - row.at(x, y)[0], q2[1] - row.at(x, y)[1], q2[2] - row.at(x, y)[2]], la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1
    const s = -0.0032 * u / hw * 1 + lean[0], t = -0.0032 * v / hh - row.lip * 0.0023 / hh + lean[1], m = [n[0] + a[0]! / la * -(-s) + b[0]! / lb * t, n[1] + a[1]! / la * s + b[1]! / lb * t, n[2] + a[2]! / la * s + b[2]! / lb * t]
    out.nor.push(...m); out.rig.push(rig[0], rig[1], w8, Mat.PLATE); out.paint.push(ao, Math.round((clamp(u, -1, 1) * 0.5 + 0.5) * 255), Math.round((clamp(v, -1, 1) * 0.5 + 0.5) * 255), id)
    return out.pos.length / 3 - 1
  }
  const rim = outline(1, 1, 0.16, fine ? 3 : 1), n = rim.length, k = 1.4
  const base = rim.map(([u, v]) => put(u, v, -thick * 0.7, 120, [u * k * 1.3, v * k * 1.3])), top = rim.map(([u, v]) => put(u * (fine ? 0.985 : 0.97), v * (fine ? 0.985 : 0.97), thick * 0.45, 235, [u * k * 0.7, v * k * 0.7]))
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; out.idx.push(base[i]!, base[j]!, top[j]!, base[i]!, top[j]!, top[i]!) }
  let last = top
  if (fine) { last = rim.map(([u, v]) => put(u * 0.93, v * 0.93, thick, 255)); for (let i = 0; i < n; i++) { const j = (i + 1) % n; out.idx.push(top[i]!, top[j]!, last[j]!, top[i]!, last[j]!, last[i]!) } }
  if (fine) { const mid = put(0, 0, thick, 255); for (let i = 0; i < n; i++) out.idx.push(last[i]!, last[(i + 1) % n]!, mid) } else out.idx.push(last[0]!, last[1]!, last[2]!, last[0]!, last[2]!, last[3]!)
  if (!fine) return
  // 甲钉：小圆丘；甲带：凸起的一道
  const bump = (u: number, v: number, ru: number, rv: number, h: number, m: number, seg: number, tint: number) => {
    const o = out.pos.length / 3, p0 = settle(f, cuts, row.at(u, v)), nn = grad(f, p0), at = (a: number, b: number, up: number, spread: number) => {
      const p = settle(f, cuts, row.at(u + a, v + b)), lv = 0.0012 + 0.0046 * (0.5 + 0.5 * v * row.lip) + 0.0013 * u + tilt * u + lift + 0.0016 * (1 - u * u) * (1 - v * v) + thick
      out.pos.push(p[0] + nn[0] * (lv + up), p[1] + nn[1] * (lv + up), p[2] + nn[2] * (lv + up))
      const d = [p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]], l = Math.hypot(...d) || 1; out.nor.push(nn[0] + d[0]! / l * spread, nn[1] + d[1]! / l * spread, nn[2] + d[2]! / l * spread)
      out.rig.push(rig[0], rig[1], w8, m); out.paint.push(up > 0 ? 255 : 150, tint, Math.round(clamp(b / rv * 0.5 + 0.5, 0, 1) * 255), 0)
    }
    for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832; at(Math.cos(a) * ru, Math.sin(a) * rv, -0.0003, 1.6) }
    for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832; at(Math.cos(a) * ru * 0.66, Math.sin(a) * rv * 0.78, h * 0.8, 0.6) }
    at(0, 0, h, 0)
    for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; out.idx.push(o + i, o + j, o + seg + j, o + i, o + seg + j, o + seg + i, o + seg + i, o + seg + j, o + seg * 2) }
  }
  const pin = (u: number, v: number) => { for (const q of cuts) if (q(...row.at(u, v)) < 0.006) return; bump(u, v, 0.0026 / hw, 0.0026 / hh, 0.0014, Mat.BRONZE, 6, 0) }
  pin(-0.62, 0.55); pin(0.62, 0.55); pin(-0.62, -0.42); pin(0.62, -0.42)
  for (const q of cuts) if (q(...row.at(0, 0.6)) < 0.004) return
  if (row.sort === 0) { bump(-0.2, 0.52, 0.0019 / hw, 0.0058 / hh, 0.0016, Mat.CORD, 6, 0); bump(0.2, 0.52, 0.0019 / hw, 0.0058 / hh, 0.0016, Mat.CORD, 6, 0) }
  else bump(0, 0.16, 0.0031 / hw, 0.0125 / hh, 0.0019, Mat.CORD, 8, 0)
}

/** 沿一圈点的软包边 */
function piping(out: Raw, pts: V3[], r: number, seg: number, mat: number, bone: BoneFn, closed = true): void {
  const n = pts.length, o = out.pos.length / 3, rig: [number, number, number] = [0, 0, 0], c = pts.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n] as V3, [0, 0, 0] as V3)
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!, b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...T) || 1, t = T.map(v => v / l)
    let u = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; const d = u[0]! * t[0]! + u[1]! * t[1]! + u[2]! * t[2]!; u = u.map((v, k) => v - t[k]! * d); const ul = Math.hypot(...u) || 1; u = u.map(v => v / ul)
    const w = [t[1]! * u[2]! - t[2]! * u[1]!, t[2]! * u[0]! - t[0]! * u[2]!, t[0]! * u[1]! - t[1]! * u[0]!]
    bone(...p, rig)
    for (let k = 0; k < seg; k++) { const q = k / seg * 6.2832, x = Math.cos(q), y = Math.sin(q); for (let e = 0; e < 3; e++) { out.pos.push(p[e]! + (u[e]! * x + w[e]! * y) * r); out.nor.push(u[e]! * x + w[e]! * y) } out.rig.push(rig[0], rig[1], Math.round(rig[2] * 255), mat); out.paint.push(235, 0, 0, 0) }
    if (closed || i < n - 1) for (let k = 0; k < seg; k++) { const j = (i + 1) % n, k1 = (k + 1) % seg; out.idx.push(o + i * seg + k, o + j * seg + k, o + j * seg + k1, o + i * seg + k, o + j * seg + k1, o + i * seg + k1) }
  }
}
/** 两个曲面的交线：绕 c 一周，方向由 e1、e2 张成 */
function seam(f: F3, g: F3, c: V3, e1: V3, e2: V3, R: number, n: number): V3[] {
  return Array.from({ length: n }, (_, i) => {
    const a = i / n * Math.PI * 2
    let p: V3 = [c[0] + (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)) * R, c[1] + (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)) * R, c[2] + (e1[2] * Math.cos(a) + e2[2] * Math.sin(a)) * R]
    for (let k = 0; k < 40; k++) for (const h of [g, f]) { const m = grad(h, p), d = h(...p) * 0.8; p = [p[0] - m[0] * d, p[1] - m[1] * d, p[2] - m[2] * d] }
    return p
  })
}

const NECK = new Clay().add(ell([0, 1.49, 0.012], [0.088, 0.077, 0.093])).add(ell([0, 1.478, 0.1], [0.066, 0.066, 0.064]), 0.02).build()
const armhole = (x: number, y: number, z: number) => Math.hypot(Math.abs(x) - 0.262, y - 1.385, z + 0.012) - 0.098
/** 领与袖笼的包边 */
const HOLES = [NECK, armhole] as const

/** 身甲。f 为甲身外形 */
export function cuirassPlates(f: F3, bone: BoneFn, fine: boolean): Raw {
  const out = emptyRaw(), A = curve(CUIRASS, 1), B = curve(CUIRASS, 2), C = curve(CUIRASS, 3), da = Math.PI * 2 / PLATE.cols
  const at = (y: number, a: number): V3 => [A(y) * Math.sin(a), y, B(y) * Math.cos(a) + C(y)]
  const row = (y0: number, y1: number, lip: 1 | -1, sort: Sort, k: number) => {
    const mid = (y0 + y1) / 2, h = y1 - y0
    for (let c = 0; c < PLATE.cols; c++) {
      const a0 = c * da, w = da * Math.hypot(A(mid) * Math.cos(a0), B(mid) * Math.sin(a0))
      plate(out, f, HOLES, { at: (u, v) => at(mid + v * h / 2, a0 + u * da * 0.515), w: w * 1.03, h, sort, lip, seed: k * 31 + c }, bone, fine)
    }
  }
  const lap = 0.009
  for (let r = 0; r < 8; r++) { const y = PLATE.waist + r * PLATE.up; row(y - (r ? lap : 0), Math.min(1.478, y + PLATE.up), -1, 0, r) }
  for (let r = 0; r < 5; r++) { const y = PLATE.waist - r * PLATE.down, lo = Math.max(0.79, y - PLATE.down); if (y - lo > 0.012) row(lo, y + (r ? lap : 0), 1, 1, 20 + r) }
  const n = fine ? 40 : 20, seg = fine ? 7 : 4, g = (d: number): F3 => (x, y, z) => f(x, y, z) - d
  piping(out, seam(g(0.004), NECK, [0, 1.47, 0.02], [1, 0, 0], [0, -0.15, 1], 0.09, n), 0.0052, seg, Mat.LEATHER, bone)
  for (const s of [1, -1]) piping(out, seam(g(0.004), (x, y, z) => x * s < 0 ? 0.1 : armhole(x, y, z), [0.185 * s, 1.385, -0.012], [0, 1, 0], [0, 0, 1], 0.095, n), 0.005, seg, Mat.LEATHER, bone)
  piping(out, Array.from({ length: n * 2 }, (_, i) => { const p = at(0.79, i / n * Math.PI); return [p[0] * 1.02, p[1], p[2] * 1.02] as V3 }), 0.0055, seg, Mat.LEATHER, bone)
  return out
}

/** 披膊（左侧）：随上臂的筒甲，上接肩头 */
export function pauldronPlates(f: F3, bone: BoneFn, fine: boolean): Raw {
  const out = emptyRaw(), S = J.shoulder, d: V3 = [J.elbow[0] - S[0], J.elbow[1] - S[1], J.elbow[2] - S[2]], l = Math.hypot(...d), t: V3 = [d[0] / l, d[1] / l, d[2] / l], cols = 9, da = Math.PI * 2 / cols
  // 截面两轴：e 朝前，o 朝外
  const k = t[2], el = Math.hypot(-k * t[0], -k * t[1], 1 - k * k), e: V3 = [-k * t[0] / el, -k * t[1] / el, (1 - k * k) / el], o: V3 = [e[1] * t[2] - e[2] * t[1], e[2] * t[0] - e[0] * t[2], e[0] * t[1] - e[1] * t[0]], sg = o[0] < 0 ? -1 : 1
  const at = (s: number, a: number): V3 => {
    // 肩头处收拢：越过肩点后绕向颈侧
    const r = 0.078, over = clamp(-s / 0.09, 0, 1), c = Math.cos(a), n = Math.sin(a) * sg
    const p: V3 = [S[0] + t[0] * s + (e[0] * n + o[0] * sg * c) * r, S[1] + t[1] * s + (e[1] * n + o[1] * sg * c) * r, S[2] + t[2] * s + (e[2] * n + o[2] * sg * c) * r]
    return over > 0 ? [p[0] - over * 0.085, p[1] + over * 0.035 * c, p[2]] : p
  }
  // 腋下留空：只铺外侧的七列
  for (let r = 0; r < 6; r++) {
    const s0 = 0.196 - (r + 1) * PLATE.arm, s1 = 0.196 - r * PLATE.arm
    if (s0 < -0.085) break
    for (let c = 0; c < cols; c++) {
      const a0 = (c - (cols - 1) / 2) * da
      if (Math.abs(a0) > 2.55 || (s0 < -0.02 && Math.abs(a0) > 1.8)) continue
      // v 向上即 s 减小；下排压上排
      plate(out, f, [], { at: (u, v) => at((s0 + s1) / 2 - v * (PLATE.arm / 2 + 0.0045), a0 + u * da * 0.515), w: 0.078 * da * 1.03, h: PLATE.arm + 0.009, sort: 2, lip: 1, seed: 400 + r * 17 + c }, bone, fine)
    }
  }
  piping(out, Array.from({ length: fine ? 32 : 14 }, (_, i) => at(0.198, i / (fine ? 32 : 14) * Math.PI * 2)).map(p => settle(f, [], p)), 0.005, fine ? 7 : 4, Mat.LEATHER, bone)
  return faced(out)
}
