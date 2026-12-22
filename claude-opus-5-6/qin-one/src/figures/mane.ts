/**
 * 鬃、尾、额发与距毛：一束一束的发片，根在皮上，沿皮面垂落。
 * 鬃与尾各有两种样式同时存在于网格里，着色器按人选用其一：长鬃配散尾，或剪短的立鬃配绾结的尾。
 * paint：[遮蔽, 横过发束 0–1, 自根到梢 0–1, 束号；束号小于一半为样式一，大于一半为样式二]
 */
import { HEAD, horseBone, HJ, skin } from './horse.ts'
import { emptyRaw, join, rigid, type BoneFn, type Raw } from './part.ts'
import { clamp, lerp, smooth, type V3 } from './sdf.ts'
import { Bone, Mat } from './types.ts'

/** 固定种子的随机数，保证每次雕刻的结果一致 */
function dice(seed: number): () => number { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const grad = (p: V3): V3 => { const e = 0.004; return unit([skin(p[0] + e, p[1], p[2]) - skin(p[0] - e, p[1], p[2]), skin(p[0], p[1] + e, p[2]) - skin(p[0], p[1] - e, p[2]), skin(p[0], p[1], p[2] + e) - skin(p[0], p[1], p[2] - e)]) }

/** 样式一：长鬃散尾；样式二：立鬃结尾 */
const LONG = 0, SHORT = 1
interface Lock { path: V3[]; out: V3[]; width: number; id: number; ao: [number, number]; bone: BoneFn }

/** 发片：宽在三分之一处最大，向梢收尖；cols 为横向的格数，2 时中脊隆起 */
function strip(l: Lock, cols: 1 | 2, r: Raw): void {
  const n = l.path.length - 1, o: [number, number, number] = [0, 0, 0], base = r.pos.length / 3
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = l.path[i]!, q = unit(add(l.path[Math.min(i + 1, n)]!, l.path[Math.max(i - 1, 0)]!, -1)), side = unit(cross(q, l.out[i]!)), up = unit(cross(side, q)), w = l.width * (i === n ? 0.12 : (0.72 + 0.28 * Math.sin(Math.PI * Math.min(t * 1.5, 1))) * (1 - 0.55 * t * t))
    for (let c = 0; c <= cols; c++) {
      const u = c / cols * 2 - 1, k = cols === 2 && c === 1 ? 0.4 * w : 0
      const v = add(add(p, side, u * w), up, k)
      r.pos.push(...v); r.nor.push(...unit(add(up, side, u * 0.75)))
      l.bone(v[0], v[1], v[2], o)
      r.rig.push(o[0], o[1], Math.round(o[2] * 255), Mat.MANE)
      r.paint.push(Math.round(255 * lerp(l.ao[0], l.ao[1], smooth(0, 0.45, t))), Math.round((u * 0.5 + 0.5) * 255), Math.round(t * 255), l.id)
      if (i < n && c < cols) { const a = base + i * (cols + 1) + c, b = a + cols + 1; r.idx.push(a, a + 1, b + 1, a, b + 1, b) }
    }
  }
}

/** 从根部生长：先沿 dir 伸出，再受重力垂下，始终贴在皮面之外 lift 处 */
function fall(root: V3, dir: V3, len: number, n: number, lift: number, gravity: number, lean: V3 = [0, 0, 0], rug = skin): { path: V3[]; out: V3[] } {
  const path: V3[] = [root], out: V3[] = [grad(root)], sub = 4, ds = len / (n * sub)
  let p = root, d = unit(dir)
  for (let i = 1; i <= n; i++) {
    for (let j = 0; j < sub; j++) {
      d = unit(add(add(d, [0, -1, 0], gravity * ds), lean, ds))
      p = add(p, d, ds)
      const e = rug(p[0], p[1], p[2]), t = (i - 1 + j / sub) / n, want = lift * smooth(0, 0.3, t) + 0.001
      if (e < want) { const g = grad(p); p = add(p, g, Math.min(want - e, 0.03)); const k = d[0] * g[0] + d[1] * g[1] + d[2] * g[2]; if (k < 0) d = unit(add(d, g, -k * 0.9)) }
    }
    path.push(p); out.push(skin(p[0], p[1], p[2]) < 0.09 ? grad(p) : out[i - 1]!)
  }
  return { path, out }
}

/** 鬃的根线：颈背正中，自耳后到鬐甲 */
function crest(t: number): V3 {
  const z = lerp(0.865, 0.33, t)
  let y = 1.8
  for (let i = 0; i < 60; i++) { const d = skin(0, y, z); y -= d * 0.8; if (d < 1e-4) break }
  return [0, y, z]
}

/** 各级的束数与分段 */
const LEVEL = {
  [-1]: { mane: 180, brush: 120, tail: 120, club: 40, fore: 26, seg: 6, long: 8, cols: 1 },
  0: { mane: 64, brush: 44, tail: 44, club: 18, fore: 9, seg: 4, long: 5, cols: 1 },
  1: { mane: 16, brush: 10, tail: 9, club: 6, fore: 3, seg: 2, long: 3, cols: 1 },
  2: { mane: 4, brush: 3, tail: 3, club: 1, fore: 0, seg: 1, long: 2, cols: 1 },
} as const

export function hair(lod: number): Raw {
  const L = LEVEL[lod as keyof typeof LEVEL], r = emptyRaw(), cols = L.cols as 1 | 2, wide = lod < 0 ? 1 : lod === 0 ? 1.55 : lod === 1 ? 3 : 7
  const id = (s: number, k: number) => Math.min(127, Math.floor(k * 127)) + (s === SHORT ? 128 : 0)
  const put = (g: { path: V3[]; out: V3[] }, width: number, tag: number, ao: [number, number], bone: BoneFn = horseBone, c = cols) => strip({ ...g, width, id: tag, ao, bone }, c, r)
  const neck: BoneFn = (_x, y, z, o) => horseBone(0, Math.max(y, 1.18), z, o)

  // 长鬃：大半披在右侧，几束翻到左侧，相邻的束梢聚成绺
  let R = dice(11)
  for (let i = 0; i < L.mane; i++) {
    const t = (i + R()) / L.mane, c = crest(t), side = R() < 0.7 ? -1 : 1, clump = Math.floor(t * 13), aim = ((clump + 0.5) / 13 - t) * 0.5, layer = R(), len = lerp(0.19, 0.29, Math.sin(Math.PI * clamp(t * 1.05 + 0.1, 0, 1))) * (0.62 + 0.55 * R()) * (side > 0 ? 0.8 : 1)
    const root: V3 = [-side * 0.013 * R(), c[1] - 0.004, c[2]]
    put(fall(root, [side * (0.6 + 0.4 * R()), 0.55 - 0.35 * layer, -0.3 + 0.35 * (R() - 0.5)], len, L.seg, 0.004 + 0.016 * layer, 18, [0, 0, -aim * 14 - 1.2]), (0.0105 + 0.006 * R()) * wide, id(LONG, R()), [0.5, 0.6 + 0.4 * layer], neck)
  }
  // 剪短的立鬃：一簇簇直立，微微外翻
  R = dice(23)
  for (let i = 0; i < L.brush; i++) {
    const t = (i + R()) / L.brush, c = crest(t * 0.97), s = R() * 2 - 1, tuft = 0.92 + 0.14 * Math.sin(t * 62), root: V3 = [s * 0.012, c[1] - 0.009, c[2]], len = lerp(0.06, 0.09, Math.sin(Math.PI * clamp(t + 0.12, 0, 1))) * tuft * (0.86 + 0.22 * R()), n = Math.max(1, Math.min(L.seg, 3))
    const g = grad([0, c[1], c[2]])
    put(fall(root, add(g, [s * 0.22, 0, -0.22 + 0.16 * (R() - 0.5)]), len, n, 0, 3), (0.0125 + 0.005 * R()) * wide, id(SHORT, R()), [0.5, 0.95], neck)
  }
  // 额发：自两耳之间垂向额面
  R = dice(37)
  for (let i = 0; i < L.fore; i++) {
    const s = R() * 2 - 1, root = HEAD.out([s * 0.024, 0.006, -0.012 + 0.016 * R()]), d = HEAD.turn([s * 0.28, 0.25, 1])
    put(fall(root, d, 0.12 + 0.1 * R(), L.seg, 0.003 + 0.012 * R(), 16, HEAD.turn([s * 0.5, -6, 0])), (0.011 + 0.005 * R()) * wide, id(i % 3 ? LONG : SHORT, R()), [0.5, 0.95], rigid(Bone.NECK))
  }
  // 尾骨的走向
  const dock = (s: number): V3 => s < 0.35 ? [0, lerp(1.268, 1.235, s / 0.35), lerp(-0.735, -0.79, s / 0.35)] : [0, lerp(1.235, 1.0, (s - 0.35) / 0.65), lerp(-0.79, -0.828, (s - 0.35) / 0.65)]
  const trail: BoneFn = (_x, y, z, o) => { o[0] = Bone.HORSE; o[1] = Bone.TAIL; o[2] = smooth(-0.715, -0.775, z + (y - 1.25) * 0.4) }
  // 散尾：发自尾骨两侧与背面，垂到飞节以下，梢部参差
  R = dice(53)
  for (let i = 0; i < L.tail; i++) {
    const s = Math.max(0, (i + 0.5 * R()) / L.tail * 1.12 - 0.12), a = (R() * 2 - 1) * 2.1, q = dock(s * 0.95), rad = 0.022, layer = R(), root: V3 = [q[0] + Math.sin(a) * rad, q[1] + 0.024 * smooth(0.12, 0, s), q[2] - Math.cos(a) * rad * 0.8 + 0.03 * smooth(0.12, 0, s)]
    const end = lerp(0.62, 0.36, Math.sqrt(R())), len = q[1] - end, n = L.long, path: V3[] = [], out: V3[] = [], sway = (R() - 0.5) * 0.05, bulge = 0.026 + 0.034 * layer
    for (let k = 0; k <= n; k++) {
      const t = k / n, y = q[1] - len * t, prof = smooth(0, 0.3, t) * (1 - 0.55 * smooth(0.5, 1, t)), rr = rad + bulge * prof
      path.push([Math.sin(a) * rr * 1.15 + sway * t * t, y + 0.012 * (1 - t) * smooth(0.2, 0, t), lerp(root[2] + 0.0, -0.845, smooth(0, 0.35, t)) - Math.cos(a) * rr * 0.75 + 0.012 * Math.sin(t * 5 + a * 3) * t])
      out.push(unit([Math.sin(a) * 1.1, 0.1, -Math.cos(a) - 0.15]))
    }
    put({ path, out }, (0.0095 + 0.007 * R()) * wide, id(LONG, R()), [0.55, 0.55 + 0.45 * layer], trail)
  }
  // 绾结的尾：束成一股，中段打结，结下留一截短梢
  R = dice(71)
  const waist = (t: number) => 0.024 + 0.012 * Math.sin(Math.PI * clamp(t / 0.5, 0, 1)) + 0.03 * Math.exp(-(((t - 0.6) / 0.075) ** 2)) - 0.012 * Math.exp(-(((t - 0.72) / 0.04) ** 2)) + 0.012 * smooth(0.74, 0.86, t)
  for (let i = 0; i < L.club; i++) {
    const a = (i / L.club) * Math.PI * 2 + R() * 0.4, tail = 0.86 + 0.14 * R(), n = L.long + 2, path: V3[] = [], out: V3[] = []
    for (let k = 0; k <= n; k++) {
      const t = k / n * tail, b = a + 5 * smooth(0.42, 0.72, t) + 0.5 * t, y = lerp(1.268, 0.72, t), rr = Math.max(0.006, waist(t)), z = lerp(-0.735, -0.832, smooth(0, 0.3, t))
      path.push([Math.sin(b) * rr, y + 0.008 * Math.sin(a * 5) * smooth(0.6, 1, t), z - Math.cos(b) * rr * 0.9]); out.push(unit([Math.sin(b), 0, -Math.cos(b)]))
    }
    put({ path, out }, (0.01 + 0.004 * R()) * Math.min(wide, 4), id(SHORT, R()), [0.7, 0.92], trail)
  }
  // 距毛：球节后的一小撮
  if (lod <= 0) for (const [j, up, lo, sgn] of [[HJ.fore.low, Bone.FL_LO, Bone.FR_LO, 1], [HJ.hind.low, Bone.HL_LO, Bone.HR_LO, 1]] as const) for (const s of [1, -1]) {
    R = dice(up * 7 + s)
    for (let i = 0; i < (lod < 0 ? 12 : 5); i++) {
      const u = R() * 2 - 1, root: V3 = [s * j[0] + u * 0.02, j[1] + 0.012 * R(), j[2] - 0.034 * sgn + Math.abs(u) * 0.008], len = 0.035 + 0.03 * R(), path: V3[] = [], out: V3[] = []
      for (let k = 0; k <= 3; k++) { const t = k / 3; path.push([root[0] + u * 0.006 * t, root[1] - len * t, root[2] - 0.012 * Math.sin(t * 2.2) - 0.004]); out.push([u * 0.5, 0, -1]) }
      put({ path, out }, 0.006 * (lod < 0 ? 1 : 1.6), id(LONG, R()) | 0, [0.7, 0.9], rigid(s > 0 ? up : lo), 1)
    }
  }
  return join([r])
}
