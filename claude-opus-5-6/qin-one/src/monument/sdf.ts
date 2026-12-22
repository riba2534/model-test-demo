/** 距离场雕刻：以平滑并集捏出兽、像与飞鸟，再用表面网法网格化 */
import type { V3 } from './geo.ts'

export interface Sculpt { position: Float32Array; normal: Float32Array; index: Uint32Array; ao: Float32Array }
type F = (x: number, y: number, z: number) => number

export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
/** 变径胶囊 */
export function cone(a: V3, b: V3, r0: number, r1 = r0): F {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], bb = 1 / (bx * bx + by * by + bz * bz || 1)
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2]
    let h = (px * bx + py * by + pz * bz) * bb; h = h < 0 ? 0 : h > 1 ? 1 : h
    const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r0 + (r1 - r0) * h)
  }
}
/** 椭球（近似距离） */
export function ball(c: V3, r: V3): F {
  const m = Math.min(r[0], r[1], r[2])
  return (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.sqrt(a * a + b * b + d * d); return (k - 1) * (k < 1 ? m : (m + Math.min(1, 1 / k) * (Math.max(r[0], r[1], r[2]) - m) * 0.5)) }
}
export function slabBox(c: V3, h: V3, r = 0): F {
  return (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r, p = Math.max(a, 0), q = Math.max(b, 0), s = Math.max(d, 0); return Math.sqrt(p * p + q * q + s * s) + Math.min(Math.max(a, b, d), 0) - r }
}
/** 一组形体的平滑并集 */
export function blend(k: number, ...f: F[]): F { return (x, y, z) => { let d = 1e9; for (const g of f) d = smin(d, g(x, y, z), k); return d } }
/** 关于 x = 0 对称 */
export const mirror = (f: F): F => (x, y, z) => f(Math.abs(x), y, z)

/** 表面网法。lo、hi 为包围盒，cell 为体素边长 */
export function sculpt(f: F, lo: V3, hi: V3, cell: number): Sculpt {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1
  const D = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  // 先粗采样，远离表面的块直接填值
  const B = 4
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = B * cell * 0.5, d = f(lo[0] + i * cell + c, lo[1] + j * cell + c, lo[2] + k * cell + c), far = Math.abs(d) > B * cell * 1.25
    for (let c2 = k; c2 < Math.min(k + B, nz); c2++) for (let b = j; b < Math.min(j + B, ny); b++) for (let a = i; a < Math.min(i + B, nx); a++) D[at(a, b, c2)] = far ? d : f(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c2 * cell)
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], idx: number[] = []
  for (let k = 0; k + 1 < nz; k++) for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) {
    const o = at(i, j, k)
    let m = 0
    for (let c = 0; c < 8; c++) if (D[o + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)] < 0) m |= 1 << c
    if (m === 0 || m === 255) continue
    let x = 0, y = 0, z = 0, n = 0
    for (let c = 0; c < 8; c++) for (let e = 0; e < 3; e++) {
      const c2 = c | (1 << e)
      if (c2 === c || ((m >> c) & 1) === ((m >> c2) & 1)) continue
      const da = D[o + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)], db = D[o + (c2 & 1) + (c2 & 2 ? nx : 0) + (c2 & 4 ? nx * ny : 0)], t = da / (da - db)
      x += (c & 1) + (e === 0 ? t : 0); y += ((c >> 1) & 1) + (e === 1 ? t : 0); z += ((c >> 2) & 1) + (e === 2 ? t : 0); n++
    }
    id[o] = P.length / 3
    P.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (k + z / n) * cell)
  }
  const X = 1, Y = nx, Z = nx * ny
  for (let k = 1; k + 1 < nz; k++) for (let j = 1; j + 1 < ny; j++) for (let i = 1; i + 1 < nx; i++) {
    const o = at(i, j, k), s = D[o] < 0
    const q = (a: number, b: number) => { const v = [id[o - a - b], id[o - b], id[o], id[o - a]]; if (Math.min(...v) < 0) return; if (s) idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else idx.push(v[0], v[2], v[1], v[0], v[3], v[2]) }
    if (s !== D[o + X] < 0) q(Y, Z)
    if (s !== D[o + Y] < 0) q(Z, X)
    if (s !== D[o + Z] < 0) q(X, Y)
  }
  const position = new Float32Array(P), normal = new Float32Array(P.length), ao = new Float32Array(P.length / 3), e = cell * 0.4
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2], a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e)
    let u = a - b - c + d, v = -a - b + c + d, w = -a + b - c + d
    const l = Math.hypot(u, v, w) || 1; u /= l; v /= l; w /= l
    normal[i] = u; normal[i + 1] = v; normal[i + 2] = w
    const h = cell * 5, q = f(x + u * h, y + v * h, z + w * h)
    ao[i / 3] = Math.max(0.25, Math.min(1, q / h))
  }
  return { position, normal, index: new Uint32Array(idx), ao }
}
