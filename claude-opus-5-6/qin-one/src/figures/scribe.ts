/** 文吏：跪坐，本色麻布宽袖衣、靛青领缘，头裹折巾，竹简摊在膝上，右手执笔 */
import { armParts, FACE, hairline, headParts, onHead, plainHead, scalp } from './human.ts'
import { faced, facets, join, lifted, rigid, rod, shard, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES, SIT } from './poses.ts'
import { box, cap, Clay, cyl, ell, smax, smooth, type V3 } from './sdf.ts'
import { chest, farHead, goatee, lapel, moustache } from './soldier.ts'
import { gownBody, headAt, onTorso, sash, TORSO, wider, wideSleeve } from './tailor.ts'
import { Bone, Mat } from './types.ts'

const G = -SIT // 站姿坐标里的地面高度

function lower(): Clay {
  const c = new Clay()
  c.add(ell([0, 0.955, -0.05], [0.185, 0.15, 0.165]))
  c.add(cap([0.085, 0.93, 0.02], [0.145, 0.805, 0.36], 0.115, 0.098), 0.07, true)
  c.add(ell([0, 0.8, -0.2], [0.21, 0.12, 0.17]), 0.09)
  c.add(ell([0, G + 0.012, 0.08], [0.34, 0.06, 0.45]), 0.1)
  c.shape((x, y, z, d) => {
    const a = Math.atan2(x, z - 0.02), r = Math.hypot(x, z - 0.02), g = smooth(0.12, 0.36, r) * smooth(0.98, 0.74, y)
    return smax(d - 0.013 * g * (Math.sin(a * 9 + 1.2 * Math.sin(a * 3)) + 0.6 * Math.sin(a * 17 + 2)) - 0.005 * Math.sin(z * 52 + Math.abs(x) * 30) * smooth(0.8, 0.9, y) * smooth(0.02, 0.1, z), G + 0.002 - y, 0.006)
  })
  return c
}

/** 摊开的简册，两端卷起 */
function slips(): Clay {
  const c = new Clay().add(box([0.02, 0.952, 0.3], [0.225, 0.0055, 0.118], 0.003, [9, 0, 0]))
  c.add(cyl([0.268, 0.972, 0.3], 0.03, 0.118, 0.004, [99, 0, 0]), 0.003).add(cyl([-0.218, 0.966, 0.3], 0.021, 0.118, 0.003, [99, 0, 0]), 0.003)
  return c.shape((x, _y, _z, d) => d - 0.0012 * Math.abs(Math.cos(x * Math.PI / 0.0115)))
}

/** 折巾：贴头裹住发顶，余幅叠成一道斜脊倒向左侧，额前压一枚小竹牌 */
function kerchief(): { wrap: Clay; tag: Clay } {
  const wrap = scalp(hairline(0.056, 0.03, -0.05), 0.0095)
  wrap.add(cap([-0.05, 0.112, 0.012], [0.052, 0.122, -0.052], 0.021, 0.026, [0.35, 0.9, 0], 0.7), 0.02).add(cap([0.052, 0.122, -0.052], [0.098, 0.074, -0.07], 0.024, 0.017, [0.8, 0.6, 0], 0.6), 0.016)
  wrap.shape((x, y, z, d) => { const t = (y + x * 0.55 + z * 0.25) / 0.017, f = t - Math.floor(t); return d - 0.0024 * (1 - f) * smooth(0, 0.2, f) * smooth(0.066, 0.084, y) })
  wrap.add(ell([0, 0.018, -0.114], [0.015, 0.011, 0.012]), 0.004).add(cap([0.004, 0.016, -0.118], [0.018, -0.06, -0.128], 0.0085, 0.0115, [0, 0, 1], 0.5), 0.004).add(cap([-0.004, 0.016, -0.118], [-0.02, -0.04, -0.126], 0.0085, 0.0115, [0, 0, 1], 0.5), 0.004)
  return { wrap, tag: new Clay().add(box([0, 0.071, 0.0965], [0.0085, 0.0125, 0.0028], 0.0018, [-16, 0, 0])) }
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), P = POSES.scribe
  list.push(...headParts({ ...FACE, jaw: 0.9, cheek: 0.94, age: 0.75, eye: 0.88, chin: 0.95, stubble: 0.1 }, { tris: [2300, 200] }), plainHead({ tris: [0, 0, 32] }))
  const sc = scalp(hairline(0.076, 0.04)), { wrap, tag } = kerchief(), mo = moustache(1.1, 1.05), go = goatee(1.9)
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.0045, tris: [150, 24, 0], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'wrap', mat: Mat.SILK, f: wrap.build(), box: wrap.box, h: 0.0046, tris: [440, 62, 20], at: headAt, bone: onHead, margin: 0.004 })
  add({ name: 'tag', mat: Mat.BAMBOO, f: tag.build(), box: tag.box, h: 0.0026, tris: [40, 0, 0], at: headAt, bone: onHead, margin: 0.002 })
  add({ name: 'beard', mat: Mat.HAIR, f: mo.add(go.prim).build(), box: mo.box, h: 0.0018, tris: [150, 14, 0], at: headAt, bone: onHead, margin: 0.001, eps: 0.0006 })
  const up = gownBody(wider(TORSO, 0.002))
  add({ name: 'gown', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0095, tris: [420, 90, 28], bone: onTorso })
  const lo = lower()
  add({ name: 'skirt', mat: Mat.ROBE, f: lo.build(), box: lo.box, h: 0.0125, tris: [1150, 200, 52], bone: rigid(Bone.ROOT), margin: 0.012, paint: (_x, y, _z, p) => { p[2] = 0.5 + (G + 0.03 - y) * 5 } })
  const body = wider(TORSO, 0.002), yoke = body.slice(3)
  for (const [n, s, o, w, lift, linen] of [['lapelL', 1, 0.0085, 0.05, -0.006, 0], ['lapelR', -1, 0.002, 0.05, -0.006, 0], ['innerL', 1, -0.0035, 0.03, 0.02, 1], ['innerR', -1, -0.0045, 0.03, 0.02, 1]] as const) {
    const c = lapel(s, o, w, body, lift, s > 0 && !linen ? 0.19 : 0.02, s > 0 && !linen ? 1.06 : 1.27)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [100, 0, 0] : s > 0 ? [320, 130, 0] : [180, 50, 0], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest(yoke)
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.009, tris: [60, 12, 0], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  const sa = sash(1.0, 1.062, wider(TORSO, 0.002), 0.008).add(box([0.03, 1.03, 0.141], [0.02, 0.016, 0.009], 0.007), 0.006).add(cap([0.024, 1.02, 0.146], [0.012, 0.93, 0.155], 0.009, 0.01, [0, 0, 1], 0.4), 0.004).add(cap([0.036, 1.02, 0.146], [0.048, 0.94, 0.152], 0.009, 0.01, [0, 0, 1], 0.4), 0.004)
  add({ name: 'sash', mat: Mat.CORD, f: sa.build(), box: sa.box, h: 0.0065, tris: [260, 40, 0], bone: onTorso, margin: 0.003 })
  add(wideSleeve(P.L, 1, { name: 'sleeveL', drop: 0.19, tris: [540, 80, 26] }))
  add(wideSleeve(P.R, -1, { name: 'sleeveR', drop: 0.19, tris: [540, 80, 26] }))
  for (const [a, n, u, l] of [[P.L, 'L', Bone.ARM_L, Bone.FORE_L], [P.R, 'R', Bone.ARM_R, Bone.FORE_R]] as const) list.push(...armParts({ S: a.S, E: a.E, H: a.H }, Bone.TORSO, u, l, { pair: false, name: n }).slice(1).map(p => ({ ...p, tris: p.name.startsWith('fist') ? [330, 36, 8] : [40, 0, 0] })))
  const bs = slips()
  add({ name: 'slips', mat: Mat.BAMBOO, f: bs.build(), box: bs.box, h: 0.0062, tris: [320, 44, 12], bone: rigid(Bone.ROOT), eps: 0.003 })
  return list
}

/** 笔：管与毫 */
function brush(lod: number): Raw | null {
  if (lod > 1) return null
  const { H, prop } = POSES.scribe.R, d = prop!, l = Math.hypot(...d), u: V3 = [d[0] / l, d[1] / l, d[2] / l], at = (t: number): V3 => [H[0] + 0.004 + u[0] * t, H[1] + SIT + u[1] * t, H[2] + u[2] * t], n = lod ? 3 : 6
  return join([rod(at(-0.13), at(0.115), () => 0.0042, n, 1, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.BAMBOO, true), rod(at(0.113), at(0.148), t => t < 0.4 ? 0.0052 : 0.0008, n, 2, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.HAIR)])
}

function far(): Raw {
  const { raw: r, put, ring, wall, cone } = facets()
  const g = ring(0.0, 0.29, 0.36, 0.08, Mat.ROBE, Bone.ROOT, 120, 0.3), k = ring(0.27, 0.17, 0.17, 0.04, Mat.ROBE, Bone.ROOT, 200, 0.7), t = ring(0.72, 0.17, 0.095, -0.01, Mat.ROBE, Bone.TORSO, 230, 0.3)
  wall(g, k); wall(k, t); cone(t, put([0, 0.84, -0.02], [0, 1, 0], Bone.TORSO, Mat.ROBE))
  farHead(r, put, cone, SIT, Mat.CORD, [0.03, 1.82, -0.04])
  return join([faced(r),
    shard([[0.14, 0.76, 0], [0.31, 0.44, 0.02], [0.15, 0.36, 0.33]], Bone.TORSO, Mat.ROBE, [0.6, 0.6, 0.5]), shard([[-0.14, 0.76, 0], [-0.31, 0.44, 0.02], [-0.11, 0.42, 0.33]], Bone.TORSO, Mat.ROBE, [-0.6, 0.6, 0.5]),
    shard([[-0.23, 0.29, 0.18], [0.27, 0.29, 0.18], [0.27, 0.26, 0.42]], Bone.ROOT, Mat.BAMBOO, [0, 1, 0.1]), shard([[-0.23, 0.29, 0.18], [0.27, 0.26, 0.42], [-0.23, 0.26, 0.42]], Bone.ROOT, Mat.BAMBOO, [0, 1, 0.1])])
}

export const scribe = (): FigureDef => ({ kind: 'scribe', lods: 4, parts: lifted(parts(), [0, SIT, 0]), raws: [{ name: 'brush', raw: brush }], far, radius: 1.3 })
