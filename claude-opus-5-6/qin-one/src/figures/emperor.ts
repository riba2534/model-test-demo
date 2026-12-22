/** 秦始皇：冕旒十二串玉珠，玄衣纁裳，十二章纹，极长的青铜剑 */
import { armParts, FACE, hairline, headParts, onHead, scalp } from './human.ts'
import { emptyRaw, faced, join, rigid, rod, type BoneFn, type FigureDef, type Part, type Raw } from './part.ts'
import { POSES } from './poses.ts'
import { ball, box, cap, Clay, cyl, ell, fn, loft, ring, smax, smooth, tube, type V3 } from './sdf.ts'
import { chest, lapel, moustache } from './soldier.ts'
import { chinCord, gownBody, headAt, onTorso, sash, wideSleeve } from './tailor.ts'
import { Bone, Mat } from './types.ts'

const BODY: [number, number, number, number][] = [[0.36, 0.3, 0.262, 0.004], [0.55, 0.272, 0.232, 0.004], [0.76, 0.236, 0.19, 0.004], [0.92, 0.2, 0.158, 0.004], [1.04, 0.184, 0.144, 0.004], [1.14, 0.184, 0.14, 0.004], [1.25, 0.19, 0.138, 0.004], [1.34, 0.186, 0.128, 0], [1.4, 0.162, 0.111, -0.006], [1.445, 0.112, 0.092, -0.012], [1.475, 0.081, 0.078, -0.015], [1.5, 0.071, 0.071, -0.018]]
const SKIRT: [number, number, number, number][] = [[0.004, 0.325, 0.31, -0.03], [0.1, 0.302, 0.283, -0.018], [0.35, 0.272, 0.238, 0], [0.6, 0.24, 0.2, 0.004]]
const folds = (y: number, a: number, lo: number, hi: number) => { const g = smooth(hi, lo, y); return g * (0.011 * Math.sin(a * 8 + 1.1 * Math.sin(a * 3)) + 0.006 * Math.sin(a * 15 + 2.2) + 0.003 * Math.sin(a * 27)) }
const robeBone: BoneFn = (x, y, _z, o) => {
  if (y > 0.92) { o[0] = Bone.TORSO; o[1] = Bone.ROOT; o[2] = 1 - smooth(0.92, 1.06, y); return }
  o[0] = Bone.ROOT; o[1] = x > 0 ? Bone.THIGH_L : Bone.THIGH_R; o[2] = smooth(0.96, 0.5, y) * smooth(0, 0.16, Math.abs(x)) * 0.55
}

/** 冕板：前低后高，前缘略圆；y 随 z 倾斜 */
const BOARD = { y: 0.186, tilt: 0.075, x: 0.094, z0: -0.205, z1: 0.205 }
const boardY = (z: number) => BOARD.y - z * BOARD.tilt

function crown(): { body: Clay; board: Clay; pin: Clay; band: Clay } {
  const body = new Clay().add(ell([0, 0.105, -0.012], [0.0835, 0.06, 0.1])).add(cyl([0, 0.135, -0.012], 0.058, 0.046, 0.01), 0.03).shape((x, y, z, d) => { void x; return Math.max(d, 0.062 - y + (z > 0 ? 0 : z * 0.35)) })
  const board = new Clay().add(fn((x, y, z) => {
    const e = z > 0 ? Math.max(Math.abs(x) - BOARD.x, Math.hypot(x * 0.35, z) - BOARD.z1) : Math.max(Math.abs(x) - BOARD.x, BOARD.z0 - z)
    return smax(e, Math.abs(y - boardY(z)) - 0.0065, 0.004)
  }, [-0.105, 0.16, -0.215, 0.105, 0.215, 0.215]))
  const pin = new Clay().add(cap([-0.135, 0.108, -0.02], [0.128, 0.108, -0.02], 0.0048, 0.0048)).add(ball([-0.137, 0.108, -0.02], 0.0085), 0.004).add(ball([0.13, 0.108, -0.02], 0.007), 0.004)
  // 充耳
  pin.add(ball([0.093, -0.008, 0.012], 0.0085), 0, true)
  const band = new Clay().add(ring([0, 0.073, -0.012], 0.0835, 0.0042, [-6, 0, 0], 1, 1.19, 2.2)).add(ell([0, 0.092, 0.093], [0.018, 0.016, 0.006]), 0.004)
  return { body, board, pin, band }
}

/** 旒：前后各十二串，每串九珠 */
function strings(lod: number): Raw | null {
  const r = emptyRaw(), H = headAt[1], hb = Bone.HEAD
  for (const front of [1, -1]) for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * 0.0158, z = front > 0 ? Math.sqrt(BOARD.z1 ** 2 - (x * 0.35) ** 2) - 0.006 : BOARD.z0 + 0.006, y = H + boardY(z) - 0.006, n = 10, gap = 0.0128
    if (lod > 0) { const o = r.pos.length / 3; for (const [dx, dy] of [[-0.003, 0], [0.003, 0], [0.003, -n * gap], [-0.003, -n * gap]] as const) { r.pos.push(x + dx, y + dy, z); r.nor.push(0, 0.2, front); r.rig.push(hb, hb, 0, Mat.JADE); r.paint.push(255, 0, Math.round(-dy / (n * gap) * 255), 0) } r.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); continue }
    const add = (m: Raw) => { const o = r.pos.length / 3; r.pos.push(...m.pos); r.nor.push(...m.nor); r.rig.push(...m.rig); r.paint.push(...m.paint); r.idx.push(...m.idx.map(v => v + o)) }
    const st = rod([x, y, z], [x, y - n * gap, z], () => 0.0009, 3, 1, [hb, hb, 0], Mat.CORD)
    for (let k = 0; k < st.pos.length / 3; k++) st.paint[k * 4 + 2] = k < 3 ? 0 : 255
    add(st)
    for (let k = 0; k < n; k++) {
      const c: V3 = [x, y - gap * (k + 0.62), z], o = r.pos.length / 3, v: V3[] = [[0, 1, 0], [0, -1, 0]]
      for (let j = 0; j < 4; j++) v.push([Math.cos(j * 1.5708 + 0.4), 0, Math.sin(j * 1.5708 + 0.4)])
      for (const q of v) { r.pos.push(c[0] + q[0] * 0.0052, c[1] + q[1] * 0.0052, c[2] + q[2] * 0.0052); r.nor.push(...q); r.rig.push(hb, hb, 0, Mat.JADE); r.paint.push(255, k % 3 === 2 ? 255 : 0, Math.round((k + 0.6) / n * 255), 0) }
      for (let j = 0; j < 4; j++) { const p = o + 2 + j, q = o + 2 + (j + 1) % 4; r.idx.push(o, q, p, o + 1, p, q) }
    }
  }
  return faced(r)
}

const unitOf = (d: V3): V3 => { const l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] }
/** 剑：格、茎、首与带脊的长剑身，握于右手 */
function sword(lod: number): Raw | null {
  const { H, prop } = POSES.emperor.R, u = unitOf(prop!), at = (t: number): V3 => [H[0] + u[0] * t, H[1] + u[1] * t, H[2] + u[2] * t], g: [number, number, number] = [Bone.FLAG_R, Bone.FLAG_R, 0], r: Raw[] = []
  // 剑身：菱形截面，两度收腰
  const seg = lod ? 2 : 14, L = 1.17, side = unitOf([-u[2], 0, u[0]]), nrm: V3 = [u[1] * side[2] - u[2] * side[1], u[2] * side[0] - u[0] * side[2], u[0] * side[1] - u[1] * side[0]], b = emptyRaw()
  const face = (p: V3[], n: V3, t: number[]) => { const o = b.pos.length / 3; p.forEach((q, i) => { b.pos.push(...q); b.nor.push(...n); b.rig.push(...g, Mat.BRONZE); b.paint.push(255, 255, Math.round(t[i]! * 255), 0) }); b.idx.push(o, o + 1, o + 2, o, o + 2, o + 3) }
  const width = (t: number) => t > 0.97 ? 0.018 * (1 - t) / 0.03 : 0.0225 - 0.0045 * t + 0.0018 * Math.cos(t * 9)
  for (let i = 0; i < seg; i++) {
    const t0 = i === seg - 1 ? 0.97 : i / (seg - 1) * 0.97, t1 = i === seg - 1 ? 1 : (i + 1) / (seg - 1) * 0.97, a = at(0.095 + L * t0), c = at(0.095 + L * t1), w0 = width(t0), w1 = width(t1), h0 = 0.0055 * (1 - 0.4 * t0), h1 = t1 >= 1 ? 0 : 0.0055 * (1 - 0.4 * t1)
    for (const s of [1, -1]) for (const f of [1, -1]) {
      const e = (p: V3, w: number): V3 => [p[0] + side[0] * w * s, p[1] + side[1] * w * s, p[2] + side[2] * w * s], m = (p: V3, h: number): V3 => [p[0] + nrm[0] * h * f, p[1] + nrm[1] * h * f, p[2] + nrm[2] * h * f]
      const n = unitOf([nrm[0] * f + side[0] * s * 0.28, nrm[1] * f + side[1] * s * 0.28, nrm[2] * f + side[2] * s * 0.28])
      face([m(a, h0), e(a, w0), e(c, w1), m(c, h1)], n, [t0, t0, t1, t1])
    }
  }
  r.push(faced(b))
  r.push(rod(at(-0.12), at(0.085), t => 0.0125 + 0.0025 * Math.sin(t * 15), lod ? 4 : 8, lod ? 1 : 12, g, Mat.CORD))
  if (!lod) {
    r.push(rod(at(-0.142), at(-0.12), t => t < 0.3 ? 0.021 : t < 0.7 ? 0.024 : 0.014, 10, 3, g, Mat.JADE, true))
  }
  return join(r)
}
/** 剑格与剑首：小块实体 */
function guard(): Clay {
  const { H, prop } = POSES.emperor.R, u = unitOf(prop!), p: V3 = [H[0] + u[0] * 0.088, H[1] + u[1] * 0.088, H[2] + u[2] * 0.088], s = unitOf([-u[2], 0, u[0]])
  return new Clay().add(cap([p[0] - s[0] * 0.028, p[1], p[2] - s[2] * 0.028], [p[0] + s[0] * 0.028, p[1], p[2] + s[2] * 0.028], 0.0115, 0.0115, u, 0.8))
}

/** 腰间漆鞘，剑身已在手中 */
const SHEATH: [V3, V3] = [[0.185, 1.075, 0.115], [0.4, 0.13, -0.8]]
function sheath(): Clay {
  const [a, b] = SHEATH
  return new Clay().add(cap(a, b, 0.032, 0.025, [1, 0.12, 0.1], 0.42))
}

function parts(): Part[] {
  const list: Part[] = [], add = (p: Part) => list.push(p), P = POSES.emperor, { body, board, pin, band } = crown()
  list.push(...headParts({ ...FACE, jaw: 1.02, cheek: 1.03, bone: 1.1, brow: 1.3, noseL: 1.03, noseH: 1.7, hook: 0.35, noseW: 1.04, lip: 0.95, eye: 0.86, slant: 8, deep: 1.05, chin: 1.12, age: 0.8, stubble: 0.35 }, { tris: [4500, 230], neck: 1.06 }))
  const sc = scalp(hairline(0.08, 0.042))
  add({ name: 'scalp', mat: Mat.HAIR, f: sc.build(), box: sc.box, h: 0.004, tris: [620, 40], at: headAt, bone: onHead, margin: 0.003 })
  add({ name: 'crownBody', mat: Mat.LEATHER, f: body.build(), box: body.box, h: 0.004, tris: [420, 40], at: headAt, bone: onHead, margin: 0.004, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'board', mat: Mat.LEATHER, f: board.build(), box: board.box, h: 0.0042, tris: [360, 24], at: headAt, bone: onHead, eps: 0.0024, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  add({ name: 'pin', mat: Mat.JADE, f: pin.build(), box: pin.box, h: 0.0026, tris: [360, 0], at: headAt, bone: onHead, margin: 0.002, paint: (x, _y, _z, p) => { p[0] = Math.abs(x) < 0.1 ? 1 : 0 } })
  add({ name: 'crownBand', mat: Mat.BRONZE, f: band.build(), box: band.box, h: 0.003, tris: [420, 30], at: headAt, bone: onHead, margin: 0.002 })
  const cc = chinCord(0.0042, 0.09)
  add({ name: 'chin', mat: Mat.CORD, f: cc.build(), box: cc.box, h: 0.0026, tris: [420, 0], at: headAt, bone: onHead, margin: 0.0015 })
  // 髭与长髯
  const mo = moustache(1.12, 1.25), bd = new Clay()
  // 颏下一把由细缕攒成，两颐各一小把
  bd.add(tube([[0, -0.081, 0.0805], [0, -0.1, 0.0775], [0, -0.13, 0.072]], [0.004, 0.0115, 0.006]), 0.006)
  for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.0025 + 0.0075 * Math.sqrt(i / 9), x = Math.cos(a) * r, z = Math.sin(a) * r * 0.7, l = 0.075 + 0.045 * Math.abs(Math.sin(i * 1.7)); bd.add(tube([[x, -0.1, 0.074 + z], [x * 1.15, -0.1 - l * 0.55, 0.071 + z], [x * 0.7 + 0.004 * Math.sin(i), -0.1 - l, 0.08 + z * 0.6]], [0.0052, 0.0042, 0.0007]), 0.0035) }
  for (let i = 0; i < 4; i++) { const w = i * 0.0055; bd.add(tube([[0.026 + w, -0.082 + w * 0.6, 0.066 - w * 0.7], [0.027 + w, -0.108 + w * 0.5, 0.063 - w * 0.5], [0.022 + w * 0.6, -0.138 + w * 1.4, 0.07 - w * 0.3]], [0.0032, 0.0036, 0.0006]), 0.004, true) }
  add({ name: 'moustache', mat: Mat.HAIR, f: mo.build(), box: mo.box, h: 0.0015, tris: [260, 14], at: headAt, bone: onHead, margin: 0.001, eps: 0.0006 })
  add({ name: 'beard', mat: Mat.HAIR, f: bd.build(), box: bd.box, h: 0.002, tris: [680, 40], at: headAt, bone: onHead, margin: 0.001 })
  // 玄衣
  const up = gownBody(BODY, 0.002).shape((x, y, z, d) => d - folds(y, Math.atan2(x, z), 0.36, 0.98)).sub(loft([[0.3, 0.29, 0.25, 0.004], [0.42, 0.268, 0.23, 0.004]], 0.02, (y, a) => folds(y, a, 0.36, 0.98)), 0.004)
  add({ name: 'gown', mat: Mat.ROBE, f: up.build(), box: up.box, h: 0.0095, tris: [2350, 280], bone: robeBone, margin: 0.012, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.4 - y) * 4 } })
  // 纁裳与蔽膝
  const sk = new Clay().add(loft(SKIRT, 0.008, (y, a) => folds(y, a, 0, 0.7) * 1.3)).sub(loft([[-0.05, 0.3, 0.285, -0.03], [0.1, 0.28, 0.26, -0.018]], 0.02, (y, a) => folds(y, a, 0, 0.7) * 1.3), 0.004)
  add({ name: 'skirt', mat: Mat.SILK, f: sk.build(), box: sk.box, h: 0.011, tris: [1440, 170], bone: robeBone, margin: 0.014, paint: (_x, y, _z, p) => { p[2] = 0.5 + (0.035 - y) * 4 } })
  const gf = up.build(), apron = (x: number, y: number, z: number) => { const d = gf(x, y, z), w = 0.075 + (1.0 - y) * 0.055; return smax(smax(d - 0.014, -0.008 - d, 0.004), Math.max(Math.abs(x) - w, y - 1.0, 0.4 - y, 0.03 - z), 0.004) }
  add({ name: 'apron', mat: Mat.SILK, f: apron, box: [-0.13, 0.38, 0.02, 0.13, 1.02, 0.33], h: 0.0085, tris: [640, 50], bone: robeBone, margin: 0.02, paint: (x, y, _z, p) => { p[0] = 1; p[2] = 0.5 + Math.max(Math.abs(x) - (0.06 + (1.0 - y) * 0.055), 0.425 - y) * 6 } })
  // 大带、革带与绶
  const sa = sash(1.005, 1.085, BODY, 0.012), kb = new Clay().add(box([0, 1.046, 0.17], [0.03, 0.022, 0.008], 0.006)).add(box([0.085, 1.046, 0.158], [0.016, 0.017, 0.007], 0.005, [0, 28, 0]), 0, true)
  const ends = new Clay().add(cap([0.018, 1.0, 0.175], [0.024, 0.52, 0.25], 0.017, 0.021, [0, 0.15, 1], 0.34), 0, true).shape((x, y, z, d) => { void x; void z; return d - 0.0015 * Math.sin(y * 60) })
  add({ name: 'sash', mat: Mat.CORD, f: sa.build(), box: sa.box, h: 0.0065, tris: [440, 40], bone: onTorso, margin: 0.004 })
  add({ name: 'plaque', mat: Mat.JADE, f: kb.build(), box: kb.box, h: 0.0036, tris: [330, 0], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 0 } })
  add({ name: 'ends', mat: Mat.CORD, f: ends.build(), box: ends.box, h: 0.006, tris: [300, 24], bone: robeBone, margin: 0.004 })
  // 玉组佩
  const jp = new Clay()
  for (const [y, r] of [[0.9, 0.024], [0.78, 0.018], [0.66, 0.021]] as const) jp.add(ring([0.168, y, 0.146 + (0.9 - y) * 0.27], r * 0.7, r * 0.36, [90, 0, 18], 1, 1, 0.7), 0, true)
  jp.add(tube([[0.165, 1.01, 0.12], [0.168, 0.62, 0.222]], 0.0026), 0, true)
  add({ name: 'pendants', mat: Mat.JADE, f: jp.build(), box: jp.box, h: 0.0038, tris: [380, 0], bone: robeBone, margin: 0.003 })
  // 领与袖
  const yoke = BODY.slice(6)
  for (const [n, s, o, w, lift, linen] of [['lapelL', 1, 0.01, 0.062, -0.01, 0], ['lapelR', -1, 0.003, 0.062, -0.01, 0], ['innerL', 1, 0, 0.03, 0.024, 1], ['innerR', -1, -0.002, 0.03, 0.024, 1]] as const) {
    const c = lapel(s, o, w, BODY, lift, s > 0 && !linen ? 0.2 : 0.02, s > 0 && !linen ? 1.08 : 1.27)
    add({ name: n, mat: Mat.ROBE, f: c.build(), box: c.box, h: 0.0048, tris: linen ? [160, 0] : s > 0 ? [560, 130] : [340, 50], bone: onTorso, margin: 0.02, paint: (_x, _y, _z, p) => { p[0] = linen; p[2] = 1 } })
  }
  const ch = chest(yoke)
  add({ name: 'chest', mat: Mat.ROBE, f: ch.build(), box: ch.box, h: 0.008, tris: [90, 12], bone: onTorso, margin: 0.003, paint: (_x, _y, _z, p) => { p[0] = 1; p[2] = 1 } })
  add(wideSleeve(P.L, 1, { name: 'sleeveL', drop: 0.4, tris: [1750, 160], r: [0.07, 0.078, 0.07], h: 0.0085 }))
  add(wideSleeve(P.R, -1, { name: 'sleeveR', drop: 0.36, tris: [1750, 160], r: [0.07, 0.078, 0.07], h: 0.0085 }))
  const u = unitOf(P.R.prop!)
  list.push(...armParts({ ...P.R, prop: Bone.FLAG_R, hand: { fwd: [0.2, -0.62, 0.76], up: [-u[0], -u[1], -u[2]] } }, Bone.TORSO, Bone.ARM_R, Bone.FORE_R, { pair: false, name: 'R' }).slice(1).map(p => ({ ...p, tris: p.name.startsWith('fist') ? [620, 36] : [70, 0] })))
  list.push(...armParts({ S: P.L.S, E: P.L.E, H: P.L.H, hand: { fwd: [-0.1, -0.75, 0.62], up: [0, 0.55, 0.8], open: 0.5 } }, Bone.TORSO, Bone.ARM_L, Bone.FORE_L, { pair: false, name: 'L' }).slice(1).map(p => ({ ...p, tris: p.name.startsWith('fist') ? [620, 36] : [70, 0] })))
  const gd = guard(), sh = sheath()
  add({ name: 'guard', mat: Mat.BRONZE, f: gd.build(), box: gd.box, h: 0.0032, tris: [180, 12], bone: rigid(Bone.FLAG_R), solid: false })
  add({ name: 'sheath', mat: Mat.LEATHER, f: sh.build(), box: sh.box, h: 0.0065, tris: [320, 24], bone: rigid(Bone.ROOT), margin: 0.01, paint: (_x, _y, _z, p) => { p[1] = 1 } })
  const [a, b] = SHEATH, on = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], ft = new Clay()
  for (const [t, w] of [[0.002, 0.014], [0.25, 0.018], [0.3, 0.012], [0.97, 0.03]] as const) ft.add(cap(on(t), on(t + w), 0.0338 - 0.006 * t, 0.0338 - 0.006 * t, [1, 0.12, 0.1], 0.45))
  add({ name: 'fittings', mat: Mat.BRONZE, f: ft.build(), box: ft.box, h: 0.005, tris: [360, 0], bone: rigid(Bone.ROOT), margin: 0.004 })
  // 赤舄翘头
  const so = new Clay().add(ell([0.105, 0.024, 0.245], [0.046, 0.026, 0.075], [-6, 6, 0])).add(ell([0.108, 0.042, 0.3], [0.036, 0.026, 0.014], [-30, 6, 0]), 0.02)
  add({ name: 'shoe', mat: Mat.CORD, f: so.build(), box: so.box, h: 0.006, tris: [170, 20], bone: rigid(Bone.SHIN_L), pair: true, margin: 0.006 })
  return list
}

export const emperor = (): FigureDef => ({ kind: 'emperor', lods: 2, parts: parts(), raws: [{ name: 'strings', raw: strings }, { name: 'sword', raw: sword }], radius: 1.8 })
