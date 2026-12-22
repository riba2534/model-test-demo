/** 裁缝铺：宽袖、长袍、衣身等各人物共用的服饰 */
import { limbBone, mix3, sub3, unit } from './human.ts'
import type { BoneFn, Part } from './part.ts'
import { cap, Clay, ell, fn, loft, ring, smooth, tube, type V3 } from './sdf.ts'
import { Bone, Mat } from './types.ts'
import type { ArmPose } from './poses.ts'

/** 不穿甲的衣身 */
export const TORSO: [number, number, number, number][] = [[0.9, 0.17, 0.135, 0.004], [1.03, 0.16, 0.122, 0.004], [1.14, 0.168, 0.124, 0.004], [1.25, 0.181, 0.13, 0.004], [1.34, 0.179, 0.124, 0], [1.4, 0.157, 0.108, -0.006], [1.445, 0.108, 0.09, -0.012], [1.475, 0.078, 0.076, -0.015], [1.5, 0.069, 0.069, -0.018]]

export const wider = (k: readonly (readonly [number, number, number, number])[], d: number, front = 0) => k.map(([y, a, b, c]) => [y, a + d, b + d + front * 0.5, c + front * 0.5] as [number, number, number, number])

/** 宽袖：前臂下垂出袋形袖身。drop 为垂量 */
export function wideSleeve(p: ArmPose, side: 1 | -1, o: { r?: [number, number, number]; drop: number; tris: readonly number[]; name: string; h?: number; mat?: number; open?: number; gold?: number }): Part {
  const [r0, r1, r2] = o.r ?? [0.066, 0.074, 0.062], u = unit(sub3(p.H, p.E)), l = Math.hypot(...sub3(p.H, p.E)), end = l - (o.open ?? 0.05), W: V3 = [p.E[0] + u[0] * end, p.E[1] + u[1] * end, p.E[2] + u[2] * end]
  const c = new Clay()
  c.add(cap(p.S, p.E, r0, r1)).add(cap([p.S[0] - side * 0.085, p.S[1] + 0.03, p.S[2] - 0.006], [p.S[0] - side * 0.02, p.S[1] + 0.004, p.S[2]], r0 * 0.66, r0 * 0.88), 0.05)
  c.add(cap(p.E, W, r1, r2), 0.03)
  // 垂袋：沿前臂的下缘布幕
  const a = mix3(p.E, W, 0.05), n: V3 = unit([u[2], 0, -u[0]])
  for (let i = 0; i < 4; i++) { const t = i / 3, q = mix3(a, W, t), d = o.drop * (0.62 + 0.38 * Math.sin(1.2 + t * 1.5)); c.add(cap([q[0], q[1] - 0.02, q[2]], [q[0], q[1] - d, q[2]], 0.06, 0.045, n, 0.55), 0.055) }
  c.shape((x, y, z, d) => {
    const q = (x - p.E[0]) * u[0] + (z - p.E[2]) * u[2], w = (x - q * u[0]) * n[0] + z * n[2]
    return d - 0.0045 * Math.sin(q * 62 + y * 14 + w * 20) * smooth(0.02, -0.14, y - p.E[1]) - 0.003 * Math.sin(y * 85 + q * 40)
  })
  c.shape((x, y, z, d) => Math.max(d, (x - W[0]) * u[0] + (y - W[1]) * u[1] * 0.35 + (z - W[2]) * u[2]))
  const lim = limbBone(p.S, p.E, p.H, Bone.TORSO, side > 0 ? Bone.ARM_L : Bone.ARM_R, side > 0 ? Bone.FORE_L : Bone.FORE_R)
  return { name: o.name, mat: o.mat ?? Mat.ROBE, f: c.build(), box: c.box, h: o.h ?? 0.009, tris: o.tris, bone: lim, paint: (x, y, z, q) => { q[2] = 0.5 + ((x - W[0]) * u[0] + (y - W[1]) * u[1] * 0.35 + (z - W[2]) * u[2] + 0.034) * 5; q[1] = o.gold ?? 0 } }
}

/** 交领衣身：前襟开成 V 形 */
export const gownBody = (keys: readonly (readonly [number, number, number, number])[], fold = 0.0035): Clay => new Clay().add(loft(keys, 0.01, (y, a) => fold * Math.sin(a * 11 + y * 26) * smooth(1.34, 1.1, y)))
  .sub(ell([0, 1.53, 0.0], [0.078, 0.075, 0.09]), 0.006).sub(fn((x, y, z) => z < 0 ? 0.05 : (Math.abs(x + 0.006) - (y - 1.345) * 0.42) * 0.92, [-0.12, 1.33, 0, 0.12, 1.52, 0.2]), 0.006)

/** 腰带一圈 */
export function sash(y0: number, y1: number, keys: readonly (readonly [number, number, number, number])[], out = 0.008): Clay {
  const at = (y: number) => { let i = 0; while (i < keys.length - 2 && y > keys[i + 1]![0]) i++; const a = keys[i]!, b = keys[i + 1]!, t = (y - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t] as const }
  const a = at(y0), b = at(y1), m = at((y0 + y1) / 2)
  return new Clay().add(loft([[y0, a[0] + out, a[1] + out, a[2]], [(y0 + y1) / 2, m[0] + out + 0.002, m[1] + out + 0.002, m[2]], [y1, b[0] + out, b[1] + out, b[2]]], 0.004)).sub(loft([[y0 - 0.03, a[0] - 0.01, a[1] - 0.01, a[2]], [y1 + 0.03, b[0] - 0.01, b[1] - 0.01, b[2]]], 0))
}

/** 颏下系缨 */
export const chinCord = (r = 0.0036, y = 0.05): Clay => new Clay().add(tube([[0.066, y, 0.035], [0.074, 0.0, 0.026], [0.069, -0.05, 0.03], [0.045, -0.096, 0.036], [0, -0.123, 0.052]], r), 0.002, true).add(tube([[0.002, -0.124, 0.054], [0.006, -0.155, 0.066], [0.004, -0.19, 0.068]], r), 0.003).add(tube([[-0.002, -0.124, 0.054], [-0.009, -0.15, 0.067], [-0.01, -0.18, 0.07]], r), 0.003).add(ell([0, -0.126, 0.055], [0.008, 0.007, 0.006]), 0.004)

/** 直筒长裤的一侧 */
export function pant(r0: number, r1: number, hem = 0.045): Clay {
  return new Clay().add(cap([0.09, 0.9, -0.002], [0.097, 0.5, 0.004], r0, (r0 + r1) / 2)).add(cap([0.097, 0.5, 0.004], [0.105, hem, -0.008], (r0 + r1) / 2, r1), 0.03)
    .shape((x, y, z, d) => Math.max(d - 0.003 * Math.sin(y * 46 + x * 40 + z * 25) - 0.006 * Math.exp(-(((x - 0.1) / 0.012) ** 2)) * (z > 0 ? 1 : 0), hem - y))
}
/** 皮鞋 */
export function leatherShoe(heel = 0.018, toe = 1): Clay {
  const c = new Clay()
  c.add(ell([0.113, 0.03, 0.09], [0.043, 0.034, 0.1 * toe], [4, 7, 0])).add(ell([0.107, 0.045, -0.02], [0.034, 0.05, 0.062]), 0.03)
  c.add(cap([0.107, 0.075, -0.018], [0.108, 0.1, -0.018], 0.036, 0.036), 0.02)
  c.shape((_x, y, _z, d) => Math.max(d, 0.012 - y))
  c.add(ell([0.113, 0.008, 0.09], [0.046, 0.0075, 0.104 * toe], [0, 7, 0]), 0.003).add(cap([0.106, heel / 2, -0.032], [0.106, heel / 2, -0.03], 0.033), 0.004)
  c.shape((_x, y, _z, d) => Math.max(d, -y))
  return c
}
export const headAt: V3 = [0, 1.66, 0]
export const onTorso: BoneFn = (_x, _y, _z, o) => { o[0] = Bone.TORSO; o[1] = Bone.TORSO; o[2] = 0 }
export const circlet = (y: number, r: number, t: number, sz = 1.25): Clay => new Clay().add(ring([0, y, -0.008], r, t, undefined, 1, sz, 1.6))
