import * as THREE from 'three'

export type V3 = readonly [number, number, number]
export type Col = string | number | readonly [number, number, number]

const colorCache = new Map<string | number, [number, number, number]>()
const tmpColor = new THREE.Color()

export function rgbOf(c: Col): [number, number, number] {
  if (typeof c !== 'string' && typeof c !== 'number') return [c[0], c[1], c[2]]
  let v = colorCache.get(c)
  if (!v) {
    tmpColor.set(c as THREE.ColorRepresentation)
    v = [tmpColor.r, tmpColor.g, tmpColor.b]
    colorCache.set(c, v)
  }
  return v
}

/** linear-space tint helper: multiply a base colour by k (can exceed 1 to brighten) */
export function lit(c: Col, k: number): [number, number, number] {
  const v = rgbOf(c)
  return [v[0] * k, v[1] * k, v[2] * k]
}

export function vAdd(a: V3, b: V3): V3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
export function vSub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
export function vScale(a: V3, k: number): V3 {
  return [a[0] * k, a[1] * k, a[2] * k]
}
export function vCross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
export function vDot(a: V3, b: V3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
export function vLen(a: V3): number {
  return Math.hypot(a[0], a[1], a[2])
}
export function vNorm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2])
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}
export function vLerp(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

/** Build an orthonormal right-handed basis whose Y axis points along normal. */
export function basisFromNormal(n: V3): { ux: V3; uy: V3; uz: V3 } {
  const uy = vNorm(n)
  const ref: V3 = Math.abs(uy[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]
  let ux = vNorm(vCross(ref, uy))
  // project reference X for stable orientation
  const px: V3 = [1 - uy[0] * uy[0], -uy[0] * uy[1], -uy[0] * uy[2]]
  if (vLen(px) > 0.2) ux = vNorm(px)
  const uz = vNorm(vCross(ux, uy))
  return { ux, uy, uz }
}

export function makeBasis(ux: V3, uy: V3, uz: V3): { ux: V3; uy: V3; uz: V3 } {
  return { ux, uy, uz }
}

export interface LoftOptions {
  color: Col
  smooth?: boolean
  caps?: 'none' | 'both' | 'start' | 'end'
  center?: V3
  /** skip outward-normal auto orientation (uses raw ring winding) */
  noAutoOrient?: boolean
  uvScale?: number
}

/** Accumulates flat-shaded / smooth-shaded triangles with vertex colours and projected UVs. */
export class MeshBuilder {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] = []
  colors: number[] = []
  indices: number[] = []
  uvScale: number

  constructor(uvScale = 0.34) {
    this.uvScale = uvScale
  }

  get vertexCount(): number {
    return this.positions.length / 3
  }

  private projectUV(p: V3, n: V3): [number, number] {
    const s = this.uvScale
    const ax = Math.abs(n[0])
    const ay = Math.abs(n[1])
    const az = Math.abs(n[2])
    if (ay >= ax && ay >= az) return [p[0] * s, p[2] * s]
    if (ax >= az) return [p[2] * s, p[1] * s]
    return [p[0] * s, p[1] * s]
  }

  push(p: V3, n: V3, c: Col, uv?: [number, number]): number {
    const i = this.positions.length / 3
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(n[0], n[1], n[2])
    const t = uv ?? this.projectUV(p, n)
    this.uvs.push(t[0], t[1])
    const rgb = rgbOf(c)
    this.colors.push(rgb[0], rgb[1], rgb[2])
    return i
  }

  tri(a: V3, b: V3, c: V3, color: Col): void {
    const n = vCross(vSub(b, a), vSub(c, a))
    const l = Math.hypot(n[0], n[1], n[2])
    if (l < 1e-10) return
    const un: V3 = [n[0] / l, n[1] / l, n[2] / l]
    const i = this.push(a, un, color)
    this.push(b, un, color)
    this.push(c, un, color)
    this.indices.push(i, i + 1, i + 2)
  }

  /** Triangle whose winding is adjusted so the normal points away from `center`. */
  triAuto(a: V3, b: V3, c: V3, center: V3, color: Col): void {
    const n = vCross(vSub(b, a), vSub(c, a))
    const l = Math.hypot(n[0], n[1], n[2])
    if (l < 1e-10) return
    const fc: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]
    const d = vDot(n, vSub(fc, center))
    if (d < 0) this.tri(a, c, b, color)
    else this.tri(a, b, c, color)
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: Col): void {
    let n = vCross(vSub(b, a), vSub(c, a))
    let l = Math.hypot(n[0], n[1], n[2])
    if (l < 1e-10) {
      n = vCross(vSub(c, a), vSub(d, a))
      l = Math.hypot(n[0], n[1], n[2])
      if (l < 1e-10) return
    }
    const un: V3 = [n[0] / l, n[1] / l, n[2] / l]
    const i = this.push(a, un, color)
    this.push(b, un, color)
    this.push(c, un, color)
    this.push(d, un, color)
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  quadUV(a: V3, b: V3, c: V3, d: V3, color: Col, uvs: [number, number, number, number, number, number, number, number], normal?: V3): void {
    let un: V3
    if (normal) {
      un = vNorm(normal)
    } else {
      const n = vCross(vSub(b, a), vSub(c, a))
      un = vNorm(n)
    }
    const i = this.push(a, un, color, [uvs[0], uvs[1]])
    this.push(b, un, color, [uvs[2], uvs[3]])
    this.push(c, un, color, [uvs[4], uvs[5]])
    this.push(d, un, color, [uvs[6], uvs[7]])
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  /** Oriented box with explicit orthonormal right-handed basis vectors. */
  obb(center: V3, ux: V3, uy: V3, uz: V3, sx: number, sy: number, sz: number, color: Col): void {
    const hx = sx / 2
    const hy = sy / 2
    const hz = sz / 2
    const pt = (ax: number, ay: number, az: number): V3 => [
      center[0] + ux[0] * hx * ax + uy[0] * hy * ay + uz[0] * hz * az,
      center[1] + ux[1] * hx * ax + uy[1] * hy * ay + uz[1] * hz * az,
      center[2] + ux[2] * hx * ax + uy[2] * hy * ay + uz[2] * hz * az,
    ]
    this.quad(pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), color)
    this.quad(pt(1, -1, -1), pt(-1, -1, -1), pt(-1, 1, -1), pt(1, 1, -1), color)
    this.quad(pt(1, -1, 1), pt(1, -1, -1), pt(1, 1, -1), pt(1, 1, 1), color)
    this.quad(pt(-1, -1, -1), pt(-1, -1, 1), pt(-1, 1, 1), pt(-1, 1, -1), color)
    this.quad(pt(-1, 1, 1), pt(1, 1, 1), pt(1, 1, -1), pt(-1, 1, -1), color)
    this.quad(pt(-1, -1, -1), pt(1, -1, -1), pt(1, -1, 1), pt(-1, -1, 1), color)
  }

  private static tmpEuler = new THREE.Euler()
  private static tmpMat = new THREE.Matrix4()

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: Col, rot?: [number, number, number]): void {
    if (!rot) {
      this.obb([cx, cy, cz], [1, 0, 0], [0, 1, 0], [0, 0, 1], sx, sy, sz, color)
      return
    }
    MeshBuilder.tmpEuler.set(rot[0], rot[1], rot[2], 'XYZ')
    MeshBuilder.tmpMat.makeRotationFromEuler(MeshBuilder.tmpEuler)
    const e = MeshBuilder.tmpMat.elements
    this.obb([cx, cy, cz], [e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]], sx, sy, sz, color)
  }

  /** Quad prism given 4 CCW corner points (outward normal) extruded inward by thickness. */
  slab(a: V3, b: V3, c: V3, d: V3, thickness: number, color: Col, sideColor?: Col): void {
    let n = vCross(vSub(b, a), vSub(c, a))
    if (vLen(n) < 1e-9) n = vCross(vSub(c, a), vSub(d, a))
    const un = vNorm(n)
    const back = (p: V3): V3 => [p[0] - un[0] * thickness, p[1] - un[1] * thickness, p[2] - un[2] * thickness]
    const pts: [V3, V3, V3, V3] = [a, b, c, d]
    const bps: [V3, V3, V3, V3] = [back(a), back(b), back(c), back(d)]
    this.quad(a, b, c, d, color)
    this.quad(bps[0], bps[3], bps[2], bps[1], color)
    const sc = sideColor ?? color
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      this.quad(pts[i], bps[i], bps[j], pts[j], sc)
    }
  }

  /**
   * Skin between rings of equal vertex count. Ring vertices loop around the perimeter.
   * Normals auto-orient away from the loft centre unless disabled.
   */
  loft(rings: V3[][], opts: LoftOptions): void {
    const R = rings.length
    if (R < 2) return
    const N = rings[0].length
    let center: V3
    if (opts.center) center = opts.center
    else {
      let sx = 0
      let sy = 0
      let sz = 0
      let cnt = 0
      for (const ring of rings) {
        for (const p of ring) {
          sx += p[0]
          sy += p[1]
          sz += p[2]
          cnt++
        }
      }
      center = [sx / cnt, sy / cnt, sz / cnt]
    }
    const smooth = opts.smooth === true
    const auto = opts.noAutoOrient !== true
    const color = opts.color
    const uvScale = opts.uvScale ?? this.uvScale
    const saveScale = this.uvScale
    if (opts.uvScale !== undefined) this.uvScale = uvScale

    if (!smooth) {
      for (let i = 0; i < R - 1; i++) {
        const r0 = rings[i]
        const r1 = rings[i + 1]
        for (let j = 0; j < N; j++) {
          const j2 = (j + 1) % N
          const a = r0[j]
          const b = r0[j2]
          const c = r1[j2]
          const d = r1[j]
          const n = vCross(vSub(b, a), vSub(c, a))
          const l = vLen(n)
          if (l < 1e-10) continue
          const fc: V3 = [
            (a[0] + b[0] + c[0] + d[0]) / 4,
            (a[1] + b[1] + c[1] + d[1]) / 4,
            (a[2] + b[2] + c[2] + d[2]) / 4,
          ]
          const flip = auto && vDot(n, vSub(fc, center)) < 0
          if (flip) this.quad(a, d, c, b, color)
          else this.quad(a, b, c, d, color)
        }
      }
    } else {
      const total = R * N
      const sum: number[] = new Array(total * 3).fill(0)
      const gi = (i: number, j: number): number => i * N + j
      const addN = (i: number, j: number, n: V3): void => {
        const k = gi(i, j) * 3
        sum[k] += n[0]
        sum[k + 1] += n[1]
        sum[k + 2] += n[2]
      }
      const faces: Array<[number, number, number, number, boolean]> = []
      for (let i = 0; i < R - 1; i++) {
        const r0 = rings[i]
        const r1 = rings[i + 1]
        for (let j = 0; j < N; j++) {
          const j2 = (j + 1) % N
          const a = r0[j]
          const b = r0[j2]
          const c = r1[j2]
          const d = r1[j]
          let n = vCross(vSub(b, a), vSub(c, a))
          const l = vLen(n)
          if (l < 1e-10) continue
          const fc: V3 = [
            (a[0] + b[0] + c[0] + d[0]) / 4,
            (a[1] + b[1] + c[1] + d[1]) / 4,
            (a[2] + b[2] + c[2] + d[2]) / 4,
          ]
          let flip = auto && vDot(n, vSub(fc, center)) < 0
          if (flip) n = [-n[0], -n[1], -n[2]]
          addN(i, j, n)
          addN(i, j2, n)
          addN(i + 1, j2, n)
          addN(i + 1, j, n)
          faces.push([i, j, j2, 0, flip])
        }
      }
      const base = this.vertexCount
      for (let i = 0; i < R; i++) {
        for (let j = 0; j < N; j++) {
          const k = gi(i, j) * 3
          let n: V3 = [sum[k], sum[k + 1], sum[k + 2]]
          if (vLen(n) < 1e-9) n = [0, 1, 0]
          n = vNorm(n)
          this.push(rings[i][j], n, color)
        }
      }
      for (const [i, j, j2, , flip] of faces) {
        const ia = base + gi(i, j)
        const ib = base + gi(i, j2)
        const ic = base + gi(i + 1, j2)
        const id = base + gi(i + 1, j)
        if (!flip) this.indices.push(ia, ib, ic, ia, ic, id)
        else this.indices.push(ia, ic, ib, ia, id, ic)
      }
    }

    const caps = opts.caps ?? 'none'
    if (caps === 'both' || caps === 'start') this.capRing(rings[0], vSub(rings[0][0], rings[1][0]), center, color, true)
    if (caps === 'both' || caps === 'end') this.capRing(rings[R - 1], vSub(rings[R - 1][0], rings[R - 2][0]), center, color, false)

    this.uvScale = saveScale
  }

  private capRing(ring: V3[], outHint: V3, _center: V3, color: Col, _isStart: boolean): void {
    const N = ring.length
    // Newell normal
    let nx = 0
    let ny = 0
    let nz = 0
    for (let i = 0; i < N; i++) {
      const p = ring[i]
      const q = ring[(i + 1) % N]
      nx += (p[1] - q[1]) * (p[2] + q[2])
      ny += (p[2] - q[2]) * (p[0] + q[0])
      nz += (p[0] - q[0]) * (p[1] + q[1])
    }
    let n: V3 = [nx, ny, nz]
    if (vLen(n) < 1e-9) {
      n = outHint
    }
    if (vDot(n, outHint) < 0) n = [-n[0], -n[1], -n[2]]
    const un = vNorm(n)
    let cx = 0
    let cy = 0
    let cz = 0
    for (const p of ring) {
      cx += p[0]
      cy += p[1]
      cz += p[2]
    }
    cx /= N
    cy /= N
    cz /= N
    const c: V3 = [cx, cy, cz]
    // orientation check of ring order against un
    const e1 = vSub(ring[0], c)
    const e2 = vSub(ring[1 % N], c)
    const faceDir = vCross(e1, e2)
    const reverse = vDot(faceDir, un) < 0
    const ci = this.push(c, un, color)
    const start = this.vertexCount
    for (const p of ring) this.push(p, un, color)
    for (let i = 0; i < N; i++) {
      const a = start + i
      const b = start + ((i + 1) % N)
      if (!reverse) this.indices.push(ci, a, b)
      else this.indices.push(ci, b, a)
    }
  }

  /**
   * Revolve a profile around the Z axis (axis='z', points are [radius, z]) or Y axis (axis='y', points are [radius, y]).
   * Profile coordinates must increase along the axis.
   */
  lathe(
    profile: Array<[number, number]>,
    segments: number,
    color: Col,
    opts?: {
      axis?: 'z' | 'y'
      origin?: V3
      smooth?: boolean
      caps?: 'none' | 'both' | 'start' | 'end'
      colorBy?: (i: number) => Col
      uvScale?: number
    },
  ): void {
    const axis = opts?.axis ?? 'z'
    const origin = opts?.origin ?? [0, 0, 0]
    const smooth = opts?.smooth !== false
    const P = profile.length
    if (P < 2) return
    const saveScale = this.uvScale
    if (opts?.uvScale !== undefined) this.uvScale = opts.uvScale

    const pts: V3[][] = []
    const nrm: V3[][] = []
    for (let i = 0; i < P; i++) {
      const [r, a] = profile[i]
      const prev = profile[Math.max(0, i - 1)]
      const next = profile[Math.min(P - 1, i + 1)]
      let dr = next[0] - prev[0]
      let da = next[1] - prev[1]
      const dl = Math.hypot(dr, da)
      if (dl > 1e-9) {
        dr /= dl
        da /= dl
      } else {
        dr = 0
        da = 1
      }
      const ring: V3[] = []
      const nring: V3[] = []
      for (let k = 0; k < segments; k++) {
        const th = (k / segments) * Math.PI * 2
        const cs = Math.cos(th)
        const sn = Math.sin(th)
        if (axis === 'z') {
          ring.push([origin[0] + r * cs, origin[1] + r * sn, origin[2] + a])
          nring.push(vNorm([da * cs, da * sn, -dr]))
        } else {
          ring.push([origin[0] + r * cs, origin[1] + a, origin[2] + r * sn])
          nring.push(vNorm([da * cs, -dr, da * sn]))
        }
      }
      pts.push(ring)
      nrm.push(nring)
    }

    if (smooth) {
      const base = this.vertexCount
      for (let i = 0; i < P; i++) {
        const c = opts?.colorBy ? opts.colorBy(i) : color
        for (let k = 0; k < segments; k++) this.push(pts[i][k], nrm[i][k], c)
      }
      for (let i = 0; i < P - 1; i++) {
        for (let k = 0; k < segments; k++) {
          const k2 = (k + 1) % segments
          const ia = base + i * segments + k
          const ib = base + i * segments + k2
          const ic = base + (i + 1) * segments + k2
          const id = base + (i + 1) * segments + k
          const a = pts[i][k]
          const b = pts[i][k2]
          const cn = pts[i + 1][k2]
          const g = vCross(vSub(b, a), vSub(cn, a))
          const avgN: V3 = [
            nrm[i][k][0] + nrm[i][k2][0] + nrm[i + 1][k2][0] + nrm[i + 1][k][0],
            nrm[i][k][1] + nrm[i][k2][1] + nrm[i + 1][k2][1] + nrm[i + 1][k][1],
            nrm[i][k][2] + nrm[i][k2][2] + nrm[i + 1][k2][2] + nrm[i + 1][k][2],
          ]
          if (vDot(g, avgN) < 0) this.indices.push(ia, ic, ib, ia, id, ic)
          else this.indices.push(ia, ib, ic, ia, ic, id)
        }
      }
    } else {
      for (let i = 0; i < P - 1; i++) {
        const c = opts?.colorBy ? opts.colorBy(i) : color
        for (let k = 0; k < segments; k++) {
          const k2 = (k + 1) % segments
          const a = pts[i][k]
          const b = pts[i][k2]
          const c1 = pts[i + 1][k2]
          const d = pts[i + 1][k]
          const g = vCross(vSub(b, a), vSub(c1, a))
          const avgN: V3 = [
            nrm[i][k][0] + nrm[i][k2][0] + nrm[i + 1][k2][0] + nrm[i + 1][k][0],
            nrm[i][k][1] + nrm[i][k2][1] + nrm[i + 1][k2][1] + nrm[i + 1][k][1],
            nrm[i][k][2] + nrm[i][k2][2] + nrm[i + 1][k2][2] + nrm[i + 1][k][2],
          ]
          if (vDot(g, avgN) < 0) this.quad(a, d, c1, b, c)
          else this.quad(a, b, c1, d, c)
        }
      }
    }

    const caps = opts?.caps ?? 'none'
    const makeCap = (i: number, outward: 1 | -1, c: Col): void => {
      const [r, a] = profile[i]
      if (r < 1e-5) return
      const center: V3 = axis === 'z' ? [origin[0], origin[1], origin[2] + a] : [origin[0], origin[1] + a, origin[2]]
      const normal: V3 = axis === 'z' ? [0, 0, outward] : [0, outward, 0]
      this.disc(center, normal, r, c, segments)
    }
    if (caps === 'both' || caps === 'start') makeCap(0, -1, color)
    if (caps === 'both' || caps === 'end') makeCap(P - 1, 1, color)
    this.uvScale = saveScale
  }

  /** Cylinder between two arbitrary points with optional tapering and caps. */
  cylinderBetween(
    p0: V3,
    p1: V3,
    r0: number,
    r1: number,
    segments: number,
    color: Col,
    opts?: { caps?: boolean; smooth?: boolean; color2?: Col },
  ): void {
    const axis = vSub(p1, p0)
    const len = vLen(axis)
    if (len < 1e-7) return
    const az = vNorm(axis)
    const ref: V3 = Math.abs(az[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
    const ax = vNorm(vCross(ref, az))
    const ay = vNorm(vCross(az, ax))
    // basis: ax × ay = az
    const ringPts: V3[][] = []
    const ringN: V3[][] = []
    for (const [c, r] of [
      [p0, r0],
      [p1, r1],
    ] as Array<[V3, number]>) {
      const rp: V3[] = []
      const rn: V3[] = []
      for (let k = 0; k < segments; k++) {
        const th = (k / segments) * Math.PI * 2
        const cs = Math.cos(th)
        const sn = Math.sin(th)
        const dir: V3 = [ax[0] * cs + ay[0] * sn, ax[1] * cs + ay[1] * sn, ax[2] * cs + ay[2] * sn]
        rp.push([c[0] + dir[0] * r, c[1] + dir[1] * r, c[2] + dir[2] * r])
        rn.push(dir)
      }
      ringPts.push(rp)
      ringN.push(rn)
    }
    const smooth = opts?.smooth !== false
    if (smooth) {
      const base = this.vertexCount
      for (let i = 0; i < 2; i++) {
        for (let k = 0; k < segments; k++) {
          const col = i === 1 && opts?.color2 ? opts.color2 : color
          this.push(ringPts[i][k], ringN[i][k], col)
        }
      }
      for (let k = 0; k < segments; k++) {
        const k2 = (k + 1) % segments
        const ia = base + k
        const ib = base + k2
        const ic = base + segments + k2
        const id = base + segments + k
        const a = ringPts[0][k]
        const b = ringPts[0][k2]
        const c = ringPts[1][k2]
        const g = vCross(vSub(b, a), vSub(c, a))
        const avgN: V3 = [
          ringN[0][k][0] + ringN[0][k2][0] + ringN[1][k2][0] + ringN[1][k][0],
          ringN[0][k][1] + ringN[0][k2][1] + ringN[1][k2][1] + ringN[1][k][1],
          ringN[0][k][2] + ringN[0][k2][2] + ringN[1][k2][2] + ringN[1][k][2],
        ]
        if (vDot(g, avgN) < 0) this.indices.push(ia, ic, ib, ia, id, ic)
        else this.indices.push(ia, ib, ic, ia, ic, id)
      }
    } else {
      for (let k = 0; k < segments; k++) {
        const k2 = (k + 1) % segments
        this.quad(ringPts[0][k], ringPts[0][k2], ringPts[1][k2], ringPts[1][k], color)
      }
    }
    if (opts?.caps) {
      const negAz: V3 = [-az[0], -az[1], -az[2]]
      this.disc(p0, negAz, r0, opts.color2 ?? color, segments)
      this.disc(p1, az, r1, opts.color2 ?? color, segments)
    }
  }

  tube(points: V3[], radius: number, segments: number, color: Col): void {
    for (let i = 0; i < points.length - 1; i++) {
      this.cylinderBetween(points[i], points[i + 1], radius, radius, segments, color)
    }
  }

  sphere(
    center: V3,
    r: number,
    color: Col,
    opts?: { segments?: number; rings?: number; scale?: [number, number, number] },
  ): void {
    const segU = opts?.segments ?? 14
    const segV = opts?.rings ?? 9
    const sx = opts?.scale?.[0] ?? 1
    const sy = opts?.scale?.[1] ?? 1
    const sz = opts?.scale?.[2] ?? 1
    const grid: number[][] = []
    for (let iv = 0; iv <= segV; iv++) {
      const phi = -Math.PI / 2 + (iv / segV) * Math.PI
      const cp = Math.cos(phi)
      const sp = Math.sin(phi)
      const row: number[] = []
      for (let iu = 0; iu < segU; iu++) {
        const th = (iu / segU) * Math.PI * 2
        const p: V3 = [center[0] + r * sx * cp * Math.cos(th), center[1] + r * sy * sp, center[2] + r * sz * cp * Math.sin(th)]
        const nx = (p[0] - center[0]) / (sx * sx)
        const ny = (p[1] - center[1]) / (sy * sy)
        const nz = (p[2] - center[2]) / (sz * sz)
        row.push(this.push(p, vNorm([nx, ny, nz]), color))
      }
      grid.push(row)
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const iu2 = (iu + 1) % segU
        const a = grid[iv][iu]
        const b = grid[iv][iu2]
        const c = grid[iv + 1][iu2]
        const d = grid[iv + 1][iu]
        const pa: V3 = [this.positions[a * 3], this.positions[a * 3 + 1], this.positions[a * 3 + 2]]
        const pb: V3 = [this.positions[b * 3], this.positions[b * 3 + 1], this.positions[b * 3 + 2]]
        const pc: V3 = [this.positions[c * 3], this.positions[c * 3 + 1], this.positions[c * 3 + 2]]
        const na: V3 = [this.normals[a * 3], this.normals[a * 3 + 1], this.normals[a * 3 + 2]]
        const nb: V3 = [this.normals[b * 3], this.normals[b * 3 + 1], this.normals[b * 3 + 2]]
        const nc: V3 = [this.normals[c * 3], this.normals[c * 3 + 1], this.normals[c * 3 + 2]]
        const nd: V3 = [this.normals[d * 3], this.normals[d * 3 + 1], this.normals[d * 3 + 2]]
        const g = vCross(vSub(pb, pa), vSub(pc, pa))
        const avg: V3 = [na[0] + nb[0] + nc[0] + nd[0], na[1] + nb[1] + nc[1] + nd[1], na[2] + nb[2] + nc[2] + nd[2]]
        if (vDot(g, avg) < 0) this.indices.push(a, c, b, a, d, c)
        else this.indices.push(a, b, c, a, c, d)
      }
    }
  }

  disc(center: V3, normal: V3, radius: number, color: Col, segments = 16): void {
    const un = vNorm(normal)
    const { ux, uz } = basisFromNormal(un)
    const ring: V3[] = []
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cs = Math.cos(th)
      const sn = Math.sin(th)
      ring.push([
        center[0] + (ux[0] * cs + uz[0] * sn) * radius,
        center[1] + (ux[1] * cs + uz[1] * sn) * radius,
        center[2] + (ux[2] * cs + uz[2] * sn) * radius,
      ])
    }
    const ci = this.push(center, un, color)
    const start = this.vertexCount
    for (const p of ring) this.push(p, un, color)
    const d = vDot(vCross(vSub(ring[0], center), vSub(ring[1 % segments], center)), un)
    for (let k = 0; k < segments; k++) {
      const a = start + k
      const b = start + ((k + 1) % segments)
      if (d >= 0) this.indices.push(ci, a, b)
      else this.indices.push(ci, b, a)
    }
  }

  build(): THREE.BufferGeometry | null {
    if (this.indices.length === 0) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(new THREE.Uint32BufferAttribute(this.indices, 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

/** Auto-pick a decal corner layout on a vertical-ish tank side so text reads left-to-right. */
export function decalSideCorners(
  side: 1 | -1,
  xBottom: number,
  xTop: number,
  yCenter: number,
  zCenter: number,
  height: number,
  width: number,
): [V3, V3, V3, V3] {
  const hz = width / 2
  const hh = height / 2
  if (side > 0) {
    // +X side: viewer sees +Z on the left
    return [
      [xBottom, yCenter - hh, zCenter + hz],
      [xBottom, yCenter - hh, zCenter - hz],
      [xTop, yCenter + hh, zCenter - hz],
      [xTop, yCenter + hh, zCenter + hz],
    ]
  }
  return [
    [xBottom, yCenter - hh, zCenter - hz],
    [xBottom, yCenter - hh, zCenter + hz],
    [xTop, yCenter + hh, zCenter + hz],
    [xTop, yCenter + hh, zCenter - hz],
  ]
}
