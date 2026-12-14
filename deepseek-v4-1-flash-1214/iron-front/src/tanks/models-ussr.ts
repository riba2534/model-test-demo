import * as THREE from 'three'
import { basisFromNormal, lit, MeshBuilder, vAdd, vCross, vNorm, vScale, vSub } from './builder.ts'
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
  WOOD,
} from './parts.ts'
import type { SuspensionBuild } from './parts.ts'
import {
  addSideDecals,
  casemateRing,
  finishGun,
  finishTurret,
  hullRing8,
  superRing,
} from './modelCommon.ts'
import type { TankModelGeometry } from './modelCommon.ts'

/* ------------------------------------------------------------------ *
 * Shared T-34 chassis
 * ------------------------------------------------------------------ */

function t34Suspension(): SuspensionBuild {
  return buildSuspension({
    trackWidth: 0.5,
    trackX: 1.25,
    linkSpacing: 0.145,
    axles: [1.7, 0.85, 0, -0.85, -1.7].map((z) => ({ z, y: 0.51, r: 0.41, w: 0.34, xOffsets: [0] })),
    rollers: [
      { z: 1.3, y: 0.86, r: 0.11, w: 0.22 },
      { z: 0, y: 0.86, r: 0.11, w: 0.22 },
      { z: -1.3, y: 0.86, r: 0.11, w: 0.22 },
    ],
    sprocket: { z: -2.52, y: 0.58, r: 0.36, w: 0.42 },
    idler: { z: 2.52, y: 0.6, r: 0.36, w: 0.38 },
  })
}

function addT34HullBase(hullB: MeshBuilder, glacisDetails: boolean): void {
  const rings = [
    hullRing8(-3.0, 0.56, 1.28, 1.5, 1.6, 1.42),
    hullRing8(-2.72, 0.38, 1.46, 1.7, 1.92, 1.74),
    hullRing8(0.0, 0.35, 1.52, 1.74, 1.98, 1.82),
    hullRing8(1.42, 0.35, 1.52, 1.74, 1.98, 1.82),
    hullRing8(2.88, 0.36, 0.84, 1.7, 1.94, 1.84),
    hullRing8(3.02, 0.56, 0.83, 1.52, 1.66, 1.58),
  ]
  hullB.loft(rings, { color: WHITE, smooth: false, caps: 'both' })
  const gDir = vNorm([0, -0.68, 1.46])
  const gN: V3 = [0, gDir[2], -gDir[1]]
  // weld seams
  addWeldSeam(hullB, [-0.91, 1.52, 1.42], [-0.92, 0.84, 2.88], 0.015)
  addWeldSeam(hullB, [0.91, 1.52, 1.42], [0.92, 0.84, 2.88], 0.015)
  addWeldSeam(hullB, [-0.91, 1.52, 1.42], [0.91, 1.52, 1.42], 0.015)
  addWeldSeam(hullB, [-0.95, 1.19, 1.3], [-0.96, 1.19, -2.7], 0.013, lit(DARK_STEEL, 0.8))
  addWeldSeam(hullB, [0.95, 1.19, 1.3], [0.96, 1.19, -2.7], 0.013, lit(DARK_STEEL, 0.8))
  const gPoint = (x: number, z: number): V3 => {
    const t = (z - 1.42) / 1.46
    return [x, 1.52 - 0.68 * t, z]
  }
  if (glacisDetails) {
    // driver hatch on glacis (+X = left) + bow MG ball (-X)
    addHatchRect(hullB, vAdd(gPoint(0.45, 2.02), vScale(gN, 0.018)), gN, 0.44, 0.52, { slit: true, hingeSide: 1 })
    addBoltRow(hullB, vAdd(gPoint(0.75, 1.78), vScale(gN, 0.01)), vAdd(gPoint(0.15, 1.78), vScale(gN, 0.01)), 4, gN, 0.02)
    addBoltRow(hullB, vAdd(gPoint(0.75, 2.3), vScale(gN, 0.01)), vAdd(gPoint(0.15, 2.3), vScale(gN, 0.01)), 4, gN, 0.02)
    const mgC = vAdd(gPoint(-0.52, 2.42), vScale(gN, 0.025))
    hullB.sphere(mgC, 0.115, lit(DARK_STEEL, 1.1), { segments: 12, rings: 7, scale: [1, 0.95, 0.7] })
    hullB.cylinderBetween([mgC[0], mgC[1], mgC[2] + 0.08], [mgC[0] - 0.02, mgC[1] + 0.02, mgC[2] + 0.27], 0.024, 0.02, 6, lit(DARK, 0.8), {
      caps: true,
    })
  }
  // front tow hooks
  addTowHook(hullB, -0.56, 0.62, 2.96, true)
  addTowHook(hullB, 0.56, 0.62, 2.96, true)
  // fenders
  for (const side of [1, -1] as const) {
    const xf = side * 1.245
    hullB.box(xf, 1.16, -0.33, 0.5, 0.035, 5.32, WHITE)
    hullB.box(side * 1.485, 1.125, -0.33, 0.03, 0.07, 5.32, lit(WHITE, 0.85))
    // front sloped mudguard
    const tg = vNorm([0, -0.28, 0.69])
    const ux: V3 = [1, 0, 0]
    const uy = vNorm(vCross(tg, ux))
    hullB.obb([xf, 1.02, 2.675], ux, uy, tg, 0.5, 0.035, 0.75, WHITE)
    hullB.box(xf, 1.11, -2.995, 0.5, 0.085, 0.03, lit(WHITE, 0.85))
    for (const z of [-2.3, -1.0, 0.4, 1.8]) {
      hullB.box(side * 1.13, 1.115, z, 0.28, 0.055, 0.06, lit(DARK_STEEL, 0.85))
    }
    addBoltRow(hullB, [side * 1.44, 1.182, 2.0], [side * 1.44, 1.182, -2.8], 7, [0, 1, 0], 0.018)
  }
  // left fender stowage boxes
  addStowageBox(hullB, [1.24, 1.31, -0.55], [0.36, 0.26, 0.72])
  addStowageBox(hullB, [1.24, 1.3, -1.55], [0.36, 0.24, 0.58])
  // right fender tools
  addStowageBox(hullB, [-1.24, 1.29, 1.05], [0.34, 0.22, 0.5])
  addToggleTool(hullB, [-1.25, 1.2, 0.55], [0, 0, -1], [0, 1, 0], 0.95, 'shovel')
  addToggleTool(hullB, [-1.24, 1.2, -0.9], [0, 0, -1], [0, 1, 0], 0.8, 'axe')
  addToggleTool(hullB, [-1.24, 1.2, -1.75], [0, 0, -1], [0, 1, 0], 1.05, 'crowbar')
  // tow cable on right hull side
  addCable(hullB, [
    [-0.99, 1.34, 1.85],
    [-1.0, 1.27, 0.95],
    [-1.0, 1.24, 0.0],
    [-1.0, 1.27, -0.95],
    [-0.99, 1.34, -1.75],
  ], 0.032)
  // fuel drums on rear fenders
  for (const side of [1, -1] as const) {
    const dx = side * 1.24
    const dy = 1.37
    hullB.cylinderBetween([dx, dy, -2.71], [dx, dy, -1.99], 0.21, 0.21, 14, lit(WHITE, 0.95), { caps: true, smooth: true })
    for (const z of [-2.55, -2.2]) {
      hullB.cylinderBetween([dx, dy, z - 0.025], [dx, dy, z + 0.025], 0.217, 0.217, 14, lit(DARK_STEEL, 0.85), { smooth: true })
    }
    hullB.cylinderBetween([dx, dy + 0.2, -2.14], [dx, dy + 0.25, -2.14], 0.05, 0.045, 8, lit(DARK_STEEL, 0.9), {
      caps: true,
    })
  }
  // rear self-recovery log
  hullB.cylinderBetween([-0.95, 0.84, -3.08], [0.95, 0.84, -3.08], 0.1, 0.1, 10, WOOD, { caps: true, smooth: true })
  for (const x of [-0.55, 0.55]) {
    hullB.cylinderBetween([x - 0.03, 0.84, -3.08], [x + 0.03, 0.84, -3.08], 0.106, 0.106, 10, lit(DARK_STEEL, 0.7), {
      smooth: true,
    })
  }
  // engine deck + grilles
  hullB.box(0, 1.535, -2.05, 1.5, 0.035, 1.05, WHITE)
  addGrille(hullB, 0, 1.552, -2.3, 1.1, 0.5, { slats: 8 })
  addHatchRect(hullB, [0, 1.552, -1.72], [0, 1, 0], 0.72, 0.42, { thickness: 0.03 })
  hullB.cylinderBetween([0.42, 1.55, -1.62], [0.42, 1.615, -1.62], 0.09, 0.075, 12, WHITE, { caps: true, smooth: true })
  for (const side of [1, -1] as const) {
    const ex = side * 0.62
    hullB.box(ex, 1.4, -2.58, 0.34, 0.24, 0.42, lit(WHITE, 0.82))
    for (const y of [1.32, 1.4, 1.48]) {
      hullB.box(ex, y, -2.795, 0.26, 0.03, 0.03, lit(DARK, 0.6))
    }
    addExhaustPipe(hullB, [ex, 1.34, -2.78], [ex, 1.32, -2.92], 0.05, RUST)
  }
  // rear plate details
  hullB.box(0, 0.96, -2.995, 1.0, 0.46, 0.045, lit(WHITE, 0.94), [-0.18, 0, 0])
  addBoltRow(hullB, [0.42, 1.12, -3.0], [-0.42, 1.12, -3.0], 5, [0, 0, -1], 0.02)
  addBoltRow(hullB, [0.42, 0.8, -3.0], [-0.42, 0.8, -3.0], 5, [0, 0, -1], 0.02)
  addTowHook(hullB, -0.58, 0.62, -2.96, false)
  addTowHook(hullB, 0.58, 0.62, -2.96, false)
  hullB.box(0.6, 1.12, -3.01, 0.09, 0.07, 0.05, lit(0xc8402c, 6))
  // headlight on left fender
  addHeadlight(hullB, 1.22, 1.31, 2.24)
}

/* ------------------------------------------------------------------ *
 * T-34-85
 * ------------------------------------------------------------------ */

export function buildT34Model(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const turretB = new MeshBuilder(0.34)
  const decB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  addT34HullBase(hullB, true)

  const pivotZ = 0.35
  const trell = [
    [1.53, 0.94, 1.08, 0.0, 2.5],
    [1.68, 1.04, 1.18, -0.02, 2.5],
    [1.96, 1.1, 1.24, -0.04, 2.5],
    [2.24, 1.06, 1.2, -0.05, 2.6],
    [2.4, 0.94, 1.07, -0.05, 2.6],
    [2.45, 0.82, 0.94, -0.05, 2.6],
  ] as Array<[number, number, number, number, number]>
  turretB.loft(
    trell.map(([y, a, b, cz, n]) => superRing(y, a, b, cz + pivotZ, n, 22)),
    { color: WHITE, smooth: true, caps: 'both' },
  )
  turretB.loft(
    [superRing(1.51, 0.98, 1.12, pivotZ, 2.5, 22), superRing(1.59, 0.98, 1.12, pivotZ, 2.5, 22)],
    { color: lit(DARK_STEEL, 0.7), smooth: true },
  )
  addCupola(turretB, [0.45, 2.4, -0.47 + pivotZ], 0.3, 0.09, { slits: 5 })
  addHatchOnPlane(turretB, [-0.43, 2.405, 0.38 + pivotZ], [0, 1, 0], 0.27, {
    hinge: [0, 0, 1],
    height: 0.035,
  })
  addPeriscope(turretB, [0.2, 2.42, 0.02 + pivotZ], [0, 1, 0], [0, 0, 1])
  addPeriscope(turretB, [-0.12, 2.42, 0.25 + pivotZ], [0, 1, 0], [0, 0, 1])
  turretB.cylinderBetween([0, 2.42, -0.72 + pivotZ], [0, 2.475, -0.72 + pivotZ], 0.1, 0.085, 12, WHITE, {
    caps: true,
    smooth: true,
  })
  addLiftingEye(turretB, [-0.62, 2.4, 0.18 + pivotZ])
  addLiftingEye(turretB, [0.62, 2.4, -0.08 + pivotZ])
  addLiftingEye(turretB, [0, 2.42, -0.9 + pivotZ])
  addHatchOnPlane(turretB, [0, 2.02, -1.275 + pivotZ], [0, 0, -1], 0.22, { height: 0.028 })
  for (const side of [1, -1] as const) {
    for (const zc of [-0.52, -0.06, 0.4]) {
      const zt = zc + pivotZ
      const xs = side * 1.075
      const a: V3 = [xs, 2.14, zt - 0.17]
      const b: V3 = [xs, 2.14, zt + 0.17]
      turretB.cylinderBetween(a, b, 0.016, 0.016, 5, lit(DARK_STEEL, 0.8), { caps: true })
      turretB.cylinderBetween([side * 1.04, 2.13, a[2]], [a[0], a[1], a[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
      turretB.cylinderBetween([side * 1.04, 2.13, b[2]], [b[0], b[1], b[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
    }
  }
  addSideDecals(decB, {
    xBottom: 1.12,
    xTop: 1.1,
    yCenter: 2.03,
    zNumber: -0.08 + pivotZ,
    zMarking: 0.36 + pivotZ,
    numW: 0.6,
    numH: 0.34,
    markSize: 0.22,
  })
  const { turret, decal: turretDecal } = finishTurret(turretB, decB, pivotZ)

  const muzzleY = 2.0
  const gunPivotRootZ = 1.42
  gunB.sphere([0, 2.0, 1.42], 1, WHITE, { segments: 16, rings: 9, scale: [0.35, 0.27, 0.23] })
  gunB.cylinderBetween([0, 2.0, 1.5], [0, 2.0, 1.82], 0.175, 0.14, 14, WHITE, { smooth: true, caps: true })
  gunB.cylinderBetween([-0.21, 2.02, 1.58], [-0.21, 2.02, 1.75], 0.035, 0.03, 8, lit(DARK, 0.7), { caps: true })
  gunB.box(0.2, 2.1, 1.6, 0.09, 0.07, 0.06, lit(DARK, 0.45))
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addBolt(gunB, [0.18 * Math.cos(a), 2.0 + 0.18 * Math.sin(a), 1.61], [0, 0, 1], 0.03)
  }
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.11, 1.5],
    [0.118, 1.78],
    [0.102, 2.12],
    [0.08, 2.4],
    [0.07, 2.66],
    [0.067, 4.66],
    [0.071, 4.94],
    [0.079, 5.04],
    [0.082, 5.16],
    [0.079, 5.2],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  barrelB.disc([0, muzzleY, 5.2], [0, 0, 1], 0.079, lit(DARK_STEEL, 0.8), 14)
  barrelB.disc([0, muzzleY, 5.202], [0, 0, 1], 0.047, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const suspension = t34Suspension()
  const linkSpacing = 0.145
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret,
    gunCradle,
    barrel,
    hullDecal: null,
    turretDecal,
    suspension,
    trackWidth: 0.5,
    trackX: 1.25,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 5.2 - gunPivotRootZ,
    antennaOnTurret: true,
    antennaPos: [-0.5, 2.41, -0.28 - pivotZ],
    decalNumber: '324',
    roofY: 2.45,
  }
}

/* ------------------------------------------------------------------ *
 * IS-2
 * ------------------------------------------------------------------ */

export function buildIS2Model(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const turretB = new MeshBuilder(0.34)
  const decB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  // main hull up to the pike-nose boundary
  hullB.loft(
    [
      hullRing8(-3.3, 0.55, 1.3, 1.45, 1.62, 1.45),
      hullRing8(-3.05, 0.38, 1.48, 1.64, 1.82, 1.68),
      hullRing8(0.0, 0.35, 1.52, 1.64, 1.82, 1.7),
      hullRing8(1.55, 0.35, 1.52, 1.64, 1.82, 1.7),
    ],
    { color: WHITE, smooth: false, caps: 'both' },
  )
  const R = hullRing8(1.55, 0.35, 1.52, 1.64, 1.82, 1.7) as unknown as V3[]
  const [P0, P1, P2, P3, P4, P5, P6, P7] = R
  const RT: V3 = [0, 1.5, 2.25]
  const RB: V3 = [0, 0.68, 3.28]
  const noseC: V3 = [0, 0.95, 1.8]
  const ptri = (a: V3, b: V3, c: V3): void => hullB.triAuto(a, b, c, noseC, WHITE)
  // pike nose facets (closed against the z=1.55 hull section)
  ptri(P5, P4, RT)
  ptri(P4, RT, RB)
  ptri(P4, RB, P3)
  ptri(P5, RT, RB)
  ptri(P5, RB, P6)
  ptri(P3, RB, P2)
  ptri(P6, RB, P7)
  ptri(P2, RB, P1)
  ptri(P7, RB, P0)
  ptri(P1, RB, P0)
  // pike weld beads
  addWeldSeam(hullB, RT, RB, 0.02)
  addWeldSeam(hullB, P4, RT, 0.016)
  addWeldSeam(hullB, P5, RT, 0.016)
  addWeldSeam(hullB, vAdd(P4, [0, -0.06, 0]), vAdd(P3, [0, 0.02, 0]), 0.013, lit(DARK_STEEL, 0.8))
  addWeldSeam(hullB, vAdd(P5, [0, -0.06, 0]), vAdd(P6, [0, 0.02, 0]), 0.013, lit(DARK_STEEL, 0.8))
  // driver hatch on left (+X) pike plate + bow MG ball on right plate
  const plateN = vNorm(vCross(vSub(RT, P4), vSub(RB, P4)))
  const plateNm: V3 = [-plateN[0], plateN[1], plateN[2]]
  addHatchRect(hullB, vAdd([0.48, 1.31, 2.11], vScale(plateN, 0.02)), plateN, 0.44, 0.5, { slit: true, hingeSide: 1 })
  addBoltRow(hullB, vAdd([0.72, 1.44, 1.9], vScale(plateN, 0.015)), vAdd([0.28, 1.12, 2.33], vScale(plateN, 0.015)), 4, plateN, 0.022)
  const mgC = vAdd([-0.48, 1.31, 2.11], vScale(plateNm, 0.025))
  hullB.sphere(mgC, 0.12, lit(DARK_STEEL, 1.1), { segments: 12, rings: 7, scale: [1, 0.92, 0.72] })
  hullB.cylinderBetween([mgC[0], mgC[1], mgC[2] + 0.08], [mgC[0] - 0.02, mgC[1] + 0.02, mgC[2] + 0.3], 0.026, 0.021, 6, lit(DARK, 0.8), {
    caps: true,
  })
  addPeriscope(hullB, vAdd([0.8, 1.45, 1.72], vScale(plateN, 0.02)), plateN, [0, 0, 1])
  // front tow hooks & fenders
  addTowHook(hullB, -0.58, 0.6, 2.92, true)
  addTowHook(hullB, 0.58, 0.6, 2.92, true)
  for (const side of [1, -1] as const) {
    const xf = side * 1.235
    hullB.box(xf, 1.15, -0.28, 0.63, 0.04, 6.0, WHITE)
    hullB.box(side * 1.535, 1.11, -0.28, 0.03, 0.08, 6.0, lit(WHITE, 0.85))
    const tg = vNorm([0, -0.23, 0.58])
    const ux: V3 = [1, 0, 0]
    const uy = vNorm(vCross(tg, ux))
    hullB.obb([xf, 1.035, 3.01], ux, uy, tg, 0.63, 0.04, 0.64, WHITE)
    hullB.box(xf, 1.1, -3.29, 0.63, 0.09, 0.03, lit(WHITE, 0.85))
    for (const z of [-2.6, -1.3, 0.0, 1.3, 2.5]) {
      hullB.box(side * 1.15, 1.1, z, 0.3, 0.06, 0.07, lit(DARK_STEEL, 0.85))
    }
    addBoltRow(hullB, [side * 1.5, 1.178, 2.6], [side * 1.5, 1.178, -3.1], 8, [0, 1, 0], 0.02)
  }
  // stowage boxes left, tools right
  addStowageBox(hullB, [1.235, 1.31, 0.55], [0.44, 0.28, 0.85])
  addStowageBox(hullB, [1.235, 1.31, -0.65], [0.44, 0.28, 0.8])
  addStowageBox(hullB, [-1.235, 1.31, 1.15], [0.38, 0.24, 0.55])
  addToggleTool(hullB, [-1.24, 1.2, 0.6], [0, 0, -1], [0, 1, 0], 1.0, 'shovel')
  addToggleTool(hullB, [-1.24, 1.2, -0.55], [0, 0, -1], [0, 1, 0], 0.85, 'axe')
  addToggleTool(hullB, [-1.24, 1.2, -1.45], [0, 0, -1], [0, 1, 0], 1.0, 'sledge')
  addToggleTool(hullB, [-1.24, 1.2, -2.1], [0, 0, -1], [0, 1, 0], 0.9, 'crowbar')
  // tow cable on right side
  addCable(hullB, [
    [-0.94, 1.32, 1.9],
    [-0.95, 1.25, 1.0],
    [-0.95, 1.22, 0.0],
    [-0.95, 1.25, -1.0],
    [-0.94, 1.32, -1.8],
  ], 0.035)
  // spare track links on hull flanks
  addSpareLinkColumn(hullB, [0.925, 1.2, -0.2], [0, 0.16, 0], 2, [0, 0, 1], [1, 0, 0], 0.5, 0.14)
  addSpareLinkColumn(hullB, [-0.925, 1.2, -0.2], [0, 0.16, 0], 2, [0, 0, 1], [-1, 0, 0], 0.5, 0.14)
  // rear fuel drums
  for (const side of [1, -1] as const) {
    const dx = side * 1.24
    const dy = 1.37
    hullB.cylinderBetween([dx, dy, -2.94], [dx, dy, -2.16], 0.22, 0.22, 14, lit(WHITE, 0.95), { caps: true, smooth: true })
    for (const z of [-2.78, -2.35]) {
      hullB.cylinderBetween([dx, dy, z - 0.028], [dx, dy, z + 0.028], 0.227, 0.227, 14, lit(DARK_STEEL, 0.85), { smooth: true })
    }
    hullB.cylinderBetween([dx, dy + 0.21, -2.3], [dx, dy + 0.26, -2.3], 0.05, 0.045, 8, lit(DARK_STEEL, 0.9), {
      caps: true,
    })
  }
  // rear log
  hullB.cylinderBetween([-1.0, 0.84, -3.36], [1.0, 0.84, -3.36], 0.105, 0.105, 10, WOOD, { caps: true, smooth: true })
  for (const x of [-0.58, 0.58]) {
    hullB.cylinderBetween([x - 0.03, 0.84, -3.36], [x + 0.03, 0.84, -3.36], 0.111, 0.111, 10, lit(DARK_STEEL, 0.7), {
      smooth: true,
    })
  }
  // engine deck
  hullB.box(0, 1.535, -2.18, 1.45, 0.036, 1.2, WHITE)
  addGrille(hullB, 0, 1.554, -2.42, 1.05, 0.5, { slats: 8 })
  addHatchRect(hullB, [0, 1.554, -1.82], [0, 1, 0], 0.75, 0.45, { thickness: 0.03 })
  hullB.cylinderBetween([0.4, 1.55, -1.76], [0.4, 1.62, -1.76], 0.095, 0.08, 12, WHITE, { caps: true, smooth: true })
  for (const side of [1, -1] as const) {
    const ex = side * 0.64
    hullB.box(ex, 1.4, -2.7, 0.34, 0.24, 0.42, lit(WHITE, 0.82))
    for (const y of [1.32, 1.4, 1.48]) {
      hullB.box(ex, y, -2.915, 0.26, 0.03, 0.03, lit(DARK, 0.6))
    }
    addExhaustPipe(hullB, [ex, 1.34, -2.9], [ex, 1.32, -3.04], 0.05, RUST)
  }
  // rear plate
  hullB.box(0, 0.98, -3.265, 1.0, 0.44, 0.045, lit(WHITE, 0.94), [0.2, 0, 0])
  addBoltRow(hullB, [0.44, 1.14, -3.27], [-0.44, 1.14, -3.27], 5, [0, 0, -1], 0.02)
  addBoltRow(hullB, [0.44, 0.82, -3.27], [-0.44, 0.82, -3.27], 5, [0, 0, -1], 0.02)
  addTowHook(hullB, -0.6, 0.62, -3.16, false)
  addTowHook(hullB, 0.6, 0.62, -3.16, false)
  hullB.box(0.62, 1.14, -3.28, 0.09, 0.07, 0.05, lit(0xc8402c, 6))
  addHeadlight(hullB, 1.22, 1.31, 2.52)

  // ---- cast turret ----
  const pivotZ = 0.25
  const trell: Array<[number, number, number, number, number]> = [
    [1.53, 1.02, 1.18, 0.0, 2.6],
    [1.66, 1.12, 1.3, -0.01, 2.6],
    [1.96, 1.18, 1.36, -0.02, 2.6],
    [2.26, 1.12, 1.3, -0.03, 2.6],
    [2.48, 0.92, 1.08, -0.04, 2.7],
    [2.54, 0.8, 0.94, -0.04, 2.7],
  ]
  turretB.loft(
    trell.map(([y, a, b, cz, n]) => superRing(y, a, b, cz + pivotZ, n, 22)),
    { color: WHITE, smooth: true, caps: 'both' },
  )
  turretB.loft(
    [superRing(1.5, 0.96, 1.12, pivotZ, 2.6, 22), superRing(1.58, 0.96, 1.12, pivotZ, 2.6, 22)],
    { color: lit(DARK_STEEL, 0.7), smooth: true },
  )
  addCupola(turretB, [0.46, 2.5, -0.45 + pivotZ], 0.32, 0.075, { slits: 5 })
  addHatchOnPlane(turretB, [-0.42, 2.525, 0.46 + pivotZ], [0, 1, 0], 0.28, {
    hinge: [0, 0, 1],
    height: 0.035,
  })
  addPeriscope(turretB, [0.16, 2.53, 0.12 + pivotZ], [0, 1, 0], [0, 0, 1])
  addPeriscope(turretB, [-0.1, 2.53, 0.35 + pivotZ], [0, 1, 0], [0, 0, 1])
  turretB.cylinderBetween([0, 2.53, -0.74 + pivotZ], [0, 2.59, -0.74 + pivotZ], 0.11, 0.09, 12, WHITE, {
    caps: true,
    smooth: true,
  })
  addLiftingEye(turretB, [-0.64, 2.48, 0.22 + pivotZ])
  addLiftingEye(turretB, [0.64, 2.48, 0.02 + pivotZ])
  addLiftingEye(turretB, [0, 2.53, -0.92 + pivotZ])
  // rear round hatch (signature IS-2 rear turret hatch)
  addHatchOnPlane(turretB, [0, 2.05, pivotZ - 1.36], [0, 0, -1], 0.23, { height: 0.03 })
  addBoltRow(turretB, [-0.17, 2.05 + 0.12, pivotZ - 1.375], [0.17, 2.05 + 0.12, pivotZ - 1.375], 3, [0, 0, -1], 0.018)
  // side handrails
  for (const side of [1, -1] as const) {
    for (const zc of [-0.45, 0.42]) {
      const zt = zc + pivotZ
      const xs = side * 1.175
      const a: V3 = [xs, 2.12, zt - 0.16]
      const b: V3 = [xs, 2.12, zt + 0.16]
      turretB.cylinderBetween(a, b, 0.017, 0.017, 5, lit(DARK_STEEL, 0.8), { caps: true })
      turretB.cylinderBetween([side * 1.13, 2.11, a[2]], [a[0], a[1], a[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
      turretB.cylinderBetween([side * 1.13, 2.11, b[2]], [b[0], b[1], b[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
    }
  }
  addSideDecals(decB, {
    xBottom: 1.2,
    xTop: 1.185,
    yCenter: 1.95,
    zNumber: -0.2 + pivotZ,
    zMarking: 0.28 + pivotZ,
    numW: 0.62,
    numH: 0.34,
    markSize: 0.3,
  })
  const { turret, decal: turretDecal } = finishTurret(turretB, decB, pivotZ)

  // ---- 122mm gun with large double-baffle brake ----
  const muzzleY = 2.1
  const gunPivotRootZ = 1.45
  gunB.sphere([0, 2.1, 1.52], 1, WHITE, { segments: 16, rings: 9, scale: [0.4, 0.31, 0.25] })
  gunB.cylinderBetween([0, 2.1, 1.62], [0, 2.1, 1.98], 0.21, 0.165, 14, WHITE, { smooth: true, caps: true })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addBolt(gunB, [0.22 * Math.cos(a), 2.1 + 0.22 * Math.sin(a), 1.73], [0, 0, 1], 0.036)
  }
  gunB.box(0.26, 2.22, 1.66, 0.12, 0.085, 0.06, lit(DARK, 0.45))
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.145, 1.66],
    [0.152, 1.96],
    [0.13, 2.38],
    [0.102, 2.72],
    [0.088, 3.0],
    [0.084, 4.6],
    [0.092, 5.08],
    [0.128, 5.12],
    [0.19, 5.17],
    [0.196, 5.25],
    [0.165, 5.28],
    [0.13, 5.3],
    [0.13, 5.35],
    [0.196, 5.38],
    [0.2, 5.47],
    [0.195, 5.54],
    [0.13, 5.56],
    [0.13, 5.6],
    [0.186, 5.63],
    [0.188, 5.69],
    [0.17, 5.7],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  // brake ports (dark slots on both flanks)
  for (const z of [5.21, 5.45]) {
    barrelB.box(0.194, muzzleY, z, 0.012, 0.1, 0.055, lit(DARK, 0.35))
    barrelB.box(-0.194, muzzleY, z, 0.012, 0.1, 0.055, lit(DARK, 0.35))
  }
  barrelB.disc([0, muzzleY, 5.7], [0, 0, 1], 0.17, lit(DARK_STEEL, 0.78), 14)
  barrelB.disc([0, muzzleY, 5.702], [0, 0, 1], 0.068, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const suspension = buildSuspension({
    trackWidth: 0.65,
    trackX: 1.225,
    linkSpacing: 0.155,
    axles: [1.75, 1.05, 0.35, -0.35, -1.05, -1.75].map((z) => ({ z, y: 0.47, r: 0.37, w: 0.42, xOffsets: [0] })),
    rollers: [
      { z: 1.38, y: 0.86, r: 0.115, w: 0.22 },
      { z: 0, y: 0.86, r: 0.115, w: 0.22 },
      { z: -1.38, y: 0.86, r: 0.115, w: 0.22 },
    ],
    sprocket: { z: -2.62, y: 0.6, r: 0.36, w: 0.48 },
    idler: { z: 2.62, y: 0.64, r: 0.33, w: 0.44 },
  })
  const linkSpacing = 0.155
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret,
    gunCradle,
    barrel,
    hullDecal: null,
    turretDecal,
    suspension,
    trackWidth: 0.65,
    trackX: 1.225,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 5.7 - gunPivotRootZ,
    antennaOnTurret: true,
    antennaPos: [-0.48, 2.52, -0.62],
    decalNumber: '402',
    roofY: 2.54,
  }
}

/* ------------------------------------------------------------------ *
 * SU-100
 * ------------------------------------------------------------------ */

export function buildSU100Model(): TankModelGeometry {
  const hullB = new MeshBuilder(0.34)
  const decHullB = new MeshBuilder(1)
  const gunB = new MeshBuilder(0.34)
  const barrelB = new MeshBuilder(0.34)

  addT34HullBase(hullB, false)

  // fixed casemate (matches hitbox.turret box)
  const rings = [
    casemateRing(-1.25, 1.5, 1.92, 2.3, 2.18),
    casemateRing(-0.88, 1.49, 2.55, 2.44, 1.88),
    casemateRing(0.55, 1.49, 2.55, 2.44, 1.88),
    casemateRing(1.35, 1.49, 1.6, 2.4, 2.28),
  ]
  hullB.loft(rings, { color: WHITE, smooth: false, caps: 'both' })
  // casemate roof weld seams + side seams
  addWeldSeam(hullB, [-0.94, 2.55, 0.55], [-0.94, 2.55, -0.88], 0.014)
  addWeldSeam(hullB, [0.94, 2.55, 0.55], [0.94, 2.55, -0.88], 0.014)
  addWeldSeam(hullB, [-0.94, 2.55, 0.55], [0.94, 2.55, 0.55], 0.014)
  addWeldSeam(hullB, [-0.94, 2.55, -0.88], [0.94, 2.55, -0.88], 0.014)
  // roof hatch pair, periscopes, ventilator
  addHatchOnPlane(hullB, [0.43, 2.545, -0.34], [0, 1, 0], 0.29, { hinge: [0, 0, 1], height: 0.035 })
  addHatchOnPlane(hullB, [-0.43, 2.545, -0.34], [0, 1, 0], 0.29, { hinge: [0, 0, 1], height: 0.035 })
  addPeriscope(hullB, [0.32, 2.55, 0.2], [0, 1, 0], [0, 0, 1])
  addPeriscope(hullB, [-0.3, 2.55, 0.2], [0, 1, 0], [0, 0, 1])
  hullB.cylinderBetween([0, 2.55, -0.68], [0, 2.61, -0.68], 0.11, 0.09, 12, WHITE, { caps: true, smooth: true })
  addLiftingEye(hullB, [0.72, 2.54, 0.32])
  addLiftingEye(hullB, [-0.72, 2.54, 0.32])
  addLiftingEye(hullB, [0.75, 2.54, -0.72])
  addLiftingEye(hullB, [-0.75, 2.54, -0.72])
  // sloped front plate angle & normal
  const fTan = vNorm([0, -0.95, 0.8]) // downward-forward along plate
  const ux: V3 = [1, 0, 0]
  const frontN = vNorm(vCross(fTan, ux))
  const nOut: V3 = frontN[2] > 0 ? frontN : [-frontN[0], -frontN[1], -frontN[2]]
  // fixed cast mantlet collar on the front plate
  const mountC: V3 = [0, 2.05, 0.971]
  hullB.cylinderBetween(vAdd(mountC, vScale(nOut, -0.05)), vAdd(mountC, vScale(nOut, 0.07)), 0.45, 0.42, 16, WHITE, {
    smooth: true,
    caps: true,
  })
  // collar bolts around opening
  {
    const { ux: bu, uz: bz } = basisFromNormal(nOut)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      const p = vAdd(
        vAdd(mountC, vScale(nOut, 0.072)),
        vAdd(vScale(bu, Math.cos(a) * 0.4), vScale(bz, Math.sin(a) * 0.4)),
      )
      addBolt(hullB, p, nOut, 0.032)
    }
  }
  // driver's vision port on the left front plate
  const portC: V3 = [0.5, 2.3, 0.76]
  {
    const { ux: pu, uy: pn, uz: pz } = basisFromNormal(nOut)
    hullB.obb(vAdd(portC, vScale(pn, 0.03)), pu, pn, pz, 0.34, 0.08, 0.26, WHITE)
    hullB.obb(vAdd(portC, vScale(pn, 0.075)), pu, pn, pz, 0.24, 0.02, 0.055, lit(DARK, 0.4))
  }
  // spare track links on casemate sides
  for (const side of [1, -1] as const) {
    const sn = vNorm([side * 0.966, 0.259, 0])
    addSpareTrackLink(hullB, [side * 1.09, 2.02, -0.36], [0, 0, 1], sn, 0.5, 0.14)
    addSpareTrackLink(hullB, [side * 1.09, 2.02, 0.18], [0, 0, 1], sn, 0.5, 0.14)
    for (const zc of [-0.35, 0.28]) {
      const xs = side * 1.085
      const a: V3 = [xs, 2.36, zc - 0.16]
      const b: V3 = [xs, 2.36, zc + 0.16]
      hullB.cylinderBetween(a, b, 0.016, 0.016, 5, lit(DARK_STEEL, 0.8), { caps: true })
      hullB.cylinderBetween([side * 1.02, 2.34, a[2]], [a[0], a[1], a[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
      hullB.cylinderBetween([side * 1.02, 2.34, b[2]], [b[0], b[1], b[2]], 0.014, 0.014, 5, lit(DARK_STEEL, 0.8))
    }
  }
  // hull decals on casemate flanks
  addSideDecals(decHullB, {
    xBottom: 1.147,
    xTop: 1.013,
    yCenter: 2.1,
    zNumber: -0.1,
    zMarking: 0.65,
    numW: 0.78,
    numH: 0.42,
    markSize: 0.32,
  })

  // ---- 100mm gun + mantlet ----
  const muzzleY = 2.05
  const gunPivotRootZ = 1.0
  gunB.sphere([0, 2.05, 1.08], 1, WHITE, { segments: 16, rings: 9, scale: [0.36, 0.3, 0.26] })
  gunB.cylinderBetween([0, 2.05, 1.2], [0, 2.05, 1.52], 0.19, 0.15, 14, WHITE, { smooth: true, caps: true })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    addBolt(gunB, [0.2 * Math.cos(a), 2.05 + 0.2 * Math.sin(a), 1.31], [0, 0, 1], 0.032)
  }
  gunB.box(0.24, 2.17, 1.25, 0.1, 0.075, 0.06, lit(DARK, 0.45))
  gunB.cylinderBetween([-0.22, 2.07, 1.22], [-0.22, 2.07, 1.4], 0.035, 0.03, 8, lit(DARK, 0.7), { caps: true })
  const gunCradle = finishGun(gunB, muzzleY, gunPivotRootZ)

  const prof: Array<[number, number]> = [
    [0.135, 1.34],
    [0.142, 1.66],
    [0.12, 2.08],
    [0.092, 2.44],
    [0.08, 2.74],
    [0.076, 5.2],
    [0.081, 5.4],
    [0.092, 5.5],
    [0.094, 5.58],
    [0.09, 5.6],
  ]
  barrelB.lathe(prof, 14, WHITE, { axis: 'z', origin: [0, muzzleY, 0], smooth: true })
  barrelB.disc([0, muzzleY, 5.6], [0, 0, 1], 0.09, lit(DARK_STEEL, 0.78), 14)
  barrelB.disc([0, muzzleY, 5.602], [0, 0, 1], 0.052, BORE, 12)
  const barrel = finishGun(barrelB, muzzleY, gunPivotRootZ)

  const suspension = t34Suspension()
  const linkSpacing = 0.145
  const linksPerSide = Math.max(8, Math.round(suspension.loop.length / linkSpacing))
  return {
    hull: hullB.build() as THREE.BufferGeometry,
    turret: null,
    gunCradle,
    barrel,
    hullDecal: decHullB.build(),
    turretDecal: null,
    suspension,
    trackWidth: 0.5,
    trackX: 1.25,
    linkSpacing,
    linksPerSide,
    linkLength: suspension.loop.length / linksPerSide,
    gunPivotRootZ,
    barrelTipZ: 5.6 - gunPivotRootZ,
    antennaOnTurret: false,
    antennaPos: [-0.55, 2.54, -0.72],
    decalNumber: '107',
    roofY: 2.55,
  }
}
