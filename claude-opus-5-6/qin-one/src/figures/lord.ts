/** 沧君：年长的国君。本色麻绸宽袍、素带、木冠，长须皆白，身无佩剑 */
import { armParts, FACE, hairline, headParts, onHead, scalp } from './human.ts'
import { rigid, type BoneFn, type FigureDef, type Part } from './part.ts'
import { POSES } from './poses.ts'
import { box, cap, Clay, cyl, ell, loft, ring, smooth, tube } from './sdf.ts'
import { chest, lapel } from './soldier.ts'
import { gownBody, headAt, onTorso, sash, wideSleeve } from './tailor.ts'
import { Bone, Mat } from './types.ts'
import { beard } from './warden.ts'

type K = [number, number, number, number]
const BODY: K[] = [[0.004, 0.345, 0.325, -0.03], [0.08, 0.322, 0.298, -0.022], [0.3, 0.29, 0.255, -0.006], [0.55, 0.258, 0.216, 0.002], [0.76, 0.226, 0.182, 0.004], [0.92, 0.192, 0.152, 0.006], [1.04, 0.176, 0.139, 0.008], [1.14, 0.178, 0.137, 0.006], [1.25, 0.184, 0.133, 0.004], [1.34, 0.18, 0.123, 0], [1.4, 0.157, 0.108, -0.006], [1.445, 0.11, 0.091, -0.012], [1.475, 0.08, 0.077, -0.015], [1.5, 0.07, 0.07, -0.018]]
const P = POSES.newton
const robeBone: BoneFn = (x, y, _z, o) => {
  if (y > 0.92) { o[0] = Bone.TORSO; o[1] = Bone.ROOT; o[2] = 1 - smooth(0.92, 1.06, y); return }
  o[0] = Bone.ROOT; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R; o[2] = smooth(0.96, 0.5, y) * smooth(0, 0.16, Math.abs(x)) * 0.5
}
/** 垂地的长褶：自腰带下散开 */
const folds = (y: number, a: number) => { const g = smooth(1.0, 0.25, y); return g * (0.019 * Math.sin(a * 7 + 0.9 * Math.sin(a * 2.3)) + 0.009 * Math.sin(a * 13 + 2.2) + 0.004 * Math.sin(a * 29 + 1)) }

/** 木冠：一道宽木圈托三块立板，中高侧低，板顶削圆；横贯一支木簪 */
function crown(): Clay {
  const c = new Clay().add(cyl([0, 0.104, -0.026], 0.0585, 0.0145, 0.004, [-7, 0, 0])).sub(cyl([0, 0.106, -0.026], 0.0495, 0.03, 0, [-7, 0, 0]), 0.002)
  for (const [x, h, w, z] of [[0, 0.056, 0.0185, 0.03], [0.0375, 0.034, 0.0135, 0.017]] as const) c.add(box([x, 0.104 + h / 2, z], [w, h / 2 + 0.012, 0.0042], 0.003, [-9, x * 900, 0]), 0.002, x > 0).add(ell([x, 0.104 + h + 0.01, z - 0.004], [w, w * 0.8, 0.0042], [-9, x * 900, 0]), 0.002, x > 0)
  // 立板中缝与圈上两道细槽
  c.shape((x, y, z, d) => { const r = Math.hypot(x, z + 0.026), a = Math.exp(-(((y - 0.108 + z * 0.12) / 0.0016) ** 2)) * (r > 0.056 ? 1 : 0); return d + 0.0012 * a })
  return c.add(cap([-0.098, 0.122, -0.034], [0.09, 0.122, -0.034], 0.0042, 0.0036)).add(ell([-0.101, 0.122, -0.034], [0.009, 0.0068, 0.0068]), 0.003)
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), { crownClay, knot } = { crownClay: crown(), knot: new Clay().add(ell([0, 0.128, -0.028], [0.037, 0.026, 0.038])).add(ring([0, 0.137, -0.028], 0.02, 0.014, [6, 0, 8]), 0.006) }
  const face = { ...FACE, jaw: 0.95, cheek: 0.9, bone: 1.2, brow: 1.15, noseL: 1.1, noseH: 1.35, noseW: 1.06, hook: 0.2, lip: 0.8, eye: 0.8, slant: -3, deep: 1.3, chin: 1, age: 1.35, stubble: 0 }
  list.push(...headParts(face, { tris: [4800, 240], neck: 0.95 }))
  const sc = scalp(hairline(0.09, 0.05), 0.0065)
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.004, tris: [800, 80], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'knot', mat: Mat.HAIR, f: knot.build(), box: knot.box, h: 0.004, tris: [360, 30], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'crown', mat: Mat.WOOD, f: crownClay.build(), box: [-0.115, 0.07, -0.095, 0.1, 0.2, 0.05], h: 0.0028, tris: [1700, 110], at: headAt, bone: onHead, margin: 0.003, eps: 0.001 })
  // 长须：两颐与颏下，垂到胸口
  const bd = new Clay().add(beard(face, 0.0055, 0).prim), hang = (x: number, z: number, l: number, r: number, sway: number) => bd.add(tube([[x, -0.096, z], [x * 1.12 + sway * 0.3, -0.096 - l * 0.45, z + 0.014], [x * 0.9 + sway * 0.8, -0.096 - l * 0.8, z + 0.03], [x * 0.55 + sway, -0.096 - l, z + 0.034]], [r, r * 1.05, r * 0.7, 0.0008]), 0.0055)
  for (let i = 0; i < 13; i++) { const a = i * 2.4, q = Math.sqrt(i / 13), x = Math.cos(a) * 0.024 * q, z = 0.062 + Math.sin(a) * 0.013 * q; hang(x, z, 0.16 + 0.07 * Math.abs(Math.sin(i * 1.9)) - 0.05 * q, 0.0098 - 0.002 * q, 0.004 * Math.sin(i * 3)) }
  // 髭顺嘴角垂下
  bd.add(tube([[0.003, -0.0535, 0.0985], [0.0145, -0.0565, 0.095], [0.028, -0.0665, 0.083], [0.035, -0.095, 0.075], [0.034, -0.15, 0.083]], [0.0024, 0.0046, 0.0046, 0.0042, 0.0006]), 0.004, true)
  add({ name: 'beard', mat: Mat.HAIR, f: bd.build(), box: [-0.08, -0.34, -0.035, 0.08, -0.03, 0.13], h: 0.0032, tris: [2300, 120], at: headAt, bone: (_x, y, _z, o) => { o[0] = Bone.HEAD; o[1] = Bone.TORSO; o[2] = 0.45 * smooth(1.52, 1.36, y) }, margin: 0.002, eps: 0.0014 })
  // 宽袍
  const up = gownBody(BODY, 0.002).shape((x, y, z, d) => d - folds(y, Math.atan2(x, z)) - 0.007 * smooth(1.0, 0.8, y) * smooth(-0.006, 0.006, x + 0.1 - (0.9 - y) * 0.06) * (z > 0 ? 1 : 0)).sub(loft([[-0.05, 0.322, 0.302, -0.03], [0.004, 0.317, 0.297, -0.03], [0.08, 0.294, 0.27, -0.022]], 0.02, folds), 0.004)
  add({ name: 'gown', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0105, tris: [4300, 420], bone: robeBone, margin: 0.012, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.034 - y) * 4 } })
  const yoke = BODY.slice(8)
  for (const [n, s, o, linen] of [['lapelL', 1, 0.0095, 0], ['lapelR', -1, 0.0025, 0], ['innerL', 1, -0.002, 1], ['innerR', -1, -0.004, 1]] as const) {
    const c = lapel(s, o, linen ? 0.03 : 0.056, BODY, linen ? 0.022 : -0.01, s > 0 && !linen ? 0.19 : 0.02, s > 0 && !linen ? 1.09 : 1.27)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [160, 0] : s > 0 ? [560, 130] : [340, 50], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest(yoke)
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [90, 12], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 素带与垂绅，系一枚河石
  const sa = sash(1.0, 1.078, BODY, 0.01).add(cap([0.012, 1.036, 0.156], [-0.012, 1.036, 0.156], 0.02, 0.02, [0, 0, 1], 0.6), 0.008).add(cap([0.012, 1.02, 0.164], [0.022, 0.52, 0.236], 0.017, 0.022, [0, 0.14, 1], 0.32), 0.006).add(cap([-0.012, 1.02, 0.164], [-0.03, 0.6, 0.226], 0.017, 0.022, [0, 0.14, 1], 0.32), 0.006)
  add({ name: 'sash', mat: Mat.SILK, f: sa.build(), box: [-0.21, 0.49, -0.16, 0.21, 1.09, 0.265], h: 0.006, tris: [1300, 90], bone: robeBone, margin: 0.004 })
  const st = new Clay().add(ell([0.118, 0.845, 0.166], [0.0185, 0.026, 0.0095], [12, 30, 8])), cd = new Clay().add(tube([[0.112, 1.01, 0.128], [0.117, 0.93, 0.146], [0.118, 0.865, 0.166]], 0.0028)).add(tube([[0.118, 0.822, 0.17], [0.119, 0.79, 0.178], [0.12, 0.73, 0.186]], [0.0028, 0.0065, 0.008]), 0.002)
  add({ name: 'stone', mat: Mat.JADE, f: st.build(), box: st.box, h: 0.0036, tris: [180, 0], bone: robeBone, margin: 0.003 })
  add({ name: 'cord', mat: Mat.CORD, f: cd.build(), box: cd.box, h: 0.0032, tris: [240, 0], bone: robeBone, margin: 0.003 })
  add(wideSleeve(P.L, 1, { name: 'sleeveL', drop: 0.43, tris: [2000, 170], r: [0.066, 0.078, 0.074], h: 0.0085 }))
  add(wideSleeve(P.R, -1, { name: 'sleeveR', drop: 0.43, tris: [2000, 170], r: [0.066, 0.078, 0.074], h: 0.0085 }))
  for (const [n, a, ua, lo, hand] of [['L', P.L, Bone.ARM_L, Bone.FORE_L, { fwd: [-0.15, -0.9, 0.35], up: [-0.45, 0.2, 0.85], open: 0.9 }], ['R', P.R, Bone.ARM_R, Bone.FORE_R, { fwd: [0.1, -0.93, 0.33], up: [0.45, 0.2, 0.85], point: 1, open: 0.7 }]] as const)
    list.push(...armParts({ S: a.S, E: a.E, H: a.H, hand: hand as never }, Bone.TORSO, ua, lo, { pair: false, name: n }).slice(1).map(p => ({ ...p, tris: p.name.startsWith('fist') ? [680, 40] : [70, 0] })))
  // 素履
  const so = new Clay().add(ell([0.105, 0.026, 0.25], [0.045, 0.028, 0.075], [-5, 6, 0]))
  add({ name: 'shoe', mat: Mat.TROUSER, f: so.build(), box: so.box, h: 0.006, tris: [150, 18], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.006 })

  return list
}

export const lord = (): FigureDef => ({ kind: 'newton', lods: 2, parts: parts(), raws: [], radius: 1.5 })
