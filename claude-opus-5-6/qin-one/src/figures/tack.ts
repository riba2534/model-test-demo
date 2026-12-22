/** 马具：障泥、软鞍、肚带、攀胸、鞦、络头与铜镳、缰绳。带子贴着皮面直接出面，有宽有厚 */
import { HEAD, horseBone, skin } from './horse.ts'
import { emptyRaw, faced, join, mirrored, rigid, type BoneFn, type Part, type Raw } from './part.ts'
import { Clay, clamp, lerp, ring, smax, smooth, tube, type F3, type V3 } from './sdf.ts'
import { studs } from './tailor.ts'
import { Bone, Mat } from './types.ts'

/** 皮面之外 lo 到 hi 的薄层 */
const layer = (lo: number, hi: F3): F3 => (x, y, z) => { const d = skin(x, y, z); return Math.max(d - hi(x, y, z), lo - d) }
/** 两个约束的圆角相交 */
const within = (f: F3, limit: F3, k: number): F3 => (x, y, z) => smax(f(x, y, z), limit(x, y, z), k)
/** 着色器据此通道区分马具与马身 */
const TACK = 0.4

const SADDLE = { z0: -0.255, z1: 0.205, y: 1.09 }
/** 软鞍：前后与四角隆起，面上有行缝，绗缝之间鼓起 */
const pad: F3 = (_x, y, z) => {
  const t = (z - SADDLE.z0) / (SADDLE.z1 - SADDLE.z0), end = Math.exp(-(((t - 0.07) / 0.1) ** 2)) + Math.exp(-(((t - 0.93) / 0.1) ** 2)), mid = smooth(0.1, 0.2, t) * smooth(0.9, 0.8, t)
  const u = ((z + 0.6) / 0.046) % 1, v = clamp((y - 1.1) / 0.115, 0, 1.6), w = v % 1
  return 0.029 + 0.026 * end * smooth(1.05, 1.2, y) + mid * 0.0062 * Math.sqrt(Math.max(4 * u * (1 - u), 0)) * Math.sqrt(Math.max(4 * w * (1 - w), 0.05))
}
const felt: F3 = (_x, y, z) => 0.0125 + 0.0045 * Math.sin(z * 38 + y * 9 + 1.3 * Math.sin(y * 14)) * smooth(1.1, 0.93, y)

export function tackParts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p)
  // 障泥：下缘圆角，镶边
  const hem: F3 = (_x, y, z) => { const u = Math.max(Math.abs(z + 0.025) - 0.215, 0), v = Math.max(1.0 - y, 0); return Math.hypot(u, v) - 0.075 }
  add({ name: 'blanket', mat: Mat.ROBE, f: within(layer(-0.02, felt), hem, 0.004), box: [-0.33, 0.9, -0.33, 0.33, 1.45, 0.28], h: 0.011, tris: [190, 34, 0], fine: { h: 0.008, tris: 700 }, bone: horseBone, margin: 0.004, eps: 0.0022, weight: (x, y, z) => Math.abs(hem(x, y, z) + 0.024) < 0.016 ? 6 : 1, paint: (x, y, z, p) => { p[2] = 0.5 + (hem(x, y, z) + 0.024) * 14 } })
  const lip: F3 = (_x, y, z) => { const u = Math.max(Math.abs(z - (SADDLE.z0 + SADDLE.z1) / 2) - 0.17, 0), v = Math.max(SADDLE.y + 0.06 - y, 0); return Math.hypot(u, v) - 0.06 }
  add({ name: 'saddle', mat: Mat.HORSE, f: within(layer(-0.01, pad), lip, 0.012), box: [-0.34, 1.05, -0.3, 0.34, 1.52, 0.26], h: 0.0095, tris: [230, 26, 0], fine: { h: 0.0068, tris: 1000 }, bone: horseBone, margin: 0.004, eps: 0.002, paint: (x, y, z, p) => { p[0] = 0.5 + lip(x, y, z) * 4; p[1] = TACK; p[2] = 0.6 } })
  // 障泥与鞍在中景合为一块
  add({ name: 'blanket2', mat: Mat.ROBE, f: within(layer(-0.02, () => 0.03), hem, 0.005), box: [-0.33, 0.9, -0.33, 0.33, 1.45, 0.28], h: 0.022, tris: [0, 0, 12], bone: horseBone, solid: false })
  // 铜镳与环
  const R = ringAt(), bit = new Clay().add(ring(R, 0.0155, 0.0034, [0, 0, 90]), 0.002)
  const a = HEAD.out([0.061, -0.428, -0.092]), b = HEAD.out([0.0625, -0.5, -0.012]), m1 = HEAD.out([0.063, -0.452, -0.068]), m2 = HEAD.out([0.063, -0.482, -0.036])
  bit.add(tube([[a[0], a[1] + 0.008, a[2] - 0.004], m1, m2, [b[0], b[1] - 0.004, b[2] + 0.009]], [0.0052, 0.0046, 0.0046, 0.0054]), 0.003)
  add({ name: 'bit', mat: Mat.BRONZE, f: bit.build(), box: bit.box, h: 0.0036, tris: [40, 0, 0], fine: { h: 0.0021, tris: 240 }, bone: rigid(Bone.NECK), pair: true, solid: false })
  // 肚带与攀胸的铜扣
  const K = taut(BREAST, 54).find(p => p[0] > 0 && p[2] < 0.37)!, bk = new Clay().add(ring(on([0.3, 0.885, 0.136], 0.008), 0.026, 0.0034, [0, 0, 70], 0.75, 1), 0.002).add(ring([K[0] + 0.006, K[1], K[2]], 0.02, 0.0032, [0, 0, 84], 1, 0.75), 0.002)
  add({ name: 'buckle', mat: Mat.BRONZE, f: bk.build(), box: bk.box, h: 0.0036, tris: [40, 0, 0], fine: { h: 0.0024, tris: 180 }, bone: horseBone, pair: true, solid: false })
  return list
}

const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const E = 0.004
const normal = (p: V3): V3 => unit([skin(p[0] + E, p[1], p[2]) - skin(p[0] - E, p[1], p[2]), skin(p[0], p[1] + E, p[2]) - skin(p[0], p[1] - E, p[2]), skin(p[0], p[1], p[2] + E) - skin(p[0], p[1], p[2] - E)])
/** 沿法向落到皮面外 out 处 */
function land(p: V3, out: number): V3 { let q = p; for (let i = 0; i < 40; i++) { const d = skin(...q) - out; if (Math.abs(d) < 2e-4) break; const n = normal(q); q = [q[0] - n[0] * d * 0.8, q[1] - n[1] * d * 0.8, q[2] - n[2] * d * 0.8] } return q }
/** 自外侧沿 x 落到皮面，再外移 out */
function on(p: V3, out: number): V3 { let x = p[0]; for (let i = 0; i < 50; i++) { const d = skin(x, p[1], p[2]) - out; x -= d * 0.8; if (Math.abs(d) < 1e-4) break } return [x, p[1], p[2]] }
const onHead = (q: V3, out: number): V3 => { const p = HEAD.out(q); return on([0.2, p[1], p[2]], out) }
const ringAt = (): V3 => onHead([0, -0.466, -0.052], 0.008)

interface Strap { path: (t: number) => V3; w: number; thick: number; bone: BoneFn; /** 各级的分段数：特写、0、1 */ n: readonly [number, number, number]; pair?: boolean; /** 离皮面的高度 */ lift?: (p: V3) => number }
/** 带子的中线：先贴皮，再绷紧，跨过凹处而不陷进去 */
function taut(s: Strap, n: number, up = 0): V3[] {
  const lift = (p: V3) => (s.lift?.(p) ?? 0) + up
  let C = Array.from({ length: n + 1 }, (_, i) => { const p = land(s.path(i / n), 0); return land(p, lift(p)) })
  for (let k = 0; k < Math.max(2, n * n / 90); k++) C = C.map((p, i) => i && i < n ? rise([0, 1, 2].map(c => p[c]! * 0.5 + (C[i - 1]![c]! + C[i + 1]![c]!) * 0.25) as unknown as V3, lift(p)) : p)
  return C
}
const rise = (p: V3, h: number): V3 => skin(...p) < h ? land(p, h) : p
/** 一条贴身的带子：面、两缘与倒棱各自出面，棱角分明 */
function strap(s: Strap, lod: number): Raw | null {
  const n = s.n[lod + 1]!; if (!n) return null
  // 低精度级分段少，抬高一点，免得弦线陷进马身
  const r = emptyRaw(), rig: [number, number, number] = [0, 0, 0], up = lod < 0 ? 0 : lod ? 0.008 : 0.0035
  // 截面：[横向位置, 高度, 法线的横向分量, 遮蔽]，每两点一面
  const T = s.thick, sec: [number, number, number, number][][] = lod < 0 ? [[[-0.5, -0.002, -1, 120], [-0.5, T * 0.7, -1, 190]], [[-0.5, T * 0.7, -0.75, 200], [-0.42, T, -0.15, 235], [0.42, T, 0.15, 235], [0.5, T * 0.7, 0.75, 200]], [[0.5, T * 0.7, 1, 190], [0.5, -0.002, 1, 120]]]
    : lod === 0 ? [[[-0.5, -0.006, -1, 120], [-0.5, T, -0.8, 200]], [[-0.5, T, -0.35, 230], [0.5, T, 0.35, 230]], [[0.5, T, 0.8, 200], [0.5, -0.006, 1, 120]]] : [[[-0.5, T, -0.3, 230], [0.5, T, 0.3, 230]]]
  const C = taut(s, n, up), row = sec.reduce((k, f) => k + f.length, 0)
  const Ns = C.map(normal), soft = Ns.map((v, i) => unit([0, 1, 2].map(c => v[c]! * 2 + Ns[Math.max(i - 1, 0)]![c]! + Ns[Math.min(i + 1, n)]![c]!) as unknown as V3))
  C.forEach((p, i) => {
    const N = soft[i]!, a = C[Math.max(i - 1, 0)]!, b = C[Math.min(i + 1, n)]!, B = unit(cross(unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), N))
    s.bone(p[0], p[1], p[2], rig)
    for (const f of sec) for (const [u, h, m, ao] of f) {
      const e = rise([p[0] + B[0] * u * s.w, p[1] + B[1] * u * s.w, p[2] + B[2] * u * s.w], (s.lift?.(p) ?? 0) + up - 0.001), q: V3 = [e[0] + N[0] * h, e[1] + N[1] * h, e[2] + N[2] * h], M = unit([N[0] * (1 - Math.abs(m) * 0.8) + B[0] * m, N[1] * (1 - Math.abs(m) * 0.8) + B[1] * m, N[2] * (1 - Math.abs(m) * 0.8) + B[2] * m])
      r.pos.push(...q); r.nor.push(...M); r.rig.push(rig[0], rig[1], Math.round(rig[2] * 255), Mat.HORSE); r.paint.push(ao, Math.round((u + 0.5) * 255), Math.round(TACK * 255), 0)
    }
    if (i < n) { let o = i * row; for (const f of sec) { for (let c = 0; c < f.length - 1; c++) { const v = o + c; r.idx.push(v, v + 1, v + row + 1, v, v + row + 1, v + row) } o += f.length } }
  })
  const q = faced(r)
  return s.pair ? mirrored(q) : q
}
const arc = (a: number, b: number, f: (a: number) => V3) => (t: number): V3 => f((a + (b - a) * t) * Math.PI / 180)
const neck = rigid(Bone.NECK)
const inHead = (f: (t: number) => V3) => (t: number): V3 => HEAD.out(f(t))
const cheekZ = (y: number) => -0.052 - 0.01 * smooth(-0.1, -0.2, y)
/** 攀胸：自鞍前压过障泥，绕胸前 */
const BREAST: Strap = { path: arc(-106, 106, a => { const z = 0.33 + 0.5 * Math.cos(a); return [0.36 * Math.sin(a), 1.12 - (z - 0.2) * 0.16, z] }), w: 0.031, thick: 0.0055, bone: horseBone, n: [54, 15, 6], lift: p => 0.0165 * smooth(0.31, 0.275, p[2]) }
const STRAPS: Strap[] = [
  // 肚带，绕过腹底
  { path: arc(-118, 118, a => { const y = 1.0 - 0.36 * Math.cos(a); return [0.36 * Math.sin(a), y, 0.13 + (1 - y) * 0.05] }), w: 0.044, thick: 0.006, bone: horseBone, n: [44, 14, 0] },
  BREAST,
  // 尻带
  { path: arc(-117, 117, a => { const z = -0.42 - 0.48 * Math.cos(a); return [0.36 * Math.sin(a), 1.11 - (z + 0.4) * 0.12, z] }), w: 0.024, thick: 0.005, bone: horseBone, n: [50, 14, 6], lift: p => 0.0165 * smooth(-0.355, -0.32, p[2]) },
  // 鞦：自鞍后沿背脊到尾根，两侧垂带连到尻带
  { path: t => { const z = lerp(-0.22, -0.735, t); return [0.03 + smooth(-0.76, -0.4, z) * 0.095, 1.5, z] }, w: 0.02, thick: 0.005, bone: horseBone, n: [20, 6, 0], pair: true },
  { path: t => { const y = lerp(1.35, 1.112, t); return [0.36, y, -0.52 + (y - 1.3) * 0.12] }, w: 0.017, thick: 0.0045, bone: horseBone, n: [12, 4, 0], pair: true },
  // 络头：颊带连项带、额带、鼻带、咽带
  { path: inHead(t => { const s = Math.abs(t - 0.5) * 2, e = clamp((s - 0.24) / 0.76, 0, 1), y = lerp(-0.075, -0.452, e), g = t < 0.5 ? -1 : 1, a = Math.min(s / 0.24, 1) * Math.PI / 2; return s < 0.24 ? [g * 0.13 * Math.sin(a), -0.075 + 0.16 * Math.cos(a), -0.052] : [g * 0.13, y, cheekZ(y)] }), w: 0.0155, thick: 0.0034, bone: neck, n: [52, 14, 6] },
  { path: inHead(arc(-96, 96, a => { const z = -0.045 + 0.16 * Math.cos(a); return [0.16 * Math.sin(a), -0.082 - 0.1 * (z - 0.02), z] })), w: 0.0155, thick: 0.0036, bone: neck, n: [22, 8, 0], lift: () => 0.0006 },
  { path: inHead(arc(-180, 180, a => { const z = -0.03 + 0.14 * Math.cos(a); return [0.13 * Math.sin(a), -0.385 + 0.22 * z, z] })), w: 0.017, thick: 0.0038, bone: neck, n: [34, 12, 6], lift: () => 0.0008 },
  { path: inHead(arc(-90, 90, a => { const b = 0.24 * Math.cos(a); return [0.13 * Math.sin(a), -0.05 - b * 0.655, -0.057 - b * 0.757] })), w: 0.011, thick: 0.0032, bone: neck, n: [22, 8, 0], lift: () => 0.0004 },
]
export const straps = (lod: number): Raw | null => lod > 1 ? null : join(STRAPS.map(s => strap(s, lod)))

/** 节约（带子交叉处的铜泡）、缨饰 */
export function trimmings(lod: number): Raw | null {
  if (lod > 1) return null
  const boss = (p: V3, r: number) => ({ p, n: normal(p), r }), r: Raw[] = []
  if (lod <= 0) {
    r.push(studs([boss(onHead([0, -0.082, -0.052], 0.004), 0.0125), boss(onHead([0, -0.397, -0.062], 0.004), 0.0115)], Mat.BRONZE, [Bone.NECK, Bone.NECK, 0], lod < 0 ? 12 : 6))
    r.push(studs([boss(on([0.3, 1.116, -0.52], 0.0055), 0.0145)], Mat.BRONZE, [Bone.HORSE, Bone.HORSE, 0], lod < 0 ? 12 : 6))
  }
  // 攀胸正中与两侧的红缨：一股股合拢的丝线
  const tassel = (p: V3, len: number, k: number) => {
    const n = normal(p), q = emptyRaw(), sides = lod < 0 ? 14 : lod === 0 ? 4 : 2, prof: [number, number][] = lod > 0 ? [[0, 0.4], [0.5, 1], [1, 0.8]] : [[0, 0.4], [0.1, 0.62], [0.17, 0.4], [0.24, 0.62], [0.5, 0.86], [0.8, 0.95], [1, 0.75]], last = prof.length - 1
    prof.forEach(([t, w], j) => { for (let i = 0; i <= sides; i++) {
      const a = (i / sides - 0.5) * Math.PI * 1.3, c = Math.cos(a), s = Math.sin(a), side: V3 = [n[2], 0, -n[0]], R = 0.015 * w * k * (1 - (t > 0.2 && i % 2 ? 0.2 : 0))
      q.pos.push(p[0] + n[0] * (0.004 + c * R) + side[0] * s * R, p[1] - len * t - (j === last ? 0.012 * (Math.abs(Math.sin(i * 2.7 + k * 9)) - 0.5) : 0), p[2] + n[2] * (0.004 + c * R) + side[2] * s * R); q.nor.push(n[0] * c + side[0] * s, 0.1, n[2] * c + side[2] * s)
      const o: [number, number, number] = [0, 0, 0]; horseBone(p[0], p[1], p[2], o); q.rig.push(o[0], o[1], Math.round(o[2] * 255), Mat.CORD); q.paint.push(t > 0.2 && i % 2 ? 110 : 160 + 80 * t, 0, 0, 0)
      if (j < last && i < sides) { const u = j * (sides + 1) + i, v = u + sides + 1; q.idx.push(u, u + 1, v + 1, u, v + 1, v) }
    } })
    return faced(q)
  }
  const side = join([...r, tassel((p => [p[0] + 0.004, p[1] - 0.012, p[2]] as V3)(taut(BREAST, 54).find(p => p[0] > 0 && p[2] < 0.5)!), 0.09, 1)])
  return join([tassel(land([0, 1.05, 0.9], 0.007), 0.115, 1.2), mirrored(side)])
}

/** 缰绳：扁平的革条，自镳环到拳心。静止形状避开颈侧，动作由着色器在两端之间插出 */
export function reins(lod: number, hand: V3): Raw | null {
  if (lod > 1) return null
  const n = lod < 0 ? 16 : lod === 0 ? 7 : 3, a = ringAt(), r = emptyRaw(), W = lod < 0 ? 0.0075 : 0.008, T = 0.0015
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = lerp(a[1], hand[1], t), z = lerp(a[2], hand[2], t)
    let x = lerp(a[0] + 0.004, hand[0], t)
    for (let k = 0; k < 20; k++) { const d = skin(x, y - 0.05 * Math.sin(Math.PI * t), z); if (d > 0.014) break; x += 0.014 - d }
    // 四面各自出面
    for (const [u, v, nx, ny] of [[1, 1, 1, 0], [1, -1, 1, 0], [1, -1, 0, -1], [-1, -1, 0, -1], [-1, -1, -1, 0], [-1, 1, -1, 0], [-1, 1, 0, 1], [1, 1, 0, 1]] as const) { r.pos.push(x + u * T, y + v * W * 0.94, z + v * W * 0.35); r.nor.push(nx, ny * 0.94, ny * 0.35); r.rig.push(Bone.NECK, Bone.TORSO, Math.round(255 * t), Mat.HORSE); r.paint.push(230, nx ? (v > 0 ? 255 : 0) : 128, Math.round(TACK * 255), 0) }
    if (i < n) for (let c = 0; c < 8; c += 2) { const p = i * 8 + c; r.idx.push(p, p + 1, p + 9, p, p + 9, p + 8) }
  }
  return mirrored(faced(r))
}
