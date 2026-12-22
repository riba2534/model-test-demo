/** 牛顿：银白卷曲假发，绛红长外套镶金边，领巾、长马甲、及膝马裤与带扣鞋 */
import { armParts, FACE, headParts, mix3, sub3, unit } from './human.ts'
import { join, rigid, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { box, cap, Clay, ell, loft, ring, smax, smooth, tube, type Prim, type V3 } from './sdf.ts'
import { legBone, skirtBone, torsoBone } from './soldier.ts'
import { coat, headAt, leatherShoe, onBody, onTorso, pant, patch, studs } from './tailor.ts'
import { Bone, Mat } from './types.ts'

type K = [number, number, number, number]
const VEST: K[] = [[0.73, 0.206, 0.17, 0.004], [0.84, 0.19, 0.152, 0.004], [0.95, 0.176, 0.138, 0.004], [1.05, 0.168, 0.131, 0.005], [1.16, 0.172, 0.13, 0.004], [1.26, 0.18, 0.13, 0.003], [1.35, 0.176, 0.12, 0], [1.41, 0.155, 0.106, -0.006], [1.45, 0.107, 0.089, -0.012], [1.48, 0.077, 0.075, -0.016], [1.5, 0.068, 0.069, -0.018]]
const COAT: K[] = [[0.5, 0.312, 0.268, -0.012], [0.62, 0.282, 0.236, -0.006], [0.78, 0.236, 0.192, 0], [0.92, 0.203, 0.162, 0.004], [1.04, 0.187, 0.15, 0.004], [1.15, 0.188, 0.148, 0.004], [1.26, 0.195, 0.147, 0.003], [1.35, 0.191, 0.136, 0], [1.41, 0.17, 0.121, -0.006], [1.45, 0.122, 0.103, -0.012], [1.477, 0.088, 0.086, -0.017]]
const OPEN = (y: number) => 0.046 + smooth(1.15, 0.5, y) * 0.062 + smooth(1.3, 1.45, y) * 0.012
const FOLD = (y: number, a: number) => { const g = smooth(1.0, 0.5, y) * smooth(0.5, 1.1, Math.abs(a)); return g * (0.017 * Math.sin(a * 8 + 0.6) + 0.007 * Math.sin(a * 17 + 2)) + 0.002 * Math.sin(a * 7 + y * 19) }
const P = POSES.newton
const coatBone: BoneFn = (x, y, z, o) => { if (y > 1) return torsoBone(x, y, z, o); skirtBone(x, y, z, o); o[2] *= 0.5 }

/** 假发：中分，两侧卷束垂到胸前与肩后 */
function wig(): Clay {
  const c = new Clay()
  c.add(ell([0, 0.045, -0.018], [0.09, 0.092, 0.107])).add(cap([0.078, 0.02, -0.03], [0.1, -0.16, -0.03], 0.034, 0.042), 0.03, true).add(ell([0, -0.07, -0.085], [0.095, 0.15, 0.05]), 0.03)
  const N = 12
  for (let i = 0; i < N; i++) {
    const t = 0.86 + (Math.PI - 0.9) * (i / (N - 1)) ** 0.92, s = Math.sin(t), q = Math.cos(t), j = Math.abs(Math.sin(i * 12.9)) , front = smooth(1.5, 0.8, t)
    const pts: V3[] = [[0.004 + 0.01 * s, 0.132 - 0.008 * j, 0.05 - 0.1 * (i / N)], [0.058 * s, 0.113, 0.076 * q - 0.014], [0.094 * s, 0.052, 0.107 * q - 0.012 - 0.008 * front], [0.116 * s + 0.004 * j, -0.03, 0.106 * q - 0.014 - 0.006 * front], [0.128 * s, -0.105, 0.108 * q - 0.012 + 0.012 * front], [0.133 * s - 0.016 * front, -0.175 - 0.012 * j, 0.112 * q + 0.034 * front], [0.128 * s - 0.03 * front, -0.235 - 0.03 * j - 0.03 * front, 0.114 * q + 0.052 * front]]
    c.add(tube(pts, [0.011, 0.0165, 0.0195, 0.0215, 0.023, 0.0215, 0.0105]), 0.0045, true)
  }
  // 额上隆起的两峰
  c.add(tube([[0.005, 0.122, 0.054], [0.023, 0.136, 0.044], [0.05, 0.115, 0.032], [0.08, 0.07, 0.026]], [0.011, 0.0185, 0.021, 0.018]), 0.006, true)
  return c.shape((x, y, z, d) => {
    const a = Math.atan2(Math.abs(x), z + 0.02), k = smooth(0.09, 0.0, y), id = Math.round((a - 0.86) * 5.0)
    d -= 0.0044 * k * Math.sin(y * 185 + id * 2.1 + a * 9) + 0.0016 * Math.sin(a * 62 + y * 25)
    // 露出面部
    return smax(d, Math.min(0.071 - Math.abs(x) * (y < 0.03 ? 1 : 0.94) - smooth(0.03, 0.1, y) * 0.05, z - 0.012, 0.095 - y + 0.2 * Math.abs(x)) , 0.012)
  })
}
const wigBone: BoneFn = (_x, y, _z, o) => { o[0] = Bone.HEAD; o[1] = Bone.TORSO; o[2] = 0.85 * (1 - smooth(1.38, 1.56, y)) }

function buttons(lod: number): Raw | null {
  if (lod) return null
  const g: [number, number, number] = [Bone.TORSO, Bone.TORSO, 0], root: [number, number, number] = [Bone.ROOT, Bone.ROOT, 0], hi: { p: V3; n: V3; r: number }[] = [], lo: typeof hi = [], small: typeof hi = []
  for (let i = 0; i < 15; i++) for (const s of [1, -1]) { const y = 1.385 - i * 0.052, b = onBody(COAT, s * (OPEN(y) + 0.024), y, 0.0012); (y > 0.95 ? hi : lo).push({ ...b, r: 0.0098 }) }
  for (let i = 0; i < 7; i++) small.push({ ...onBody(VEST, 0.004, 1.27 - i * 0.042, 0.001), r: 0.0066 })
  const r = [studs(hi, Mat.BRONZE, g, 8), studs(lo, Mat.BRONZE, root, 8), studs(small, Mat.BRONZE, g, 6)]
  for (const [a, up] of [[P.R, Bone.FORE_R], [P.L, Bone.FORE_L]] as const) { const u = unit(sub3(a.H, a.E)), s = Math.sign(a.H[0]), l = Math.hypot(...sub3(a.H, a.E)); r.push(studs([-0.6, 0, 0.6].map(q => { const n = unit([s * Math.cos(q), 0, Math.sin(q)]), c = mix3(a.E, a.H, 1 - 0.172 / l), k = 0.0695; return { p: [c[0] + n[0] * k, c[1] + n[1] * k - u[1] * 0, c[2] + n[2] * k] as V3, n, r: 0.0085 } }), Mat.BRONZE, [up, up, 0], 8)) }
  return join(r)
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), linen = (_x: number, _y: number, _z: number, p: [number, number, number]) => { p[0] = 1; p[2] = 1 }
  list.push(...headParts({ ...FACE, jaw: 0.88, cheek: 0.86, bone: 1.12, brow: 1.2, noseL: 1.1, noseW: 0.92, noseH: 2.3, hook: 0.8, lip: 0.8, eye: 1.16, slant: -3, deep: 1.35, chin: 1.3, age: 0.95, stubble: 0, long: 1.1, mouth: 0.88 }, { tris: [4300, 240] }))
  const wg = wig()
  add({ name: 'wig', mat: Mat.WIG, f: wg.build(), box: [-0.17, -0.31, -0.16, 0.17, 0.175, 0.2], h: 0.0056, tris: [5000, 400], at: headAt, bone: wigBone, margin: 0.012, eps: 0.0022 })
  // 领巾：绕颈的带与垂下的两叠
  const cr = new Clay().add(loft([[1.452, 0.078, 0.08, -0.014], [1.48, 0.0705, 0.0745, -0.016], [1.522, 0.0665, 0.069, -0.02]], 0.006, (y, a) => 0.0022 * Math.sin(y * 260 + a * 3)))
  cr.add(ell([0, 1.462, 0.07], [0.021, 0.018, 0.016]), 0.008)
  const fall = (y0: number, y1: number, w0: number, w1: number, z0: number, z1: number, th: number): Prim => { const b = loft([[y1, w1, th, z1], [(y0 + y1) / 2, (w0 + w1) * 0.55, th, (z0 + z1) / 2 + 0.004], [y0, w0, th * 0.8, z0]], 0.004, (y, _a, x) => (0.0045 * Math.sin(x * 330 + y * 9) + 0.002 * Math.sin(x * 610 + 1)) * smooth(y0, y0 - 0.05, y)); return b }
  cr.add(fall(1.456, 1.27, 0.018, 0.046, 0.088, 0.142, 0.013), 0.005).add(fall(1.452, 1.34, 0.016, 0.052, 0.098, 0.142, 0.012), 0.004)
  add({ name: 'cravat', mat: Mat.ROBE, f: cr.build(), box: [-0.09, 1.262, -0.095, 0.09, 1.53, 0.17], h: 0.0046, tris: [1240, 90], bone: onTorso, margin: 0.004, eps: 0.0016, paint: linen })
  // 长马甲
  const v0 = new Clay().add(loft(VEST, 0.006, (y, a) => 0.002 * Math.sin(a * 9 + y * 24))).shape((x, y, z, d) => smax(smax(d, z > 0 && y < 0.98 ? (0.004 + (0.98 - y) * 0.16 - Math.abs(x)) * 0.98 : -1, 0.003), z < -0.02 ? 0.9 - y : -1, 0.003))
  add({ name: 'vest', mat: Mat.SILK, f: v0.build(), box: v0.box, h: 0.0078, tris: [1000, 70], bone: torsoBone, margin: 0.006, paint: (x, y, z, p) => { p[2] = 0.5 + (0.008 - (z > 0 ? Math.min(Math.abs(x) - (y < 0.98 ? 0.004 + (0.98 - y) * 0.16 : 0), y - 0.73) : 1)) * 8 } })
  // 外套：对襟敞开，下摆三道大褶
  const ct = coat(COAT, { thick: 0.0165, open: OPEN, neck: 0.076, vent: 0.92, fold: FOLD })
  ct.shape((x, y, z, d) => z > -0.02 ? d - 0.0045 * smooth(0.003, -0.003, Math.max(Math.abs(Math.abs(x) - 0.166) - 0.052, Math.abs(y - 0.845) - 0.028)) : d)
  add({ name: 'coat', mat: Mat.WOOL, f: ct.build(), box: ct.box, h: 0.0092, tris: [3500, 0], bone: coatBone, margin: 0.025, eps: 0.004,
    paint: (x, y, z, p) => { const e = Math.min(z > 0 ? Math.abs(x) - OPEN(y) : 1, y - 0.5); p[2] = 0.5 + (0.0125 - e) * 7 } })
  // 远级另雕一件厚壁的，薄壳折叠不下去
  const c1 = coat(COAT, { thick: 0.036, open: OPEN, neck: 0.076, vent: 0.92, fold: FOLD })
  add({ name: 'coat1', mat: Mat.WOOL, f: c1.build(), box: c1.box, h: 0.0125, tris: [0, 330], bone: coatBone, margin: 0.03, eps: 0.004, paint: (x, y, z, p) => { p[2] = 0.5 + (0.0125 - Math.min(z > 0 ? Math.abs(x) - OPEN(y) : 1, y - 0.5)) * 7 } })
  const cl = patch([[OPEN(1.44) - 0.004, 1.43], [0.095, 1.425], [0.085, 1.478], [0.05, 1.485]], COAT, 0.004, 0.016)
  add({ name: 'neckband', mat: Mat.WOOL, f: cl.build(), box: cl.box, h: 0.0048, tris: [240, 24], bone: onTorso, margin: 0.014, paint: (_x, _y, _z, p) => { p[2] = 1 } })
  // 袖、翻袖、花边、手
  for (const [n, a, up, lo, hand] of [['L', P.L, Bone.ARM_L, Bone.FORE_L, { fwd: [-0.1, -0.95, 0.22], up: [-0.45, 0.2, 0.85], open: 2 }], ['R', P.R, Bone.ARM_R, Bone.FORE_R, { fwd: [0.1, -0.93, 0.33], up: [0.45, 0.2, 0.85], point: 1, open: 0.5 }]] as const) {
    const u = unit(sub3(a.H, a.E)), l = Math.hypot(...sub3(a.H, a.E)), q = (t: number): V3 => mix3(a.E, a.H, 1 - t / l), along = (x: number, y: number, z: number) => -((x - a.H[0]) * u[0] + (y - a.H[1]) * u[1] + (z - a.H[2]) * u[2])
    list.push(...armParts({ S: a.S, E: a.E, H: a.H, r: [0.064, 0.058, 0.055], cuff: 0.13, fold: 1, trim: 0, mat: Mat.WOOL, tris: [760, 90], hand: hand as never }, Bone.TORSO, up, lo, { pair: false, name: n }).map(p => p.name.startsWith('fist') ? { ...p, tris: [640, 44] } : p.name.startsWith('wrist') ? { ...p, tris: [70, 8] } : { ...p, margin: 0.03, paint: () => {} }))
    const cu = new Clay().add(cap(q(0.2), q(0.1), 0.066, 0.0745)).shape((x, y, z, d) => smax(d, Math.max(along(x, y, z) - 0.216, 0.108 - along(x, y, z)), 0.006)).sub(cap(q(0.13), q(0.05), 0.056, 0.06), 0.003)
    add({ name: 'cuff' + n, mat: Mat.WOOL, f: cu.build(), box: cu.box, h: 0.0062, tris: [560, 50], bone: rigid(lo), margin: 0.006, paint: (x, y, z, p) => { const t = along(x, y, z); p[2] = 0.5 + (0.011 - Math.min(0.216 - t, t - 0.108)) * 9 } })
    const w = unit([u[2], 0, -u[0]]), v: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const lc = new Clay().add(cap(q(0.13), q(0.045), 0.036, 0.047)).shape((x, y, z, d) => { const t = along(x, y, z), X = (x - a.H[0]) * w[0] + (z - a.H[2]) * w[2], Y = (x - a.H[0]) * v[0] + (y - a.H[1]) * v[1] + (z - a.H[2]) * v[2], g = Math.atan2(Y, X); return smax(d - smooth(0.12, 0.05, t) * (0.0055 * Math.sin(g * 11) + 0.002 * Math.sin(g * 23)), 0.05 + 0.005 * Math.sin(g * 11 + 1) - t, 0.003) }).sub(cap(q(0.09), q(0.03), 0.029, 0.041), 0.003)
    add({ name: 'lace' + n, mat: Mat.ROBE, f: lc.build(), box: lc.box.map((b, i) => b + (i < 3 ? -0.012 : 0.012)) as never, h: 0.0042, tris: [400, 30], bone: rigid(lo), margin: 0.004, eps: 0.0014, paint: linen })
  }
  // 马裤、白袜、带扣鞋
  const br = pant(0.093, 0.0655, 0.455).add(ell([0.05, 0.9, 0.0], [0.12, 0.1, 0.12]), 0.04).add(ring([0.0985, 0.468, 0.003], 0.0585, 0.0055, undefined, 1, 1, 2.2), 0.002)
  add({ name: 'breeches', mat: Mat.TROUSER, f: br.build(), box: [0, 0.45, -0.13, 0.19, 1.0, 0.14], h: 0.0078, tris: [420, 44], bone: legBone, pair: true, margin: 0.012 })
  const st = new Clay().add(cap([0.098, 0.52, 0.004], [0.105, 0.1, -0.018], 0.054, 0.0335)).add(ell([0.103, 0.36, -0.03], [0.047, 0.11, 0.046]), 0.035)
  add({ name: 'stockings', mat: Mat.ROBE, f: st.build(), box: st.box, h: 0.0075, tris: [280, 34], bone: legBone, pair: true, margin: 0.006, paint: linen })
  const so = leatherShoe(0.03).add(box([0.111, 0.09, 0.035], [0.026, 0.026, 0.006], 0.005, [-32, 7, 0]), 0.006), bk = new Clay().add(box([0.1125, 0.0745, 0.0665], [0.0215, 0.0165, 0.004], 0.003, [-48, 7, 0])).sub(box([0.1125, 0.0745, 0.0665], [0.0145, 0.0095, 0.012], 0.002, [-48, 7, 0]))
  add({ name: 'shoe', mat: Mat.LEATHER, f: so.build(), box: so.box, h: 0.0052, tris: [520, 40], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'buckle', mat: Mat.BRONZE, f: bk.build(), box: bk.box, h: 0.0028, tris: [130, 0], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.003 })
  return list
}

export const newton = (): FigureDef => ({ kind: 'newton', lods: 2, parts: parts(), raws: [{ name: 'buttons', raw: buttons }], radius: 1.5 })
