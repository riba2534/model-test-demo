/**
 * 步卒的行头，分件雕刻、各自实例化：手脚与旗人人相同，衣有三套，甲与披膊可有可无，头见 heads.ts。
 * 中远处改用整个人的简模（soldier.ts）。
 */
import { hull, sleeveHull } from './armor.ts'
import { merge, type Skin } from './cloth.ts'
import { bodiceSkin, skirtSkin, sleeveSkin } from './garments.ts'
import { J } from './joints.ts'
import { cuirassPlates, pauldronPlates } from './lamellar.ts'
import { grip, mix3 } from './human.ts'
import { mirrored, rigid, type BoneFn, type FigureDef, type Part } from './part.ts'
import { box, cap, Clay, ell, loft, smooth, type F3 } from './sdf.ts'
import { armBone, chest, cuirass, fistParts, handFlags, lapel, legBone, shoe, skirtBone, torsoBone, trousers, YOKE } from './soldier.ts'
import { Bone, Mat } from './types.ts'

const def = (parts: Part[], raws: FigureDef['raws'] = []): FigureDef => ({ kind: 'soldier', lods: 2, parts, raws, radius: 1.5 })
const flip = (s: Skin): Skin => { const m = (v: ArrayLike<number>) => Float64Array.from(v, (q, i) => i % 3 ? q : -q), idx = s.tri.idx.slice(); for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t } return { tri: { pos: m(s.tri.pos), idx }, nor: m(s.nor), ch: s.ch, trims: lod => s.trims?.(lod).map(flip) ?? [] } }
const RIGHT = new Map<number, number>([[Bone.ARM_L, Bone.ARM_R], [Bone.FORE_L, Bone.FORE_R]])
/** 两臂各按自己一侧取骨骼 */
const bothArms: BoneFn = (x, y, z, o) => { armBone(Math.abs(x), y, z, o); if (x < 0) { o[0] = RIGHT.get(o[0]) ?? o[0]; o[1] = RIGHT.get(o[1]) ?? o[1] } }

/** 遮蔽用的近似外形 */
export const skirtHull = (): Clay => new Clay().add(loft([[0.44, 0.25, 0.215, 0.004], [0.6, 0.225, 0.188, 0.004], [0.8, 0.186, 0.148, 0.004], [1.02, 0.152, 0.118, 0.004]], 0.01)).sub(loft([[0.4, 0.22, 0.185, 0.004], [0.6, 0.2, 0.16, 0.004]], 0.01))
const armHull = (): Clay => new Clay().add(cap([0.16, 1.41, -0.012], J.elbow, 0.05, 0.05), 0, true).add(cap(J.elbow, [0.281, 0.93, 0.04], 0.05, 0.04), 0.03, true)

function sleeves(seed: number, tris: readonly [number, number, number], drop: F3): Part {
  const c = armHull()
  return { name: 'sleeves', mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.01, tris: [tris[1], tris[2]], fine: { h: 0, tris: tris[0] }, bone: bothArms, drop, ao: 0.5, shell: () => merge([sleeveSkin(seed), flip(sleeveSkin(seed + 1))]) }
}
/** 腋下的一团衣料，随躯干不动：垂臂时藏在袖山里，抬臂时填住袖笼 */
function gusset(): Part {
  const c = new Clay().add(ell([0.142, 1.383, -0.012], [0.046, 0.054, 0.055], [0, 0, -20])).shape((x, y, z, d) => d - 0.0035 * Math.sin(Math.atan2(z + 0.012, y - 1.383) * 9 + x * 40))
  return { name: 'gusset', mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.007, tris: [130, 24], fine: { h: 0.0045, tris: 520 }, bone: rigid(Bone.TORSO), pair: true, solid: false, margin: 1, ao: 0.5, paint: (_x, _y, _z, p) => { p[1] = 0.45 } }
}
/** 交领与中衣；open 时衣领敞成 V 形，中衣只留领口以上的一块 */
export function collars(open = false): Part[] {
  const list: Part[] = [], fine = { h: 0.0026, tris: 620 }
  for (const [n, s, o, w, lift, linen] of [['lapelL', 1, 0.007, 0.037, 0, 0], ['lapelR', -1, 0.0005, 0.037, 0, 0], ['innerL', 1, -0.0035, 0.03, 0.017, 1], ['innerR', -1, -0.005, 0.03, 0.017, 1]] as const) {
    const c = lapel(s, o, w, YOKE, lift)
    list.push({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [110, 0] : [190, 26], fine, bone: torsoBone, margin: open ? 1 : 0.002, paint: (_x, _y, _z, p) => { p[0] = linen; p[1] = 0.5; p[2] = 1 } })
  }
  const ch = chest(open ? YOKE.map(([y, a, b, z]) => [y, a - 0.006, b - 0.006, z] as const) : YOKE)
  if (open) ch.shape((_x, y, _z, d) => Math.max(d, 1.366 - y))
  list.push({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [80, 16], bone: torsoBone, margin: open ? 1 : 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[1] = 0.5; p[2] = 1 } })
  return list
}

/** 甲下的战袍：露出领、袖与下裙 */
export function underRobe(seed: number): FigureDef {
  const inner = hull(-0.005, false).build(), sk = skirtHull(), over = cuirass().build()
  return { cover: over, ...def([
    { name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.01, tris: [2300, 260], fine: { h: 0, tris: 9500 }, bone: skirtBone, drop: (_x, y) => 0.83 - y, shell: () => skirtSkin(seed, inner) },
    sleeves(seed + 10, [7600, 1500, 190], x => Math.abs(x) < 0.095 ? -1 : 1), gusset(),
    ...collars(),
  ]) }
}
/** 不披甲的衣身：交领处敞成 V 形，下端束进腰带 */
export function bodicePart(seed: number): Part {
  const up = new Clay().add(loft([[1.0, 0.15, 0.116, 0.004], [1.25, 0.172, 0.126, 0.004], [1.34, 0.17, 0.12, 0], [1.42, 0.14, 0.094, -0.008], [1.49, 0.066, 0.066, -0.018]], 0.01)), bone: BoneFn = (x, y, z, o) => { torsoBone(x, y, z, o); const w = 0.4 * smooth(0.125, 0.21, Math.abs(x)) * smooth(1.33, 1.42, y); if (w > 0) { o[1] = x > 0 ? Bone.ARM_L : Bone.ARM_R; o[2] = w } }
  return { name: 'bodice', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.01, tris: [2400, 300], fine: { h: 0, tris: 10500 }, bone, drop: (_x, y) => y - 1.003, shell: () => bodiceSkin(seed) }
}
/** 不披甲的战袍：交领右衽，革带束腰 */
export function robe(seed: number): FigureDef {
  const sk = skirtHull()
  const bt = new Clay().add(loft([[0.996, 0.171, 0.1375, 0.004], [1.02, 0.1735, 0.14, 0.004], [1.044, 0.171, 0.1375, 0.004]], 0.004, (y, a) => 0.0006 * Math.sin(a * 23 + y * 90))).sub(loft([[0.97, 0.155, 0.122, 0.004], [1.07, 0.155, 0.122, 0.004]], 0))
  const hk = new Clay().add(box([0.004, 1.02, 0.146], [0.03, 0.0085, 0.0045], 0.004)).add(ell([-0.026, 1.02, 0.1495], [0.009, 0.0135, 0.007]), 0.006).add(cap([0.03, 1.02, 0.1475], [0.047, 1.022, 0.151], 0.0055, 0.004), 0.004).add(ell([0.008, 1.02, 0.151], [0.013, 0.0045, 0.0028]), 0.003)
  // 革带余下的一截垂在身侧
  const tail = new Clay().add(box([-0.075, 0.965, 0.142], [0.0155, 0.075, 0.0032], 0.0028, [-3, -24, 5]))
  const list: Part[] = [
    { name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.01, tris: [2600, 280], fine: { h: 0, tris: 11000 }, bone: skirtBone, shell: () => skirtSkin(seed, null) },
    bodicePart(seed + 5),
    sleeves(seed + 10, [7600, 1500, 190], x => Math.abs(x) < 0.095 ? -1 : 1), gusset(),
    { name: 'belt', mat: Mat.LEATHER, f: bt.build(), box: bt.box, h: 0.006, tris: [260, 48], fine: { h: 0.0042, tris: 900 }, bone: torsoBone, margin: 0.003 },
    { name: 'hook', mat: Mat.BRONZE, f: hk.build(), box: hk.box, h: 0.003, tris: [110, 0], fine: { h: 0.0018, tris: 620 }, bone: torsoBone },
    { name: 'tail', mat: Mat.LEATHER, f: tail.build(), box: tail.box, h: 0.004, tris: [36, 0], fine: { h: 0.003, tris: 90 }, bone: torsoBone },
  ]
  // 领口里的中衣
  return def([...list, ...collars(true).filter(p => !p.name.startsWith('lapel'))])
}

/** 手、腿、履与双旗，人人相同 */
export function limbs(): FigureDef {
  const tr = trousers(), sh = shoe(), g = grip(), W = J.wrist, wr = new Clay().add(cap([0.279, 0.958, 0.013], mix3(J.elbow, W, 0.93), 0.0268, 0.0208, [1, 0, 0], 0.84)).add(cap(mix3(J.elbow, W, 0.93), W, 0.0208, 0.0196), 0.01).add(cap(W, [0.304, 0.8165, 0.066], 0.0196, 0.0185), 0.01)
  // 拳随杆，前臂随肘，在腕关节处过渡：以两者夹角的平分面为界
  const wrist: BoneFn = (x, y, z, o) => { o[0] = Bone.FORE_L; o[1] = Bone.FLAG_L; o[2] = smooth(-0.017, 0.015, (Math.abs(x) - W[0]) * 0.09 + (y - W[1]) * -0.61 + (z - W[2]) * 0.79) }
  const fists = fistParts(J.hand, wrist).map((p): Part => p.name === 'fist' ? { ...p, f: g.build(), box: g.box, tris: [340, 40], fine: { h: 0.0018, tris: 2900, eps: 0.0007 } } : { ...p, f: wr.build(), box: wr.box, bone: wrist, tris: [90, 14], fine: { h: 0.0034, tris: 300 } })
  return def([
    ...fists,
    { name: 'legs', mat: Mat.TROUSER, f: tr.build(), box: tr.box, h: 0.0062, tris: [360, 48], fine: { h: 0.0036, tris: 1900, eps: 0.0014 }, bone: legBone, pair: true },
    { name: 'shoe', mat: Mat.LEATHER, f: sh.build(), box: sh.box, h: 0.005, tris: [170, 24], fine: { h: 0.0032, tris: 760 }, bone: rigid(Bone.SHIN_L), pair: true, margin: 0.004 },
  ], [handFlags()])
}
const none = { f: (() => 1) as F3, box: [0, 0, 0, 0, 0, 0] as Part['box'], h: 1, tris: [] as number[], bone: torsoBone }

/** 身甲：近处逐片，远处为带凹凸的整壳 */
export function cuirassDef(): FigureDef {
  const h = hull(0, false), f = h.build(), lined = hull(-0.004, false).sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006).sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012).sub(ell([0.262, 1.385, -0.012], [0.098, 0.098, 0.098]), 0.008, true), far = hull().sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006).sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012).sub(ell([0.262, 1.385, -0.012], [0.098, 0.098, 0.098]), 0.008, true)
  // 甲内的皮衬，从片隙里透出暗色
  const cord = new Clay().add(loft([[1.012, 0.1865, 0.1435, 0.004], [1.02, 0.189, 0.146, 0.004], [1.028, 0.1865, 0.1435, 0.004]], 0.003, (_y, a) => 0.0014 * Math.abs(Math.sin(a * 60)))).sub(loft([[0.98, 0.172, 0.13, 0.004], [1.06, 0.172, 0.13, 0.004]], 0)).add(ell([0.05, 1.02, 0.1475], [0.0125, 0.009, 0.007]), 0.004).add(cap([0.044, 1.014, 0.1505], [0.03, 0.945, 0.158], 0.0042, 0.0036), 0.003).add(cap([0.056, 1.014, 0.1495], [0.062, 0.93, 0.156], 0.0042, 0.0036), 0.003).add(ell([0.0285, 0.932, 0.159], [0.0055, 0.016, 0.0055]), 0.003).add(ell([0.0625, 0.917, 0.1565], [0.0055, 0.016, 0.0055]), 0.003)
  return def([
    { name: 'liner', mat: Mat.LEATHER, f: lined.build(), box: lined.box, h: 0.0095, tris: [520, 0], fine: { h: 0.008, tris: 1100 }, bone: torsoBone, solid: false, margin: 1 },
    { ...none, name: 'plates', mat: Mat.PLATE, f: far.build(), box: far.box, raw: lod => lod > 0 ? null : cuirassPlates(f, torsoBone, lod < 0) },
    { name: 'shell', mat: Mat.ARMOR, f: far.build(), box: far.box, h: 0.0075, tris: [0, 210], fine: { h: 0, tris: 0 }, bone: torsoBone, solid: false, margin: 1, eps: 0.0026 },
    { name: 'cord', mat: Mat.CORD, f: cord.build(), box: cord.box, h: 0.005, tris: [260, 26], fine: { h: 0.0034, tris: 900 }, bone: torsoBone, margin: 0.01 },
  ])
}
/** 披膊 */
export function pauldronDef(): FigureDef {
  const h = sleeveHull(false), f = h.build(), open = (c: Clay) => c.shape((x, y, z, d) => Math.max(d, ((x - 0.188) * 0.064 + (y - 1.425) * -0.285 + (z + 0.012) * -0.018) / 0.2927 - 0.192)).sub(cap([0.214, 1.31, -0.019], [0.252, 1.14, -0.03], 0.0665, 0.0675), 0.004), far = open(sleeveHull()), lin = open(new Clay().add(cap([0.191, 1.413, -0.0128], [0.2404, 1.191, -0.0268], 0.068, 0.07)).add(ell([0.148, 1.445, -0.014], [0.062, 0.032, 0.066], [0, 0, -26]), 0.035))
  return def([
    { name: 'liner', mat: Mat.LEATHER, f: lin.build(), box: lin.box, h: 0.008, tris: [150, 0], fine: { h: 0.007, tris: 320 }, bone: armBone, pair: true, solid: false, margin: 1 },
    { ...none, name: 'plates', mat: Mat.PLATE, f: (x, y, z) => f(Math.abs(x), y, z), box: [-0.34, 1.1, -0.12, 0.34, 1.52, 0.1], raw: lod => lod > 0 ? null : mirrored(pauldronPlates(f, armBone, lod < 0)) },
    { name: 'shell', mat: Mat.ARMOR, f: far.build(), box: far.box, h: 0.0075, tris: [0, 60], fine: { h: 0, tris: 0 }, bone: armBone, pair: true, solid: false, margin: 1, paint: (_x, _y, _z, p) => { p[0] = 1 }, eps: 0.0026 },
  ])
}
