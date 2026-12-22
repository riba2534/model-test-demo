/** 沧国步卒：靛青漆甲、赭色下裳、铜扣，头戴铜脊分水盔 */
import { chinCord, FACE, fist, hairline, HEAD_Y, headParts, onHead, plainHead, scalp } from './human.ts'
import { emptyRaw, faced, facets, join, mirrored, rigid, rod, shard, type BoneFn, type FigureDef, type Part, type Raw, type RawPart } from './part.ts'
import { ball, box, cap, Clay, clamp, ell, fn, loft, ring, smax, smooth, tube, type V3 } from './sdf.ts'
import { Bone, Mat } from './types.ts'

/** 左侧关节（右侧镜像），与着色器中的常量一致 */
export const J = { shoulder: [0.188, 1.425, -0.012] as V3, elbow: [0.252, 1.14, -0.03] as V3, hand: [0.3, 0.815, 0.1] as V3, hip: [0.092, 0.92, 0] as V3, knee: [0.097, 0.5, 0.004] as V3, ankle: [0.106, 0.085, -0.02] as V3 }

export const torsoBone: BoneFn = (_x, y, _z, o) => { o[0] = Bone.TORSO; o[1] = Bone.ROOT; o[2] = 1 - smooth(0.9, 1.06, y) }
/** 裙摆：左右两半各随同侧大腿 */
export const skirtBone: BoneFn = (x, y, _z, o) => {
  if (y > 1.0) return torsoBone(x, y, _z, o)
  o[0] = Bone.ROOT; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R
  o[2] = smooth(0.96, 0.62, y) * smooth(0.0, 0.13, Math.abs(x)) * 0.92
}
/** 手臂：肩、肘按高度平滑过渡。坐标在世界静止姿态 */
export const armBone: BoneFn = (x, y, z, o) => {
  const e = smooth(1.185, 1.095, y)
  if (e > 0) { o[0] = Bone.ARM_L; o[1] = Bone.FORE_L; o[2] = e; return }
  const s = smooth(0.105, 0.215, Math.abs(x) + clamp(1.425 - y, 0, 0.3) * 0.5)
  o[0] = Bone.TORSO; o[1] = Bone.ARM_L; o[2] = s
  void z
}
export const legBone: BoneFn = (_x, y, _z, o) => { o[0] = Bone.THIGH_L; o[1] = Bone.SHIN_L; o[2] = smooth(0.545, 0.455, y) }

/** 横札的分排：腰线以上每排上压下，腰线以下下压上；下缘的水波纹由着色器给出 */
export const PLATE = { waist: 1.02, up: 0.058, down: 0.052, cols: 20, arm: 0.046 }
const lames = (y: number) => {
  if (y > PLATE.waist) { const t = (y - PLATE.waist) / PLATE.up; return 0.0042 * (1 - (t - Math.floor(t))) }
  const t = (PLATE.waist - y) / PLATE.down; return 0.0042 * (1 - (t - Math.floor(t)))
}
export const CUIRASS: [number, number, number, number][] = [
  [0.79, 0.212, 0.172, 0.004], [0.88, 0.2, 0.16, 0.004], [0.96, 0.184, 0.143, 0.004], [1.03, 0.173, 0.13, 0.004], [1.12, 0.18, 0.132, 0.004],
  [1.24, 0.193, 0.138, 0.004], [1.33, 0.192, 0.133, 0], [1.4, 0.176, 0.116, -0.006], [1.445, 0.142, 0.094, -0.012], [1.485, 0.095, 0.07, -0.016],
]

export function cuirass(): Clay {
  const c = new Clay()
  c.add(loft(CUIRASS, 0.006, lames))
  // 胸廓与肩胛的起伏
  c.shape((x, y, z, d) => d - 0.006 * Math.exp(-(((Math.abs(x) - 0.075) / 0.06) ** 2) - ((y - 1.29) / 0.09) ** 2) * (z > 0 ? 1 : 0.8))
  c.sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006)
  c.sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012)
  c.sub(ball([0.262, 1.385, -0.012], 0.098), 0.008, true)
  // 甲裙下缘成弧，两侧高起
  return c.shape((x, y, z, d) => smax(d, (0.785 + 2.9 * x * x - (z > 0 ? 0.03 : 0) - y) * 0.75, 0.004))
}

/** 肩甲：随上臂的筒甲，下口外张 */
export function pauldron(): Clay {
  const [sx, sy, sz] = J.shoulder, dx = J.elbow[0] - sx, dy = J.elbow[1] - sy, dz = J.elbow[2] - sz, l = Math.hypot(dx, dy, dz)
  const at = (t: number): V3 => [sx + dx * t / l, sy + dy * t / l, sz + dz * t / l]
  const c = new Clay()
  c.add(cap(at(0.012), at(0.24), 0.0715, 0.0735))
  c.add(ell([0.148, 1.447, -0.014], [0.07, 0.041, 0.076], [0, 0, -26]), 0.035)
  c.shape((x, y, z, d) => {
    const s = ((x - sx) * dx + (y - sy) * dy + (z - sz) * dz) / l, t = (s + 0.08) / PLATE.arm
    const o = 0.0045 * (t - Math.floor(t)) * smooth(-0.075, -0.03, s) + 0.013 * smooth(0.06, 0.19, s), e = s - 0.186
    return Math.max(d - o, e)
  })
  c.sub(cap(at(0.12), at(0.3), 0.062, 0.066), 0.004)
  return c
}

const FOLDS = [[5, 0.7, 0.6], [9, 2.1, 1], [14, 4.4, 0.7], [23, 1.3, 0.35]] as const
export function skirt(hem: number, top = 1.03, flare = 1): Clay {
  const keys: [number, number, number, number][] = [
    [hem, 0.258 * flare, 0.222 * flare, 0.002], [hem + 0.15, 0.24 * (0.6 + 0.4 * flare), 0.205 * (0.6 + 0.4 * flare), 0.002], [0.72, 0.217, 0.178, 0.002], [0.84, 0.187, 0.145, 0.004], [0.96, 0.166, 0.126, 0.004], [top, 0.162, 0.12, 0.004],
  ]
  const fold = (y: number, a: number) => { const g = smooth(0.95, hem, y); let s = 0; for (const [n, p, w] of FOLDS) s += Math.sin(a * n + p + Math.sin(a * 2 + p) * 0.8) * w; return s * 0.0095 * g }
  const c = new Clay().add(loft(keys, 0.006, (y, a, x, z) => fold(y, a) + 0.007 * smooth(-0.006, 0.006, x + 0.085 - (y - 0.75) * 0.1) * (z > 0 ? smooth(0, 0.05, z) : 0)))
  c.sub(loft([[hem - 0.05, keys[0]![1] - 0.013, keys[0]![2] - 0.013, 0.002], [hem + 0.13, keys[0]![1] - 0.03, keys[0]![2] - 0.03, 0.002]], 0.02, fold), 0.004)
  return c
}

/** 一侧袖：肩至腕，肘部有堆褶 */
export function sleeve(r0 = 0.066, r1 = 0.057, r2 = 0.05): Clay {
  const w: V3 = [0.284, 0.905, 0.052]
  const c = new Clay().add(cap(J.shoulder, J.elbow, r0, r1)).add(cap(J.elbow, w, r1, r2), 0.035)
  c.shape((x, y, z, d) => {
    const e = Math.exp(-(((y - 1.13) / 0.075) ** 2)), f = z - 0.02
    return d - 0.0042 * e * Math.sin(y * 150 + f * 60 + x * 30) - 0.0022 * Math.sin(y * 62 + z * 45) * (1 - e)
  })
  const u: V3 = [w[0] - J.elbow[0], w[1] - J.elbow[1], w[2] - J.elbow[2]], l = Math.hypot(...u)
  c.shape((x, y, z, d) => Math.max(d, ((x - w[0]) * u[0] + (y - w[1]) * u[1] + (z - w[2]) * u[2]) / l))
  c.sub(cap([w[0] + u[0] / l * 0.012, w[1] + u[1] / l * 0.012, w[2] + u[2] / l * 0.012], [w[0] + u[0] / l * 0.05, w[1] + u[1] / l * 0.05, w[2] + u[2] / l * 0.05], r2 - 0.017), 0.004)
  return c
}

/** 领下的躯干外形：颈根向肩胸展开 */
const YOKE: [number, number, number, number][] = [[1.24, 0.17, 0.118, 0.004], [1.33, 0.163, 0.114, 0.002], [1.4, 0.136, 0.1, -0.004], [1.44, 0.098, 0.086, -0.01], [1.475, 0.0745, 0.074, -0.014], [1.51, 0.0665, 0.068, -0.018], [1.55, 0.065, 0.066, -0.02]]
/**
 * 交领：贴着颈胸的窄带，由一个斜面截出。side 为 1 是左襟（在外，压向右侧）；reach 为越过中线的距离，low 为下端高度
 */
export function lapel(side: 1 | -1, out: number, width = 0.036, yoke: readonly (readonly [number, number, number, number])[] = YOKE, lift = 0, reach = 0.09, low = 1.27): Clay {
  const s = side, a: V3 = [0, 1.512 + lift, -0.085], b: V3 = [s * 0.075, 1.487 + lift, -0.005], e: V3 = [s * -0.052, 1.345 + lift, 0.118]
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]]
  let n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
  const l = Math.hypot(...n) * Math.sign(n[1]!); n = n.map(q => q / l)
  const grown = (d: number) => loft(yoke.map(([y, p, q, z]) => [y, p + d, q + d, z] as const), 0).f, A = grown(out + 0.0055), B = grown(out - 0.0075)
  const f = (x: number, y: number, z: number) => {
    const h = Math.abs((x - a[0]) * n[0]! + (y - a[1]) * n[1]! + (z - a[2]) * n[2]!) - width / 2
    // 只取自后颈绕本侧到对侧胸前的一段
    const cutBack = z < 0 ? -x * s - 0.004 : (-x * s - reach), m = smax(smax(A(x, y, z), -B(x, y, z), 0.004), h, 0.004)
    return smax(m, cutBack, 0.004)
  }
  return new Clay().add(fn(f, [-Math.max(0.14, reach), low + lift, -0.12, Math.max(0.14, reach), 1.54 + lift, low < 1.2 ? 0.2 : 0.15]))
}
/** 领内的衬衣与胸口 */
export function chest(yoke: readonly (readonly [number, number, number, number])[] = YOKE): Clay {
  return new Clay().add(loft(yoke.slice(0, 5).map(([y, a, b, z]) => [y, a - 0.004, b - 0.004, z] as const), 0.01))
}

function trousers(): Clay {
  const c = new Clay()
  c.add(cap([0.092, 0.72, -0.002], J.knee, 0.078, 0.06))
  c.add(cap(J.knee, [0.105, 0.105, -0.018], 0.058, 0.0385), 0.02)
  c.add(ell([0.103, 0.37, -0.03], [0.047, 0.11, 0.046]), 0.035)
  c.shape((x, y, z, d) => {
    const a = Math.atan2(x - 0.1, z + 0.01) / 6.2832, t = y / 0.047 + a, k = smooth(0.455, 0.44, y)
    return d - 0.0045 * (1 - (t - Math.floor(t))) * k - (1 - k) * 0.004 * Math.sin(y * 70 + a * 9)
  })
  return c
}

/** 方口齐头履 */
export function shoe(): Clay {
  const c = new Clay()
  c.add(box([0.112, 0.009, 0.044], [0.042, 0.009, 0.12], 0.007, [0, 7, 0]))
  c.add(ell([0.107, 0.044, -0.03], [0.036, 0.05, 0.056]), 0.012)
  c.add(ell([0.113, 0.03, 0.055], [0.041, 0.033, 0.102], [6, 7, 0]), 0.018)
  c.add(box([0.1215, 0.026, 0.148], [0.037, 0.013, 0.018], 0.009, [-16, 7, 0]), 0.022)
  c.sub(cap([0.106, 0.115, -0.03], [0.111, 0.079, 0.04], 0.033, 0.025), 0.006)
  return c
}

/** 盔脊的外廓：自额前贴着盔顶，向后渐高如鱼鳍，至枕上收束 */
const finTop = (a: number) => 0.0055 + 0.046 * smooth(0.55, 1.95, a) * (1 - smooth(2.02, 2.55, a))
/** 分水盔：漆皮圆盔，正中一道铜脊 */
export function helm(): { shell: Clay; fin: Clay; nape: Clay; roll: Clay } {
  const shell = scalp(hairline(0.05, 0.036, -0.03), 0.0135).add(cap([0.079, 0.028, 0.006], [0.082, -0.012, 0.004], 0.0115, 0.0075, [1, 0, 0], 0.45), 0.012, true)
  const fin = new Clay().add(fn((x, y, z) => {
    const v = y - 0.026, w = z + 0.01, a = Math.atan2(v, w), r = Math.hypot(v, w), base = 1 / Math.hypot(Math.cos(a) / 0.109, Math.sin(a) / 0.1025)
    return Math.max(smax(r - base - finTop(a), Math.abs(x) - 0.0042, 0.004), base - 0.012 - r, (0.064 - y) * (z > 0 ? 1 : 0) - (z > 0 ? 0 : 1), a > 2.75 ? 0.02 : -1)
  }, [-0.012, 0.03, -0.17, 0.012, 0.19, 0.115]))
  // 护颈：枕后两层外张的甲裙
  const A = loft([[-0.1, 0.108, 0.128, -0.012], [-0.05, 0.094, 0.115, -0.012], [0.005, 0.0845, 0.106, -0.012]], 0.003, y => 0.005 * (1 - ((y + 0.1) / 0.047) % 1)).f, B = loft([[-0.12, 0.103, 0.122, -0.012], [-0.05, 0.085, 0.106, -0.012], [0.03, 0.075, 0.096, -0.012]], 0).f
  const nape = new Clay().add(fn((x, y, z) => smax(smax(A(x, y, z), -B(x, y, z), 0.003), (z + 0.018 + Math.abs(y + 0.05) * 0.25) * 0.95, 0.005), [-0.125, -0.1, -0.15, 0.125, 0.006, 0]))
  // 额上缠的布带，左后系结，垂两短尾
  const roll = new Clay().add(ring([0, 0.052, -0.012], 0.0885, 0.0058, [-7, 0, 0], 1, 1.17, 1.5)).add(ell([0.074, 0.043, -0.066], [0.011, 0.01, 0.012]), 0.004)
    .add(tube([[0.077, 0.04, -0.07], [0.094, 0.008, -0.088], [0.1, -0.035, -0.094]], [0.0052, 0.0075, 0.0085]), 0.003).add(tube([[0.074, 0.038, -0.074], [0.08, 0.0, -0.108], [0.078, -0.022, -0.118]], [0.0052, 0.0075, 0.0085]), 0.003)
  return { shell, fin, nape, roll }
}

export function moustache(len = 1, r = 1): Clay {
  const c = new Clay()
  c.add(tube([[0.0028, -0.0545, 0.0965], [0.0135, -0.0575, 0.0935], [0.0245 * len, -0.0615, 0.0835], [0.0355 * len, -0.0605, 0.0725]], [0.0019 * r, 0.0029 * r, 0.0023 * r, 0.0008 * r]), 0.004, true)
  return c
}
export function goatee(len = 1): Clay {
  return new Clay().add(tube([[0, -0.0835, 0.0815], [0, -0.0985, 0.0775], [0, -0.0985 - 0.017 * len, 0.0755]], [0.0024, 0.0055, 0.0018]), 0.004)
}

const FLAG_W = 0.52, FLAG_H = 0.4
/** 杆：顶端 y 1.575，底端 0.675；旗面占顶部 0.4 米 */
export const POLE = { x: J.hand[0], z: J.hand[2], y0: 0.675, y1: 1.575, w: FLAG_W, h: FLAG_H }

/** 旗面：静止几何收拢在杆旁，展开与飘动全由着色器按 uv 计算 */
export function cloth(nu: number, nv: number, mat: number, bone: number, at: { x: number; z: number; y1: number; h: number }, drop = 0.012): Raw {
  const r = emptyRaw()
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv
    r.pos.push(at.x, at.y1 - drop - v * at.h, at.z); r.nor.push(0, 0, 1); r.rig.push(bone, bone, 0, mat); r.paint.push(255, Math.round(u * 255), Math.round(v * 255), 0)
    if (i < nu && j < nv) { const o = j * (nu + 1) + i; r.idx.push(o, o + nu + 1, o + nu + 2, o, o + nu + 2, o + 1) }
  }
  return r
}

/** 双手旗；o 缺省为步卒的小旗 */
export function handFlags(o: { x: number; z: number; y0: number; y1: number; h: number; r?: number; nu?: number; nv?: number } = POLE): RawPart {
  return {
    name: 'flags', raw: lod => {
      const n = [6, 4, 3, 0][lod]!, { x, z, y0, y1 } = o, seg = 1, k = o.r ?? 1
      const pole = rod([x, y0, z], [x, y1, z], () => [0.0078, 0.0085, 0.0095, 0.012][lod]! * k, n, seg, [Bone.FLAG_L, Bone.FLAG_L, 0], Mat.WOOD, lod === 0)
      const tip = lod === 0 ? rod([x, y1 - 0.004, z], [x, y1 + 0.05 * k, z], t => [0.0105, 0.012, 0.0035][Math.round(t * 2)]! * k, 7, 2, [Bone.FLAG_L, Bone.FLAG_L, 0], Mat.BRONZE, true) : null
      const [nu, nv] = lod === 0 ? [o.nu ?? 11, o.nv ?? 7] : [[6, 4], [3, 1]][lod - 1]!
      return mirrored(join([pole, tip, cloth(nu!, nv!, Mat.FLAG_L, Bone.FLAG_L, o)]))
    },
  }
}

export function bodyParts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  const cu = cuirass()
  add({ name: 'cuirass', mat: Mat.ARMOR, f: cu.build(), box: cu.box, h: 0.0075, tris: [900, 176, 0], bone: torsoBone, eps: 0.0026 })
  const c2 = new Clay().add(loft(CUIRASS.map(([y, a, b, z]) => [y, a + 0.002, b + 0.002, z] as const), 0.012))
  add({ name: 'cuirass2', mat: Mat.ARMOR, f: c2.build(), box: c2.box, h: 0.018, tris: [0, 0, 36], bone: torsoBone, solid: false })
  const pa = pauldron()
  add({ name: 'pauldron', mat: Mat.ARMOR, f: pa.build(), box: pa.box, h: 0.0075, tris: [235, 52, 0], bone: armBone, pair: true, paint: (_x, _y, _z, p) => { p[0] = 1 }, eps: 0.0026 })
  const sk = skirt(0.43)
  add({ name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.0095, tris: [610, 156, 0], bone: skirtBone, margin: 0.004, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.447 - y) * 2 } })
  const k2 = new Clay().add(loft([[0.43, 0.25, 0.215, 0.002], [0.7, 0.216, 0.177, 0.002], [0.81, 0.178, 0.138, 0.004]], 0.008))
  add({ name: 'skirt2', mat: Mat.ROBE, f: k2.build(), box: k2.box, h: 0.018, tris: [0, 0, 28], bone: skirtBone, solid: false })
  const sl = sleeve()
  add({ name: 'sleeve', mat: Mat.ROBE, f: sl.build(), box: sl.box, h: 0.008, tris: [245, 48, 0], bone: armBone, pair: true, paint: (_x, y, z, p) => { p[2] = 0.5 + (0.921 - y + (z - 0.05) * 0.35) * 6 } })
  for (const [n, s, o, w, lift, linen] of [['lapelL', 1, 0.007, 0.037, 0, 0], ['lapelR', -1, 0.0005, 0.037, 0, 0], ['innerL', 1, -0.0035, 0.03, 0.017, 1], ['innerR', -1, -0.005, 0.03, 0.017, 1]] as const) {
    const c = lapel(s, o, w, YOKE, lift)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [70, 0, 0] : [170, 24, 0], bone: torsoBone, margin: 0.002, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest()
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [70, 16, 0], bone: torsoBone, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  const a2 = new Clay().add(cap([0.206, 1.345, -0.016], J.elbow, 0.052, 0.056)).add(cap(J.elbow, [0.286, 0.89, 0.058], 0.056, 0.046), 0.03)
  add({ name: 'sleeve2', mat: Mat.ROBE, f: a2.build(), box: a2.box, h: 0.014, tris: [0, 0, 12], bone: armBone, pair: true, solid: false })
  const p2 = new Clay().add(cap([0.192, 1.42, -0.012], [0.238, 1.215, -0.024], 0.074, 0.077)).add(ell([0.148, 1.445, -0.014], [0.066, 0.036, 0.07], [0, 0, -26]), 0.035)
  add({ name: 'pauldron2', mat: Mat.ARMOR, f: p2.build(), box: p2.box, h: 0.014, tris: [0, 0, 12], bone: armBone, pair: true, solid: false, paint: (_x, _y, _z, p) => { p[0] = 1 } })
  const f2 = new Clay().add(ell([0.297, 0.825, 0.088], [0.03, 0.055, 0.042], [-25, 0, 0]))
  add({ name: 'fist2', mat: Mat.SKIN, f: f2.build(), box: f2.box, h: 0.009, tris: [0, 0, 8], bone: rigid(Bone.FORE_L), pair: true, solid: false })
  const l2 = new Clay().add(cap(J.knee, [0.105, 0.1, -0.018], 0.058, 0.04))
  add({ name: 'leg2', mat: Mat.TROUSER, f: l2.build(), box: l2.box, h: 0.012, tris: [0, 0, 8], bone: legBone, pair: true, solid: false })
  const s2 = new Clay().add(box([0.114, 0.04, 0.045], [0.043, 0.04, 0.135], 0.012, [6, 7, 0]))
  add({ name: 'shoe2', mat: Mat.LEATHER, f: s2.build(), box: s2.box, h: 0.012, tris: [0, 0, 8], bone: rigid(Bone.SHIN_L), pair: true, solid: false })
  // 革带与铜扣
  const bt = new Clay().add(loft([[1.0, 0.1875, 0.1455, 0.004], [1.022, 0.1885, 0.1465, 0.004], [1.044, 0.187, 0.1445, 0.004]], 0.004)).sub(loft([[0.98, 0.168, 0.126, 0.004], [1.07, 0.168, 0.126, 0.004]], 0))
  add({ name: 'belt', mat: Mat.LEATHER, f: bt.build(), box: bt.box, h: 0.006, tris: [150, 30, 0], bone: torsoBone, margin: 0.003 })
  // 带上一枚圆扣，两肩各一枚
  const hk = new Clay().add(ell([0, 1.022, 0.1525], [0.0225, 0.0225, 0.0062])).add(ring([0, 1.022, 0.1555], 0.0195, 0.0028, [90, 0, 0]), 0.002).add(ell([0.098, 1.408, 0.0985], [0.0145, 0.0145, 0.0062], [-36, 24, 0]), 0, true)
  add({ name: 'hook', mat: Mat.BRONZE, f: hk.build(), box: hk.box, h: 0.003, tris: [150, 0, 0], bone: torsoBone })
  // 腿、履
  const tr = trousers()
  add({ name: 'legs', mat: Mat.TROUSER, f: tr.build(), box: tr.box, h: 0.0075, tris: [235, 44, 0], bone: legBone, pair: true })
  const sh = shoe()
  add({ name: 'shoe', mat: Mat.LEATHER, f: sh.build(), box: sh.box, h: 0.006, tris: [125, 22, 0], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004 })
  return list
}

export function fistParts(at: V3 = J.hand, bone: BoneFn = (_x, _y, z, o) => { o[0] = Bone.FORE_L; o[1] = Bone.FLAG_L; o[2] = 0.72 + 0.28 * smooth(at[2] - 0.03, at[2] - 0.005, z) }): Part[] {
  const fi = fist()
  const wr = new Clay().add(cap([0.281, 0.935, 0.04], [0.291, 0.86, 0.074], 0.0275, 0.0235, [1, 0, 0], 0.82)).add(cap([0.291, 0.86, 0.074], [0.303, 0.826, 0.086], 0.0235, 0.024), 0.02)
  return [
    { name: 'fist', mat: Mat.SKIN, f: fi.build(), box: fi.box, h: 0.0032, tris: [265, 36, 0], at, bone, pair: true, margin: 0.004, eps: 0.0014 },
    { name: 'wrist', mat: Mat.SKIN, f: wr.build(), box: wr.box, h: 0.005, tris: [44, 10, 0], bone: rigid(Bone.FORE_L), pair: true, margin: 0.006 },
  ]
}

/** 盔与须发 */
export function headgearParts(): Part[] {
  const base: V3 = [0, HEAD_Y, 0], sc = scalp(hairline(0.06, 0.036, -0.075), 0.005), { shell, fin, nape, roll } = helm(), cc = chinCord(0.0036, 0.03), mo = moustache()
  const h2 = new Clay().add(shell.prim).add(cap([0, 0.12, -0.03], [0, 0.145, -0.075], 0.012, 0.012), 0.02).add(ell([0, -0.03, -0.085], [0.085, 0.05, 0.035]), 0.02), lac = (_x: number, _y: number, _z: number, p: [number, number, number]) => { p[1] = 1 }
  return [
    { name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.0046, tris: [150, 24, 0], at: base, bone: onHead, margin: 0.003 },
    { name: 'helm', mat: Mat.LEATHER, f: shell.build(), box: shell.box, h: 0.0044, tris: [410, 66, 0], at: base, bone: onHead, margin: 0.004, paint: lac },
    { name: 'helm2', mat: Mat.LEATHER, f: h2.build(), box: h2.box, h: 0.011, tris: [0, 0, 24], at: base, bone: onHead, solid: false, paint: lac },
    { name: 'fin', mat: Mat.BRONZE, f: fin.build(), box: fin.box, h: 0.0032, tris: [190, 26, 0], at: base, bone: onHead, eps: 0.0014, margin: 0.003 },
    { name: 'nape', mat: Mat.ARMOR, f: nape.build(), box: nape.box, h: 0.0046, tris: [190, 26, 0], at: base, bone: onHead, margin: 0.006 },
    { name: 'roll', mat: Mat.CORD, f: roll.build(), box: roll.box, h: 0.003, tris: [190, 26, 0], at: base, bone: onHead, margin: 0.002 },
    { name: 'chin', mat: Mat.CORD, f: cc.build(), box: cc.box, h: 0.0028, tris: [110, 0, 0], at: base, bone: onHead, margin: 0.0015 },
    { name: 'moustache', mat: Mat.HAIR, f: mo.build(), box: mo.box, h: 0.0016, tris: [80, 0, 0], at: base, bone: onHead, margin: 0.001, eps: 0.0006 },
  ]
}

/** 菱形头：前两片为面，其余为发或冠 */
export function farHead(r: Raw, put: (p: V3, n: V3, bone: number, mat: number, ao?: number) => number, cone: (a: number[], apex: number) => void, dy = 0, mat: number = Mat.LEATHER, top: V3 = [0, 1.835, -0.055], dz = 0): void {
  const c: V3[] = [[0.075, 1.675 + dy, 0.05 + dz], [0.075, 1.675 + dy, -0.09 + dz], [-0.075, 1.675 + dy, -0.09 + dz], [-0.075, 1.675 + dy, 0.05 + dz]]
  const f = [put([0, 1.51 + dy, 0.045 + dz], [0, -0.1, 1], Bone.HEAD, Mat.SKIN), put(c[0]!, [0.5, 0, 0.85], Bone.HEAD, Mat.SKIN), put(c[3]!, [-0.5, 0, 0.85], Bone.HEAD, Mat.SKIN), put([0, 1.75 + dy, 0.075 + dz], [0, 0.2, 1], Bone.HEAD, Mat.SKIN)]
  r.idx.push(f[0]!, f[1]!, f[2]!, f[2]!, f[1]!, f[3]!)
  cone(c.map(q => put(q, [q[0] * 9, 0.4, (q[2] - dz) * 9], Bone.HEAD, mat)), put([top[0], top[1] + dy, top[2] + dz], [0, 1, 0], Bone.HEAD, mat))
}
/** 最远一级：四棱的甲与裙、菱形头，臂、腿、杆各为一片窄三角，旗两片 */
export function farSoldier(): Raw {
  const { raw: r, put, ring: ringAt, wall, cone } = facets()
  wall(ringAt(0.42, 0.205, 0.175, 0, Mat.ROBE, Bone.ROOT, 150), ringAt(0.84, 0.15, 0.122, 0, Mat.ROBE, Bone.ROOT, 190))
  const chestRing = ringAt(1.39, 0.185, 0.1, -0.01, Mat.ARMOR, Bone.TORSO, 235, 0.35)
  wall(ringAt(0.8, 0.16, 0.135, 0, Mat.ARMOR, Bone.TORSO, 205), chestRing)
  cone(chestRing, put([0, 1.52, -0.02], [0, 1, 0.1], Bone.TORSO, Mat.ARMOR, 200))
  farHead(r, put, cone)
  return join([faced(r), mirrored(join([
    shard([[0.12, 1.45, -0.01], [0.285, 1.4, -0.02], [0.25, 1.1, -0.03]], Bone.ARM_L, Mat.ARMOR, [0.6, 0.2, 0.75]),
    shard([[0.2, 1.17, -0.03], [0.305, 1.17, -0.03], [0.3, 0.78, 0.1]], Bone.FORE_L, Mat.ROBE, [0.6, 0.1, 0.75]),
    shard([[0.05, 0.46, 0], [0.155, 0.46, 0], [0.115, 0, 0.05]], Bone.SHIN_L, Mat.TROUSER, [0.2, 0.1, 0.95], 130),
    shard([[POLE.x - 0.012, 0.7, POLE.z], [POLE.x + 0.012, 0.7, POLE.z], [POLE.x, POLE.y1, POLE.z]], Bone.FLAG_L, Mat.WOOD, [0, 0, 1]),
    cloth(1, 1, Mat.FLAG_L, Bone.FLAG_L, POLE),
  ]))])
}

export function soldier(): FigureDef {
  return { kind: 'soldier', lods: 4, parts: [...headParts(FACE), plainHead(), ...headgearParts(), ...bodyParts(), ...fistParts()], raws: [handFlags()], far: farSoldier, radius: 1.5 }
}
