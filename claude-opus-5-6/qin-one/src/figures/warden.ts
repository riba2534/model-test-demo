/** 水正陆衡：五十上下的治水官。蓑草短披、束袖长袍、花白低髻，腰侧铜水尺与测绳 */
import { armParts, FACE, hairline, headParts, mix3, onHead, scalp, skull, sub3, unit, type Face } from './human.ts'
import { emptyRaw, faced, join, rigid, rod, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { ball, box, cap, Clay, ell, fn, loft, ring, smax, smooth, tube, type F3, type V3 } from './sdf.ts'
import { bodyParts, chest, lapel, skirtBone, torsoBone } from './soldier.ts'
import { gownBody, headAt, leatherShoe, onTorso, sash } from './tailor.ts'
import { Bone, Mat } from './types.ts'

type K = [number, number, number, number]
const BODY: K[] = [[0.3, 0.272, 0.238, 0.004], [0.5, 0.252, 0.212, 0.004], [0.74, 0.224, 0.18, 0.004], [0.92, 0.194, 0.152, 0.004], [1.04, 0.18, 0.14, 0.006], [1.14, 0.184, 0.142, 0.006], [1.25, 0.19, 0.138, 0.004], [1.34, 0.186, 0.127, 0], [1.4, 0.16, 0.11, -0.006], [1.445, 0.11, 0.091, -0.012], [1.475, 0.08, 0.077, -0.015], [1.5, 0.07, 0.07, -0.018]]
const P = POSES.emperor

const folds = (y: number, a: number) => smooth(0.95, 0.35, y) * (0.012 * Math.sin(a * 7 + 0.8 * Math.sin(a * 3)) + 0.006 * Math.sin(a * 15 + 2))

/** 络腮短须：贴着下颌的一层，颏下稍长；long 为垂须长度 */
export function beard(face: Face, thick: number, long: number): Clay {
  const s = skull(face, 1, false).build(), c = new Clay()
  c.add(fn((x, y, z) => {
    // 上缘随颊斜下，参差如须根
    const u = Math.abs(x), top = -0.036 - 0.02 * smooth(0.062, 0.034, u) + 0.0022 * Math.sin(u * 900 + z * 700) + 0.0012 * Math.sin(u * 2100 + 1), t = 0.0012 + thick * smooth(top, top - 0.026, y) * (0.2 + 0.8 * smooth(0.068, 0.02, u)) + 0.0011 * Math.sin(u * 620 + z * 420 + y * 90) * smooth(top - 0.004, top - 0.02, y)
    const lips = Math.hypot(x / 0.029, (y + 0.0665) / 0.0145) - 1
    return smax(smax(smax(s(x, y, z) - t, y - top, 0.002), -lips * 0.0145, 0.004), Math.max(-0.02 - z, -0.112 - y), 0.006)
  }, [-0.075, -0.114, -0.03, 0.075, -0.03, 0.115]))
  if (long) c.add(tube([[0, -0.1, 0.066], [0, -0.1 - long * 0.5, 0.068], [0, -0.1 - long, 0.062]], [0.018, 0.0155, 0.003]), 0.014)
  return c
}

/** 蓑披的外形：t 自领口 0 到下缘 1 */
const MANTLE: K[] = [[1.0, 0.33, 0.228, -0.004], [1.12, 0.322, 0.212, -0.004], [1.25, 0.306, 0.19, -0.004], [1.36, 0.281, 0.17, -0.008], [1.43, 0.236, 0.15, -0.014], [1.475, 0.166, 0.114, -0.016], [1.505, 0.084, 0.085, -0.018]]
const gap = (y: number) => 0.03 + smooth(1.48, 1.05, y) * 0.115
const mantleBone: BoneFn = (x, y, _z, o) => { o[0] = Bone.TORSO; o[1] = x > 0 ? Bone.ARM_L : Bone.ARM_R; o[2] = 0.8 * smooth(0.11, 0.27, Math.abs(x)) * smooth(1.49, 1.4, y) }
const surface = (() => {
  const at = (y: number) => { let i = 0; while (i < MANTLE.length - 2 && y > MANTLE[i + 1]![0]) i++; const a = MANTLE[i]!, b = MANTLE[i + 1]!, t = Math.min(Math.max((y - a[0]) / (b[0] - a[0]), 0), 1), s = t * t * (3 - 2 * t) * 0.35 + t * 0.65; return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s] as const }
  return (a: number, y: number, out: number): V3 => { const [p, q, c] = at(y); return [Math.sin(a) * (p + out), y, Math.cos(a) * (q + out) + c] }
})()
/** 三层草叶：每片一条渐尖的窄带，长短错落 */
function straw(lod: number): Raw | null {
  const r = emptyRaw(), rig: [number, number, number] = [0, 0, 0], rnd = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5; return s - Math.floor(s) }
  const tiers = lod ? [[1.49, 1.3, 15], [1.36, 1.1, 18], [1.22, 0.97, 20]] : [[1.5, 1.34, 62], [1.42, 1.2, 84], [1.3, 1.07, 100], [1.18, 0.95, 104]]
  tiers.forEach(([y0, y1, n], k) => {
    for (let i = 0; i < n!; i++) {
      const id = k * 211 + i, a = (i + 0.5 + (rnd(id) - 0.5) * 0.7) / n! * Math.PI * 2, len = (y0! - y1!) * (0.82 + 0.36 * rnd(id + 7)), out = 0.006 + 0.012 * rnd(id + 3), lean = (rnd(id + 5) - 0.5) * 0.09, seg = lod ? 1 : 3
      const half = Math.PI / n! * (lod ? 1.5 : 1.15) * (0.75 + 0.6 * rnd(id + 9)), yb = y0! - len
      const c = surface(a, (y0! + yb) / 2, 0); if (c[2] > 0 && Math.abs(c[0]) < gap((y0! + yb) / 2) + 0.012) continue
      const o = r.pos.length / 3
      for (let j = 0; j <= seg; j++) for (const s of j === seg ? [0] : [-1, 1]) {
        const t = j / seg, y = y0! - len * t, q = a + lean * t + s * half * (1 - 0.45 * t), p = surface(q, y, out * (0.35 + t) + 0.01 * t * t)
        const m = surface(q, y, 1), b = surface(q, y, 0), d = unit([m[0] - b[0] + s * Math.cos(a) * 0.35, 0.28, m[2] - b[2] - s * Math.sin(a) * 0.35])
        r.pos.push(...p); r.nor.push(...d); mantleBone(p[0], p[1], p[2], rig); r.rig.push(rig[0], rig[1], Math.round(rig[2] * 255), Mat.WIG)
        r.paint.push(Math.round(255 * (0.42 + 0.58 * smooth(0, 0.6, t)) * (0.75 + 0.25 * rnd(id + 2))), 0, Math.round(t * 255), 0)
      }
      for (let j = 0; j < seg; j++) { const p = o + j * 2; if (j === seg - 1) r.idx.push(p, p + 1, p + 2); else r.idx.push(p, p + 1, p + 3, p, p + 3, p + 2) }
    }
  })
  return faced(r)
}

/** 铜水尺：扁方长尺，刻度由着色器画；顶端穿环系穗 */
function gauge(lod: number): Raw | null {
  const g: [number, number, number] = [Bone.FLAG_R, Bone.FLAG_R, 0], H = P.R.H, u = unit(P.R.prop!), s = unit([-u[2], 0, u[0]]), m: V3 = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]]
  const at = (t: number, a: number, b: number): V3 => [0, 1, 2].map(i => H[i]! + u[i]! * t + m[i]! * a + s[i]! * b) as unknown as V3, r = emptyRaw(), w = 0.0185, d = 0.0052, t0 = 0.075, t1 = 0.66
  const quad = (p: V3[], n: V3, uv: [number, number][]) => { const o = r.pos.length / 3; p.forEach((q, i) => { r.pos.push(...q); r.nor.push(...n); r.rig.push(...g, Mat.BRONZE); r.paint.push(255, 255, Math.round(uv[i]![0] * 255), Math.round(uv[i]![1] * 255)) }); r.idx.push(o, o + 1, o + 2, o, o + 2, o + 3) }
  for (const f of [1, -1]) {
    quad([at(t0, -w, d * f), at(t0, w, d * f), at(t1, w, d * f), at(t1, -w, d * f)], [s[0] * f, s[1] * f, s[2] * f], [[0, 0], [0, 1], [1, 1], [1, 0]])
    quad([at(t0, w * f, -d), at(t0, w * f, d), at(t1, w * f, d), at(t1, w * f, -d)], [m[0] * f, m[1] * f, m[2] * f], [[0, 0], [0, 0], [1, 0], [1, 0]])
  }
  quad([at(t1, -w, -d), at(t1, w, -d), at(t1, w, d), at(t1, -w, d)], u, [[1, 0], [1, 0], [1, 0], [1, 0]])
  return join([faced(r), rod(at(-0.075, 0, 0), at(0.085, 0, 0), t => 0.0128 + 0.0014 * Math.sin(t * 40), lod ? 4 : 9, lod ? 1 : 14, g, Mat.CORD, true)])
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  const face = { ...FACE, jaw: 1.06, cheek: 0.95, bone: 1.18, brow: 1.35, noseL: 1.04, noseH: 1.45, noseW: 1.08, lip: 0.92, eye: 0.84, slant: 1, deep: 1.15, chin: 1.08, age: 1.05, stubble: 0.5 }
  list.push(...headParts(face, { tris: [4600, 240], neck: 1.06 }))
  // 灰发向后拢，枕下低髻
  const sc = scalp(hairline(0.084, 0.046), 0.0075), kn = new Clay().add(ball([0, 0.018, -0.128], 0.024)).add(ring([0, 0.018, -0.13], 0.018, 0.0115, [70, 20, 0]), 0.004).add(tube([[0.006, 0.0, -0.142], [0.014, -0.03, -0.146], [0.012, -0.058, -0.138]], [0.01, 0.0075, 0.0015]), 0.006).add(tube([[-0.008, 0.0, -0.14], [-0.016, -0.02, -0.144], [-0.02, -0.042, -0.14]], [0.008, 0.006, 0.0012]), 0.006)
  const bd = new Clay().add(beard(face, 0.0062, 0.026).prim).add(tube([[0.003, -0.0535, 0.0985], [0.0145, -0.0565, 0.095], [0.027, -0.066, 0.082], [0.034, -0.08, 0.07]], [0.0026, 0.0046, 0.0044, 0.003]), 0.005, true), tie = new Clay().add(ring([0, 0.018, -0.1105], 0.0165, 0.0048, [90, 0, 0], 1, 1, 1.6))
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.004, tris: [820, 90], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'knot', mat: Mat.HAIR, f: kn.build(), box: kn.box, h: 0.0036, tris: [420, 40], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'tie', mat: Mat.CORD, f: tie.build(), box: tie.box, h: 0.003, tris: [120, 0], at: headAt, bone: onHead, margin: 0.002 })
  add({ name: 'beard', mat: Mat.HAIR, f: bd.build(), box: [-0.08, -0.15, -0.035, 0.08, -0.03, 0.12], h: 0.0027, tris: [1500, 90], at: headAt, bone: onHead, margin: 0.002, eps: 0.0014 })
  // 长袍，前后开衩便于行走
  const up = gownBody(BODY, 0.0025).shape((x, y, z, d) => d - folds(y, Math.atan2(x, z)) - 0.006 * smooth(0.95, 0.35, y) * smooth(-0.005, 0.005, x + 0.09) * (z > 0 ? 1 : 0)).sub(loft([[0.24, 0.252, 0.218, 0.004], [0.3, 0.248, 0.214, 0.004], [0.4, 0.234, 0.196, 0.004]], 0.02, folds), 0.004)
  add({ name: 'gown', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0095, tris: [2500, 280], bone: (x, y, z, o) => { if (y > 0.96) return torsoBone(x, y, z, o); skirtBone(x, y, z, o); o[2] *= 0.75 }, margin: 0.01, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.326 - y) * 4 } })
  const yoke = BODY.slice(6)
  for (const [n, s, o, linen] of [['lapelL', 1, 0.0085, 0], ['lapelR', -1, 0.002, 0], ['innerL', 1, -0.003, 1], ['innerR', -1, -0.0045, 1]] as const) {
    const c = lapel(s, o, linen ? 0.03 : 0.044, BODY, linen ? 0.02 : -0.006, s > 0 && !linen ? 0.19 : 0.02, s > 0 && !linen ? 1.08 : 1.27)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [160, 0] : s > 0 ? [460, 120] : [260, 44], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest(yoke)
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [90, 12], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 蓑披内胆与颈口草绳
  const O = loft(MANTLE, 0.004).f, I = loft(MANTLE.map(([y, a, b, z]) => [y, a - 0.036, b - 0.036, z] as K), 0).f, md: F3 = (x, y, z) => smax(smax(O(x, y, z) + 0.003, -I(x, y, z), 0.003), Math.max(z > -0.02 ? (gap(y) - Math.abs(x)) * 0.95 : -1, 1.0 - y, 0.078 - Math.hypot(x, z + 0.018)), 0.004)
  add({ name: 'mantle', mat: Mat.WIG, f: md, box: [-0.33, 0.99, -0.24, 0.33, 1.505, 0.23], h: 0.0095, tris: [1100, 130], bone: mantleBone, margin: 0.02, eps: 0.004, paint: (_x, y, _z, p) => { p[1] = smooth(1.5, 1.0, y) * 0.5 } })
  const rope = new Clay().add(tube([[0.05, 1.478, 0.07], [0.022, 1.452, 0.106], [0, 1.44, 0.114]], 0.0062), 0.003, true).add(ball([0, 1.438, 0.117], 0.0115), 0.003).add(tube([[0.004, 1.434, 0.12], [0.014, 1.38, 0.137], [0.012, 1.325, 0.146]], [0.0052, 0.0052, 0.0085]), 0.003).add(tube([[-0.004, 1.434, 0.12], [-0.013, 1.39, 0.135], [-0.018, 1.345, 0.145]], [0.0052, 0.0052, 0.0085]), 0.003)
  add({ name: 'rope', mat: Mat.CORD, f: rope.build(), box: rope.box, h: 0.0036, tris: [420, 40], bone: onTorso, margin: 0.002 })
  // 革带、铜扣、测绳与挂尺的皮套
  const bt = sash(1.012, 1.062, BODY, 0.011), hk = new Clay().add(ell([0.004, 1.037, 0.158], [0.025, 0.021, 0.0075])).add(ring([0.004, 1.037, 0.161], 0.0205, 0.003, [90, 0, 0], 1.12, 0.92), 0.002)
  add({ name: 'belt', mat: Mat.LEATHER, f: bt.build(), box: bt.box, h: 0.006, tris: [420, 36], bone: onTorso, margin: 0.004 })
  add({ name: 'buckle', mat: Mat.BRONZE, f: hk.build(), box: hk.box, h: 0.003, tris: [260, 0], bone: onTorso, margin: 0.002 })
  const coil = new Clay()
  for (let i = 0; i < 4; i++) coil.add(ring([0.2 + 0.0035 * i, 0.915 - 0.004 * i, 0.055 + 0.011 * i], 0.056 + 0.003 * Math.sin(i * 2), 0.0062, [90 + 5 * i, 0, 68 + 3 * i], 1, 1.18), 0.001)
  coil.add(tube([[0.176, 1.03, 0.06], [0.198, 0.985, 0.068]], 0.007), 0.003).add(ell([0.2, 0.968, 0.07], [0.011, 0.018, 0.022]), 0.004)
  add({ name: 'coil', mat: Mat.CORD, f: coil.build(), box: coil.box, h: 0.0042, tris: [900, 60], bone: rigid(Bone.ROOT), margin: 0.003 })
  const frog = new Clay().add(tube([[-0.176, 1.035, 0.07], [-0.212, 1.0, 0.09]], [0.013, 0.011]), 0.004).add(ring([-0.226, 0.985, 0.093], 0.017, 0.0042, [20, 0, 60]), 0.003)
  add({ name: 'frog', mat: Mat.LEATHER, f: frog.build(), box: frog.box, h: 0.004, tris: [200, 16], bone: rigid(Bone.ROOT), margin: 0.003 })
  // 束袖：窄袖外缠布带
  const u = unit(P.R.prop!)
  for (const [n, a, ua, lo, prop, hand] of [['L', P.L, Bone.ARM_L, Bone.FORE_L, undefined, { fwd: [-0.1, -0.85, 0.5], up: [-0.3, 0.3, 0.85], open: 0.6 }], ['R', P.R, Bone.ARM_R, Bone.FORE_R, Bone.FLAG_R, { fwd: [0.35, -0.2, 0.9], up: [-u[0], -u[1], -u[2]] }]] as const) {
    list.push(...armParts({ S: a.S, E: a.E, H: a.H, r: [0.06, 0.056, 0.043], cuff: 0.06, fold: 1.2, trim: 0, tris: [820, 90], hand: hand as never, ...(prop === undefined ? {} : { prop }) }, Bone.TORSO, ua, lo, { pair: false, name: n }).map(p => p.name.startsWith('fist') ? { ...p, tris: [640, 44] } : p.name.startsWith('wrist') ? { ...p, tris: [70, 8] } : { ...p, margin: 0.03 }))
    const f = unit(sub3(a.H, a.E)), l = Math.hypot(...sub3(a.H, a.E)), q = (t: number): V3 => mix3(a.E, a.H, 1 - t / l), along = (x: number, y: number, z: number) => (a.H[0] - x) * f[0] + (a.H[1] - y) * f[1] + (a.H[2] - z) * f[2]
    const wr = new Clay().add(cap(q(0.185), q(0.055), 0.0545, 0.0445)).shape((x, y, z, d) => { const t = along(x, y, z), g = Math.atan2(x - a.H[0], z - a.H[2]), k = (t + g * 0.0035) / 0.0215, v = k - Math.floor(k); return smax(d - 0.0024 * (1 - v) * smooth(0, 0.15, v), Math.max(0.062 - t, t - 0.186), 0.003) })
    add({ name: 'wrap' + n, mat: Mat.TROUSER, f: wr.build(), box: wr.box, h: 0.005, tris: [600, 50], bone: rigid(lo), margin: 0.004, eps: 0.0018 })
  }
  // 裤与短靴
  for (const p of bodyParts()) if (p.name === 'legs') add({ ...p, tris: [440, 44] })
  const so = leatherShoe(0.018).add(cap([0.107, 0.1, -0.018], [0.1055, 0.215, -0.02], 0.045, 0.053), 0.02).shape((_x, y, _z, d) => smax(d, y - 0.225, 0.005))
  add({ name: 'boot', mat: Mat.LEATHER, f: so.build(), box: so.box, h: 0.0056, tris: [620, 50], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004 })
  void box
  return list
}

export const warden = (): FigureDef => ({ kind: 'emperor', lods: 2, parts: parts(), raws: [{ name: 'straw', raw: straw }, { name: 'gauge', raw: gauge }], radius: 1.6 })
