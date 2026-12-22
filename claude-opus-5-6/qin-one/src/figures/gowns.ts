/** 文吏的深衣：跪坐时铺开的下裳与宽袖，由布料模拟得出（cloth.ts）。坐标仍按站姿给出 */
import { band, drape, sheet, type Skin } from './cloth.ts'
import { sub3, unit } from './human.ts'
import { SIT, type ArmPose } from './poses.ts'
import { box, cap, Clay, clamp, ell, lerp, loft, smooth, type F3, type V3 } from './sdf.ts'

const G = -SIT // 站姿坐标里的地面高度
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** 跪坐的身体：躯干、压在小腿上的大腿与臀 */
export const kneeling = (): Clay => new Clay()
  .add(loft([[0.86, 0.15, 0.12, -0.03], [1.02, 0.14, 0.106, 0.004], [1.14, 0.15, 0.111, 0.004], [1.25, 0.163, 0.118, 0.004], [1.34, 0.163, 0.112, 0], [1.42, 0.13, 0.09, -0.008]], 0.01))
  .add(ell([0, 0.885, -0.09], [0.172, 0.12, 0.15]), 0.05)
  .add(cap([0.085, 0.925, 0.02], [0.132, 0.822, 0.35], 0.096, 0.08), 0.04, true)
  .add(cap([0.132, 0.765, 0.36], [0.092, 0.745, -0.2], 0.062, 0.048), 0.03, true)

/** 膝上摊开的简册大致所占的位置 */
export const TRAY: V3 = [0.025, 0.951, 0.3]
export const tray = (): Clay => new Clay().add(box(TRAY, [0.245, 0.006, 0.118], 0.004, [9, 0, 0]))

/** 外襟的直边 */
const FLAP = -0.5
/** 下裳：自腰披过双膝，四周垂到地面 */
export function lapSkin(seed: number): Skin {
  const body = kneeling().build(), solid: F3 = (x, y, z) => Math.min(body(x, y, z), y - G - 0.004), T0 = 0.6, top = 1.036
  // 各方位上腿的外缘
  const rim = (a: number, d: number): [number, number] => { const s = Math.sin(a), c = Math.cos(a), k = 1 / Math.pow(Math.pow(Math.abs(s) / 0.285, 2.6) + Math.pow(Math.abs(c) / (c > 0 ? 0.44 : 0.36), 2.6), 1 / 2.6) + d; return [s * k, c * k] }
  const at = (t: number, a: number): V3 => {
    const w: V3 = [0.153 * Math.sin(a), top, 0.119 * Math.cos(a) + 0.004], yo = 0.925
    if (t < T0) { const s = t / T0, [x, z] = rim(a, 0), q = Math.sin(s * 1.57); return [lerp(w[0], x, s), top - (top - yo) * s ** 1.7 + 0.03 * q * (1 - s) * smooth(0, 0.3, Math.cos(a)), lerp(w[2], z, s)] }
    const s = (t - T0) / (1 - T0), [x, z] = rim(a, 0.012 + 0.05 * s)
    return [x, lerp(yo, G + 0.012, s), z]
  }
  const c = drape({ rows: 116, cols: 352, seed, pleats: 15, at, length: 0.54, reach: a => 0.93 + 0.13 * smooth(0.1, 1, Math.cos(a)) + 0.03 * smooth(0, 1, -Math.cos(a)), girth: t => lerp(0.98, 2.95, smooth(-0.1, 0.95, t)), body: solid, gap: 0.006, soft: 1.2, seconds: 1.5 })
  const { rows, cols, pos } = c
  for (let j = 0; j <= rows; j++) { const t = j / rows; for (let i = 0; i < cols; i++) { const a = i / cols * 6.283185, d = ((a - FLAP) % 6.283185 + 9.424778) % 6.283185 - 3.141593, k = d > 0 ? 0.0055 * (1 - smooth(0, 0.5, d)) * smooth(0.02, 0.15, t) : 0; if (k) { const o = (j * cols + i) * 3; pos[o + 1]! += k * 0.8; pos[o + 2]! += k * 0.6 } } }
  const s = sheet(c)
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const q = (j * cols + i) * 4; s.ch[q + 3] = 0.5 + (j / rows - 0.925) * 1.1; s.ch[q + 2] = j / rows }
  s.trims = lod => [band(c, u => [lerp(0.02, 0.985, u), FLAP], 60, 0.021, 0.003, [0, 0.5, 1], lod)]
  return s
}

/** 宽袖：袖口开得很大，垂在前臂之下 */
export function broadSkin(p: ArmPose, side: 1 | -1, seed: number): Skin {
  const u = unit(sub3(p.H, p.E)), W: V3 = [p.H[0] - u[0] * 0.062, p.H[1] - u[1] * 0.062, p.H[2] - u[2] * 0.062], S: V3 = [side * 0.168, 1.384, -0.012]
  const pts: V3[] = [[side * 0.05, 1.4, -0.012], S, p.E, W], L: number[] = [0]
  for (let i = 1; i < 4; i++) L.push(L[i - 1]! + Math.hypot(...sub3(pts[i]!, pts[i - 1]!)))
  const all = L[3]!, raw = (s: number): V3 => { let i = 0; while (i < 2 && s > L[i + 1]!) i++; const k = (s - L[i]!) / (L[i + 1]! - L[i]!); return [0, 1, 2].map(e => lerp(pts[i]![e]!, pts[i + 1]![e]!, k)) as unknown as V3 }
  const mid = (s: number): V3 => { const o = [0, 0, 0]; for (let k = -4; k <= 4; k++) { const q = raw(clamp(s + k * 0.014, -0.05, all + 0.05)); for (let e = 0; e < 3; e++) o[e]! += q[e]! / 9 } return o as unknown as V3 }
  const tS = L[1]! / all, tE = L[2]! / all
  /** 截面的半高：肩窄，肘以下渐阔 */
  const tall = (t: number) => t < tS ? lerp(0.046, 0.053, t / tS) : t < tE ? lerp(0.053, 0.1, smooth(tS, tE, t)) : lerp(0.1, 0.152, smooth(tE, 1, t)), wide = (t: number) => t < tS ? lerp(0.05, 0.057, t / tS) : lerp(0.057, 0.05, smooth(tS, 1, t))
  const at = (t: number, a: number): V3 => {
    const c = mid(t * all), T = unit(sub3(mid(t * all + 0.01), mid(t * all - 0.01))), dn = T[1], d = unit([dn * T[0], -1 + dn * T[1], dn * T[2]]), f = cross(d, T), h = tall(t), w = wide(t), off = h - 0.053
    return [0, 1, 2].map(e => c[e]! + d[e]! * (off + h * Math.cos(a)) + f[e]! * w * Math.sin(a)) as unknown as V3
  }
  const lap = kneeling().build(), pad = tray().build(), arm = new Clay().add(cap(pts[0]!, S, 0.04, 0.043)).add(cap(S, p.E, 0.043, 0.043), 0.02).add(cap(p.E, p.H, 0.042, 0.031), 0.02).add(ell(p.H, [0.045, 0.045, 0.045]), 0.01).build()
  // 袖袋里垫一片薄隔层，免得垂下的两层布互相穿过
  const l = Math.hypot(...sub3(W, p.E)), nl = Math.hypot(u[0], u[2]), nx = u[2] / nl, nz = -u[0] / nl
  const web: F3 = (x, y, z) => { const q = x - p.E[0], w = z - p.E[2], s = (q * u[0] + w * u[2]) / (nl * nl), under = p.E[1] + u[1] * s - y; return Math.max(Math.abs(q * nx + w * nz) - 0.004, under - lerp(0.075, 0.175, clamp(s / l, 0, 1)), -s, s - l - 0.03, -under) }
  const solid: F3 = (x, y, z) => Math.min(arm(x, y, z), lap(x, y, z) - 0.018, pad(x, y, z) - 0.004, web(x, y, z))
  const c = drape({ rows: 132, cols: 136, seed, pleats: 7, at, length: all * 1.08, pin: tS * 0.96, girth: t => 3.1416 * (3 * (tall(t) + wide(t)) - Math.sqrt((3 * tall(t) + wide(t)) * (tall(t) + 3 * wide(t)))) * lerp(1, 1.4, smooth(tS, tE + 0.1, t)), body: solid, gap: 0.005, soft: 1.3, seconds: 1.4 })
  const s = sheet(c), { rows, cols } = c
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const q = (j * cols + i) * 4; s.ch[q + 2] = 0.3 }
  s.tri = { pos: s.tri.pos, idx: s.tri.idx.slice(0, Math.round(rows * 0.965) * cols * 6) }
  s.trims = lod => [band(c, k => [0.955, k * 6.283185], 64, 0.0235, 0.0028, [0, 0.5, 1], lod, 4)]
  return s
}
