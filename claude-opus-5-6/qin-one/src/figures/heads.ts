/** 步卒的八张脸与文吏的四张脸，配不同的发式、冠巾与须。头与身分开雕，各自换用 */
import { FACE, hairline, headParts, HEAD_Y, onHead, scalp, type Face } from './human.ts'
import { lifted, type FigureDef, type Part, type Raw } from './part.ts'
import { SIT } from './poses.ts'
import { ball, box, cap, Clay, clamp, ell, ring, smax, smooth, tube, type F3, type V3 } from './sdf.ts'
import { grow, type Tuft } from './strands.ts'
import { chinCord } from './tailor.ts'
import { Mat } from './types.ts'

/** 髻的底与顶（头部坐标）：秦步卒椎髻偏右 */
const BUN = { base: [-0.026, 0.108, -0.016] as V3, tip: [-0.04, 0.18, -0.022] as V3 }

/** 椎髻：发辫盘绕而上 */
function topknot(at: V3, fat = 1): Clay {
  const c = new Clay(), [bx, by, bz] = BUN.base, [tx, ty, tz] = BUN.tip, o = (p: V3): V3 => [p[0] + at[0], p[1] + at[1], p[2] + at[2]]
  c.add(cap(o(BUN.base), o([bx + (tx - bx) * 0.35, by + (ty - by) * 0.35, bz]), 0.019 * fat, 0.0165 * fat))
  c.add(ring(o([bx - 0.004, by + 0.033, bz - 0.002]), 0.0155 * fat, 0.0135 * fat, [8, 0, 14]), 0.004)
  c.add(ring(o([bx - 0.01, by + 0.053, bz - 0.004]), 0.0095 * fat, 0.0115 * fat, [-10, 0, 20]), 0.004)
  c.add(ball(o([tx, ty - 0.008, tz]), 0.0095 * fat), 0.008)
  // 绞股：斜绕的沟
  return c.shape((x, y, z, d) => { const a = Math.atan2(x - at[0] - bx, z - at[2] - bz), t = (y - at[1] - by) * 95 + a; return d + 0.0011 * Math.abs(Math.sin(t * 1.5)) - 0.0006 - 0.00035 * Math.sin(t * 9) })
}
const tie = (at: V3): Clay => {
  const o = (p: V3): V3 => [p[0] + at[0], p[1] + at[1], p[2] + at[2]]
  return new Clay().add(ring(o([BUN.base[0] - 0.0015, BUN.base[1] + 0.0135, BUN.base[2]]), 0.0185, 0.0048, [6, 0, 12], 1, 1, 1.5))
    .add(tube([o([-0.036, 0.121, -0.034]), o([-0.047, 0.106, -0.052]), o([-0.058, 0.083, -0.07])], [0.0036, 0.0042, 0.003]), 0.003)
    .add(tube([o([-0.022, 0.121, -0.036]), o([-0.024, 0.114, -0.062]), o([-0.03, 0.094, -0.088])], [0.0036, 0.0042, 0.003]), 0.003)
}

/** 自鬓角与枕后收向髻的细辫 */
function braids(sk: F3, at: V3): Clay {
  const c = new Clay()
  const snug = (p: V3): V3 => {
    let [x, y, z] = p
    for (let i = 0; i < 6; i++) { const e = 0.002, d = sk(x, y, z) - 0.0025, gx = sk(x + e, y, z) - sk(x - e, y, z), gy = sk(x, y + e, z) - sk(x, y - e, z), gz = sk(x, y, z + e) - sk(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; x -= gx / l * d; y -= gy / l * d; z -= gz / l * d }
    return [x, y, z]
  }
  const path = (pts: V3[]) => {
    const N = 26
    let last: V3 | null = null
    for (let i = 0; i <= N; i++) {
      const t = i / N * (pts.length - 1), k = Math.min(Math.floor(t), pts.length - 2), u = t - k, a = pts[k]!, b = pts[k + 1]!
      const p = snug([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]), r = 0.0052 + 0.0016 * Math.abs(Math.sin(i * 1.57))
      if (last) c.add(cap(last, p, r, r), 0.002)
      last = p
    }
  }
  const x = at[0], z = at[2]
  path([[0.078, 0.03, 0.012], [0.079, 0.055, -0.02], [0.062, 0.092, -0.035], [0.03 + x * 0.5, 0.118, -0.03 + z * 0.5], [-0.01 + x, 0.12, -0.02 + z]])
  path([[-0.079, 0.03, 0.012], [-0.079, 0.055, -0.012], [-0.066 + x * 0.3, 0.092, -0.018], [-0.044 + x, 0.112, -0.016 + z]])
  path([[0.0, -0.03, -0.108], [0.004, 0.02, -0.114], [0, 0.07, -0.1], [-0.012 + x * 0.6, 0.106, -0.07 + z * 0.6], [-0.022 + x, 0.12, -0.035 + z]])
  return c
}
/** 扁髻：六股宽辫自颈后折上脑后，顶端用缯系住 */
function plait(): Clay {
  const c = new Clay()
  for (let i = 0; i < 9; i++) { const t = i / 8, y = -0.045 + t * 0.15, z = -0.119 + 0.052 * t * t - 0.012 * Math.sin(t * 3.14); for (const s of [1, -1]) c.add(cap([s * 0.02, y + 0.006, z + 0.002], [s * -0.004, y - 0.008, z - 0.004], 0.0098, 0.0082), 0.0025) }
  return c.shape((x, y, _z, d) => d - 0.0005 * Math.sin(x * 900 + y * 700))
}

/** 梳向一处的发丝沟纹：back 为真时自前向后梳 */
const combed = (x: number, y: number, z: number, at: V3, back: boolean): number => {
  const a = back ? Math.atan2(x, Math.max(0.02, y + 0.03)) * 1.25 : Math.atan2(x - at[0] - BUN.base[0], z - at[2] - BUN.base[2]), w = Math.sin(a * 7 + y * 30) * 0.4 + Math.sin(a * 3 - y * 22) * 0.5
  return 0.0009 * Math.abs(Math.sin(a * 15 + w)) + 0.0007 * Math.abs(Math.sin(a * 37 + w * 3)) + 0.0004 * Math.sin(a * 83 + w * 5)
}

type Style = 'knot' | 'plait' | 'wrap' | 'cap' | 'fillet' | 'crown'
interface HeadSpec {
  face: Partial<Face>; style: Style
  /** 髻相对标准位置的偏移 */
  at?: V3; fat?: number
  /** 髭、颔下须、络腮的浓密与长短，0 为无 */
  tache?: number; chin?: number; full?: number; long?: number
  brow?: number
  front?: number
  /** 花白的程度 0–1 */
  gray?: number
  /** 面部左右不对称的程度 */
  skew: number; seed: number
}
export const HEADS: readonly HeadSpec[] = [
  { face: { jaw: 0.95, age: 0.35, stubble: 0.35, crow: 0.4 }, style: 'knot', tache: 1, chin: 0.6, skew: 1, seed: 3 },
  { face: { jaw: 1.07, cheek: 1.02, bone: 1.12, noseW: 1.16, noseH: 0.8, brow: 1.15, eye: 0.88, slant: 3, age: 0.5, stubble: 0.55, crow: 0.6, lip: 1.1 }, style: 'plait', tache: 1.4, brow: 1.3, skew: -1.3, seed: 7 },
  { face: { jaw: 0.91, cheek: 1.05, bone: 0.9, noseW: 0.98, noseH: 0.75, brow: 0.8, eye: 1.08, slant: 6, age: 0, stubble: 0.05, crow: 0, lip: 1.12, crease: 0.85 }, style: 'wrap', brow: 0.8, skew: 0.8, seed: 13 },
  { face: { jaw: 0.93, cheek: 0.92, bone: 1.3, noseL: 1.06, noseW: 0.94, noseH: 1.35, deep: 1.25, gaunt: 0.42, eye: 0.86, age: 0.6, stubble: 0.45, crow: 0.7, lip: 0.85, chin: 1.15 }, style: 'cap', tache: 0.9, chin: 1.5, long: 1.7, skew: -0.7, seed: 23 },
  { face: { jaw: 1.02, cheek: 0.96, bone: 1.2, noseW: 1.12, noseH: 1.05, brow: 1.3, deep: 1.2, gaunt: 0.28, eye: 0.8, slant: 2, age: 0.95, stubble: 0.6, crow: 1, lip: 0.9 }, style: 'knot', at: [0.012, 0, -0.012], tache: 1.3, chin: 1.3, full: 1, long: 1.15, brow: 1.4, front: 0.084, skew: 1.5, seed: 31 },
  { face: { jaw: 1, cheek: 0.93, bone: 1.35, noseW: 1.05, noseH: 1.1, brow: 1.1, deep: 1.1, gaunt: 0.36, eye: 0.92, slant: 8, age: 0.3, stubble: 0.7, crow: 0.45 }, style: 'fillet', at: [0.004, 0.002, -0.006], fat: 0.92, tache: 0.5, brow: 1.1, skew: -1.1, seed: 41 },
  { face: { jaw: 0.97, cheek: 0.97, bone: 1.05, noseL: 1.04, noseH: 1.4, hook: 1, deep: 1.15, eye: 0.9, slant: 4, age: 0.55, stubble: 0.4, crow: 0.55, chin: 1.1 }, style: 'wrap', tache: 1.1, chin: 1, long: 1.1, skew: 1.2, seed: 53 },
  { face: { jaw: 1.03, cheek: 1.1, bone: 0.95, noseW: 1.2, noseH: 0.7, brow: 0.9, eye: 0.84, slant: 4, age: 0.2, stubble: 0.3, crow: 0.3, lip: 1.15, fat: 0.45, crease: 0.35 }, style: 'knot', at: [0.02, -0.002, -0.004], fat: 1.12, tache: 0.7, brow: 1, skew: -0.9, seed: 61 },
]
/** 文吏：束发戴小冠，久坐少晒，须都修剪过 */
export const SAGES: readonly HeadSpec[] = [
  { face: { jaw: 0.9, cheek: 0.9, bone: 1.25, noseL: 1.05, noseW: 1.04, noseH: 1.1, deep: 1.2, gaunt: 0.24, eye: 0.8, slant: 1, age: 1, stubble: 0.1, crow: 1, lip: 0.82 }, style: 'crown', at: [0.026, -0.004, -0.008], fat: 0.9, tache: 1.6, chin: 2.6, long: 3.1, brow: 1.2, front: 0.088, gray: 0.75, skew: 1.1, seed: 73 },
  { face: { jaw: 1.02, cheek: 1.08, bone: 0.95, noseW: 1.1, noseH: 0.85, eye: 0.88, slant: 3, age: 0.45, stubble: 0.12, crow: 0.4, fat: 0.4, lip: 1.05 }, style: 'crown', at: [0.026, -0.004, -0.008], tache: 1.3, chin: 1.3, long: 1.3, brow: 1, skew: -0.9, seed: 83 },
  { face: { jaw: 0.9, cheek: 1, bone: 0.92, noseW: 0.96, noseH: 0.9, brow: 0.8, eye: 1.02, slant: 5, age: 0.05, stubble: 0.03, crow: 0, lip: 1.05, crease: 0.8 }, style: 'crown', at: [0.026, -0.004, -0.008], tache: 0.35, brow: 0.85, skew: 0.7, seed: 97 },
  { face: { jaw: 0.94, cheek: 0.93, bone: 1.2, noseL: 1.06, noseW: 0.97, noseH: 1.25, deep: 1.1, gaunt: 0.15, eye: 0.88, slant: 6, age: 0.6, stubble: 0.15, crow: 0.6, chin: 1.1 }, style: 'crown', at: [0.026, -0.004, -0.008], tache: 1.1, chin: 1.9, long: 2.1, brow: 1.1, front: 0.08, gray: 0.2, skew: -1.2, seed: 101 },
]

const base: V3 = [0, HEAD_Y, 0]

/** 眉、睫与各式须 */
function whiskers(h: HeadSpec, f: Face): Tuft[] {
  const long = (h.long ?? 1) > 2, list: Tuft[] = [], browY = (x: number) => { const s = clamp((x - 0.0125) / 0.0385, 0, 1); return 0.0192 + 0.0098 * Math.sin(s * 2.3) - 0.0035 * s }
  list.push({ n: 330 * (h.brow ?? 1), a: [0.1, 0.95], y: [0.012, 0.034], width: 0.0003, rise: 0.14, stray: 0.22, seg: 2, sag: 0.05,
    keep: (x, y) => { const s = (x - 0.0125) / 0.0385, w = (0.0043 - 0.0022 * clamp(s, 0, 1)) * (h.brow ?? 1) ** 0.5; return smooth(-0.06, 0.12, s) * smooth(1.12, 0.85, s) * Math.exp(-(((y - browY(x) + 0.0006) / w) ** 2) * 1.6) },
    dir: (x, y) => { const s = clamp((x - 0.0125) / 0.0385, 0, 1); return [0.55 + 0.6 * s, 0.75 - 1.15 * s - (y - browY(x)) * 70, -0.4 * s] }, len: x => x < 0.017 ? 0.0055 : 0.0078 })
  // 上睫贴着睑缘，向前向下再翘起
  const lidY = (x: number) => { const t = Math.sin(f.slant * Math.PI / 180), u = x - 0.0312; return u * t + 0.0043 * f.eye * (1 - (u / 0.0146) ** 2) }
  list.push({ n: 90, a: [0.2, 0.66], y: [-0.002, 0.009], width: 0.00026, rise: 1.5, stray: 0.12, seg: 2, keep: (x, y) => Math.abs(x - 0.0318) < 0.0145 && Math.abs(y - lidY(x) - 0.0007) < 0.0006 ? 1 : 0, dir: x => [0.3 + (x - 0.031) * 45, -0.35, 1], len: () => 0.0046 })
  if (h.tache) list.push({ n: 300 * h.tache, a: [0.02, 0.5], y: [-0.063, -0.049], width: 0.0003, rise: 0.22, sag: 0.35, seg: 3, stray: 0.3,
    keep: (x, y) => smooth(0.0325, 0.026, x) * smooth(0.0012, 0.0045, x) * Math.exp(-(((y + 0.0545 + x * 0.17) / 0.0036) ** 2)), dir: x => [1, -0.55 - x * 14, -0.2], len: x => (0.0075 + x * 0.25) * (0.75 + 0.3 * h.tache!) })
  if (h.chin) list.push({ n: 300 * h.chin, a: [0, 0.42], y: [-0.112, -0.078], width: 0.00032, rise: long ? 0.16 : 0.4, sag: long ? 0.8 : 0.35, seg: long ? 6 : 3, stray: 0.35,
    keep: (x, y) => Math.exp(-((x / 0.0135) ** 2)) * smooth(-0.077, -0.084, y), dir: x => [x * 10, -1, 0.25], len: x => 0.02 * (h.long ?? 1) * (1.15 - x * 18) })
  if (h.full) list.push({ n: 900 * h.full, a: [0.05, 1.45], y: [-0.108, -0.012], width: 0.00032, rise: 0.4, sag: 0.4, seg: 3, stray: 0.4,
    keep: (x, y, z) => { const jaw = -0.03 - 0.045 * smooth(0.06, 0.015, x) + (z < 0.02 ? 0.02 : 0); return y < jaw ? 0.9 * smooth(0, -0.012, y - jaw) + 0.1 : 0 }, dir: (x, _y, z) => [x * 4, -1, z > 0.03 ? 0.2 : -0.1], len: (_x, y) => (0.011 + clamp(-0.05 - y, 0, 0.05) * 0.18) * (h.long ?? 1) })
  return list
}

/** 眉须的花白：与 glsl.ts 的约定一致，附加通道 g 由 1（黑）降到 0.6（白） */
const aged = (r: Raw, gray: number): Raw => { if (gray) for (let i = 1; i < r.paint.length; i += 4) r.paint[i] = Math.round(255 - 102 * gray * (0.55 + 0.45 * r.paint[i + 1]! / 255)); return r }

/** 文吏的头：随坐姿下沉 */
export function sage(i: number): FigureDef {
  const d = head(SAGES[i]!), w = d.warp!
  return { ...d, kind: 'scribe', parts: lifted(d.parts, [0, SIT, 0]), warp: p => { const q = w([p[0], p[1] - SIT, p[2]]); return [q[0], q[1] + SIT, q[2]] } }
}
export function head(h: HeadSpec): FigureDef {
  const f: Face = { ...FACE, ...h.face }, at = h.at ?? [0, 0, 0], parts: Part[] = headParts(f, { tris: [2600, 260], fine: true }), add = (p: Part) => parts.push(p), back = h.style === 'plait'
  const skin = parts[0]!.f, line = hairline(h.front ?? 0.077, 0.04), sc = scalp(line), smoothSc = sc.build()
  // 发际、鬓角与须根处的皮肤透出青黑
  for (const p of parts) if (p.name === 'face' || p.name === 'face1') {
    const paint = p.paint!
    p.paint = (x0, y, z, o) => {
      paint(x0, y, z, o)
      const x = Math.abs(x0), e = y - line(Math.atan2(x, z + 0.005)), jaw = -0.03 - 0.045 * smooth(0.06, 0.015, x) + (z < 0.02 ? 0.02 : 0)
      const root = 0.8 * smooth(-0.0065, 0.002, e), tache = h.tache ? 0.62 * Math.min(1, h.tache) * smooth(0.031, 0.022, x) * Math.exp(-(((y + 0.0545 + x * 0.17) / 0.0045) ** 2)) * (z > 0.05 ? 1 : 0) : 0, chin = h.chin ? 0.6 * Math.exp(-((x / 0.014) ** 2)) * smooth(-0.076, -0.085, y) * smooth(-0.125, -0.108, y) * (z > 0.04 ? 1 : 0) : 0, full = h.full ? 0.6 * smooth(0.002, -0.014, y - jaw) * smooth(-0.13, -0.105, y) * (z > -0.01 ? 1 : 0) : 0
      o[1] = Math.max(o[1], root, tache, chin, full)
    }
  }
  const covered = h.style === 'wrap' || h.style === 'cap'
  const fineScalp: F3 = (x, y, z) => { const d = smoothSc(x, y, z); return d < 0.004 && d > -0.004 ? d + combed(x, y, z, at, back) * smooth(-0.002, 0.01, y - line(Math.atan2(Math.abs(x), z + 0.005))) : d }
  add({ name: 'scalp', mat: Mat.HAIR, f: smoothSc, box: sc.box, h: 0.0042, tris: [covered ? 260 : 620, 84], fine: { h: 0.0023, tris: covered ? 900 : 3400, f: fineScalp, eps: 0.0008 }, at: base, bone: onHead, margin: 0.003, ...(h.gray ? { paint: (_x: number, _y: number, _z: number, p: [number, number, number]) => { p[2] = h.gray! } } : {}) })
  if (h.style === 'crown') {
    // 小冠：发髻罩在漆纱里，横贯一笄，颏下系细缨
    const o = (p: V3): V3 => [p[0] + at[0] - 0.026, p[1] + at[1] + 0.004, p[2] + at[2] + 0.008], c = new Clay().add(ell(o([0, 0.122, -0.022]), [0.031, 0.028, 0.036])), cc = chinCord(0.0021, 0.055)
    c.add(box(o([0, 0.15, -0.032]), [0.0205, 0.026, 0.043], 0.009, [-16, 0, 0]), 0.012).add(box(o([0, 0.114, -0.014]), [0.041, 0.0045, 0.045], 0.004, [-4, 0, 0]), 0.004)
    c.shape((x, y, z, d) => d + 0.0009 * smooth(0.0016, 0.0006, Math.abs(Math.abs(x - at[0] + 0.026) - 0.0125)) * smooth(0.12, 0.128, y) - 0.0011 * smooth(0.003, 0.001, Math.abs(y - at[1] - 0.12 - 0.12 * (z + 0.03))))
    const pin = new Clay().add(cap(o([-0.052, 0.128, -0.026]), o([0.05, 0.13, -0.026]), 0.0023, 0.0028)).add(ball(o([0.053, 0.1302, -0.026]), 0.0052), 0.002)
    add({ name: 'crown', mat: Mat.LEATHER, f: c.build(), box: c.box, h: 0.0036, tris: [360, 40], fine: { h: 0.0022, tris: 1700 }, at: base, bone: onHead, margin: 0.003, paint: (_x, _y, _z, p) => { p[1] = 1 } })
    add({ name: 'pin', mat: Mat.BRONZE, f: pin.build(), box: pin.box, h: 0.0026, tris: [60, 0], fine: { h: 0.0016, tris: 260 }, at: base, bone: onHead })
    add({ name: 'cord', mat: Mat.LEATHER, f: cc.build(), box: cc.box, h: 0.0024, tris: [190, 0], fine: { h: 0.0017, tris: 640 }, at: base, bone: onHead, margin: 0.0012, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  }
  if (h.style === 'knot' || h.style === 'fillet') {
    const tk = topknot(at, h.fat), br = braids(smoothSc, at), bd = tie(at)
    add({ name: 'topknot', mat: Mat.HAIR, f: tk.build(), box: tk.box, h: 0.0032, tris: [260, 34], fine: { h: 0.0018, tris: 1100, eps: 0.0007 }, at: base, bone: onHead })
    add({ name: 'braids', mat: Mat.HAIR, f: br.build(), box: br.box, h: 0.0032, tris: [260, 0], fine: { h: 0.0022, tris: 1000 }, at: base, bone: onHead, margin: 0.002 })
    add({ name: 'band', mat: Mat.CORD, f: bd.build(), box: bd.box, h: 0.0026, tris: [130, 16], fine: { h: 0.002, tris: 420 }, at: base, bone: onHead, margin: 0.002 })
  }
  if (back) {
    const pl = plait(), kn = new Clay().add(ring([0, 0.103, -0.066], 0.0185, 0.0055, [35, 0, 0], 1.15, 0.7)).add(tube([[0.004, 0.1, -0.075], [0.016, 0.085, -0.103], [0.02, 0.055, -0.122]], [0.004, 0.0046, 0.003]), 0.003).add(tube([[-0.004, 0.1, -0.075], [-0.013, 0.08, -0.106], [-0.015, 0.045, -0.126]], [0.004, 0.0046, 0.003]), 0.003)
    add({ name: 'plait', mat: Mat.HAIR, f: pl.build(), box: pl.box, h: 0.0034, tris: [340, 40], fine: { h: 0.0022, tris: 1500 }, at: base, bone: onHead, margin: 0.003 })
    add({ name: 'band', mat: Mat.CORD, f: kn.build(), box: kn.box, h: 0.0026, tris: [120, 14], fine: { h: 0.002, tris: 420 }, at: base, bone: onHead, margin: 0.002 })
  }
  if (h.style === 'wrap') {
    // 帻：布巾裹住发与髻，前额一道折边，脑后打结
    const top = h.seed % 2 ? 0 : 0.008, k = scalp(t => 0.058 - 0.026 * smooth(0.5, 1.5, t) - 0.028 * smooth(1.6, 2.8, t), 0.0125).add(ell([-0.012 + at[0], 0.124 + top, -0.03], [0.043, 0.044, 0.05], [-16, 0, 10]), 0.03)
    const folds = (x: number, y: number, z: number) => { const a = Math.atan2(x + 0.012, z + 0.03), g = smooth(0.06, 0.1, y); return 0.0021 * g * Math.sin(a * 9 + 1.4 * Math.sin(a * 4 + h.seed) + y * 40) + 0.0013 * Math.sin(y * 170 + a * 5 + h.seed) * smooth(0.12, 0.07, y) }
    const kf = k.build(), b: F3 = (x, y, z) => { const d = kf(x, y, z); return d < 0.012 ? d - folds(x, y, z) : d }
    add({ name: 'wrap', mat: Mat.SILK, f: b, box: k.box, h: 0.0044, tris: [900, 110], fine: { h: 0.0028, tris: 3600, eps: 0.0012 }, at: base, bone: onHead, margin: 0.004 })
    const e = scalp(t => 0.052 - 0.027 * smooth(0.5, 1.5, t) - 0.028 * smooth(1.6, 2.8, t), 0.0155), ef = e.build(), hem: F3 = (x, y, z) => { const t = Math.atan2(Math.abs(x), z + 0.005), y0 = 0.052 - 0.027 * smooth(0.5, 1.5, t) - 0.028 * smooth(1.6, 2.8, t), d = ef(x, y, z) - 0.0008 * Math.sin(y * 420 + x * 60); return smax(d, y - y0 - 0.021 + 0.003 * Math.sin(x * 40), 0.005) }
    add({ name: 'fold', mat: Mat.SILK, f: hem, box: e.box, h: 0.004, tris: [420, 40], fine: { h: 0.0026, tris: 1700 }, at: base, bone: onHead, margin: 0.004, paint: (_x, _y, _z, p) => { p[0] = 1 } })
    const kn = new Clay().add(ell([0.0, 0.012, -0.121], [0.017, 0.013, 0.011])).add(cap([0.008, 0.008, -0.122], [0.026, -0.05, -0.128], 0.0085, 0.012, [0, 0, 1], 0.4), 0.005).add(cap([-0.006, 0.008, -0.122], [-0.018, -0.062, -0.13], 0.0085, 0.012, [0.2, 0, 1], 0.4), 0.005)
    add({ name: 'knot', mat: Mat.SILK, f: kn.build(), box: kn.box, h: 0.0036, tris: [170, 18], fine: { h: 0.0026, tris: 520 }, at: base, bone: onHead, margin: 0.003 })
  }
  if (h.style === 'cap') {
    // 皮弁：两片皮革缝合，沿中缝起棱，颏下系缨
    const k = scalp(t => 0.047 - 0.02 * smooth(0.6, 1.5, t) - 0.012 * smooth(1.6, 2.6, t), 0.0105).add(ell([0, 0.09, -0.022], [0.062, 0.062, 0.076]), 0.03), cc = chinCord(0.0028, 0.045)
    k.shape((x, y, z, d) => d - 0.0022 * Math.exp(-((x / 0.0035) ** 2)) * smooth(0.05, 0.07, y) - 0.0014 * smooth(0.0035, 0.001, Math.abs(Math.abs(x) - 0.03 - y * 0.06)) + 0.0006 * Math.sin(y * 90 + z * 60))
    add({ name: 'cap', mat: Mat.LEATHER, f: k.build(), box: k.box, h: 0.0042, tris: [560, 90], fine: { h: 0.0026, tris: 2600 }, at: base, bone: onHead, margin: 0.004 })
    add({ name: 'cord', mat: Mat.CORD, f: cc.build(), box: cc.box, h: 0.0026, tris: [240, 0], fine: { h: 0.0019, tris: 700 }, at: base, bone: onHead, margin: 0.0015 })
  }
  if (h.style === 'fillet') {
    const s = scalp(() => -0.2, 0.0098), sf = s.build(), mid = (z: number) => 0.056 - 0.024 * smooth(0.05, -0.1, z), fb: F3 = (x, y, z) => smax(sf(x, y, z) - 0.0009 * Math.sin((y - mid(z)) * 700 + Math.sin(x * 50) * 1.5), Math.abs(y - mid(z)) - 0.0135, 0.004)
    add({ name: 'fillet', mat: Mat.SILK, f: fb, box: [-0.095, 0.01, -0.115, 0.095, 0.08, 0.105], h: 0.0038, tris: [380, 46], fine: { h: 0.0024, tris: 1500 }, at: base, bone: onHead, margin: 0.004 })
    const kn = new Clay().add(ell([0.002, 0.03, -0.119], [0.014, 0.011, 0.01])).add(cap([0.008, 0.026, -0.12], [0.022, -0.045, -0.127], 0.0075, 0.0105, [0, 0, 1], 0.4), 0.005).add(cap([-0.004, 0.026, -0.12], [-0.02, -0.03, -0.128], 0.0075, 0.0105, [0.2, 0, 1], 0.4), 0.005)
    add({ name: 'knot', mat: Mat.SILK, f: kn.build(), box: kn.box, h: 0.0034, tris: [150, 16], fine: { h: 0.0024, tris: 480 }, at: base, bone: onHead, margin: 0.003 })
  }
  if ((h.long ?? 1) > 2) {
    const l = h.long! - 1, bd = new Clay().add(tube([[0, -0.086, 0.079], [0, -0.108, 0.081], [0, -0.112 - 0.014 * l, 0.079], [0, -0.118 - 0.03 * l, 0.074]], [0.0042, 0.0095, 0.0074, 0.0014]), 0.006).shape((x, y, z, d) => d + 0.0012 * Math.abs(Math.sin(Math.atan2(x, z - 0.07) * 7 + y * 60)))
    add({ name: 'beard', mat: Mat.HAIR, f: bd.build(), box: bd.box, h: 0.0026, tris: [130, 20], fine: { h: 0.0018, tris: 700 }, at: base, bone: onHead, margin: 0.002, paint: (_x, _y, _z, p) => { p[2] = h.gray ?? 0 } })
  }
  // 发际的碎发，梳向髻的方向
  const B: V3 = back ? [0, 0.06, -0.12] : [BUN.base[0] + at[0], BUN.base[1] + at[1], BUN.base[2] + at[2]], edge = (x: number, y: number, z: number) => y - line(Math.atan2(x, z + 0.005))
  const fringe: Tuft = { n: covered ? 90 : 420, a: [0, 2.6], y: [-0.08, 0.09], width: 0.00034, rise: 0.1, seg: 2, stray: 0.14, keep: (x, y, z) => { const e = edge(x, y, z); return Math.exp(-(((e + 0.0015) / 0.0045) ** 2)) * (covered && y > 0.03 ? 0 : 1) }, dir: (x, y, z) => [B[0] - x, B[1] - y + 0.03, B[2] - z], len: () => 0.02 }
  const loose: Tuft = { n: 12, a: [0.5, 2.8], y: [-0.05, 0.075], width: 0.00026, rise: 0.3, seg: 4, sag: 0.5, stray: 0.6, keep: (x, y, z) => Math.abs(edge(x, y, z)) < 0.01 ? 1 : 0, dir: (x, y, z) => [B[0] - x + 0.05, B[1] - y, B[2] - z], len: () => 0.028 }
  const all = whiskers(h, f)
  add({ name: 'whiskers', mat: Mat.HAIR, f: () => 1, box: [0, 0, 0, 0, 0, 0], h: 1, tris: [], solid: false, bone: onHead, ao: 0.6, raw: lod => { const r = lod < 0 ? grow(skin, [...all, fringe, loose], base, h.seed) : lod === 0 ? grow(skin, all.filter((_, k) => k !== 1), base, h.seed, 0.3, 2.3) : lod === 1 && h.tache ? grow(skin, all.slice(2), base, h.seed, 0.045, 9) : null; return r && aged(r, h.gray ?? 0) } })
  const s = h.skew * 0.0016, warp = (p: V3): V3 => { const y = p[1] - HEAD_Y, k = smooth(-0.16, -0.06, y); return [p[0] + k * s * (Math.sin(y * 22 + h.seed) - 0.6 * smooth(-0.03, -0.09, y)) * 1.4, p[1] + k * s * p[0] * 14 * smooth(0.0, 0.05, p[2]), p[2] + k * s * p[0] * 9] }
  return { kind: 'soldier', lods: 2, parts, raws: [], radius: 0.4, warp }
}
