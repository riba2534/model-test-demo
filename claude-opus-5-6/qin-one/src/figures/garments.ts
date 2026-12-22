/** 步卒的衣：下裙、衣身与袖，由布料模拟得出（cloth.ts） */
import { band, drape, sheet, type Cloth, type Skin } from './cloth.ts'
import { J } from './joints.ts'
import { cap, Clay, clamp, curve, lerp, loft, smooth, type F3, type V3 } from './sdf.ts'

type Keys = readonly (readonly [number, number, number, number])[]
const ring = (keys: Keys): ((y: number, a: number) => V3) => { const A = curve(keys, 1), B = curve(keys, 2), C = curve(keys, 3); return (y, a) => [A(y) * Math.sin(a), y, B(y) * Math.cos(a) + C(y)] }

/** 衣下的身体：躯干、髋腿与上臂根部 */
const BODY: Keys = [[0.78, 0.15, 0.118, 0], [0.9, 0.158, 0.122, 0], [1.02, 0.14, 0.106, 0.004], [1.14, 0.15, 0.111, 0.004], [1.25, 0.163, 0.118, 0.004], [1.34, 0.163, 0.112, 0], [1.4, 0.148, 0.097, -0.006], [1.45, 0.105, 0.08, -0.012], [1.5, 0.064, 0.064, -0.018]]
const legs = (): Clay => new Clay().add(cap([0.09, 0.86, 0], [0.097, 0.42, 0.004], 0.082, 0.066), 0, true)
const torso = (): Clay => new Clay().add(loft(BODY, 0.01)).add(legs().prim, 0.03).add(cap([0.12, 1.412, -0.012], [0.146, 1.37, -0.012], 0.05, 0.046), 0.05, true)

export const HEM = 0.43
/** 下裙。armored：上段罩在甲内 */
function skirtCloth(seed: number, armored: F3 | null): Cloth {
  const top = armored ? 0.97 : 1.02, drop = top - HEM, r = ring([[HEM, 0.262, 0.228, 0.004], [0.6, 0.235, 0.198, 0.004], [0.8, 0.196, 0.158, 0.004], [0.95, 0.164, 0.13, 0.004], [1.03, 0.153, 0.119, 0.004]])
  return drape({ rows: 132, cols: 288, seed, pleats: 10, at: (t, a) => r(top - drop * t, a), length: drop * 1.035, girth: t => lerp(armored ? 1.06 : 1.13, 1.74, smooth(0, 1, t) * 0.4 + t * 0.6), body: torso().build(), ...(armored ? { shell: { from: 0.785, f: armored } } : {}) })
}
/** 右衽：外襟的直边落在右前，自腰至下摆 */
const FLAP = -0.62
export function skirtSkin(seed: number, armored: F3 | null): Skin {
  const c = skirtCloth(seed, armored), { rows, cols, pos } = c
  // 外襟压在内襟上，边缘处高出一层
  for (let j = 0; j <= rows; j++) { const t = j / rows, a0 = FLAP - 0.12 * t; for (let i = 0; i < cols; i++) { const a = i / cols * 6.283185, d = ((a - a0) % 6.283185 + 9.424778) % 6.283185 - 3.141593, k = d > 0 ? 0.0055 * (1 - smooth(0, 0.7, d)) * smooth(0.02, 0.15, t) : 0; if (k) { const o = (j * cols + i) * 3, l = Math.hypot(pos[o]!, pos[o + 2]!); pos[o]! += pos[o]! / l * k; pos[o + 2]! += pos[o + 2]! / l * k } } }
  const s = sheet(c)
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const q = (j * cols + i) * 4; s.ch[q + 3] = 0.5 + (j / rows - 0.956) * 1.1; s.ch[q + 2] = j / rows }
  s.trims = lod => [band(c, u => [lerp(armored ? 0.3 : 0.01, 0.985, u), FLAP - 0.12 * u], 56, 0.013, 0.0032, [0, 0.5, 1], lod)]
  return s
}

/** 交领在衣身上的走向：自后颈绕颈侧，斜过胸前到对侧腰间 */
const COLLAR: Keys = [[0, -0.012, -3.1416, 0], [0.16, -0.01, -2.1, 0], [0.3, 0.005, -1.25, 0], [0.42, 0.075, -0.72, 0], [0.56, 0.205, -0.24, 0], [0.74, 0.45, 0.26, 0], [1, 0.97, 0.7, 0]], COLLAR_T = curve(COLLAR, 1), COLLAR_A = curve(COLLAR, 2)
const collar = (side: 1 | -1) => (s: number): readonly [number, number] => [COLLAR_T(s), -COLLAR_A(s) * side]
/** 不披甲者的衣身：肩上披下，束进腰带 */
export function bodiceSkin(seed: number): Skin {
  const r = ring([[1.02, 0.15, 0.116, 0.004], [1.1, 0.168, 0.128, 0.004], [1.25, 0.182, 0.136, 0.004], [1.34, 0.19, 0.13, 0], [1.4, 0.182, 0.112, -0.006], [1.435, 0.15, 0.098, -0.01], [1.465, 0.1, 0.086, -0.015], [1.495, 0.0705, 0.0715, -0.018]])
  const c = drape({ rows: 128, cols: 264, seed, pleats: 9, at: (t, a) => { const y = 1.495 - 0.475 * (t < 0.24 ? t * 0.75 : 0.18 + (t - 0.24) * 0.82 / 0.76); return r(y, a) }, length: 0.575, girth: t => t < 0.2 ? lerp(0.45, 0.985, smooth(0, 0.2, t)) : lerp(0.985, 1.13, smooth(0.2, 0.9, t)), body: torso().build(), hold: true, soft: 1.3 })
  const s = sheet(c), { rows, cols } = c
  const L = Array.from({ length: 60 }, (_, i) => collar(1)(0.24 + 0.5 * i / 59)), edge = (a: number) => { let q = 0; for (let i = 1; i < 60; i++) if ((L[i]![1] - a) * (L[i - 1]![1] - a) <= 0) q = L[i]![0]; return q }
  // 领口开成 V 形，露出里面的中衣（infantry.ts 的 collars）
  const gone = (v: number) => { const j = Math.floor(v / cols), a = Math.abs((((v % cols) / cols * 6.283185 + 3.141593) % 6.283185) - 3.141593); return a < 1.25 && j / rows < edge(Math.max(a, 0.004)) - 0.004 }, I: number[] = []
  for (let k = 0; k < s.tri.idx.length; k += 3) { const [x, y, z] = [s.tri.idx[k]!, s.tri.idx[k + 1]!, s.tri.idx[k + 2]!]; if (!(gone(x) && gone(y) && gone(z))) I.push(x, y, z) }
  s.tri = { pos: s.tri.pos, idx: Uint32Array.from(I) }
  s.trims = lod => [band(c, u => collar(-1)(u * 0.645), 60, 0.0195, 0.0035, [0, 0.5, 1], lod), band(c, collar(1), 90, 0.021, 0.0075, [0, 0.5, 1], lod)]
  return s
}

const WRIST: V3 = [0.289, 0.892, 0.029]
/** 左袖（右袖镜像时另取种子）。肩口藏在衣身或甲内，袖口收在腕上 */
export function sleeveSkin(seed: number): Skin {
  const pts: V3[] = [[0.05, 1.4, -0.012], [0.17, 1.391, -0.012], J.elbow, WRIST], L: number[] = [0]
  for (let i = 1; i < 4; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1], pts[i]![2] - pts[i - 1]![2]))
  const all = L[3]!, raw = (s: number): V3 => { let i = 0; while (i < 2 && s > L[i + 1]!) i++; const u = (s - L[i]!) / (L[i + 1]! - L[i]!); return [0, 1, 2].map(k => lerp(pts[i]![k]!, pts[i + 1]![k]!, u)) as unknown as V3 }
  const mid = (s: number): V3 => { const o = [0, 0, 0]; for (let k = -3; k <= 3; k++) { const p = raw(clamp(s + k * 0.012, -0.05, all + 0.05)); for (let e = 0; e < 3; e++) o[e]! += p[e]! / 7 } return o as unknown as V3 }
  const at = (t: number, a: number): V3 => {
    const s = t * all, c = mid(s), p = mid(s - 0.01), q = mid(s + 0.01), T = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...T), u = T.map(v => v / l)
    // 横截面以前后方向为一轴
    let e = [-u[2]! * u[0]!, -u[2]! * u[1]!, 1 - u[2]! * u[2]!]; const el = Math.hypot(...e); e = e.map(v => v / el)
    const f = [u[1]! * e[2]! - u[2]! * e[1]!, u[2]! * e[0]! - u[0]! * e[2]!, u[0]! * e[1]! - u[1]! * e[0]!], r = t < 0.2 ? lerp(0.05, 0.061, smooth(0, 0.2, t)) : lerp(0.061, 0.049, smooth(0.3, 1, t)), ca = Math.cos(a) * r, sa = -Math.sin(a) * r
    return [c[0] + e[0]! * ca + f[0]! * sa, c[1] + e[1]! * ca + f[1]! * sa, c[2] + e[2]! * ca + f[2]! * sa]
  }
  const arm = new Clay().add(cap([0.06, 1.4, -0.012], [0.172, 1.391, -0.012], 0.045, 0.049)).add(cap([0.172, 1.391, -0.012], J.elbow, 0.049, 0.043), 0.02).add(cap(J.elbow, WRIST, 0.044, 0.034), 0.02).build()
  const c = drape({ rows: 160, cols: 104, seed, pleats: 7, at, length: all * 1.075, girth: t => 6.2832 * (t < 0.2 ? lerp(0.051, 0.064, smooth(0, 0.2, t)) : lerp(0.068, 0.0525, smooth(0.34, 1, t))), body: arm, gap: 0.005, hold: true, soft: 1.2, seconds: 1.3 })
  const s = sheet(c), { rows, cols } = c
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) { const q = (j * cols + i) * 4; s.ch[q + 2] = 0.3 }
  // 袖口的缘边，袖身收在它底下
  s.tri = { pos: s.tri.pos, idx: s.tri.idx.slice(0, Math.round(rows * 0.972) * cols * 6) }
  s.trims = lod => [band(c, u => [0.962, u * 6.283185], 48, 0.0175, 0.0026, [0, 0.5, 1], lod, 4)]
  return s
}
