/** 眉、睫、须、碎发：每根是一条细长的三角带 */
import { emptyRaw, type Raw } from './part.ts'
import { clamp, type F3, type V3 } from './sdf.ts'
import { Bone, Mat } from './types.ts'

export const dice = (seed: number) => { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 } }
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** 自外侧向头轴投射，落在皮肤上。a 为方位角（0 为正前），返回位置与法线 */
export function onSkin(f: F3, a: number, y: number): { p: V3; n: V3 } {
  const s = Math.sin(a), c = Math.cos(a)
  let r = 0.17
  for (let i = 0; i < 40; i++) { const d = f(s * r, y, c * r); r -= d * 0.85; if (Math.abs(d) < 1e-5 || r < 0) break }
  const p: V3 = [s * r, y, c * r], e = 0.0012
  return { p, n: unit([f(p[0] + e, y, p[2]) - f(p[0] - e, y, p[2]), f(p[0], y + e, p[2]) - f(p[0], y - e, p[2]), f(p[0], y, p[2] + e) - f(p[0], y, p[2] - e)]) }
}

export interface Tuft {
  /** 根数，与采样范围：方位角与高度（头部坐标），左右对称 */
  n: number; a: readonly [number, number]; y: readonly [number, number]
  /** 某处生长的概率 */
  keep: (x: number, y: number, z: number) => number
  /** 走向，会压到皮肤切面上；rise 为离皮的程度 */
  dir: (x: number, y: number, z: number) => V3; rise: number
  len: (x: number, y: number, z: number) => number; width: number
  /** 末端的下垂 */
  sag?: number; seg?: number; stray?: number
}
/** base 为头部原点。thin 为根数的比例，bold 为粗细的倍率 */
export function grow(skin: F3, tufts: readonly Tuft[], base: V3, seed: number, thin = 1, bold = 1): Raw {
  const out = emptyRaw(), rnd = dice(seed)
  for (const t of tufts) {
    const goal = Math.round(t.n * thin), seg = t.seg ?? 2
    for (let k = 0, tries = 0; k < goal && tries < goal * 40; tries++) {
      const side = rnd() < 0.5 ? -1 : 1, a = (t.a[0] + (t.a[1] - t.a[0]) * rnd()), y = t.y[0] + (t.y[1] - t.y[0]) * rnd(), h = onSkin(skin, a * side, y), [x, , z] = h.p
      if (rnd() > t.keep(Math.abs(x), y, z)) continue
      k++
      const D = t.dir(Math.abs(x), y, z), st = t.stray ?? 0.25, d0: V3 = [D[0] * side + (rnd() - 0.5) * st, D[1] + (rnd() - 0.5) * st, D[2] + (rnd() - 0.5) * st], dn = d0[0] * h.n[0] + d0[1] * h.n[1] + d0[2] * h.n[2], d = unit([d0[0] - h.n[0] * dn, d0[1] - h.n[1] * dn, d0[2] - h.n[2] * dn])
      const L = t.len(Math.abs(x), y, z) * (0.7 + 0.6 * rnd()), s = unit([d[1] * h.n[2] - d[2] * h.n[1], d[2] * h.n[0] - d[0] * h.n[2], d[0] * h.n[1] - d[1] * h.n[0]]), w = t.width * bold * (0.75 + 0.5 * rnd()), o = out.pos.length / 3, tone = Math.round(rnd() * 255)
      for (let i = 0; i <= seg; i++) {
        const u = i / seg, lift = t.rise * u * (1 - 0.35 * u) * L + 0.0002, q = [0, 1, 2].map(e => h.p[e]! + base[e]! + d[e]! * L * u + h.n[e]! * lift - (e === 1 ? (t.sag ?? 0) * L * u * u : 0)), ww = w * (1 - u) ** 0.7
        for (const m of i === seg ? [0] : [-1, 1]) { for (let e = 0; e < 3; e++) { out.pos.push(q[e]! + s[e]! * ww * m * 0.5); out.nor.push(h.n[e]! + s[e]! * m * 0.7 + d[e]! * 0.2) } out.rig.push(Bone.HEAD, Bone.HEAD, 0, Mat.HAIR); out.paint.push(255, 255, tone, Math.round(clamp(u, 0, 1) * 255)) }
        if (i < seg - 1) out.idx.push(o + i * 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 3)
        else if (i === seg - 1) out.idx.push(o + i * 2, o + i * 2 + 2, o + i * 2 + 1)
      }
    }
  }
  return out
}
