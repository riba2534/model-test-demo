/** 信号官：漆冠插双羽、鱼鳞彩甲、赭黄披风，双手各执一面大旗 */
import { chinCord, FACE, hairline, headParts, HEAD_Y, onHead, scalp } from './human.ts'
import { emptyRaw, faced, rigid, type FigureDef, type Part, type Raw } from './part.ts'
import { ball, box, cap, Clay, ell, loft, ring, smax, smooth, tube, type V3 } from './sdf.ts'
import { bodyParts, CUIRASS, fistParts, goatee, handFlags, J, moustache, pauldron, POLE, skirt, skirtBone, torsoBone } from './soldier.ts'
import { headAt, onTorso } from './tailor.ts'
import { Bone, Mat } from './types.ts'

/** 大旗：杆自足侧直到头顶上方，与着色器 FLAG_* 一致 */
export const BIG = { x: POLE.x, z: POLE.z, y0: 0.42, y1: 2.24, w: 0.96, h: 0.68 }

/** 甲身前襟下垂成尖角 */
const HEM = (x: number, z: number) => z > 0 ? 0.735 + Math.abs(x) * 1.15 : 0.9
function scales(): Clay {
  const c = new Clay().add(loft([[0.7, 0.215, 0.176, 0.004], ...CUIRASS.slice(1)], 0.006))
  c.shape((x, y, z, d) => d - 0.006 * Math.exp(-(((Math.abs(x) - 0.075) / 0.06) ** 2) - ((y - 1.29) / 0.09) ** 2) * (z > 0 ? 1 : 0.8))
  c.sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006).sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012).sub(ball([0.262, 1.385, -0.012], 0.098), 0.008, true)
  return c.shape((x, y, z, d) => smax(d, (HEM(x, z) - y) * 0.66, 0.005))
}

/** 花结：双环与垂带 */
function bow(at: V3, s: number, lean = 0): Clay {
  const c = new Clay(), p = (x: number, y: number, z: number): V3 => [at[0] + x * s, at[1] + (y + x * lean) * s, at[2] + z * s]
  for (const m of [1, -1]) {
    c.add(tube([p(0, 0, 0.004), p(0.018 * m, 0.013, 0.012), p(0.036 * m, 0.008, 0.008), p(0.031 * m, -0.007, 0.004), p(0.012 * m, -0.005, 0.004)], [0.0048 * s, 0.0068 * s, 0.0066 * s, 0.0058 * s, 0.0045 * s]), 0.003)
    c.add(tube([p(0, 0, 0.004), p(0.011 * m, -0.03, 0.009), p(0.017 * m, -0.064, 0.004)], [0.0048 * s, 0.0056 * s, 0.0066 * s]), 0.003)
  }
  return c.add(ell(p(0, 0, 0.008), [0.0095 * s, 0.0085 * s, 0.0085 * s]), 0.002)
}

/** 冠：前低后高的漆板，后部双卷，两侧插羽的管 */
function crown(): { cap: Clay; tubes: Clay } {
  const cp = new Clay().add(ell([0, 0.085, -0.012], [0.083, 0.047, 0.098])).add(box([0, 0.128, -0.014], [0.046, 0.013, 0.088], 0.008, [16, 0, 0]), 0.022)
    .add(cap([0.024, 0.138, -0.098], [0.026, 0.126, -0.098], 0.017, 0.017, [1, 0, 0], 1), 0.006, true).add(ring([0.026, 0.138, -0.1], 0.014, 0.0055, [0, 0, 90]), 0.003, true)
    .shape((_x, y, z, d) => smax(d, 0.062 + z * 0.12 - y, 0.004))
  const tb = new Clay().add(cap([0.056, 0.098, -0.012], [0.061, 0.147, -0.024], 0.0078, 0.0098), 0, true).add(ring([0.0608, 0.146, -0.0237], 0.0096, 0.0024, [8, 0, -5]), 0, true).add(ring([0, 0.071, -0.012], 0.0838, 0.0034, [-6, 0, 0], 1, 1.18, 2.1))
  return { cap: cp, tubes: tb }
}

/** 雉尾：左右各一支长羽，向后弯 */
function plumes(lod: number): Raw | null {
  const r = emptyRaw(), n = lod ? 5 : 16
  for (const s of [1, -1]) for (let e = 0; e <= n; e++) {
    const t = e / n, p: V3 = [s * (0.061 + 0.05 * t + 0.03 * t * t), HEAD_Y + 0.14 + 0.36 * Math.sin(t * 1.75), -0.022 - 0.02 * t - 0.26 * t * t * t]
    const w = 0.027 * Math.sin(Math.min(t * 5, 1) * 1.57) * (t > 0.82 ? Math.sqrt(Math.max(1 - ((t - 0.82) / 0.18) ** 2, 0)) : 1) + 0.0015
    for (let k = 0; k < 3; k++) {
      const u = k - 1; r.pos.push(p[0] + s * Math.abs(u) * 0.004, p[1], p[2] + u * w); r.nor.push(s, 0.15, -u * 0.4)
      r.rig.push(Bone.HEAD, Bone.HEAD, 0, Mat.MANE); r.paint.push(235, k * 127, Math.round(t * 255), 0)
      if (e < n && k < 2) { const o = r.pos.length / 3 - 1; r.idx.push(o, o + 1, o + 4, o, o + 4, o + 3) }
    }
  }
  return faced(r)
}

/** 披风：自两肩绕背垂至胫，褶随下摆加深 */
function cape(lod: number): Raw | null {
  const nu = lod ? 13 : 50, nv = lod ? 9 : 30, r = emptyRaw()
  const at = (u: number, v: number): V3 => {
    const a = (u - 0.5) * (3.35 - 0.5 * v), y = 1.452 - 1.2 * v - 0.035 * Math.cos(a) * (1 - v) + 0.03 * Math.abs(Math.sin(a)) * (1 - v) * (v < 0.3 ? 1 : 0.6)
    const g = smooth(0.02, 0.6, v), f = g * (0.017 * Math.sin(u * 47 + Math.sin(u * 13) * 1.4) + 0.01 * Math.sin(u * 83 + 1.3)) + 0.004 * Math.sin(u * 60) * smooth(0.12, 0, v)
    const over = smooth(0.0, 0.16, v), k = smooth(0.1, 1, v), A = 0.125 + 0.115 * over + 0.07 * k + f, B = 0.108 + 0.062 * over + 0.14 * k + f
    return [Math.sin(a) * A, y, -0.012 - Math.cos(a) * B - 0.02 * k]
  }
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = (j / nv) ** 1.25, p = at(u, v), e = 0.004, a = at(u + e, v), b = at(u - e, v), c = at(u, Math.min(v + e, 1)), d = at(u, Math.max(v - e, 0))
    const X = [a[0] - b[0], a[1] - b[1], a[2] - b[2]] as const, Y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]] as const, n = [Y[1] * X[2] - Y[2] * X[1], Y[2] * X[0] - Y[0] * X[2], Y[0] * X[1] - Y[1] * X[0]]
    const o = n[0]! * p[0] + n[2]! * p[2] < 0 ? -1 : 1, l = Math.hypot(...n) * o
    r.pos.push(...p); r.nor.push(n[0]! / l, n[1]! / l, n[2]! / l)
    const w = smooth(1.15, 0.7, p[1]); r.rig.push(Bone.TORSO, Bone.ROOT, Math.round(w * 255), Mat.SILK)
    const fold = Math.sin(u * 47 + Math.sin(u * 13) * 1.4) * smooth(0.02, 0.6, v); r.paint.push(Math.round(200 + 45 * fold), Math.round(u * 255), Math.round(v * 255), 255)
    if (i < nu && j < nv) { const q = j * (nu + 1) + i; r.idx.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1) }
  }
  return faced(r)
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  list.push(...headParts({ ...FACE, jaw: 1.06, cheek: 0.98, bone: 1.15, brow: 1.25, noseL: 1.03, noseH: 1.5, noseW: 1.05, eye: 0.88, slant: 7, chin: 1.1, age: 0.6, stubble: 0.45 }, { tris: [4400, 240], neck: 1.08 }))
  const sc = scalp(hairline(0.078, 0.04)), { cap: cp, tubes } = crown(), cc = chinCord(0.0042, 0.075)
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.004, tris: [620, 60], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'crown', mat: Mat.LEATHER, f: cp.build(), box: cp.box, h: 0.0036, tris: [760, 70], at: headAt, bone: onHead, margin: 0.003, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'crownFit', mat: Mat.BRONZE, f: tubes.build(), box: tubes.box, h: 0.0026, tris: [620, 30], at: headAt, bone: onHead, margin: 0.002 })
  add({ name: 'chin', mat: Mat.CORD, f: cc.build(), box: cc.box, h: 0.0026, tris: [420, 0], at: headAt, bone: onHead, margin: 0.0015 })
  const mo = moustache(1.1, 1.25), go = goatee(1.6)
  add({ name: 'moustache', mat: Mat.HAIR, f: mo.build(), box: mo.box, h: 0.0015, tris: [260, 14], at: headAt, bone: onHead, margin: 0.001, eps: 0.0006 })
  add({ name: 'goatee', mat: Mat.HAIR, f: go.build(), box: go.box, h: 0.0016, tris: [160, 12], at: headAt, bone: onHead, margin: 0.001 })
  // 衣、裤、履沿用步卒，近观加密；甲换成鱼鳞甲
  const near: Record<string, number> = { skirt: 1700, sleeve: 560, lapelL: 320, lapelR: 320, legs: 420, shoe: 260, hook: 200, belt: 320 }
  for (const p of bodyParts()) { if (!p.tris[0] || p.name === 'cuirass' || p.name === 'pauldron' || p.name === 'skirt') continue; add({ ...p, tris: [near[p.name] ?? p.tris[0], p.tris[1] ?? 0] }) }
  const cu = scales()
  add({ name: 'cuirass', mat: Mat.ARMOR, f: cu.build(), box: cu.box, h: 0.0072, tris: [1700, 230], bone: torsoBone, paint: (x, y, z, p) => { p[2] = 0.5 + (HEM(x, z) * 0.66 + 0.024 - y * 0.66) * 6 } })
  const pa = pauldron()
  add({ name: 'pauldron', mat: Mat.ARMOR, f: pa.build(), box: pa.box, h: 0.007, tris: [520, 70], bone: list.find(p => p.name === 'sleeve')!.bone, pair: true, eps: 0.004, paint: (x, y, z, p) => {
    const [sx, sy, sz] = J.shoulder, dx = J.elbow[0] - sx, dy = J.elbow[1] - sy, dz = J.elbow[2] - sz, s = ((x - sx) * dx + (y - sy) * dy + (z - sz) * dz) / Math.hypot(dx, dy, dz); p[0] = 1; p[2] = 0.5 + (s - 0.172) * 6 } })
  const sk = skirt(0.4), un = new Clay().add(loft([[0.3, 0.232, 0.198, 0.002], [0.5, 0.215, 0.18, 0.002]], 0.006, (y, a) => (0.007 * Math.sin(a * 9 + 1) + 0.005 * Math.sin(a * 16 + 3)) * smooth(0.55, 0.32, y)))
  add({ name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.0095, tris: [1700, 150], bone: skirtBone, margin: 0.012, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.42 - y) * 3 } })
  add({ name: 'under', mat: Mat.TROUSER, f: un.build(), box: un.box, h: 0.0095, tris: [500, 60], bone: skirtBone, solid: false })
  list.push(...fistParts().map(p => ({ ...p, tris: p.name === 'fist' ? [430, 36] : [60, 10] })))
  // 胸前与两肩的彩结、披风的领扣
  const b1 = new Clay().add(bow([0, 1.345, 0.142], 0.95).prim).add(bow([0.105, 1.392, 0.118], 0.8, 0.25).prim, 0, true), b2 = new Clay().add(tube([[0.128, 1.462, -0.03], [0.1, 1.452, 0.05], [0.055, 1.425, 0.102], [0.0, 1.402, 0.124]], 0.0052), 0.004, true)
  add({ name: 'bows', mat: Mat.CORD, f: b1.build(), box: b1.box, h: 0.0032, tris: [1000, 40], bone: onTorso, margin: 0.002 })
  add({ name: 'clasp', mat: Mat.CORD, f: b2.build(), box: b2.box, h: 0.0036, tris: [260, 20], bone: onTorso, margin: 0.002 })
  const lion = new Clay().add(ell([0.108, 1.455, 0.048], [0.017, 0.017, 0.009], [-30, 30, 0]), 0, true).add(ring([0.108, 1.455, 0.053], 0.0125, 0.0032, [60, 30, 0]), 0.002, true)
  add({ name: 'studs', mat: Mat.BRONZE, f: lion.build(), box: lion.box, h: 0.003, tris: [260, 0], bone: onTorso, margin: 0.002 })
  // 佩剑
  const sw = new Clay().add(cap([0.205, 1.0, 0.05], [0.3, 0.42, -0.42], 0.024, 0.019, [1, 0.1, 0.1], 0.45)), hl = new Clay().add(cap([0.2, 1.03, 0.075], [0.182, 1.14, 0.165], 0.0125, 0.0115)).add(ell([0.202, 1.018, 0.065], [0.014, 0.022, 0.03], [50, 0, 0]), 0.003).add(ball([0.18, 1.148, 0.17], 0.018), 0.003)
  add({ name: 'sheath', mat: Mat.LEATHER, f: sw.build(), box: sw.box, h: 0.0055, tris: [240, 20], bone: rigid(Bone.ROOT), margin: 0.01, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'hilt', mat: Mat.BRONZE, f: hl.build(), box: hl.box, h: 0.0035, tris: [260, 16], bone: rigid(Bone.ROOT), margin: 0.003 })
  return list
}

export const officer = (): FigureDef => ({ kind: 'officer', lods: 2, parts: parts(), raws: [handFlags({ ...BIG, r: 1.35, nu: 22, nv: 14 }), { name: 'plumes', raw: plumes }, { name: 'cape', raw: cape }], radius: 2.2 })
