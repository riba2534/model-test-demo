import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface BatchSlot {
  material: THREE.Material
  /** uv repeats per metre horizontally */
  du: number
  /** uv repeats per metre vertically */
  dv: number
}

export type Rgb3 = [number, number, number]

/** Remap box-like UVs from local position/normal so texture density stays uniform in metres. */
export function remapBoxUv(geo: THREE.BufferGeometry, du: number, dv: number): void {
  const pos = geo.getAttribute('position')
  const nrm = geo.getAttribute('normal')
  let uv = geo.getAttribute('uv')
  if (!uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2))
    uv = geo.getAttribute('uv') as THREE.BufferAttribute
  }
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i)
    const py = pos.getY(i)
    const pz = pos.getZ(i)
    const nx = Math.abs(nrm.getX(i))
    const ny = Math.abs(nrm.getY(i))
    const nz = Math.abs(nrm.getZ(i))
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, px * du, pz * du)
    } else if (nx >= nz) {
      uv.setXY(i, pz * du, py * dv)
    } else {
      uv.setXY(i, px * du, py * dv)
    }
  }
  uv.needsUpdate = true
}

/**
 * Collects geometry per material and merges each bucket into a single Mesh.
 * Keeps draw calls tiny while allowing arbitrary procedural detail.
 */
export class GeometryBatch {
  private slots: Record<string, BatchSlot>
  private bucket = new Map<string, THREE.BufferGeometry[]>()

  constructor(slots: Record<string, BatchSlot>) {
    this.slots = slots
  }

  add(key: string, geo: THREE.BufferGeometry, matrix: THREE.Matrix4, color: Rgb3, remap = true): void {
    const slot = this.slots[key]
    if (!slot) throw new Error(`GeometryBatch: unknown slot ${key}`)
    let g: THREE.BufferGeometry
    if (geo.index) {
      g = geo.toNonIndexed()
      geo.dispose()
    } else {
      g = geo
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    if (remap) remapBoxUv(g, slot.du, slot.dv)
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
    }
    g.applyMatrix4(matrix)
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') g.deleteAttribute(name)
    }
    const count = g.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color[0]
      colors[i * 3 + 1] = color[1]
      colors[i * 3 + 2] = color[2]
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    let list = this.bucket.get(key)
    if (!list) {
      list = []
      this.bucket.set(key, list)
    }
    list.push(g)
  }

  build(name: string, castShadow = true, receiveShadow = true): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = []
    for (const [key, list] of this.bucket) {
      if (list.length === 0) continue
      const merged = mergeGeometries(list, false)
      for (const g of list) g.dispose()
      if (!merged) throw new Error(`GeometryBatch: merge failed for ${name}/${key}`)
      merged.computeBoundingSphere()
      merged.computeBoundingBox()
      const mesh = new THREE.Mesh(merged, this.slots[key].material)
      mesh.name = `${name}-${key}`
      mesh.castShadow = castShadow
      mesh.receiveShadow = receiveShadow
      mesh.frustumCulled = false
      meshes.push(mesh)
    }
    this.bucket.clear()
    return meshes
  }
}

/** Local transform matrix built from translation + YXZ euler rotation. */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
  const m = new THREE.Matrix4()
  const e = new THREE.Euler(rx, ry, rz, 'YXZ')
  const q = new THREE.Quaternion().setFromEuler(e)
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1))
  return m
}

/** Scale UVs of an existing geometry (for shape/extrude geometries whose uv is in metres). */
export function scaleUv(geo: THREE.BufferGeometry, su: number, sv: number): void {
  const uv = geo.getAttribute('uv')
  if (!uv) return
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  uv.needsUpdate = true
}
