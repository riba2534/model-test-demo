import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32, type Quality } from '../config.ts'
import { BUSHES, HAYSTACKS, TREES, type BushDef, type TreeKind } from './cover.ts'
import { terrainHeightAt } from './heightfield.ts'
import type { WorldTextures } from './textures.ts'
import {
  buildCropPlacements,
  buildGroundMask,
  sampleGroundMask,
  worldQuality,
  type GroundMaskData,
} from './worldMath.ts'

export interface VegetationSystem {
  group: THREE.Group
  update(time: number, camera: THREE.Camera): void
  setQuality(q: Quality): void
  dispose(): void
}

/* ------------------------------------------------------------------ *
 * Wind vertex injection
 * ------------------------------------------------------------------ */

interface WindOpts {
  amp: number
  height: number
  key: string
  speed?: number
}

function injectWind(material: THREE.Material, timeUniform: { value: number }, opts: WindOpts): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = timeUniform
    shader.uniforms.uWindAmp = { value: opts.amp }
    shader.uniforms.uWindHeight = { value: opts.height }
    shader.uniforms.uWindSpeed = { value: opts.speed ?? 1.0 }
    const head = 'uniform float uWindTime;\nuniform float uWindAmp;\nuniform float uWindHeight;\nuniform float uWindSpeed;\n'
    shader.vertexShader =
      head +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 wfInst = instanceMatrix[3].xyz;
  #else
    vec3 wfInst = vec3(0.0);
  #endif
  float wfPhase = uWindTime * 1.35 * uWindSpeed + wfInst.x * 0.085 + wfInst.z * 0.115;
  float wfSway = sin(wfPhase) * 0.62 + sin(wfPhase * 2.17 + 1.3) * 0.28 + sin(uWindTime * 5.3 + wfInst.x * 0.9) * 0.1;
  float wfH = clamp(transformed.y / max(uWindHeight, 0.001), 0.0, 1.6);
  float wfK = wfH * wfH * uWindAmp;
  transformed.x += wfSway * wfK;
  transformed.z += cos(wfPhase * 0.83 + 0.4) * wfK * 0.55;
  transformed.y -= abs(wfSway) * wfK * 0.12;
`,
      )
  }
  material.customProgramCacheKey = () => `ironfront-wind-${opts.key}`
}

/* ------------------------------------------------------------------ *
 * Bark textures
 * ------------------------------------------------------------------ */

function makeBarkTexture(kind: 'brown' | 'birch'): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  const rng = mulberry32(kind === 'brown' ? 2101 : 2151)
  if (kind === 'brown') {
    ctx.fillStyle = '#4d3a29'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      const x = rng() * w
      const y = rng() * h
      const len = 16 + rng() * 60
      const tone = 40 + rng() * 70
      ctx.strokeStyle = `rgba(${tone + 26},${tone + 8},${tone * 0.6},${0.25 + rng() * 0.35})`
      ctx.lineWidth = 1 + rng() * 2.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rng() - 0.5) * 7, y + len)
      ctx.stroke()
    }
    for (let i = 0; i < 16; i++) {
      const x = rng() * w
      const y = rng() * h
      ctx.strokeStyle = 'rgba(22,16,10,0.55)'
      ctx.lineWidth = 1.4 + rng() * 1.6
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rng() - 0.5) * 10, y + 30 + rng() * 50)
      ctx.stroke()
    }
  } else {
    ctx.fillStyle = '#ddd8ca'
    ctx.fillRect(0, 0, w, h)
    // subtle vertical shading
    for (let i = 0; i < 60; i++) {
      const x = rng() * w
      ctx.fillStyle = `rgba(${170 + rng() * 40},${166 + rng() * 36},${150 + rng() * 30},0.25)`
      ctx.fillRect(x, 0, 2 + rng() * 5, h)
    }
    // lenticel dashes
    for (let i = 0; i < 130; i++) {
      const x = rng() * w
      const y = rng() * h
      const lw = 6 + rng() * 22
      ctx.fillStyle = `rgba(34,30,26,${0.45 + rng() * 0.45})`
      ctx.fillRect(x, y, lw, 1.6 + rng() * 2.6)
    }
    // dark scars
    for (let i = 0; i < 14; i++) {
      const x = rng() * w
      const y = rng() * h
      ctx.fillStyle = 'rgba(30,26,22,0.8)'
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 14 + rng() * 22, y + 4 + rng() * 8)
      ctx.lineTo(x + 6 + rng() * 12, y + 16 + rng() * 12)
      ctx.lineTo(x, y + 10)
      ctx.closePath()
      ctx.fill()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 2)
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/* ------------------------------------------------------------------ *
 * Geometry helpers
 * ------------------------------------------------------------------ */

function card(w: number, h: number, tx: number, ty: number, tz: number, rx: number, ry: number, rz: number, anchorBottom: boolean): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h)
  if (anchorBottom) g.translate(0, h / 2, 0)
  const euler = new THREE.Euler(rx, ry, rz, 'YXZ')
  const q = new THREE.Quaternion().setFromEuler(euler)
  const m = new THREE.Matrix4().compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(1, 1, 1))
  g.applyMatrix4(m)
  return g
}

function setSphericalNormals(geo: THREE.BufferGeometry, cy: number, upBias: number): void {
  const pos = geo.getAttribute('position')
  const nrm = geo.getAttribute('normal')
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), (pos.getY(i) - cy) * 0.85, pos.getZ(i))
    if (v.lengthSq() < 1e-5) v.set(0, 1, 0)
    v.normalize()
    v.y += upBias
    v.normalize()
    nrm.setXYZ(i, v.x, v.y, v.z)
  }
  nrm.needsUpdate = true
}

function setUpNormals(geo: THREE.BufferGeometry): void {
  const nrm = geo.getAttribute('normal')
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0)
  nrm.needsUpdate = true
}

function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(geos, false)
  for (const g of geos) g.dispose()
  if (!merged) throw new Error('vegetation geometry merge failed')
  merged.computeBoundingSphere()
  return merged
}

interface TreeGeoms {
  trunk: THREE.BufferGeometry
  foliage: THREE.BufferGeometry
  crownY: number
  nominalHeight: number
}

function buildTreeGeometry(kind: TreeKind, rng: () => number): TreeGeoms {
  const trunkParts: THREE.BufferGeometry[] = []
  const leafParts: THREE.BufferGeometry[] = []
  let nominalHeight = 15
  let crownY = 7.5

  if (kind === 'pine') {
    nominalHeight = 15.5
    crownY = 8
    // trunk
    const trunk = new THREE.CylinderGeometry(0.08, 0.32, 14.5, 7, 1)
    trunk.translate(0, 7.25, 0)
    trunkParts.push(trunk)
    // a few dead lower branch stubs
    for (let i = 0; i < 4; i++) {
      const b = new THREE.CylinderGeometry(0.02, 0.05, 1.4, 4, 1)
      b.translate(0, 0.7, 0)
      b.rotateZ(1.2)
      b.rotateY((i / 4) * Math.PI * 2 + rng())
      b.translate(0, 2.0 + i * 0.45, 0)
      trunkParts.push(b)
    }
    const tiers = 8
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1)
      const baseY = 2.5 + f * 10.6
      const w = 5.2 - f * 4.0
      const h = 3.1 - f * 1.3
      const planes = 3
      for (let p = 0; p < planes; p++) {
        const yaw = (p / planes) * Math.PI + t * 0.37 + rng() * 0.1
        leafParts.push(card(w, h, 0, baseY, 0, (rng() - 0.5) * 0.12, yaw, (rng() - 0.5) * 0.1, true))
      }
    }
    const fol = mergeAll(leafParts)
    setSphericalNormals(fol, 6.5, 0.35)
    return { trunk: mergeAll(trunkParts), foliage: fol, crownY, nominalHeight }
  }

  if (kind === 'birch') {
    nominalHeight = 13
    crownY = 9.5
    const trunk = new THREE.CylinderGeometry(0.09, 0.22, 10.5, 7, 1)
    trunk.translate(0, 5.25, 0)
    trunkParts.push(trunk)
    for (let i = 0; i < 3; i++) {
      const len = 3.0 + rng() * 1.6
      const b = new THREE.CylinderGeometry(0.03, 0.08, len, 5, 1)
      b.translate(0, len / 2, 0)
      b.rotateZ(0.65 + rng() * 0.35)
      b.rotateY((i / 3) * Math.PI * 2 + rng() * 0.7)
      b.translate(0, 5.2 + i * 1.15, 0)
      trunkParts.push(b)
    }
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + rng() * 0.6
      const rad = 0.7 + rng() * 2.0
      const y = 6.0 + rng() * 6.1
      const s = 2.0 + rng() * 1.3
      leafParts.push(
        card(s, s, Math.cos(ang) * rad, y, Math.sin(ang) * rad, (rng() - 0.5) * 0.9, rng() * Math.PI, (rng() - 0.5) * 0.5, false),
      )
    }
    const fol = mergeAll(leafParts)
    setSphericalNormals(fol, 9.2, 0.3)
    return { trunk: mergeAll(trunkParts), foliage: fol, crownY, nominalHeight }
  }

  if (kind === 'oak') {
    nominalHeight = 12
    crownY = 7.6
    const trunk = new THREE.CylinderGeometry(0.32, 0.55, 5.4, 8, 1)
    trunk.translate(0, 2.7, 0)
    trunkParts.push(trunk)
    for (let i = 0; i < 5; i++) {
      const len = 3.4 + rng() * 1.8
      const b = new THREE.CylinderGeometry(0.11, 0.26, len, 6, 1)
      b.translate(0, len / 2, 0)
      b.rotateZ(0.55 + rng() * 0.45)
      b.rotateY((i / 5) * Math.PI * 2 + rng() * 0.5)
      b.translate(0, 4.1 + rng() * 0.8, 0)
      trunkParts.push(b)
    }
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 * 2.0 + rng() * 0.7
      const rad = 0.9 + rng() * 3.0
      const y = 5.4 + rng() * 5.6
      const s = 3.0 + rng() * 1.8
      leafParts.push(
        card(s, s, Math.cos(ang) * rad, y, Math.sin(ang) * rad, (rng() - 0.5) * 1.1, rng() * Math.PI, (rng() - 0.5) * 0.7, false),
      )
    }
    const fol = mergeAll(leafParts)
    setSphericalNormals(fol, 7.6, 0.3)
    return { trunk: mergeAll(trunkParts), foliage: fol, crownY, nominalHeight }
  }

  // poplar: tall and slender
  nominalHeight = 16
  crownY = 9.5
  const trunk = new THREE.CylinderGeometry(0.08, 0.28, 12.5, 7, 1)
  trunk.translate(0, 6.25, 0)
  trunkParts.push(trunk)
  for (let i = 0; i < 16; i++) {
    const f = i / 15
    const y = 4.0 + f * 11.2
    const rad = 0.35 + Math.sin(f * Math.PI) * 0.85
    const ang = i * 1.9 + rng()
    const s = 2.0 + Math.sin(f * Math.PI) * 0.9
    leafParts.push(card(s, s * 1.55, Math.cos(ang) * rad, y, Math.sin(ang) * rad, (rng() - 0.5) * 0.5, ang + rng() * 1.2, (rng() - 0.5) * 0.35, false))
  }
  const fol = mergeAll(leafParts)
  setSphericalNormals(fol, 9.5, 0.35)
  return { trunk: mergeAll(trunkParts), foliage: fol, crownY, nominalHeight }
}

function buildBushGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const count = 6
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + 0.3
    const r = i === 0 ? 0 : 0.32
    parts.push(card(1.9, 1.35, Math.cos(a) * r, 0, Math.sin(a) * r, (i % 2) * 0.22 - 0.1, a * 0.5 + i * 0.4, 0, true))
  }
  const g = mergeAll(parts)
  setSphericalNormals(g, 0.45, 0.45)
  return g
}

function buildReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) {
    parts.push(card(1.7, 2.6, 0, 0, 0, 0, (i / 3) * Math.PI, 0, true))
  }
  const g = mergeAll(parts)
  setUpNormals(g)
  return g
}

function buildCropCard(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  parts.push(card(0.8, 1.05, 0, 0, 0, 0, 0, 0, true))
  parts.push(card(0.8, 1.05, 0, 0, 0, 0, Math.PI / 2, 0, true))
  const g = mergeAll(parts)
  setUpNormals(g)
  return g
}

function applyInstances(
  mesh: THREE.InstancedMesh,
  items: Array<{ x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; r: number; g: number; b: number }>,
): void {
  const dummy = new THREE.Object3D()
  const col = new THREE.Color()
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    dummy.position.set(it.x, it.y, it.z)
    dummy.rotation.set(0, it.yaw, 0)
    dummy.scale.set(it.sx, it.sy, it.sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    col.setRGB(it.r, it.g, it.b)
    mesh.setColorAt(i, col)
  }
  mesh.count = items.length
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.frustumCulled = false
}

/* ------------------------------------------------------------------ *
 * Streamed scatter (near-camera grass, flowers, pebbles)
 * ------------------------------------------------------------------ */

interface ScatterCfg {
  capacity: number
  radius: () => number
  count: () => number
  scaleMin: number
  scaleMax: number
  aspectY: number
  colorBase: [number, number, number]
  colorVar: number
  batch: number
  yOffset: number
  sizeByDist?: boolean
}

class StreamedScatter {
  mesh: THREE.InstancedMesh
  private mask: GroundMaskData
  private cfg: ScatterCfg
  private px: Float32Array
  private pz: Float32Array
  private cursor = 0
  private active = 0
  private initialized = false
  private lastX = 1e9
  private lastZ = 1e9
  private rng: () => number
  private dummy = new THREE.Object3D()
  private color = new THREE.Color()

  constructor(mesh: THREE.InstancedMesh, mask: GroundMaskData, cfg: ScatterCfg, seed: number) {
    this.mesh = mesh
    this.mask = mask
    this.cfg = cfg
    this.px = new Float32Array(cfg.capacity)
    this.pz = new Float32Array(cfg.capacity)
    this.rng = mulberry32(seed)
    this.active = Math.min(cfg.capacity, cfg.count())
    this.mesh.count = this.active
    this.mesh.frustumCulled = false
  }

  private place(i: number, cx: number, cz: number): void {
    const cfg = this.cfg
    const rng = this.rng
    const R = cfg.radius()
    let x = cx
    let z = cz
    let ok = false
    for (let attempt = 0; attempt < 7; attempt++) {
      const a = rng() * Math.PI * 2
      const r = Math.sqrt(rng()) * R
      x = cx + Math.cos(a) * r
      z = cz + Math.sin(a) * r
      if (sampleGroundMask(this.mask, x, z).allow) {
        ok = true
        break
      }
    }
    if (!ok && sampleGroundMask(this.mask, x, z).allow) ok = true
    this.px[i] = x
    this.pz[i] = z
    if (!ok) {
      // park hidden below ground
      this.dummy.position.set(x, -50, z)
      this.dummy.scale.set(0.0001, 0.0001, 0.0001)
      this.dummy.rotation.set(0, 0, 0)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
      return
    }
    const dist = Math.hypot(x - cx, z - cz)
    const edgeFade = 1 - THREE.MathUtils.smoothstep(dist, R * 0.82, R)
    const s = (cfg.scaleMin + rng() * (cfg.scaleMax - cfg.scaleMin)) * (0.55 + 0.45 * edgeFade)
    const y = terrainHeightAt(x, z) + cfg.yOffset
    this.dummy.position.set(x, y, z)
    this.dummy.rotation.set(0, rng() * Math.PI * 2, 0)
    this.dummy.scale.set(s, s * cfg.aspectY * (0.8 + rng() * 0.4), s)
    this.dummy.updateMatrix()
    this.mesh.setMatrixAt(i, this.dummy.matrix)
    const v = 1 - cfg.colorVar + rng() * cfg.colorVar * 2
    this.color.setRGB(cfg.colorBase[0] * v, cfg.colorBase[1] * (0.94 + rng() * 0.12), cfg.colorBase[2] * (0.9 + rng() * 0.2))
    this.mesh.setColorAt(i, this.color)
  }

  private fillAll(cx: number, cz: number): void {
    this.active = Math.min(this.cfg.capacity, this.cfg.count())
    this.mesh.count = this.active
    for (let i = 0; i < this.active; i++) this.place(i, cx, cz)
    this.lastX = cx
    this.lastZ = cz
    this.initialized = true
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  update(cx: number, cz: number): void {
    const R = this.cfg.radius()
    if (!this.initialized || Math.hypot(cx - this.lastX, cz - this.lastZ) > Math.max(R * 0.9, 42)) {
      this.fillAll(cx, cz)
      return
    }
    const moved = Math.hypot(cx - this.lastX, cz - this.lastZ)
    if (moved < 0.22) return
    this.lastX = cx
    this.lastZ = cz
    const batch = Math.min(this.cfg.batch, this.active)
    let dirty = false
    for (let n = 0; n < batch && this.active > 0; n++) {
      const i = this.cursor % this.active
      this.cursor++
      const dx = this.px[i] - cx
      const dz = this.pz[i] - cz
      if (dx * dx + dz * dz > R * R) {
        this.place(i, cx, cz)
        dirty = true
      }
    }
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    }
  }

  refreshCount(): void {
    const target = Math.min(this.cfg.capacity, this.cfg.count())
    if (target !== this.active) {
      const hadCenter = this.lastX < 1e8
      this.active = target
      this.mesh.count = target
      if (hadCenter) this.fillAll(this.lastX, this.lastZ)
      else this.initialized = false
    }
  }
}

/* ------------------------------------------------------------------ *
 * Build vegetation
 * ------------------------------------------------------------------ */

export function buildVegetation(tex: WorldTextures, quality: Quality): VegetationSystem {
  const group = new THREE.Group()
  group.name = 'vegetation'
  const timeUniform = { value: 0 }
  const disposables: Array<{ dispose(): void }> = []
  const geoDisposables: THREE.BufferGeometry[] = []
  const matDisposables: THREE.Material[] = []
  const rng = mulberry32(0x7ee5)

  const barkBrown = makeBarkTexture('brown')
  const barkBirch = makeBarkTexture('birch')
  disposables.push(barkBrown, barkBirch)

  const mask = buildGroundMask()

  /* ---------------- Trees ---------------- */
  const kinds: TreeKind[] = ['pine', 'birch', 'oak', 'poplar']
  const barkFor = (kind: TreeKind) => (kind === 'birch' ? barkBirch : barkBrown)
  for (const kind of kinds) {
    const list = TREES.filter((t) => t.kind === kind)
    if (list.length === 0) continue
    const geoms = buildTreeGeometry(kind, rng)
    geoDisposables.push(geoms.trunk, geoms.foliage)
    const trunkMat = new THREE.MeshStandardMaterial({
      name: `trunk-${kind}`,
      map: barkFor(kind),
      color: kind === 'pine' ? 0x9d8a76 : kind === 'oak' ? 0x9a8c7c : 0xffffff,
      roughness: 0.95,
      metalness: 0,
    })
    const leafMat = new THREE.MeshStandardMaterial({
      name: `foliage-${kind}`,
      map: tex.foliage[kind === 'pine' ? 'needle' : kind === 'birch' ? 'birch' : kind === 'oak' ? 'oak' : 'poplar'],
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0,
    })
    injectWind(leafMat, timeUniform, { amp: kind === 'oak' ? 0.55 : kind === 'poplar' ? 0.8 : 0.5, height: geoms.nominalHeight, key: `tree-${kind}`, speed: 0.85 })
    matDisposables.push(trunkMat, leafMat)

    const trunkMesh = new THREE.InstancedMesh(geoms.trunk, trunkMat, list.length)
    const leafMesh = new THREE.InstancedMesh(geoms.foliage, leafMat, list.length)
    trunkMesh.name = `trees-${kind}-trunk`
    leafMesh.name = `trees-${kind}-foliage`
    trunkMesh.castShadow = true
    trunkMesh.receiveShadow = true
    leafMesh.castShadow = true
    leafMesh.receiveShadow = true
    trunkMesh.frustumCulled = false
    leafMesh.frustumCulled = false

    const items = list.map((t, i) => {
      const h = terrainHeightAt(t.x, t.z)
      const shade = 0.86 + rng() * 0.2
      const sx = t.scale * (0.88 + rng() * 0.22)
      const sy = t.scale * (0.88 + rng() * 0.28)
      const tintR = shade * (kind === 'pine' ? 0.92 : 1)
      const tintG = shade
      const tintB = shade * (kind === 'oak' ? 0.9 : 0.96)
      return {
        x: t.x,
        y: h - 0.12,
        z: t.z,
        yaw: t.yaw + i * 0.37,
        sx,
        sy,
        sz: sx,
        r: tintR,
        g: tintG,
        b: tintB,
      }
    })
    applyInstances(trunkMesh, items)
    applyInstances(leafMesh, items)
    group.add(trunkMesh, leafMesh)
  }

  /* ---------------- Bushes & reeds ---------------- */
  const bushList: BushDef[] = BUSHES.filter((b) => b.kind === 'bush')
  const reedList: BushDef[] = BUSHES.filter((b) => b.kind === 'reeds')

  if (bushList.length > 0) {
    const geo = buildBushGeometry()
    geoDisposables.push(geo)
    const mat = new THREE.MeshStandardMaterial({
      name: 'bush-leaves',
      map: tex.foliage.bush,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    })
    injectWind(mat, timeUniform, { amp: 0.1, height: 1.35, key: 'bush', speed: 1.1 })
    matDisposables.push(mat)
    const mesh = new THREE.InstancedMesh(geo, mat, bushList.length)
    mesh.name = 'bushes'
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const items = bushList.map((b) => {
      const s = b.r * 0.82
      const shade = 0.84 + rng() * 0.24
      return {
        x: b.x,
        y: terrainHeightAt(b.x, b.z) - 0.08,
        z: b.z,
        yaw: rng() * Math.PI * 2,
        sx: s,
        sy: s * (0.72 + rng() * 0.2),
        sz: s,
        r: shade * 0.95,
        g: shade,
        b: shade * 0.88,
      }
    })
    applyInstances(mesh, items)
    group.add(mesh)
  }

  if (reedList.length > 0) {
    const geo = buildReedGeometry()
    geoDisposables.push(geo)
    const mat = new THREE.MeshStandardMaterial({
      name: 'reeds',
      map: tex.foliage.reeds,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    })
    injectWind(mat, timeUniform, { amp: 0.16, height: 2.6, key: 'reeds', speed: 1.25 })
    matDisposables.push(mat)
    const mesh = new THREE.InstancedMesh(geo, mat, reedList.length)
    mesh.name = 'reeds'
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const items = reedList.map((b) => {
      const s = b.r * 0.62
      const shade = 0.88 + rng() * 0.2
      return {
        x: b.x,
        y: terrainHeightAt(b.x, b.z) - 0.1,
        z: b.z,
        yaw: rng() * Math.PI * 2,
        sx: s,
        sy: s * (1.0 + rng() * 0.35),
        sz: s,
        r: shade * 1.02,
        g: shade,
        b: shade * 0.85,
      }
    })
    applyInstances(mesh, items)
    group.add(mesh)
  }

  /* ---------------- Haystacks ---------------- */
  if (HAYSTACKS.length > 0) {
    const profile: THREE.Vector2[] = []
    const steps = 8
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const y = t
      const r = t < 0.15 ? 0.92 + t * 0.6 : Math.cos((t - 0.15) * 1.92) * 1.02 + 0.05
      profile.push(new THREE.Vector2(Math.max(0.02, r), y))
    }
    const hgeo = new THREE.LatheGeometry(profile, 14)
    // scale uv so thatch texture density is reasonable
    const uv = hgeo.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 2)
    geoDisposables.push(hgeo)
    const hmat = new THREE.MeshStandardMaterial({
      name: 'haystack',
      map: tex.buildings.thatch,
      color: 0xd8bc80,
      roughness: 0.95,
      metalness: 0,
    })
    matDisposables.push(hmat)
    const mesh = new THREE.InstancedMesh(hgeo, hmat, HAYSTACKS.length)
    mesh.name = 'haystacks'
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const items = HAYSTACKS.map((h) => {
      const s = h.r * 0.92
      const shade = 0.86 + rng() * 0.22
      return {
        x: h.x,
        y: terrainHeightAt(h.x, h.z) - 0.12,
        z: h.z,
        yaw: h.yaw,
        sx: s,
        sy: s * (0.98 + rng() * 0.18),
        sz: s,
        r: shade,
        g: shade * 0.97,
        b: shade * 0.9,
      }
    })
    applyInstances(mesh, items)
    group.add(mesh)
  }

  /* ---------------- Field crops ---------------- */
  const cropGeo = buildCropCard()
  geoDisposables.push(cropGeo)
  const cropMax = buildCropPlacements(1.25)
  // interleave so quality reduction thins every field evenly
  const priority = (x: number, z: number) => {
    const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
    return s - Math.floor(s)
  }
  const wheatAll = cropMax.filter((c) => c.kind === 0).sort((a, b) => priority(a.x, a.z) - priority(b.x, b.z))
  const greenAll = cropMax.filter((c) => c.kind === 2).sort((a, b) => priority(a.x, a.z) - priority(b.x, b.z))

  const makeCropMesh = (name: string, list: typeof wheatAll, matKey: 'wheat' | 'greenCrop', amp: number, hScale: number) => {
    if (list.length === 0) return null
    const mat = new THREE.MeshStandardMaterial({
      name: `crop-${name}`,
      map: tex.foliage[matKey],
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    })
    injectWind(mat, timeUniform, { amp, height: 1.25, key: `crop-${name}`, speed: 1.2 })
    matDisposables.push(mat)
    const mesh = new THREE.InstancedMesh(cropGeo, mat, list.length)
    mesh.name = `crops-${name}`
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const items = list.map((c) => {
      const s = c.scale
      const shade = 0.88 + rng() * 0.22
      return {
        x: c.x,
        y: c.y - 0.04,
        z: c.z,
        yaw: c.yaw + rng() * 0.6,
        sx: s,
        sy: s * hScale,
        sz: s,
        r: shade * (matKey === 'wheat' ? 1.04 : 0.95),
        g: shade,
        b: shade * 0.86,
      }
    })
    applyInstances(mesh, items)
    return { mesh, full: list.length }
  }
  const wheatMesh = makeCropMesh('wheat', wheatAll, 'wheat', 0.12, 1.0)
  const greenMesh = makeCropMesh('green', greenAll, 'greenCrop', 0.09, 1.0)
  if (wheatMesh) group.add(wheatMesh.mesh)
  if (greenMesh) group.add(greenMesh.mesh)

  const applyCropCount = (q: Quality) => {
    const factor = worldQuality(q).cropFactor / 1.25
    if (wheatMesh) wheatMesh.mesh.count = Math.max(1, Math.round(wheatMesh.full * factor))
    if (greenMesh) greenMesh.mesh.count = Math.max(1, Math.round(greenMesh.full * factor))
  }

  /* ---------------- Streamed grass ---------------- */
  const grassGeos: THREE.BufferGeometry[] = []
  grassGeos.push(card(1.0, 1.0, 0, 0, 0, 0, 0, 0, true))
  grassGeos.push(card(1.0, 1.0, 0, 0, 0, 0, Math.PI / 2, 0, true))
  const grassGeo = mergeAll(grassGeos)
  setUpNormals(grassGeo)
  geoDisposables.push(grassGeo)
  const grassMat = new THREE.MeshStandardMaterial({
    name: 'near-grass',
    map: tex.foliage.grass,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0,
  })
  injectWind(grassMat, timeUniform, { amp: 0.16, height: 1.0, key: 'grass', speed: 1.3 })
  matDisposables.push(grassMat)
  let currentQuality = quality
  const grassCap = worldQuality(3).grassCount
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCap)
  grassMesh.name = 'near-grass'
  grassMesh.castShadow = false
  grassMesh.receiveShadow = true
  grassMesh.frustumCulled = false
  // ensure instanceColor buffer exists
  const tmpCol = new THREE.Color(1, 1, 1)
  grassMesh.setColorAt(0, tmpCol)
  const grassScatter = new StreamedScatter(
    grassMesh,
    mask,
    {
      capacity: grassCap,
      radius: () => worldQuality(currentQuality).grassRadius,
      count: () => worldQuality(currentQuality).grassCount,
      scaleMin: 0.55,
      scaleMax: 1.1,
      aspectY: 0.62,
      colorBase: [0.96, 0.98, 0.88],
      colorVar: 0.1,
      batch: 1400,
      yOffset: -0.03,
    },
    0x9a55,
  )
  group.add(grassMesh)

  /* ---------------- Streamed wildflowers ---------------- */
  const flowerGeos: THREE.BufferGeometry[] = []
  flowerGeos.push(card(0.55, 0.55, 0, 0, 0, 0, 0, 0, true))
  flowerGeos.push(card(0.55, 0.55, 0, 0, 0, 0, Math.PI / 2, 0, true))
  const flowerGeo = mergeAll(flowerGeos)
  setUpNormals(flowerGeo)
  geoDisposables.push(flowerGeo)
  const flowerMat = new THREE.MeshStandardMaterial({
    name: 'wildflowers',
    map: tex.foliage.flower,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
  })
  injectWind(flowerMat, timeUniform, { amp: 0.07, height: 0.55, key: 'flower', speed: 1.25 })
  matDisposables.push(flowerMat)
  const flowerCap = worldQuality(3).flowerCount
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCap)
  flowerMesh.name = 'wildflowers'
  flowerMesh.castShadow = false
  flowerMesh.receiveShadow = true
  flowerMesh.frustumCulled = false
  flowerMesh.setColorAt(0, tmpCol)
  const flowerScatter = new StreamedScatter(
    flowerMesh,
    mask,
    {
      capacity: flowerCap,
      radius: () => worldQuality(currentQuality).grassRadius * 0.62,
      count: () => worldQuality(currentQuality).flowerCount,
      scaleMin: 0.65,
      scaleMax: 1.15,
      aspectY: 1.0,
      colorBase: [1.0, 1.0, 1.0],
      colorVar: 0.04,
      batch: 180,
      yOffset: 0.0,
    },
    0xf10e,
  )
  group.add(flowerMesh)

  /* ---------------- Streamed pebbles ---------------- */
  const stoneGeo = new THREE.IcosahedronGeometry(0.14, 0)
  stoneGeo.scale(1.2, 0.55, 0.9)
  stoneGeo.translate(0, 0.05, 0)
  geoDisposables.push(stoneGeo)
  const stoneMat = new THREE.MeshStandardMaterial({
    name: 'pebbles',
    color: 0x8f8778,
    roughness: 0.9,
    metalness: 0,
  })
  matDisposables.push(stoneMat)
  const stoneCap = worldQuality(3).stoneCount
  const stoneMesh = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCap)
  stoneMesh.name = 'pebbles'
  stoneMesh.castShadow = false
  stoneMesh.receiveShadow = true
  stoneMesh.frustumCulled = false
  stoneMesh.setColorAt(0, tmpCol)
  const stoneScatter = new StreamedScatter(
    stoneMesh,
    mask,
    {
      capacity: stoneCap,
      radius: () => worldQuality(currentQuality).grassRadius * 0.55,
      count: () => worldQuality(currentQuality).stoneCount,
      scaleMin: 0.6,
      scaleMax: 2.0,
      aspectY: 1.0,
      colorBase: [0.85, 0.82, 0.76],
      colorVar: 0.16,
      batch: 140,
      yOffset: 0.0,
    },
    0x570e,
  )
  group.add(stoneMesh)

  applyCropCount(quality)

  const focus = new THREE.Vector3()
  const camDir = new THREE.Vector3()

  return {
    group,
    update(time, camera) {
      timeUniform.value = time
      camera.getWorldDirection(camDir)
      focus.copy(camera.position).addScaledVector(camDir, 14)
      focus.x = Math.max(-495, Math.min(495, focus.x))
      focus.z = Math.max(-495, Math.min(495, focus.z))
      grassScatter.update(focus.x, focus.z)
      flowerScatter.update(focus.x, focus.z)
      stoneScatter.update(focus.x, focus.z)
    },
    setQuality(q) {
      if (q === currentQuality) return
      currentQuality = q
      applyCropCount(q)
      grassScatter.refreshCount()
      flowerScatter.refreshCount()
      stoneScatter.refreshCount()
    },
    dispose() {
      for (const child of [...group.children]) {
        if (child instanceof THREE.InstancedMesh) child.dispose()
        group.remove(child)
      }
      for (const g of geoDisposables) g.dispose()
      for (const m of matDisposables) m.dispose()
      for (const d of disposables) d.dispose()
    },
  }
}
