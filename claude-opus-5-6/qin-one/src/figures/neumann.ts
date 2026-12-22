/** 冯·诺伊曼：圆脸谢顶，三件套西装，左手雪茄 */
import { armParts, FACE, headParts, onHead, scalp, sub3, unit, mix3 } from './human.ts'
import { join, rod, rigid, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { ball, box, cap, Clay, clamp, ell, fn, lerp, loft, smax, smooth, type V3 } from './sdf.ts'
import { legBone, torsoBone } from './soldier.ts'
import { coat, headAt, leatherShoe, onBody, onTorso, pant, patch, studs } from './tailor.ts'
import { Bone, Mat } from './types.ts'

type K = [number, number, number, number]
/** 衬衫、马甲贴身的体形：肚腩略突 */
const BODY: K[] = [[0.9, 0.166, 0.14, 0.008], [0.98, 0.167, 0.147, 0.014], [1.08, 0.17, 0.15, 0.017], [1.18, 0.176, 0.145, 0.012], [1.27, 0.182, 0.137, 0.006], [1.35, 0.179, 0.125, 0], [1.41, 0.157, 0.108, -0.006], [1.45, 0.108, 0.09, -0.012], [1.48, 0.078, 0.076, -0.016], [1.5, 0.069, 0.07, -0.018]]
const grow = (k: K[], d: number): K[] => k.map(([y, a, b, z]) => [y, a + d, b + d, z])
const JACKET: K[] = [[0.755, 0.206, 0.176, 0.008], [0.86, 0.2, 0.172, 0.01], [0.98, 0.186, 0.164, 0.014], ...grow(BODY.slice(2, 8), 0.0165), [1.475, 0.088, 0.086, -0.016]]
const OPEN = (y: number) => y > 1.1 ? 0.05 + smooth(1.1, 1.4, y) * 0.018 : 0.05 + (1.1 - y) * 0.13 + smooth(0.85, 0.755, y) * 0.03
const P = POSES.neumann
/** 袖身条纹：绕臂轴的角度存入 paint.z，接缝朝向身体 */
const round = (S: V3, E: V3, H: V3) => (x: number, y: number, z: number, q: [number, number, number]) => {
  const A = unit(sub3(E, S)), B = unit(sub3(H, E)), t = smooth(-0.05, 0.05, (x - E[0]) * (A[0] + B[0]) + (y - E[1]) * (A[1] + B[1]) + (z - E[2]) * (A[2] + B[2])), a = unit(mix3(A, B, t)), s = Math.sign(S[0])
  const n = unit([s * (1 - a[0] * a[0]), -a[0] * a[1] * s, -a[0] * a[2] * s]), m: V3 = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]], d = [x - E[0], y - E[1], z - E[2]] as const
  q[1] = 0.5 + Math.atan2(d[0] * m[0] + d[1] * m[1] + d[2] * m[2], d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) / 6.2832; q[2] = 1
}
/** 上衣下摆随腿略动 */
const jacketBone: BoneFn = (x, y, z, o) => { if (y > 0.95) return torsoBone(x, y, z, o); o[0] = Bone.ROOT; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R; o[2] = smooth(0.95, 0.75, y) * smooth(0.02, 0.15, Math.abs(x)) * 0.5 }

/** 谢顶的发际：前额高，两鬓与枕后尚存 */
const line = (t: number) => { const c: [number, number][] = [[0, 0.086], [0.22, 0.088], [0.5, 0.101], [0.8, 0.093], [1.02, 0.062], [1.2, 0.024], [1.38, -0.018], [1.55, 0.0], [1.78, 0.024], [2.05, 0.006], [2.4, -0.045], [3.2, -0.062]]; let i = 0; while (i < c.length - 2 && t > c[i + 1]![0]) i++; const [a, u] = c[i]!, [b, v] = c[i + 1]!; return lerp(u, v, smooth(0, 1, clamp((t - a) / (b - a), 0, 1))) }

/** 雪茄 */
function cigar(lod: number): Raw | null {
  const h = P.L.H, u = unit(P.L.prop!), f = unit([-0.35, 0.05, 0.93]), c: V3 = [h[0] + f[0] * 0.026, h[1] + 0.035, h[2] + f[2] * 0.026], at = (t: number): V3 => [c[0] + u[0] * t, c[1] + u[1] * t, c[2] + u[2] * t]
  return rod(at(-0.05), at(0.085), t => 0.0078 + 0.0014 * Math.sin(3.1 * Math.min(t * 1.6, 1)) - (t < 0.1 ? 0.003 : 0), lod ? 5 : 10, lod ? 2 : 14, [Bone.FLAG_L, Bone.FLAG_L, 0], Mat.WOOD, true)
}

const BUTTONS = [1.235, 1.18, 1.125, 1.07, 1.015].map(y => ({ y, x: 0 }))
function buttons(lod: number): Raw | null {
  if (lod) return null
  const vest = BUTTONS.map(({ y }) => ({ ...onBody(BODY, 0.0, y, 0.0125), r: 0.0062 })), front = [1.08, 0.98].map(y => ({ ...onBody(JACKET, -OPEN(y) - 0.016, y, 0.0005), r: 0.0095 }))
  const r: Raw[] = [studs(vest, Mat.LEATHER, [Bone.TORSO, Bone.TORSO, 0], 8, 255), studs(front, Mat.LEATHER, [Bone.TORSO, Bone.TORSO, 0], 9, 255)]
  // 袖口三粒
  for (const [a, up] of [[P.R, Bone.FORE_R], [P.L, Bone.FORE_L]] as const) { const u = unit(sub3(a.H, a.E)), s = Math.sign(a.H[0]), l = Math.hypot(...sub3(a.H, a.E)), n = unit([s * u[1] * -1, s * u[0], -0.55]); r.push(studs([0.088, 0.106, 0.124].map(q => { const c = mix3(a.E, a.H, 1 - q / l); return { p: [c[0] + n[0] * 0.0465, c[1] + n[1] * 0.0465, c[2] + n[2] * 0.0465] as V3, n, r: 0.0055 } }), Mat.LEATHER, [up, up, 0], 6, 255)) }
  return join(r)
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  list.push(...headParts({ ...FACE, jaw: 1.07, cheek: 1.01, bone: 0.85, brow: 1.15, noseL: 1.06, noseW: 1.14, noseH: 1.6, hook: 0.25, lip: 0.95, eye: 1.12, slant: -2, deep: 1.3, chin: 1.02, age: 0.8, stubble: 0.1, fat: 1 }, { tris: [5200, 250], neck: 1.12 }))
  const sc = scalp(line, 0.0052)
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.0036, tris: [900, 80], at: headAt, bone: onHead, margin: 0.003 })
  // 衬衫：胸前与领
  const sh = new Clay().add(loft(BODY.map(([y, a, b, z]) => [y, a - 0.004, b - 0.004, z] as K), 0.01)).cut(box([0, 1.36, 0.1], [0.1, 0.16, 0.12], 0.01))
  add({ name: 'shirt', mat: Mat.ROBE, f: sh.build(), box: [-0.1, 1.19, -0.03, 0.1, 1.505, 0.16], h: 0.007, tris: [260, 30], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  const col = new Clay().add(loft([[1.448, 0.076, 0.079, -0.014], [1.475, 0.0665, 0.071, -0.016], [1.515, 0.0635, 0.0655, -0.02]], 0.003)).sub(loft([[1.42, 0.07, 0.073, -0.014], [1.475, 0.0605, 0.065, -0.016], [1.54, 0.0572, 0.059, -0.02]], 0), 0.002)
    .shape((x, y, z, d) => z > 0 ? smax(d, Math.max(0.0035 + (1.512 - y) * 0.62 - Math.abs(x), 0) + (Math.abs(x) > 0.0035 + (1.512 - y) * 0.62 ? -1 : 0), 0.001) : d)
  add({ name: 'collar', mat: Mat.ROBE, f: col.build(), box: col.box, h: 0.0027, tris: [900, 60], bone: onTorso, margin: 0.004, eps: 0.0012, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 翻领尖
  const COL: K[] = [[1.4, 0.115, 0.097, -0.008], [1.45, 0.083, 0.0855, -0.014], [1.48, 0.0695, 0.0745, -0.016], [1.515, 0.064, 0.0675, -0.02]], wing = patch([[0.004, 1.506], [0.03, 1.432], [0.062, 1.446], [0.066, 1.512]], COL, 0.0045, 0.011)
  add({ name: 'wings', mat: Mat.ROBE, f: wing.build(), box: wing.box, h: 0.0034, tris: [420, 40], bone: onTorso, margin: 0.004, eps: 0.0012, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 领带
  const f0 = loft(BODY, 0).f, tie = new Clay().add(fn((x, y, z) => smax(smax(f0(x, y, z) - 0.0062, -0.006 - f0(x, y, z), 0.003), Math.max(Math.abs(x) - (0.012 + (1.44 - y) * 0.085), y - 1.45, 1.2 - y), 0.004), [-0.04, 1.2, 0.03, 0.04, 1.46, 0.16]))
    .add(fn((x, y, z) => { const w = 0.0125 + (y - 1.442) * 0.32, q = Math.max(Math.abs(y - 1.462) - 0.0195, Math.abs(x) - w); return smax(q, Math.hypot(x * 0.55, z - 0.049) - 0.0265, 0.008) }, [-0.028, 1.438, 0.02, 0.028, 1.486, 0.082]), 0.004)
  add({ name: 'tie', mat: Mat.SILK, f: tie.build(), box: tie.box, h: 0.0036, tris: [420, 40], bone: onTorso, margin: 0.003 })
  // 马甲
  const v0 = loft(grow(BODY, 0.0115), 0.004), vest = new Clay().add(v0).shape((x, y, z, d) => {
    const V = z > 0 ? (Math.min(0.066, (y - 1.255) * 0.42) - Math.abs(x)) * 0.92 : -1, hem = ((z > 0 ? Math.min(0.9 + Math.abs(Math.abs(x) - 0.034) * 0.85, 0.945) : 0.945) - y) * 0.76
    return smax(smax(d, V, 0.003), hem, 0.003) - 0.0012 * (z > 0 && y < 1.26 ? smooth(-0.003, 0.0005, x + 0.016) : 0)
  })
  add({ name: 'vest', mat: Mat.WOOL, f: vest.build(), box: vest.box, h: 0.0068, tris: [900, 90], bone: torsoBone, margin: 0.004, paint: (_x, _y, _z, p) => { p[0] = 1 } })
  // 上衣
  const ja = coat(JACKET, { thick: 0.0165, open: OPEN, neck: 0.066, vent: 0.93, fold: (y, a) => 0.0022 * Math.sin(a * 7 + y * 21) * smooth(1.35, 1.1, y) })
  // 下袋盖与胸袋口
  ja.shape((x, y, z, d) => z > 0 ? d - 0.0042 * smooth(0.003, -0.003, Math.max(Math.abs(Math.abs(x) - 0.134) - 0.041, Math.abs(y - 0.905 + (Math.abs(x) - 0.134) * 0.08) - 0.0235)) - 0.002 * smooth(0.002, -0.002, Math.max(Math.abs(x - 0.105) - 0.026, Math.abs(y - 1.27 - (x - 0.105) * 0.12) - 0.0085)) : d)
  add({ name: 'jacket', mat: Mat.WOOL, f: ja.build(), box: ja.box, h: 0.0072, tris: [3000, 300], bone: jacketBone, margin: 0.02, eps: 0.004 })
  // 平驳领与领座
  const lap = patch([[OPEN(1.12) - 0.004, 1.105], [0.122, 1.318], [0.097, 1.366], [OPEN(1.4) - 0.006, 1.392]], JACKET, 0.0058, 0.016)
  add({ name: 'revers', mat: Mat.WOOL, f: lap.build(), box: lap.box, h: 0.0044, tris: [700, 64], bone: onTorso, margin: 0.014, eps: 0.0014 })
  const cf = patch([[OPEN(1.4) - 0.009, 1.392], [0.106, 1.379], [0.11, 1.412], [0.083, 1.475], [0.05, 1.47]], JACKET, 0.0064, 0.018), NK: K[] = [[1.42, 0.138, 0.108, -0.008], [1.452, 0.104, 0.094, -0.012], [1.482, 0.08, 0.083, -0.018], [1.5, 0.0735, 0.0775, -0.02]]
  cf.add(fn((x, y, z) => { const o = loft2(x, y, z); return smax(o, z - 0.022, 0.004) }, [-0.14, 1.42, -0.125, 0.14, 1.505, 0.024]), 0.003)
  function loft2(x: number, y: number, z: number) { return smax(smax(NKo(x, y, z), -NKi(x, y, z), 0.003), Math.max(1.434 + z * 0.12 - y, y - 1.496), 0.004) }
  const NKo = loft(NK, 0).f, NKi = loft(grow(NK, -0.013), 0).f
  add({ name: 'jacketCollar', mat: Mat.WOOL, f: cf.build(), box: cf.box, h: 0.0044, tris: [900, 70], bone: onTorso, margin: 0.014, eps: 0.0014 })
  // 胸袋巾
  const pq = patch([[0.082, 1.262], [0.128, 1.27], [0.126, 1.288], [0.112, 1.312], [0.1, 1.292], [0.09, 1.3]], JACKET, 0.004, 0.012, false)
  add({ name: 'square', mat: Mat.ROBE, f: pq.build(), box: pq.box, h: 0.0036, tris: [120, 10], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 袖、衬衫袖口、手
  for (const [n, a, root, up, lo, prop, hand] of [['L', P.L, Bone.TORSO, Bone.ARM_L, Bone.FORE_L, Bone.FLAG_L, { fwd: [-0.62, 0.02, 0.78], up: [0.15, 0.98, 0.1], open: 0.35 }], ['R', P.R, Bone.TORSO, Bone.ARM_R, Bone.FORE_R, undefined, { fwd: [0.02, -0.95, 0.28], up: [0.35, 0.25, 0.9], point: 1, open: 0.45 }]] as const) {
    const u = unit(sub3(a.H, a.E)), l = Math.hypot(...sub3(a.H, a.E)), q = (t: number): V3 => mix3(a.E, a.H, 1 - t / l)
    list.push(...armParts({ S: a.S, E: a.E, H: a.H, r: [0.0615, 0.057, 0.0445], cuff: 0.072, fold: 0.8, trim: 0, mat: Mat.WOOL, tris: [1000, 100], hand: hand as never, ...(prop === undefined ? {} : { prop }) }, root, up, lo, { pair: false, name: n }).map(p => p.name.startsWith('fist') ? { ...p, tris: [700, 44], h: 0.003 } : p.name.startsWith('wrist') ? { ...p, tris: [80, 8] } : { ...p, margin: 0.03, paint: round(a.S, a.E, a.H) }))
    const cu = new Clay().add(cap(q(0.1), q(0.058), 0.0375, 0.0365)).shape((x, y, z, d) => { const t = (x - a.H[0]) * u[0] + (y - a.H[1]) * u[1] + (z - a.H[2]) * u[2]; return Math.max(d, t + 0.058) }).sub(cap(q(0.068), q(0.03), 0.031, 0.031), 0.002)
    add({ name: 'cuff' + n, mat: Mat.ROBE, f: cu.build(), box: cu.box, h: 0.0042, tris: [200, 16], bone: rigid(lo), margin: 0.004, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  }
  // 裤与皮鞋
  const pn = pant(0.094, 0.0625, 0.05).add(ell([0.05, 0.9, 0.004], [0.12, 0.1, 0.12]), 0.04)
  add({ name: 'trousers', mat: Mat.TROUSER, f: pn.build(), box: [0, 0.045, -0.13, 0.19, 1.0, 0.14], h: 0.0075, tris: [900, 90], bone: legBone, pair: true, margin: 0.012 })
  const so = leatherShoe(0.02)
  add({ name: 'shoe', mat: Mat.LEATHER, f: so.build(), box: so.box, h: 0.005, tris: [560, 40], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  // 表链
  const ch = new Clay()
  for (let i = 0; i < 14; i++) { const t = i / 13, x = lerp(0.012, 0.085, t), y = 1.07 - 0.03 * Math.sin(t * Math.PI) - 0.012 * t; ch.add(ball(onBody(BODY, x, y, 0.0135).p, 0.0034), 0.001) }
  add({ name: 'chain', mat: Mat.BRONZE, f: ch.build(), box: ch.box, h: 0.0026, tris: [300, 0], bone: onTorso, margin: 0.002 })
  return list
}

export const neumann = (): FigureDef => ({ kind: 'neumann', lods: 2, parts: parts(), raws: [{ name: 'cigar', raw: cigar }, { name: 'buttons', raw: buttons }], radius: 1.5 })
