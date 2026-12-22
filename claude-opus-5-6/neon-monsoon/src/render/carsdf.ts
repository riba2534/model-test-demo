import { SHAPES, type CarShape } from './carshape.ts'

type P2 = [number, number]

/** 闭合多边形的二维有向距离 */
function polygon(v: P2[]) {
  const n = v.length
  const ax = new Float64Array(n), ay = new Float64Array(n), ex = new Float64Array(n), ey = new Float64Array(n), inv = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = v[i], b = v[(i + n - 1) % n]
    ax[i] = a[0]; ay[i] = a[1]; ex[i] = b[0] - a[0]; ey[i] = b[1] - a[1]
    inv[i] = 1 / (ex[i] * ex[i] + ey[i] * ey[i])
  }
  return (px: number, py: number) => {
    let d = Infinity, s = 1
    for (let i = 0; i < n; i++) {
      const wx = px - ax[i], wy = py - ay[i]
      let t = (wx * ex[i] + wy * ey[i]) * inv[i]
      t = t < 0 ? 0 : t > 1 ? 1 : t
      const bx = wx - ex[i] * t, by = wy - ey[i] * t
      const q = bx * bx + by * by
      if (q < d) d = q
      const c1 = wy >= 0, c2 = wy < ey[i], c3 = ex[i] * wy > ey[i] * wx
      if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s
    }
    return s * Math.sqrt(d)
  }
}
/** 半轮廓补成左右对称的闭合多边形；swap 表示第二坐标是对称轴 */
const mirror = (h: P2[], axis: 0 | 1): P2[] => [...h, ...[...h].reverse().map(([a, b]) => (axis ? [a, -b] : [-a, b]) as P2)]

const smax = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25 }
const smin = (a: number, b: number, k: number) => -smax(-a, -b, k)

export const PART = { paint: 0, carbon: 1, dark: 2 } as const

export function carField(c: CarShape) {
  const side = polygon(c.side), plan = polygon(mirror(c.plan, 1)), sect = polygon(mirror(c.section, 0))
  const cSide = polygon(c.cabinSide), cPlan = polygon(mirror(c.cabinPlan, 1)), cSect = polygon(mirror(c.cabinSection, 0))
  const [iz, iy, il, ih] = c.intake
  const R = c.wheelR
  const nose = c.side.reduce((m, p) => Math.max(m, p[0]), -9), tail = c.side.reduce((m, p) => Math.min(m, p[0]), 9)
  return (x0: number, y: number, z: number, part?: { id: number }) => {
    const x = Math.abs(x0)
    const planD = plan(z, x)
    let d = smax(smax(side(z, y), planD, 0.09), sect(x, y), 0.07)
    // 轮眉
    const rf = Math.hypot(y - R, z - c.front), rr = Math.hypot(y - R, z - c.rear)
    const wheelD = Math.min(rf, rr)
    const band = Math.max(0.46 - x, planD - c.flare[1])
    d = smin(d, smax(wheelD - R - c.flare[0] - 0.045, band, 0.06), 0.16)
    // 座舱
    const cab = smax(smax(cSide(z, y), cSect(x, y), 0.07), cPlan(z, x), 0.1)
    d = smin(d, cab, 0.035)
    // 腰线下的内凹：让侧面吃到上下两种反光
    const scoop = Math.hypot((y - 0.44) * 1.5, (z + 0.02) * 0.34, (x - 1.13) * 1.55) - 0.33
    d = smax(d, -scoop, 0.07)
    // 侧进气口：前浅后深的楔形
    const dz = (z - iz) / il
    const depth = 0.2 * Math.min(1, Math.max(0, 0.5 - dz * 0.5))
    const intake = Math.max(Math.abs(z - iz) - il, Math.abs(y - iy + dz * 0.03) - ih * (0.65 - dz * 0.35), planD * -1 - depth)
    d = smax(d, -intake, 0.02)
    let id: number = PART.paint
    if (intake < 0.012 && planD < -0.03) id = PART.dark
    // 前进气格栅
    const grille = Math.max(Math.abs(y - 0.27) - 0.075, x - 0.58, nose - 0.16 - z)
    d = smax(d, -grille, 0.02)
    if (grille < 0.01 && z < nose - 0.05) id = PART.dark
    // 尾部扩散器：竖向导流片之间掏空
    const fin = Math.abs(((x + 0.11) % 0.22) - 0.11) - 0.014
    const diff = Math.max(y - 0.31 + (z - tail) * 0.42, z - tail - 0.6, x - 0.7, -fin)
    d = smax(d, -diff, 0.012)
    if (diff < 0.02 && z < tail + 0.6) id = PART.carbon
    // 轮腔
    const well = Math.max(wheelD - R - 0.05, 0.62 - x)
    if (well < 0.012 && x < c.trackW + 0.08 && -well < d + 0.05) id = PART.dark
    d = smax(d, -well, 0.018)
    // 前唇与侧裙：贴着车身外扩的薄片
    const skirtY = Math.abs(y - 0.13) - 0.028
    const skirt = Math.max(skirtY, planD - 0.035, 0.45 - x + (z > c.front ? -1 : 0), -(wheelD - R - 0.075), c.rear - z)
    if (skirt < d) { d = skirt; id = PART.carbon }
    if (part) part.id = y < 0.17 && id === PART.paint ? PART.carbon : id
    return d
  }
}

export interface MeshData { position: Float32Array; normal: Float32Array; part: Float32Array; index: Uint32Array }

/** Surface Nets：先用大块粗判剔除空域，再把顶点沿梯度投回曲面，得到干净的高光 */
export function meshField(field: (x: number, y: number, z: number, part?: { id: number }) => number, min: number[], max: number[], h: number): MeshData {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1, ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1
  const val = new Float32Array(nx * ny * nz).fill(1)
  const B = 6
  const reach = (B * h * Math.sqrt(3)) / 2 + h * 1.5
  const active: number[] = []
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const d = field(min[0] + (i + B / 2) * h, min[1] + (j + B / 2) * h, min[2] + (k + B / 2) * h)
    if (Math.abs(d) > reach * 1.6) {
      if (d < 0) for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) val.fill(-1, (c * ny + b) * nx + i, (c * ny + b) * nx + Math.min(nx, i + B))
      continue
    }
    active.push(i, j, k)
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) {
      val[(c * ny + b) * nx + a] = field(min[0] + a * h, min[1] + b * h, min[2] + c * h)
    }
  }
  const at = (a: number, b: number, c: number) => val[(c * ny + b) * nx + a]
  const vid = new Int32Array(nx * ny * nz).fill(-1)
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = []
  const e = h * 0.35
  const grad = (x: number, y: number, z: number, o: number[]) => {
    const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e)
    o[0] = a - b - c + d; o[1] = -a - b + c + d; o[2] = -a + b - c + d
    const l = Math.hypot(o[0], o[1], o[2]) || 1
    o[0] /= l; o[1] /= l; o[2] /= l
  }
  const g = [0, 0, 0], tag = { id: 0 }
  const cells: number[] = []
  for (let q = 0; q < active.length; q += 3) {
    for (let c = active[q + 2]; c < Math.min(nz - 1, active[q + 2] + B); c++) for (let b = active[q + 1]; b < Math.min(ny - 1, active[q + 1] + B); b++) for (let a = active[q]; a < Math.min(nx - 1, active[q] + B); a++) {
      let mask = 0
      for (let m = 0; m < 8; m++) if (at(a + (m & 1), b + ((m >> 1) & 1), c + (m >> 2)) < 0) mask |= 1 << m
      if (mask === 0 || mask === 255) continue
      let sx = 0, sy = 0, sz = 0, cnt = 0
      for (let m = 0; m < 8; m++) for (const bit of [1, 2, 4]) {
        if (m & bit) continue
        const w = m | bit
        if (((mask >> m) & 1) === ((mask >> w) & 1)) continue
        const v0 = at(a + (m & 1), b + ((m >> 1) & 1), c + (m >> 2)), v1 = at(a + (w & 1), b + ((w >> 1) & 1), c + (w >> 2))
        const t = v0 / (v0 - v1)
        sx += (m & 1) + (bit === 1 ? t : 0); sy += ((m >> 1) & 1) + (bit === 2 ? t : 0); sz += (m >> 2) + (bit === 4 ? t : 0); cnt++
      }
      let x = min[0] + (a + sx / cnt) * h, y = min[1] + (b + sy / cnt) * h, z = min[2] + (c + sz / cnt) * h
      const ox = x, oy = y, oz = z
      for (let it = 0; it < 2; it++) {
        const d = field(x, y, z)
        grad(x, y, z, g)
        x -= g[0] * d * 0.9; y -= g[1] * d * 0.9; z -= g[2] * d * 0.9
      }
      // 尖锐凹角处牛顿步会跳走，限制在本格附近
      if (Math.hypot(x - ox, y - oy, z - oz) > h) { x = ox; y = oy; z = oz }
      grad(x, y, z, g)
      field(x, y, z, tag)
      vid[(c * ny + b) * nx + a] = pos.length / 3
      pos.push(x, y, z); nor.push(g[0], g[1], g[2]); part.push(tag.id)
      cells.push(a, b, c)
    }
  }
  const V = (a: number, b: number, c: number) => vid[(c * ny + b) * nx + a]
  const quad = (p: number, q: number, r: number, s: number, flip: boolean) => {
    if (p < 0 || q < 0 || r < 0 || s < 0) return
    if (flip) idx.push(p, r, q, p, s, r)
    else idx.push(p, q, r, p, r, s)
  }
  for (let i = 0; i < cells.length; i += 3) {
    const a = cells[i], b = cells[i + 1], c = cells[i + 2]
    const v = at(a, b, c) < 0
    if (b > 0 && c > 0 && v !== at(a + 1, b, c) < 0) quad(V(a, b - 1, c - 1), V(a, b, c - 1), V(a, b, c), V(a, b - 1, c), !v)
    if (a > 0 && c > 0 && v !== at(a, b + 1, c) < 0) quad(V(a - 1, b, c - 1), V(a - 1, b, c), V(a, b, c), V(a, b, c - 1), !v)
    if (a > 0 && b > 0 && v !== at(a, b, c + 1) < 0) quad(V(a - 1, b - 1, c), V(a, b - 1, c), V(a, b, c), V(a - 1, b, c), !v)
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), part: new Float32Array(part), index: new Uint32Array(idx) }
}

export function buildCarMesh(spec: number, h: number) {
  const c = SHAPES[spec]
  const zs = c.side.map((p) => p[0])
  return meshField(carField(c), [-1.2, 0.02, Math.min(...zs) - 0.12], [1.2, 1.48, Math.max(...zs) + 0.12], h)
}
