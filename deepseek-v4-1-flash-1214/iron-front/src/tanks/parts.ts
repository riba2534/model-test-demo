import * as THREE from 'three'
import { basisFromNormal, lit, MeshBuilder, vAdd, vCross, vNorm, vScale, vSub } from './builder.ts'
import type { Col, V3 } from './builder.ts'

/* Shared weathered-material tints (multiplied by the paint texture). */
export const WHITE = 0xffffff
export const STEEL = 0xb8bab2
export const DARK_STEEL = 0x6a6c66
export const RUST = 0xb07a50
export const WOOD = 0xd0a878
export const RUBBER = 0x55554f
export const GLASS = 0xfff2c8
export const BORE = 0x080808
export const DARK = 0x1a1a18
export const RED_LAMP = 0xd8402e

export const TRACK_RADIUS_OFFSET = 0.035
export const WHEEL_Y_OFFSET = 0.1

/* ------------------------------------------------------------------ *
 * Unit wheel / drive wheel / track link / antenna geometries (shared)
 * ------------------------------------------------------------------ */

const wheelPlanarUV = (y: number, z: number): [number, number] => [0.27 + y * 0.23, 0.5 + z * 0.23]

export function buildWheelGeometry(segments = 18): THREE.BufferGeometry {
  const mb = new MeshBuilder(0.34)
  const treadUV = (th: number, x: number): [number, number] => [
    0.54 + ((th / (Math.PI * 2)) % 1 + 1) % 1 * 0.42,
    0.12 + (x + 0.5) * 0.76,
  ]
  // tread band
  {
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th)
      const sz = Math.sin(th)
      mb.push([-0.5, cy, sz], [0, cy, sz], WHITE, treadUV(th, -0.5))
      mb.push([0.5, cy, sz], [0, cy, sz], WHITE, treadUV(th, 0.5))
    }
    for (let k = 0; k < segments; k++) {
      const k2 = (k + 1) % segments
      const a = base + k * 2
      const b = base + k * 2 + 1
      const d = base + k2 * 2
      const c = base + k2 * 2 + 1
      mb.indices.push(a, d, c, a, c, b)
    }
  }
  // side walls (annulus r 1 -> 0.78)
  const addAnnulus = (x: number, n: V3, flip: boolean): void => {
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th)
      const sz = Math.sin(th)
      mb.push([x, cy, sz], n, WHITE, wheelPlanarUV(cy, sz))
      mb.push([x, cy * 0.78, sz * 0.78], n, WHITE, wheelPlanarUV(cy * 0.78, sz * 0.78))
    }
    for (let k = 0; k < segments; k++) {
      const k2 = (k + 1) % segments
      const o1 = base + k * 2
      const i1 = base + k * 2 + 1
      const o2 = base + k2 * 2
      const i2 = base + k2 * 2 + 1
      if (!flip) mb.indices.push(o1, o2, i2, o1, i2, i1)
      else mb.indices.push(o1, i1, i2, o1, i2, o2)
    }
  }
  addAnnulus(0.5, [1, 0, 0], false)
  addAnnulus(-0.5, [-1, 0, 0], true)
  // recessed dish discs at x = +-0.42
  const addDish = (x: number, nx: number): void => {
    const n: V3 = [nx, 0, 0]
    const ci = mb.push([x, 0, 0], n, WHITE, wheelPlanarUV(0, 0))
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th) * 0.78
      const sz = Math.sin(th) * 0.78
      mb.push([x, cy, sz], n, WHITE, wheelPlanarUV(cy, sz))
    }
    for (let k = 0; k < segments; k++) {
      const a = base + k
      const b = base + ((k + 1) % segments)
      if (nx > 0) mb.indices.push(ci, a, b)
      else mb.indices.push(ci, b, a)
    }
  }
  addDish(0.42, 1)
  addDish(-0.42, -1)
  // lip wall connecting side plane to recessed dish
  const addLip = (side: 1 | -1): void => {
    const xs = side * 0.5
    const xd = side * 0.42
    const nx = -side
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th)
      const sz = Math.sin(th)
      const n: V3 = [nx * 0.3, -cy * 0.95, -sz * 0.95]
      const y = cy * 0.78
      const z = sz * 0.78
      if (side > 0) {
        mb.push([xd, y, z], n, WHITE, wheelPlanarUV(y, z))
        mb.push([xs, y, z], n, WHITE, wheelPlanarUV(y, z))
      } else {
        mb.push([xs, y, z], n, WHITE, wheelPlanarUV(y, z))
        mb.push([xd, y, z], n, WHITE, wheelPlanarUV(y, z))
      }
    }
    for (let k = 0; k < segments; k++) {
      const k2 = (k + 1) % segments
      const a = base + k * 2
      const b = base + k * 2 + 1
      const d = base + k2 * 2
      const c = base + k2 * 2 + 1
      if (side > 0) mb.indices.push(a, b, c, a, c, d)
      else mb.indices.push(a, b, c, a, c, d)
    }
  }
  addLip(1)
  addLip(-1)
  // hub
  mb.cylinderBetween([-0.55, 0, 0], [0.55, 0, 0], 0.17, 0.17, 12, WHITE, { caps: true, smooth: true })
  // bolt heads on both sides
  for (const side of [1, -1] as const) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3
      const y = Math.cos(a) * 0.465
      const z = Math.sin(a) * 0.465
      mb.cylinderBetween([side * 0.41, y, z], [side * 0.475, y, z], 0.055, 0.048, 5, WHITE, { caps: true, smooth: true })
    }
  }
  return mb.build() as THREE.BufferGeometry
}

export function buildDriveWheelGeometry(segments = 18): THREE.BufferGeometry {
  const mb = new MeshBuilder(0.34)
  // outer rim barrel
  mb.cylinderBetween([-0.5, 0, 0], [0.5, 0, 0], 0.96, 0.96, segments, WHITE, { smooth: true })
  // side annuli with planar wheel texture mapping
  const addAnnulus = (x: number, n: V3, flip: boolean): void => {
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th)
      const sz = Math.sin(th)
      mb.push([x, cy, sz], n, WHITE, wheelPlanarUV(cy, sz))
      mb.push([x, cy * 0.64, sz * 0.64], n, WHITE, wheelPlanarUV(cy * 0.64, sz * 0.64))
    }
    for (let k = 0; k < segments; k++) {
      const k2 = (k + 1) % segments
      const o1 = base + k * 2
      const i1 = base + k * 2 + 1
      const o2 = base + k2 * 2
      const i2 = base + k2 * 2 + 1
      if (!flip) mb.indices.push(o1, o2, i2, o1, i2, i1)
      else mb.indices.push(o1, i1, i2, o1, i2, o2)
    }
  }
  addAnnulus(0.5, [1, 0, 0], false)
  addAnnulus(-0.5, [-1, 0, 0], true)
  // dark recessed backing discs
  mb.disc([0.36, 0, 0], [1, 0, 0], 0.64, lit(0x4a4a44, 0.55), segments)
  mb.disc([-0.36, 0, 0], [-1, 0, 0], 0.64, lit(0x4a4a44, 0.55), segments)
  // spokes
  for (const side of [1, -1] as const) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.15
      const c = Math.cos(a)
      const s = Math.sin(a)
      mb.obb([side * 0.44, 0.43 * c, 0.43 * s], [1, 0, 0], [0, c, s], [0, -s, c], 0.1, 0.74, 0.14, WHITE)
    }
  }
  // hub
  mb.cylinderBetween([-0.57, 0, 0], [0.57, 0, 0], 0.21, 0.21, 12, WHITE, { caps: true, smooth: true })
  // drive teeth around rim
  const teeth = 16
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    mb.box(0, 1.04 * c, 1.04 * s, 0.82, 0.24, 0.13, lit(WHITE, 0.92), [a, 0, 0])
  }
  return mb.build() as THREE.BufferGeometry
}

export function buildIdlerGeometry(segments = 18): THREE.BufferGeometry {
  const mb = new MeshBuilder(0.34)
  mb.cylinderBetween([-0.5, 0, 0], [0.5, 0, 0], 1.0, 1.0, segments, WHITE, { smooth: true })
  const addAnnulus = (x: number, n: V3, flip: boolean): void => {
    const base = mb.vertexCount
    for (let k = 0; k < segments; k++) {
      const th = (k / segments) * Math.PI * 2
      const cy = Math.cos(th)
      const sz = Math.sin(th)
      mb.push([x, cy, sz], n, WHITE, wheelPlanarUV(cy, sz))
      mb.push([x, cy * 0.68, sz * 0.68], n, WHITE, wheelPlanarUV(cy * 0.68, sz * 0.68))
    }
    for (let k = 0; k < segments; k++) {
      const k2 = (k + 1) % segments
      const o1 = base + k * 2
      const i1 = base + k * 2 + 1
      const o2 = base + k2 * 2
      const i2 = base + k2 * 2 + 1
      if (!flip) mb.indices.push(o1, o2, i2, o1, i2, i1)
      else mb.indices.push(o1, i1, i2, o1, i2, o2)
    }
  }
  addAnnulus(0.5, [1, 0, 0], false)
  addAnnulus(-0.5, [-1, 0, 0], true)
  mb.disc([0.36, 0, 0], [1, 0, 0], 0.68, lit(0x4a4a44, 0.5), segments)
  mb.disc([-0.36, 0, 0], [-1, 0, 0], 0.68, lit(0x4a4a44, 0.5), segments)
  for (const side of [1, -1] as const) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.1
      const c = Math.cos(a)
      const s = Math.sin(a)
      mb.obb([side * 0.44, 0.46 * c, 0.46 * s], [1, 0, 0], [0, c, s], [0, -s, c], 0.1, 0.78, 0.12, WHITE)
    }
  }
  mb.cylinderBetween([-0.57, 0, 0], [0.57, 0, 0], 0.21, 0.21, 12, WHITE, { caps: true, smooth: true })
  // rim wear ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    mb.box(0, 0.99 * c, 0.99 * s, 0.86, 0.08, 0.12, lit(WHITE, 0.92), [a, 0, 0])
  }
  return mb.build() as THREE.BufferGeometry
}

export function buildTrackLinkGeometry(): THREE.BufferGeometry {
  const mb = new MeshBuilder(1.6)
  // local: X = track width (unit), Y = outward thickness (meters), Z = along travel (unit, scaled by link length)
  mb.box(0, 0, 0, 1, 0.05, 0.84, lit(WHITE, 0.78))
  mb.box(0, 0.045, 0, 1, 0.04, 0.14, lit(WHITE, 1.15))
  mb.box(0, -0.075, 0, 0.12, 0.1, 0.14, lit(DARK_STEEL, 0.55))
  return mb.build() as THREE.BufferGeometry
}

export function buildAntennaGeometry(): THREE.BufferGeometry {
  const mb = new MeshBuilder(1)
  mb.cylinderBetween([0, 0, 0], [0, 0.12, 0], 0.045, 0.035, 8, 0x3a3a36, { caps: true, smooth: true })
  mb.cylinderBetween([0, 0.12, 0], [0, 0.24, 0], 0.03, 0.026, 8, 0x2a2a28, { smooth: true })
  mb.cylinderBetween([0, 0.24, 0], [0, 0.85, 0], 0.017, 0.012, 6, 0x5e5e56, { smooth: true })
  mb.cylinderBetween([0, 0.85, 0], [0, 2.05, 0], 0.012, 0.004, 6, 0x75756c, { smooth: true, caps: true })
  return mb.build() as THREE.BufferGeometry
}

/* ------------------------------------------------------------------ *
 * Suspension + track loop
 * ------------------------------------------------------------------ */

export interface WheelPlacement {
  side: 1 | -1
  x: number
  y: number
  z: number
  r: number
  w: number
  kind?: 'sprocket' | 'idler'
}

export interface SuspensionSpec {
  trackWidth: number
  trackX: number
  linkSpacing: number
  /** road wheels + return rollers: each axle may have several wheel discs along x (interleaved). */
  axles: Array<{ z: number; y: number; r: number; w: number; xOffsets: number[] }>
  sprocket: { z: number; y: number; r: number; w: number }
  idler: { z: number; y: number; r: number; w: number }
  rollers?: Array<{ z: number; y: number; r: number; w: number }>
}

export interface TrackLoop {
  z: Float32Array
  y: Float32Array
  tz: Float32Array
  ty: Float32Array
  count: number
  length: number
}

export interface SuspensionBuild {
  road: WheelPlacement[]
  drive: WheelPlacement[]
  loop: TrackLoop
}

function convexHull2D(points: Array<[number, number]>): Array<[number, number]> {
  const pts = points.slice().sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]))
  const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: Array<[number, number]> = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: Array<[number, number]> = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

export function buildTrackLoop(circles: Array<{ z: number; y: number; r: number }>, samples = 256): TrackLoop {
  const pts: Array<[number, number]> = []
  for (const c of circles) {
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2
      pts.push([c.z + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r])
    }
  }
  const hull = convexHull2D(pts)
  const H = hull.length
  const segLen: number[] = []
  let total = 0
  for (let i = 0; i < H; i++) {
    const a = hull[i]
    const b = hull[(i + 1) % H]
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    segLen.push(l)
    total += l
  }
  const z = new Float32Array(samples)
  const y = new Float32Array(samples)
  const tz = new Float32Array(samples)
  const ty = new Float32Array(samples)
  let seg = 0
  let segStart = 0
  for (let k = 0; k < samples; k++) {
    const s = (k / samples) * total
    while (seg < H - 1 && segStart + segLen[seg] < s) {
      segStart += segLen[seg]
      seg++
    }
    const a = hull[seg]
    const b = hull[(seg + 1) % H]
    const t = segLen[seg] > 1e-9 ? (s - segStart) / segLen[seg] : 0
    z[k] = a[0] + (b[0] - a[0]) * t
    y[k] = a[1] + (b[1] - a[1]) * t
    const dl = segLen[seg] > 1e-9 ? segLen[seg] : 1
    tz[k] = (b[0] - a[0]) / dl
    ty[k] = (b[1] - a[1]) / dl
  }
  return { z, y, tz, ty, count: samples, length: total }
}

export function buildSuspension(spec: SuspensionSpec): SuspensionBuild {
  const road: WheelPlacement[] = []
  const drive: WheelPlacement[] = []
  const circles: Array<{ z: number; y: number; r: number }> = []
  for (const side of [1, -1] as const) {
    for (const ax of spec.axles) {
      for (const off of ax.xOffsets) {
        road.push({ side, x: side * (spec.trackX + off), y: ax.y, z: ax.z, r: ax.r, w: ax.w })
      }
      circles.push({ z: ax.z, y: ax.y, r: ax.r + TRACK_RADIUS_OFFSET })
    }
    if (spec.rollers) {
      for (const ro of spec.rollers) {
        road.push({ side, x: side * spec.trackX, y: ro.y, z: ro.z, r: ro.r, w: ro.w })
        circles.push({ z: ro.z, y: ro.y, r: ro.r + TRACK_RADIUS_OFFSET })
      }
    }
    drive.push({
      side,
      x: side * spec.trackX,
      y: spec.sprocket.y,
      z: spec.sprocket.z,
      r: spec.sprocket.r,
      w: spec.sprocket.w,
      kind: 'sprocket',
    })
    drive.push({ side, x: side * spec.trackX, y: spec.idler.y, z: spec.idler.z, r: spec.idler.r, w: spec.idler.w, kind: 'idler' })
    circles.push({ z: spec.sprocket.z, y: spec.sprocket.y, r: spec.sprocket.r + TRACK_RADIUS_OFFSET })
    circles.push({ z: spec.idler.z, y: spec.idler.y, r: spec.idler.r + TRACK_RADIUS_OFFSET })
  }
  const loop = buildTrackLoop(circles)
  return { road, drive, loop }
}

/* ------------------------------------------------------------------ *
 * Detail helpers for vehicle models
 * ------------------------------------------------------------------ */

export function addBolt(mb: MeshBuilder, p: V3, n: V3, size = 0.022, color: Col = DARK_STEEL): void {
  const nn = vNorm(n)
  const a: V3 = [p[0] - nn[0] * 0.006, p[1] - nn[1] * 0.006, p[2] - nn[2] * 0.006]
  const b: V3 = [p[0] + nn[0] * size * 0.65, p[1] + nn[1] * size * 0.65, p[2] + nn[2] * size * 0.65]
  mb.cylinderBetween(a, b, size * 0.52, size * 0.42, 5, color, { caps: true, smooth: true })
}

export function addBoltRow(
  mb: MeshBuilder,
  a: V3,
  b: V3,
  count: number,
  normal: V3,
  size = 0.022,
  color: Col = DARK_STEEL,
): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1)
    const p: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
    addBolt(mb, p, normal, size, color)
  }
}

export function addWeldSeam(mb: MeshBuilder, a: V3, b: V3, r = 0.015, color: Col = DARK_STEEL): void {
  mb.cylinderBetween(a, b, r, r, 4, color, { smooth: false, caps: true })
}

export function addHatchOnPlane(
  mb: MeshBuilder,
  center: V3,
  normal: V3,
  radius: number,
  opts?: { hinge?: V3; handle?: boolean; color?: Col; height?: number },
): void {
  const { ux, uy, uz } = basisFromNormal(normal)
  const col = opts?.color ?? WHITE
  const h = opts?.height ?? 0.045
  // base seam ring
  const p0: V3 = [center[0] + uy[0] * 0.012, center[1] + uy[1] * 0.012, center[2] + uy[2] * 0.012]
  const p1: V3 = [p0[0] + uy[0] * 0.035, p0[1] + uy[1] * 0.035, p0[2] + uy[2] * 0.035]
  mb.cylinderBetween(p0, p1, radius, radius, 18, lit(col, 0.86), { caps: true, smooth: true })
  // raised lid
  const lc: V3 = [center[0] + uy[0] * (0.04 + h * 0.5), center[1] + uy[1] * (0.04 + h * 0.5), center[2] + uy[2] * (0.04 + h * 0.5)]
  const l0: V3 = [center[0] + uy[0] * 0.04, center[1] + uy[1] * 0.04, center[2] + uy[2] * 0.04]
  const l1: V3 = [l0[0] + uy[0] * h, l0[1] + uy[1] * h, l0[2] + uy[2] * h]
  mb.cylinderBetween(l0, l1, radius * 0.86, radius * 0.84, 18, col, { caps: true, smooth: true })
  // hinge
  const hd = opts?.hinge ?? uz
  const hingeAxis = vNorm(vCross(uy, hd))
  const hc: V3 = [lc[0] + hd[0] * radius * 0.9, lc[1] + hd[1] * radius * 0.9, lc[2] + hd[2] * radius * 0.9]
  mb.obb(hc, hingeAxis, uy, vNorm(vCross(hingeAxis, uy)), radius * 0.42, 0.05, 0.09, lit(DARK_STEEL, 0.8))
  if (opts?.handle !== false) {
    const hh: V3 = [lc[0] - hd[0] * radius * 0.45 + uy[0] * h * 0.55, lc[1] - hd[1] * radius * 0.45 + uy[1] * h * 0.55, lc[2] - hd[2] * radius * 0.45 + uy[2] * h * 0.55]
    mb.obb(hh, ux, uy, uz, radius * 0.5, 0.03, 0.035, lit(DARK_STEEL, 0.85))
  }
}

export function addCupola(
  mb: MeshBuilder,
  center: V3,
  radius: number,
  height: number,
  opts?: { slits?: number; color?: Col; hatch?: boolean },
): number {
  const col = opts?.color ?? WHITE
  const [cx, cy, cz] = center
  const baseH = 0.03
  const drumH = height * 0.58
  const capH = height * 0.24
  mb.cylinderBetween([cx, cy, cz], [cx, cy + baseH, cz], radius * 1.04, radius, 16, lit(col, 0.86), {
    smooth: true,
    caps: true,
  })
  mb.cylinderBetween([cx, cy + baseH, cz], [cx, cy + baseH + drumH, cz], radius * 0.82, radius * 0.8, 16, col, {
    smooth: true,
    caps: true,
  })
  const slits = opts?.slits ?? 5
  for (let i = 0; i < slits; i++) {
    const a = (i / slits) * Math.PI * 2 + 0.2
    const bx = cx + Math.cos(a) * radius * 0.8
    const bz = cz + Math.sin(a) * radius * 0.8
    mb.obb(
      [bx, cy + baseH + drumH * 0.62, bz],
      [Math.cos(a), 0, Math.sin(a)],
      [0, 1, 0],
      [-Math.sin(a), 0, Math.cos(a)],
      0.035,
      0.055,
      radius * 0.34,
      lit(DARK, 0.5),
    )
  }
  const capY = cy + baseH + drumH
  mb.cylinderBetween([cx, capY, cz], [cx, capY + capH, cz], radius * 0.9, radius * 0.84, 16, col, {
    smooth: true,
    caps: true,
  })
  const topY = capY + capH
  if (opts?.hatch !== false) {
    mb.cylinderBetween([cx, topY, cz], [cx, topY + 0.028, cz], radius * 0.64, radius * 0.62, 16, lit(col, 1.05), {
      smooth: true,
      caps: true,
    })
    mb.box(cx - radius * 0.2, topY + 0.055, cz, radius * 0.42, 0.03, 0.04, lit(DARK_STEEL, 0.85))
    mb.box(cx - radius * 0.85, topY + 0.012, cz, 0.1, 0.05, radius * 0.42, lit(DARK_STEEL, 0.8))
  }
  return topY + (opts?.hatch !== false ? 0.07 : 0)
}

export function addHatchRect(
  mb: MeshBuilder,
  center: V3,
  normal: V3,
  width: number,
  length: number,
  opts?: { color?: Col; hingeSide?: 1 | -1; slit?: boolean; thickness?: number },
): void {
  const { ux, uy, uz } = basisFromNormal(normal)
  const col = opts?.color ?? WHITE
  const th = opts?.thickness ?? 0.045
  const c: V3 = [center[0] + uy[0] * th * 0.5, center[1] + uy[1] * th * 0.5, center[2] + uy[2] * th * 0.5]
  mb.obb(c, ux, uy, uz, width, th, length, col)
  // dark seam under
  const seam: V3 = [center[0] + uy[0] * 0.008, center[1] + uy[1] * 0.008, center[2] + uy[2] * 0.008]
  mb.obb(seam, ux, uy, uz, width * 1.08, 0.014, length * 1.08, lit(DARK_STEEL, 0.7))
  // hinge
  const hs = opts?.hingeSide ?? 1
  const hc: V3 = [
    c[0] + uz[0] * length * 0.46 * hs + uy[0] * th * 0.6,
    c[1] + uz[1] * length * 0.46 * hs + uy[1] * th * 0.6,
    c[2] + uz[2] * length * 0.46 * hs + uy[2] * th * 0.6,
  ]
  mb.obb(hc, ux, uy, uz, width * 0.3, 0.035, 0.07, lit(DARK_STEEL, 0.8))
  // handle
  const hnd: V3 = [c[0] - uz[0] * length * 0.25 * hs + uy[0] * th * 0.6, c[1] + uy[1] * th * 0.6, c[2] - uz[2] * length * 0.25 * hs + uy[2] * th * 0.6]
  mb.obb(hnd, ux, uy, uz, width * 0.35, 0.03, 0.035, lit(DARK_STEEL, 0.85))
  if (opts?.slit) {
    const sc: V3 = [c[0] + uz[0] * length * 0.2 + uy[0] * th * 0.55, c[1] + uy[1] * th * 0.55, c[2] + uz[2] * length * 0.2 + uy[2] * th * 0.55]
    mb.obb(sc, ux, uy, uz, width * 0.55, 0.018, 0.045, lit(DARK, 0.5))
  }
}

export function addPeriscope(mb: MeshBuilder, p: V3, normal: V3, forward: V3, color: Col = WHITE): void {
  const uy = vNorm(normal)
  const uz = vNorm(forward)
  const ux = vNorm(vCross(uy, uz))
  mb.obb([p[0] + uy[0] * 0.045, p[1] + uy[1] * 0.045, p[2] + uy[2] * 0.045], ux, uy, uz, 0.17, 0.09, 0.12, color)
  const gp: V3 = [
    p[0] + uy[0] * 0.095 + uz[0] * 0.05,
    p[1] + uy[1] * 0.095 + uz[1] * 0.05,
    p[2] + uy[2] * 0.095 + uz[2] * 0.05,
  ]
  mb.obb(gp, ux, uy, uz, 0.115, 0.018, 0.03, lit(GLASS, 4))
}

export function addHeadlight(mb: MeshBuilder, x: number, y: number, z: number, opts?: { facing?: number; scale?: number }): void {
  const s = opts?.scale ?? 1
  const yaw = opts?.facing ?? 0
  const ux: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)]
  const uy: V3 = [0, 1, 0]
  const uz: V3 = [Math.sin(yaw), 0, Math.cos(yaw)]
  // bracket
  mb.obb([x, y - 0.1 * s, z - 0.04 * s], ux, uy, uz, 0.07 * s, 0.16 * s, 0.06 * s, lit(DARK_STEEL, 0.8))
  // housing
  const c0: V3 = [x - uz[0] * 0.06 * s, y, z - uz[2] * 0.06 * s]
  const c1: V3 = [x + uz[0] * 0.07 * s, y, z + uz[2] * 0.07 * s]
  mb.cylinderBetween(c0, c1, 0.095 * s, 0.105 * s, 12, WHITE, { smooth: true, caps: true })
  // rim
  const r0: V3 = [x + uz[0] * 0.07 * s, y, z + uz[2] * 0.07 * s]
  const r1: V3 = [x + uz[0] * 0.1 * s, y, z + uz[2] * 0.1 * s]
  mb.cylinderBetween(r0, r1, 0.11 * s, 0.105 * s, 12, lit(DARK_STEEL, 0.75), { smooth: true, caps: true })
  // lens
  const lp: V3 = [x + uz[0] * 0.102 * s, y, z + uz[2] * 0.102 * s]
  mb.disc(lp, uz, 0.082 * s, lit(GLASS, 9), 12)
  // brush guard bars
  for (const off of [-0.06, 0.06]) {
    mb.obb(
      [lp[0] + uz[0] * 0.035 + ux[0] * off * s, y, lp[2] + uz[2] * 0.035 + ux[2] * off * s],
      ux,
      uy,
      uz,
      0.018 * s,
      0.21 * s,
      0.02 * s,
      lit(DARK_STEEL, 0.7),
    )
  }
  mb.obb([lp[0] + uz[0] * 0.035, y + 0.08 * s, lp[2] + uz[2] * 0.035], ux, uy, uz, 0.2 * s, 0.018 * s, 0.02 * s, lit(DARK_STEEL, 0.7))
}

export function addGrille(
  mb: MeshBuilder,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  d: number,
  opts?: { slats?: number; across?: boolean; color?: Col; yaw?: number },
): void {
  const slats = opts?.slats ?? 7
  const yaw = opts?.yaw ?? 0
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const ux: V3 = [c, 0, -s]
  const uy: V3 = [0, 1, 0]
  const uz: V3 = [s, 0, c]
  const col = opts?.color ?? WHITE
  // dark recessed base
  mb.obb([cx, cy + 0.012, cz], ux, uy, uz, w, 0.02, d, lit(DARK, 0.5))
  // frame
  const ft = 0.045
  mb.obb([cx + ux[0] * (w / 2 - ft / 2), cy + 0.035, cz + ux[2] * (w / 2 - ft / 2)], ux, uy, uz, ft, 0.055, d, col)
  mb.obb([cx - ux[0] * (w / 2 - ft / 2), cy + 0.035, cz - ux[2] * (w / 2 - ft / 2)], ux, uy, uz, ft, 0.055, d, col)
  mb.obb([cx + uz[0] * (d / 2 - ft / 2), cy + 0.035, cz + uz[2] * (d / 2 - ft / 2)], ux, uy, uz, w, 0.055, ft, col)
  mb.obb([cx - uz[0] * (d / 2 - ft / 2), cy + 0.035, cz - uz[2] * (d / 2 - ft / 2)], ux, uy, uz, w, 0.055, ft, col)
  // slats
  const across = opts?.across ?? true
  for (let i = 0; i < slats; i++) {
    const t = (i + 0.5) / slats - 0.5
    if (across) {
      mb.obb([cx + uz[0] * d * t, cy + 0.04, cz + uz[2] * d * t], ux, uy, uz, w - ft * 1.6, 0.028, (d / slats) * 0.42, lit(col, 0.85), )
    } else {
      mb.obb([cx + ux[0] * w * t, cy + 0.04, cz + ux[2] * w * t], ux, uy, uz, (w / slats) * 0.42, 0.028, d - ft * 1.6, lit(col, 0.85))
    }
  }
}

export function addStowageBox(mb: MeshBuilder, center: V3, size: V3, color: Col = WHITE, yaw = 0): void {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const ux: V3 = [c, 0, -s]
  const uy: V3 = [0, 1, 0]
  const uz: V3 = [s, 0, c]
  mb.obb(center, ux, uy, uz, size[0], size[1], size[2], color)
  // lid seam + latch strips
  mb.obb([center[0] + ux[0] * 0.0, center[1] + size[1] * 0.5 + 0.006, center[2]], ux, uy, uz, size[0] * 1.02, 0.02, size[2] * 1.02, lit(DARK_STEEL, 0.7))
  for (const k of [-0.28, 0.28]) {
    mb.obb(
      [center[0] + uz[0] * size[2] * k + ux[0] * size[0] * 0.5, center[1] + 0.02, center[2] + uz[2] * size[2] * k + ux[2] * size[0] * 0.5],
      ux,
      uy,
      uz,
      0.025,
      0.1,
      0.07,
      lit(DARK_STEEL, 0.85),
    )
  }
}

export function addSpareTrackLink(
  mb: MeshBuilder,
  center: V3,
  u: V3, // across link width (long axis)
  n: V3, // outward normal
  width = 0.5,
  length = 0.14,
  thickness = 0.05,
): void {
  const ux = vNorm(u)
  const uy = vNorm(n)
  const uz = vNorm(vCross(ux, uy))
  const half = thickness / 2
  mb.obb([center[0] + uy[0] * half, center[1] + uy[1] * half, center[2] + uy[2] * half], ux, uy, uz, width, thickness, length, lit(WHITE, 0.82))
  mb.obb(
    [center[0] + uy[0] * (thickness + 0.018), center[1] + uy[1] * (thickness + 0.018), center[2] + uy[2] * (thickness + 0.018)],
    ux,
    uy,
    uz,
    width * 0.98,
    0.036,
    length * 0.34,
    lit(WHITE, 1.1),
  )
  // end connectors
  for (const k of [-0.46, 0.46]) {
    mb.obb(
      [center[0] + uy[0] * (thickness * 0.5) + uz[0] * length * k, center[1] + uy[1] * (thickness * 0.5) + uz[1] * length * k, center[2] + uy[2] * (thickness * 0.5) + uz[2] * length * k],
      ux,
      uy,
      uz,
      width * 0.14,
      thickness * 0.7,
      length * 1.04,
      lit(WHITE, 0.72),
    )
  }
}

export function addToggleTool(
  mb: MeshBuilder,
  start: V3,
  dir: V3,
  normal: V3,
  length: number,
  kind: 'shovel' | 'axe' | 'sledge' | 'crowbar',
): void {
  const d = vNorm(dir)
  const n = vNorm(normal)
  const side = vNorm(vCross(n, d))
  const ux = side
  const uy = n
  const uz = d
  const point = (t: number, offN = 0.025): V3 => [
    start[0] + d[0] * t + n[0] * offN,
    start[1] + d[1] * t + n[1] * offN,
    start[2] + d[2] * t + n[2] * offN,
  ]
  if (kind === 'crowbar') {
    mb.cylinderBetween(point(0), point(length), 0.02, 0.022, 5, lit(STEEL, 0.9), { caps: true })
    mb.cylinderBetween(point(length), [point(length)[0] + n[0] * 0.1, point(length)[1] + n[1] * 0.1, point(length)[2] + n[2] * 0.1], 0.02, 0.016, 5, lit(STEEL, 0.9), { caps: true })
    return
  }
  // wooden handle
  mb.cylinderBetween(point(0), point(length), 0.023, 0.021, 6, WOOD, { caps: true, smooth: true })
  if (kind === 'shovel') {
    const bc = point(length + 0.1, 0.012)
    mb.obb(bc, ux, uy, uz, 0.2, 0.028, 0.3, lit(STEEL, 0.85))
  } else if (kind === 'axe') {
    const hc = point(length * 0.82, 0.02)
    mb.obb(hc, ux, uy, uz, 0.22, 0.03, 0.1, lit(STEEL, 0.85))
  } else {
    const hc = point(length * 0.86, 0.03)
    mb.obb(hc, ux, uy, uz, 0.24, 0.075, 0.1, lit(STEEL, 0.8))
  }
}

export function addSmokeDischargers(mb: MeshBuilder, side: 1 | -1, x: number, y: number, z: number, spreadZ = 0.22): void {
  for (let i = 0; i < 3; i++) {
    const p: V3 = [x, y, z + (i - 1) * spreadZ]
    const dir = vNorm([side * 0.65, 0.55, 0.35 + (i - 1) * 0.25])
    const q: V3 = [p[0] + dir[0] * 0.26, p[1] + dir[1] * 0.26, p[2] + dir[2] * 0.26]
    mb.cylinderBetween(p, q, 0.06, 0.05, 8, WHITE, { smooth: true, caps: true })
    const r: V3 = [q[0] + dir[0] * 0.01, q[1] + dir[1] * 0.01, q[2] + dir[2] * 0.01]
    mb.disc(r, dir, 0.04, lit(DARK, 0.6), 8)
  }
}

export function addCable(mb: MeshBuilder, pts: V3[], radius = 0.03, color: Col = lit(DARK_STEEL, 0.75)): void {
  mb.tube(pts, radius, 5, color)
  // clamp ends
  for (const i of [0, pts.length - 1]) {
    const p = pts[i]
    mb.box(p[0], p[1], p[2], radius * 3.2, radius * 3.2, radius * 3.2, lit(DARK_STEEL, 0.8))
  }
}

export function addTowHook(mb: MeshBuilder, x: number, y: number, z: number, front: boolean, color: Col = WHITE): void {
  const s = front ? 1 : -1
  mb.box(x, y, z, 0.16, 0.2, 0.08, color)
  mb.box(x - 0.06, y - 0.02, z + s * 0.07, 0.05, 0.12, 0.12, lit(DARK_STEEL, 0.85))
  mb.box(x + 0.06, y - 0.02, z + s * 0.07, 0.05, 0.12, 0.12, lit(DARK_STEEL, 0.85))
  mb.box(x, y + 0.02, z + s * 0.1, 0.17, 0.04, 0.04, lit(DARK_STEEL, 0.9))
}

export function addExhaustPipe(mb: MeshBuilder, p0: V3, p1: V3, r: number, color: Col = RUST): void {
  mb.cylinderBetween(p0, p1, r, r * 0.92, 10, lit(color, 0.9), { smooth: true, caps: true })
  const dir = vNorm(vSub(p1, p0))
  const mid: V3 = [
    p0[0] + (p1[0] - p0[0]) * 0.55 + dir[0] * 0.03,
    p0[1] + (p1[1] - p0[1]) * 0.55 + dir[1] * 0.03,
    p0[2] + (p1[2] - p0[2]) * 0.55 + dir[2] * 0.03,
  ]
  mb.cylinderBetween(
    [p0[0] + (p1[0] - p0[0]) * 0.5, p0[1] + (p1[1] - p0[1]) * 0.5, p0[2] + (p1[2] - p0[2]) * 0.5],
    mid,
    r * 1.22,
    r * 1.18,
    10,
    lit(0x6a655c, 0.8),
    { smooth: true, caps: true },
  )
  const tip: V3 = [p1[0] + dir[0] * 0.01, p1[1] + dir[1] * 0.01, p1[2] + dir[2] * 0.01]
  mb.disc(tip, dir, r * 0.72, lit(BORE, 1), 10)
}

export function addLiftingEye(mb: MeshBuilder, p: V3, color: Col = DARK_STEEL): void {
  mb.box(p[0], p[1] + 0.02, p[2], 0.07, 0.05, 0.07, lit(color, 0.85))
  mb.box(p[0] - 0.015, p[1] + 0.065, p[2], 0.025, 0.06, 0.07, lit(color, 0.85))
  mb.box(p[0] + 0.015, p[1] + 0.065, p[2], 0.025, 0.06, 0.07, lit(color, 0.85))
}

/** Compute world-ish point on a straight line between two 3D points. */
export function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

export function offset3(p: V3, n: V3, d: number): V3 {
  return [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d]
}

export function addSpareLinkColumn(
  mb: MeshBuilder,
  origin: V3,
  step: V3,
  count: number,
  u: V3,
  n: V3,
  width = 0.5,
  length = 0.14,
): void {
  for (let i = 0; i < count; i++) {
    const c = vAdd(origin, vScale(step, i))
    addSpareTrackLink(mb, c, u, n, width, length)
  }
}

