import { BufferGeometry, Float32BufferAttribute, Color, Vector3 } from 'three'

export const p = (x: number, y: number, z: number) => new Vector3(x, y, z)
const Y = p(0, 1, 0),
  Z = p(0, 0, 1)
const white = 0xffffff

/** World axes, atlas dimensions and texture coordinates use a shared convention. */
export type Tile = readonly [number, number, number, number]
const full: Tile = [0, 0, 2048, 2048]

/** Collect the static pieces into one geometry per material. */
export class Batch {
  industrial: boolean

  constructor(industrial = false) {
    this.industrial = industrial
  }

  positions: number[] = []
  normals: number[] = []
  colors: number[] = []
  uv: number[] = []
  indices: number[] = []

  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, tint: number, tile: Tile = full) {
    const i = this.positions.length / 3
    // Crossing diagonals also handles a triangular cap with a collapsed edge.
    const n = c.clone().sub(a).cross(d.clone().sub(b)).normalize()
    const color = new Color(tint)
    for (const v of [a, b, c, d]) {
      this.positions.push(v.x, v.y, v.z)
      this.normals.push(n.x, n.y, n.z)
      const ao = 0.58 + 0.42 * Math.min(1, Math.max(0, v.y) * 1.48)
      this.colors.push(color.r * ao, color.g * ao, color.b * ao)
      if (this.industrial) {
        const u = Math.abs(n.x) > 0.7 ? v.z : v.x
        const t = Math.abs(n.y) > 0.7 ? v.z : v.y
        this.uv.push(u * 0.225, t * 0.225)
      }
    }
    if (!this.industrial) {
      const u = tile[0] / 2048,
        v = 1 - tile[1] / 2048,
        u1 = u + tile[2] / 2048,
        v1 = v - tile[3] / 2048
      this.uv.push(u, v1, u1, v1, u1, v, u, v)
    }
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }

  face(center: Vector3, right: Vector3, up: Vector3, color = white, tile?: Tile) {
    const a = center.clone().addScaledVector(right, -0.5).addScaledVector(up, -0.5)
    const b = a.clone().add(right)
    this.quad(a, b, b.clone().add(up), a.clone().add(up), color, tile)
  }

  solid(center: Vector3, right: Vector3, up: Vector3, depth: Vector3, color: number) {
    for (const [r, u, f] of [
      [right, up, depth],
      [depth, right, up],
      [up, depth, right],
    ]) {
      this.face(center.clone().addScaledVector(f, 0.5), r, u, color)
      this.face(center.clone().addScaledVector(f, -0.5), r.clone().negate(), u, color)
    }
  }

  block(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    this.solid(p(x, y, z), p(w, 0, 0), p(0, h, 0), p(0, 0, d), color)
  }

  beam(a: Vector3, b: Vector3, width: number, color: number, thickness = width) {
    const delta = b.clone().sub(a)
    const normal = delta
      .clone()
      .cross(Math.abs(delta.y) > 0.99 * delta.length() ? Z : Y)
      .normalize()
    const up = normal.clone().cross(delta).normalize()
    this.solid(a.clone().lerp(b, 0.5), delta, up.multiplyScalar(thickness), normal.multiplyScalar(width), color)
  }

  ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number, color: number) {
    const pos = (u: number, v: number) =>
      p(x + rx * Math.cos(u) * Math.cos(v), y + ry * Math.sin(v), z + rz * Math.sin(u) * Math.cos(v))
    const step = Math.PI / 6
    for (let i = 0; i < 12; i++)
      for (let j = -3; j < 3; j++) {
        this.quad(
          pos((i + 1) * step, j * step),
          pos(i * step, j * step),
          pos(i * step, (j + 1) * step),
          pos((i + 1) * step, (j + 1) * step),
          color,
        )
      }
  }

  finish() {
    const geom = new BufferGeometry()
    const attributes = { position: this.positions, normal: this.normals, color: this.colors, uv: this.uv }
    for (const [name, values] of Object.entries(attributes))
      geom.setAttribute(name, new Float32BufferAttribute(values, name === 'uv' ? 2 : 3))
    geom.setIndex(this.indices)
    return geom
  }
}

export function seeded(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
