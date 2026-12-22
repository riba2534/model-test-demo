/** 人体公用部件：头脸、发、手。头部坐标以两眼连线中点高度为原点，+z 朝前，+x 为人物左侧 */
import type { BoneFn, Part } from './part.ts'
import { ball, cap, Clay, clamp, ell, fn, lerp, ring, smooth, tube, type Box, type F3, type V3 } from './sdf.ts'
import { Bone, Mat } from './types.ts'

export interface Face {
  /** 下颌宽 */ jaw: number
  /** 脸颊丰腴 */ cheek: number
  /** 颧骨 */ bone: number
  brow: number
  /** 鼻长、鼻宽、鼻梁高 */ noseL: number; noseW: number; noseH: number
  /** 鹰钩 */ hook: number
  lip: number
  /** 睑裂高与外眦上挑（度） */ eye: number; slant: number
  /** 眼窝深 */ deep: number
  chin: number
  /** 法令纹、眼袋与额纹 */ age: number
  /** 胡茬 */ stubble: number
  /** 双下巴 */ fat: number
  /** 眼以下的长度比、口裂宽度比；有须的脸保持 1，须的位置不随之移动 */ long: number; mouth: number
  /** 双眼皮折线深浅、两颊凹陷、外眦细纹 */ crease: number; gaunt: number; crow: number
}
export const FACE: Face = { jaw: 0.95, cheek: 0.98, bone: 1, brow: 1, noseL: 1, noseW: 1, noseH: 1, hook: 0, lip: 1, eye: 1, slant: 5, deep: 1, chin: 1, age: 0.35, stubble: 0.25, fat: 0, long: 1, mouth: 1, crease: 0.6, gaunt: 0, crow: 0.2 }

const EYE: V3 = [0.0312, 0, 0.0672]
const EYE_R = 0.0123

/** 睑裂形状：负值在裂内 */
function almond(x: number, y: number, f: Face): number {
  const s = Math.sin(f.slant * Math.PI / 180), c = Math.cos(f.slant * Math.PI / 180), u0 = x - EYE[0], v0 = y - EYE[1] + 0.0004
  const u = u0 * c + v0 * s, v = -u0 * s + v0 * c, w = 0.0146, hu = 0.0043 * f.eye, hl = 0.003 * f.eye
  const Ru = (w * w + hu * hu) / (2 * hu), Rl = (w * w + hl * hl) / (2 * hl)
  // 上睑最高点略偏内，下睑最低点略偏外
  return Math.max(Math.hypot(u + 0.0012, v + Ru - hu) - Ru, Math.hypot(u - 0.0012, v - Rl + hl) - Rl)
}

/** open 为假时不切睑裂，眼由着色器画出 */
/** 眼以下按 long 拉长时，由实际高度换回标准脸的高度 */
const faceY = (f: Face, y: number): number => y > -0.012 ? y : y > -0.012 - 0.098 * f.long ? -0.012 + (y + 0.012) / f.long : y + 0.098 * (f.long - 1)

function skull(f: Face, neck = 1, open = true): Clay {
  const c = new Clay(), m = f.mouth
  c.add(ell([0, 0.03, -0.01], [0.0735, 0.084, 0.093]))
  c.add(ell([0, 0.036, 0.03], [0.059, 0.05, 0.0565]), 0.03)
  c.add(ell([0, -0.036, 0.032], [0.0555 * f.cheek, 0.062, 0.05]), 0.03)
  // 下颌支、下颌体与颏
  c.add(cap([0.058, -0.015, -0.004], [0.052 * f.jaw, -0.058, 0.002], 0.016, 0.0155), 0.032, true)
  c.add(cap([0.0515 * f.jaw, -0.058, 0.004], [0.014, -0.0975, 0.058], 0.0165, 0.0145), 0.034, true)
  c.add(ell([0, -0.0985, 0.0655], [0.0185, 0.0135, 0.0125 * f.chin]), 0.024)
  // 颧骨与颧弓
  c.add(ell([0.0425, -0.0215, 0.0505], [0.019, 0.0125, 0.0165 * f.bone], [0, 38, -14]), 0.028, true)
  c.add(cap([0.053, -0.014, 0.043], [0.068, -0.007, 0], 0.0085, 0.0065), 0.028, true)
  // 颞窝
  c.sub(ell([0.0835, 0.022, 0.044], [0.012, 0.03, 0.03]), 0.03, true)
  // 眉弓
  c.add(cap([0.008, 0.0165, 0.0822], [0.045, 0.0165, 0.0645], 0.0085 * f.brow, 0.0072 * f.brow), 0.02, true)
  // 眼窝
  c.sub(ell([0.0335, 0.0005, 0.0935], [0.0225, 0.0125, 0.0165 * f.deep]), 0.015, true)
  // 眼袋与睑
  c.add(ball(EYE, 0.0142), 0.007, true)
  c.add(cap([0.021, 0.0068, 0.0775], [0.044, 0.0058, 0.0715], 0.0042, 0.0036), 0.006, true)
  c.add(cap([0.022, -0.0098, 0.0755], [0.042, -0.0095, 0.069], 0.0034 + 0.0012 * f.age, 0.003), 0.008, true)
  // 上睑的折线：睑缘之上一道浅沟，外侧略低
  c.sub(cap([0.0195, 0.0078, 0.0812], [0.0315, 0.0098, 0.0814], 0.0008), 0.0042 * f.crease, true).sub(cap([0.0315, 0.0098, 0.0814], [0.0455, 0.0062, 0.0735], 0.0008), 0.0042 * f.crease, true)
  if (f.gaunt) c.sub(ell([0.062, -0.046, 0.05], [0.013, 0.025, 0.02], [0, 40, -12]), 0.05 * f.gaunt, true)
  // 鼻：梁、尖、翼、小柱
  const nl = f.noseL, tip: V3 = [0, -0.0345 * nl, 0.1005 + 0.004 * f.noseH]
  c.add(cap([0, 0.0135, 0.0808 + 0.003 * f.noseH], [0, -0.012, 0.0885 + 0.0045 * f.noseH + 0.003 * f.hook], 0.0058, 0.0066), 0.014)
  c.add(cap([0, -0.012, 0.0885 + 0.0045 * f.noseH + 0.003 * f.hook], tip, 0.0068, 0.0082), 0.012)
  // 鼻背与面颊之间的芯：缺了它，高鼻梁的根部左右贯通
  c.add(cap([0, 0.002, 0.079], [0, -0.037 * nl, 0.0868], 0.0056, 0.0062), 0.006)
  c.add(ell([0.0112 * f.noseW, -0.0378 * nl, 0.0905 + 0.0022 * (f.noseH - 1)], [0.0072, 0.0066, 0.0102 + 0.0012 * (f.noseH - 1)], [0, 20, 0]), 0.0095 + 0.0025 * (f.noseH - 1), true)
  c.add(cap([0, -0.042 * nl, 0.099], [0, -0.0445 * nl, 0.0905], 0.0042, 0.0046), 0.005)
  c.sub(ell([0.0062 * f.noseW, -0.0462 * nl, 0.0955], [0.0032, 0.0036, 0.0056], [15, 18, 0]), 0.0025, true)
  // 法令
  c.sub(cap([0.0205, -0.04, 0.087], [0.031, -0.0625, 0.0745], 0.0022, 0.0018), 0.006 + 0.008 * f.age, true)
  // 口轮、唇
  c.add(ell([0, -0.066, 0.0705], [0.0285, 0.0205, 0.0175]), 0.018)
  c.sub(cap([0, -0.0475, 0.0955], [0, -0.056, 0.0945], 0.0021), 0.0055)
  c.add(cap([0.0035, -0.0608, 0.0885], [0.0245 * m, -0.0655, 0.0758], 0.0041 * f.lip, 0.0018), 0.005, true)
  c.add(cap([0, -0.071, 0.0868], [0.0215 * m, -0.067, 0.0765], 0.0047 * f.lip, 0.002), 0.005, true)
  c.sub(cap([0, -0.0656, 0.0945], [0.012, -0.0651, 0.0905], 0.0011), 0.0032, true)
  c.sub(cap([0.012, -0.0651, 0.0905], [0.0285 * m, -0.0664, 0.0755], 0.0011, 0.0009), 0.0034, true)
  // 嘴角的窝按脸面定深
  const g0 = c.build(), on = (g: F3, x: number, y: number): V3 => { let z = 0.12; for (let i = 0; i < 24; i++) z -= g(x, y, z) * 0.9; return [x, y, z] }, mc = on(g0, 0.0302 * m, -0.0667)
  c.sub(ell([mc[0], mc[1], mc[2] + 0.0016], [0.0032, 0.0034, 0.0038 * Math.min(1, 0.5 + f.age * 1.5)]), 0.0065 + 0.008 * Math.max(0, 0.3 - f.age), true)
  c.sub(ell([0, -0.083, 0.0865], [0.015, 0.0045, 0.0062]), 0.012)
  if (f.age > 0.5) {
    // 额纹贴着额面走
    const g = c.build(), at = (x: number, y: number): V3 => { const p = on(g, x, y); return [x, y, p[2] + 0.0004] }
    for (const y of [0.043, 0.0535]) for (const [a, b] of [[0, 0.013], [0.013, 0.025], [0.025, 0.034]] as const) c.sub(cap(at(a, y - a * 0.05), at(b, y - b * 0.05), 0.0005, b > 0.03 ? 0.0001 : 0.0005), 0.0034 * f.age, true)
  }
  // 睑裂切开，露出另一部件的眼球
  if (open) c.sub(fn((x, y, z) => z < 0.066 ? 0.02 : almond(x, y, f), [0.014, -0.008, 0.066, 0.048, 0.008, 0.09]), 0.0011, true)
  // 耳
  c.add(ell([0.0765, -0.003, -0.012], [0.0055, 0.0285, 0.0165], [-12, -22, 6]), 0.006, true)
  c.add(ring([0.0815, 0.001, -0.0145], 0.0178, 0.0032, [-12, -22, 96], 1.42, 0.86), 0.003, true)
  c.add(ell([0.0765, -0.0285, -0.0055], [0.005, 0.0085, 0.0075]), 0.006, true)
  c.sub(ell([0.0838, -0.004, -0.0095], [0.0062, 0.0105, 0.0078], [-12, -22, 6]), 0.004, true)
  c.add(cap([0.0765, -0.004, 0.0035], [0.0775, -0.0115, 0.002], 0.0032), 0.004, true)
  if (f.fat) c.add(ell([0, -0.118, 0.026], [0.045, 0.019 * f.fat, 0.042], [22, 0, 0]), 0.03).add(ell([0.043, -0.053, 0.033], [0.0145, 0.022, 0.021]), 0.034, true)
  // 颈与胸锁乳突肌
  c.add(cap([0, -0.075, -0.016], [0, -0.225, -0.028], 0.0505 * neck, 0.056 * neck), 0.024)
  c.add(cap([0.054, -0.045, -0.026], [0.013, -0.215, 0.026], 0.0095, 0.0085), 0.026, true)
  c.add(ell([0, -0.142, 0.0335], [0.0095, 0.0145, 0.0085]), 0.018)
  if (f.long === 1) return c
  const std = c.build(), b = c.box
  return new Clay().add(fn((x, y, z) => std(x, faceY(f, y), z), [b[0], b[1] - 0.1 * (f.long - 1), b[2], b[3], b[4], b[5]]))
}

/** 特写级的脸：额纹、鱼尾纹、眼下细纹与皮肤的不平整 */
function weathered(g: F3, f: Face): F3 {
  return (x, y, z) => {
    const d = g(x, y, z)
    if (z < 0.02 || d > 0.004 || d < -0.004) return d
    const m = Math.abs(x), w = Math.sin(x * 61 + y * 23) * 0.6 + Math.sin(x * 27 - y * 41 + 1) * 0.8, o = f.age * 0.7 + f.crow * 0.3
    let e = 0
    if (y > 0.026 && y < 0.078) e += o * 0.00042 * Math.max(0, Math.cos(y * 760 + w * 0.8 + m * m * 900)) ** 3 * smooth(0.027, 0.036, y) * smooth(0.078, 0.066, y) * smooth(0.052, 0.03, m)
    const cx = m - 0.0465, cy = y - 0.0005, r = Math.hypot(cx, cy)
    if (cx > 0) e += f.crow * 0.0006 * Math.max(0, Math.cos(Math.atan2(cy, cx) * 7.5 + w * 0.4)) ** 3 * smooth(0.003, 0.008, r) * smooth(0.027, 0.013, r) * smooth(1.3, 0.8, Math.abs(Math.atan2(cy, cx)))
    if (y < -0.0075 && y > -0.022) e += (f.age * 0.5 + 0.12) * 0.0004 * Math.max(0, Math.cos((y + (m - 0.031) ** 2 * 11) * 1500 + w * 0.6)) ** 2 * smooth(0.019, 0.01, Math.abs(m - 0.032))
    // 眉间
    if (m < 0.012 && y > 0.008 && y < 0.032) e += o * 0.0007 * Math.exp(-(((m - 0.0055 - w * 0.0004) / 0.0011) ** 2)) * smooth(0.008, 0.014, y) * smooth(0.032, 0.024, y)
    // 唇上的竖纹
    if (Math.abs(y + 0.066) < 0.01 && m < 0.025) e += 0.00016 * Math.max(0, Math.cos(x * 2600 + w)) * smooth(0.01, 0.005, Math.abs(y + 0.066))
    return d + e - 0.00016 * (Math.sin(x * 210 + y * 95 + w) + Math.sin(y * 260 - z * 170 + 2 * w))
  }
}
const headBone: BoneFn = (_x, y, z, o) => { o[0] = Bone.HEAD; o[1] = Bone.TORSO; o[2] = 1 - smooth(1.462, 1.545, y + clamp(z, 0, 0.08) * 0.45) }
/** 随头部整体运动 */
export const onHead: BoneFn = (_x, _y, _z, o) => { o[0] = Bone.HEAD; o[1] = Bone.HEAD; o[2] = 0 }

export const HEAD_Y = 1.66

/** 头脸与眼球。base 为头部原点 */
export function headParts(f: Face, o: { base?: V3; tris?: number[]; bone?: BoneFn; neck?: number; dy?: number; fine?: boolean } = {}): Part[] {
  const base = o.base ?? [0, HEAD_Y, 0], c = skull(f, o.neck), c1 = skull(f, o.neck, false), dy = base[1] - HEAD_Y
  const shift = (b: BoneFn): BoneFn => dy ? (x, y, z, r) => b(x, y - dy, z - base[2], r) : b
  const face: Part = {
      name: 'face', mat: Mat.SKIN, f: c.build(), box: c.box, h: 0.0027, tris: [o.tris?.[0] ?? 2500], at: base, bone: o.bone ?? shift(headBone), eps: 0.0011, margin: 0.004,
      weight: (x, y, z) => {
        x = Math.abs(x); y = faceY(f, y)
        if (z < 0.02) return x > 0.066 && y < 0.03 && y > -0.045 ? 1.6 : y < -0.12 ? 0.25 : 0.35
        const e = Math.hypot(x - 0.031, y * 1.5), m = Math.hypot(x * 0.55, y + 0.066), n = Math.hypot(x, (y + 0.036) * 0.8)
        return 1 + 11 * smooth(0.024, 0.012, e) + 7 * smooth(0.02, 0.008, m) + 4 * smooth(0.022, 0.01, n)
      },
      paint: (x0, y0, z, p) => {
        const x = Math.abs(x0), y = faceY(f, y0)
        if (z > 0.03) {
          const t = clamp(x / (0.028 * f.mouth), 0, 1), lo = -0.0752 + 0.0085 * t * t, hi = -0.0572 - 0.0068 * t - 0.0012 * smooth(0.12, 0, t)
          p[0] = x < 0.0285 * f.mouth ? smooth(-0.0012, 0.0016, Math.min(y - lo, hi - y)) : 0
          const a = almond(x, y, f), lash = a > -0.002 && y > EYE[1] - 0.002 ? smooth(0.0022, 0.0004, Math.abs(a)) * 0.8 : 0
          const beard = f.stubble * smooth(-0.045, -0.058, y) * smooth(0.05, 0.03, Math.abs(y + 0.082)) * (1 - p[0])
          p[1] = Math.max(lash, beard)
        } else p[1] = f.stubble * 0.8 * smooth(-0.03, -0.055, y) * smooth(-0.115, -0.095, y) * smooth(-0.01, 0.02, z)
        // 鼻尖、颧、耳泛红
        p[2] = Math.max(smooth(0.024, 0.004, Math.hypot(x, y + 0.034)) * (z > 0.07 ? 1 : 0), 0.7 * smooth(0.03, 0.008, Math.hypot(x - 0.046, y + 0.024)) * (z > 0.02 ? 1 : 0), x > 0.077 ? 0.8 : 0)
      },
    }
  if (o.fine) face.fine = { h: 0.0017, tris: 9000, f: weathered(c.build(), f), eps: 0.0007 }
  return [
    face,
    { ...face, name: 'face1', f: c1.build(), h: 0.0042, tris: [0, o.tris?.[1] ?? 280], eps: undefined, solid: false, ...(o.fine ? { fine: { h: 0.02, tris: 0 } } : {}) },
    { name: 'eye', mat: Mat.EYE, f: ball(EYE, EYE_R).f, box: ball(EYE, EYE_R).box, h: 0.0022, tris: [50], ...(o.fine ? { fine: { h: 0.0013, tris: 260 } } : {}), at: base, bone: o.bone ?? onHead, pair: true, margin: 0.0016, ao: 0.7 },
  ]
}

/** 第三级用的简头 */
export function plainHead(o: { base?: V3; tris?: number[]; bone?: BoneFn } = {}): Part {
  const base = o.base ?? [0, HEAD_Y, 0], dy = base[1] - HEAD_Y
  const c = new Clay().add(ell([0, 0.024, -0.008], [0.075, 0.088, 0.094])).add(ell([0, -0.045, 0.03], [0.056, 0.066, 0.055]), 0.03).add(cap([0, -0.002, 0.084], [0, -0.036, 0.1], 0.007, 0.013), 0.012).add(cap([0, -0.07, -0.016], [0, -0.21, -0.026], 0.052), 0.02)
  return { name: 'head2', mat: Mat.SKIN, f: c.build(), box: c.box, h: 0.011, tris: o.tris ?? [0, 0, 34], at: base, solid: false, bone: o.bone ?? ((x, y, z, r) => headBone(x, y - dy, z - base[2], r)),
    paint: (_x, _y, _z, p) => { p[2] = 0.3 } }
}

/** 发际线高度：t 为自正前方起的方位角（弧度） */
export function hairline(front: number, temple = 0.04, nape = -0.07): (t: number) => number {
  const K: [number, number][] = [[0, front], [0.55, front - 0.003], [0.95, temple + 0.012], [1.18, temple - 0.012], [1.36, -0.006], [1.58, 0.0], [1.78, 0.022], [2.05, 0.006], [2.35, -0.035], [2.75, nape], [3.2, nape - 0.004]]
  return t => { let i = 0; while (i < K.length - 2 && t > K[i + 1]![0]) i++; const [a, u] = K[i]!, [b, v] = K[i + 1]!, s = smooth(0, 1, clamp((t - a) / (b - a), 0, 1)) * 0.5 + clamp((t - a) / (b - a), 0, 1) * 0.5; return lerp(u, v, s) }
}

/** 贴头皮的发壳 */
export function scalp(line: (t: number) => number, thick = 0.0065): Clay {
  return new Clay().add(ell([0, 0.031, -0.011], [0.0735 + thick, 0.084 + thick, 0.093 + thick])).add(ell([0, 0.037, 0.03], [0.0585 + thick, 0.05 + thick, 0.057 + thick * 0.6]), 0.03)
    .shape((x, y, z, d) => { const t = Math.atan2(Math.abs(x), z + 0.005), e = (line(t) - y) * 0.75, k = 0.004; d += (thick - 0.0012) * smooth(0.022, -0.002, -e); const h = k - Math.abs(d - e); return Math.max(d, e) + (h > 0 ? h * h / (4 * k) : 0) })
}

/** 握杆的左拳：杆轴为局部 y，手背朝 +x，指尖绕前侧回到掌心，腕在后上方。open 松开手指（2 为自然舒展的手掌），point 伸直食指 */
export function fist(open = 0, point = 0): Clay {
  const c = new Clay(), g = open * 0.012, palm = open > 1
  c.add(ell([0.0185, 0.001, -0.018], [0.0135, 0.0365, 0.031], [0, -10, 0]))
  c.add(cap([0.012, 0.026, -0.04], [0.012, -0.018, -0.036], 0.0145, 0.0135), 0.012)
  for (let i = 0; i < 4; i++) {
    const y = [0.0275, 0.0092, -0.0092, -0.0268][i]!, r = [0.0094, 0.0097, 0.0093, 0.0082][i]!, w = [0, 0.0012, 0.0006, -0.0016][i]!
    if (point && i === 0) { c.add(tube([[0.0215, y, 0.006], [0.0185, y + 0.001, 0.045], [0.0165, y - 0.001, 0.07], [0.014, y - 0.004, 0.09]], [r, r * 0.93, r * 0.88, r * 0.78]), 0.003); continue }
    if (palm) { const l = [0.94, 1, 0.95, 0.76][i]!, k = i * 0.0022, e = y * 1.12; c.add(tube([[0.0215, y, 0.004], [0.0205 - k, e, 0.004 + 0.036 * l], [0.0125 - k * 2, e, 0.004 + 0.062 * l], [-0.0015 - k * 3, e * 0.96, 0.004 + 0.079 * l]], [r, r * 0.95, r * 0.88, r * 0.74]), 0.0028); continue }
    c.add(cap([0.0225, y, 0.0055 + w], [0.0135 + g, y - 0.0006, 0.0225 + w + g], r, r * 0.95), 0.0035)
    c.add(cap([0.0135 + g, y - 0.0006, 0.0225 + w + g], [-0.0105, y - 0.0014, 0.0215 + w + g], r * 0.95, r * 0.9), 0.0025)
    c.add(cap([-0.0105, y - 0.0014, 0.0215 + w + g], [-0.0195, y - 0.002, 0.0035 + g], r * 0.9, r * 0.8), 0.0025)
  }
  if (palm) return c.add(cap([0.002, 0.026, -0.038], [-0.009, 0.044, -0.008], 0.0125, 0.0105), 0.01).add(tube([[-0.009, 0.044, -0.008], [-0.0105, 0.05, 0.016], [-0.0085, 0.049, 0.037]], [0.0104, 0.0094, 0.0074]), 0.003)
  // 拇指压在食指上
  c.add(cap([0.002, 0.026, -0.036], [-0.0125, 0.0405, -0.011], 0.0125, 0.0105), 0.009)
  c.add(cap([-0.0125, 0.0405, -0.011], [-0.0085, 0.0425, 0.0125], 0.0102, 0.0092), 0.003)
  c.add(cap([-0.0085, 0.0425, 0.0125], [0.004, 0.0385, 0.0285], 0.0092, 0.0078), 0.0025)
  return c
}

/** 握杆的左拳：杆沿 y 过原点，腕在正后方。掌骨自腕散开到指节，四指绕杆收拢，拇指压在食指上 */
export function grip(): Clay {
  const c = new Clay()
  for (let i = 0; i < 4; i++) {
    const y = [0.0272, 0.0092, -0.0088, -0.0258][i]!, w = [0, 0.0018, 0.001, -0.0022][i]!, m: V3 = [0.0275 - i * 0.0008, y - 0.001, -0.0165 + w]
    c.add(cap([0.004, 0.017 - i * 0.0098, -0.05], m, 0.0132, 0.0106), 0.012)
    c.add(ell(m, [0.0108, 0.0092, 0.0112]), 0.006)
  }
  c.add(ell([0.006, 0, -0.026], [0.013, 0.027, 0.02]), 0.012)
  for (let i = 0; i < 4; i++) {
    const y = [0.0272, 0.0092, -0.0088, -0.0258][i]!, r = [0.0095, 0.0098, 0.0094, 0.0083][i]!, w = [0, 0.0018, 0.001, -0.0022][i]!, l = [0.96, 1, 0.97, 0.86][i]!
    const a: V3 = [0.0275 - i * 0.0008, y - 0.001, -0.0165 + w], b: V3 = [0.0205 * l, y - 0.0004, 0.0215 * l + w], d: V3 = [-0.0055, y - 0.0012, 0.0235 * l + w * 0.6], e: V3 = [-0.0168, y - 0.002, 0.0055]
    c.add(tube([a, mix3(a, b, 0.5), b], [r * 1.02, r * 0.95, r * 1.03]), 0.0042)
    c.add(tube([b, mix3(b, d, 0.5), d], [r * 1.02, r * 0.93, r * 0.96]), 0.0022)
    c.add(tube([d, mix3(d, e, 0.6), e], [r * 0.95, r * 0.88, r * 0.78]), 0.0022)
  }
  // 拇指球、拇指两节
  c.add(cap([-0.002, 0.016, -0.044], [-0.013, 0.033, -0.009], 0.0142, 0.0116), 0.012)
  c.add(tube([[-0.0135, 0.037, -0.008], [-0.0125, 0.0405, 0.004], [-0.0092, 0.0418, 0.0155]], [0.0108, 0.0094, 0.0101]), 0.005)
  return c.add(tube([[-0.0092, 0.0418, 0.0155], [-0.0005, 0.0405, 0.0265], [0.0085, 0.0375, 0.0325]], [0.0099, 0.0092, 0.0072]), 0.0024)
}

/** 把局部 z（指向）、y（拇指侧）转到给定方向，side < 0 时为右手 */
function posed(p: { f: F3; box: Box }, fwd: V3, up: V3, side: 1 | -1): { f: F3; box: Box } {
  const z = unit(fwd), d = up[0] * z[0] + up[1] * z[1] + up[2] * z[2], y = unit([up[0] - z[0] * d, up[1] - z[1] * d, up[2] - z[2] * d])
  const x: V3 = [(y[1] * z[2] - y[2] * z[1]) * side, (y[2] * z[0] - y[0] * z[2]) * side, (y[0] * z[1] - y[1] * z[0]) * side], R = Math.max(...p.box.map(Math.abs)) * 1.45
  return { f: (a, b, c) => p.f(a * x[0] + b * x[1] + c * x[2], a * y[0] + b * y[1] + c * y[2], a * z[0] + b * z[1] + c * z[2]), box: [-R, -R, -R, R, R, R] }
}

/** 一般姿势的手臂：肩 S、肘 E、拳心 H（左侧）。骨骼权重按到肘平分面的距离过渡 */
interface ArmSpec { S: V3; E: V3; H: V3; r?: [number, number, number]; tris?: number[]; mat?: number; flare?: number; fold?: number; rigid?: boolean; trim?: number; cuff?: number
  /** 手的朝向与松紧；prop 为手中物的骨骼 */
  hand?: { fwd: V3; up: V3; open?: number; point?: number }; prop?: number }
export const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
export const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export function limbBone(S: V3, E: V3, H: V3, root: number, up: number, lo: number, span = 0.05): BoneFn {
  const u = unit(sub3(E, S)), v = unit(sub3(H, E)), n = unit([u[0] + v[0], u[1] + v[1], u[2] + v[2]])
  return (x, y, z, o) => {
    const e = smooth(-span, span, (x - E[0]) * n[0] + (y - E[1]) * n[1] + (z - E[2]) * n[2])
    if (e > 0) { o[0] = up; o[1] = lo; o[2] = e; return }
    o[0] = root; o[1] = up; o[2] = smooth(-0.045, 0.05, (x - S[0]) * u[0] + (y - S[1]) * u[1] + (z - S[2]) * u[2] + Math.max(0, (x - S[0]) * (Math.sign(S[0]) || 1)) * 0.6)
  }
}
/** 袖：可带宽袖口 */
function sleeveOf(a: ArmSpec): { clay: Clay; cuff: V3 } {
  const [r0, r1, r2] = a.r ?? [0.066, 0.057, 0.05], u = unit(sub3(a.H, a.E)), l = Math.hypot(...sub3(a.H, a.E)), q0 = a.cuff ?? 0.075, w: V3 = [a.E[0] + u[0] * (l - q0), a.E[1] + u[1] * (l - q0), a.E[2] + u[2] * (l - q0)]
  const sx = Math.sign(a.S[0]) || 1, c = new Clay().add(cap(a.S, a.E, r0, r1)).add(cap([a.S[0] - sx * 0.085, a.S[1] + 0.03, a.S[2] - 0.006], [a.S[0] - sx * 0.02, a.S[1] + 0.004, a.S[2]], r0 * 0.66, r0 * 0.88), 0.05).add(cap(a.E, w, r1, r2), 0.035), k = a.fold ?? 1
  c.shape((x, y, z, d) => {
    const e = Math.exp(-((x - a.E[0]) ** 2 + (y - a.E[1]) ** 2 + (z - a.E[2]) ** 2) / 0.0064), q = (x - a.E[0]) * u[0] + (y - a.E[1]) * u[1] + (z - a.E[2]) * u[2]
    return d - 0.004 * k * e * Math.sin(y * 130 + z * 70 + x * 40) - 0.0024 * k * Math.sin(q * 85 + x * 30) * (1 - e)
  })
  c.shape((x, y, z, d) => Math.max(d, (x - w[0]) * u[0] + (y - w[1]) * u[1] + (z - w[2]) * u[2]))
  c.sub(cap([w[0] + u[0] * 0.012, w[1] + u[1] * 0.012, w[2] + u[2] * 0.012], [w[0] + u[0] * 0.05, w[1] + u[1] * 0.05, w[2] + u[2] * 0.05], r2 - 0.016), 0.004)
  return { clay: c, cuff: w }
}
export function armParts(a: ArmSpec, root: number, up: number, lo: number, o: { pair?: boolean; name?: string; hand?: boolean } = {}): Part[] {
  const { clay, cuff } = sleeveOf(a), pair = o.pair ?? true, n = o.name ?? '', bone = a.rigid ? ((_x, _y, _z, r) => { r[0] = root; r[1] = root; r[2] = 0 }) as BoneFn : limbBone(a.S, a.E, a.H, root, up, lo), u = unit(sub3(a.H, a.E))
  const t = a.tris ?? [245, 48, 12]
  const list: Part[] = [{ name: 'sleeve' + n, mat: a.mat ?? Mat.ROBE, f: clay.build(), box: clay.box, h: 0.008, tris: t, bone, pair, paint: (x, y, z, p) => { p[2] = a.trim === 0 ? 0 : 0.5 + ((x - cuff[0]) * u[0] + (y - cuff[1]) * u[1] + (z - cuff[2]) * u[2] + (a.trim ?? 0.018)) * 6 } }]
  if (o.hand !== false) {
    const s = Math.sign(a.H[0]) || 1, fi = fist(a.hand?.open, a.hand?.point), lone: BoneFn = (_x, _y, _z, r) => { r[0] = a.rigid ? root : lo; r[1] = r[0]; r[2] = 0 }
    const held: BoneFn = a.prop === undefined ? lone : (_x, _y, _z, r) => { r[0] = lo; r[1] = a.prop!; r[2] = 0.7 }
    const wr = new Clay().add(cap([cuff[0] - u[0] * 0.05, cuff[1] - u[1] * 0.05, cuff[2] - u[2] * 0.05], mix3(cuff, a.H, 0.75), 0.0265, 0.024))
    const f = fi.build(), b = fi.box, ps = a.hand ? posed({ f, box: b }, a.hand.fwd, a.hand.up, s > 0 ? 1 : -1) : null
    list.push({ name: 'fist' + n, mat: Mat.SKIN, f: ps ? ps.f : s < 0 && !pair ? (x, y, z) => f(-x, y, z) : f, box: ps ? ps.box : s < 0 && !pair ? [-b[3], b[1], b[2], -b[0], b[4], b[5]] : b, h: 0.0034, tris: [230, 28, 0], at: a.H, bone: held, pair, margin: 0.004, eps: 0.0014 })
    list.push({ name: 'wrist' + n, mat: Mat.SKIN, f: wr.build(), box: wr.box, h: 0.005, tris: [40, 8, 0], bone: lone, pair, margin: 0.006 })
  }
  return list
}
