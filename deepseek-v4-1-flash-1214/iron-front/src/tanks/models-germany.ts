import * as THREE from 'three'
import { basisFromNormal, lit, MeshBuilder, vAdd, vCross, vNorm, vScale } from './builder.ts'
import type { V3 } from './builder.ts'
import {
  addBolt,
  addBoltRow,
  addCable,
  addCupola,
  addExhaustPipe,
  addGrille,
  addHatchOnPlane,
  addHatchRect,
  addHeadlight,
  addLiftingEye,
  addPeriscope,
  addSmokeDischargers,
  addSpareLinkColumn,
  addSpareTrackLink,
  addStowageBox,
  addToggleTool,
  addTowHook,
  addWeldSeam,
  BORE,
  buildSuspension,
  DARK,
  DARK_STEEL,
  RUST,
  WHITE,
} from './parts.ts'
import type { SuspensionBuild } from './parts.ts'
import {
  addDecalQuadOnFace,
  casemateRing,
  finishGun,
  finishTurret,
  hullRing8,
  markRegion,
  numRegion,
} from './modelCommon.ts'
import type { TankModelGeometry } from './modelCommon.ts'

/* ------------------------------------------------------------------ *
 * Shared helpers
 * ------------------------------------------------------------------ */

function addRoundGrille(mb: MeshBuilder, cx: number, cy: number, cz: number, r: number, slats = 6, color = WHITE): void {
  // dark recessed well
  mb.disc([cx, cy + 0.006, cz], [0, 1, 0], r, lit(DARK, 0.45), 18)
  // raised circular frame
  const seg = 12
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2
    const rr = r + 0.02
    mb.box(cx + Math.cos(a) * rr, cy + 0.03, cz + Math.sin(a) * rr, 0.075, 0.05, (2 * Math.PI * rr) / seg + 0.02, color, [0, -a, 0])
  }
  // slats following chord lengths
  for (let i = 0; i < slats; i++) {
    const t = ((i + 0.5) / slats - 0.5) * 2
    const zo = t * r * 0.82
    const chord = 2 * Math.sqrt(Math.max(0.01, r * r - zo * zo)) * 0.94
    mb.box(cx, cy + 0.034, cz + zo, chord, 0.036, 0.045, lit(color, 0.86))
  }
}

function addCurvedMantlet(
  mb: MeshBuilder,
  centerY: number,
  zFrontCenter: number,
  halfW: number,
  halfH: number,
  bulge: number,
  color = WHITE,
): void {
  const profile: Array<[number, number]> = [
    [-halfH, 0.78],
    [-halfH * 0.72, 0.94],
    [0, 1.0],
    [halfH * 0.72, 0.94],
    [halfH, 0.78],
  ]
  const N = 8
  const rings: V3[][] = []
  for (const [dy, ws] of profile) {
    const w = halfW * ws
    const ring: V3[] = []
    for (let i = 0; i <= N; i++) {
      const x = -w + (2 * w * i) / N
      const z = zFrontCenter + bulge * (1 - (x / halfW) * (x / halfW))
      ring.push([x, centerY + dy, z])
    }
    for (let i = N; i >= 0; i--) {
      const x = -w + (2 * w * i) / N
      const z = zFrontCenter - 0.16 + bulge * 0.5 * (1 - (x / halfW) * (x / halfW))
      ring.push([x, centerY + dy, z])
    }
    rings.push(ring)
  }
  mb.loft(rings, { color, smooth: true, caps: 'both' })
}

function pantherSuspension(): SuspensionBuild {
  const even = [-0.255, -0.085]
  const odd = [0.085, 0.255]
  const zs = [1.75, 1.25, 0.75, 0.25, -0.25, -0.75, -1.25, -1.75]
  return buildSuspension({
    trackWidth: 0.66,
    trackX: 1.37,
    linkSpacing: 0.16,
    axles: zs.map((z, i) => ({ z, y: 0.51, r: 0.41, w: 0.135, xOffsets: i % 2 === 0 ? even : odd })),
    sprocket: { z: 2.56, y: 0.56, r: 0.4, w: 0.5 },
    idler: { z: -2.56, y: 0.6, r: 0.34, w: 0.44 },
  })
}

function addPantherHullBase(hullB: MeshBuilder, skirts: boolean, roofDetails = true): void {
  hullB.loft(
    [
      hullRing8(-3.38, 0.58, 1.28, 1.5, 1.7, 1.55),
      hullRing8(-3.1, 0.38, 1.48, 1.7, 1.94, 1.78),
      hullRing8(0.0, 0.35, 1.52, 1.76, 2.04, 1.8),
      hullRing8(2.15, 0.35, 1.52, 1.76, 2.04, 1.8),
      hullRing8(2.95, 0.35, 1.05, 1.72, 1.96, 1.84),
      hullRing8(3.34, 0.76, 0.82, 1.45, 1.62, 1.5),
    ],
    { color: WHITE, smooth: false, caps: 'both' },
  )
  const m = -0.7 / 1.19
  const gN = vNorm([0, 1, -m])
  const gPt = (x: number, z: number): V3 => [x, 1.52 + m * (z - 2.15), z]
  // weld seams
  addWeldSeam(hullB, gPt(-0.9, 2.15), gPt(-0.77, 3.34), 0.015)
  addWeldSeam(hullB, gPt(0.9, 2.15), gPt(0.77, 3.34), 0.015)
  addWeldSeam(hullB, gPt(-0.9, 2.15), gPt(0.9, 2.15), 0.015)
  addWeldSeam(hullB, gPt(-0.92, 2.9), gPt(0.92, 2.9), 0.013, lit(DARK_STEEL, 0.8))
  // driver's vision flap on left (+X)
  {
    const { ux, uz } = basisFromNormal(gN)
    const p = vAdd(gPt(0.46, 2.52), vScale(gN, 0.025))
    hullB.obb(p, ux, gN, uz, 0.36, 0.075, 0.24, WHITE)
    hullB.obb(vAdd(p, vScale(gN, 0.045)), ux, gN, uz, 0.24, 0.02, 0.06, lit(DARK, 0.4))
  }
  // bow MG ball mount on right (-X)
  const mgC = vAdd(gPt(-0.5, 2.76), vScale(gN, 0.02))
  hullB.sphere(mgC, 0.125, lit(DARK_STEEL, 1.1), { segments: 12, rings: 7, scale: [1, 0.95, 0.7] })
  hullB.cylinderBetween([mgC[0], mgC[1], mgC[2] + 0.07], [mgC[0] - 0.02, mgC[1] + 0.03, mgC[2] + 0.3], 0.026, 0.021, 6, lit(DARK, 0.8), {
    caps: true,
  })
  // tow hooks
  addTowHook(hullB, -0.55, 0.78, 3.2, true)
  addTowHook(hullB, 0.55, 0.78, 3.2, true)
  // roof hatches + periscopes + headlight
  if (roofDetails) {
    addHatchOnPlane(hullB, [0.42, 1.52, 1.86], [0, 1, 0], 0.27, { hinge: [0, 0, 1], height: 0.035 })
    addHatchOnPlane(hullB, [-0.42, 1.52, 1.86], [0, 1, 0], 0.27, { hinge: [0, 0, 1], height: 0.035 })
    addPeriscope(hullB, [0.42, 1.53, 2.05], [0, 1, 0], [0, 0, 1])
    addPeriscope(hullB, [-0.42, 1.53, 2.05], [0, 1, 0], [0, 0, 1])
  }
  addHeadlight(hullB, 1.33, 1.3, 2.84)
  // fenders + mudguards
  for (const side of [1, -1] as const) {
    const xf = side * 1.36
    hullB.box(xf, 1.18, -0.12, 0.68, 0.04, 6.16, WHITE)
    hullB.box(side * 1.69, 1.145, -0.12, 0.03, 0.075, 6.16, lit(WHITE, 0.85))
    // front mudguard
    const tg = vNorm([0, -0.26, 0.44])
    const ux: V3 = [1, 0, 0]
    const uy = vNorm(vCross(tg, ux))
    hullB.obb([xf, 1.05, 3.18], ux, uy, tg, 0.68, 0.04, 0.53, WHITE)
    // rear mudguard
    const tg2 = vNorm([0, -0.23, -0.2])
    const uy2 = vNorm(vCross(tg2, ux))
    hullB.obb([xf, 1.065, -3.3], ux, uy2, tg2, 0.68, 0.04, 0.31, WHITE)
    for (const z of [-2.8, -1.5, -0.2, 1.1, 2.4]) {
      hullB.box(side * 1.22, 1.145, z, 0.34, 0.055, 0.07, lit(DARK_STEEL, 0.85))
    }
    addBoltRow(hullB, [side * 1.6, 1.205, 2.8], [side * 1.6, 1.205, -3.0], 8, [0, 1, 0], 0.019)
    // side skirts (Schuerzen)
    if (skirts) {
      const panelZ = [-2.65, -1.46, -0.27, 0.92, 2.11]
      for (const zc of panelZ) {
        hullB.box(side * 1.672, 0.88, zc, 0.026, 0.59, 1.10, lit(WHITE, 0.96))
        hullB.box(side * 1.672, 0.60, zc, 0.04, 0.045, 1.10, lit(WHITE, 0.85))
        for (const dz of [-0.34, 0.34]) {
          hullB.box(side * 1.5, 1.17, zc + dz, 0.34, 0.04, 0.06, lit(DARK_STEEL, 0.82))
          addBolt(hullB, [side * 1.688, 1.11, zc + dz], [side, 0, 0], 0.026)
        }
      }
    }
  }
  // spare track links on hull sides
  for (const side of [1, -1] as const) {
    addSpareLinkColumn(hullB, [side * 0.985, 1.24, -1.6], [0, 0.16, 0], 2, [0, 0, 1], [side, 0, 0], 0.62, 0.15)
    addSpareLinkColumn(hullB, [side * 0.985, 1.24, -0.85], [0, 0.16, 0], 2, [0, 0, 1], [side, 0, 0], 0.62, 0.15)
  }
  // side tow cable (right) and tools
  addCable(hullB, [
    [-0.99, 1.34, 1.9],
    [-1.0, 1.26, 1.15],
    [-1.0, 1.23, 0.4],
    [-0.99, 1.3, -0.3],
  ], 0.032)
  addStowageBox(hullB, [1.36, 1.31, -2.85], [0.44, 0.24, 0.5])
  addToggleTool(hullB, [-1.36, 1.2, -2.95], [0, 0, 1], [0, 1, 0], 0.85, 'shovel')
  addToggleTool(hullB, [-1.36, 1.2, -1.95], [0, 0, 1], [0, 1, 0], 0.75, 'axe')
  addToggleTool(hullB, [-1.36, 1.2, -1.05], [0, 0, 1], [0, 1, 0], 0.9, 'crowbar')
  // engine deck + radiator grilles
  hullB.box(0, 1.535, -2.2, 1.55, 0.04, 1.48, WHITE)
  addGrille(hullB, 0.42, 1.555, -2.28, 0.64, 0.92, { slats: 9 })
  addGrille(hullB, -0.42, 1.555, -2.28, 0.64, 0.92, { slats: 9 })
  addHatchRect(hullB, [0, 1.555, -1.58], [0, 1, 0], 1.1, 0.32, { thickness: 0.03 })
  hullB.cylinderBetween([0, 1.55, -2.78], [0, 1.6, -2.78], 0.09, 0.075, 12, WHITE, { caps: true, smooth: true })
  // exhausts + rear plate
  for (const side of [1, -1] as const) {
    const ex = side * 0.72
    hullB.box(ex, 1.33, -3.2, 0.3, 0.26, 0.36, lit(WHITE, 0.82))
    for (const y of [1.26, 1.33, 1.4]) {
      hullB.box(ex, y, -3.385, 0.22, 0.03, 0.03, lit(DARK, 0.6))
    }
    addExhaustPipe(hullB, [ex, 1.26, -3.3], [ex + side * 0.03, 1.06, -3.39], 0.055, RUST)
    hullB.box(side * 0.78, 1.32, -3.36, 0.09, 0.07, 0.05, lit(0xc8402c, 6))
  }
  hullB.box(0, 0.92, -3.3, 1.05, 0.46, 0.05, lit(WHITE, 0.94), [-0.16, 0, 0])
  addBoltRow(hullB, [0.44, 1.06, -3.32], [-0.44, 1.06, -3.32], 5, [0, 0, -1], 0.02)
  addBoltRow(hullB, [0.44, 0.78, -3.34], [-0.44, 0.78, -3.34], 5, [0, 0, -1], 0.02)
  addTowHook(hullB, -0.6, 0.62, -3.24, false)
  addTowHook(hullB, 0.6, 0.62, -3.24, false)
}

function pantherTurretRing(y: number, s: number, pivotZ: number): V3[] {
  const base: Array<[number, number]> = [
    [-0.66, 1.12],
    [0.66, 1.12],
    [1.0, 0.9],
    [1.1, -0.9],
    [0.9, -1.28],
    [-0.9, -1.28],
    [-1.1, -0.9],
    [-1.0, 0.9],
  ]
  const cz = -0.09
  return base.map(([x, z]) => [x * s, y, pivotZ + cz + (z - cz) * s] as V3)
}

/* ------------------------------------------------------------------ *
 * Panther
 * ------------------------------------------------------------------ */

export function buildPantherModel(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const turretB = new MeshBuilder(0.34)
  const decB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  addPantherHullBase(hullB, true)

  const pivotZ = 0.3
  const trell: Array<[number, number]> = [
    [1.54, 0.97],
    [1.64, 1.0],
    [2.32, 0.95],
    [2.42, 0.87],
    [2.45, 0.82],
  ]
  turretB.loft(
    trell.map(([y, s]) => pantherTurretRing(y, s, pivotZ)),
    { color: WHITE, smooth: false, caps: 'both' },
  )
  turretB.loft([pantherTurretRing(1.52, 0.995, pivotZ), pantherTurretRing(1.6, 0.995, pivotZ)], {
    color: lit(DARK_STEEL, 0.7),
    smooth: false,
  })
  // cupola (left rear), loader hatch (right front)
  addCupola(turretB, [0.48, 2.41, pivotZ - 0.5], 0.31, 0.08, { slits: 6 })
  addHatchOnPlane(turretB, [-0.42, 2.435, pivotZ + 0.3], [0, 1, 0], 0.27, {
    hinge: [0, 0, 1],
    height: 0.035,
  })
  addPeriscope(turretB, [0.18, 2.44, pivotZ + 0.42], [0, 1, 0], [0, 0, 1])
  addPeriscope(turretB, [-0.1, 2.44, pivotZ + 0.5], [0, 1, 0], [0, 0, 1])
  turretB.cylinderBetween([0, 2.44, pivotZ - 0.82], [0, 2.5, pivotZ - 0.82], 0.11, 0.09, 12, WHITE, { caps: true, smooth: true })
  addLiftingEye(turretB, [-0.6, 2.42, pivotZ - 0.15])
  addLiftingEye(turretB, [0.6, 2.42, pivotZ - 0.05])
  addLiftingEye(turretB, [0, 2.44, pivotZ + 0.55])
  // rear round hatch + side pistol ports + smoke dischargers
  addHatchOnPlane(turretB, [0, 2.0, pivotZ - 1.24], [0, 0, -1], 0.21, { height: 0.03 })
  for (const side of [1, -1] as const) {
    turretB.cylinderBetween([side * 1.03, 2.05, pivotZ - 0.25], [side * 1.07, 2.05, pivotZ - 0.25], 0.055, 0.048, 8, lit(DARK_STEEL, 0.85), {
      caps: true,
    })
    addSmokeDischargers(turretB, side, side * 0.97, 2.16, pivotZ + 0.7, 0.17)
  }
  // side decals (number + cross) following the sloped turret flanks
  for (const side of [1, -1] as const) {
    const n = vNorm([side * 1.0, 0.09, side * 0.06])
    const numC = vAdd([side * 1.06, 2.03, pivotZ - 0.36], vScale(n, 0.012))
    addDecalQuadOnFace(decB, numC, n, 0.72, 0.4, numRegion())
    const markC = vAdd([side * 1.025, 2.03, pivotZ + 0.36], vScale(n, 0.012))
    addDecalQuadOnFace(decB, markC, n, 0.34, 0.34, markRegion())
  }
  const { turret, decal: turretDecal } = finishTurret(turretB, decB, pivotZ)

  // ---- curved mantlet + 75mm KwK 42 barrel ----
  const muzzleY = 2.0
  const gunPivotRootZ = 1.38
  addCurvedMantlet(gunB, muzzleY, 1.5, 0.86, 0.33, 0.22, WHITE)
  gunB.cylinderBetween([0, muzzleY, 1.58], [0, muzzleY, 1.98], 0.165, 0.125, 14, WHITE, { smooth: true, caps: true })
  // coax MG port + sight aperture
  gunB.cylinderBetween([-0.34, 2.03, 1.64], [-0.34, 2.03, 1.83], 0.036, 0.03, 8, lit(DARK, 0.65), { caps: true })
  gunB.box(0.3, 2.11, 1.63, 0.12, 0.075, 0.06, lit(DARK, 0.4))
  // top bolts on mantlet
  for (const x of [-0.45, -0.15, 0.15, 0.45]) {
    addBolt(gunB, [x, muzzleY + 0.27, 1.54], vNorm([0, 0.5, 1]), 0.03)
  }
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.115, 1.66],
    [0.115, 1.94],
    [0.095, 2.28],
    [0.07, 2.58],
    [0.06, 2.84],
    [0.056, 4.9],
    [0.062, 4.98],
    [0.145, 5.02],
    [0.15, 5.1],
    [0.12, 5.13],
    [0.085, 5.15],
    [0.085, 5.19],
    [0.15, 5.22],
    [0.155, 5.31],
    [0.15, 5.38],
    [0.085, 5.4],
    [0.085, 5.44],
    [0.14, 5.47],
    [0.145, 5.55],
    [0.13, 5.6],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  for (const z of [5.065, 5.265]) {
    barrelB.box(0.148, muzzleY, z, 0.012, 0.08, 0.04, lit(DARK, 0.35))
    barrelB.box(-0.148, muzzleY, z, 0.012, 0.08, 0.04, lit(DARK, 0.35))
  }
  barrelB.disc([0, muzzleY, 5.6], [0, 0, 1], 0.13, lit(DARK_STEEL, 0.78), 14)
  barrelB.disc([0, muzzleY, 5.602], [0, 0, 1], 0.048, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const suspension = pantherSuspension()
  const linkSpacing = 0.16
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret,
    gunCradle,
    barrel,
    hullDecal: null,
    turretDecal,
    suspension,
    trackWidth: 0.66,
    trackX: 1.37,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 5.6 - gunPivotRootZ,
    antennaOnTurret: true,
    antennaPos: [-0.5, 2.43, -0.62],
    decalNumber: '212',
    roofY: 2.45,
  }
}

/* ------------------------------------------------------------------ *
 * Tiger I
 * ------------------------------------------------------------------ */

export function buildTigerModel(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const turretB = new MeshBuilder(0.34)
  const decB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  hullB.loft(
    [
      hullRing8(-3.06, 0.42, 1.46, 1.8, 2.0, 1.86),
      hullRing8(-2.86, 0.35, 1.52, 1.88, 2.1, 1.98),
      hullRing8(0.0, 0.35, 1.52, 1.88, 2.1, 1.98),
      hullRing8(2.98, 0.35, 1.52, 1.88, 2.1, 1.98),
    ],
    { color: WHITE, smooth: false, caps: 'both' },
  )
  // slightly sloped front armour plate overlay
  hullB.slab([-0.95, 0.42, 3.08], [0.95, 0.42, 3.08], [0.95, 1.5, 2.98], [-0.95, 1.5, 2.98], 0.07, WHITE, lit(WHITE, 0.9))
  const nF = vNorm([0, 0.1, 1.08])
  // driver's visor block (left/+X) + radio operator MG ball (right/-X)
  {
    const { ux, uz } = basisFromNormal(nF)
    const p = vAdd([0.5, 1.28, 3.0], vScale(nF, 0.04))
    hullB.obb(p, ux, nF, uz, 0.42, 0.095, 0.28, WHITE)
    hullB.obb(vAdd(p, vScale(nF, 0.055)), ux, nF, uz, 0.28, 0.02, 0.055, lit(DARK, 0.4))
  }
  const mgC = vAdd([-0.5, 1.18, 3.01], vScale(nF, 0.02))
  hullB.sphere(mgC, 0.13, lit(DARK_STEEL, 1.1), { segments: 12, rings: 7, scale: [1, 0.95, 0.75] })
  hullB.cylinderBetween([mgC[0], mgC[1], mgC[2] + 0.06], [mgC[0] + 0.01, mgC[1] + 0.02, mgC[2] + 0.19], 0.028, 0.022, 6, lit(DARK, 0.8), {
    caps: true,
  })
  // weld beads
  addWeldSeam(hullB, [-0.95, 1.5, 2.99], [0.95, 1.5, 2.99], 0.016)
  addWeldSeam(hullB, [-1.05, 1.17, 2.9], [-1.05, 1.17, -2.85], 0.014, lit(DARK_STEEL, 0.8))
  addWeldSeam(hullB, [1.05, 1.17, 2.9], [1.05, 1.17, -2.85], 0.014, lit(DARK_STEEL, 0.8))
  // roof hatches, periscopes, headlight
  addHatchOnPlane(hullB, [0.5, 1.52, 2.42], [0, 1, 0], 0.28, { hinge: [0, 0, 1], height: 0.04 })
  addHatchOnPlane(hullB, [-0.5, 1.52, 2.42], [0, 1, 0], 0.28, { hinge: [0, 0, 1], height: 0.04 })
  addPeriscope(hullB, [0.5, 1.53, 2.68], [0, 1, 0], [0, 0, 1])
  addPeriscope(hullB, [-0.5, 1.53, 2.68], [0, 1, 0], [0, 0, 1])
  addHeadlight(hullB, 0.08, 1.6, 2.86)
  // front tow hooks
  addTowHook(hullB, -0.62, 0.58, 2.96, true)
  addTowHook(hullB, 0.62, 0.58, 2.96, true)
  // fenders
  for (const side of [1, -1] as const) {
    const xf = side * 1.3975
    hullB.box(xf, 1.15, -0.04, 0.755, 0.04, 6.16, WHITE)
    hullB.box(side * 1.765, 1.115, -0.04, 0.03, 0.075, 6.16, lit(WHITE, 0.85))
    // front/rear angled mudguards
    const tg = vNorm([0, -0.23, 0.18])
    const ux: V3 = [1, 0, 0]
    const uy = vNorm(vCross(tg, ux))
    hullB.obb([xf, 1.035, 3.07], ux, uy, tg, 0.755, 0.04, 0.3, WHITE)
    const tg2 = vNorm([0, -0.2, -0.12])
    const uy2 = vNorm(vCross(tg2, ux))
    hullB.obb([xf, 1.05, -3.07], ux, uy2, tg2, 0.755, 0.04, 0.25, WHITE)
    for (const z of [-2.7, -1.3, 0.1, 1.5, 2.8]) {
      hullB.box(side * 1.25, 1.115, z, 0.4, 0.055, 0.07, lit(DARK_STEEL, 0.85))
    }
    addBoltRow(hullB, [side * 1.68, 1.175, 2.8], [side * 1.68, 1.175, -2.9], 8, [0, 1, 0], 0.02)
  }
  // spare track links on hull sides + tools + cables
  addSpareLinkColumn(hullB, [1.035, 1.24, 0.2], [0, 0.17, 0], 2, [0, 0, 1], [1, 0, 0], 0.66, 0.16)
  addSpareLinkColumn(hullB, [1.035, 1.24, -0.62], [0, 0.17, 0], 2, [0, 0, 1], [1, 0, 0], 0.66, 0.16)
  addSpareLinkColumn(hullB, [-1.035, 1.24, -1.1], [0, 0.17, 0], 2, [0, 0, 1], [-1, 0, 0], 0.66, 0.16)
  addCable(hullB, [
    [-1.0, 1.34, 2.2],
    [-1.005, 1.27, 1.3],
    [-1.005, 1.24, 0.3],
    [-1.0, 1.28, -0.6],
  ], 0.036)
  addStowageBox(hullB, [1.4, 1.3, -2.82], [0.48, 0.25, 0.55])
  addToggleTool(hullB, [-1.4, 1.18, -2.85], [0, 0, 1], [0, 1, 0], 0.95, 'shovel')
  addToggleTool(hullB, [-1.4, 1.18, -1.78], [0, 0, 1], [0, 1, 0], 0.85, 'sledge')
  addToggleTool(hullB, [-1.4, 1.18, -0.85], [0, 0, 1], [0, 1, 0], 0.95, 'crowbar')
  // engine deck
  hullB.box(0, 1.535, -2.1, 1.68, 0.04, 1.7, WHITE)
  addRoundGrille(hullB, 0.42, 1.555, -1.62, 0.31, 6)
  addRoundGrille(hullB, -0.42, 1.555, -1.62, 0.31, 6)
  addGrille(hullB, 0.46, 1.555, -2.42, 0.7, 0.56, { slats: 7, across: false })
  addGrille(hullB, -0.46, 1.555, -2.42, 0.7, 0.56, { slats: 7, across: false })
  addHatchRect(hullB, [0, 1.555, -2.0], [0, 1, 0], 0.42, 0.85, { thickness: 0.028 })
  // vertical exhausts with armoured covers + air filters
  for (const side of [1, -1] as const) {
    const ex = side * 0.72
    hullB.cylinderBetween([ex, 1.32, -2.96], [ex, 1.88, -2.96], 0.07, 0.065, 10, lit(RUST, 0.85), { smooth: true, caps: true })
    hullB.cylinderBetween([ex, 1.58, -2.96], [ex, 1.84, -2.96], 0.115, 0.11, 12, lit(WHITE, 0.8), {
      smooth: true,
      caps: true,
    })
    hullB.disc([ex, 1.885, -2.96], [0, 1, 0], 0.05, lit(BORE, 1), 10)
    // Feifel air cleaner canister + hose
    const fx = side * 0.3
    hullB.cylinderBetween([fx, 1.5, -2.72], [fx, 1.56, -2.72], 0.155, 0.15, 12, lit(DARK_STEEL, 0.75), {
      smooth: true,
      caps: true,
    })
    hullB.cylinderBetween([fx, 1.56, -2.72], [fx, 1.78, -2.72], 0.14, 0.132, 12, lit(WHITE, 0.92), {
      smooth: true,
      caps: true,
    })
    hullB.cylinderBetween([fx, 1.78, -2.72], [fx, 1.83, -2.72], 0.085, 0.065, 10, lit(DARK_STEEL, 0.85), { caps: true, smooth: true })
    hullB.cylinderBetween([fx, 1.64, -2.72], [fx, 1.67, -2.72], 0.147, 0.147, 12, lit(DARK_STEEL, 0.8), { smooth: true })
    hullB.tube(
      [
        [fx, 1.6, -2.6],
        [fx + side * 0.08, 1.54, -2.48],
        [ex - side * 0.12, 1.5, -2.9],
        [ex, 1.52, -2.96],
      ],
      0.045,
      6,
      lit(DARK_STEEL, 0.8),
    )
  }
  // rear plate details
  hullB.box(0, 0.95, -3.04, 1.1, 0.46, 0.05, lit(WHITE, 0.94), [-0.18, 0, 0])
  addBoltRow(hullB, [0.45, 1.1, -3.06], [-0.45, 1.1, -3.06], 5, [0, 0, -1], 0.02)
  addBoltRow(hullB, [0.45, 0.8, -3.08], [-0.45, 0.8, -3.08], 5, [0, 0, -1], 0.02)
  addTowHook(hullB, -0.6, 0.62, -3.02, false)
  addTowHook(hullB, 0.6, 0.62, -3.02, false)
  hullB.box(0.78, 1.1, -3.05, 0.09, 0.07, 0.05, lit(0xc8402c, 6))

  // ---- horseshoe turret ----
  const pivotZ = 0.2
  const makeTigerRing = (y: number, s: number): V3[] => {
    const pts: V3[] = []
    pts.push([1.04 * s, y, pivotZ - 1.02 * s])
    const steps = 10
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI
      pts.push([1.04 * s * Math.cos(t), y, pivotZ + (0.08 + 1.15 * Math.sin(t)) * s])
    }
    pts.push([-1.04 * s, y, pivotZ - 1.02 * s])
    pts.push([-0.88 * s, y, pivotZ - 1.08 * s])
    pts.push([0.88 * s, y, pivotZ - 1.08 * s])
    return pts
  }
  turretB.loft(
    [
      makeTigerRing(1.58, 0.98),
      makeTigerRing(1.72, 1.0),
      makeTigerRing(2.4, 1.0),
      makeTigerRing(2.49, 0.95),
      makeTigerRing(2.53, 0.86),
    ],
    { color: WHITE, smooth: true, caps: 'both' },
  )
  turretB.loft([makeTigerRing(1.54, 0.99), makeTigerRing(1.62, 0.99)], { color: lit(DARK_STEEL, 0.7), smooth: true })
  // rear stowage bin (within turret hitbox)
  addStowageBox(turretB, [0, 2.24, pivotZ - 1.14], [1.62, 0.52, 0.32])
  for (const x of [-0.52, 0, 0.52]) {
    turretB.box(x, 2.24, pivotZ - 1.305, 0.06, 0.5, 0.025, lit(WHITE, 0.82))
  }
  // cupola + loader hatch + roof details
  addCupola(turretB, [0.42, 2.5, pivotZ - 0.33], 0.33, 0.085, { slits: 5 })
  addHatchOnPlane(turretB, [-0.4, 2.525, pivotZ + 0.42], [0, 1, 0], 0.28, {
    hinge: [0, 0, 1],
    height: 0.035,
  })
  addPeriscope(turretB, [-0.12, 2.53, pivotZ + 0.55], [0, 1, 0], [0, 0, 1])
  turretB.cylinderBetween([0, 2.53, pivotZ - 0.75], [0, 2.59, pivotZ - 0.75], 0.11, 0.09, 12, WHITE, { caps: true, smooth: true })
  addLiftingEye(turretB, [-0.62, 2.5, pivotZ + 0.2])
  addLiftingEye(turretB, [0.62, 2.5, pivotZ + 0.15])
  addLiftingEye(turretB, [0, 2.53, pivotZ + 0.62])
  // right side round escape hatch + pistol ports + smoke dischargers
  addHatchOnPlane(turretB, [-1.04, 2.16, pivotZ - 0.08], [-1, 0, 0], 0.23, { height: 0.03 })
  for (const side of [1, -1] as const) {
    turretB.cylinderBetween([side * 1.035, 2.08, pivotZ + 0.55], [side * 1.075, 2.08, pivotZ + 0.55], 0.055, 0.048, 8, lit(DARK_STEEL, 0.85), {
      caps: true,
    })
    addSmokeDischargers(turretB, side, side * 0.96, 2.18, pivotZ + 0.42, 0.18)
    addSpareLinkColumn(turretB, [side * 1.055, 1.82, pivotZ - 0.72], [0, 0.17, 0], 2, [0, 0, 1], [side, 0, 0], 0.5, 0.15)
  }
  // turret decals
  for (const side of [1, -1] as const) {
    const n: V3 = [side, 0, 0]
    addDecalQuadOnFace(decB, [side * 1.052, 2.05, pivotZ - 0.36], n, 0.68, 0.4, numRegion())
    addDecalQuadOnFace(decB, [side * 1.035, 2.05, pivotZ + 0.2], n, 0.32, 0.32, markRegion())
  }
  const { turret, decal: turretDecal } = finishTurret(turretB, decB, pivotZ)

  // ---- mantlet + 88mm KwK 36 ----
  const muzzleY = 2.05
  const gunPivotRootZ = 1.42
  addCurvedMantlet(gunB, muzzleY, 1.46, 0.58, 0.33, 0.16, WHITE)
  gunB.cylinderBetween([0, muzzleY, 1.54], [0, muzzleY, 1.9], 0.165, 0.125, 14, WHITE, { smooth: true, caps: true })
  // binocular sight apertures + coax MG port
  gunB.box(0.28, 2.12, 1.58, 0.09, 0.055, 0.05, lit(DARK, 0.35))
  gunB.box(0.15, 2.12, 1.61, 0.07, 0.05, 0.05, lit(DARK, 0.35))
  gunB.cylinderBetween([-0.33, 2.05, 1.56], [-0.33, 2.05, 1.74], 0.036, 0.03, 8, lit(DARK, 0.65), { caps: true })
  for (const x of [-0.4, 0, 0.4]) {
    addBolt(gunB, [x, muzzleY + 0.28, 1.47], vNorm([0, 0.5, 1]), 0.032)
  }
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.13, 1.58],
    [0.135, 1.86],
    [0.11, 2.26],
    [0.085, 2.62],
    [0.072, 2.92],
    [0.068, 4.96],
    [0.074, 5.01],
    [0.16, 5.05],
    [0.165, 5.14],
    [0.13, 5.17],
    [0.09, 5.19],
    [0.09, 5.23],
    [0.165, 5.27],
    [0.17, 5.36],
    [0.16, 5.44],
    [0.09, 5.46],
    [0.09, 5.5],
    [0.15, 5.53],
    [0.155, 5.63],
    [0.14, 5.7],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  for (const z of [5.1, 5.32]) {
    barrelB.box(0.163, muzzleY, z, 0.012, 0.085, 0.045, lit(DARK, 0.35))
    barrelB.box(-0.163, muzzleY, z, 0.012, 0.085, 0.045, lit(DARK, 0.35))
  }
  barrelB.disc([0, muzzleY, 5.7], [0, 0, 1], 0.14, lit(DARK_STEEL, 0.78), 14)
  barrelB.disc([0, muzzleY, 5.702], [0, 0, 1], 0.052, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const planes = [-0.285, -0.171, -0.057, 0.057, 0.171, 0.285]
  const zs = [1.82, 1.3, 0.78, 0.26, -0.26, -0.78, -1.3, -1.82]
  const suspension = buildSuspension({
    trackWidth: 0.725,
    trackX: 1.4125,
    linkSpacing: 0.165,
    axles: zs.map((z, i) => {
      const offs = i % 2 === 0 ? [planes[0], planes[2], planes[4]] : [planes[1], planes[3], planes[5]]
      return { z, y: 0.5, r: 0.4, w: 0.105, xOffsets: offs }
    }),
    sprocket: { z: 2.63, y: 0.54, r: 0.4, w: 0.56 },
    idler: { z: -2.63, y: 0.6, r: 0.36, w: 0.5 },
  })
  const linkSpacing = 0.165
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret,
    gunCradle,
    barrel,
    hullDecal: null,
    turretDecal,
    suspension,
    trackWidth: 0.725,
    trackX: 1.4125,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 5.7 - gunPivotRootZ,
    antennaOnTurret: true,
    antennaPos: [-0.52, 2.52, -0.55],
    decalNumber: '232',
    roofY: 2.53,
  }
}

/* ------------------------------------------------------------------ *
 * Jagdpanther
 * ------------------------------------------------------------------ */

export function buildJagdpantherModel(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const decHullB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  addPantherHullBase(hullB, false, false)

  const pivotZ = 0.15
  hullB.loft(
    [
      casemateRing(-1.15, 1.49, 2.0, 2.34, 2.18),
      casemateRing(-0.85, 1.49, 2.62, 2.42, 1.86),
      casemateRing(0.55, 1.49, 2.62, 2.42, 1.86),
      casemateRing(1.4, 1.49, 2.1, 2.4, 2.06),
      casemateRing(2.15, 1.49, 1.52, 2.28, 1.94),
    ],
    { color: WHITE, smooth: false, caps: 'both' },
  )
  addWeldSeam(hullB, [-0.93, 2.62, 0.55], [-0.93, 2.62, -0.85], 0.014)
  addWeldSeam(hullB, [0.93, 2.62, 0.55], [0.93, 2.62, -0.85], 0.014)
  addWeldSeam(hullB, [-0.93, 2.62, 0.55], [0.93, 2.62, 0.55], 0.014)
  addWeldSeam(hullB, [-0.93, 2.62, -0.85], [0.93, 2.62, -0.85], 0.014)
  // roof hatches, periscopes, ventilator, lifting eyes
  addHatchOnPlane(hullB, [0.42, 2.615, pivotZ + 0.08], [0, 1, 0], 0.29, { hinge: [0, 0, 1], height: 0.035 })
  addHatchOnPlane(hullB, [-0.42, 2.615, pivotZ + 0.08], [0, 1, 0], 0.29, { hinge: [0, 0, 1], height: 0.035 })
  addPeriscope(hullB, [0.32, 2.62, pivotZ + 0.38], [0, 1, 0], [0, 0, 1])
  addPeriscope(hullB, [-0.3, 2.62, pivotZ + 0.38], [0, 1, 0], [0, 0, 1])
  hullB.cylinderBetween([0, 2.62, pivotZ - 0.55], [0, 2.67, pivotZ - 0.55], 0.11, 0.09, 12, WHITE, { caps: true, smooth: true })
  addLiftingEye(hullB, [0.72, 2.6, pivotZ + 0.35])
  addLiftingEye(hullB, [-0.72, 2.6, pivotZ + 0.35])
  addLiftingEye(hullB, [0.75, 2.6, pivotZ - 0.65])
  addLiftingEye(hullB, [-0.75, 2.6, pivotZ - 0.65])
  // sloped front plate normal & fixed cast collar
  const nOut = vNorm([0, 0.85, 0.52])
  const mountC: V3 = [0, 2.1, 1.4]
  hullB.cylinderBetween(vAdd(mountC, vScale(nOut, -0.06)), vAdd(mountC, vScale(nOut, 0.08)), 0.48, 0.45, 16, WHITE, {
    smooth: true,
    caps: true,
  })
  // driver's vision port on the left of the sloped front plate
  {
    const { ux: vu, uz: vz } = basisFromNormal(nOut)
    const vp: V3 = vAdd([0.44, 2.28, 1.12], vScale(nOut, 0.025))
    hullB.obb(vp, vu, nOut, vz, 0.3, 0.07, 0.22, WHITE)
    hullB.obb(vAdd(vp, vScale(nOut, 0.045)), vu, nOut, vz, 0.2, 0.02, 0.055, lit(DARK, 0.4))
  }
  {
    const { ux: bu, uz: bz } = basisFromNormal(nOut)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      const p = vAdd(vAdd(mountC, vScale(nOut, 0.082)), vAdd(vScale(bu, Math.cos(a) * 0.43), vScale(bz, Math.sin(a) * 0.43)))
      addBolt(hullB, p, nOut, 0.034)
    }
  }
  // spare tracks on casemate flanks + handrails
  for (const side of [1, -1] as const) {
    const sn = vNorm([side * 0.928, 0.371, 0])
    addSpareTrackLink(hullB, [side * 1.085, 2.0, -0.52], [0, 0, 1], sn, 0.5, 0.14)
    addSpareTrackLink(hullB, [side * 1.09, 2.0, 0.02], [0, 0, 1], sn, 0.5, 0.14)
    for (const zc of [-0.42, 0.24]) {
      const halfW = 1.21 - 0.28 * ((2.36 - 1.5) / 1.12)
      const xs = side * (halfW + 0.045)
      const a: V3 = [xs, 2.36, zc - 0.15]
      const b: V3 = [xs, 2.36, zc + 0.15]
      hullB.cylinderBetween(a, b, 0.016, 0.016, 5, lit(DARK_STEEL, 0.8), { caps: true })
      hullB.cylinderBetween([side * (halfW - 0.02), 2.34, a[2]], [a[0], a[1], a[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
      hullB.cylinderBetween([side * (halfW - 0.02), 2.34, b[2]], [b[0], b[1], b[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
    }
  }
  // decals on casemate flanks
  for (const side of [1, -1] as const) {
    const n = vNorm([side * 0.970, 0.243, 0])
    const halfW = 1.135 - 0.25 * (2.05 - 1.8)
    const base = vAdd([side * halfW, 2.05, 0], vScale(n, 0.02))
    addDecalQuadOnFace(decHullB, [base[0], base[1], base[2] - 0.16], n, 0.68, 0.38, numRegion())
    addDecalQuadOnFace(decHullB, [base[0], base[1], base[2] + 0.4], n, 0.3, 0.3, markRegion())
  }

  // ---- Saukopf mantlet + 88mm PaK 43 L/71 ----
  const muzzleY = 2.1
  const gunPivotRootZ = 1.42
  gunB.sphere([0, 2.1, 1.44], 1, WHITE, { segments: 16, rings: 10, scale: [0.42, 0.35, 0.22] })
  gunB.cylinderBetween([0, 2.1, 1.52], [0, 2.1, 1.86], 0.2, 0.155, 14, WHITE, { smooth: true, caps: true })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addBolt(gunB, [0.21 * Math.cos(a), 2.1 + 0.21 * Math.sin(a), 1.63], [0, 0, 1], 0.032)
  }
  gunB.box(0.26, 2.22, 1.56, 0.1, 0.075, 0.06, lit(DARK, 0.45))
  gunB.cylinderBetween([-0.25, 2.13, 1.52], [-0.25, 2.13, 1.72], 0.038, 0.032, 8, lit(DARK, 0.7), { caps: true })
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.125, 1.62],
    [0.13, 1.9],
    [0.105, 2.22],
    [0.08, 2.5],
    [0.066, 2.8],
    [0.062, 5.28],
    [0.068, 5.34],
    [0.15, 5.38],
    [0.155, 5.47],
    [0.12, 5.5],
    [0.085, 5.52],
    [0.085, 5.57],
    [0.155, 5.61],
    [0.16, 5.72],
    [0.15, 5.82],
    [0.085, 5.84],
    [0.085, 5.88],
    [0.14, 5.91],
    [0.145, 5.97],
    [0.13, 6.0],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  for (const z of [5.42, 5.66]) {
    barrelB.box(0.153, muzzleY, z, 0.012, 0.08, 0.042, lit(DARK, 0.35))
    barrelB.box(-0.153, muzzleY, z, 0.012, 0.08, 0.042, lit(DARK, 0.35))
  }
  barrelB.disc([0, muzzleY, 6.0], [0, 0, 1], 0.13, lit(DARK_STEEL, 0.78), 14)
  barrelB.disc([0, muzzleY, 6.002], [0, 0, 1], 0.05, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const suspension = pantherSuspension()
  const linkSpacing = 0.16
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret: null,
    gunCradle,
    barrel,
    hullDecal: decHullB.build(),
    turretDecal: null,
    suspension,
    trackWidth: 0.66,
    trackX: 1.37,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 6.0 - gunPivotRootZ,
    antennaOnTurret: false,
    antennaPos: [-0.55, 2.62, -0.68],
    decalNumber: '314',
    roofY: 2.62,
  }
}
