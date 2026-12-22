/** 秦军轻骑：蒙古马与骑手合为一个网格。骑手短甲、皮弁、窄袖袍、合裆裤、短靴，佩剑，背负令旗；无镫，两腿夹住马腹 */
import { head } from './heads.ts'
import { earTips, horseParts, skin } from './horse.ts'
import { fist, hairline, HEAD_Y, limbBone, onHead, plainHead, scalp } from './human.ts'
import { cuirassPlates } from './lamellar.ts'
import { hair } from './mane.ts'
import { emptyRaw, faced, join, lifted, mirrored, rigid, rod, shard, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { box, cap, Clay, clamp, ell, fn, lerp, loft, smooth, tube, type Box, type F3, type V3 } from './sdf.ts'
import { chest, cloth, farHead, lapel, torsoBone } from './soldier.ts'
import { reins, straps, tackParts, trimmings } from './tack.ts'
import { Bone, Mat } from './types.ts'

/** 骑手相对步卒站姿的位移 */
const SEAT: V3 = [0, 0.56, -0.03]
const ARM = { S: [0.17, 1.408, -0.005] as V3, E: [0.252, 1.16, 0.02] as V3, H: [0.088, 1.03, 0.262] as V3 }
/** 髋、膝、踝：大腿斜向前下，小腿自然垂在马腹两侧 */
const LEG = { hip: [0.105, 0.9, 0.0] as V3, knee: [0.288, 0.628, 0.235] as V3, ankle: [0.268, 0.228, 0.115] as V3 }

const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }, cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
/** 布褶的截面：脊圆谷窄 */
const crease = (p: number) => Math.sqrt(Math.abs(Math.sin(p)) + 0.015) - 0.64

/** 梯度噪声，约 -1 到 1 */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz)
  const g = (a: number, b: number, c: number) => { const h = hash(i + a + (k + c) * 7.31, j + b + (k + c) * 3.17) * 6.2832, m = hash(j + b + 5.3, i + a - (k + c) * 1.9) * 2 - 1, q = Math.sqrt(1 - m * m); return (fx - a) * q * Math.cos(h) + (fy - b) * q * Math.sin(h) + (fz - c) * m }
  return 1.7 * lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w)
}
/** 布褶的脊：窄而圆，会分叉、会消失 */
const ridge = (x: number, y: number, z: number) => { const n = Math.abs(noise(x, y, z)); return 1 / (1 + 34 * n * n) }
/** 衣袖、裤管的褶：沿肢体斜绕的长脊；关节内侧挤成一叠横褶，外侧绷平。返回应减去的高度 */
function limbFolds(A: V3, B: V3, C: V3, o: { gap: number; h: number; pile: number; seed: number }): F3 {
  const u = unit(sub3(B, A)), v = unit(sub3(C, B)), mid: V3 = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2, (A[2] + C[2]) / 2], inner = sub3(mid, B)
  const frame = (d: V3) => { const k = dot3(inner, d), n = unit([inner[0] - d[0] * k, inner[1] - d[1] * k, inner[2] - d[2] * k]); return { d, n, m: cross3(d, n) } }, F = frame(u), G = frame(v)
  return (x, y, z) => {
    const p: V3 = [x - B[0], y - B[1], z - B[2]], a = dot3(p, u), b = dot3(p, v), s = smooth(-0.03, 0.03, a + b)
    const pa = Math.atan2(dot3(p, F.m), dot3(p, F.n)), phi = wrap(pa + wrap(Math.atan2(dot3(p, G.m), dot3(p, G.n)) - pa) * s), t = Math.min(a, 0) * (1 - s) + Math.max(b, 0) * s, w = Math.abs(phi), c = Math.cos(phi), q = Math.sin(phi)
    const near = Math.exp(-((t / 0.07) ** 2)), flat = near * smooth(1.5, 2.7, w)
    const slant = (t + 0.022 * Math.sin(phi + o.seed) + 0.012 * Math.sin(phi * 2 - o.seed)) / o.gap
    return o.h * smooth(-0.27, -0.17, t) * (1 - 0.85 * flat) * (1 - 0.6 * near) * (ridge(slant, c * 0.75 + o.seed, q * 0.75) + 0.45 * ridge(slant * 1.7 + 4, c * 1.2, q * 1.2 + o.seed) - 0.45)
      + o.pile * near * smooth(2.6, 0.7, w) * crease(Math.PI * (t + 0.007 * Math.sin(phi * 2.3 + 1)) / (0.027 * (1 + 0.5 * w)))
  }
}

const MAIL: [number, number, number, number][] = [
  [0.86, 0.196, 0.158, 0.004], [0.93, 0.189, 0.15, 0.004], [0.98, 0.18, 0.14, 0.004], [1.03, 0.174, 0.132, 0.004], [1.12, 0.181, 0.134, 0.004],
  [1.24, 0.194, 0.14, 0.004], [1.33, 0.192, 0.134, 0], [1.4, 0.176, 0.116, -0.006], [1.445, 0.142, 0.094, -0.012], [1.485, 0.095, 0.07, -0.016],
]
const HIPS = [[0.8, 0.165, 0.15, -0.02], [0.9, 0.172, 0.14, -0.004], [0.97, 0.166, 0.13, 0.004], [1.03, 0.158, 0.118, 0.004]] as const
/** 髋与大腿的底形，袍与甲裙都依它起伏 */
const lap = new Clay().add(loft(HIPS, 0.03)).add(cap(LEG.hip, LEG.knee, 0.1, 0.08), 0.06, true).add(ell([0.075, 0.845, -0.085], [0.1, 0.065, 0.08]), 0.05, true)
/** 短甲的外形，下缘搭在大腿上。d 为外扩量，lame 为真时带分排的起伏 */
function mail(d0 = 0, lame = true): Clay {
  const step = (y: number) => { if (!lame) return 0; const t = y > 1.02 ? (y - 1.02) / 0.058 : (1.02 - y) / 0.052; return 0.0066 * (1 - (t - Math.floor(t))) }
  const thigh = lap.build(), c = new Clay().add(loft(MAIL.map(([y, a, b, z]) => [y, a + d0, b + d0, z] as const), 0.006, step))
  return c.shape((x, y, z, d) => {
    // 胸廓的起伏；坐姿时腹前的甲略向外拱
    d -= 0.006 * Math.exp(-(((Math.abs(x) - 0.075) / 0.06) ** 2) - ((y - 1.29) / 0.09) ** 2) * (z > 0 ? 1 : 0.8) + 0.006 * smooth(0.99, 0.9, y) * smooth(0, 0.1, z)
    if (y > 1) return d
    const over = Math.max(thigh(x, y, z) - 0.009 - d0 - step(y), d - 0.05), k = 0.035, h = Math.max(k - Math.abs(d - over), 0)
    return lerp(d, Math.min(d, over) - h * h / (4 * k), smooth(0.995, 0.96, y))
  })
}
const HEM = 0.916
/** 领口、袖笼与下缘的开口 */
const cut = (c: Clay): Clay => c.sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006).sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012).sub(ell([0.262, 1.385, -0.012], [0.098, 0.1, 0.098]), 0.008, true).shape((_x, y, _z, d) => Math.max(d, HEM - y))
/** 步卒的身甲在腰线以下有五排活动片，骑手只留上面两排 */
function short(r: Raw): Raw {
  const n = r.pos.length / 3, keep = new Uint8Array(n), loose = (i: number) => r.rig[i * 4 + 3] === Mat.PLATE && r.paint[i * 4 + 3]! > 84
  let total = 0, seen = 0, on = true
  for (let i = 0; i < n; i++) if (loose(i)) total++
  // 顶点依排序给出，甲钉与甲带跟在所属的甲片之后；包边只留领口与袖笼
  for (let i = 0; i < n; i++) { if (loose(i)) on = seen++ < total * 0.4; else if (r.rig[i * 4 + 3] === Mat.LEATHER) on = r.pos[i * 3 + 1]! > 1.2; keep[i] = on ? 1 : 0 }
  const o = emptyRaw(), to = new Int32Array(n)
  for (let i = 0; i < n; i++) if (keep[i]) { to[i] = o.pos.length / 3; for (let e = 0; e < 3; e++) { o.pos.push(r.pos[i * 3 + e]!); o.nor.push(r.nor[i * 3 + e]!) } for (let e = 0; e < 4; e++) { o.rig.push(r.rig[i * 4 + e]!); o.paint.push(r.paint[i * 4 + e]!) } }
  for (const v of r.idx) if (keep[v]) o.idx.push(to[v]!)
  return o
}
/** 随骑手抬到马背上 */
const seated = (r: Raw): Raw => { for (let i = 0; i < r.pos.length; i++) r.pos[i]! += SEAT[i % 3]!; return r }

/** 窄袖：肘弯处的堆褶、上臂与前臂的斜褶、袖口微敞 */
function sleeve(): { clay: Clay; cuff: V3; dir: V3 } {
  const { S, E, H } = ARM, l = Math.hypot(...sub3(H, E)), u = unit(sub3(H, E)), q = l - 0.07, w: V3 = [E[0] + u[0] * q, E[1] + u[1] * q, E[2] + u[2] * q], w0: V3 = [E[0] + u[0] * (q - 0.05), E[1] + u[1] * (q - 0.05), E[2] + u[2] * (q - 0.05)]
  const c = new Clay().add(cap([S[0] - 0.004, S[1] - 0.012, S[2]], E, 0.051, 0.048)).add(cap([S[0] - 0.09, S[1] + 0.024, S[2] - 0.006], [S[0] - 0.03, S[1] + 0.002, S[2]], 0.036, 0.046), 0.05).add(cap(E, w0, 0.05, 0.036), 0.03).add(cap(w0, w, 0.036, 0.04), 0.02)
  // 上臂后侧与前臂下侧的垂余
  c.add(cap([0.21, 1.25, -0.022], [0.258, 1.13, 0.02], 0.032, 0.036), 0.05).add(cap([0.238, 1.116, 0.05], [0.17, 1.056, 0.15], 0.026, 0.024), 0.04)
  const fold = limbFolds(S, E, H, { gap: 0.062, h: 0.0135, pile: 0.011, seed: 1.7 })
  c.shape((x, y, z, d) => d - fold(x, y, z) - 0.0022 * Math.sin(x * 61 + y * 37) * Math.sin(z * 53 - y * 29))
  c.shape((x, y, z, d) => Math.max(d, (x - w[0]) * u[0] + (y - w[1]) * u[1] + (z - w[2]) * u[2]))
  c.sub(cap([w[0] + u[0] * 0.014, w[1] + u[1] * 0.014, w[2] + u[2] * 0.014], [w[0] + u[0] * 0.05, w[1] + u[1] * 0.05, w[2] + u[2] * 0.05], 0.031), 0.004)
  return { clay: c, cuff: w, dir: u }
}

/** 袍下摆：裹住大腿，余幅搭在鞍侧，褶自胯间向外放射，下缘随褶起伏 */
function robe(): { f: F3; hem: F3 } {
  const { hip, knee } = LEG, d = sub3(knee, hip), len = Math.hypot(...d), u = unit(d), side = unit(cross3(u, [0, 1, 0])), top = cross3(side, u)
  const at = (x: number, y: number, z: number) => { const p: V3 = [Math.abs(x) - hip[0], y - hip[1], z - hip[2]], t = dot3(p, u) / len, a = dot3(p, top), b = dot3(p, side); return { t, a, b, r: Math.hypot(a, b), phi: Math.atan2(-b, a) } }
  // 纵褶：[绕大腿的角度（0 为腿面，正为外侧）, 沿腿的偏转, 半宽, 高, 起点]
  const RIDGES = [[-1.25, 0.2, 0.17, 0.011, 0.1], [-0.72, 0.35, 0.13, 0.008, 0.3], [0.5, -0.25, 0.12, 0.007, 0.42], [0.95, 0.3, 0.15, 0.011, 0.25], [1.42, 0.45, 0.16, 0.014, 0.1], [1.9, 0.35, 0.17, 0.016, 0.05], [2.4, 0.2, 0.18, 0.015, 0.1]] as const
  const pleat = (t: number, phi: number) => { let h = 0; for (const [f, k, w, e, t0] of RIDGES) { const g = wrap(phi - f - k * (t - 0.6)) / w; h += e * smooth(t0, t0 + 0.4, t) * (1 / (1 + g * g * (g > 0 ? 2.4 : 1.2)) - 0.14) } return h }
  const hem: F3 = (x, y, z) => { const q = at(x, y, z); return (q.t - 0.93 - 0.03 * Math.sin(q.phi * 2.2 + 0.7) - 2.6 * pleat(1, q.phi)) * len }
  // 搭在鞍外的余幅：离马身一定距离的薄层
  const drape: F3 = (x, y, z) => {
    const e = skin(x, y + SEAT[1], z + SEAT[2]), q = at(x, y, z), a = Math.atan2(0.97 - y, z + 0.16)
    return Math.max(Math.abs(e - 0.054 - 0.011 * crease(a * 8 + 0.6 * Math.sin(y * 23)) * smooth(0.06, 0.13, q.r)) - 0.005, q.r - 0.15 - 0.014 * Math.sin(a * 13), 0.05 - Math.abs(x), q.b)
  }
  const c = new Clay().add(lap.prim).add(fn(drape, [-0.42, 0.5, -0.3, 0.42, 0.98, 0.42]), 0.03)
  c.shape((x, y, z, e) => {
    const q = at(x, y, z), b = Math.sin(Math.abs(x) * 19 + y * 13)
    // 胯前坐出的横褶，腿面绷平，两侧纵褶
    const lay = 0.0085 * smooth(0.98, 0.9, y) * (ridge(q.phi * 1.7 + 0.8 * q.t + 0.25 * b, q.t * 1.3 + 2, 3.7) + 0.5 * ridge(q.phi * 3.1 - q.t, q.t * 2.2, 9.1) - 0.4)
    return e - lay - pleat(q.t, q.phi) - 0.009 * Math.exp(-(((q.t - 0.1) / 0.17) ** 2)) * smooth(-0.02, 0.08, z) * crease(q.t * len * 105 + q.phi * 0.9 + b * 0.5) - 0.0016 * Math.sin(x * 47 + z * 31) * Math.sin(y * 53)
  })
  c.shape((x, y, z, e) => Math.max(e, hem(x, y, z)))
  return { f: c.build(), hem }
}

const GUISE = head(3)
function riderParts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), base: V3 = [0, HEAD_Y, 0]
  // 脸与眉须取自步卒的第四张脸；鼻梁高，根部用一条芯填实
  const solid = (f: F3, b: Box): F3 => new Clay().add(fn(f, b)).add(cap([0, -0.008, 0.081], [0, -0.037, 0.0865], 0.005, 0.006), 0.006).build()
  for (const p of GUISE.parts) {
    if (p.name === 'eye' || p.name === 'whiskers') add(p)
    if (p.name === 'face' || p.name === 'face1') add({ ...p, f: solid(p.f, p.box), ...(p.fine ? { fine: { ...p.fine, ...(p.fine.f ? { f: solid(p.fine.f, p.box) } : {}) } } : {}) })
  }
  add(plainHead({ tris: [0, 0, 20] }))
  // 落到脸皮上，再抬起 d
  const face = GUISE.parts[0]!.f, on = (d: number, ...p: V3): V3 => { for (let i = 0; i < 8; i++) { const e = 0.001, k = face(...p) - d, n = unit([face(p[0] + e, p[1], p[2]) - face(p[0] - e, p[1], p[2]), face(p[0], p[1] + e, p[2]) - face(p[0], p[1] - e, p[2]), face(p[0], p[1], p[2] + e) - face(p[0], p[1], p[2] - e)]); p = [p[0] - n[0] * k, p[1] - n[1] * k, p[2] - n[2] * k] } return p }
  // 皮弁：贴头的圆帽，前低后高，缘口一道厚边，两侧垂耳系于颏下。着色器按 paint 画朱色梅花点
  const line = hairline(0.062, 0.022, -0.082), cp = scalp(line, 0.0135).add(ell([0, 0.118, -0.036], [0.05, 0.024, 0.055]), 0.04)
  const rim: F3 = (x, y, z) => y - line(Math.atan2(Math.abs(x), z + 0.005))
  cp.shape((x, y, z, d) => d - 0.0042 * smooth(0.0165, 0.0135, rim(x, y, z)) - 0.0022 * smooth(0.004, 0.002, Math.abs(x)) * smooth(0.03, 0.05, y))
  const wc = new Clay().add(cp.prim).add(tube([on(0.004, 0.082, 0.026, 0.018), on(0.0035, 0.08, -0.004, 0.024), on(0.003, 0.08, -0.034, 0.028)], [0.0125, 0.0095, 0.005]), 0.008, true)
  add({ name: 'cap', mat: Mat.HORSE, f: wc.build(), box: wc.box, h: 0.0055, tris: [320, 44, 12], fine: { h: 0.0023, tris: 3000 }, at: base, bone: onHead, margin: 0.003, eps: 0.0016, weight: (x, y, z) => Math.abs(rim(x, y, z) - 0.008) < 0.013 ? 4 : 1, paint: (x, y, z, p) => { p[0] = clamp(rim(x, y, z) * 25, 0, 1); p[1] = 0.4; p[2] = 0.4 } })
  const st = new Clay().add(tube([on(0.0035, 0.08, -0.03, 0.028), on(0.0028, 0.075, -0.052, 0.029), on(0.0028, 0.064, -0.074, 0.031), on(0.0028, 0.045, -0.098, 0.038), on(0.003, 0.022, -0.115, 0.046), [0, -0.122, 0.05]], 0.0032), 0.002, true).add(ell([0, -0.125, 0.052], [0.0085, 0.006, 0.006]), 0.003).add(ell([0.013, -0.127, 0.053], [0.009, 0.0042, 0.0035], [0, 0, -20]), 0.002, true).add(tube([[0.003, -0.129, 0.054], [0.007, -0.146, 0.06]], [0.0032, 0.0026]), 0.002, true)
  add({ name: 'strap', mat: Mat.LEATHER, f: st.build(), box: st.box, h: 0.003, tris: [110, 0, 0], fine: { h: 0.002, tris: 700 }, at: base, bone: onHead, margin: 0.002 })
  // 短甲：近处逐片，远处为带凹凸的整壳；片隙里透出皮衬，下缘包一道皮边
  const cu = cut(mail()), lined = cut(mail(-0.004, false)), body = mail(0, false).build(), wide: Box = [-0.27, 0.9, -0.21, 0.27, 1.5, 0.25]
  add({ name: 'liner', mat: Mat.LEATHER, f: lined.build(), box: wide, h: 0.01, tris: [360, 0, 0], fine: { h: 0.0085, tris: 900 }, bone: torsoBone, solid: false, margin: 1 })
  add({ name: 'plates', mat: Mat.PLATE, f: cu.build(), box: wide, h: 1, tris: [], bone: torsoBone, raw: lod => lod > 0 ? null : short(cuirassPlates(body, torsoBone, lod < 0)) })
  add({ name: 'hem', mat: Mat.LEATHER, f: (x, y, z) => Math.hypot(body(x, y, z) - 0.004, y - HEM) - 0.0055, box: wide, h: 0.0065, tris: [240, 0, 0], fine: { h: 0.004, tris: 900 }, bone: torsoBone, solid: false, margin: 0.02 })
  add({ name: 'shell', mat: Mat.ARMOR, f: cu.build(), box: wide, h: 0.0085, tris: [0, 80, 0], fine: { h: 1, tris: 0 }, bone: torsoBone, solid: false, margin: 1, eps: 0.0026 })
  const c2 = new Clay().add(loft(MAIL.slice(1), 0.012))
  add({ name: 'cuirass2', mat: Mat.ARMOR, f: c2.build(), box: c2.box, h: 0.018, tris: [0, 0, 18], bone: torsoBone, solid: false })
  for (const [n, s, o] of [['lapelL', 1, 0.007], ['lapelR', -1, 0.0005]] as const) { const c = lapel(s, o); add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0052, tris: [100, 0, 0], bone: torsoBone, margin: 0.002, paint: (_x, _y, _z, p) => { p[2] = 1 } }) }
  const ch = chest()
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.009, tris: [50, 12, 0], bone: torsoBone, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  // 革带、带钩，左腰悬剑
  const bt = new Clay().add(loft([[1.002, 0.187, 0.145, 0.004], [1.042, 0.187, 0.1445, 0.004]], 0.004)).sub(loft([[0.98, 0.168, 0.126, 0.004], [1.07, 0.168, 0.126, 0.004]], 0))
  add({ name: 'belt', mat: Mat.LEATHER, f: bt.build(), box: bt.box, h: 0.0065, tris: [80, 0, 0], fine: { h: 0.005, tris: 200 }, bone: torsoBone, margin: 0.003 })
  const hk = new Clay().add(box([0.004, 1.022, 0.1535], [0.028, 0.008, 0.0045], 0.004)).add(ell([-0.026, 1.022, 0.157], [0.009, 0.0135, 0.007]), 0.006)
  add({ name: 'hook', mat: Mat.BRONZE, f: hk.build(), box: hk.box, h: 0.004, tris: [36, 0, 0], fine: { h: 0.0028, tris: 100 }, bone: torsoBone })
  const hilt: V3 = [0.208, 1.075, 0.12], tip: V3 = [0.335, 0.72, -0.44], at = (t: number): V3 => [hilt[0] + (tip[0] - hilt[0]) * t, hilt[1] + (tip[1] - hilt[1]) * t, hilt[2] + (tip[2] - hilt[2]) * t], flat: V3 = [0.95, 0.24, 0.05]
  // 剑悬在腰带上，只随上身转一部分
  const slung: BoneFn = (_x, _y, _z, o) => { o[0] = Bone.ROOT; o[1] = Bone.TORSO; o[2] = 0.35 }
  const sh = new Clay().add(cap(at(0.2), at(1), 0.0225, 0.0185, flat, 0.45)).add(cap([0.186, 1.02, 0.03], at(0.3), 0.008), 0.006)
  add({ name: 'scabbard', mat: Mat.LEATHER, f: sh.build(), box: sh.box, h: 0.007, tris: [44, 8, 0], fine: { h: 0.005, tris: 160 }, bone: slung, solid: false, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  const sw = new Clay().add(cap(at(0.02), at(0.165), 0.0115, 0.0105)).add(ell(at(0), [0.018, 0.012, 0.018])).add(cap(at(0.176), at(0.196), 0.027, 0.026, flat, 0.42)).add(cap(at(0.985), at(1.015), 0.0205, 0.0175, flat, 0.5))
  add({ name: 'sword', mat: Mat.BRONZE, f: sw.build(), box: sw.box, h: 0.0055, tris: [60, 0, 0], fine: { h: 0.0035, tris: 240 }, bone: slung, solid: false })
  // 臂与手
  const sl = sleeve(), arm = limbBone(ARM.S, ARM.E, ARM.H, Bone.TORSO, Bone.ARM_L, Bone.FORE_L)
  add({ name: 'sleeve', mat: Mat.ROBE, f: sl.clay.build(), box: sl.clay.box, h: 0.008, tris: [230, 32, 8], fine: { h: 0.0055, tris: 1300 }, bone: arm, pair: true, eps: 0.0028, ao: 2, paint: (x, y, z, p) => { p[2] = 0.5 + ((x - sl.cuff[0]) * sl.dir[0] + (y - sl.cuff[1]) * sl.dir[1] + (z - sl.cuff[2]) * sl.dir[2] + 0.018) * 6 } })
  const fi = fist(), wr = new Clay().add(cap([sl.cuff[0] - sl.dir[0] * 0.05, sl.cuff[1] - sl.dir[1] * 0.05, sl.cuff[2] - sl.dir[2] * 0.05], [sl.cuff[0] * 0.25 + ARM.H[0] * 0.75, sl.cuff[1] * 0.25 + ARM.H[1] * 0.75, sl.cuff[2] * 0.25 + ARM.H[2] * 0.75], 0.0265, 0.024))
  add({ name: 'fist', mat: Mat.SKIN, f: fi.build(), box: fi.box, h: 0.0034, tris: [140, 16, 0], fine: { h: 0.0034, tris: 230 }, at: ARM.H, bone: rigid(Bone.FORE_L), pair: true, margin: 0.004, eps: 0.0014 })
  add({ name: 'wrist', mat: Mat.SKIN, f: wr.build(), box: wr.box, h: 0.005, tris: [24, 6, 0], fine: { h: 0.005, tris: 60 }, bone: rigid(Bone.FORE_L), pair: true, margin: 0.006 })
  // 袍摆、裤、短靴
  const rb = robe()
  add({ name: 'robe', mat: Mat.ROBE, f: rb.f, box: [-0.42, 0.5, -0.26, 0.42, 1.06, 0.4], h: 0.0115, tris: [420, 60, 24], fine: { h: 0.0065, tris: 2500 }, bone: (x, y, _z, o) => { o[0] = Bone.TORSO; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R; o[2] = smooth(0.99, 0.86, y) }, margin: 0.012, eps: 0.0035, ao: 2, weight: (x, y, z) => Math.abs(rb.hem(x, y, z) + 0.02) < 0.014 ? 5 : 1, paint: (x, y, z, p) => { p[2] = 0.5 + (rb.hem(x, y, z) + 0.02) * 12 } })
  const { knee: K, ankle: A } = LEG, U: V3 = [0.2, 0.75, 0.1], tr = new Clay().add(cap([0.24, 0.7, 0.17], K, 0.068, 0.062)).add(cap(K, [A[0], A[1] + 0.12, A[2] + 0.03], 0.06, 0.045), 0.025).add(ell([0.288, 0.49, 0.16], [0.044, 0.1, 0.053], [16, 0, 0]), 0.03)
  const slack = limbFolds(U, K, A, { gap: 0.058, h: 0.0125, pile: 0.009, seed: 4.1 })
  tr.shape((x, y, z, d) => lerp(d - slack(x, y, z) + 0.02 * smooth(K[1] + 0.005, K[1] + 0.055, y), Math.max(d, 0) + 0.014, smooth(A[1] + 0.225, A[1] + 0.2, y - 0.16 * (z - A[2] - 0.05))))
  add({ name: 'legs', mat: Mat.TROUSER, f: tr.build(), box: tr.box, h: 0.0085, tris: [120, 18, 6], fine: { h: 0.006, tris: 680 }, bone: rigid(Bone.SHIN_L), pair: true, eps: 0.003, ao: 2 })
  // 革靴：靴筒到小腿中部，筒口外翻，踝前压出横褶
  const shaft: V3 = [A[0] + 0.004, A[1] + 0.2, A[2] + 0.052], bo = new Clay().add(cap(shaft, [A[0], A[1] + 0.05, A[2] + 0.008], 0.0545, 0.045)).add(cap([A[0], A[1] + 0.05, A[2] + 0.008], [A[0], A[1] - 0.02, A[2] - 0.004], 0.045, 0.042), 0.02)
  bo.add(ell([A[0] + 0.012, A[1] - 0.066, A[2] + 0.055], [0.037, 0.03, 0.1], [17, 8, 0]), 0.03).add(ell([A[0], A[1] - 0.052, A[2] - 0.022], [0.034, 0.036, 0.042]), 0.02).add(ell([A[0] + 0.014, A[1] - 0.09, A[2] + 0.13], [0.026, 0.017, 0.03], [17, 8, 0]), 0.02)
  bo.add(ell([A[0] + 0.013, A[1] - 0.086, A[2] + 0.05], [0.041, 0.0095, 0.106], [17, 8, 0]), 0.0035)
  bo.shape((x, y, z, d) => { const v = y - A[1], g = Math.sin(x * 40 + z * 26); return Math.max(d - 0.006 * Math.exp(-(((v - 0.015) / 0.045) ** 2)) * crease(v * 105 - (z - A[2]) * 62 + g) - 0.0045 * Math.exp(-(((v - 0.1) / 0.04) ** 2)) * crease(v * 74 + (z - A[2]) * 30 + x * 40) - 0.0042 * smooth(0.02, 0.012, Math.abs(v - 0.185)), v - 0.2 - 0.16 * (z - A[2] - 0.05)) })
  bo.sub(cap([shaft[0], shaft[1] + 0.02, shaft[2] + 0.003], [shaft[0], shaft[1] + 0.08, shaft[2] + 0.02], 0.05), 0.003)
  add({ name: 'boot', mat: Mat.HORSE, f: bo.build(), box: bo.box, h: 0.0075, tris: [120, 18, 6], fine: { h: 0.0048, tris: 560 }, bone: rigid(Bone.SHIN_L), pair: true, eps: 0.0024, paint: (_x, y, z, p) => { p[0] = 0.5; p[1] = 0.4; p[2] = y < A[1] - 0.075 - 0.3 * (z - A[2] - 0.05) ? 1 : 0.8 } })
  // 背旗的插座与系带
  const so = new Clay().add(cap([0, 1.14, -0.152], [0, 1.3, -0.158], 0.02)).add(box([0, 1.22, -0.145], [0.05, 0.02, 0.008], 0.004), 0.006)
  add({ name: 'socket', mat: Mat.LEATHER, f: so.build(), box: so.box, h: 0.0065, tris: [40, 0, 0], fine: { h: 0.005, tris: 130 }, bone: rigid(Bone.TORSO) })
  return list
}

/** 令旗杆插在背后；旗面沿 -z 飘 */
const BANNER = { x: 0, z: -0.2, y0: 1.72, y1: 3.02, w: 0.62, h: 0.44 }
function banner(lod: number): Raw | null {
  lod = Math.max(lod, 0); const [nu, nv] = [[10, 6], [6, 3], [4, 1]][lod]!, { x, z, y0, y1 } = BANNER, r: Raw[] = []
  r.push(rod([x, y0, z + 0.02], [x, y1, z], () => 0.0095, [6, 4, 3][lod]!, 1, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.WOOD))
  if (lod === 0) r.push(rod([x, y1 - 0.004, z], [x, y1 + 0.07, z], t => [0.012, 0.015, 0.003][Math.round(t * 2)]!, 6, 2, [Bone.FLAG_R, Bone.FLAG_R, 0], Mat.BRONZE, true))
  r.push(cloth(nu!, nv!, Mat.FLAG_R, Bone.FLAG_R, { x, z, y1, h: BANNER.h }))
  return join(r)
}
function far(): Raw {
  const r = emptyRaw()
  const put = (p: V3, n: V3, bone: number, mat: number, ao = 215) => { r.pos.push(...p); r.nor.push(...n); r.rig.push(bone, bone, 0, mat); r.paint.push(ao, 0, 0, 0); return r.pos.length / 3 - 1 }
  const slab = (z: number, y0: number, y1: number, w: number) => [put([w, y1, z], [0.6, 0.8, 0], Bone.HORSE, Mat.HORSE), put([w * 0.9, y0, z], [0.8, -0.5, 0], Bone.HORSE, Mat.HORSE, 130), put([-w * 0.9, y0, z], [-0.8, -0.5, 0], Bone.HORSE, Mat.HORSE, 130), put([-w, y1, z], [-0.6, 0.8, 0], Bone.HORSE, Mat.HORSE)]
  const wall = (a: number[], b: number[]) => a.forEach((v, i) => { const j = (i + 1) % 4; r.idx.push(v, b[j]!, a[j]!, v, b[i]!, b[j]!) })
  const f = slab(0.6, 0.86, 1.44, 0.17), h = slab(-0.7, 0.96, 1.31, 0.2)
  wall(f, h)
  r.idx.push(f[0]!, f[3]!, f[2]!, f[0]!, f[2]!, f[1]!, h[0]!, h[2]!, h[3]!, h[0]!, h[1]!, h[2]!)
  // 颈与头：两侧各三片
  const at = (p: V3, n: V3) => put(p, n, Bone.NECK, Mat.HORSE), crest = at([0, 1.42, 0.3], [0, 0.6, 0.3]), poll = at([0, 1.72, 0.9], [0, 0.6, 0.4]), nose = at([0, 1.27, 1.28], [0, 0.2, 1])
  for (const k of [1, -1]) { const c = at([k * 0.11, 1.05, 0.68], [k, 0, 0.3]), t = at([k * 0.075, 1.36, 0.95], [k, -0.2, 0.1]); r.idx.push(crest, poll, c, c, poll, t, t, poll, nose) }
  // 骑手
  const S = SEAT[1], c = [put([0.19, 0.86 + S, 0.14], [0.6, 0, 0.8], Bone.TORSO, Mat.ARMOR), put([0.19, 0.86 + S, -0.16], [0.6, 0, -0.8], Bone.TORSO, Mat.ARMOR), put([-0.19, 0.86 + S, -0.16], [-0.6, 0, -0.8], Bone.TORSO, Mat.ARMOR), put([-0.19, 0.86 + S, 0.14], [-0.6, 0, 0.8], Bone.TORSO, Mat.ARMOR)], n = [put([0.2, 1.42 + S, 0], [0.7, 0.7, 0.2], Bone.TORSO, Mat.ARMOR), put([-0.2, 1.42 + S, 0], [-0.7, 0.7, 0.2], Bone.TORSO, Mat.ARMOR)] as const
  r.idx.push(c[0]!, c[1]!, n[0], c[2]!, c[3]!, n[1], c[3]!, c[0]!, n[0], c[3]!, n[0], n[1], c[1]!, c[2]!, n[1], c[1]!, n[1], n[0])
  r.idx.push(n[0], n[1], put([0, 1.56 + S, 0.01], [0, 0.6, 0.8], Bone.TORSO, Mat.ARMOR))
  farHead(r, put, (a, apex) => a.forEach((v, k) => r.idx.push(v, a[(k + 1) % 4]!, apex)), S, Mat.LEATHER, [0, 1.8, -0.02], SEAT[2])
  const seat = (p: V3): V3 => [p[0], p[1] + SEAT[1], p[2] + SEAT[2]]
  const side = [
    shard([seat([0.2, 0.96, -0.02]), seat([LEG.knee[0] + 0.05, LEG.knee[1] + 0.03, LEG.knee[2] + 0.05]), seat([LEG.ankle[0] + 0.02, LEG.ankle[1] - 0.08, LEG.ankle[2]])], Bone.SHIN_L, Mat.ROBE, [1, 0.1, 0.3]),
    shard([seat([ARM.S[0] + 0.04, ARM.S[1] + 0.04, 0]), seat([ARM.E[0] + 0.05, ARM.E[1] - 0.05, ARM.E[2]]), seat(ARM.H)], Bone.TORSO, Mat.ROBE, [0.9, 0.3, 0.3]),
    shard([[0.15, 0.95, 0.31], [0.15, 0.95, 0.54], [0.13, 0, 0.42]], Bone.FL_UP, Mat.HORSE, [1, 0, 0], 150),
    shard([[0.15, 1.02, -0.72], [0.15, 0.95, -0.36], [0.125, 0, -0.62]], Bone.HL_UP, Mat.HORSE, [1, 0, 0], 150),
  ]
  return join([faced(r), mirrored(join(side)),
    shard([[0, 1.3, -0.72], [0.03, 1.2, -0.86], [0, 0.55, -0.9]], Bone.TAIL, Mat.MANE, [1, 0, -0.3]),
    shard([[-0.012, BANNER.y0, BANNER.z], [0.012, BANNER.y0, BANNER.z], [0, BANNER.y1, BANNER.z]], Bone.FLAG_R, Mat.WOOD, [0, 0, -1]), cloth(1, 1, Mat.FLAG_R, Bone.FLAG_R, { x: 0, z: BANNER.z, y1: BANNER.y1, h: BANNER.h })])
}

const HAND: V3 = [ARM.H[0] - 0.004, ARM.H[1] + SEAT[1] - 0.012, ARM.H[2] + SEAT[2] + 0.012]
/** 面部的不对称只作用于骑手的头 */
const warp = ([x, y, z]: V3): V3 => { const [sx, sy, sz] = SEAT; if (y - sy < 1.5 || z < -0.17) return [x, y, z]; const q = GUISE.warp!([x - sx, y - sy, z - sz]); return [q[0] + sx, q[1] + sy, q[2] + sz] }
export function rider(): FigureDef {
  const seat = lifted(riderParts(), SEAT).map((p): Part => p.raw ? { ...p, raw: lod => { const r = p.raw!(lod); return r && seated(r) } } : p)
  return { kind: 'rider', lods: 4, warp, parts: [...horseParts(), ...tackParts(), ...seat], raws: [{ name: 'hair', raw: hair }, { name: 'eartips', raw: earTips }, { name: 'straps', raw: straps }, { name: 'trimmings', raw: trimmings }, { name: 'reins', raw: lod => reins(lod, HAND) }, { name: 'banner', raw: banner }], far, radius: 2.2 }
}
