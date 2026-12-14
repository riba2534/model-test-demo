import { BufferGeometry, Color, Float32BufferAttribute, Material, Mesh } from 'three'
import { plaster, SIZE, type Patch } from './cityAtlas'

type Corner = [x: number, z: number]
const ink = new Color()

/** Static masonry and trim are baked together in spatial chunks, independent of
 * the number of shop fronts, balconies or window panes in a block. */
export class DistrictMesh {
  private vertices: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private texcoord: number[] = []
  private triangles: number[] = []
  private x = 0
  private z = 0
  private sin = 0
  private cos = 1

  // Face a building's local +Z toward the street.
  at(x: number, z: number, side = 0) {
    this.x = x
    this.z = z
    this.cos = [1, 0, -1, 0][side]
    this.sin = [0, 1, 0, -1][side]
    return this
  }

  private point(x: number, y: number, z: number, u: number, v: number, light: number) {
    this.vertices.push(this.x + this.cos * x + this.sin * z, y, this.z - this.sin * x + this.cos * z)
    this.texcoord.push(u / SIZE, 1 - v / SIZE)
    this.colors.push(ink.r * light, ink.g * light, ink.b * light)
  }

  private quad(nx: number, ny: number, nz: number) {
    const k = this.vertices.length / 3 - 4
    this.triangles.push(k, k + 1, k + 2, k + 2, k + 3, k)
    for (let i = 0; i < 4; i++)
      this.normals.push(this.cos * nx + this.sin * nz, ny, -this.sin * nx + this.cos * nz)
  }

  // Split at atlas boundaries rather than allowing UVs to cross into adjacent art.
  private wall(
    [ax, az]: Corner,
    [bx, bz]: Corner,
    y: number,
    h: number,
    tile: Patch,
    color: number,
    repeat: number,
    rows: number,
    light = 1
  ) {
    const [u, v, w, d] = tile
    const dx = bx - ax,
      dz = bz - az,
      inv = 1 / Math.hypot(dx, dz)
    ink.setHex(color)
    for (let i = 0; i < repeat; i++)
      for (let j = 0; j < rows; j++) {
        const t = Math.min(1, repeat - i),
          s = Math.min(1, rows - j)
        const x1 = ax + (dx * i) / repeat,
          x2 = ax + (dx * (i + t)) / repeat
        const z1 = az + (dz * i) / repeat,
          z2 = az + (dz * (i + t)) / repeat
        const b = y + (j * h) / rows,
          top = y + ((j + s) * h) / rows
        const ao = b < 0.18 ? 0.51 : 1
        this.point(x1, b, z1, u + 1, v + d - 1, light * ao)
        this.point(x2, b, z2, u + w * t - 1, v + d - 1, light * ao)
        this.point(x2, top, z2, u + w * t - 1, v + d * (1 - s) + 1, light)
        this.point(x1, top, z1, u + 1, v + d * (1 - s) + 1, light)
        this.quad(-dz * inv, 0, dx * inv)
      }
  }

  panel(x: number, y: number, z: number, w: number, h: number, tile: Patch, color = 0xffffff, light = 1) {
    this.wall([x - w / 2, z], [x + w / 2, z], y, h, tile, color, 1, 1, light)
  }

  // Cast-metal rim, bracket and a printed face visible to each direction
  // of pedestrian traffic. The bracket starts inside the pilaster.
  shopSign(x: number, z: number, tile: Patch) {
    this.slab(x, 3.98, z + 0.69, 0.084, 0.077, 0.88, 0x403631)
    this.slab(x, 2.78, z + 0.8, 0.117, 1.22, 0.56, 0xc38d51)
    for (const dir of [-1, 1]) {
      const edge = x + dir * 0.064
      this.wall(
        [edge, z + 0.8 + 0.253 * dir],
        [edge, z + 0.8 - 0.253 * dir],
        2.82,
        1.12,
        tile,
        0xffffff,
        1,
        1,
        1.43
      )
    }
  }

  // Three exposed faces; the head, sill and glazing hide the remainder.
  mullion(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const a = x - w / 2,
      b = x + w / 2
    this.wall([a, z], [a, z + d], y, h, plaster, color, 1, 1, 0.64)
    this.wall([b, z + d], [b, z], y, h, plaster, color, 1, 1, 0.64)
    this.panel(x, y, z + d, w, h, plaster, color)
  }

  private cap(corners: Corner[], y: number, up: number, color: number) {
    ink.setHex(color)
    const start = this.vertices.length / 3,
      light = up > 0 ? 0.93 : 0.61
    for (const [x, z] of corners) {
      this.point(x, y, z, 260 + x, 260 + z, light)
      this.normals.push(0, up, 0)
    }
    for (let i = 1; i < corners.length - 1; i++) {
      this.triangles.push(start, start + i + (up === 1 ? 0 : 1), start + i + (up === 1 ? 1 : 0))
    }
  }

  // The radius is real geometry, so the horizontal concrete bands and balcony
  // rails of the beachfront hotels remain round in silhouette.
  slab(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    radius = 0,
    tile: Patch = plaster,
    module = 0,
    rows = 1
  ) {
    const hw = w / 2,
      hd = d / 2
    const corners: Corner[] = []
    if (radius > 0) {
      const steps = radius > 4 ? 6 : 4
      for (let j = 0; j < 4; j++) {
        const cx = x + (j < 2 ? 1 : -1) * (hw - radius)
        const cz = z + (j === 0 || j === 3 ? 1 : -1) * (hd - radius)
        for (let i = 0; i <= steps; i++) {
          const a = (Math.PI / 2) * (j + i / steps)
          corners.push([cx + Math.sin(a) * radius, cz + Math.cos(a) * radius])
        }
      }
    } else corners.push([x - hw, z + hd], [x + hw, z + hd], [x + hw, z - hd], [x - hw, z - hd])
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i],
        b = corners[(i + 1) % corners.length]
      const repeat = module ? Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / module)) / 4 : 1
      this.wall(a, b, y, h, tile, color, repeat, rows)
    }
    this.cap(corners, y + h, 1, color)
    if (y > 0.12) this.cap(corners, y, -1, color)
  }

  canopy(x: number, y: number, z: number, w: number, d: number, drop: number, tile: Patch, color: number) {
    const [u, v, a, b] = tile
    const nx = drop / Math.hypot(d, drop),
      ny = d / Math.hypot(d, drop)
    const left = x - w / 2,
      right = x + w / 2
    ink.setHex(color)
    this.point(left, y - drop, z + d, u + 2, v + b - 2, 1)
    this.point(right, y - drop, z + d, u + a - 2, v + b - 2, 1)
    this.point(right, y, z, u + a - 2, v + 2, 1)
    this.point(left, y, z, u + 2, v + 2, 1)
    this.quad(0, ny, nx)
    // The lining has separate normals and a darker tint when seen from below.
    this.point(left, y, z, u + 2, v + 2, 0.58)
    this.point(right, y, z, u + a - 2, v + 2, 0.58)
    this.point(right, y - drop, z + d, u + a - 2, v + b - 2, 0.58)
    this.point(left, y - drop, z + d, u + 2, v + b - 2, 0.58)
    this.quad(0, -ny, -nx)
    for (const s of [-1, 1]) {
      const start = this.vertices.length / 3
      const edge = s < 0 ? left : right
      this.point(edge, y - drop, z, u + 2, v + b - 2, 0.74)
      this.point(edge, y - drop, z + d, u + a - 2, v + b - 2, 0.74)
      this.point(edge, y, z, u + 2, v + 2, 0.74)
      for (let i = 0; i < 3; i++) this.normals.push(s * this.cos, 0, -s * this.sin)
      this.triangles.push(start, start + (s < 0 ? 1 : 2), start + (s < 0 ? 2 : 1))
    }
    this.wall([left, z + d], [right, z + d], y - drop - 0.24, 0.245, tile, color, 1, 1)
    this.wall([right, z + d], [left, z + d], y - drop - 0.24, 0.245, tile, color, 1, 1, 0.52)
    this.wall([right, z + d], [right, z], y - drop - 0.24, 0.24, plaster, color, 1, 1)
    this.wall([left, z], [left, z + d], y - drop - 0.24, 0.24, plaster, color, 1, 1)
    this.panel(x, y - drop - 0.21, z + d + 0.006, w, 0.018, plaster, 0xffe7b0)
  }

  finish(mat: Material, shadow = true) {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(this.vertices, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(this.texcoord, 2))
    geo.setIndex(this.triangles)
    geo.computeBoundingSphere()
    const mesh = new Mesh(geo, mat)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    return mesh
  }
}
