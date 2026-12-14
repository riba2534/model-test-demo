import * as THREE from 'three'
import { decalSideCorners, MeshBuilder, vCross, vNorm } from './builder.ts'
import type { V3 } from './builder.ts'
import type { SuspensionBuild } from './parts.ts'

export interface TankModelGeometry {
  hull: THREE.BufferGeometry
  turret: THREE.BufferGeometry | null
  gunCradle: THREE.BufferGeometry
  barrel: THREE.BufferGeometry
  hullDecal: THREE.BufferGeometry | null
  turretDecal: THREE.BufferGeometry | null
  suspension: SuspensionBuild
  trackWidth: number
  trackX: number
  linkSpacing: number
  linksPerSide: number
  linkLength: number
  gunPivotRootZ: number
  barrelTipZ: number
  antennaOnTurret: boolean
  /** local to turretGroup for turreted tanks, local to root for casemate TDs */
  antennaPos: V3
  decalNumber: string
  /** hull roof height for reference/tests */
  roofY: number
}

/** 8-point convex hull cross-section in the XY plane at station z. CCW seen from +Z. */
export function hullRing8(z: number, yb: number, yt: number, wb: number, wm: number, wt: number): V3[] {
  const h = yt - yb
  const yLo = yb + h * 0.32
  const yHi = yb + h * 0.7
  return [
    [-wb / 2, yb, z],
    [wb / 2, yb, z],
    [wm / 2, yLo, z],
    [wm / 2, yHi, z],
    [wt / 2, yt, z],
    [-wt / 2, yt, z],
    [-wm / 2, yHi, z],
    [-wm / 2, yLo, z],
  ]
}

/** 4-point trapezoid casemate cross-section at station z (flat sides, flat roof). */
export function casemateRing(z: number, yb: number, yt: number, wb: number, wt: number): V3[] {
  const bw = wb / 2
  const tw = wt / 2
  return [
    [-bw, yb, z],
    [bw, yb, z],
    [tw, yt, z],
    [-tw, yt, z],
  ]
}

/** Superellipse ring in the XZ plane at height y, used for cast turrets. */
export function superRing(y: number, a: number, b: number, cz: number, n: number, count = 20): V3[] {
  const out: V3[] = []
  for (let i = 0; i < count; i++) {
    const th = (i / count) * Math.PI * 2
    const cs = Math.cos(th)
    const sn = Math.sin(th)
    const x = a * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / n)
    const z = cz + b * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n)
    out.push([x, y, z])
  }
  return out
}

export interface SideDecalSpec {
  /** positive half-width magnitudes at bottom/top of the decal quad */
  xBottom: number
  xTop: number
  yCenter: number
  zNumber: number
  zMarking: number
  numW: number
  numH: number
  markSize: number
}

const WHITE = 0xffffff
const UV_MARK: [number, number, number, number] = [0, 0, 0.5, 1]
const UV_NUM: [number, number, number, number] = [0.5, 0, 1, 1]

function putDecal(
  dec: MeshBuilder,
  side: 1 | -1,
  xB: number,
  xT: number,
  y: number,
  z: number,
  h: number,
  w: number,
  region: [number, number, number, number],
): void {
  const [bl, br, tr, tl] = decalSideCorners(side, side * xB, side * xT, y, z, h, w)
  const [u0, v0, u1, v1] = region
  dec.quadUV(bl, br, tr, tl, WHITE, [u0, v0, u1, v0, u1, v1, u0, v1])
}

export function addSideDecals(dec: MeshBuilder, spec: SideDecalSpec): void {
  for (const side of [1, -1] as const) {
    // number + national marking on both flanks
    putDecal(dec, side, spec.xBottom, spec.xTop, spec.yCenter, spec.zNumber, spec.numH, spec.numW, UV_NUM)
    putDecal(dec, side, spec.xBottom, spec.xTop, spec.yCenter, spec.zMarking, spec.markSize, spec.markSize, UV_MARK)
  }
}

/** Build a decal quad on a sloped or flat faces from explicit points (used for glacis/rear decals). */
export function addDecalOnPlane(
  dec: MeshBuilder,
  center: V3,
  right: V3,
  up: V3,
  width: number,
  height: number,
  region: [number, number, number, number],
): void {
  const rx = right[0] * (width / 2)
  const ry = right[1] * (width / 2)
  const rz = right[2] * (width / 2)
  const ux = up[0] * (height / 2)
  const uy = up[1] * (height / 2)
  const uz = up[2] * (height / 2)
  const bl: V3 = [center[0] - rx - ux, center[1] - ry - uy, center[2] - rz - uz]
  const br: V3 = [center[0] + rx - ux, center[1] + ry - uy, center[2] + rz - uz]
  const tr: V3 = [center[0] + rx + ux, center[1] + ry + uy, center[2] + rz + uz]
  const tl: V3 = [center[0] - rx + ux, center[1] - ry + uy, center[2] - rz + uz]
  const [u0, v0, u1, v1] = region
  const n = [
    right[1] * up[2] - right[2] * up[1],
    right[2] * up[0] - right[0] * up[2],
    right[0] * up[1] - right[1] * up[0],
  ] as V3
  dec.quadUV(bl, br, tr, tl, WHITE, [u0, v0, u1, v0, u1, v1, u0, v1], n)
}

export function markRegion(): [number, number, number, number] {
  return UV_MARK
}
export function numRegion(): [number, number, number, number] {
  return UV_NUM
}

export function finishTurret(mb: MeshBuilder, decMb: MeshBuilder, pivotZ: number): {
  turret: THREE.BufferGeometry | null
  decal: THREE.BufferGeometry | null
} {
  const t = mb.build()
  if (t) t.translate(0, 0, -pivotZ)
  const d = decMb.build()
  if (d) d.translate(0, 0, -pivotZ)
  return { turret: t, decal: d }
}

export function finishGun(mb: MeshBuilder, muzzleY: number, pivotRootZ: number): THREE.BufferGeometry {
  const g = mb.build() as THREE.BufferGeometry
  g.translate(0, -muzzleY, -pivotRootZ)
  return g
}

/** Place a decal quad on an arbitrary planar face, reading left-to-right for a viewer facing it. */
export function addDecalQuadOnFace(
  dec: MeshBuilder,
  center: V3,
  normal: V3,
  width: number,
  height: number,
  region: [number, number, number, number],
): void {
  const n = vNorm(normal)
  const right = vNorm(vCross([0, 1, 0], n))
  const up = vNorm(vCross(n, right))
  addDecalOnPlane(dec, center, right, up, width, height, region)
}
