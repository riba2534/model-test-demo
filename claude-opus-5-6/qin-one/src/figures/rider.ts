/** 轻骑：短鬃束尾的矮壮河曲马，骑手短甲漆盔、盔后拖一束长缨，背负令旗 */
import { armParts, FACE, hairline, headParts, HEAD_Y, onHead, plainHead, scalp } from './human.ts'
import { emptyRaw, faced, join, lifted, mirrored, rigid, rod, shard, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { ball, box, cap, Clay, clamp, ell, loft, ring, smooth, tube, type V3 } from './sdf.ts'
import { chest, cloth, CUIRASS, cuirass, farHead, lapel, moustache, torsoBone } from './soldier.ts'
import { Bone, Mat } from './types.ts'

/** 骑手相对步卒站姿的位移 */
export const SEAT: V3 = [0, 0.56, -0.03]

/** 马腿关节（左侧），与着色器一致 */
export const HJ = {
  fore: { root: [0.145, 1.02, 0.44] as V3, mid: [0.15, 0.5, 0.455] as V3, low: [0.15, 0.165, 0.44] as V3 },
  hind: { root: [0.13, 1.14, -0.46] as V3, stifle: [0.165, 0.9, -0.36] as V3, mid: [0.15, 0.565, -0.655] as V3, low: [0.15, 0.175, -0.605] as V3 },
}

function trunk(): Clay {
  const c = new Clay()
  c.add(ell([0, 1.09, 0.03], [0.245, 0.285, 0.52]))
  c.add(ell([0, 1.1, 0.36], [0.215, 0.315, 0.27]), 0.12)
  // 鬐甲、背、尻
  c.add(cap([0, 1.36, 0.36], [0, 1.27, 0.02], 0.075, 0.09), 0.14)
  c.add(ell([0.085, 1.17, -0.47], [0.165, 0.245, 0.275]), 0.1, true)
  c.add(ell([0.05, 1.29, -0.46], [0.12, 0.115, 0.24]), 0.1, true)
  // 收腹
  c.sub(ell([0, 0.66, -0.32], [0.3, 0.16, 0.24]), 0.16)
  // 肩、前胸
  c.add(ell([0.135, 1.12, 0.46], [0.085, 0.25, 0.135], [-20, 0, 0]), 0.07, true)
  c.add(ell([0.07, 1.06, 0.625], [0.09, 0.125, 0.085]), 0.06, true)
  c.sub(cap([0, 1.16, 0.74], [0, 0.96, 0.72], 0.018, 0.02), 0.05)
  c.sub(cap([0.235, 1.3, 0.33], [0.24, 1.0, 0.29], 0.012, 0.01), 0.06, true)
  // 股与臀的肌群
  c.add(ell([0.15, 1.02, -0.43], [0.085, 0.21, 0.165], [18, 0, 0]), 0.07, true)
  c.sub(cap([0.235, 1.16, -0.6], [0.22, 0.92, -0.53], 0.01), 0.05, true)
  // 前臂根、大腿下段与躯干相接
  c.add(cap([0.145, 1.02, 0.44], [0.148, 0.84, 0.445], 0.092, 0.07), 0.07, true)
  c.add(cap([0.15, 1.0, -0.42], [0.162, 0.86, -0.4], 0.12, 0.09), 0.07, true)
  // 颈：短粗上扬
  c.add(cap([0, 1.23, 0.5], [0, 1.55, 0.79], 0.185, 0.128, [1, 0, 0], 0.66), 0.13)
  c.add(cap([0, 1.55, 0.79], [0, 1.77, 0.97], 0.13, 0.098, [1, 0, 0], 0.64), 0.07)
  c.add(cap([0.045, 1.72, 1.0], [0.075, 1.16, 0.62], 0.028, 0.045), 0.06, true)
  return c
}

function horseHead(): Clay {
  const c = new Clay()
  // 额、鼻梁、腮、吻
  c.add(ell([0, 1.77, 1.03], [0.079, 0.078, 0.092]))
  c.add(cap([0, 1.735, 1.09], [0, 1.47, 1.345], 0.072, 0.048, [1, 0, 0], 0.86), 0.05)
  c.add(ell([0.034, 1.645, 1.075], [0.044, 0.105, 0.082], [-40, 0, 0]), 0.045, true)
  c.add(cap([0.018, 1.6, 1.12], [0.012, 1.455, 1.29], 0.034, 0.024), 0.035, true)
  c.add(ell([0, 1.452, 1.352], [0.05, 0.056, 0.05], [-40, 0, 0]), 0.035)
  c.add(ell([0, 1.413, 1.332], [0.034, 0.024, 0.034], [-30, 0, 0]), 0.022)
  c.add(cap([0.028, 1.71, 1.135], [0.02, 1.53, 1.31], 0.018, 0.012), 0.03, true)
  // 眉骨、眼、面嵴
  c.add(ell([0.066, 1.742, 1.102], [0.018, 0.018, 0.034], [-45, 20, 0]), 0.022, true)
  c.sub(ell([0.09, 1.722, 1.115], [0.018, 0.014, 0.024], [-45, 0, 0]), 0.012, true)
  c.add(ball([0.066, 1.72, 1.113], 0.0215), 0.006, true)
  c.add(cap([0.069, 1.685, 1.13], [0.05, 1.58, 1.215], 0.011, 0.008), 0.022, true)
  // 鼻孔与口裂
  c.add(ell([0.037, 1.468, 1.377], [0.017, 0.024, 0.02], [-30, 25, 0]), 0.012, true)
  c.sub(ell([0.047, 1.463, 1.394], [0.009, 0.015, 0.012], [-30, 30, 0]), 0.006, true)
  c.sub(cap([0, 1.418, 1.385], [0.05, 1.445, 1.302], 0.004, 0.003), 0.008, true)
  // 喉与颈相接
  c.add(cap([0, 1.7, 1.0], [0, 1.57, 0.86], 0.09, 0.11, [1, 0, 0], 0.66), 0.05)
  return c
}

function horseEars(): Clay {
  return new Clay().add(cap([0.044, 1.835, 0.99], [0.056, 1.955, 1.015], 0.026, 0.0065, [0.3, -0.2, 1], 0.55)).sub(cap([0.05, 1.86, 1.02], [0.058, 1.94, 1.034], 0.014, 0.003), 0.006)
}

/** 剪齐的鬃与分向两侧的额发 */
function mane(): Clay {
  const pts: V3[] = [[0, 1.39, 0.42], [0, 1.52, 0.55], [0, 1.67, 0.7], [0, 1.79, 0.83], [0, 1.855, 0.94]], c = new Clay()
  c.add(tube(pts, [0.03, 0.055, 0.066, 0.062, 0.04]).map(p => p), 0.02)
  c.shape((x, y, z, d) => Math.max(d, Math.abs(x) - 0.0165 - 0.002 * Math.sin((z - y) * 160)))
  c.add(tube([[0.008, 1.85, 0.97], [0.026, 1.86, 1.03], [0.05, 1.82, 1.085], [0.062, 1.775, 1.1]], [0.02, 0.017, 0.014, 0.004]), 0.012, true)
  return c
}
/** 尾：根粗，中段绾结，末梢收束 */
function tail(): Clay {
  const c = new Clay()
  c.add(tube([[0, 1.31, -0.68], [0, 1.29, -0.77], [0, 1.18, -0.835], [0, 1.02, -0.85]], [0.035, 0.036, 0.034, 0.036]), 0.03)
  c.add(ring([0, 0.99, -0.85], 0.032, 0.026, [70, 0, 25]), 0.015).add(ell([0, 0.98, -0.85], [0.05, 0.05, 0.045]), 0.02)
  c.add(tube([[0, 0.95, -0.85], [0, 0.82, -0.845], [0, 0.68, -0.83]], [0.026, 0.034, 0.008]), 0.02)
  return c
}

function foreleg(): Clay {
  const { mid, low } = HJ.fore, c = new Clay()
  c.add(cap([0.147, 0.9, 0.44], [0.15, 0.6, 0.452], 0.08, 0.045))
  c.add(ell([0.163, 0.76, 0.455], [0.045, 0.12, 0.05]), 0.03)
  c.add(ell([mid[0], mid[1], mid[2] + 0.004], [0.041, 0.056, 0.044]), 0.03)
  c.add(cap([mid[0], mid[1] - 0.05, mid[2] - 0.004], [low[0], low[1] + 0.04, low[2]], 0.029, 0.027), 0.03)
  c.add(cap([mid[0], mid[1] - 0.05, mid[2] - 0.03], [low[0], low[1] + 0.02, low[2] - 0.022], 0.013, 0.014), 0.018)
  hoof(c, low)
  return c
}
function hoof(c: Clay, low: V3): void {
  c.add(ell([low[0], low[1], low[2] - 0.004], [0.035, 0.038, 0.039]), 0.022)
  c.add(cap(low, [low[0], 0.085, low[2] + 0.042], 0.028, 0.034), 0.02)
}
function hindleg(): Clay {
  const { mid, low } = HJ.hind, c = new Clay()
  c.add(cap([0.16, 0.92, -0.385], [0.155, 0.66, -0.59], 0.098, 0.046, [1, 0, 0], 0.8))
  c.add(ell([0.163, 0.83, -0.49], [0.05, 0.13, 0.07], [38, 0, 0]), 0.04)
  // 飞节与跟腱
  c.add(ell([mid[0], mid[1] + 0.005, mid[2]], [0.036, 0.055, 0.05]), 0.03)
  c.add(cap([mid[0], 0.78, -0.6], [mid[0], mid[1] + 0.045, mid[2] - 0.042], 0.018, 0.02), 0.03)
  c.add(cap([mid[0], mid[1] - 0.04, mid[2] + 0.002], [low[0], low[1] + 0.04, low[2]], 0.03, 0.0265), 0.03)
  c.add(cap([mid[0], mid[1] - 0.03, mid[2] - 0.03], [low[0], low[1] + 0.02, low[2] - 0.022], 0.014, 0.014), 0.018)
  hoof(c, low)
  return c
}
/** 蹄壳：上小下大，底平 */
function hoofShell(low: V3): Clay {
  const z = low[2] + 0.05
  return new Clay().add(cap([low[0], 0.1, z - 0.012], [low[0], 0.02, z + 0.012], 0.036, 0.052)).shape((_x, y, _z, d) => Math.max(d, -y, y - 0.088 - 0.25 * (_z - z)))
}

const NECK_AT: V3 = [0, 1.28, 0.46]
/** 躯干与颈、四肢根部的过渡 */
const trunkBone: BoneFn = (x, y, z, o) => {
  const s = x > 0, ax = Math.abs(x)
  const neck = smooth(-0.1, 0.24, (y - NECK_AT[1]) * 0.75 + (z - NECK_AT[2]) * 0.66)
  if (neck > 0.02) { o[0] = Bone.HORSE; o[1] = Bone.NECK; o[2] = neck; return }
  o[0] = Bone.HORSE; o[1] = Bone.HORSE; o[2] = 0
  const f = smooth(1.12, 0.86, y) * smooth(0.045, 0.13, ax) * smooth(0.27, 0.4, z)
  const h = smooth(1.2, 0.86, y + clamp(-0.5 - z, 0, 0.2) * 0.4) * smooth(0.045, 0.13, ax) * smooth(-0.2, -0.42, z)
  if (f > 0) { o[1] = s ? Bone.FL_UP : Bone.FR_UP; o[2] = f } else if (h > 0) { o[1] = s ? Bone.HL_UP : Bone.HR_UP; o[2] = h }
}
const foreBone: BoneFn = (_x, y, _z, o) => { o[0] = Bone.FL_UP; o[1] = Bone.FL_LO; o[2] = smooth(0.545, 0.455, y) }
const hindBone: BoneFn = (_x, y, _z, o) => { o[0] = Bone.HL_UP; o[1] = Bone.HL_LO; o[2] = smooth(0.61, 0.52, y) }

function horseParts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  const tk = trunk(), hh = horseHead(), er = horseEars(), mn = mane(), tl = tail(), fl = foreleg(), hl = hindleg()
  // paint.y 为深色端（四肢、吻）遮罩
  add({ name: 'trunk', mat: Mat.HORSE, f: tk.build(), box: tk.box, h: 0.017, tris: [1090, 190, 40], bone: trunkBone, eps: 0.007, margin: 0.03 })
  add({ name: 'horsehead', mat: Mat.HORSE, f: hh.build(), box: hh.box, h: 0.0068, tris: [760, 100, 18], bone: rigid(Bone.NECK), eps: 0.0028, paint: (_x, y, z, p) => { p[0] = smooth(1.5, 1.42, y - (z - 1.35) * 0.3) }, weight: (x, _y, z) => z > 1.05 ? (Math.abs(x) > 0.05 ? 3 : 1.6) : 0.6 })
  add({ name: 'ears', mat: Mat.HORSE, f: er.build(), box: er.box, h: 0.0045, tris: [44, 8, 4], bone: rigid(Bone.NECK), pair: true, paint: (_x, _y, _z, p) => { p[0] = 0.4 } })
  const ey: V3 = [0.0665, 1.72, 1.1135], eb = ball(ey, 0.0235)
  add({ name: 'horse-eye', mat: Mat.EYE, f: eb.f, box: eb.box, h: 0.004, tris: [36, 0, 0], bone: rigid(Bone.NECK), pair: true, margin: 0.0005, paint: (_x, _y, _z, p) => { p[0] = 1 } })
  add({ name: 'mane', mat: Mat.MANE, f: mn.build(), box: mn.box, h: 0.007, tris: [280, 40, 8], margin: 0.005, bone: (_x, y, z, o) => { trunkBone(0, y, z, o) } })
  add({ name: 'tail', mat: Mat.MANE, f: tl.build(), box: tl.box, h: 0.009, tris: [180, 28, 6], bone: (_x, y, z, o) => { o[0] = Bone.HORSE; o[1] = Bone.TAIL; o[2] = smooth(-0.68, -0.78, z + (y - 1.3) * 0.2) } })
  add({ name: 'foreleg', mat: Mat.HORSE, f: fl.build(), box: fl.box, h: 0.0085, tris: [230, 36, 8], bone: foreBone, pair: true, paint: (_x, y, _z, p) => { p[0] = smooth(0.72, 0.42, y) } })
  add({ name: 'hindleg', mat: Mat.HORSE, f: hl.build(), box: hl.box, h: 0.0085, tris: [260, 38, 8], bone: hindBone, pair: true, paint: (_x, y, _z, p) => { p[0] = smooth(0.78, 0.46, y) } })
  for (const [n, j, b] of [['f', HJ.fore.low, Bone.FL_LO], ['h', HJ.hind.low, Bone.HL_LO]] as const) { const hf = hoofShell(j); add({ name: 'hoof' + n, mat: Mat.HORSE, f: hf.build(), box: hf.box, h: 0.008, tris: [44, 10, 0], bone: rigid(b), pair: true, paint: (_x, _y, _z, p) => { p[0] = 1; p[1] = 1 } }) }

  // 鞍具：障泥、软鞍、肚带、攀胸、鞦
  const skin = tk.build(), shell = (lo: number, hi: number) => (x: number, y: number, z: number) => { const d = skin(x, y, z); return Math.max(d - hi, lo - d) }
  const strap = (name: string, mat: number, d0: number, d1: number, bounds: [number, number, number, number, number, number], limit: (x: number, y: number, z: number) => number, tris: number[], h: number, bone: BoneFn = trunkBone) => { const s = shell(d0, d1); add({ name, mat, f: (x, y, z) => { const a = s(x, y, z), b = limit(x, y, z), k = 0.006, e = k - Math.abs(a - b); return Math.max(a, b) + (e > 0 ? e * e / (4 * k) : 0) }, box: bounds, h, tris, bone, solid: name !== 'girth', margin: 0.004 }) }
  add({ name: 'blanket2', mat: Mat.ROBE, f: (x, y, z) => Math.max(skin(x, y, z) - 0.03, Math.abs(z + 0.02) - 0.27, 1.02 - y), box: [-0.32, 1.0, -0.36, 0.32, 1.45, 0.32], h: 0.022, tris: [0, 0, 16], bone: trunkBone, solid: false })
  strap('blanket', Mat.ROBE, -0.004, 0.012, [-0.32, 0.9, -0.36, 0.32, 1.45, 0.32], (x, y, z) => Math.max(Math.abs(z + 0.02) - 0.27, 1.0 - y + (Math.abs(x) < 0.05 ? 0 : 0)), [220, 40, 0], 0.012)
  strap('saddle', Mat.LEATHER, -0.004, 0.034, [-0.34, 1.05, -0.3, 0.34, 1.5, 0.28], (_x, y, z) => Math.max(Math.abs(z + 0.02) - 0.2, 1.13 - y), [150, 24, 0], 0.012)
  strap('girth', Mat.LEATHER, -0.003, 0.009, [-0.3, 0.72, 0.04, 0.3, 1.2, 0.16], (_x, y, z) => Math.max(Math.abs(z - 0.1) - 0.026, y - 1.18), [70, 0, 0], 0.0085)
  strap('breast', Mat.LEATHER, -0.003, 0.009, [-0.34, 1.0, 0.1, 0.34, 1.3, 0.78], (_x, y, z) => Math.max(Math.abs(y - 1.14 + (z - 0.4) * 0.12) - 0.017, 0.16 - z), [110, 18, 0], 0.008)
  strap('crupper', Mat.LEATHER, -0.003, 0.009, [-0.34, 1.0, -0.8, 0.34, 1.4, -0.2], (_x, y, z) => Math.max(Math.abs(y - 1.17 + (z + 0.4) * 0.2) - 0.015, z + 0.24), [90, 14, 0], 0.008)
  // 络头与衔镳
  const face = hh.build(), bridle = new Clay()
  bridle.add({ ...ell([0, 1.62, 1.18], [0.12, 0.3, 0.3]), f: (x, y, z) => { const d = face(x, y, z), u = (y - 1.6) * -0.7071 + (z - 1.19) * 0.7071; const nose = Math.abs(u - 0.08) - 0.009, brow = Math.abs(u + 0.105) - 0.008, cheek = Math.max(Math.abs((y - 1.735) + (z - 1.1) * 1.05 - Math.abs(x) * 0) - 0.011, -u - 0.105, u - 0.21, 0.035 - Math.abs(x)); return Math.max(d - 0.0065, -0.004 - d, Math.min(nose, brow, cheek)) * 0.8 } })
  add({ name: 'bridle', mat: Mat.LEATHER, f: bridle.build(), box: [-0.11, 1.38, 0.95, 0.11, 1.86, 1.42], h: 0.0052, tris: [180, 20, 0], bone: rigid(Bone.NECK), margin: 0.002 })
  const bit = new Clay().add(cap([0.056, 1.475, 1.325], [0.062, 1.405, 1.29], 0.006, 0.005)).add(ring([0.057, 1.443, 1.308], 0.013, 0.004, [0, 0, 90]), 0.003)
  add({ name: 'bit', mat: Mat.BRONZE, f: bit.build(), box: bit.box, h: 0.0036, tris: [34, 0, 0], bone: rigid(Bone.NECK), pair: true })
  return list
}

export const RIDER_ARM = { S: [0.17, 1.408, -0.005] as V3, E: [0.25, 1.165, 0.045] as V3, H: [0.082, 1.075, 0.36] as V3 }
/** 膝、踝：骑手腿紧贴马腹（骑手坐标） */
const RL = { hip: [0.105, 0.9, 0.02] as V3, knee: [0.305, 0.66, 0.32] as V3, ankle: [0.3, 0.27, 0.17] as V3 }

function riderParts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), base: V3 = [0, HEAD_Y, 0]
  list.push(...headParts({ ...FACE, jaw: 0.98, eye: 0.9, age: 0.5, stubble: 0.45 }, { tris: [1300, 130] }), plainHead({ tris: [0, 0, 20] }))
  // 圆漆盔：帽檐压铜圈，顶后一只短铜管，拖出杏色长缨
  const cp = scalp(hairline(0.058, 0.026, -0.07), 0.0125).add(ell([0, 0.118, -0.036], [0.03, 0.016, 0.034]), 0.03), rim = new Clay().add(ring([0, 0.0555, -0.012], 0.0875, 0.0036, [-7, 0, 0], 1, 1.17, 2)).add(cap([0, 0.122, -0.052], [0, 0.146, -0.078], 0.0085, 0.0105), 0.003)
  const pl = new Clay().add(tube([[0, 0.14, -0.072], [0, 0.152, -0.105], [0.004, 0.118, -0.15], [0.008, 0.045, -0.165], [0.006, -0.03, -0.15]], [0.0075, 0.0135, 0.0175, 0.0165, 0.003]), 0.012).shape((x, y, z, d) => d - 0.002 * Math.sin(x * 420 + z * 160 + y * 20))
  add({ name: 'cap', mat: Mat.LEATHER, f: cp.build(), box: cp.box, h: 0.0055, tris: [210, 38, 10], at: base, bone: onHead, margin: 0.003, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'rim', mat: Mat.BRONZE, f: rim.build(), box: rim.box, h: 0.0036, tris: [90, 0, 0], at: base, bone: onHead, margin: 0.002 })
  add({ name: 'plume', mat: Mat.CORD, f: pl.build(), box: pl.box, h: 0.0056, tris: [120, 22, 8], at: base, bone: onHead, margin: 0.002 })
  const st = new Clay().add(tube([[0.079, 0.0, 0.012], [0.074, -0.045, 0.02], [0.05, -0.094, 0.032], [0, -0.124, 0.05]], 0.0042), 0.002, true)
  add({ name: 'strap', mat: Mat.CORD, f: st.build(), box: st.box, h: 0.003, tris: [60, 0, 0], at: base, bone: onHead, margin: 0.002 })
  const mo = moustache(1, 1.1)
  add({ name: 'moustache', mat: Mat.HAIR, f: mo.build(), box: mo.box, h: 0.0018, tris: [70, 0, 0], at: base, bone: onHead, margin: 0.001, eps: 0.0006 })
  // 短甲：无披膊，下缘及腰
  const cu = cuirass().shape((_x, y, _z, d) => Math.max(d, 0.915 - y))
  add({ name: 'cuirass', mat: Mat.ARMOR, f: cu.build(), box: cu.box, h: 0.0085, tris: [430, 80, 0], bone: torsoBone, eps: 0.0026 })
  const c2 = new Clay().add(loft(CUIRASS.slice(2), 0.012))
  add({ name: 'cuirass2', mat: Mat.ARMOR, f: c2.build(), box: c2.box, h: 0.018, tris: [0, 0, 18], bone: torsoBone, solid: false })
  for (const [n, s, o] of [['lapelL', 1, 0.007], ['lapelR', -1, 0.0005]] as const) { const c = lapel(s, o); add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0052, tris: [100, 0, 0], bone: torsoBone, margin: 0.002, paint: (_x, _y, _z, p) => { p[2] = 1 } }) }
  const ch = chest()
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.009, tris: [50, 12, 0], bone: torsoBone, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  const bt = new Clay().add(loft([[1.002, 0.187, 0.145, 0.004], [1.042, 0.187, 0.1445, 0.004]], 0.004)).sub(loft([[0.98, 0.168, 0.126, 0.004], [1.07, 0.168, 0.126, 0.004]], 0))
  add({ name: 'belt', mat: Mat.LEATHER, f: bt.build(), box: bt.box, h: 0.0065, tris: [80, 0, 0], bone: torsoBone, margin: 0.003 })
  list.push(...armParts({ ...RIDER_ARM, r: [0.058, 0.052, 0.043], tris: [180, 32, 8] }, Bone.TORSO, Bone.ARM_L, Bone.FORE_L))
  // 袍下摆分覆两腿；膝下为裤，着短靴
  const rb = new Clay().add(loft([[0.82, 0.18, 0.17, 0], [0.95, 0.168, 0.135, 0.004], [1.02, 0.158, 0.118, 0.004]], 0.03))
  rb.add(cap(RL.hip, [0.292, 0.69, 0.285], 0.112, 0.092), 0.06, true).add(ell([0, 0.86, -0.1], [0.17, 0.07, 0.12]), 0.06)
  rb.shape((x, y, z, d) => { const a = Math.abs(x) * 0.75 + z * 0.7; return d - 0.006 * Math.sin(a * 60 + y * 22) * smooth(0.08, 0.22, a) })
  rb.shape((x, _y, z, d) => Math.max(d, Math.abs(x) * 0.62 + z * 0.79 - 0.445))
  add({ name: 'robe', mat: Mat.ROBE, f: rb.build(), box: rb.box, h: 0.0115, tris: [300, 60, 14], bone: (x, y, _z, o) => { o[0] = Bone.TORSO; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R; o[2] = smooth(0.98, 0.84, y) }, margin: 0.012, paint: (x, _y, z, p) => { p[2] = 0.5 + (Math.abs(x) * 0.62 + z * 0.79 - 0.42) * 6 } })
  const tr = new Clay().add(cap([0.25, 0.73, 0.22], RL.knee, 0.075, 0.063)).add(cap(RL.knee, RL.ankle, 0.062, 0.041), 0.025).add(ell([0.31, 0.5, 0.22], [0.045, 0.1, 0.05], [20, 0, 0]), 0.03)
  add({ name: 'legs', mat: Mat.TROUSER, f: tr.build(), box: tr.box, h: 0.0085, tris: [100, 20, 6], bone: rigid(Bone.SHIN_L), pair: true })
  const bo = new Clay().add(cap([0.301, 0.33, 0.192], [0.3, 0.245, 0.16], 0.047, 0.045)).add(ell([0.303, 0.212, 0.215], [0.038, 0.032, 0.105], [12, 0, 0]), 0.03).add(ell([0.302, 0.215, 0.145], [0.035, 0.036, 0.045]), 0.02)
  add({ name: 'boot', mat: Mat.LEATHER, f: bo.build(), box: bo.box, h: 0.0075, tris: [90, 14, 6], bone: rigid(Bone.SHIN_L), pair: true })
  return list
}

/** 令旗杆插在背后；旗面沿 -z 飘 */
export const BANNER = { x: 0, z: -0.2, y0: 1.72, y1: 3.02, w: 0.62, h: 0.44 }
function banner(lod: number): Raw | null {
  const [nu, nv] = [[10, 6], [6, 3], [4, 1]][lod]!, { x, z, y0, y1 } = BANNER, r: Raw[] = []
  r.push(rod([x, y0, z + 0.02], [x, y1, z], () => 0.0095, [6, 4, 3][lod]!, 1, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.WOOD))
  if (lod === 0) r.push(rod([x, y1 - 0.004, z], [x, y1 + 0.07, z], t => [0.012, 0.015, 0.003][Math.round(t * 2)]!, 6, 2, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.BRONZE, true))
  r.push(cloth(nu!, nv!, Mat.FLAG_R, Bone.FLAG_R, { x, z, y1, h: BANNER.h }))
  return join(r)
}
/** 缰绳：自衔镳到手 */
function reins(lod: number): Raw | null {
  if (lod > 1) return null
  const H: V3 = [RIDER_ARM.H[0] - 0.005, RIDER_ARM.H[1] + SEAT[1] - 0.02, RIDER_ARM.H[2] + SEAT[2]], a: V3 = [0.06, 1.443, 1.305], n = [6, 3][lod]!, r = rod(a, H, () => 0.0055, 3, n, [Bone.NECK, Bone.TORSO, 0], Mat.LEATHER)
  for (let i = 0; i < r.pos.length / 3; i++) { const t = Math.floor(i / 3) / n; r.pos[i * 3 + 1]! -= 0.055 * Math.sin(Math.PI * t); r.rig[i * 4 + 2] = Math.round(255 * t) }
  return mirrored(r)
}

function far(): Raw {
  const r = emptyRaw()
  const put = (p: V3, n: V3, bone: number, mat: number, ao = 215) => { r.pos.push(...p); r.nor.push(...n); r.rig.push(bone, bone, 0, mat); r.paint.push(ao, 0, 0, 0); return r.pos.length / 3 - 1 }
  const slab = (z: number, y0: number, y1: number, w: number) => [put([w, y1, z], [0.6, 0.8, 0], Bone.HORSE, Mat.HORSE), put([w * 0.9, y0, z], [0.8, -0.5, 0], Bone.HORSE, Mat.HORSE, 130), put([-w * 0.9, y0, z], [-0.8, -0.5, 0], Bone.HORSE, Mat.HORSE, 130), put([-w, y1, z], [-0.6, 0.8, 0], Bone.HORSE, Mat.HORSE)]
  const wall = (a: number[], b: number[]) => a.forEach((v, i) => { const j = (i + 1) % 4; r.idx.push(v, b[j]!, a[j]!, v, b[i]!, b[j]!) })
  const f = slab(0.62, 0.92, 1.36, 0.16), h = slab(-0.72, 0.95, 1.36, 0.18)
  wall(f, h)
  r.idx.push(f[0]!, f[3]!, f[2]!, f[0]!, f[2]!, f[1]!, h[0]!, h[2]!, h[3]!, h[0]!, h[1]!, h[2]!)
  // 颈与头：两侧各一片四边
  const nk = [put([0, 1.34, 0.34], [0, 0.3, 0.3], Bone.NECK, Mat.HORSE), put([0.1, 1.05, 0.66], [1, 0, 0.3], Bone.NECK, Mat.HORSE), put([-0.1, 1.05, 0.66], [-1, 0, 0.3], Bone.NECK, Mat.HORSE), put([0, 1.92, 0.98], [0, 0.25, 0.5], Bone.NECK, Mat.HORSE), put([0, 1.42, 1.4], [0, 0.2, 1], Bone.NECK, Mat.HORSE)] as const
  r.idx.push(nk[0], nk[3], nk[1], nk[0], nk[2], nk[3], nk[1], nk[3], nk[4], nk[2], nk[4], nk[3])
  // 骑手
  const S = SEAT[1], c = [put([0.19, 0.86 + S, 0.14], [0.6, 0, 0.8], Bone.TORSO, Mat.ARMOR), put([0.19, 0.86 + S, -0.16], [0.6, 0, -0.8], Bone.TORSO, Mat.ARMOR), put([-0.19, 0.86 + S, -0.16], [-0.6, 0, -0.8], Bone.TORSO, Mat.ARMOR), put([-0.19, 0.86 + S, 0.14], [-0.6, 0, 0.8], Bone.TORSO, Mat.ARMOR)], n = [put([0.2, 1.42 + S, 0], [0.7, 0.7, 0.2], Bone.TORSO, Mat.ARMOR), put([-0.2, 1.42 + S, 0], [-0.7, 0.7, 0.2], Bone.TORSO, Mat.ARMOR)] as const
  r.idx.push(c[0]!, c[1]!, n[0], c[2]!, c[3]!, n[1], c[3]!, c[0]!, n[0], c[3]!, n[0], n[1], c[1]!, c[2]!, n[1], c[1]!, n[1], n[0])
  r.idx.push(n[0], n[1], put([0, 1.56 + S, 0.01], [0, 0.6, 0.8], Bone.TORSO, Mat.ARMOR))
  farHead(r, put, (a, apex) => a.forEach((v, k) => r.idx.push(v, a[(k + 1) % 4]!, apex)), S, Mat.LEATHER, [0, 1.81, -0.07], SEAT[2])
  const side = [
    shard([[0.24, 0.92 + S, 0.05], [0.33, 0.68 + S, 0.36], [0.3, 0.2 + S, 0.18]], Bone.SHIN_L, Mat.ROBE, [1, 0.1, 0.3]),
    shard([[0.15, 0.95, 0.36], [0.15, 0.95, 0.54], [0.15, 0, 0.47]], Bone.FL_UP, Mat.HORSE, [1, 0, 0], 150),
    shard([[0.15, 0.98, -0.62], [0.15, 0.98, -0.34], [0.15, 0, -0.57]], Bone.HL_UP, Mat.HORSE, [1, 0, 0], 150),
  ]
  return join([faced(r), mirrored(join(side)),
    shard([[0, 1.3, -0.7], [0.03, 1.2, -0.82], [0, 0.7, -0.83]], Bone.TAIL, Mat.MANE, [1, 0, -0.3]),
    shard([[-0.012, BANNER.y0, BANNER.z], [0.012, BANNER.y0, BANNER.z], [0, BANNER.y1, BANNER.z]], Bone.FLAG_R, Mat.WOOD, [0, 0, -1]), cloth(1, 1, Mat.FLAG_R, Bone.FLAG_R, { x: 0, z: BANNER.z, y1: BANNER.y1, h: BANNER.h })])
}

export function rider(): FigureDef {
  return { kind: 'rider', lods: 4, parts: [...horseParts(), ...lifted(riderParts(), SEAT)], raws: [{ name: 'banner', raw: banner }, { name: 'reins', raw: reins }], far, radius: 2.2 }
}
void box
