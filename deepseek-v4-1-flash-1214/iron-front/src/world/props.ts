import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MAP_HALF, WATER_LEVEL, mulberry32 } from '../config.ts'
import { ROADS, nearestRoad, terrainHeightAt, type PolylinePoint } from './heightfield.ts'
import { BASES, BUILDINGS, ROCKS } from './mapLayout.ts'
import type { WorldTextures } from './textures.ts'
import { createSignTexture } from './textures.ts'
import { GeometryBatch, trs, type BatchSlot, type Rgb3 } from './batch.ts'

export interface PropsSystem {
  group: THREE.Group
  update(time: number): void
  dispose(): void
}

const WOOD: Rgb3 = [0.52, 0.43, 0.32]
const WOOD_DARK: Rgb3 = [0.36, 0.29, 0.21]
const STONE: Rgb3 = [0.8, 0.77, 0.7]

/* ------------------------------------------------------------------ *
 * Rocks
 * ------------------------------------------------------------------ */

function buildRocks(tex: WorldTextures): { mesh: THREE.Mesh; material: THREE.Material } {
  const geos: THREE.BufferGeometry[] = []
  const rng = mulberry32(0x40cc)
  for (const r of ROCKS) {
    const raw = new THREE.IcosahedronGeometry(1, 2)
    const g = raw.index ? raw.toNonIndexed() : raw
    if (raw.index) raw.dispose()
    const pos = g.getAttribute('position')
    const seed = r.x * 0.13 + r.z * 0.17
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i)
      let y = pos.getY(i)
      let z = pos.getZ(i)
      const len = Math.hypot(x, y, z) || 1
      x /= len
      y /= len
      z /= len
      const disp =
        1 +
        0.2 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 - seed * 0.7) +
        0.13 * Math.sin(y * 5.2 + x * 4.3 + seed * 1.9) +
        0.07 * Math.cos(z * 8.1 - y * 6.2 + seed)
      x *= disp
      y *= disp
      z *= disp
      // flatten the base and broaden shoulders
      const yy = y < -0.25 ? -0.25 + (y + 0.25) * 0.25 : y
      pos.setXYZ(i, x * r.r * 1.08, yy * r.h * 0.72, z * r.r * 1.02)
    }
    g.rotateY(r.yaw)
    const y0 = terrainHeightAt(r.x, r.z) + r.h * 0.26
    g.translate(r.x, y0, r.z)
    g.computeVertexNormals()
    const uv = g.getAttribute('uv')
    if (uv) {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6, uv.getY(i) * 1.4)
    }
    const nrm = g.getAttribute('normal')
    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const ny = nrm.getY(i)
      const top = Math.max(0, ny)
      const mossT = Math.min(1, Math.max(0, (top - 0.35) * 1.6 + 0.25 * Math.sin(pos.getX(i) * 1.7 + pos.getZ(i) * 1.3)))
      const shade = 0.8 + 0.2 * rng()
      const baseR = 0.92 * shade
      const baseG = 0.9 * shade
      const baseB = 0.86 * shade
      const mossR = 0.56 * shade
      const mossG = 0.64 * shade
      const mossB = 0.42 * shade
      colors[i * 3] = baseR + (mossR - baseR) * mossT * 0.6
      colors[i * 3 + 1] = baseG + (mossG - baseG) * mossT * 0.6
      colors[i * 3 + 2] = baseB + (mossB - baseB) * mossT * 0.6
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
    }
    geos.push(g)
  }
  const merged = mergeGeometries(geos, false)
  for (const g of geos) g.dispose()
  if (!merged) throw new Error('rock merge failed')
  merged.computeBoundingSphere()
  const material = new THREE.MeshStandardMaterial({
    name: 'rocks',
    map: tex.ground.rock.map,
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
  })
  const mesh = new THREE.Mesh(merged, material)
  mesh.name = 'rocks'
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  return { mesh, material }
}

/* ------------------------------------------------------------------ *
 * Utility poles and wires
 * ------------------------------------------------------------------ */

interface PoleSpot {
  x: number
  z: number
  y: number
  tx: number
  tz: number
  yaw: number
}

function samplePolyline(points: readonly PolylinePoint[], spacing: number, startOffset: number): Array<{ x: number; z: number; tx: number; tz: number }> {
  const out: Array<{ x: number; z: number; tx: number; tz: number }> = []
  let next = startOffset
  let acc = 0
  for (let i = 0; i < points.length - 1; i++) {
    const ax = points[i][0]
    const az = points[i][1]
    const bx = points[i + 1][0]
    const bz = points[i + 1][1]
    const dx = bx - ax
    const dz = bz - az
    const len = Math.hypot(dx, dz)
    if (len < 0.01) continue
    const tx = dx / len
    const tz = dz / len
    while (next <= acc + len) {
      const t = (next - acc) / len
      out.push({ x: ax + dx * t, z: az + dz * t, tx, tz })
      next += spacing
    }
    acc += len
  }
  return out
}

function propSpotClear(x: number, z: number, roadMargin: number): boolean {
  if (Math.abs(x) > 480 || Math.abs(z) > 480) return false
  if (terrainHeightAt(x, z) < WATER_LEVEL + 1.0) return false
  const nr = nearestRoad(x, z)
  if (nr.d < nr.road.width / 2 + roadMargin) return false
  for (const b of BUILDINGS) {
    const c = Math.cos(b.yaw)
    const s = Math.sin(b.yaw)
    const wx = x - b.x
    const wz = z - b.z
    const lx = wx * c - wz * s
    const lz = wx * s + wz * c
    if (Math.abs(lx) < b.w / 2 + 1 && Math.abs(lz) < b.d / 2 + 1) return false
  }
  for (const r of ROCKS) {
    if (Math.hypot(x - r.x, z - r.z) < r.r + 1) return false
  }
  return true
}

/* ------------------------------------------------------------------ *
 * Flags and base capture rings
 * ------------------------------------------------------------------ */

function makeFlagMesh(map: THREE.Texture, yaw: number): { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial } {
  const geo = new THREE.PlaneGeometry(3.4, 2.1, 22, 8)
  geo.translate(1.7, -1.05, 0)
  const material = new THREE.MeshStandardMaterial({
    name: 'base-flag',
    map,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0,
  })
  const timeUniform = { value: 0 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlagTime = timeUniform
    shader.vertexShader =
      'uniform float uFlagTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
  float fHoist = clamp(uv.x, 0.0, 1.0);
  float fWave = sin(uv.x * 9.0 - uFlagTime * 5.2 + uv.y * 2.2) * 0.32
              + sin(uv.x * 17.0 - uFlagTime * 8.1 + uv.y * 4.4) * 0.09;
  transformed.z += fWave * pow(fHoist, 1.2);
  transformed.y += sin(uv.x * 6.0 - uFlagTime * 3.7) * 0.09 * fHoist;
  transformed.x -= pow(fHoist, 1.4) * (0.1 + 0.08 * sin(uFlagTime * 2.1 + uv.y * 3.0));
`,
      )
  }
  material.customProgramCacheKey = () => 'ironfront-flag'
  material.userData.timeUniform = timeUniform
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'flag-cloth'
  mesh.castShadow = true
  mesh.receiveShadow = false
  mesh.position.set(0.03, 12.35, 0.02)
  mesh.rotation.y = yaw
  return { mesh, material }
}

function buildBaseRing(x: number, z: number, color: number, map: THREE.Texture): { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial } {
  const segments = 160
  const rIn = 29.4
  const rOut = 32.0
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const nx = Math.cos(a)
    const nz = Math.sin(a)
    const ix = x + nx * rIn
    const iz = z + nz * rIn
    const ox = x + nx * rOut
    const oz = z + nz * rOut
    pos.push(ix, terrainHeightAt(ix, iz) + 0.22, iz, ox, terrainHeightAt(ox, oz) + 0.22, oz)
    uv.push(i / segments, 0, i / segments, 1)
    if (i < segments) {
      const a0 = i * 2
      const b0 = a0 + 1
      const c0 = a0 + 2
      const d0 = a0 + 3
      idx.push(a0, c0, b0, b0, c0, d0)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const material = new THREE.MeshBasicMaterial({
    name: 'base-ring',
    map,
    color,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'base-ring'
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  return { mesh, material }
}

/* ------------------------------------------------------------------ *
 * Build props
 * ------------------------------------------------------------------ */

export function buildProps(tex: WorldTextures): PropsSystem {
  const group = new THREE.Group()
  group.name = 'props'

  const rockSys = buildRocks(tex)
  group.add(rockSys.mesh)

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    wood: new THREE.MeshStandardMaterial({ name: 'prop-wood', map: tex.buildings.planks, vertexColors: true, roughness: 0.92, metalness: 0 }),
    stone: new THREE.MeshStandardMaterial({ name: 'prop-stone', map: tex.buildings.stone, vertexColors: true, roughness: 0.93, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ name: 'prop-metal', map: tex.buildings.metal, vertexColors: true, roughness: 0.6, metalness: 0.4 }),
    paint: new THREE.MeshStandardMaterial({ name: 'prop-paint', vertexColors: true, roughness: 0.72, metalness: 0 }),
  }
  const slots: Record<string, BatchSlot> = {
    wood: { material: mats.wood, du: 0.9, dv: 0.42 },
    stone: { material: mats.stone, du: 0.45, dv: 0.45 },
    metal: { material: mats.metal, du: 0.5, dv: 0.5 },
    paint: { material: mats.paint, du: 1, dv: 1 },
  }
  const batch = new GeometryBatch(slots)

  /* ---------- Utility poles along the main roads ---------- */
  const poles: PoleSpot[] = []
  const poleRoads = [0, 1, 6, 2, 3]
  const wireGeoPositions: number[] = []
  const poleHeight = 7.3
  for (const ri of poleRoads) {
    const road = ROADS[ri]
    const samples = samplePolyline(road.points, 38, 16)
    const line: PoleSpot[] = []
    for (const s of samples) {
      const side = 1
      const ox = -s.tz * side
      const oz = s.tx * side
      const off = road.width / 2 + 2.4
      const px = s.x + ox * off
      const pz = s.z + oz * off
      if (!propSpotClear(px, pz, 1.2)) {
        line.push({ x: px, z: pz, y: NaN, tx: s.tx, tz: s.tz, yaw: 0 })
        continue
      }
      const y = terrainHeightAt(px, pz)
      const yaw = Math.atan2(s.tx, s.tz)
      const pole: PoleSpot = { x: px, z: pz, y, tx: s.tx, tz: s.tz, yaw }
      line.push(pole)
      poles.push(pole)
      // pole cylinder, crossarms, insulators
      const base = trs(px, y, pz, 0, yaw, 0)
      const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
        batch.add(key, geo, base.clone().multiply(local), color)
      }
      add('wood', new THREE.CylinderGeometry(0.11, 0.19, poleHeight, 7), trs(0, poleHeight / 2 - 0.25, 0), WOOD_DARK)
      add('wood', new THREE.BoxGeometry(2.0, 0.11, 0.12), trs(0, poleHeight - 0.55, 0), WOOD_DARK)
      add('wood', new THREE.BoxGeometry(1.5, 0.1, 0.11), trs(0, poleHeight - 1.15, 0), WOOD_DARK)
      add('wood', new THREE.BoxGeometry(0.08, 0.9, 0.08), trs(-0.55, poleHeight - 0.9, 0, 0, 0, 0.7), WOOD_DARK)
      add('wood', new THREE.BoxGeometry(0.08, 0.9, 0.08), trs(0.55, poleHeight - 0.9, 0, 0, 0, -0.7), WOOD_DARK)
      for (const ix of [-0.82, 0, 0.82]) {
        add('paint', new THREE.CylinderGeometry(0.06, 0.08, 0.18, 6), trs(ix, poleHeight - 0.4, 0), [0.62, 0.72, 0.72])
      }
    }
    // wires between consecutive valid pole spots
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]
      const b = line[i + 1]
      if (Number.isNaN(a.y) || Number.isNaN(b.y)) continue
      const span = Math.hypot(b.x - a.x, b.z - a.z)
      if (span > 70) continue
      for (const off of [-0.82, 0, 0.82]) {
        const aOff = new THREE.Vector3(off, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw)
        const bOff = new THREE.Vector3(off, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw)
        const ax = a.x + aOff.x
        const az = a.z + aOff.z
        const bx = b.x + bOff.x
        const bz = b.z + bOff.z
        const ay = a.y + poleHeight - 0.32
        const by = b.y + poleHeight - 0.32
        const sag = 1.5 + span * 0.012
        const segs = 9
        for (let k = 0; k < segs; k++) {
          const t0 = k / segs
          const t1 = (k + 1) / segs
          const y0 = ay + (by - ay) * t0 - sag * 4 * t0 * (1 - t0)
          const y1 = ay + (by - ay) * t1 - sag * 4 * t1 * (1 - t1)
          wireGeoPositions.push(ax + (bx - ax) * t0, y0, az + (bz - az) * t0, ax + (bx - ax) * t1, y1, az + (bz - az) * t1)
        }
      }
    }
  }

  let wireMat: THREE.LineBasicMaterial | null = null
  if (wireGeoPositions.length > 0) {
    const wg = new THREE.BufferGeometry()
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wireGeoPositions, 3))
    wg.computeBoundingSphere()
    wireMat = new THREE.LineBasicMaterial({ name: 'power-wires', color: 0x1d1b18, transparent: true, opacity: 0.82 })
    const wires = new THREE.LineSegments(wg, wireMat)
    wires.name = 'power-wires'
    wires.frustumCulled = false
    group.add(wires)
  }

  /* ---------- Boundary markers ---------- */
  const lim = MAP_HALF - 7
  // paint slot expects uv; merge markers via batch using paint (remap=true adds uv)
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 16; i++) {
      const t = -lim + (i / 16) * lim * 2
      for (const swapped of [false, true]) {
        const x = swapped ? t : side * lim
        const z = swapped ? side * lim : t
        const y = terrainHeightAt(x, z)
        const bands: Array<[number, number, Rgb3]> = [
          [0.34, 0.32, [0.72, 0.16, 0.12]],
          [0.62, 0.32, [0.88, 0.86, 0.8]],
          [0.9, 0.32, [0.72, 0.16, 0.12]],
        ]
        for (const [by, bh, col] of bands) {
          batch.add('paint', new THREE.BoxGeometry(0.14, bh, 0.14), trs(x, y + by, z), col)
        }
      }
    }
  }

  /* ---------- Base flags + capture rings ---------- */
  const flagMats: THREE.MeshStandardMaterial[] = []
  const ringMats: THREE.MeshBasicMaterial[] = []
  for (const team of ['ally', 'enemy'] as const) {
    const base = BASES[team]
    const by = terrainHeightAt(base.x, base.z)
    const yaw = team === 'ally' ? 0.55 : 2.35
    const root = new THREE.Group()
    root.name = `base-${team}`
    root.position.set(base.x, by, base.z)
    // plinth and pole
    const poleBase = trs(base.x, by, base.z, 0, yaw, 0)
    const addPole = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3) => {
      batch.add(key, geo, poleBase.clone().multiply(local), color)
    }
    addPole('stone', new THREE.CylinderGeometry(0.45, 0.62, 1.3, 8), trs(0, 0.45, 0), STONE)
    addPole('stone', new THREE.BoxGeometry(1.4, 0.24, 1.4), trs(0, 0.9, 0), [0.74, 0.71, 0.64])
    addPole('metal', new THREE.CylinderGeometry(0.055, 0.11, 12.6, 8), trs(0, 6.2, 0), [0.36, 0.34, 0.3])
    addPole('metal', new THREE.SphereGeometry(0.17, 8, 6), trs(0, 12.55, 0), [0.74, 0.62, 0.34])
    addPole('stone', new THREE.CylinderGeometry(0.28, 0.34, 0.3, 8), trs(0, 1.12, 0), [0.8, 0.77, 0.7])
    const flag = makeFlagMesh(team === 'ally' ? tex.flagAlly : tex.flagEnemy, yaw)
    root.add(flag.mesh)
    flagMats.push(flag.material)
    group.add(root)

    const ring = buildBaseRing(base.x, base.z, team === 'ally' ? 0xffd45e : 0xff5a48, tex.baseRing)
    group.add(ring.mesh)
    ringMats.push(ring.material)
  }

  /* ---------- Signposts ---------- */
  const signSpecs: Array<{ x: number; z: number; label: string; arrow: 'left' | 'right' | 'up'; yaw: number }> = [
    { x: -116, z: 102, label: 'МАЛИНОВКА', arrow: 'left', yaw: 0.2 },
    { x: 54, z: -70, label: 'МЕЛЬНИЦА', arrow: 'right', yaw: 2.8 },
    { x: 204, z: 166, label: 'ПЕРЕПРАВА', arrow: 'left', yaw: -0.9 },
    { x: -258, z: -44, label: 'МОСТ', arrow: 'up', yaw: 0.9 },
  ]
  const signTextures: THREE.Texture[] = []
  const signMats: THREE.MeshStandardMaterial[] = []
  for (const sp of signSpecs) {
    let sx = sp.x
    let sz = sp.z
    if (!propSpotClear(sx, sz, 0.6)) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        const tx = sp.x + Math.cos(a) * 3
        const tz = sp.z + Math.sin(a) * 3
        if (propSpotClear(tx, tz, 0.6)) {
          sx = tx
          sz = tz
          break
        }
      }
    }
    const sy = terrainHeightAt(sx, sz)
    const base = trs(sx, sy, sz, 0, sp.yaw, 0)
    batch.add('wood', new THREE.BoxGeometry(0.13, 2.7, 0.13), base.clone().multiply(trs(0, 1.25, 0)), WOOD_DARK)
    batch.add('wood', new THREE.BoxGeometry(1.6, 0.68, 0.07), base.clone().multiply(trs(0, 2.0, 0.06)), WOOD)
    const signTex = createSignTexture(sp.label, sp.arrow)
    signTextures.push(signTex)
    const signMat = new THREE.MeshStandardMaterial({
      name: 'sign-face',
      map: signTex,
      roughness: 0.85,
      metalness: 0,
    })
    signMats.push(signMat)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.64), signMat)
    face.rotation.y = sp.yaw
    // plane local +Z faces world (sin yaw, 0, cos yaw); offset along it
    face.position.set(sx + Math.sin(sp.yaw) * 0.11, sy + 2.0, sz + Math.cos(sp.yaw) * 0.11)
    face.castShadow = false
    face.name = 'sign-face'
    group.add(face)
  }

  const propMeshes = batch.build('props', true, true)
  for (const m of propMeshes) group.add(m)

  return {
    group,
    update(time) {
      for (const m of flagMats) {
        const tu = m.userData.timeUniform as { value: number } | undefined
        if (tu) tu.value = time
      }
    },
    dispose() {
      const geos = new Set<THREE.BufferGeometry>()
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) geos.add(obj.geometry)
      })
      for (const g of geos) g.dispose()
      for (const child of [...group.children]) group.remove(child)
      for (const m of flagMats) m.dispose()
      for (const m of ringMats) m.dispose()
      for (const m of signMats) m.dispose()
      for (const t of signTextures) t.dispose()
      for (const k of Object.keys(mats)) mats[k].dispose()
      rockSys.material.dispose()
      if (wireMat) wireMat.dispose()
    },
  }
}
