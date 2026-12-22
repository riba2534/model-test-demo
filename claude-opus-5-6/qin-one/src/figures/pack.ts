/**
 * 人物网格的打包格式：构建时写成一个文件，打开网页时只需解码。
 * 位置按 0.05 毫米取整，法线用八面体编码；顶点按首次用到的次序重排，各分量先求差、再按字节拆成平面，压缩率更高。
 */
import type { FigureMesh, Sculpt } from './types.ts'

interface Entry { id: string; lod: number; n: number; m: number; low: number[]; r: number }
/** 位置与法线的量化步长 */
const STEP = 5e-5, OCT = 1023

/** 差分后折叠正负，拆成 bytes 个字节平面 */
function planes(v: ArrayLike<number>, stride: number, bytes: number, out: Uint8Array[]): void {
  const n = v.length / stride
  for (let c = 0; c < stride; c++) {
    const p = Array.from({ length: bytes }, () => new Uint8Array(n)), mod = 2 ** (bytes * 8)
    let last = 0
    for (let i = 0; i < n; i++) {
      const x = v[i * stride + c]!
      let d = (x - last) % mod
      last = x
      if (d >= mod / 2) d -= mod; else if (d < -mod / 2) d += mod
      const z = d >= 0 ? d * 2 : -d * 2 - 1
      for (let b = 0; b < bytes; b++) p[b]![i] = Math.floor(z / 2 ** (b * 8)) & 255
    }
    out.push(...p)
  }
}
function unplanes(src: Uint8Array, at: { o: number }, n: number, stride: number, bytes: number, put: (i: number, v: number) => void): void {
  const mod = 2 ** (bytes * 8)
  for (let c = 0; c < stride; c++) {
    const o = at.o
    let last = 0
    for (let i = 0; i < n; i++) {
      let z = 0
      for (let b = bytes - 1; b >= 0; b--) z = z * 256 + src[o + b * n + i]!
      last = (last + (z & 1 ? -(z + 1) / 2 : z / 2) + mod) % mod
      put(i * stride + c, last)
    }
    at.o += n * bytes
  }
}

const sgn = (v: number) => v < 0 ? -1 : 1

/** 按索引首次用到的次序重排顶点 */
function reorder(g: FigureMesh): FigureMesh {
  const n = g.position.length / 3, to = new Int32Array(n).fill(-1), from: number[] = [], index = g.index.map(v => { if (to[v]! < 0) { to[v] = from.length; from.push(v) } return to[v]! })
  const pick = <T extends Float32Array | Int16Array | Uint8Array>(a: T, k: number, o: T): T => { from.forEach((v, i) => { for (let c = 0; c < k; c++) o[i * k + c] = a[v * k + c]! }); return o }, m = from.length
  return { position: pick(g.position, 3, new Float32Array(m * 3)), normal: pick(g.normal, 4, new Int16Array(m * 4)), rig: pick(g.rig, 4, new Uint8Array(m * 4)), paint: pick(g.paint, 4, new Uint8Array(m * 4)), index, radius: g.radius }
}

type Late = Record<string, number[]>
/** 打包 keep 选中的各级；late 记下另包后到的级 */
export function encode(lib: Record<string, Sculpt>, keep: (id: string, lod: number) => boolean = () => true): Uint8Array {
  const list: Entry[] = [], out: Uint8Array[] = [], late: Late = {}
  for (const [id, s] of Object.entries(lib)) [s.fine, ...s.lods].forEach((g0, k) => {
    if (!g0?.index.length) return
    if (!keep(id, k - 1)) { (late[id] ??= []).push(k - 1); return }
    const g = reorder(g0), n = g.position.length / 3, low = [1e9, 1e9, 1e9]
    for (let i = 0; i < n * 3; i++) low[i % 3] = Math.min(low[i % 3]!, g.position[i]!)
    const pos = new Uint16Array(n * 3), nor = new Uint16Array(n * 2), idx = new Uint32Array(g.index.length)
    for (let i = 0; i < n * 3; i++) pos[i] = Math.round((g.position[i]! - low[i % 3]!) / STEP)
    for (let i = 0; i < n; i++) {
      const x = g.normal[i * 4]!, y = g.normal[i * 4 + 1]!, z = g.normal[i * 4 + 2]!, l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
      let u = x / l, v = y / l
      if (z < 0) { const a = (1 - Math.abs(v)) * sgn(u); v = (1 - Math.abs(u)) * sgn(v); u = a }
      nor[i * 2] = Math.round((u * 0.5 + 0.5) * OCT); nor[i * 2 + 1] = Math.round((v * 0.5 + 0.5) * OCT)
    }
    // 索引记为「离已出现的最大编号多远」，新顶点恒为 0
    let high = 0
    g.index.forEach((v, i) => { idx[i] = high - v; if (v === high) high++ })
    list.push({ id, lod: k - 1, n, m: idx.length, low: low.map(b => +b.toFixed(6)), r: g.radius })
    planes(pos, 3, 2, out); planes(nor, 2, 2, out); planes(g.rig, 4, 1, out); planes(g.paint, 4, 1, out)
    for (let b = 0; b < 3; b++) out.push(Uint8Array.from(idx, v => (v >>> (b * 8)) & 255))
  })
  const head = new TextEncoder().encode(JSON.stringify({ list, late })), all = new Uint8Array(4 + head.length + out.reduce((a, b) => a + b.length, 0))
  new DataView(all.buffer).setUint32(0, head.length, true); all.set(head, 4)
  let o = 4 + head.length
  for (const p of out) { all.set(p, o); o += p.length }
  return all
}

const header = (src: Uint8Array) => { const h = new DataView(src.buffer, src.byteOffset).getUint32(0, true); return { ...JSON.parse(new TextDecoder().decode(src.subarray(4, 4 + h))) as { list: Entry[]; late: Late }, start: 4 + h } }

/** 逐个解出网格，调用方可以分几帧做完 */
export function* unpack(src: Uint8Array): Generator<{ id: string; lod: number; mesh: FigureMesh }> {
  const { list, start } = header(src), at = { o: start }
  for (const { id, lod, n, m, low, r } of list) {
    const g: FigureMesh = { position: new Float32Array(n * 3), normal: new Int16Array(n * 4), rig: new Uint8Array(n * 4), paint: new Uint8Array(n * 4), index: new Uint32Array(m), radius: r }
    unplanes(src, at, n, 3, 2, (i, v) => { g.position[i] = low[i % 3]! + v * STEP })
    const nor = new Float32Array(n * 2)
    unplanes(src, at, n, 2, 2, (i, v) => { nor[i] = v / OCT * 2 - 1 })
    for (let i = 0; i < n; i++) {
      let x = nor[i * 2]!, y = nor[i * 2 + 1]!
      const z = 1 - Math.abs(x) - Math.abs(y)
      if (z < 0) { const a = (1 - Math.abs(y)) * sgn(x); y = (1 - Math.abs(x)) * sgn(y); x = a }
      const l = 32767 / Math.hypot(x, y, z)
      g.normal[i * 4] = x * l; g.normal[i * 4 + 1] = y * l; g.normal[i * 4 + 2] = z * l
    }
    unplanes(src, at, n, 4, 1, (i, v) => { g.rig[i] = v }); unplanes(src, at, n, 4, 1, (i, v) => { g.paint[i] = v })
    let high = 0
    for (let i = 0; i < m; i++) { const v = high - (src[at.o + i]! | src[at.o + m + i]! << 8 | src[at.o + 2 * m + i]! << 16); g.index[i] = v; if (v === high) high++ }
    at.o += m * 3
    yield { id, lod, mesh: g }
  }
}
export function decode(src: Uint8Array): Record<string, Sculpt> {
  const { late } = header(src), lib: Record<string, Sculpt> = {}
  for (const { id, lod, mesh } of unpack(src)) { const s = lib[id] ??= { fine: null, lods: [], late: late[id] ?? [] }; if (lod < 0) s.fine = mesh; else s.lods[lod] = mesh }
  return lib
}
