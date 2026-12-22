/** 部件：一块材质单一的曲面。人物由若干相互穿插的部件拼成，看不见的内侧在简化前剔除 */
import { compact, polygonize, simplify, type Tri } from './mesh.ts'
import { clamp, type Box, type F3, type V3 } from './sdf.ts'
import { Bone, type FigureKind } from './types.ts'

/** [主骨骼, 次骨骼, 次骨骼权重 0–1] */
type Rig = [number, number, number]
export type BoneFn = (x: number, y: number, z: number, out: Rig) => void

export interface Part {
  name: string
  mat: number
  f: F3
  box: Box
  /** 网格步长（米） */
  h: number
  /** 各级 LOD 的三角形预算（成对部件为单侧），0 为该级不出现 */
  tris: readonly number[]
  /** 特写级的步长与三角形预算，不写则沿用第 0 级。f 可以换成更细致的距离场 */
  fine?: { h: number; tris: number; f?: F3; eps?: number }
  bone: BoneFn
  /** 附加通道 [g, b, a]，0–1 */
  paint?: (x: number, y: number, z: number, out: [number, number, number]) => void
  weight?: F3
  /** 只雕左侧（+x），右侧镜像 */
  pair?: boolean
  at?: V3
  /** 作为实体参与遮蔽与内侧剔除，默认是 */
  solid?: boolean
  /** 被其他部件埋住多深才剔除，默认 0.008 */
  margin?: number
  /** 法线采样步长，默认随三角形大小 */
  eps?: number | undefined
  /** 环境光遮蔽的强度 */
  ao?: number
}

export interface Raw { pos: number[]; nor: number[]; idx: number[]; rig: number[]; paint: number[] }
/** 一个部件的雕刻结果 */
export interface PartShots { fine: Raw | null; lods: (Raw | null)[] }
type Loose = { [K in keyof Raw]: ArrayLike<number> }
export const emptyRaw = (): Raw => ({ pos: [], nor: [], idx: [], rig: [], paint: [] })

/** 直接给出几何的部件：旗、杆、缨带等。lod 为 -1 时是特写级 */
export interface RawPart { name: string; raw: (lod: number) => Raw | null }

export interface FigureDef {
  kind: FigureKind
  lods: number
  parts: Part[]
  raws: RawPart[]
  /** 最远一级的手工简模 */
  far?: () => Raw
  radius: number
}

const SWAP = new Map<number, number>([
  [Bone.ARM_L, Bone.ARM_R], [Bone.FORE_L, Bone.FORE_R], [Bone.THIGH_L, Bone.THIGH_R], [Bone.SHIN_L, Bone.SHIN_R], [Bone.FLAG_L, Bone.FLAG_R],
  [Bone.FL_UP, Bone.FR_UP], [Bone.FL_LO, Bone.FR_LO], [Bone.HL_UP, Bone.HR_UP], [Bone.HL_LO, Bone.HR_LO],
])
const mirrorBone = (b: number) => SWAP.get(b) ?? b
export const rigid = (b: number): BoneFn => (_x, _y, _z, o) => { o[0] = b; o[1] = b; o[2] = 0 }

/** 整组部件平移，骨骼函数仍按原坐标求值 */
export const lifted = (parts: Part[], d: V3): Part[] => parts.map(p => {
  const a = p.at ?? [0, 0, 0], b = p.bone
  return { ...p, at: [a[0] + d[0], a[1] + d[1], a[2] + d[2]] as V3, bone: (x, y, z, o) => b(x - d[0], y - d[1], z - d[2], o) }
})

const pack = (n: number) => Math.round(clamp(n, 0, 1) * 255)

/** 场景距离：所有实体部件的并 */
function sceneOf(def: FigureDef): F3 {
  const S = def.parts.filter(p => p.solid !== false).map(p => { const b = p.box, a = p.at ?? [0, 0, 0]; return { f: p.f, pair: !!p.pair, a, cx: (b[0] + b[3]) / 2, cy: (b[1] + b[4]) / 2, cz: (b[2] + b[5]) / 2, hx: (b[3] - b[0]) / 2, hy: (b[4] - b[1]) / 2, hz: (b[5] - b[2]) / 2 } })
  return (x, y, z) => {
    let d = 0.5
    for (const s of S) {
      const px = (s.pair ? Math.abs(x) : x) - s.a[0], py = y - s.a[1], pz = z - s.a[2]
      const u = Math.max(Math.abs(px - s.cx) - s.hx, 0), v = Math.max(Math.abs(py - s.cy) - s.hy, 0), w = Math.max(Math.abs(pz - s.cz) - s.hz, 0)
      if (u * u + v * v + w * w >= d * d && d > 0) continue
      const e = s.f(px, py, pz)
      if (e < d) d = e
    }
    return d
  }
}

const AO_DIRS: [number, number, number][] = [[0, 0, 1], [0.8, 0, 0.6], [-0.4, 0.69, 0.6], [-0.4, -0.69, 0.6]]

function occlusion(sc: F3, x: number, y: number, z: number, nx: number, ny: number, nz: number, k: number): number {
  const s = nz < -0.9999 ? -1 : 1, a = -1 / (s + nz), b = nx * ny * a
  const tx = 1 + s * nx * nx * a, ty = s * b, tz = -s * nx, bx = b, by = s + ny * ny * a, bz = -ny
  let o = 0
  for (const [u, v, w] of AO_DIRS) {
    const dx = tx * u + bx * v + nx * w, dy = ty * u + by * v + ny * w, dz = tz * u + bz * v + nz * w
    let q = 1
    for (const t of [0.012, 0.035, 0.09, 0.2]) q = Math.min(q, 0.25 + 0.75 * clamp(sc(x + dx * t, y + dy * t, z + dz * t) / (t * (w > 0.9 ? 0.9 : 0.6)), -0.1, 1))
    o += q * (w > 0.9 ? 0.34 : 0.22)
  }
  // 越靠地面、朝下的面越暗
  o *= 0.72 + 0.28 * clamp(ny * 0.8 + 0.75, 0, 1)
  return clamp(1 - (1 - o) * k, 0, 1)
}

/** 雕刻一个部件的全部 LOD */
export function buildPart(def: FigureDef, part: Part): PartShots {
  const { fine } = part, own = fine ? cull(def, part, polygonize(fine.f ?? part.f, part.box, fine.h)) : null
  return { fine: own && dress(def, part, simplify(own, [fine!.tris], part.weight)[0]!, 0, fine!.f ?? part.f, fine!.eps ?? part.eps), lods: rough(def, part) }
}
function rough(def: FigureDef, part: Part): (Raw | null)[] {
  const goals = part.tris.filter(t => t > 0), shots = goals.length ? simplify(cull(def, part, polygonize(part.f, part.box, part.h)), goals, part.weight) : []
  let g = 0
  return part.tris.map((t, lod) => t ? dress(def, part, shots[g++]!, lod, part.f, part.eps) : null)
}
/** 给网格配上法线、骨骼、遮蔽与附加通道 */
function dress(def: FigureDef, part: Part, m: Tri, lod: number, f: F3, eps: number | undefined): Raw {
    const scene = sceneOf(def), a = part.at ?? [0, 0, 0], rig: Rig = [0, 0, 0], ch: [number, number, number] = [0, 0, 0]
    const n = m.pos.length / 3, raw = emptyRaw()
    let area = 0
    for (let i = 0; i < m.idx.length; i += 3) {
      const p = m.idx[i]! * 3, q = m.idx[i + 1]! * 3, r = m.idx[i + 2]! * 3, P = m.pos
      const ux = P[q]! - P[p]!, uy = P[q + 1]! - P[p + 1]!, uz = P[q + 2]! - P[p + 2]!, vx = P[r]! - P[p]!, vy = P[r + 1]! - P[p + 1]!, vz = P[r + 2]! - P[p + 2]!
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
    }
    const e = Math.min(clamp(Math.sqrt(area / m.idx.length * 3) * 0.22, 0.0012, 0.03), eps ? eps * [1, 2.5, 4][lod]! : 1)
    for (let i = 0; i < n; i++) {
      const x = m.pos[i * 3]!, y = m.pos[i * 3 + 1]!, z = m.pos[i * 3 + 2]!
      const A = f(x + e, y - e, z - e), B = f(x - e, y - e, z + e), C = f(x - e, y + e, z - e), D = f(x + e, y + e, z + e)
      let nx = A - B - C + D, ny = -A - B + C + D, nz = -A + B - C + D
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l; ny /= l; nz /= l
      raw.pos.push(x + a[0], y + a[1], z + a[2]); raw.nor.push(nx, ny, nz)
      part.bone(x + a[0], y + a[1], z + a[2], rig)
      raw.rig.push(rig[0], rig[1], pack(rig[2]), part.mat)
      ch[0] = ch[1] = ch[2] = 0
      part.paint?.(x, y, z, ch)
      raw.paint.push(pack(occlusion(scene, x + a[0], y + a[1], z + a[2], nx, ny, nz, part.ao ?? 1)), pack(ch[0]), pack(ch[1]), pack(ch[2]))
    }
    for (let i = 0; i < m.idx.length; i++) raw.idx.push(m.idx[i]!)
    return part.pair ? mirrored(raw) : raw
}

/** 剔除埋在同骨骼部件内侧的三角形 */
function cull(def: FigureDef, part: Part, m: Tri): Tri {
  const others = def.parts.filter(p => p !== part && p.solid !== false && part.tris.every((t, l) => !t || (p.tris[l] ?? 0) > 0)), a = part.at ?? [0, 0, 0], n = m.pos.length / 3, hid = new Uint8Array(n)
  const r: Rig = [0, 0, 0], s: Rig = [0, 0, 0], margin = part.margin ?? 0.008
  for (let i = 0; i < n; i++) {
    const x = m.pos[i * 3]! + a[0], y = m.pos[i * 3 + 1]! + a[1], z = m.pos[i * 3 + 2]! + a[2]
    for (const o of others) {
      const b = o.box, c = o.at ?? [0, 0, 0], px = (o.pair ? Math.abs(x) : x) - c[0], py = y - c[1], pz = z - c[2]
      if (px < b[0] || px > b[3] || py < b[1] || py > b[4] || pz < b[2] || pz > b[5] || o.f(px, py, pz) > -margin) continue
      part.bone(x, y, z, r); o.bone(px + c[0], y, z, s)
      const p = r[2] > 0.5 ? r[1] : r[0]
      let q = s[2] > 0.5 ? s[1] : s[0]
      if (o.pair && x < 0) q = mirrorBone(q)
      if (p === q) { hid[i] = 1; break }
    }
  }
  const I: number[] = []
  for (let t = 0; t < m.idx.length; t += 3) { const p = m.idx[t]!, q = m.idx[t + 1]!, w = m.idx[t + 2]!; if (!(hid[p] && hid[q] && hid[w])) I.push(p, q, w) }
  return I.length === m.idx.length ? m : compact(m.pos, I)
}

/** 让每个三角形的绕向与顶点法线一致（手工简模用） */
export function faced(r: Raw): Raw {
  const { pos: P, nor: N, idx: I } = r
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3, ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!
    const d = (uy * vz - uz * vy) * (N[a]! + N[b]! + N[c]!) + (uz * vx - ux * vz) * (N[a + 1]! + N[b + 1]! + N[c + 1]!) + (ux * vy - uy * vx) * (N[a + 2]! + N[b + 2]! + N[c + 2]!)
    if (d < 0) { const t = I[i + 1]!; I[i + 1] = I[i + 2]!; I[i + 2] = t }
  }
  return r
}
/** 单片三角 */
export const shard = (p: V3[], bone: number, mat: number, nor: V3, ao = 215): Raw => faced({ pos: p.flat(), nor: p.flatMap(() => [...nor]), idx: [0, 1, 2], rig: p.flatMap(() => [bone, bone, 0, mat]), paint: p.flatMap(() => [ao, 0, 0, 0]) })
/** 手工简模的搭建器 */
export function facets(): { raw: Raw; put: (p: V3, n: V3, bone: number, mat: number, ao?: number) => number; ring: (y: number, a: number, b: number, z: number, mat: number, bone: number, ao: number, up?: number) => number[]; wall: (a: number[], b: number[]) => void; cone: (a: number[], apex: number) => void } {
  const raw = emptyRaw()
  const put = (p: V3, n: V3, bone: number, mat: number, ao = 225) => { raw.pos.push(...p); raw.nor.push(...n); raw.rig.push(bone, bone, 0, mat); raw.paint.push(ao, 0, 0, 0); return raw.pos.length / 3 - 1 }
  return {
    raw, put,
    ring: (y, a, b, z, mat, bone, ao, up = 0.12) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([s, c]) => put([s! * a, y, c! * b + z], [s! * 0.75, up, c! * 0.75], bone, mat, ao)),
    wall: (a, b) => a.forEach((v, i) => { const j = (i + 1) % 4; raw.idx.push(v, a[j]!, b[j]!, v, b[j]!, b[i]!) }),
    cone: (a, apex) => a.forEach((v, i) => raw.idx.push(v, a[(i + 1) % 4]!, apex)),
  }
}

/** 附上镜像的右侧 */
export function mirrored(r: Raw): Raw {
  const n = r.pos.length / 3, o: Raw = { pos: r.pos.slice(), nor: r.nor.slice(), idx: r.idx.slice(), rig: r.rig.slice(), paint: r.paint.slice() }
  for (let i = 0; i < n; i++) {
    o.pos.push(-r.pos[i * 3]!, r.pos[i * 3 + 1]!, r.pos[i * 3 + 2]!); o.nor.push(-r.nor[i * 3]!, r.nor[i * 3 + 1]!, r.nor[i * 3 + 2]!)
    const m = r.rig[i * 4 + 3]!
    o.rig.push(mirrorBone(r.rig[i * 4]!), mirrorBone(r.rig[i * 4 + 1]!), r.rig[i * 4 + 2]!, m === 9 ? 8 : m)
    for (let k = 0; k < 4; k++) o.paint.push(r.paint[i * 4 + k]!)
  }
  for (let i = 0; i < r.idx.length; i += 3) o.idx.push(r.idx[i]! + n, r.idx[i + 2]! + n, r.idx[i + 1]! + n)
  return o
}

export function join(list: (Loose | null)[]): Raw {
  const o = emptyRaw(), put = (a: number[], b: ArrayLike<number>, k = 0) => { for (let i = 0; i < b.length; i++) a.push(b[i]! + k) }
  for (const r of list) {
    if (!r) continue
    const n = o.pos.length / 3
    put(o.pos, r.pos); put(o.nor, r.nor); put(o.rig, r.rig); put(o.paint, r.paint); put(o.idx, r.idx, n)
  }
  return o
}

/** 多边形管：沿 a→b，n 边，seg 段；radius 随 t 变化 */
export function rod(a: V3, b: V3, radius: (t: number) => number, n: number, seg: number, rig: Rig, mat: number, caps = false): Raw {
  const r = emptyRaw(), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), w = d.map(v => v / l) as [number, number, number]
  const h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
  let u = [w[1] * h[2]! - w[2] * h[1]!, w[2] * h[0]! - w[0] * h[2]!, w[0] * h[1]! - w[1] * h[0]!]
  const ul = Math.hypot(...u); u = u.map(v => v / ul)
  const v = [w[1] * u[2]! - w[2] * u[1]!, w[2] * u[0]! - w[0] * u[2]!, w[0] * u[1]! - w[1] * u[0]!]
  for (let j = 0; j <= seg; j++) for (let i = 0; i < n; i++) {
    const t = j / seg, q = i / n * Math.PI * 2, c = Math.cos(q), s = Math.sin(q), k = radius(t)
    for (let e = 0; e < 3; e++) { r.pos.push(a[e]! + d[e]! * t + (u[e]! * c + v[e]! * s) * k); r.nor.push(u[e]! * c + v[e]! * s) }
    r.rig.push(rig[0], rig[1], pack(rig[2]), mat); r.paint.push(255, 0, pack(t), 0)
    if (j < seg) { const p = j * n + i, q2 = j * n + (i + 1) % n; r.idx.push(p, q2, q2 + n, p, q2 + n, p + n) }
  }
  if (caps) for (let i = 1; i < n - 1; i++) { r.idx.push(0, i + 1, i); const o = seg * n; r.idx.push(o, o + i, o + i + 1) }
  return r
}

export function finish(r: Raw, radius: number) {
  const n = r.pos.length / 3, normal = new Int16Array(n * 4)
  for (let i = 0; i < n; i++) { const l = Math.hypot(r.nor[i * 3]!, r.nor[i * 3 + 1]!, r.nor[i * 3 + 2]!) || 1; for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round(r.nor[i * 3 + k]! / l * 32767) }
  return { position: Float32Array.from(r.pos), normal, rig: Uint8Array.from(r.rig), paint: Uint8Array.from(r.paint), index: Uint32Array.from(r.idx), radius }
}
