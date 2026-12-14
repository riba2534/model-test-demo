import * as THREE from 'three'
import { WATER_LEVEL } from '../config.ts'
import { BRIDGES, terrainHeightAt, bridgeHeightAt } from './heightfield.ts'
import type { BridgeDef } from './heightfield.ts'
import type { WorldTextures } from './textures.ts'
import { GeometryBatch, trs, type BatchSlot, type Rgb3 } from './batch.ts'
import { bridgePierPositions } from './worldMath.ts'

export interface BridgeSystem {
  group: THREE.Group
  dispose(): void
}

const STONE_RAIL: Rgb3 = [0.84, 0.8, 0.72]
const STONE_DECK: Rgb3 = [0.72, 0.69, 0.62]
const STONE_PIER: Rgb3 = [0.66, 0.64, 0.58]
const IRON: Rgb3 = [0.28, 0.27, 0.25]

function buildDeckGeometry(b: BridgeDef, segments: number): THREE.BufferGeometry {
  const ax = Math.sin(b.yaw)
  const az = Math.cos(b.yaw)
  const lx = Math.cos(b.yaw)
  const lz = -Math.sin(b.yaw)
  const cols = 2
  const rows = segments + 1
  const pos = new Float32Array(rows * (cols + 1) * 3)
  const uv = new Float32Array(rows * (cols + 1) * 2)
  const idx: number[] = []
  for (let r = 0; r < rows; r++) {
    const s = -b.halfLength + (2 * b.halfLength * r) / segments
    const h = bridgeHeightAt(b, s) + 0.012
    for (let c = 0; c <= cols; c++) {
      const u = -b.halfWidth + (2 * b.halfWidth * c) / cols
      const k = (r * (cols + 1) + c) * 3
      pos[k] = b.x + ax * s + lx * u
      pos[k + 1] = h
      pos[k + 2] = b.z + az * s + lz * u
      const ku = (r * (cols + 1) + c) * 2
      uv[ku] = (u + 8) * 0.32
      uv[ku + 1] = (s + 34) * 0.32
    }
  }
  const stride = cols + 1
  for (let r = 0; r < segments; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c
      const b2 = a + 1
      const cc = a + stride
      const d = cc + 1
      idx.push(a, cc, b2, b2, cc, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

export function buildBridges(tex: WorldTextures): BridgeSystem {
  const group = new THREE.Group()
  group.name = 'bridges'

  const mats: Record<string, THREE.MeshStandardMaterial> = {
    stone: new THREE.MeshStandardMaterial({ name: 'bridge-stone', map: tex.buildings.stone, vertexColors: true, roughness: 0.92, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ name: 'bridge-metal', map: tex.buildings.metal, vertexColors: true, roughness: 0.58, metalness: 0.45 }),
    deck: new THREE.MeshStandardMaterial({ name: 'bridge-deck', map: tex.ground.cobble.map, color: 0xc7c2b6, roughness: 0.82, metalness: 0 }),
  }
  const slots: Record<string, BatchSlot> = {
    stone: { material: mats.stone, du: 0.45, dv: 0.45 },
    metal: { material: mats.metal, du: 0.5, dv: 0.5 },
  }
  const batch = new GeometryBatch(slots)
  const deckGeos: THREE.BufferGeometry[] = []

  for (const b of BRIDGES) {
    const frame = trs(b.x, 0, b.z, 0, b.yaw, 0)
    const add = (key: string, geo: THREE.BufferGeometry, local: THREE.Matrix4, color: Rgb3, remap = true) => {
      batch.add(key, geo, frame.clone().multiply(local), color, remap)
    }
    // buildDeckGeometry already emits world-space vertices; do not apply the bridge frame again
    const deckGeo = buildDeckGeometry(b, 68)
    deckGeos.push(deckGeo)

    // deck slab body + fascia
    const seg = 2
    const nSeg = Math.round((b.halfLength * 2) / seg)
    for (let i = 0; i < nSeg; i++) {
      const s0 = -b.halfLength + i * seg
      const s1 = s0 + seg
      const sm = (s0 + s1) / 2
      const h0 = bridgeHeightAt(b, s0)
      const h1 = bridgeHeightAt(b, s1)
      const dy = h1 - h0
      const pitch = -Math.atan2(dy, seg)
      const hm = (h0 + h1) / 2
      // structural slab beneath the paving
      add('stone', new THREE.BoxGeometry(16, 0.5, seg + 0.06), trs(0, hm - 0.26, sm, pitch, 0, 0), STONE_DECK)
      // decorative kerb strips just inside the railings
      for (const side of [-1, 1]) {
        add('stone', new THREE.BoxGeometry(0.45, 0.26, seg + 0.06), trs(side * 7.45, hm + 0.1, sm, pitch, 0, 0), STONE_DECK)
      }
    }

    // railings: posts every ~2.6m and two continuous rails per side
    const postStep = 2.6
    const postCount = Math.floor((b.halfLength * 2) / postStep)
    for (const side of [-1, 1]) {
      const ux = side * 7.8
      for (let i = 0; i <= postCount; i++) {
        const s = -b.halfLength + (i / postCount) * b.halfLength * 2
        const h = bridgeHeightAt(b, s)
        add('stone', new THREE.BoxGeometry(0.32, 1.08, 0.32), trs(ux, h + 0.54, s), STONE_RAIL)
        add('metal', new THREE.BoxGeometry(0.4, 0.09, 0.4), trs(ux, h + 1.12, s), IRON)
      }
      for (let i = 0; i < postCount; i++) {
        const s0 = -b.halfLength + (i / postCount) * b.halfLength * 2
        const s1 = -b.halfLength + ((i + 1) / postCount) * b.halfLength * 2
        const sm = (s0 + s1) / 2
        const h0 = bridgeHeightAt(b, s0)
        const h1 = bridgeHeightAt(b, s1)
        const len = Math.hypot(s1 - s0, h1 - h0)
        const pitch = -Math.atan2(h1 - h0, s1 - s0)
        const hm = (h0 + h1) / 2
        // top rail and mid rail
        add('metal', new THREE.BoxGeometry(0.14, 0.13, len), trs(ux, hm + 1.0, sm, pitch, 0, 0), IRON)
        add('metal', new THREE.BoxGeometry(0.1, 0.1, len), trs(ux, hm + 0.55, sm, pitch, 0, 0), IRON)
        // thin vertical balusters
        const bal = Math.max(1, Math.round(len / 0.65))
        for (let k = 1; k < bal; k++) {
          const t = k / bal
          const ss = s0 + (s1 - s0) * t
          const hh = bridgeHeightAt(b, ss)
          add('metal', new THREE.BoxGeometry(0.055, 0.52, 0.055), trs(ux, hh + 0.58, ss), IRON)
        }
      }
    }

    // piers dropping to the river bed
    const pierS = bridgePierPositions(b)
    for (const s of pierS) {
      const deckY = bridgeHeightAt(b, s)
      const ax = Math.sin(b.yaw)
      const az = Math.cos(b.yaw)
      const wx = b.x + ax * s
      const wz = b.z + az * s
      const bedY = terrainHeightAt(wx, wz) - 0.7
      const topY = deckY - 0.78
      if (topY - bedY < 0.4) continue
      // cross-beam under the slab
      add('stone', new THREE.BoxGeometry(15.2, 0.62, 2.15), trs(0, deckY - 0.72, s), [0.7, 0.67, 0.6])
      // three stone columns
      for (const cx of [-4.9, 0, 4.9]) {
        const h = topY - bedY
        add('stone', new THREE.BoxGeometry(1.85, h, 1.75), trs(cx, bedY + h / 2, s), STONE_PIER)
        // pointed cutwaters on both faces
        const cw = new THREE.CylinderGeometry(0.88, 0.95, h, 4)
        cw.rotateY(Math.PI / 4)
        add('stone', cw, trs(cx, bedY + h / 2, s - 0.95, 0, 0, 0), [0.62, 0.62, 0.54])
        const cw2 = new THREE.CylinderGeometry(0.88, 0.95, h, 4)
        cw2.rotateY(Math.PI / 4)
        add('stone', cw2, trs(cx, bedY + h / 2, s + 0.95), [0.62, 0.62, 0.54])
        // pier cap
        add('stone', new THREE.BoxGeometry(2.15, 0.28, 2.05), trs(cx, topY + 0.1, s), [0.76, 0.73, 0.65])
      }
      // low flow deflector at the waterline
      const wl = WATER_LEVEL
      add('stone', new THREE.BoxGeometry(11.8, 0.45, 2.5), trs(0, wl - 0.15, s), [0.55, 0.56, 0.5])
    }

    // abutments at both ends
    for (const side of [-1, 1]) {
      const s = side * (b.halfLength - 1.4)
      const h = bridgeHeightAt(b, s)
      add('stone', new THREE.BoxGeometry(16.8, 2.4, 3.0), trs(0, h - 1.35, s), [0.74, 0.71, 0.64])
      for (const sx of [-1, 1]) {
        add('stone', new THREE.BoxGeometry(0.9, 2.6, 4.2), trs(sx * 8.2, h - 0.9, s + side * 1.0), [0.72, 0.69, 0.62])
      }
    }
  }

  // merge deck geometry (both bridges share one mesh)
  const merged = mergeDeck(deckGeos)
  const deckMesh = new THREE.Mesh(merged, mats.deck)
  deckMesh.name = 'bridge-decks'
  deckMesh.receiveShadow = true
  deckMesh.castShadow = true
  deckMesh.frustumCulled = false
  group.add(deckMesh)

  const meshes = batch.build('bridges', true, true)
  for (const m of meshes) group.add(m)

  return {
    group,
    dispose() {
      for (const child of [...group.children]) {
        group.remove(child)
        if (child instanceof THREE.Mesh) child.geometry.dispose()
      }
      for (const k of Object.keys(mats)) mats[k].dispose()
    },
  }
}

function mergeDeck(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // small local merge of indexed geometries with identical attributes
  let totalVerts = 0
  let totalIdx = 0
  for (const g of geos) {
    totalVerts += g.getAttribute('position').count
    totalIdx += g.index ? g.index.count : g.getAttribute('position').count
  }
  const pos = new Float32Array(totalVerts * 3)
  const nrm = new Float32Array(totalVerts * 3)
  const uv = new Float32Array(totalVerts * 2)
  const idx = new Uint32Array(totalIdx)
  let vOff = 0
  let iOff = 0
  for (const g of geos) {
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const u = g.getAttribute('uv')
    pos.set(p.array as Float32Array, vOff * 3)
    nrm.set(n.array as Float32Array, vOff * 3)
    uv.set(u.array as Float32Array, vOff * 2)
    const gi = g.index
    if (gi) {
      for (let k = 0; k < gi.count; k++) idx[iOff + k] = gi.getX(k) + vOff
      iOff += gi.count
    } else {
      for (let k = 0; k < p.count; k++) idx[iOff + k] = vOff + k
      iOff += p.count
    }
    vOff += p.count
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  out.setIndex(new THREE.BufferAttribute(idx, 1))
  out.computeBoundingSphere()
  return out
}
