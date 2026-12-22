/** 算师阿筹：二十出头，窄袖短褐，背一只算筹筒，头发随手挽起、别一根算筹 */
import { armParts, FACE, hairline, headParts, onHead, scalp, unit } from './human.ts'
import { emptyRaw, faced, join, rigid, rod, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { ball, cap, Clay, ell, loft, ring, smax, smooth, tube, type V3 } from './sdf.ts'
import { chest, lapel, legBone, shoe, skirtBone, torsoBone } from './soldier.ts'
import { gownBody, headAt, onTorso, pant, sash, TORSO, wider } from './tailor.ts'
import { Bone, Mat } from './types.ts'

type K = [number, number, number, number]
const BODY = wider(TORSO, -0.006), P = POSES.neumann
/** 挎在背后的筒：自右腰斜向左肩 */
const TUBE: [V3, V3] = [[-0.12, 1.02, -0.205], [0.1, 1.46, -0.2]], T = unit([TUBE[1][0] - TUBE[0][0], TUBE[1][1] - TUBE[0][1], TUBE[1][2] - TUBE[0][2]])
const onTube = (t: number): V3 => [TUBE[0][0] + T[0] * t, TUBE[0][1] + T[1] * t, TUBE[0][2] + T[2] * t]

/** 一根算筹：四棱细条 */
function slip(a: V3, b: V3, r: number, g: [number, number, number], mat: number, tone = 0): Raw { const s = rod(a, b, () => r, 4, 1, g, mat, true); for (let i = 0; i < s.pos.length / 3; i++) { s.paint[i * 4 + 1] = Math.round(tone * 255); s.paint[i * 4 + 3] = 255 } return s }
function rods(lod: number): Raw | null {
  const r: Raw[] = [], g: [number, number, number] = [Bone.TORSO, Bone.TORSO, 0], top = onTube(0.5), n = lod ? 5 : 17
  // 筒口露出的筹
  for (let i = 0; i < n; i++) { const a = i * 2.399, q = 0.029 * Math.sqrt((i + 0.4) / n), h = 0.045 + 0.05 * Math.abs(Math.sin(i * 5.3)), x = Math.cos(a) * q, z = Math.sin(a) * q, k = 0.25; r.push(slip([top[0] + x * 0.9, top[1] - 0.03 + x * -0.4, top[2] + z], [top[0] + T[0] * h + x * (1 + k), top[1] + T[1] * h - x * 0.4, top[2] + z * (1 + k)], 0.0042, g, Mat.BAMBOO, i % 4 === 0 ? 1 : 0.3)) }
  // 左手捻着的一根
  const H = P.L.H, u = unit(P.L.prop!); r.push(slip([H[0] - u[0] * 0.055 - 0.004, H[1] - u[1] * 0.055 + 0.028, H[2] - u[2] * 0.055 + 0.022], [H[0] + u[0] * 0.125 - 0.004, H[1] + u[1] * 0.125 + 0.028, H[2] + u[2] * 0.125 + 0.022], 0.0044, [Bone.FLAG_L, Bone.FLAG_L, 0], Mat.BAMBOO, 1))
  // 别发的一根
  r.push(slip([0.088, headAt[1] + 0.118, -0.108], [-0.06, headAt[1] + 0.074, -0.088], 0.0038, [Bone.HEAD, Bone.HEAD, 0], Mat.BAMBOO, 1))
  return join(r)
}

/** 散落的发丝：细长渐尖的窄条 */
function wisps(lod: number): Raw | null {
  if (lod) return null
  const r = emptyRaw(), H = headAt[1]
  const S: [V3, V3, V3, number][] = [
    [[0.071, 0.05, 0.034], [0.083, -0.01, 0.045], [0.074, -0.082, 0.05], 0.0042], [[0.074, 0.046, 0.026], [0.09, -0.02, 0.03], [0.086, -0.06, 0.036], 0.003], [[-0.071, 0.05, 0.034], [-0.084, -0.02, 0.042], [-0.072, -0.1, 0.046], 0.0044], [[-0.073, 0.048, 0.024], [-0.091, 0.0, 0.026], [-0.09, -0.046, 0.02], 0.003],
    [[0.02, 0.088, 0.077], [0.042, 0.072, 0.098], [0.056, 0.03, 0.088], 0.0042], [[0.008, 0.09, 0.08], [0.022, 0.078, 0.104], [0.041, 0.047, 0.1], 0.0032], [[-0.014, 0.09, 0.079], [-0.034, 0.075, 0.1], [-0.05, 0.04, 0.092], 0.0038],
    [[0.03, 0.12, -0.11], [0.062, 0.142, -0.135], [0.082, 0.11, -0.15], 0.003], [[0.0, 0.118, -0.12], [-0.02, 0.15, -0.15], [-0.05, 0.14, -0.168], 0.003], [[0.02, -0.03, -0.112], [0.03, -0.08, -0.108], [0.022, -0.12, -0.1], 0.0036], [[-0.026, -0.03, -0.11], [-0.03, -0.075, -0.104], [-0.04, -0.106, -0.094], 0.0034],
  ]
  for (const [a, b, c, w] of S) {
    const o = r.pos.length / 3, N = 7
    for (let j = 0; j <= N; j++) {
      const t = j / N, p = [0, 1, 2].map(i => a[i]! * (1 - t) ** 2 + 2 * b[i]! * t * (1 - t) + c[i]! * t * t) as [number, number, number], n = unit([p[0], 0.1, p[2] + 0.01]), s = unit([n[2], 0, -n[0]]), k = w * (1 - t ** 1.6) + 0.0003
      for (const q of [-1, 1]) { r.pos.push(p[0] + s[0] * k * q, p[1] + H, p[2] + s[2] * k * q); r.nor.push(n[0] + s[0] * q * 0.5, n[1], n[2] + s[2] * q * 0.5); r.rig.push(Bone.HEAD, Bone.HEAD, 0, Mat.HAIR); r.paint.push(225, 0, 0, 0) }
      if (j < N) { const e = o + j * 2; r.idx.push(e, e + 1, e + 3, e, e + 3, e + 2) }
    }
  }
  return faced(r)
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  list.push(...headParts({ ...FACE, jaw: 0.88, cheek: 1.03, bone: 0.8, brow: 0.75, noseL: 0.92, noseW: 0.92, noseH: 1, lip: 1.12, eye: 1.24, slant: 3, deep: 0.85, chin: 0.98, age: 0, stubble: 0 }, { tris: [4500, 240], neck: 0.93 }))
  const sc = scalp(hairline(0.07, 0.032, -0.082), 0.0085), bun = new Clay()
  sc.shape((x, y, z, d) => d - 0.0014 * Math.sin(Math.atan2(x, z) * 26 + y * 30) * smooth(0.02, 0.06, y))
  // 松松盘两圈的髻，偏在脑后
  bun.add(ball([0.012, 0.094, -0.094], 0.026)).add(ring([0.012, 0.094, -0.094], 0.0235, 0.0155, [52, 0, 14]), 0.005).add(ring([0.018, 0.112, -0.108], 0.0135, 0.0125, [66, 30, 10]), 0.004).add(tube([[0.028, 0.074, -0.108], [0.046, 0.084, -0.118], [0.05, 0.112, -0.118], [0.03, 0.128, -0.118]], [0.008, 0.0105, 0.0095, 0.005]), 0.004)
    .shape((x, y, z, d) => d - 0.0011 * Math.sin(x * 260 + y * 330 + z * 190))
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.004, tris: [1000, 100], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'bun', mat: Mat.HAIR, f: bun.build(), box: bun.box, h: 0.0036, tris: [900, 70], at: headAt, bone: onHead, margin: 0.003 })
  // 短褐
  const up = gownBody(BODY, 0.004).shape((x, y, z, d) => d - 0.0028 * Math.sin(y * 64 + x * 26 + z * 12) * smooth(1.28, 1.08, y))
  add({ name: 'body', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0085, tris: [1500, 170], bone: torsoBone, margin: 0.01 })
  const SK: K[] = [[0.655, 0.212, 0.18, 0.002], [0.78, 0.199, 0.163, 0.002], [0.91, 0.179, 0.142, 0.003], [1.03, 0.158, 0.119, 0.004]], fold = (y: number, a: number) => smooth(0.95, 0.66, y) * (0.009 * Math.sin(a * 8 + 1) + 0.005 * Math.sin(a * 15 + 2.6))
  const sk = new Clay().add(loft(SK, 0.005, fold)).sub(loft([[0.6, 0.2, 0.168, 0.002], [0.76, 0.18, 0.142, 0.002]], 0.02, fold), 0.004).shape((x, y, z, d) => smax(d, y < 0.86 ? (0.86 - y) * 0.09 - Math.abs(z + 0.002) - (Math.abs(x) < 0.12 ? 1 : 0) : -1, 0.003))
  add({ name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.0088, tris: [1500, 170], bone: skirtBone, margin: 0.008, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.675 - y) * 5 } })
  const yoke = BODY.slice(3)
  for (const [n, s, o, linen] of [['lapelL', 1, 0.0075, 0], ['lapelR', -1, 0.0015, 0], ['innerL', 1, -0.003, 1], ['innerR', -1, -0.0045, 1]] as const) {
    const c = lapel(s, o, linen ? 0.026 : 0.036, BODY, linen ? 0.016 : -0.006, s > 0 && !linen ? 0.18 : 0.02, s > 0 && !linen ? 1.05 : 1.27)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0046, tris: linen ? [140, 0] : s > 0 ? [460, 120] : [260, 44], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest(yoke)
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [90, 12], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  const sa = sash(0.99, 1.045, BODY, 0.009).shape((x, y, z, d) => d - 0.0016 * Math.sin(y * 210 + Math.atan2(x, z) * 2)).add(ell([0.05, 1.018, 0.129], [0.018, 0.016, 0.013], [0, 18, 0]), 0.005).add(tube([[0.052, 1.01, 0.136], [0.064, 0.94, 0.152], [0.066, 0.85, 0.162]], [0.008, 0.0125, 0.0145]), 0.005).add(tube([[0.044, 1.008, 0.138], [0.038, 0.95, 0.155], [0.036, 0.89, 0.163]], [0.008, 0.0125, 0.0145]), 0.005)
  add({ name: 'sash', mat: Mat.SILK, f: sa.build(), box: [-0.19, 0.83, -0.16, 0.19, 1.06, 0.19], h: 0.0058, tris: [800, 70], bone: (x, y, z, o) => { skirtBone(x, y, z, o); o[2] *= 0.6 }, margin: 0.004 })
  // 斜挎的带子：贴着衣身的一圈斜带
  const G = loft(BODY.map(([y, a, b, z]) => [y, a, b, z] as K), 0).f, N = unit([0.44, -0.24, 0]), D = N[0] * 0.095 + N[1] * 1.455, st = (x: number, y: number, z: number) => { const g = G(x, y, z); return smax(smax(g - 0.0145 - 0.05 * smooth(-0.06, -0.14, z), -0.004 - g, 0.002), Math.abs(N[0] * x + N[1] * y - D) - 0.0125, 0.003) }
  add({ name: 'strap', mat: Mat.LEATHER, f: st, box: [-0.21, 0.95, -0.21, 0.19, 1.5, 0.16], h: 0.0056, tris: [620, 50], bone: onTorso, margin: 0.006, eps: 0.002 })
  // 算筹筒
  const tb = new Clay().add(cap(onTube(0.02), onTube(0.48), 0.0385, 0.0385)).shape((x, y, z, d) => { const t = (x - TUBE[0][0]) * T[0] + (y - TUBE[0][1]) * T[1] + (z - TUBE[0][2]) * T[2]; let k = 0; for (const n of [0.12, 0.29, 0.44]) k = Math.max(k, Math.exp(-(((t - n) / 0.006) ** 2))); return smax(d - 0.0028 * k, Math.max(-t, t - 0.5), 0.003) }).sub(cap(onTube(0.475), onTube(0.56), 0.0325, 0.0325), 0.002)
  const tr = new Clay().add(cap(onTube(-0.004), onTube(0.036), 0.041, 0.0415)).add(cap(onTube(0.35), onTube(0.375), 0.0425, 0.0425)).shape((x, y, z, d) => { const t = (x - TUBE[0][0]) * T[0] + (y - TUBE[0][1]) * T[1] + (z - TUBE[0][2]) * T[2]; return smax(d, Math.max(-0.012 - t, Math.min(Math.abs(t - 0.363) - 0.014, t - 0.04)), 0.003) })
  add({ name: 'tube', mat: Mat.BAMBOO, f: tb.build(), box: [-0.17, 0.97, -0.26, 0.16, 1.53, -0.14], h: 0.0062, tris: [700, 70], bone: onTorso, margin: 0.004 })
  add({ name: 'tubeCaps', mat: Mat.LEATHER, f: tr.build(), box: [-0.18, 0.95, -0.26, 0.17, 1.47, -0.14], h: 0.0052, tris: [460, 30], bone: onTorso, margin: 0.004 })
  // 窄袖与手
  for (const [n, a, ua, lo, prop, hand] of [['L', P.L, Bone.ARM_L, Bone.FORE_L, Bone.FLAG_L, { fwd: [-0.55, 0.12, 0.8], up: [0.05, 0.98, 0.1], open: 0.3 }], ['R', P.R, Bone.ARM_R, Bone.FORE_R, undefined, { fwd: [0.02, -0.95, 0.28], up: [0.35, 0.25, 0.9], point: 1, open: 0.5 }]] as const)
    list.push(...armParts({ S: a.S, E: a.E, H: a.H, r: [0.057, 0.049, 0.041], cuff: 0.07, fold: 1.3, trim: 0.02, tris: [900, 90], hand: hand as never, ...(prop === undefined ? {} : { prop }) }, Bone.TORSO, ua, lo, { pair: false, name: n }).map(p => p.name.startsWith('fist') ? { ...p, tris: [680, 44] } : p.name.startsWith('wrist') ? { ...p, tris: [80, 8] } : { ...p, margin: 0.03 }))
  // 裤脚卷到小腿，露踝，布履
  const pn = pant(0.078, 0.062, 0.25).add(ell([0.05, 0.9, 0.0], [0.098, 0.08, 0.092]), 0.03).add(ring([0.1035, 0.262, -0.004], 0.062, 0.0085, undefined, 1, 1, 2), 0.004), bone: BoneFn = legBone
  add({ name: 'trousers', mat: Mat.TROUSER, f: pn.build(), box: [0, 0.24, -0.13, 0.19, 1.0, 0.13], h: 0.0076, tris: [640, 70], bone, pair: true, margin: 0.012 })
  const sh = new Clay().add(cap([0.1035, 0.29, -0.014], [0.106, 0.09, -0.02], 0.0395, 0.0305)).add(ell([0.108, 0.06, 0.02], [0.032, 0.032, 0.07]), 0.02)
  add({ name: 'shin', mat: Mat.SKIN, f: sh.build(), box: sh.box, h: 0.0066, tris: [200, 24], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.006 })
  const so = shoe()
  add({ name: 'shoe', mat: Mat.LEATHER, f: so.build(), box: so.box, h: 0.0056, tris: [360, 30], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004 })
  return list
}

export const reckoner = (): FigureDef => ({ kind: 'neumann', lods: 2, parts: parts(), raws: [{ name: 'rods', raw: rods }, { name: 'wisps', raw: wisps }], radius: 1.5 })
