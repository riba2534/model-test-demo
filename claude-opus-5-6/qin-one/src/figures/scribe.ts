/** 文吏：跪坐，宽袖深衣，小冠，竹简摊在膝上，右手执笔。近处分手袖、衣身、头三件雕（头见 heads.ts），远处用整人简模 */
import { broadSkin, kneeling, lapSkin, tray, TRAY } from './gowns.ts'
import { armParts, hairline, limbBone, mix3, onHead, plainHead, scalp } from './human.ts'
import { bodicePart, collars } from './infantry.ts'
import { emptyRaw, faced, facets, join, lifted, rigid, rod, shard, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES, SIT, type ArmPose } from './poses.ts'
import { box, cap, Clay, ell, smax, smooth, type F3, type V3 } from './sdf.ts'
import { farHead } from './soldier.ts'
import { gownBody, headAt, onTorso, sash, TORSO, wider, wideSleeve } from './tailor.ts'
import { Bone, Mat } from './types.ts'

const G = -SIT // 站姿坐标里的地面高度
const LIFT: V3 = [0, SIT, 0], P = POSES.scribe
const sunk = (f: F3): F3 => (x, y, z) => f(x, y - SIT, z)
const piece = (parts: Part[], cover: F3, raws: FigureDef['raws'] = []): FigureDef => ({ kind: 'scribe', lods: 2, parts: lifted(parts, LIFT), raws, cover: sunk(cover), radius: 1.3 })

/** 遮蔽用的宽袖外形 */
const sleeveHull = (p: ArmPose): Clay => new Clay().add(cap(mix3(p.S, p.E, 0.3), p.E, 0.05, 0.062)).add(cap(p.E, p.H, 0.062, 0.05), 0.03).add(cap([p.E[0], p.E[1] - 0.07, p.E[2]], [p.H[0], p.H[1] - 0.16, p.H[2]], 0.05, 0.05), 0.06)

function sleeve(p: ArmPose, side: 1 | -1, seed: number): Part {
  const c = sleeveHull(p), L = side > 0
  return { name: L ? 'sleeveL' : 'sleeveR', mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.01, tris: [1700, 190], fine: { h: 0, tris: 5600 }, ao: 0.7, bone: limbBone(p.S, p.E, p.H, Bone.TORSO, L ? Bone.ARM_L : Bone.ARM_R, L ? Bone.FORE_L : Bone.FORE_R), drop: x => x * side < 0.1 ? -1 : 1, shell: () => broadSkin(p, side, seed) }
}

/** 逐片的竹简：中段摊平，两端卷起。附加通道 g 为片内横向位置，b 为片号的散列，a 为 1 */
function slips(lod: number): Raw | null {
  if (lod > 0) return null
  const r = emptyRaw(), W = 0.0112, ca = Math.cos(9 * Math.PI / 180), sa = Math.sin(9 * Math.PI / 180), L = 0.117, x0 = -0.2, x1 = 0.232, list: [number, number, number][] = []
  for (let x = x0; x <= x1; x += W) list.push([x, 0, 0])
  // 卷起的部分：半径逐圈收小
  const roll = (x: number, side: 1 | -1, R: number, r0: number) => { for (let q = W * 0.6 / R; ;) { const k = R - 0.0045 * q / 6.283; if (k < r0 || (lod === 0 && q > 7.5)) break; list.push([x + side * k * Math.sin(q), R - k * Math.cos(q), side * q]); q += W / k } }
  roll(x1, 1, 0.031, 0.013); roll(x0, -1, 0.0205, 0.0095)
  list.forEach(([x, y, a], i) => {
    const c = Math.cos(a), s = Math.sin(a), w = W * 0.47, h = 0.0012, id = Math.round(((i * 0.618034) % 1) * 255), len = L * (1 - 0.012 * ((i * 0.7548) % 1))
    const at = (u: number, v: number, z: number): V3 => { const px = x + c * u - s * v, py = y + s * u + c * v; return [TRAY[0] - 0.005 + px, TRAY[1] + 0.004 + py * ca - z * sa, TRAY[2] + py * sa + z * ca] }
    const face = (q: readonly (readonly [number, number, number])[], n: (k: number) => V3) => { const o = r.pos.length / 3; q.forEach((e, k) => { const m = n(k), nx = c * m[0] - s * m[1], ny = s * m[0] + c * m[1]; r.pos.push(...at(e[0], e[1], e[2])); r.nor.push(nx, ny * ca - m[2] * sa, ny * sa + m[2] * ca); r.rig.push(Bone.ROOT, Bone.ROOT, 0, Mat.BAMBOO); r.paint.push(255, e[0] > 0 ? 255 : 0, id, 255) }); r.idx.push(o, o + 1, o + 2, o, o + 2, o + 3) }
    face([[-w, h, -len], [w, h, -len], [w, h, len], [-w, h, len]], k => [k === 0 || k === 3 ? -0.35 : 0.35, 1, 0])
    if (a || lod < 0) face([[-w, -h, -len], [w, -h, -len], [w, -h, len], [-w, -h, len]], () => [0, -1, 0])
    for (const e of [1, -1]) { face([[-w, -h, e * len], [w, -h, e * len], [w, h, e * len], [-w, h, e * len]], () => [0, 0, e]); face([[e * w, -h, -len], [e * w, h, -len], [e * w, h, len], [e * w, -h, len]], () => [e, 0, 0]) }
  })
  return faced(r)
}
/** 远一级的简册：一整块带沟的板 */
const board = (): Clay => tray().add(cap([0.262, 0.99, 0.185], [0.262, 0.953, 0.415], 0.027, 0.027), 0.003).add(cap([-0.18, 0.986, 0.185], [-0.18, 0.949, 0.415], 0.018, 0.018), 0.003)

/** 笔：管与毫 */
function brush(lod: number): Raw | null {
  if (lod > 1) return null
  const { H, prop } = P.R, d = prop!, l = Math.hypot(...d), u: V3 = [d[0] / l, d[1] / l, d[2] / l], at = (t: number): V3 => [H[0] + 0.004 + u[0] * t, H[1] + SIT + u[1] * t, H[2] + u[2] * t], n = lod > 0 ? 3 : lod ? 10 : 6
  return join([rod(at(-0.13), at(0.115), () => 0.0036, n, 1, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.BAMBOO, true), rod(at(0.113), at(0.148), t => t < 0.4 ? 0.0046 : 0.0008, n, lod < 0 ? 5 : 2, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.HAIR)])
}

/** 两手、宽袖、简册与笔，人人相同 */
export function scroll(): FigureDef {
  const list: Part[] = [sleeve(P.L, 1, 5), sleeve(P.R, -1, 6)], bd = board(), lap = kneeling().build(), top = gownBody(wider(TORSO, 0.002)).build()
  for (const [a, n, u, l] of [[P.L, 'L', Bone.ARM_L, Bone.FORE_L], [P.R, 'R', Bone.ARM_R, Bone.FORE_R]] as const) list.push(...armParts({ S: a.S, E: a.E, H: a.H }, Bone.TORSO, u, l, { pair: false, name: n }).slice(1).map((p): Part => p.name.startsWith('fist') ? { ...p, tris: [340, 36], fine: { h: 0.0018, tris: 2600, eps: 0.0007 } } : { ...p, tris: [70, 8], fine: { h: 0.0034, tris: 260 } }))
  list.push({ name: 'slips', mat: Mat.BAMBOO, f: bd.build(), box: bd.box, h: 0.006, tris: [], bone: rigid(Bone.ROOT), ao: 0.8, raw: slips })
  list.push({ name: 'board', mat: Mat.BAMBOO, f: bd.build(), box: bd.box, h: 0.0062, tris: [0, 48], fine: { h: 0, tris: 0 }, bone: rigid(Bone.ROOT), solid: false, eps: 0.003 })
  return piece(list, (x, y, z) => Math.min(lap(x, y, z) - 0.012, top(x, y, z)), [{ name: 'brush', raw: brush }])
}

/** 衣身：交领右衽，丝绦束腰，下裳铺地 */
export function gown(seed: number): FigureDef {
  const lap = kneeling().shape((_x, _y, _z, d) => d - 0.012), arms = [P.L, P.R].map(p => sleeveHull(p).build()), tr = tray().build()
  const waist: BoneFn = (_x, y, _z, o) => { o[0] = Bone.ROOT; o[1] = Bone.TORSO; o[2] = smooth(0.96, 1.02, y) }
  const keys = [[0.98, 0.15, 0.116, 0.004], [1.02, 0.152, 0.119, 0.004], [1.08, 0.158, 0.124, 0.004]] as const, sa = sash(0.997, 1.052, keys, 0.012)
  sa.shape((_x, y, _z, d) => d - 0.0007 * Math.sin(y * 520))
  const knot = new Clay().add(box([0.03, 1.026, 0.146], [0.017, 0.015, 0.008], 0.007)).add(cap([0.022, 1.03, 0.149], [-0.006, 1.018, 0.152], 0.0085, 0.0065, [0, 0, 1], 0.5), 0.005).add(cap([0.038, 1.03, 0.149], [0.066, 1.02, 0.149], 0.0085, 0.0065, [0, 0, 1], 0.5), 0.005)
    .add(cap([0.026, 1.016, 0.15], [0.014, 0.968, 0.176], 0.0085, 0.0095, [0, 0, 1], 0.4), 0.004).add(cap([0.036, 1.016, 0.15], [0.048, 0.974, 0.172], 0.0085, 0.0095, [0, 0, 1], 0.4), 0.004)
  return piece([
    { name: 'lap', mat: Mat.ROBE, f: lap.build(), box: lap.box, h: 0.012, tris: [2700, 280], fine: { h: 0, tris: 10000 }, bone: waist, shell: () => lapSkin(seed) },
    bodicePart(seed + 5),
    { name: 'sash', mat: Mat.CORD, f: sa.build(), box: sa.box, h: 0.006, tris: [260, 40], fine: { h: 0.0042, tris: 1000 }, bone: onTorso, margin: 0.003 },
    { name: 'knot', mat: Mat.CORD, f: knot.build(), box: knot.box, h: 0.0036, tris: [150, 0], fine: { h: 0.0024, tris: 620 }, bone: onTorso, margin: 0.004 },
    ...collars(true).filter(p => !p.name.startsWith('lapel')),
  ], (x, y, z) => Math.min(arms[0]!(x, y, z), arms[1]!(x, y, z), tr(x, y, z)))
}

/** 远处的整人 */
function plain(): Part[] {
  const up = gownBody(wider(TORSO, 0.004)), lo = kneeling().shape((x, y, z, d) => { const a = Math.atan2(x, z - 0.02), r = Math.hypot(x, z - 0.02); return smax(d - 0.014 - 0.012 * smooth(0.12, 0.36, r) * smooth(0.98, 0.74, y) * Math.sin(a * 11), G + 0.002 - y, 0.006) }).add(ell([0, G + 0.012, 0.05], [0.37, 0.04, 0.47]), 0.08), bd = board()
  const sc = scalp(hairline(0.076, 0.04)).add(ell([0, 0.135, -0.026], [0.03, 0.04, 0.042]), 0.008)
  const arms = [P.L, P.R].map((p, i) => wideSleeve(p, i ? -1 : 1, { name: i ? 'sleeveR' : 'sleeveL', drop: 0.17, tris: [0, 0, 28] }))
  return [
    plainHead({ tris: [0, 0, 32] }), { name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.008, tris: [0, 0, 26], at: headAt, bone: onHead, margin: 0.003 },
    { name: 'gown', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0095, tris: [0, 0, 28], bone: onTorso }, { name: 'skirt', mat: Mat.ROBE, f: lo.build(), box: lo.box, h: 0.0125, tris: [0, 0, 60], bone: rigid(Bone.ROOT), margin: 0.012 },
    ...arms, { name: 'board', mat: Mat.BAMBOO, f: bd.build(), box: bd.box, h: 0.0062, tris: [0, 0, 12], bone: rigid(Bone.ROOT), eps: 0.003 },
  ]
}

function far(): Raw {
  const { raw: r, put, ring, wall, cone } = facets()
  const g = ring(0.0, 0.29, 0.36, 0.08, Mat.ROBE, Bone.ROOT, 120, 0.3), k = ring(0.27, 0.17, 0.17, 0.04, Mat.ROBE, Bone.ROOT, 200, 0.7), t = ring(0.72, 0.17, 0.095, -0.01, Mat.ROBE, Bone.TORSO, 230, 0.3)
  wall(g, k); wall(k, t); cone(t, put([0, 0.84, -0.02], [0, 1, 0], Bone.TORSO, Mat.ROBE))
  farHead(r, put, cone, SIT, Mat.HAIR, [0, 1.85, -0.03])
  return join([faced(r),
    shard([[0.14, 0.76, 0], [0.31, 0.44, 0.02], [0.15, 0.36, 0.33]], Bone.TORSO, Mat.ROBE, [0.6, 0.6, 0.5]), shard([[-0.14, 0.76, 0], [-0.31, 0.44, 0.02], [-0.11, 0.42, 0.33]], Bone.TORSO, Mat.ROBE, [-0.6, 0.6, 0.5]),
    shard([[-0.23, 0.29, 0.18], [0.27, 0.29, 0.18], [0.27, 0.26, 0.42]], Bone.ROOT, Mat.BAMBOO, [0, 1, 0.1]), shard([[-0.23, 0.29, 0.18], [0.27, 0.26, 0.42], [-0.23, 0.26, 0.42]], Bone.ROOT, Mat.BAMBOO, [0, 1, 0.1])])
}

export const scribe = (): FigureDef => ({ kind: 'scribe', lods: 4, parts: lifted(plain(), LIFT), raws: [], far, radius: 1.3 })
