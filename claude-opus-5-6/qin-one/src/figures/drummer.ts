/** 鼓手：赤帻、短褐、半臂，双手鼓槌 */
import { armParts, FACE, hairline, headParts, HEAD_Y, limbBone, mix3, onHead, scalp } from './human.ts'
import { join, rod, rigid, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { cap, Clay, ell, fn, loft, ring, smooth, tube, type V3 } from './sdf.ts'
import { bodyParts, goatee, lapel, moustache, skirt, skirtBone, torsoBone } from './soldier.ts'
import { gownBody, headAt, onTorso, TORSO, wider } from './tailor.ts'
import { Bone, Mat } from './types.ts'

const P = POSES.drummer.L, BODY = wider(TORSO, 0.006)
const unit = (d: V3): V3 => { const l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] }
/** 槌：握于拳中，沿 prop 伸出 0.42 米 */
const U = unit(P.prop!), on = (t: number): V3 => [P.H[0] + U[0] * t, P.H[1] + U[1] * t, P.H[2] + U[2] * t]
function stick(lod: number): Raw | null {
  const g: [number, number, number] = [Bone.FLAG_L, Bone.FLAG_L, 0], one = rod(on(-0.1), on(0.36), t => 0.0118 - 0.002 * t, lod ? 5 : 10, lod ? 1 : 4, g, Mat.WOOD, true), n = one.pos.length / 3
  const m = { pos: one.pos.map((v, i) => i % 3 ? v : -v), nor: one.nor.map((v, i) => i % 3 ? v : -v), rig: one.rig.map((v, i) => i % 4 < 2 ? Bone.FLAG_R : v), paint: one.paint.slice(), idx: [] as number[] }
  for (let i = 0; i < one.idx.length; i += 3) m.idx.push(one.idx[i]!, one.idx[i + 2]!, one.idx[i + 1]!)
  void n
  return join([one, m])
}

function headcloth(): { wrap: Clay; tails: Clay } {
  const line = hairline(0.066, 0.036, -0.045), wrap = scalp(line, 0.0105)
  // 顶上隆起的「屋」与压在额前的一圈颜题
  wrap.add(ell([-0.004, 0.112, -0.022], [0.052, 0.034, 0.056]), 0.03).add(cap([-0.004, 0.122, -0.034], [-0.004, 0.134, -0.042], 0.029, 0.024), 0.022)
  wrap.add(ring([0, 0.06, -0.01], 0.0815, 0.0062, [-9, 0, 0], 1, 1.2, 2.4), 0.006)
  // 斜向的裹褶，近额处收成平整的一道
  wrap.shape((x, y, z, d) => { const t = (y * 0.9 + x * 0.42 - z * 0.12) / 0.0165, f = t - Math.floor(t); return d - 0.0034 * (1 - f) * smooth(0, 0.18, f) * smooth(0.068, 0.082, y) })
  const tails = new Clay().add(ell([0, 0.042, -0.118], [0.017, 0.013, 0.013])).add(tube([[0.004, 0.04, -0.122], [0.022, 0.012, -0.138], [0.03, -0.045, -0.132], [0.026, -0.1, -0.122]], [0.0095, 0.012, 0.0135, 0.008]), 0.004).add(tube([[-0.004, 0.04, -0.122], [-0.024, 0.02, -0.136], [-0.036, -0.02, -0.134], [-0.04, -0.068, -0.118]], [0.0095, 0.012, 0.0135, 0.008]), 0.004)
  tails.shape((_x, y, _z, d) => d - 0.0012 * Math.sin(y * 260))
  return { wrap, tails }
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), { wrap, tails } = headcloth()
  list.push(...headParts({ ...FACE, jaw: 1.1, cheek: 1.06, bone: 1.12, brow: 1.3, noseW: 1.16, noseL: 0.98, lip: 1.15, eye: 0.95, slant: 4, chin: 1.12, age: 0.55, stubble: 0.6 }, { tris: [4600, 240], neck: 1.07 }))
  const sc = scalp(hairline(0.076, 0.036), 0.005)
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.0042, tris: [300, 24], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'wrap', mat: Mat.SILK, f: wrap.build(), box: wrap.box, h: 0.0036, tris: [1800, 150], at: headAt, bone: onHead, margin: 0.004 })
  add({ name: 'tails', mat: Mat.SILK, f: tails.build(), box: tails.box, h: 0.0036, tris: [420, 34], at: headAt, bone: onHead, margin: 0.002 })
  const mo = moustache(0.95, 1.5), go = goatee(1.1)
  add({ name: 'moustache', mat: Mat.HAIR, f: mo.build(), box: mo.box, h: 0.0015, tris: [260, 14], at: headAt, bone: onHead, margin: 0.001, eps: 0.0006 })
  add({ name: 'goatee', mat: Mat.HAIR, f: go.build(), box: go.box, h: 0.0016, tris: [140, 12], at: headAt, bone: onHead, margin: 0.001 })
  // 短褐：上身开领，露出胸口
  const up = gownBody(BODY, 0.004).sub(fn((x, y, z) => z < 0 ? 0.05 : (Math.abs(x + 0.01) - (y - 1.31) * 0.46) * 0.9, [-0.12, 1.3, 0, 0.12, 1.52, 0.2]), 0.006).shape((x, y, z, d) => d - 0.0035 * Math.sin(y * 58 + x * 22 + z * 14) * smooth(1.3, 1.1, y))
  add({ name: 'body', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0085, tris: [1900, 190], bone: torsoBone, margin: 0.01 })
  const ch = new Clay().add(loft(BODY.map(([y, a, b, z]) => [y, a - 0.013, b - 0.013, z] as const), 0.01)).add(ell([0.07, 1.31, 0.082], [0.075, 0.055, 0.035], [-8, 14, 0]), 0.02, true).sub(cap([0, 1.36, 0.128], [0, 1.2, 0.13], 0.004), 0.016)
  add({ name: 'chest', mat: Mat.SKIN, f: ch.build(), box: ch.box, h: 0.0062, tris: [420, 34], bone: onTorso, margin: 0.004 })
  const sk = skirt(0.545, 1.02, 0.96)
  add({ name: 'skirt', mat: Mat.ROBE, f: sk.build(), box: sk.box, h: 0.009, tris: [1700, 170], bone: skirtBone, margin: 0.012, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.558 - y) * 4 } })
  for (const [n, s, o, reach, low] of [['lapelL', 1, 0.007, 0.17, 1.04], ['lapelR', -1, 0.001, 0.012, 1.27]] as const) {
    const c = lapel(s, o, 0.042, BODY, -0.012, reach, low)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: [520, s > 0 ? 120 : 44], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[2] = 1 } })
  }
  // 束腰的粗布带，前系结
  const sa = new Clay().add(loft([[0.985, 0.176, 0.134, 0.004], [1.02, 0.18, 0.138, 0.004], [1.055, 0.177, 0.134, 0.004]], 0.008, (y, a) => 0.0022 * Math.sin(y * 190 + a * 2.5))).add(ell([-0.03, 1.02, 0.146], [0.024, 0.02, 0.015]), 0.006)
    .add(tube([[-0.035, 1.012, 0.152], [-0.052, 0.93, 0.176], [-0.058, 0.83, 0.192]], [0.011, 0.015, 0.018]), 0.006).add(tube([[-0.02, 1.01, 0.154], [-0.014, 0.94, 0.178], [-0.016, 0.87, 0.19]], [0.011, 0.015, 0.018]), 0.006)
  add({ name: 'sash', mat: Mat.SILK, f: sa.build(), box: sa.box, h: 0.006, tris: [900, 80], bone: skirtBone, margin: 0.004 })
  // 半臂卷袖，小臂裸露
  list.push(...armParts({ S: P.S, E: P.E, H: P.H, r: [0.074, 0.066, 0.06], cuff: 0.215, fold: 1.4, trim: 0, tris: [900, 90], hand: { fwd: [-0.72, -0.12, 0.68], up: U }, prop: Bone.FLAG_L }, Bone.TORSO, Bone.ARM_L, Bone.FORE_L).filter(p => p.name !== 'wrist').map(p => p.name === 'fist' ? { ...p, tris: [560, 40] } : { ...p, margin: 0.03 }))
  const el = mix3(P.E, P.H, 0), W = mix3(P.E, P.H, 0.86), fa = new Clay().add(cap(mix3(P.S, P.E, 0.7), el, 0.045, 0.043)).add(cap(el, mix3(P.E, P.H, 0.35), 0.043, 0.0455), 0.03).add(cap(mix3(P.E, P.H, 0.35), W, 0.0455, 0.0285), 0.02).add(cap(W, mix3(P.E, P.H, 0.97), 0.0285, 0.027), 0.015)
  add({ name: 'forearm', mat: Mat.SKIN, f: fa.build(), box: fa.box, h: 0.006, tris: [420, 40], bone: limbBone(P.S, P.E, P.H, Bone.TORSO, Bone.ARM_L, Bone.FORE_L), pair: true, margin: 0.006 })
  const wb = new Clay().add(cap(mix3(P.E, P.H, 0.58), mix3(P.E, P.H, 0.86), 0.0425, 0.033)).shape((x, y, z, d) => { const f = unit([P.H[0] - P.E[0], P.H[1] - P.E[1], P.H[2] - P.E[2]]), t = (x - P.E[0]) * f[0] + (y - P.E[1]) * f[1] + (z - P.E[2]) * f[2]; return Math.max(d - 0.0016 * Math.sin(t * 420), 0.135 - t, t - 0.215) })
  add({ name: 'wristband', mat: Mat.LEATHER, f: wb.build(), box: wb.box, h: 0.0042, tris: [330, 24], bone: rigid(Bone.FORE_L), pair: true, margin: 0.003 })
  // 槌头：裹革
  const hd = new Clay().add(cap(on(0.335), on(0.385), 0.034, 0.036)).add(cap(on(0.3), on(0.335), 0.016, 0.022), 0.01)
  add({ name: 'mallet', mat: Mat.LEATHER, f: hd.build(), box: hd.box, h: 0.0055, tris: [300, 26], bone: rigid(Bone.FLAG_L), pair: true })
  const tie = new Clay().add(tube([on(0.312), on(0.318)], 0.021)).add(tube([on(-0.09), [on(-0.09)[0] + 0.004, on(-0.09)[1] - 0.06, on(-0.09)[2] - 0.004], [on(-0.09)[0] - 0.004, on(-0.09)[1] - 0.13, on(-0.09)[2]]], [0.004, 0.007, 0.0095]))
  add({ name: 'tassel', mat: Mat.CORD, f: tie.build(), box: tie.box, h: 0.0036, tris: [200, 12], bone: rigid(Bone.FLAG_L), pair: true, margin: 0.002 })
  for (const p of bodyParts()) if (p.name === 'legs' || p.name === 'shoe') add({ ...p, tris: p.name === 'legs' ? [620, 60] : [330, 24] })
  void HEAD_Y
  return list
}

export const drummer = (): FigureDef => ({ kind: 'drummer', lods: 2, parts: parts(), raws: [{ name: 'sticks', raw: stick }], radius: 1.6 })
