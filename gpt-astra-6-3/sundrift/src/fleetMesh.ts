import * as T from 'three'

export type V = [number, number, number]
type Station = [z: number, halfWidth: number, bottom: number, top: number]
type Profile = [width: number, height: number, color: number]
const unitBox = new T.BoxGeometry()
const unitRod = new T.CylinderGeometry(1, 1, 1, 12)
const unitBall = new T.SphereGeometry(1, 12, 8)
const shape = new T.Object3D(),
  v = new T.Vector3(),
  up = new T.Vector3(0, 1, 0)

// One indexed batch per finish. The longitudinal stations describe a varying
// section from bow to stern. Separate hard creases at each strake, but smooth
// the normals along the length of the hull.
export class Laminate {
  private xyz: number[] = []
  private rgb: number[] = []
  private indices: number[] = []
  private color = new T.Color()
  get count() {
    return this.xyz.length / 3
  }
  private point(x: number, y: number, z: number, tint: number, light = 1) {
    this.xyz.push(x, y, z)
    const c = this.color.setHex(tint)
    this.rgb.push(c.r * light, c.g * light, c.b * light)
  }
  private tri(a: number, b: number, c: number, sign: number) {
    if (sign > 0) this.indices.push(a, b, c)
    else this.indices.push(a, c, b)
  }
  sweep(rows: Station[], profile: Profile[], cap: number, offset = 0) {
    for (const s of [-1, 1]) {
      for (let i = 1; i < profile.length; i++) {
        for (let j = 0; j < rows.length; j++) {
          const [z, w, low, high] = rows[j]
          for (const [x, h] of [profile[i - 1], profile[i]])
            this.point(offset + s * w * x, low + (high - low) * h, z, profile[i][2], 0.71 + 0.29 * h)
          if (j) {
            const k = this.count - 4
            this.tri(k, k + 1, k + 3, s)
            this.tri(k, k + 3, k + 2, s)
          }
        }
      }
      for (const end of [-1, 1]) {
        const [z, w, low, high] = rows[end < 0 ? 0 : rows.length - 1]
        const first = this.count
        for (const [x, h] of profile)
          this.point(offset + s * w * x, low + (high - low) * h, z, cap, 0.58 + 0.42 * h)
        for (let i = 1; i < profile.length - 1; i++) this.tri(first, first + i, first + i + 1, s * end)
      }
    }
  }
  private stamp(geo: T.BufferGeometry, c: number) {
    const a = geo.getAttribute('position'),
      start = this.count
    shape.updateMatrix()
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(shape.matrix)
      this.point(v.x, v.y, v.z, c)
    }
    const index = geo.index!
    for (let i = 0; i < index.count; i++) this.indices.push(start + index.getX(i))
  }
  box(c: number, p: V, size: V, rx = 0, ry = 0, rz = 0) {
    shape.position.set(...p)
    shape.scale.set(...size)
    shape.rotation.set(rx, ry, rz, 'YXZ')
    this.stamp(unitBox, c)
  }
  pod(c: number, p: V, size: V, rx = 0, ry = 0, rz = 0) {
    shape.position.set(...p)
    shape.scale.set(...size)
    shape.rotation.set(rx, ry, rz, 'YXZ')
    this.stamp(unitBall, c)
  }
  rod(c: number, a: V, b: V, r: number) {
    shape.position.set(...a)
    v.set(...b).sub(shape.position)
    shape.position.addScaledVector(v, 0.5)
    shape.scale.set(r, v.length(), r)
    shape.quaternion.setFromUnitVectors(up, v.normalize())
    this.stamp(unitRod, c)
  }
  mesh(name: string, material: T.Material) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, material)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = !(material instanceof T.MeshBasicMaterial)
    return mesh
  }
}

// Segments run clockwise from the top edge. Use the same numerals on the
// transom, the side number plaques and the digital instrument cluster.
export const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
export const segments = [
  [0, 1],
  [0.5, 0.5],
  [0.5, -0.5],
  [0, -1],
  [-0.5, -0.5],
  [-0.5, 0.5],
  [0, 0],
]
