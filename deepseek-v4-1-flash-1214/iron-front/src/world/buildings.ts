import * as THREE from 'three'
import { WATER_LEVEL, mulberry32 } from '../config.ts'
import { BUILDINGS, type BuildingDef } from './mapLayout.ts'
import { nearestRoad, terrainHeightAt } from './heightfield.ts'
import type { WorldTextures } from './textures.ts'
import { GeometryBatch, scaleUv, trs, type BatchSlot, type Rgb3 } from './batch.ts'

export interface BuildingsSystem {
  group: THREE.Group
  update(time: number): void
  dispose(): void
}

const STONE_LIGHT: Rgb3 = [0.86, 0.82, 0.74]
const WOOD_DARK: Rgb3 = [0.46, 0.36, 0.27]
const WOOD_FRAME: Rgb3 = [0.8, 0.76, 0.66]

class Ctx {
  batch: GeometryBatch
  baseM: THREE.Matrix4
  b: BuildingDef

  constructor(batch: GeometryBatch, b: BuildingDef) {
    this.batch = batch
    this.b = b
    const y = terrainHeightAt(b.x, b.z)
    this.baseM = trs(b.x, y, b.z, 0, b.yaw, 0)
  }

  add(key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3, remap = true): void {
    this.batch.add(key, geo, this.baseM.clone().multiply(local), color, remap)
  }

  box(
    key: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: Rgb3,
    rx = 0,
    ry = 0,
    rz = 0,
    remap = true,
  ): void {
    this.add(key, new THREE.BoxGeometry(w, h, d), trs(x, y, z, rx, ry, rz), color, remap)
  }

  cyl(
    key: string,
    rTop: number,
    rBot: number,
    h: number,
    seg: number,
    x: number,
    y: number,
    z: number,
    color: Rgb3,
    rx = 0,
    ry = 0,
    rz = 0,
    remap = true,
  ): void {
    this.add(key, new THREE.CylinderGeometry(rTop, rBot, h, seg), trs(x, y, z, rx, ry, rz), color, remap)
  }

  cone(key: string, r: number, h: number, seg: number, x: number, y: number, z: number, color: Rgb3, rx = 0, ry = 0, rz = 0): void {
    this.add(key, new THREE.ConeGeometry(r, h, seg), trs(x, y, z, rx, ry, rz), color, true)
  }

  /** local matrix within the building frame composed with baseM */
  local(localM: THREE.Matrix4): THREE.Matrix4 {
    return this.baseM.clone().multiply(localM)
  }
}

/** UV descriptor for roof slabs whose local x runs along the ridge and z down-slope. */
function uvSlab(geo: THREE.BufferGeometry, du: number, dv: number): void {
  const pos = geo.getAttribute('position')
  const nrm = geo.getAttribute('normal')
  const uv = geo.getAttribute('uv')
  if (!uv) return
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nrm.getX(i))
    const ny = Math.abs(nrm.getY(i))
    const nz = Math.abs(nrm.getZ(i))
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, pos.getX(i) * du, pos.getZ(i) * dv)
    } else if (nz >= nx) {
      uv.setXY(i, pos.getX(i) * du, pos.getY(i) * dv * 2)
    } else {
      uv.setXY(i, pos.getZ(i) * du, pos.getY(i) * dv * 2)
    }
  }
  uv.needsUpdate = true
}

interface RoofOpts {
  /** ridge length */
  len: number
  /** building span across the ridge (depth) */
  span: number
  /** wall top height in building-local y */
  wallTop: number
  /** ridge rise above wall top */
  rise: number
  overhang?: number
  overhangEnd?: number
  roofKey: string
  roofColor: Rgb3
  gableKey: string
  gableColor: Rgb3
  /** true when the ridge runs along local Z */
  alongZ?: boolean
  offsetX?: number
  offsetZ?: number
  du?: number
  dv?: number
}

function addGableRoof(ctx: Ctx, o: RoofOpts): void {
  const ov = o.overhang ?? 0.45
  const ovEnd = o.overhangEnd ?? 0.35
  const du = o.du ?? 0.3
  const dv = o.dv ?? 0.38
  const halfSpan = o.span / 2
  const pitch = Math.atan2(o.rise, halfSpan)
  const totalHalf = halfSpan + ov
  const slopeLen = totalHalf / Math.cos(pitch)
  const riseTotal = totalHalf * Math.tan(pitch)
  const Ltot = o.len + 2 * ovEnd
  const frame = o.alongZ ? trs(o.offsetX ?? 0, o.wallTop, o.offsetZ ?? 0, 0, Math.PI / 2, 0) : trs(o.offsetX ?? 0, o.wallTop, o.offsetZ ?? 0)

  const addInFrame = (key: string, geo: THREE.BufferGeometry, localM: THREE.Matrix4, color: Rgb3, remap: boolean) => {
    const m = frame.clone().multiply(localM)
    ctx.add(key, geo, m, color, remap)
  }

  for (const side of [-1, 1]) {
    const slab = new THREE.BoxGeometry(Ltot, 0.14, slopeLen)
    uvSlab(slab, du, dv)
    const cy = o.rise - riseTotal / 2 + 0.02
    const cz = side * (totalHalf / 2)
    const slopeM = trs(0, cy, cz, side * pitch, 0, 0)
    addInFrame(o.roofKey, slab, slopeM, o.roofColor, false)
  }
  // ridge cap
  const cap = new THREE.BoxGeometry(Ltot + 0.08, 0.18, 0.38)
  uvSlab(cap, du, dv)
  addInFrame(o.roofKey, cap, trs(0, o.rise + 0.06, 0), [o.roofColor[0] * 0.8, o.roofColor[1] * 0.8, o.roofColor[2] * 0.8], false)

  // gable end walls
  const shape = new THREE.Shape()
  shape.moveTo(-halfSpan, 0)
  shape.lineTo(halfSpan, 0)
  shape.lineTo(0, Math.max(0.1, o.rise - 0.02))
  shape.closePath()
  const duG = o.gableKey === 'logs' ? 0.42 : o.gableKey === 'planks' ? 0.9 : 0.42
  for (const side of [-1, 1]) {
    const ex = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false, steps: 1 })
    scaleUv(ex, duG, 0.42)
    // shape X -> local Z, extrude Z -> local X
    const rot = new THREE.Matrix4().makeRotationY(Math.PI / 2)
    const m = trs(side * (o.len / 2 - 0.09), 0, 0).multiply(rot)
    addInFrame(o.gableKey, ex, m, o.gableColor, false)
  }
}

interface WindowOpts {
  w?: number
  h?: number
  frameColor?: Rgb3
  shutterColor?: Rgb3 | null
  sillColor?: Rgb3
}

/** Window built in a face frame where +Z points outward from the wall at local origin. */
function addWindow(ctx: Ctx, faceM: THREE.Matrix4, y: number, opts: WindowOpts = {}): void {
  const w = opts.w ?? 0.95
  const h = opts.h ?? 1.15
  const frameColor = opts.frameColor ?? WOOD_FRAME
  const sillColor = opts.sillColor ?? STONE_LIGHT
  const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3, remap = true) => {
    ctx.add(key, geo, faceM.clone().multiply(local), color, remap)
  }
  const rel = (x: number, yy: number, z: number) => trs(x, y + yy, z)
  // recessed glass
  place('glass', new THREE.BoxGeometry(w, h, 0.06), rel(0, 0, 0.03), [0.1, 0.13, 0.15])
  // frame
  const fm = frameColor
  place('planks', new THREE.BoxGeometry(w + 0.2, 0.1, 0.12), rel(0, h / 2 + 0.05, 0.08), fm)
  place('planks', new THREE.BoxGeometry(w + 0.2, 0.1, 0.12), rel(0, -h / 2 - 0.05, 0.08), fm)
  place('planks', new THREE.BoxGeometry(0.1, h + 0.16, 0.12), rel(-w / 2 - 0.05, 0, 0.08), fm)
  place('planks', new THREE.BoxGeometry(0.1, h + 0.16, 0.12), rel(w / 2 + 0.05, 0, 0.08), fm)
  // mullions
  place('planks', new THREE.BoxGeometry(0.055, h, 0.08), rel(0, 0, 0.09), fm)
  place('planks', new THREE.BoxGeometry(w, 0.055, 0.08), rel(0, 0.08, 0.09), fm)
  // sill
  place('stucco', new THREE.BoxGeometry(w + 0.34, 0.09, 0.24), rel(0, -h / 2 - 0.14, 0.13), sillColor)
  if (opts.shutterColor) {
    const sc = opts.shutterColor
    const sw = w * 0.46
    place('planks', new THREE.BoxGeometry(sw, h + 0.08, 0.05), rel(-w / 2 - sw / 2 - 0.1, 0, 0.07), sc)
    place('planks', new THREE.BoxGeometry(sw, h + 0.08, 0.05), rel(w / 2 + sw / 2 + 0.1, 0, 0.07), sc)
  }
}

function addDoor(ctx: Ctx, faceM: THREE.Matrix4, x: number, baseY: number, color: Rgb3, opts: { w?: number; h?: number; step?: boolean } = {}): void {
  const w = opts.w ?? 1.08
  const h = opts.h ?? 2.05
  const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, c: Rgb3) => {
    ctx.add(key, geo, faceM.clone().multiply(local), c, true)
  }
  place('planks', new THREE.BoxGeometry(w, h, 0.1), trs(x, baseY + h / 2, 0.04), color)
  // panels / planks lines
  place('planks', new THREE.BoxGeometry(0.14, h + 0.2, 0.16), trs(x - w / 2 - 0.07, baseY + h / 2 + 0.06, 0.1), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.14, h + 0.2, 0.16), trs(x + w / 2 + 0.07, baseY + h / 2 + 0.06, 0.1), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(w + 0.34, 0.15, 0.18), trs(x, baseY + h + 0.12, 0.1), WOOD_DARK)
  // iron handle
  place('metal', new THREE.BoxGeometry(0.06, 0.2, 0.06), trs(x + w * 0.32, baseY + h * 0.48, 0.13), [0.25, 0.24, 0.22])
  if (opts.step !== false) {
    place('stucco', new THREE.BoxGeometry(w + 0.5, 0.2, 0.6), trs(x, baseY - 0.1, 0.34), [0.74, 0.71, 0.64])
  }
}

function addChimney(ctx: Ctx, x: number, z: number, baseY: number, topY: number, color: Rgb3, w = 0.62): void {
  const h = topY - baseY
  ctx.box('stucco', w, h, w, x, baseY + h / 2, z, color)
  ctx.box('stone', w + 0.18, 0.12, w + 0.18, x, topY + 0.05, z, [0.62, 0.58, 0.52])
  ctx.box('glass', w - 0.22, 0.04, w - 0.22, x, topY + 0.12, z, [0.08, 0.08, 0.08])
}

function buildHouse(ctx: Ctx, isFarmhouse: boolean): void {
  const b = ctx.b
  const w = b.w
  const d = b.d
  const variant = b.variant
  const wallBase = 0.45
  const roofH = Math.max(1.5, (b.h - wallBase) * 0.47)
  const wallH = b.h - wallBase - roofH
  const wallTop = wallBase + wallH
  const useLogs = !isFarmhouse && variant === 0
  const wallKey = useLogs ? 'logs' : 'stucco'
  const wallColors: Rgb3[] = [
    [0.92, 0.84, 0.72],
    [1.0, 0.95, 0.84],
    [0.97, 0.88, 0.68],
    [0.84, 0.9, 0.8],
  ]
  const wallColor: Rgb3 = isFarmhouse ? (variant === 1 ? [0.96, 0.9, 0.78] : [0.9, 0.84, 0.7]) : wallColors[variant % 4]
  const roofColors: Rgb3[] = [
    [0.88, 0.66, 0.56],
    [0.78, 0.62, 0.52],
    [0.7, 0.66, 0.58],
    [0.68, 0.56, 0.48],
  ]
  const roofColor = roofColors[(variant + (isFarmhouse ? 1 : 0)) % 4]
  const shutterColors: Rgb3[] = [
    [0.36, 0.44, 0.3],
    [0.34, 0.42, 0.48],
    [0.48, 0.28, 0.24],
    [0.46, 0.38, 0.3],
  ]
  const shutter = shutterColors[variant % 4]

  // foundation and walls
  ctx.box('stone', w + 0.36, 1.7, d + 0.36, 0, -0.42, 0, [0.8, 0.77, 0.7])
  ctx.box(wallKey, w, wallH, d, 0, wallBase + wallH / 2, 0, wallColor)
  if (!useLogs) {
    // corner quoins / timber trim
    const trim: Rgb3 = [0.78, 0.72, 0.62]
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        ctx.box('stucco', 0.26, wallH + 0.02, 0.26, sx * (w / 2 - 0.06), wallBase + wallH / 2, sz * (d / 2 - 0.06), trim)
      }
    }
    // plinth band
    ctx.box('stone', w + 0.08, 0.28, d + 0.08, 0, wallBase + 0.14, 0, [0.74, 0.71, 0.64])
    // eave trim
    ctx.box('planks', w + 0.1, 0.16, d + 0.1, 0, wallTop - 0.06, 0, WOOD_DARK)
  }

  addGableRoof(ctx, {
    len: w,
    span: d,
    wallTop,
    rise: roofH,
    roofKey: 'tiles',
    roofColor,
    gableKey: wallKey,
    gableColor: wallColor,
  })

  const winY = wallBase + wallH * 0.56
  const frameColor = WOOD_FRAME
  // front (+z): door + two windows
  const frontM = trs(0, 0, d / 2)
  const doorX = isFarmhouse ? 0 : (variant % 2 === 0 ? 0 : -w * 0.14)
  addDoor(ctx, frontM, doorX, wallBase, [0.4, 0.31, 0.23])
  const winXs = isFarmhouse ? [-w * 0.28, w * 0.28] : doorX === 0 ? [-w * 0.3, w * 0.3] : [-w * 0.34, w * 0.3]
  for (const wx of winXs) addWindow(ctx, trs(wx, 0, d / 2), winY, { frameColor, shutterColor: shutter })
  // back (-z): two windows
  const backM = trs(0, 0, -d / 2, 0, Math.PI, 0)
  addWindow(ctx, backM, winY, { frameColor, shutterColor: shutter })
  addWindow(ctx, trs(w * 0.22, 0, 0, 0, Math.PI, 0), winY, { frameColor, shutterColor: shutter })
  // sides (±x): one window each
  const sideYaw = Math.PI / 2
  addWindow(ctx, trs(w / 2, 0, 0, 0, sideYaw, 0), winY, { frameColor, shutterColor: shutter })
  addWindow(ctx, trs(-w / 2, 0, 0, 0, -sideYaw, 0), winY, { frameColor, shutterColor: shutter })
  // chimney
  const chimX = variant % 2 === 0 ? w * 0.23 : -w * 0.24
  addChimney(ctx, chimX, 0.35, wallTop + roofH * 0.45, b.h + 0.55, [0.7, 0.46, 0.35])
  // dormer on variants 2/3 (on the front slope)
  if (!isFarmhouse && (variant === 2 || variant === 3)) {
    const dz = d * 0.21
    const dy = wallTop + roofH * 0.48
    ctx.box('stucco', 1.35, 1.05, 1.35, -w * 0.16, dy, dz, wallColor)
    // dormer roof (little gable)
    const dTop = dy + 0.52
    ctx.box('tiles', 1.62, 0.1, 1.05, -w * 0.16 - 0.44, dTop - 0.1, dz, roofColor, 0.18, 0, 0.58)
    ctx.box('tiles', 1.62, 0.1, 1.05, -w * 0.16 + 0.44, dTop - 0.1, dz, roofColor, 0.18, 0, -0.58)
    ctx.add('glass', new THREE.BoxGeometry(0.62, 0.66, 0.05), trs(-w * 0.16, dy + 0.05, dz + 0.69), [0.1, 0.13, 0.15])
    ctx.box('planks', 0.8, 0.08, 0.08, -w * 0.16, dy + 0.43, dz + 0.7, frameColor)
    ctx.box('planks', 0.8, 0.08, 0.08, -w * 0.16, dy - 0.33, dz + 0.7, frameColor)
  }
  // farmhouse porch
  if (isFarmhouse) {
    const pz = d / 2 + 0.75
    const pw = Math.min(3.2, w * 0.42)
    const postH = 2.35
    for (const sx of [-1, 1]) {
      ctx.box('planks', 0.14, postH, 0.14, sx * pw / 2, 0.35 + postH / 2, pz, WOOD_DARK)
    }
    // porch beam + shallow roof
    ctx.box('planks', pw + 0.4, 0.14, 0.16, 0, 0.35 + postH + 0.06, pz, WOOD_DARK)
    ctx.box('tiles', pw + 0.7, 0.12, 1.65, 0, 0.35 + postH + 0.24, d / 2 + 0.62, roofColor, 0.22, 0, 0)
    // porch floor
    ctx.box('planks', pw + 0.35, 0.14, 1.5, 0, 0.37, d / 2 + 0.72, [0.66, 0.58, 0.46])
    // steps
    ctx.box('stone', 1.5, 0.18, 0.5, 0, 0.22, d / 2 + 1.55, [0.76, 0.73, 0.66])
  }
}

function buildChurch(ctx: Ctx): void {
  const stucco: Rgb3 = [0.98, 0.93, 0.82]
  const roofC: Rgb3 = [0.6, 0.64, 0.6]
  // foundation
  ctx.box('stone', 12.2, 1.8, 24.2, 0, -0.45, 0, [0.78, 0.75, 0.68])
  // nave: center z = +1.5, width 11.4, depth 14, wall top 7.0
  const wallBase = 0.45
  const naveWallH = 6.5
  const naveTop = wallBase + naveWallH
  const naveCz = 1.5
  ctx.box('stucco', 11.4, naveWallH, 14, 0, wallBase + naveWallH / 2, naveCz, stucco)
  // stone lower band / pilasters
  ctx.box('stone', 11.7, 1.6, 14.3, 0, wallBase + 0.8, naveCz, [0.8, 0.77, 0.69])
  for (const sx of [-1, 1]) {
    for (const pz of [-4.5, -1.5, 1.5, 4.5, 7.5]) {
      ctx.box('stone', 0.5, naveWallH - 0.5, 0.7, sx * 5.7, wallBase + naveWallH / 2, naveCz + pz, [0.82, 0.79, 0.71])
    }
  }
  // nave gable roof (ridge along Z)
  addGableRoof(ctx, {
    len: 14,
    span: 11.4,
    wallTop: naveTop,
    rise: 3.6,
    alongZ: true,
    offsetZ: naveCz,
    roofKey: 'tiles',
    roofColor: roofC,
    gableKey: 'stucco',
    gableColor: stucco,
    overhang: 0.5,
    overhangEnd: 0.4,
  })
  // apse at south end (within footprint)
  ctx.cyl('stucco', 2.65, 2.75, naveWallH, 14, 0, wallBase + naveWallH / 2, 9.2, stucco)
  ctx.cyl('stone', 2.87, 2.95, 1.5, 14, 0, wallBase + 0.75, 9.2, [0.8, 0.77, 0.69])
  // apse roof
  ctx.cone('tiles', 3.1, 2.2, 14, 0, naveTop + 1.0, 9.2, roofC)

  // bell tower at north end z = -8.5, 6 x 6, top ~ 11
  const tz = -8.5
  const towerW = 6
  const towerTop = 10.6
  ctx.box('stone', towerW + 0.3, 3.2, towerW + 0.3, 0, wallBase + 1.4, tz, [0.82, 0.79, 0.71])
  ctx.box('stucco', towerW, towerTop - wallBase - 2.6, towerW, 0, (towerTop + wallBase + 2.0) / 2, tz, stucco)
  // belfry cornice
  ctx.box('stone', towerW + 0.5, 0.32, towerW + 0.5, 0, towerTop, tz, [0.8, 0.77, 0.69])
  ctx.box('stucco', towerW - 0.7, 0.35, towerW - 0.7, 0, towerTop + 0.25, tz, stucco)
  // bell arches (dark openings with frames) on 4 faces
  for (let side = 0; side < 4; side++) {
    const yaw = (side * Math.PI) / 2
    const fm = trs(0, 0, tz, 0, yaw, 0).multiply(trs(0, 0, towerW / 2))
    const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
      ctx.add(key, geo, fm.clone().multiply(local), color, true)
    }
    const by = towerTop - 1.35
    place('glass', new THREE.BoxGeometry(1.3, 1.9, 0.08), trs(0, by, 0.04), [0.06, 0.07, 0.08])
    place('stucco', new THREE.BoxGeometry(1.65, 0.16, 0.14), trs(0, by + 1.0, 0.08), [0.92, 0.88, 0.78])
    place('stucco', new THREE.BoxGeometry(0.16, 2.1, 0.14), trs(-0.78, by, 0.08), [0.92, 0.88, 0.78])
    place('stucco', new THREE.BoxGeometry(0.16, 2.1, 0.14), trs(0.78, by, 0.08), [0.92, 0.88, 0.78])
    // arched top half disc
    const arch = new THREE.CircleGeometry(0.65, 12, 0, Math.PI)
    place('glass', arch, trs(0, by + 0.95, 0.085), [0.06, 0.07, 0.08])
  }
  // bronze bell glimpsed through the arches
  ctx.cyl('metal', 0.28, 0.6, 1.1, 10, 0, towerTop - 1.25, tz, [0.56, 0.44, 0.24])
  ctx.cyl('metal', 0.18, 0.28, 0.4, 8, 0, towerTop - 0.55, tz, [0.5, 0.4, 0.22])
  // octagonal drum + onion dome + spire + orthodox cross
  const domeBase = towerTop + 0.35
  ctx.cyl('stucco', 2.15, 2.35, 1.2, 8, 0, domeBase + 0.6, tz, stucco)
  const profile: THREE.Vector2[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const r = Math.sin(Math.PI * (0.12 + t * 0.82)) * 2.55 * (1 - t * 0.32)
    profile.push(new THREE.Vector2(Math.max(0.06, r), t * 2.7))
  }
  const onion = new THREE.LatheGeometry(profile, 14)
  ctx.add('metal', onion, trs(0, domeBase + 1.2, tz), [0.72, 0.64, 0.42])
  ctx.cyl('metal', 0.07, 0.16, 2.0, 8, 0, domeBase + 4.6, tz, [0.66, 0.58, 0.38])
  // orthodox cross
  const cy = domeBase + 5.55
  ctx.box('metal', 0.1, 1.55, 0.1, 0, cy, tz, [0.7, 0.6, 0.36])
  ctx.box('metal', 0.85, 0.1, 0.1, 0, cy + 0.25, tz, [0.7, 0.6, 0.36])
  ctx.box('metal', 0.45, 0.09, 0.09, 0, cy + 0.6, tz, [0.7, 0.6, 0.36])
  ctx.box('metal', 0.62, 0.09, 0.09, 0, cy - 0.32, tz, [0.7, 0.6, 0.36], 0, 0, 0.45)
  // tower small upper windows & door
  const frontTower = trs(0, 0, tz + towerW / 2)
  addDoor(ctx, frontTower, 0, wallBase, [0.36, 0.27, 0.2], { w: 1.35, h: 2.4 })
  addWindow(ctx, trs(0, 0, tz - towerW / 2, 0, Math.PI, 0), wallBase + 4.6, { w: 0.75, h: 1.6, shutterColor: null })
  // nave side windows (tall narrow arched)
  for (const wx of [-3.5, -0.8, 1.9, 4.6]) {
    for (const sx of [-1, 1]) {
      const fm = trs(sx * 5.7, 0, naveCz + wx * 0.72, 0, sx * (Math.PI / 2), 0)
      const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
        ctx.add(key, geo, fm.clone().multiply(local), color, true)
      }
      const ww = 0.85
      const wh = 2.2
      const wy = wallBase + naveWallH * 0.52
      place('glass', new THREE.BoxGeometry(ww, wh, 0.07), trs(0, wy, 0.04), [0.08, 0.11, 0.14])
      place('stucco', new THREE.BoxGeometry(ww + 0.28, 0.14, 0.14), trs(0, wy + wh / 2 + 0.07, 0.09), [0.9, 0.86, 0.76])
      place('stucco', new THREE.BoxGeometry(0.14, wh + 0.1, 0.14), trs(-ww / 2 - 0.07, wy, 0.09), [0.9, 0.86, 0.76])
      place('stucco', new THREE.BoxGeometry(0.14, wh + 0.1, 0.14), trs(ww / 2 + 0.07, wy, 0.09), [0.9, 0.86, 0.76])
      place('stucco', new THREE.BoxGeometry(ww + 0.3, 0.12, 0.22), trs(0, wy - wh / 2 - 0.1, 0.12), [0.82, 0.79, 0.71])
      const arch = new THREE.CircleGeometry(ww / 2, 12, 0, Math.PI)
      place('glass', arch, trs(0, wy + wh / 2, 0.08), [0.08, 0.11, 0.14])
    }
  }
}

function buildBarn(ctx: Ctx): void {
  const b = ctx.b
  const w = b.w
  const d = b.d
  const wallBase = 0.45
  const roofH = Math.max(1.9, (b.h - wallBase) * 0.44)
  const wallH = b.h - wallBase - roofH
  const wallTop = wallBase + wallH
  const tint = b.variant === 0 ? [0.72, 0.65, 0.56] as Rgb3 : [0.8, 0.72, 0.6] as Rgb3
  const roofColor: Rgb3 = b.variant === 0 ? [1.0, 0.84, 0.72] : [0.7, 0.68, 0.52]
  // stone foundation + plank walls
  ctx.box('stone', w + 0.3, 1.5, d + 0.3, 0, -0.32, 0, [0.78, 0.75, 0.68])
  ctx.box('planks', w, wallH, d, 0, wallBase + wallH / 2, 0, tint)
  // vertical timber posts on walls
  for (const sx of [-1, 0, 1]) {
    for (const sz of [-1, 1]) {
      ctx.box('planks', 0.26, wallH, 0.22, sx * w * 0.42, wallBase + wallH / 2, sz * (d / 2 + 0.02), WOOD_DARK)
    }
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      ctx.box('planks', 0.24, wallH, 0.24, sx * (w / 2 + 0.02), wallBase + wallH / 2, sz * d * 0.42, WOOD_DARK)
    }
  }
  // horizontal belt
  ctx.box('planks', w + 0.12, 0.2, d + 0.12, 0, wallBase + 0.15, 0, WOOD_DARK)
  addGableRoof(ctx, {
    len: w,
    span: d,
    wallTop,
    rise: roofH,
    roofKey: b.variant === 0 ? 'metal' : 'thatch',
    roofColor,
    gableKey: 'planks',
    gableColor: tint,
    overhang: 0.55,
    overhangEnd: 0.45,
    du: 0.35,
    dv: 0.35,
  })
  // big double doors on +x gable end
  const doorFace = trs(w / 2, 0, 0, 0, Math.PI / 2, 0)
  const doorW = 1.65
  const doorH = Math.min(3.5, wallH * 0.86)
  const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
    ctx.add(key, geo, doorFace.clone().multiply(local), color, true)
  }
  for (const sz of [-1, 1]) {
    place('planks', new THREE.BoxGeometry(doorW, doorH, 0.12), trs(sz * (doorW / 2 + 0.05), wallBase + doorH / 2 + 0.05, 0.05), [0.44, 0.35, 0.26])
    // diagonal brace
    place('planks', new THREE.BoxGeometry(0.14, doorH * 1.05, 0.08), trs(sz * (doorW / 2 + 0.05), wallBase + doorH / 2 + 0.05, 0.12, 0, 0, sz * 0.42), [0.34, 0.27, 0.2])
    place('planks', new THREE.BoxGeometry(doorW * 1.1, 0.14, 0.08), trs(sz * (doorW / 2 + 0.05), wallBase + doorH * 0.78, 0.12), [0.34, 0.27, 0.2])
    place('planks', new THREE.BoxGeometry(doorW * 1.1, 0.14, 0.08), trs(sz * (doorW / 2 + 0.05), wallBase + doorH * 0.25, 0.12), [0.34, 0.27, 0.2])
  }
  // door frame posts
  place('planks', new THREE.BoxGeometry(0.24, doorH + 0.4, 0.26), trs(-doorW - 0.15, wallBase + doorH / 2 + 0.12, 0.1), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.24, doorH + 0.4, 0.26), trs(doorW + 0.15, wallBase + doorH / 2 + 0.12, 0.1), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(doorW * 2 + 0.6, 0.24, 0.28), trs(0, wallBase + doorH + 0.3, 0.1), WOOD_DARK)
  // hayloft opening above
  const loftY = wallTop + roofH * 0.38
  place('glass', new THREE.BoxGeometry(1.3, 1.15, 0.1), trs(0, loftY, 0.06), [0.07, 0.06, 0.05])
  place('planks', new THREE.BoxGeometry(1.6, 0.16, 0.16), trs(0, loftY + 0.64, 0.12), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.16, 1.35, 0.16), trs(-0.72, loftY, 0.12), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.16, 1.35, 0.16), trs(0.72, loftY, 0.12), WOOD_DARK)
  // hoist beam protruding above loft
  place('planks', new THREE.BoxGeometry(0.18, 0.2, 1.3), trs(0, loftY + 1.15, 0.6), WOOD_DARK)
  place('metal', new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), trs(0, loftY + 0.8, 1.15), [0.2, 0.2, 0.2])
  // small side slit windows
  for (const sx of [-1, 1]) {
    for (const sz of [-0.24, 0.24]) {
      const fm = trs(sx * (w / 2 + 0.02), 0, sz * d, 0, sx * (Math.PI / 2), 0)
      ctx.add('glass', new THREE.BoxGeometry(0.55, 0.7, 0.08), fm.clone().multiply(trs(0, wallBase + wallH * 0.62, 0.04)), [0.08, 0.09, 0.1])
      ctx.add('planks', new THREE.BoxGeometry(0.75, 0.1, 0.12), fm.clone().multiply(trs(0, wallBase + wallH * 0.62 + 0.4, 0.08)), WOOD_DARK)
      ctx.add('planks', new THREE.BoxGeometry(0.75, 0.1, 0.12), fm.clone().multiply(trs(0, wallBase + wallH * 0.62 - 0.4, 0.08)), WOOD_DARK)
    }
  }
  // back gable air vent
  ctx.add('glass', new THREE.BoxGeometry(0.9, 0.9, 0.08), trs(-w / 2 - 0.02, wallTop + roofH * 0.32, 0, 0, -Math.PI / 2, 0), [0.07, 0.07, 0.06])
}

function buildShed(ctx: Ctx): void {
  const b = ctx.b
  const w = b.w
  const d = b.d
  const wallH = b.h * 0.6
  const tint: Rgb3 = b.variant === 0 ? [0.66, 0.58, 0.48] : [0.7, 0.62, 0.5]
  ctx.box('stone', w + 0.25, 1.3, d + 0.25, 0, -0.28, 0, [0.76, 0.73, 0.66])
  ctx.box('planks', w, wallH, d, 0, 0.42 + wallH / 2, 0, tint)
  // corner posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      ctx.box('planks', 0.18, wallH + 0.05, 0.18, sx * (w / 2 - 0.02), 0.42 + wallH / 2, sz * (d / 2 - 0.02), WOOD_DARK)
    }
  }
  // mono-pitch roof slab: high at +z, low at -z
  const topY = 0.42 + wallH
  const roofLen = Math.hypot(d + 0.8, 0.75)
  const pitch = Math.atan2(0.75, d + 0.8)
  const slab = new THREE.BoxGeometry(w + 0.6, 0.14, roofLen)
  const slot = b.variant === 0 ? 0.38 : 0.42
  uvSlab(slab, slot, slot)
  ctx.add(
    b.variant === 0 ? 'metal' : 'thatch',
    slab,
    trs(0, topY + 0.28, 0, pitch, 0, 0),
    b.variant === 0 ? [0.62, 0.55, 0.48] : [0.72, 0.66, 0.48],
    false,
  )
  // front opening / door
  const fm = trs(0, 0, d / 2)
  const place = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
    ctx.add(key, geo, fm.clone().multiply(local), color, true)
  }
  place('glass', new THREE.BoxGeometry(w * 0.48, wallH * 0.72, 0.08), trs(0, 0.42 + wallH * 0.38, 0.03), [0.07, 0.06, 0.05])
  place('planks', new THREE.BoxGeometry(w * 0.48 + 0.28, 0.16, 0.14), trs(0, 0.42 + wallH * 0.74 + 0.08, 0.08), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.16, wallH * 0.78, 0.14), trs(-w * 0.24 - 0.08, 0.42 + wallH * 0.4, 0.08), WOOD_DARK)
  place('planks', new THREE.BoxGeometry(0.16, wallH * 0.78, 0.14), trs(w * 0.24 + 0.08, 0.42 + wallH * 0.4, 0.08), WOOD_DARK)
  // stacked hay bales / crates peeking in doorway
  ctx.box('thatch', w * 0.34, 0.5, 0.7, 0.2, 0.42 + 0.25, d * 0.18, [0.9, 0.82, 0.58])
  // side vent
  for (const sx of [-1, 1]) {
    ctx.add('glass', new THREE.BoxGeometry(0.5, 0.45, 0.06), trs(sx * (w / 2 + 0.02), 0.42 + wallH * 0.62, 0, 0, (sx * Math.PI) / 2, 0), [0.07, 0.07, 0.06])
  }
}

function buildRuin(ctx: Ctx): void {
  const b = ctx.b
  const w = b.w
  const d = b.d
  const h = b.h
  const t = 0.55
  const stoneA: Rgb3 = b.variant === 0 ? [0.76, 0.71, 0.62] : [0.7, 0.66, 0.58]
  const stoneB: Rgb3 = [stoneA[0] * 0.78, stoneA[1] * 0.78, stoneA[2] * 0.78]
  const char: Rgb3 = [0.28, 0.24, 0.2]
  const rng = mulberry32(0x7710 + b.variant * 97)
  ctx.box('stone', w, 0.9, d, 0, -0.2, 0, [0.72, 0.69, 0.62])
  // perimeter wall pieces (stepped broken tops)
  const wall = (x: number, z: number, ww: number, dd: number, hh: number, col: Rgb3, yaw = 0) => {
    if (hh < 0.35) return
    ctx.box('stone', ww, hh, dd, x, 0.25 + hh / 2, z, col, 0, yaw, 0)
    // jagged cap blocks
    const along = ww > dd ? ww : dd
    const n = Math.max(1, Math.floor(along / 1.1))
    for (let i = 0; i < n; i++) {
      if (rng() < 0.55) {
        const f = (i + 0.5) / n - 0.5
        const bh = 0.25 + rng() * 0.5
        const bx = ww > dd ? x + f * ww * 0.92 : x
        const bz = ww > dd ? z : z + f * dd * 0.92
        ctx.box('stone', ww > dd ? (ww / n) * 0.7 : dd, bh, ww > dd ? dd : (dd / n) * 0.7, bx, 0.25 + hh + bh / 2, bz, stoneB)
      }
    }
  }
  // front (+z)
  if (b.variant === 0) {
    wall(-w * 0.31, d / 2 - t / 2, w * 0.38, t, h * 0.86, stoneA)
    wall(w * 0.35, d / 2 - t / 2, w * 0.26, t, h * 0.48, stoneB)
    wall(w * 0.18, d / 2 - t / 2, w * 0.12, t, h * 0.24, stoneA)
    // back (-z)
    wall(-w * 0.14, -d / 2 + t / 2, w * 0.68, t, h * 0.72, stoneB)
    wall(w * 0.36, -d / 2 + t / 2, w * 0.22, t, h * 0.32, stoneA)
    // sides
    wall(-w / 2 + t / 2, -d * 0.18, t, d * 0.62, h * 0.92, stoneA)
    wall(w / 2 - t / 2, d * 0.24, t, d * 0.46, h * 0.44, stoneB)
    wall(w / 2 - t / 2, -d * 0.32, t, d * 0.3, h * 0.3, stoneA)
  } else {
    wall(-w * 0.1, d / 2 - t / 2, w * 0.72, t, h * 0.5, stoneA)
    wall(w * 0.38, d / 2 - t / 2, w * 0.2, t, h * 0.82, stoneB)
    wall(-w * 0.14, -d / 2 + t / 2, w * 0.62, t, h * 0.86, stoneB)
    wall(-w / 2 + t / 2, 0, t, d * 0.34, h * 0.36, stoneA)
    wall(w / 2 - t / 2, d * 0.2, t, d * 0.52, h * 0.9, stoneA)
    wall(-w / 2 + t / 2, -d * 0.32, t, d * 0.42, h * 0.68, stoneB)
  }
  // broken charred roof beams
  const beamCount = 3
  for (let i = 0; i < beamCount; i++) {
    const len = Math.min(d * 0.8, 5.2) * (0.75 + rng() * 0.35)
    const bx = -w * 0.28 + i * w * 0.27 + (rng() - 0.5) * 0.5
    const by = h * (0.42 + rng() * 0.22)
    const bz = (rng() - 0.5) * d * 0.2
    ctx.box('planks', 0.22, 0.24, len, bx, by, bz, char, 0.45 + rng() * 0.45, rng() * 0.5, (rng() - 0.5) * 0.4)
  }
  // rubble piles inside footprint
  for (let i = 0; i < 16; i++) {
    const rw = 0.35 + rng() * 0.75
    const rh = 0.22 + rng() * 0.4
    const rd = 0.35 + rng() * 0.7
    const rx = (rng() - 0.5) * (w - 1.4)
    const rz = (rng() - 0.5) * (d - 1.2)
    ctx.box(
      'stone',
      rw,
      rh,
      rd,
      rx,
      0.25 + rh / 2 + rng() * 0.25,
      rz,
      rng() < 0.5 ? stoneA : stoneB,
      (rng() - 0.5) * 0.6,
      rng() * 3.14,
      (rng() - 0.5) * 0.6,
    )
  }
  // charred window frame remains
  const fy = h * 0.5
  ctx.box('planks', 1.1, 0.12, 0.12, -w * 0.14, fy + 0.7, -d / 2 + 0.12, char)
  ctx.box('planks', 0.12, 1.4, 0.12, -w * 0.14 - 0.55, fy, -d / 2 + 0.12, char)
  ctx.box('planks', 0.12, 1.4, 0.12, -w * 0.14 + 0.55, fy, -d / 2 + 0.12, char)
}

function buildWindmill(ctx: Ctx, sharedSlots: Record<string, BatchSlot>, animatedRoot: THREE.Group): void {
  const b = ctx.b
  const stone: Rgb3 = [0.82, 0.79, 0.71]
  const wood: Rgb3 = [0.7, 0.62, 0.5]
  ctx.box('stone', 7.4, 1.6, 7.4, 0, -0.3, 0, [0.76, 0.73, 0.66])
  // tapered octagonal tower: stone base then timber upper
  ctx.cyl('stone', 2.85, 3.35, 4.6, 8, 0, 0.45 + 2.3, 0, stone)
  ctx.cyl('planks', 2.25, 2.85, 6.8, 8, 0, 0.45 + 4.6 + 3.4, 0, wood)
  // bands
  ctx.cyl('stone', 2.97, 2.97, 0.3, 8, 0, 0.45 + 4.6, 0, [0.7, 0.67, 0.6])
  ctx.cyl('metal', 2.34, 2.34, 0.26, 8, 0, 0.45 + 4.6 + 6.7, 0, [0.32, 0.3, 0.27])
  // cap
  ctx.cyl('metal', 1.5, 2.5, 1.35, 8, 0, 12.25 + 0.45, 0, [0.42, 0.36, 0.3])
  ctx.cone('metal', 1.75, 1.25, 8, 0, 13.55 + 0.35, 0, [0.38, 0.33, 0.28])
  // door at base (+z)
  const fm = trs(0, 0, 3.14)
  addDoor(ctx, fm, 0, 0.42, [0.36, 0.27, 0.2], { w: 1.2, h: 2.1 })
  // small windows facing out
  for (let i = 0; i < 2; i++) {
    const yaw = i === 0 ? 0 : Math.PI / 2
    const fmw = trs(0, 0, 0, 0, yaw, 0).multiply(trs(0, 0, 2.38 - i * 0.38))
    ctx.add('glass', new THREE.BoxGeometry(0.6, 0.8, 0.08), fmw.clone().multiply(trs(0, 8.2, 0.02)), [0.08, 0.1, 0.12])
    ctx.add('planks', new THREE.BoxGeometry(0.8, 0.1, 0.12), fmw.clone().multiply(trs(0, 8.65, 0.06)), WOOD_DARK)
    ctx.add('planks', new THREE.BoxGeometry(0.8, 0.1, 0.12), fmw.clone().multiply(trs(0, 7.75, 0.06)), WOOD_DARK)
    ctx.add('planks', new THREE.BoxGeometry(0.1, 0.95, 0.12), fmw.clone().multiply(trs(-0.35, 8.2, 0.06)), WOOD_DARK)
    ctx.add('planks', new THREE.BoxGeometry(0.1, 0.95, 0.12), fmw.clone().multiply(trs(0.35, 8.2, 0.06)), WOOD_DARK)
  }
  // rotating sail assembly
  const hubY = 11.7
  const hubZ = 3.15
  const anchor = new THREE.Group()
  anchor.name = 'windmill-anchor'
  const by = terrainHeightAt(b.x, b.z)
  anchor.position.set(b.x, by, b.z)
  // face the sails toward the western approach so the blades read broadside from the village and road
  anchor.rotation.y = b.yaw - Math.PI / 2
  const rotor = new THREE.Group()
  rotor.name = 'windmill-rotor'
  rotor.position.set(0, hubY, hubZ)
  const rotorBatch = new GeometryBatch(sharedSlots)
  // hub cylinder axis along Z
  const hub = new THREE.CylinderGeometry(0.42, 0.46, 0.95, 12)
  rotorBatch.add('metal', hub, trs(0, 0, 0.12, Math.PI / 2, 0, 0), [0.36, 0.3, 0.24])
  const nose = new THREE.ConeGeometry(0.34, 0.5, 10)
  rotorBatch.add('metal', nose, trs(0, 0, 0.82, Math.PI / 2, 0, 0), [0.32, 0.28, 0.22])
  for (let k = 0; k < 4; k++) {
    const sailM = new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2 + 0.12)
    const part = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
      rotorBatch.add(key, geo, sailM.clone().multiply(local), color, true)
    }
    // main spar along +X
    part('planks', new THREE.BoxGeometry(5.0, 0.18, 0.15), trs(2.65, 0, 0.05), [0.38, 0.3, 0.22])
    // lattice: parallel rail and ribs
    part('planks', new THREE.BoxGeometry(3.75, 0.11, 0.11), trs(3.0, 1.2, 0.05), [0.4, 0.32, 0.24])
    for (let r = 0; r < 6; r++) {
      const rx = 1.15 + r * 0.74
      part('planks', new THREE.BoxGeometry(0.1, 1.26, 0.1), trs(rx, 0.6, 0.05), [0.4, 0.32, 0.24])
    }
    // canvas / sail cloth
    part('planks', new THREE.BoxGeometry(3.55, 1.06, 0.04), trs(3.0, 0.61, 0.09), [0.9, 0.84, 0.72])
  }
  const rotorMeshes = rotorBatch.build('windmill-rotor', true, true)
  for (const m of rotorMeshes) rotor.add(m)
  anchor.add(rotor)
  animatedRoot.add(anchor)
  animatedRoot.userData.rotor = rotor
}

/* ------------------------------------------------------------------ *
 * Village decorations (non-colliding, low, tucked against walls)
 * ------------------------------------------------------------------ */

function decorClear(x: number, z: number, margin = 1.2): boolean {
  if (Math.abs(x) > 480 || Math.abs(z) > 480) return false
  if (terrainHeightAt(x, z) < WATER_LEVEL + 1) return false
  const r = nearestRoad(x, z)
  if (r.d < r.road.width / 2 + margin) return false
  for (const b of BUILDINGS) {
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    const wx = x - b.x
    const wz = z - b.z
    const lx = wx * c - wz * s
    const lz = wx * s + wz * c
    if (Math.abs(lx) < b.w / 2 + 0.9 && Math.abs(lz) < b.d / 2 + 0.9) return false
  }
  return true
}

function addWell(batch: GeometryBatch, x: number, z: number, yaw: number): void {
  const y = terrainHeightAt(x, z)
  const m = trs(x, y, z, 0, yaw, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => batch.add(key, geo, m.clone().multiply(local), color)
  add('stone', new THREE.CylinderGeometry(0.82, 0.92, 0.95, 12), trs(0, 0.42, 0), [0.78, 0.75, 0.68])
  add('glass', new THREE.CylinderGeometry(0.58, 0.58, 0.06, 12), trs(0, 0.86, 0), [0.06, 0.08, 0.09])
  add('stone', new THREE.CylinderGeometry(0.96, 0.96, 0.14, 12), trs(0, 0.9, 0), [0.84, 0.8, 0.72])
  // roof posts & beam
  for (const sx of [-1, 1]) add('planks', new THREE.BoxGeometry(0.14, 2.1, 0.14), trs(sx * 0.86, 1.15, 0), WOOD_DARK)
  add('planks', new THREE.CylinderGeometry(0.07, 0.07, 1.9, 6), trs(0, 1.7, 0, 0, 0, Math.PI / 2), WOOD_DARK)
  add('planks', new THREE.BoxGeometry(0.03, 1.1, 0.03), trs(0.12, 1.15, 0), [0.5, 0.42, 0.3])
  add('planks', new THREE.CylinderGeometry(0.14, 0.11, 0.26, 8), trs(0.12, 0.72, 0), [0.45, 0.36, 0.26])
  // little gable roof
  add('tiles', new THREE.BoxGeometry(2.2, 0.1, 0.95), trs(0, 2.32, 0.4, 0.62, 0, 0), [0.72, 0.6, 0.5])
  add('tiles', new THREE.BoxGeometry(2.2, 0.1, 0.95), trs(0, 2.32, -0.4, -0.62, 0, 0), [0.72, 0.6, 0.5])
  add('planks', new THREE.BoxGeometry(2.25, 0.13, 0.13), trs(0, 2.6, 0), WOOD_DARK)
}

function addCart(batch: GeometryBatch, x: number, z: number, yaw: number): void {
  const y = terrainHeightAt(x, z)
  const m = trs(x, y, z, 0, yaw, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => batch.add(key, geo, m.clone().multiply(local), color)
  add('planks', new THREE.BoxGeometry(1.55, 0.16, 2.5), trs(0, 0.8, 0), [0.52, 0.42, 0.3])
  for (const sx of [-1, 1]) {
    add('planks', new THREE.BoxGeometry(0.08, 0.48, 2.4), trs(sx * 0.78, 1.1, 0), [0.46, 0.37, 0.27])
    const wheel = new THREE.CylinderGeometry(0.58, 0.58, 0.1, 12)
    add('planks', wheel, trs(sx * 0.9, 0.56, -0.35, 0, 0, Math.PI / 2), [0.4, 0.31, 0.22])
    add('metal', new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), trs(sx * 0.92, 0.56, -0.35, 0, 0, Math.PI / 2), [0.22, 0.2, 0.18])
    // shafts
    add('planks', new THREE.BoxGeometry(0.08, 0.08, 1.9), trs(sx * 0.56, 0.72, 1.9, 0.14, 0, 0), [0.46, 0.37, 0.27])
  }
  add('thatch', new THREE.BoxGeometry(1.2, 0.45, 1.5), trs(0.05, 1.14, -0.2), [0.86, 0.78, 0.54])
}

function addBarrel(batch: GeometryBatch, x: number, z: number, s = 1): void {
  const y = terrainHeightAt(x, z)
  const m = trs(x, y, z, 0, x * 1.3 + z, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => batch.add(key, geo, m.clone().multiply(local), color)
  add('planks', new THREE.CylinderGeometry(0.3 * s, 0.26 * s, 0.86 * s, 10), trs(0, 0.43 * s, 0), [0.48, 0.37, 0.26])
  for (const yy of [0.2, 0.66]) add('metal', new THREE.CylinderGeometry(0.315 * s, 0.3 * s, 0.07 * s, 10), trs(0, yy * s, 0), [0.26, 0.24, 0.22])
}

function addCrate(batch: GeometryBatch, x: number, z: number, s: number, yaw: number, stack = false): void {
  const y = terrainHeightAt(x, z)
  const m = trs(x, y, z, 0, yaw, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => batch.add(key, geo, m.clone().multiply(local), color)
  add('planks', new THREE.BoxGeometry(s, s * 0.8, s), trs(0, s * 0.4, 0), [0.66, 0.56, 0.42])
  add('planks', new THREE.BoxGeometry(s * 1.02, 0.07, s * 1.02), trs(0, s * 0.78, 0), WOOD_DARK)
  if (stack) add('planks', new THREE.BoxGeometry(s * 0.85, s * 0.7, s * 0.85), trs(s * 0.08, s * 1.15, -s * 0.05, 0, 0.3, 0), [0.62, 0.52, 0.4])
}

function addFence(ctx: Ctx, x: number, z: number, len: number, yaw: number): void {
  // in building local coordinates; runs along local X
  const m = trs(x, 0, z, 0, yaw, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => ctx.add(key, geo, m.clone().multiply(local), color)
  const posts = Math.max(2, Math.round(len / 1.2) + 1)
  for (let i = 0; i < posts; i++) {
    const px = -len / 2 + (len * i) / (posts - 1)
    add('planks', new THREE.BoxGeometry(0.12, 1.0, 0.12), trs(px, 0.5, 0), [0.5, 0.42, 0.32])
  }
  add('planks', new THREE.BoxGeometry(len + 0.15, 0.08, 0.07), trs(0, 0.78, 0), [0.54, 0.45, 0.34])
  add('planks', new THREE.BoxGeometry(len + 0.15, 0.08, 0.07), trs(0, 0.42, 0), [0.54, 0.45, 0.34])
}

function addBench(batch: GeometryBatch, x: number, z: number, yaw: number): void {
  const y = terrainHeightAt(x, z)
  const m = trs(x, y, z, 0, yaw, 0)
  const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => batch.add(key, geo, m.clone().multiply(local), color)
  add('planks', new THREE.BoxGeometry(1.7, 0.08, 0.42), trs(0, 0.46, 0), [0.56, 0.46, 0.34])
  for (const sx of [-1, 1]) add('planks', new THREE.BoxGeometry(0.1, 0.46, 0.36), trs(sx * 0.68, 0.23, 0), WOOD_DARK)
}

export function buildBuildings(tex: WorldTextures): BuildingsSystem {
  const group = new THREE.Group()
  group.name = 'buildings'

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    stucco: new THREE.MeshStandardMaterial({ name: 'bld-stucco', map: tex.buildings.stucco, vertexColors: true, roughness: 0.94, metalness: 0 }),
    logs: new THREE.MeshStandardMaterial({ name: 'bld-logs', map: tex.buildings.logs, vertexColors: true, roughness: 0.95, metalness: 0 }),
    planks: new THREE.MeshStandardMaterial({ name: 'bld-planks', map: tex.buildings.planks, vertexColors: true, roughness: 0.92, metalness: 0 }),
    tiles: new THREE.MeshStandardMaterial({ name: 'bld-tiles', map: tex.buildings.tiles, vertexColors: true, roughness: 0.86, metalness: 0 }),
    stone: new THREE.MeshStandardMaterial({ name: 'bld-stone', map: tex.buildings.stone, vertexColors: true, roughness: 0.93, metalness: 0 }),
    thatch: new THREE.MeshStandardMaterial({ name: 'bld-thatch', map: tex.buildings.thatch, vertexColors: true, roughness: 0.98, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ name: 'bld-metal', map: tex.buildings.metal, vertexColors: true, roughness: 0.62, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ name: 'bld-glass', color: 0xffffff, vertexColors: true, roughness: 0.16, metalness: 0.55 }),
  }
  const slots: Record<string, BatchSlot> = {
    stucco: { material: mats.stucco, du: 0.42, dv: 0.42 },
    logs: { material: mats.logs, du: 0.42, dv: 0.42 },
    planks: { material: mats.planks, du: 0.9, dv: 0.42 },
    tiles: { material: mats.tiles, du: 0.3, dv: 0.36 },
    stone: { material: mats.stone, du: 0.45, dv: 0.45 },
    thatch: { material: mats.thatch, du: 0.55, dv: 0.55 },
    metal: { material: mats.metal, du: 0.38, dv: 0.38 },
    glass: { material: mats.glass, du: 1, dv: 1 },
  }

  const batch = new GeometryBatch(slots)
  const animatedRoot = new THREE.Group()
  animatedRoot.name = 'buildings-dynamic'

  for (const b of BUILDINGS) {
    const ctx = new Ctx(batch, b)
    switch (b.kind) {
      case 'house':
        buildHouse(ctx, false)
        // garden fences tucked beside walls
        if (b.id % 2 === 1) addFence(ctx, 0, b.d / 2 + 0.55, Math.min(b.w * 0.55, 4.4), 0)
        if (b.id % 3 === 0) addFence(ctx, b.w / 2 + 0.55, 0, Math.min(b.d * 0.5, 4.0), Math.PI / 2)
        break
      case 'farmhouse':
        buildHouse(ctx, true)
        addFence(ctx, -b.w / 2 - 0.55, 0, Math.min(b.d * 0.55, 4.2), Math.PI / 2)
        break
      case 'church':
        buildChurch(ctx)
        break
      case 'barn':
        buildBarn(ctx)
        break
      case 'shed':
        buildShed(ctx)
        break
      case 'ruin':
        buildRuin(ctx)
        break
      case 'windmill':
        buildWindmill(ctx, slots, animatedRoot)
        break
    }
  }

  // free-standing village decorations
  addWell(batch, -326, -72, 0.3)
  addWell(batch, -282, -112, 1.2)
  addWell(batch, -356, -128, 2.1)
  addCart(batch, -222, -192, 0.9)
  addCart(batch, 118, -228, 2.4)
  addCart(batch, 88, 244, -0.6)
  const barrelSpots: Array<[number, number]> = [
    [-224, -180],
    [-218, -184],
    [-212, -188],
    [-322, -60],
    [-326, -56],
    [-252, -122],
    [-248, -126],
    [-362, -140],
    [121, -224],
    [125, -220],
  ]
  for (const [x, z] of barrelSpots) {
    if (decorClear(x, z, 0.8)) addBarrel(batch, x, z, 0.9 + ((x * 7 + z * 3) % 1 + 1) % 1 * 0.25)
  }
  const crateSpots: Array<[number, number, number]> = [
    [-214, -196, 0.8],
    [-209, -200, 0.65],
    [-216, -200, 0.6],
    [-330, -48, 0.7],
    [-327, -44, 0.55],
    [102, -230, 0.75],
    [108, -234, 0.6],
    [122, -222, 0.7],
    [-250, -124, 0.65],
  ]
  for (const [x, z, s] of crateSpots) {
    if (decorClear(x, z, 0.8)) addCrate(batch, x, z, s, x * 0.7 + z * 0.3, Math.abs(x) % 2 < 1)
  }
  if (decorClear(-292, -128, 1)) addBench(batch, -292, -128, 0.8)
  if (decorClear(-288, -140, 1)) addBench(batch, -288, -140, 2.4)

  const meshes = batch.build('buildings', true, true)
  for (const m of meshes) group.add(m)
  group.add(animatedRoot)

  const rotor = animatedRoot.userData.rotor as THREE.Group | undefined

  return {
    group,
    update(time) {
      if (rotor) rotor.rotation.z = -time * 0.42
    },
    dispose() {
      const geos = new Set<THREE.BufferGeometry>()
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) geos.add(obj.geometry)
      })
      for (const g of geos) g.dispose()
      for (const child of [...group.children]) group.remove(child)
      for (const k of Object.keys(mats)) mats[k].dispose()
    },
  }
}
