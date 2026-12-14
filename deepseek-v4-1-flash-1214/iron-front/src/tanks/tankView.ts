import * as THREE from 'three'
import { clamp } from '../config.ts'
import type { Quality } from '../config.ts'
import type { TankView } from '../contracts.ts'
import type { ShellType, TankSpec } from '../data/tanks.ts'
import type { TankState } from '../types.ts'
import { groundNormalAt } from '../world/heightfield.ts'
import {
  buildAntennaGeometry,
  buildDriveWheelGeometry,
  buildIdlerGeometry,
  buildTrackLinkGeometry,
  buildWheelGeometry,
} from './parts.ts'
import { buildTankModelGeometry } from './models.ts'
import type { TankModelGeometry } from './models.ts'
import {
  makeCharredTexture,
  makeDecalTexture,
  makePaintTextures,
  makeTrackTexture,
  makeWheelTexture,
} from './textures.ts'

/* ------------------------------------------------------------------ *
 * Shared unit geometries (per detail level) & charred texture
 * ------------------------------------------------------------------ */

interface UnitGeos {
  wheel: THREE.BufferGeometry
  drive: THREE.BufferGeometry
  idler: THREE.BufferGeometry
  link: THREE.BufferGeometry
  antenna: THREE.BufferGeometry
}

const unitCache = new Map<number, UnitGeos>()

function getUnitGeos(quality: Quality): UnitGeos {
  const level = quality <= 0 ? 0 : quality === 1 ? 1 : 2
  let u = unitCache.get(level)
  if (!u) {
    const segs = level === 0 ? 12 : level === 1 ? 16 : 18
    u = {
      wheel: buildWheelGeometry(segs),
      drive: buildDriveWheelGeometry(segs),
      idler: buildIdlerGeometry(segs),
      link: buildTrackLinkGeometry(),
      antenna: buildAntennaGeometry(),
    }
    unitCache.set(level, u)
  }
  return u
}

let charredTexture: THREE.CanvasTexture | null | undefined
function getCharredTexture(): THREE.CanvasTexture | null {
  if (charredTexture === undefined) charredTexture = makeCharredTexture()
  return charredTexture
}

/* ------------------------------------------------------------------ *
 * Per-variant cached textures / materials / merged geometries
 * ------------------------------------------------------------------ */

interface TankMaterials {
  paint: THREE.MeshStandardMaterial
  wheel: THREE.MeshStandardMaterial
  track: THREE.MeshStandardMaterial
  decal: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  burnedPaint: THREE.MeshStandardMaterial
  burnedWheel: THREE.MeshStandardMaterial
  burnedTrack: THREE.MeshStandardMaterial
}

interface TankAssets {
  key: string
  refs: number
  geo: TankModelGeometry
  units: UnitGeos
  mats: TankMaterials
  textures: THREE.Texture[]
  materials: THREE.Material[]
  geometries: THREE.BufferGeometry[]
}

const assetCache = new Map<string, TankAssets>()

function buildMaterials(spec: TankSpec, quality: Quality, decalNumber: string): {
  mats: TankMaterials
  textures: THREE.Texture[]
  materials: THREE.Material[]
} {
  const textures: THREE.Texture[] = []
  const materials: THREE.Material[] = []
  const paintTex = makePaintTextures(spec.livery, spec.id, quality)
  const wheelTex = makeWheelTexture(spec.livery, spec.id)
  const trackTex = makeTrackTexture(spec.livery, spec.id)
  const decalTex = makeDecalTexture(spec, decalNumber, quality)
  const charred = getCharredTexture()
  for (const t of [paintTex.map, paintTex.surface, wheelTex, trackTex, decalTex]) {
    if (t) textures.push(t)
  }
  const trackMat = (m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    materials.push(m)
    return m
  }

  const paintParams: THREE.MeshStandardMaterialParameters = {
    color: paintTex.map ? 0xffffff : spec.livery.base,
    vertexColors: true,
    roughness: paintTex.surface ? 1 : 0.74,
    metalness: paintTex.surface ? 1 : 0.3,
  }
  if (paintTex.map) paintParams.map = paintTex.map
  if (paintTex.surface) {
    paintParams.roughnessMap = paintTex.surface
    paintParams.metalnessMap = paintTex.surface
    paintParams.bumpMap = paintTex.surface
    paintParams.bumpScale = 0.018
  }
  const paint = trackMat(new THREE.MeshStandardMaterial(paintParams))
  const wheelParams: THREE.MeshStandardMaterialParameters = {
    color: wheelTex ? 0xffffff : spec.livery.base,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.24,
  }
  if (wheelTex) wheelParams.map = wheelTex
  const wheel = trackMat(new THREE.MeshStandardMaterial(wheelParams))
  const trackParams: THREE.MeshStandardMaterialParameters = {
    color: trackTex ? 0xffffff : spec.livery.track,
    vertexColors: true,
    roughness: 0.6,
    metalness: 0.55,
  }
  if (trackTex) trackParams.map = trackTex
  const track = trackMat(new THREE.MeshStandardMaterial(trackParams))
  const decalParams: THREE.MeshStandardMaterialParameters = {
    color: decalTex ? 0xffffff : spec.livery.markingColor,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  }
  if (decalTex) decalParams.map = decalTex
  const decal = trackMat(new THREE.MeshStandardMaterial(decalParams))
  const steel = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.68,
    }),
  )
  const burnedBase = (color: number, fallback: number, roughness: number, metalness: number): THREE.MeshStandardMaterial => {
    const params: THREE.MeshStandardMaterialParameters = {
      color: charred ? color : fallback,
      vertexColors: true,
      roughness,
      metalness,
    }
    if (charred) params.map = charred
    return trackMat(new THREE.MeshStandardMaterial(params))
  }
  const burnedPaint = burnedBase(0xcfc6bc, 0x2f2b27, 0.95, 0.12)
  const burnedWheel = burnedBase(0xb8b0a6, 0x262320, 0.92, 0.18)
  const burnedTrack = burnedBase(0x9c958c, 0x1f1c19, 0.86, 0.34)
  return {
    mats: { paint, wheel, track, decal, steel, burnedPaint, burnedWheel, burnedTrack },
    textures,
    materials,
  }
}

function acquireAssets(spec: TankSpec, quality: Quality): TankAssets {
  const key = `${spec.id}|${quality}`
  const existing = assetCache.get(key)
  if (existing) {
    existing.refs++
    return existing
  }
  const geo = buildTankModelGeometry(spec.id)
  const units = getUnitGeos(quality)
  const { mats, textures, materials } = buildMaterials(spec, quality, geo.decalNumber)
  const geometries: THREE.BufferGeometry[] = [geo.hull, geo.gunCradle, geo.barrel]
  if (geo.turret) geometries.push(geo.turret)
  if (geo.hullDecal) geometries.push(geo.hullDecal)
  if (geo.turretDecal) geometries.push(geo.turretDecal)
  const assets: TankAssets = {
    key,
    refs: 1,
    geo,
    units,
    mats,
    textures,
    materials,
    geometries,
  }
  assetCache.set(key, assets)
  return assets
}

function releaseAssets(assets: TankAssets): void {
  assets.refs--
  if (assets.refs > 0) return
  assetCache.delete(assets.key)
  for (const g of assets.geometries) g.dispose()
  for (const t of assets.textures) t.dispose()
  for (const m of assets.materials) m.dispose()
}

/* ------------------------------------------------------------------ *
 * Instance matrix writers (straight into instanceMatrix arrays)
 * ------------------------------------------------------------------ */

function writeWheelMatrix(
  arr: Float32Array,
  idx: number,
  x: number,
  y: number,
  z: number,
  width: number,
  radius: number,
  angle: number,
): void {
  const o = idx * 16
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  arr[o] = width
  arr[o + 1] = 0
  arr[o + 2] = 0
  arr[o + 3] = 0
  arr[o + 4] = 0
  arr[o + 5] = c * radius
  arr[o + 6] = s * radius
  arr[o + 7] = 0
  arr[o + 8] = 0
  arr[o + 9] = -s * radius
  arr[o + 10] = c * radius
  arr[o + 11] = 0
  arr[o + 12] = x
  arr[o + 13] = y
  arr[o + 14] = z
  arr[o + 15] = 1
}

function writeLinkMatrix(
  arr: Float32Array,
  idx: number,
  x: number,
  y: number,
  z: number,
  width: number,
  linkLen: number,
  tz: number,
  ty: number,
): void {
  // local X = width, local Y = outward (in YZ), local Z = along travel (scaled by linkLen)
  const o = idx * 16
  arr[o] = width
  arr[o + 1] = 0
  arr[o + 2] = 0
  arr[o + 3] = 0
  arr[o + 4] = 0
  arr[o + 5] = -tz
  arr[o + 6] = ty
  arr[o + 7] = 0
  arr[o + 8] = 0
  arr[o + 9] = -ty * linkLen
  arr[o + 10] = -tz * linkLen
  arr[o + 11] = 0
  arr[o + 12] = x
  arr[o + 13] = y
  arr[o + 14] = z
  arr[o + 15] = 1
}

function writeTrackSide(
  arr: Float32Array,
  baseIdx: number,
  x: number,
  width: number,
  linkLen: number,
  loop: TankModelGeometry['suspension']['loop'],
  linksPerSide: number,
  dist: number,
): void {
  const N = loop.count
  const L = loop.length
  for (let i = 0; i < linksPerSide; i++) {
    let s = i * linkLen - dist
    s = s % L
    if (s < 0) s += L
    const f = (s / L) * N
    const i0 = Math.floor(f) % N
    const i1 = (i0 + 1) % N
    const fr = f - Math.floor(f)
    const z = loop.z[i0] + (loop.z[i1] - loop.z[i0]) * fr
    const y = loop.y[i0] + (loop.y[i1] - loop.y[i0]) * fr
    let tz = loop.tz[i0] + (loop.tz[i1] - loop.tz[i0]) * fr
    let ty = loop.ty[i0] + (loop.ty[i1] - loop.ty[i0]) * fr
    const tl = Math.hypot(tz, ty) || 1
    tz /= tl
    ty /= tl
    writeLinkMatrix(arr, baseIdx + i, x, y, z, width, linkLen, tz, ty)
  }
}

/* ------------------------------------------------------------------ *
 * createTankView
 * ------------------------------------------------------------------ */

export function createTankView(spec: TankSpec, quality: Quality): TankView {
  const assets = acquireAssets(spec, quality)
  const g = assets.geo
  const mats = assets.mats
  const units = assets.units
  const isTD = g.turret === null
  const pivotZ = spec.hitbox.turretPivotZ
  const muzzleY = spec.hitbox.muzzle.y

  const root = new THREE.Group()
  root.name = `tank:${spec.id}`
  const body = new THREE.Group()
  body.name = 'body'
  root.add(body)

  // ---- hull ----
  const hullMesh = new THREE.Mesh(g.hull, mats.paint)
  hullMesh.name = 'hull'
  hullMesh.castShadow = true
  hullMesh.receiveShadow = true
  body.add(hullMesh)

  let hullDecalMesh: THREE.Mesh | null = null
  if (g.hullDecal) {
    hullDecalMesh = new THREE.Mesh(g.hullDecal, mats.decal)
    hullDecalMesh.name = 'hullDecal'
    hullDecalMesh.renderOrder = 2
    body.add(hullDecalMesh)
  }

  // ---- turret / casemate gun mount ----
  const turretGroup = new THREE.Group()
  turretGroup.name = 'turretPivot'
  if (isTD) turretGroup.position.set(0, 0, g.gunPivotRootZ)
  else turretGroup.position.set(0, 0, pivotZ)
  body.add(turretGroup)

  let turretMesh: THREE.Mesh | null = null
  let turretDecalMesh: THREE.Mesh | null = null
  if (g.turret) {
    turretMesh = new THREE.Mesh(g.turret, mats.paint)
    turretMesh.name = 'turret'
    turretMesh.castShadow = true
    turretMesh.receiveShadow = true
    turretGroup.add(turretMesh)
  }
  if (g.turretDecal) {
    turretDecalMesh = new THREE.Mesh(g.turretDecal, mats.decal)
    turretDecalMesh.name = 'turretDecal'
    turretDecalMesh.renderOrder = 2
    turretGroup.add(turretDecalMesh)
  }

  const gunPitch = new THREE.Group()
  gunPitch.name = 'gunPivot'
  if (isTD) gunPitch.position.set(0, muzzleY, 0)
  else gunPitch.position.set(0, muzzleY, g.gunPivotRootZ - pivotZ)
  turretGroup.add(gunPitch)

  const gunCradleMesh = new THREE.Mesh(g.gunCradle, mats.paint)
  gunCradleMesh.name = 'gunCradle'
  gunCradleMesh.receiveShadow = true
  gunPitch.add(gunCradleMesh)
  const barrelMesh = new THREE.Mesh(g.barrel, mats.paint)
  barrelMesh.name = 'barrel'
  barrelMesh.castShadow = true
  barrelMesh.receiveShadow = true
  gunPitch.add(barrelMesh)

  const muzzleAnchor = new THREE.Object3D()
  muzzleAnchor.name = 'muzzleAnchor'
  muzzleAnchor.position.set(0, 0, g.barrelTipZ)
  barrelMesh.add(muzzleAnchor)

  const turretAnchor = new THREE.Object3D()
  turretAnchor.name = 'turretAnchor'
  if (isTD) {
    turretAnchor.position.set(0, spec.hitbox.turret.cy, pivotZ)
    body.add(turretAnchor)
  } else {
    turretAnchor.position.set(0, spec.hitbox.turret.cy, 0)
    turretGroup.add(turretAnchor)
  }

  // ---- antenna ----
  const antenna = new THREE.Mesh(units.antenna, mats.steel)
  antenna.name = 'antenna'
  antenna.position.set(g.antennaPos[0], g.antennaPos[1], g.antennaPos[2])
  const antennaParent = g.antennaOnTurret && !isTD ? turretGroup : body
  antennaParent.add(antenna)
  const antennaPhase = (spec.id.length * 1.37 + spec.gun.caliber) % 6.28

  // ---- running gear ----
  const susp = g.suspension
  const roadInst = new THREE.InstancedMesh(units.wheel, mats.wheel, susp.road.length)
  roadInst.name = 'roadWheels'
  roadInst.castShadow = true
  roadInst.receiveShadow = true
  const sprockets = susp.drive.filter((p) => p.kind !== 'idler')
  const idlers = susp.drive.filter((p) => p.kind === 'idler')
  const driveInst = new THREE.InstancedMesh(units.drive, mats.wheel, sprockets.length)
  driveInst.name = 'driveWheels'
  driveInst.castShadow = true
  driveInst.receiveShadow = true
  const idlerInst = new THREE.InstancedMesh(units.idler, mats.wheel, idlers.length)
  idlerInst.name = 'idlerWheels'
  idlerInst.castShadow = true
  idlerInst.receiveShadow = true
  const linkCount = 2 * g.linksPerSide
  const trackInst = new THREE.InstancedMesh(units.link, mats.track, linkCount)
  trackInst.name = 'tracks'
  trackInst.castShadow = true
  trackInst.receiveShadow = true
  body.add(roadInst, driveInst, idlerInst, trackInst)

  let distL = 0
  let distR = 0

  const writeWheels = (): void => {
    const arrR = roadInst.instanceMatrix.array as Float32Array
    for (let i = 0; i < susp.road.length; i++) {
      const p = susp.road[i]
      const dist = p.side > 0 ? distL : distR
      writeWheelMatrix(arrR, i, p.x, p.y, p.z, p.w, p.r, dist / p.r)
    }
    roadInst.instanceMatrix.needsUpdate = true
    const arrD = driveInst.instanceMatrix.array as Float32Array
    for (let i = 0; i < sprockets.length; i++) {
      const p = sprockets[i]
      const dist = p.side > 0 ? distL : distR
      writeWheelMatrix(arrD, i, p.x, p.y, p.z, p.w, p.r, dist / p.r)
    }
    driveInst.instanceMatrix.needsUpdate = true
    const arrI = idlerInst.instanceMatrix.array as Float32Array
    for (let i = 0; i < idlers.length; i++) {
      const p = idlers[i]
      const dist = p.side > 0 ? distL : distR
      writeWheelMatrix(arrI, i, p.x, p.y, p.z, p.w, p.r, dist / p.r)
    }
    idlerInst.instanceMatrix.needsUpdate = true
  }
  const writeTracks = (): void => {
    const arr = trackInst.instanceMatrix.array as Float32Array
    writeTrackSide(arr, 0, g.trackX, g.trackWidth, g.linkLength, susp.loop, g.linksPerSide, distL)
    writeTrackSide(arr, g.linksPerSide, -g.trackX, g.trackWidth, g.linkLength, susp.loop, g.linksPerSide, distR)
    trackInst.instanceMatrix.needsUpdate = true
  }
  writeWheels()
  writeTracks()
  roadInst.computeBoundingSphere()
  driveInst.computeBoundingSphere()
  idlerInst.computeBoundingSphere()
  trackInst.computeBoundingSphere()

  // ---- per-instance animation state ----
  let destroyed = false
  let disposed = false
  let firstUpdate = true
  let recoilT = -1
  let recoilDist = 0.3
  let recoilDur = 0.6
  let kick = 0
  let antennaLean = 0

  const smoothN = new THREE.Vector3(0, 1, 0)
  const tF = new THREE.Vector3()
  const tX = new THREE.Vector3()
  const tY = new THREE.Vector3()
  const tM = new THREE.Matrix4()
  const tQ = new THREE.Quaternion()

  const applyDestroyedMaterials = (burning: boolean): void => {
    const pm = burning ? mats.burnedPaint : mats.paint
    const wm = burning ? mats.burnedWheel : mats.wheel
    const tm = burning ? mats.burnedTrack : mats.track
    hullMesh.material = pm
    if (turretMesh) turretMesh.material = pm
    gunCradleMesh.material = pm
    barrelMesh.material = pm
    roadInst.material = wm
    driveInst.material = wm
    idlerInst.material = wm
    trackInst.material = tm
    if (hullDecalMesh) hullDecalMesh.visible = !burning
    if (turretDecalMesh) turretDecalMesh.visible = !burning
    antenna.visible = !burning
  }

  const view: TankView = {
    root,
    update(tank: TankState, dt: number, time: number): void {
      if (disposed) return
      if (!tank.alive && !destroyed) view.setDestroyed(true)
      const step = clamp(dt, 0, 0.1)

      // ---- position + yaw with smoothed terrain normal ----
      const gn = groundNormalAt(tank.x, tank.z)
      if (firstUpdate) {
        smoothN.set(gn.x, gn.y, gn.z)
        firstUpdate = false
      } else {
        const k = 1 - Math.exp(-step * 7)
        smoothN.x += (gn.x - smoothN.x) * k
        smoothN.y += (gn.y - smoothN.y) * k
        smoothN.z += (gn.z - smoothN.z) * k
        smoothN.normalize()
      }
      tY.copy(smoothN)
      const sinY = Math.sin(tank.yaw)
      const cosY = Math.cos(tank.yaw)
      tF.set(sinY, 0, cosY)
      // project forward onto the ground plane
      const fd = tF.dot(tY)
      tF.addScaledVector(tY, -fd)
      if (tF.lengthSq() < 1e-8) tF.set(sinY, 0, cosY)
      else tF.normalize()
      tX.crossVectors(tY, tF).normalize()
      tM.makeBasis(tX, tY, tF)
      tQ.setFromRotationMatrix(tM)
      root.position.set(tank.x, tank.y, tank.z)
      root.quaternion.copy(tQ)

      // ---- turret / gun / recoil ----
      if (destroyed) {
        turretGroup.rotation.set(0, tank.turretYaw + 0.11, 0.07)
        turretGroup.position.y = -0.03
        gunPitch.rotation.x = -tank.gunPitch + 0.085
      } else {
        turretGroup.rotation.set(0, tank.turretYaw, 0)
        turretGroup.position.y = 0
        gunPitch.rotation.x = -tank.gunPitch
      }
      if (recoilT >= 0 && !destroyed) {
        recoilT += step
        if (recoilT >= recoilDur) {
          recoilT = -1
          barrelMesh.position.z = 0
        } else if (recoilT < 0.06) {
          barrelMesh.position.z = -recoilDist * (recoilT / 0.06)
        } else {
          const u = (recoilT - 0.06) / (recoilDur - 0.06)
          barrelMesh.position.z = -recoilDist * (0.5 + 0.5 * Math.cos(Math.PI * u))
        }
      } else if (recoilT < 0) {
        barrelMesh.position.z = 0
      }
      kick *= Math.exp(-step * 9)
      if (destroyed) {
        body.rotation.set(-0.014, 0, 0.022)
        body.position.y = -0.022
      } else {
        body.rotation.set(-kick, 0, 0)
        body.position.y = 0
      }

      // ---- antenna sway ----
      if (!destroyed) {
        const targetLean = clamp(-tank.speed * 0.006, -0.16, 0.16)
        antennaLean += (targetLean - antennaLean) * (1 - Math.exp(-step * 4))
        antenna.rotation.x = antennaLean + Math.sin(time * 1.9 + antennaPhase) * 0.035 + Math.sin(time * 3.3 + antennaPhase * 0.7) * 0.016
        antenna.rotation.z = Math.sin(time * 1.35 + antennaPhase * 2) * 0.045 + clamp(tank.yawRate * 0.03, -0.12, 0.12)
      }

      // ---- tracks & wheels ----
      if (!destroyed) {
        const locked = tank.modules.track
        const vL = locked ? 0 : tank.speed - tank.yawRate * g.trackX
        const vR = locked ? 0 : tank.speed + tank.yawRate * g.trackX
        if (Math.abs(vL) + Math.abs(vR) > 1e-5 && step > 0) {
          distL += vL * step
          distR += vR * step
          writeWheels()
          writeTracks()
        }
      }
    },
    onFire(shell: ShellType): void {
      if (disposed || destroyed) return
      const caliber = spec.gun.caliber
      const f = clamp((caliber - 75) / 47, 0, 1)
      recoilDist = 0.25 + f * 0.4
      recoilDur = Math.min(0.8, 0.5 + f * 0.3 + (shell === 'HE' ? 0.04 : 0))
      recoilT = 0
      kick = 0.006 + f * 0.008
    },
    setVisible(visible: boolean): void {
      root.visible = visible
    },
    setDestroyed(value: boolean): void {
      if (disposed || destroyed === value) return
      destroyed = value
      applyDestroyedMaterials(value)
      if (value) {
        recoilT = -1
        barrelMesh.position.z = 0
        kick = 0
        antenna.visible = false
      } else {
        antenna.visible = true
        turretGroup.position.y = 0
        turretGroup.rotation.z = 0
        body.rotation.set(0, 0, 0)
        body.position.y = 0
        barrelMesh.position.z = 0
      }
    },
    getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      root.updateWorldMatrix(true, true)
      return muzzleAnchor.getWorldPosition(out)
    },
    getTurretWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      root.updateWorldMatrix(true, true)
      return turretAnchor.getWorldPosition(out)
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      roadInst.dispose()
      driveInst.dispose()
      idlerInst.dispose()
      trackInst.dispose()
      root.removeFromParent()
      root.clear()
      releaseAssets(assets)
    },
  }
  return view
}
