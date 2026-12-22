/**
 * 人物网格的打包格式：构建时写成一个文件，打开网页时只需解码。
 * 位置量化到包围盒的 1/65535，法线用八面体编码；各分量先求差、再按字节拆成平面，压缩率更高。
 */
import type { FigureMesh, Sculpt } from './types.ts'

interface Entry { id: string; lod: number; n: number; m: number; box: number[]; r: number }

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

export function encode(lib: Record<string, Sculpt>): Uint8Array {
  const list: Entry[] = [], out: Uint8Array[] = []
  for (const [id, s] of Object.entries(lib)) [s.fine, ...s.lods].forEach((g, k) => {
    if (!g) return
    const n = g.position.length / 3, box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]
    for (let i = 0; i < n * 3; i++) { const c = i % 3; box[c] = Math.min(box[c]!, g.position[i]!); box[c + 3] = Math.max(box[c + 3]!, g.position[i]!) }
    const pos = new Uint16Array(n * 3), nor = new Uint16Array(n * 2)
    for (let i = 0; i < n * 3; i++) { const c = i % 3; pos[i] = Math.round((g.position[i]! - box[c]!) / (box[c + 3]! - box[c]! || 1) * 65535) }
    for (let i = 0; i < n; i++) {
      const x = g.normal[i * 4]!, y = g.normal[i * 4 + 1]!, z = g.normal[i * 4 + 2]!, l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1
      let u = x / l, v = y / l
      if (z < 0) { const a = (1 - Math.abs(v)) * sgn(u); v = (1 - Math.abs(u)) * sgn(v); u = a }
      nor[i * 2] = Math.round((u * 0.5 + 0.5) * 4095); nor[i * 2 + 1] = Math.round((v * 0.5 + 0.5) * 4095)
    }
    list.push({ id, lod: k - 1, n, m: g.index.length, box: box.map(b => +b.toFixed(6)), r: g.radius })
    planes(pos, 3, 2, out); planes(nor, 2, 2, out); planes(g.rig, 4, 1, out); planes(g.paint, 4, 1, out); planes(g.index, 1, 3, out)
  })
  const head = new TextEncoder().encode(JSON.stringify(list)), all = new Uint8Array(4 + head.length + out.reduce((a, b) => a + b.length, 0))
  new DataView(all.buffer).setUint32(0, head.length, true); all.set(head, 4)
  let o = 4 + head.length
  for (const p of out) { all.set(p, o); o += p.length }
  return all
}

export function decode(src: Uint8Array): Record<string, Sculpt> {
  const h = new DataView(src.buffer, src.byteOffset).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(src.subarray(4, 4 + h))) as Entry[]
  const at = { o: 4 + h }, lib: Record<string, Sculpt> = {}
  for (const { id, lod, n, m, box, r } of list) {
    const g: FigureMesh = { position: new Float32Array(n * 3), normal: new Int16Array(n * 4), rig: new Uint8Array(n * 4), paint: new Uint8Array(n * 4), index: new Uint32Array(m), radius: r }
    unplanes(src, at, n, 3, 2, (i, v) => { const c = i % 3; g.position[i] = box[c]! + v / 65535 * (box[c + 3]! - box[c]!) })
    const nor = new Float32Array(n * 2)
    unplanes(src, at, n, 2, 2, (i, v) => { nor[i] = v / 4095 * 2 - 1 })
    for (let i = 0; i < n; i++) {
      let x = nor[i * 2]!, y = nor[i * 2 + 1]!
      const z = 1 - Math.abs(x) - Math.abs(y)
      if (z < 0) { const a = (1 - Math.abs(y)) * sgn(x); y = (1 - Math.abs(x)) * sgn(y); x = a }
      const l = 32767 / Math.hypot(x, y, z)
      g.normal[i * 4] = x * l; g.normal[i * 4 + 1] = y * l; g.normal[i * 4 + 2] = z * l
    }
    unplanes(src, at, n, 4, 1, (i, v) => { g.rig[i] = v }); unplanes(src, at, n, 4, 1, (i, v) => { g.paint[i] = v }); unplanes(src, at, m, 1, 3, (i, v) => { g.index[i] = v })
    const s = lib[id] ??= { fine: null, lods: [] }
    if (lod < 0) s.fine = g; else s.lods[lod] = g
  }
  return lib
}
