import type { Block } from './world.ts'

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
export const ease = (x: number) => x * x * (3 - 2 * x)
export const mod = (x: number, n: number) => ((x % n) + n) % n
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const turn = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t
export type Point = { x: number; z: number }
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export class Collision {
  objects: { x: number; z: number; w: number; d: number; h: number }[] = []
  private reachable?: Uint8Array
  add: Block = (x, z, w, d, h) => {
    this.objects.push({ x, z, w: w / 2, d: d / 2, h })
    this.reachable = undefined
  }
  hit(x: number, z: number, y = 0, pad = 0.31) {
    return this.objects.some((o) => o.h > y && Math.abs(x - o.x) < o.w + pad && Math.abs(z - o.z) < o.d + pad)
  }
  move(p: Point, x: number, z: number, y = 0) {
    const steps = Math.ceil(Math.hypot(x, z) / 0.18)
    for (let i = 0; i < steps; i++) {
      const nx = clamp(p.x + x / steps, -62.6, 62.6),
        nz = clamp(p.z + z / steps, -62.6, 62.6)
      if (!this.hit(nx, p.z, y)) p.x = nx
      if (!this.hit(p.x, nz, y)) p.z = nz
    }
  }
  // Only land on the walking network reachable from the town centre.
  // A half-metre grid keeps enclosed gardens and gaps between houses out.
  private network() {
    const cells = new Uint8Array(251 * 251)
    for (const o of this.objects) {
      const loX = Math.max(0, Math.ceil(125 + 2 * (o.x - o.w - 0.43)))
      const hiX = Math.min(250, Math.floor(125 + 2 * (o.x + o.w + 0.43)))
      const loZ = Math.max(0, Math.ceil(125 + 2 * (o.z - o.d - 0.43)))
      const hiZ = Math.min(250, Math.floor(125 + 2 * (o.z + o.d + 0.43)))
      for (let j = loZ; j <= hiZ; j++) cells.fill(1, j * 251 + loX, j * 251 + hiX + 1)
    }
    const q = [125 * 251 + 125]
    cells[q[0]] = 2
    for (let i = 0; i < q.length; i++) {
      const k = q[i]
      for (const n of [k - 251, k + 251, k - 1, k + 1]) {
        if (cells[n] !== 0 || Math.abs((n % 251) - (k % 251)) > 1) continue
        cells[n] = 2
        q.push(n)
      }
    }
    return cells
  }
  nearest(x: number, z: number) {
    const cells = (this.reachable ??= this.network())
    for (let r = 0; r < 24; r += 0.5) {
      const n = Math.max(1, Math.ceil(r * 10))
      for (let i = 0; i < n; i++) {
        const px = x + Math.cos((i * 2 * Math.PI) / n) * r,
          pz = z + Math.sin((i * 2 * Math.PI) / n) * r
        const k = (Math.round(2 * pz) + 125) * 251 + Math.round(2 * px) + 125
        if (Math.max(Math.abs(px), Math.abs(pz)) <= 62.6 && cells[k] === 2 && !this.hit(px, pz, 0, 0.6))
          return { x: px, z: pz }
      }
    }
    return { x: 0, z: 24 }
  }
}
