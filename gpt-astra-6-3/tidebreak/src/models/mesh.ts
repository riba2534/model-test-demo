import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Float32BufferAttribute,
  IcosahedronGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  RGBAFormat,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const black = 0x111722,
  dark = 0x222d3b,
  slate = 0x415162,
  steel = 0x7d8a97
export const orange = 0xff5a13,
  frost = 0xd4dcda,
  cyan = 0x47faff
export type Point = [number, number, number]
type Axis = 'x' | 'y' | 'z'

// Bake rigid pieces into one vertex-coloured mesh for each animated joint.
export class Parts {
  private pos: number[] = []
  private norm: number[] = []
  private uv: number[] = []
  private rgb: number[] = []
  private add(source: BufferGeometry, loc: Point, tint: number, glow = 1) {
    const g = source.index ? source.toNonIndexed() : source
    const { position: p, normal: n, uv } = g.attributes
    const c = new Color(tint).multiplyScalar(glow)
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i) + loc[0], p.getY(i) + loc[1], p.getZ(i) + loc[2])
      this.norm.push(n.getX(i), n.getY(i), n.getZ(i))
      this.uv.push(uv.getX(i), uv.getY(i))
      this.rgb.push(c.r, c.g, c.b)
    }
  }
  box(at: Point, size: Point, tint: number, round = 0, rx = 0, ry = 0, rz = 0, glow = 1) {
    const g = round ? new RoundedBoxGeometry(...size, 1, round) : new BoxGeometry(...size)
    if (rx) g.rotateX(rx)
    if (ry) g.rotateY(ry)
    if (rz) g.rotateZ(rz)
    this.add(g, at, tint, glow)
  }
  orb(at: Point, radius: Point, tint: number, glow = 1) {
    this.add(new SphereGeometry(1, 14, 10).scale(...radius), at, tint, glow)
  }
  pad(at: Point, radius: Point, tint: number, rx = 0) {
    this.add(new IcosahedronGeometry(1, 1).scale(...radius).rotateX(rx), at, tint)
  }
  ring(at: Point, r: number, h: number, tint: number, axis: Axis = 'z', sides = 12, end = r, glow = 1) {
    const g = new CylinderGeometry(end, r, h, sides).rotateY(Math.PI / sides)
    if (axis === 'z') g.rotateX(Math.PI / 2)
    if (axis === 'x') g.rotateZ(-Math.PI / 2)
    this.add(g, at, tint, glow)
  }
  link(a: Point, b: Point, r: number, r2: number, tint: number) {
    const from = new Vector3(...a),
      to = new Vector3(...b),
      center = from.clone().lerp(to, 0.5)
    const g = new CylinderGeometry(r2, r, from.distanceTo(to), 10)
    g.rotateX(Math.PI / 2)
    g.lookAt(to.sub(from))
    this.add(g, [center.x, center.y, center.z], tint)
  }
  mesh(material: Material, name: string, castShadow = false) {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.norm, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.rgb, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    const obj = new Mesh(g, material)
    obj.name = name
    obj.castShadow = castShadow
    return obj
  }
}

// A single, repeatable stipple map with fine grain and cross-cut scuffs.
export function finish() {
  let seed = 244
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
  const size = 256,
    data = new Uint8Array(size * size * 4)
  const paint = (i: number, v: number) => {
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = v
    data[4 * i + 3] = 255
  }
  for (let i = 0; i < size * size; i++) paint(i, 185 + 52 * rand() + 15 * (i % 2))
  for (let i = 0; i < 900; i++) {
    const x = rand() * size,
      y = rand() * size,
      slope = rand() - 0.5,
      len = rand() ** 4 * 32
    for (let j = 0; j < len; j++) paint(((y + slope * j) & 255) * size + ((x + j) & 255), 80 + rand() * 165)
  }
  const t = new DataTexture(data, size, size, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.generateMipmaps = true
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.needsUpdate = true
  return t
}

export function falloff(sharp = false) {
  const n = 64,
    data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = 4 * (y * n + x),
        r = Math.hypot(x - 31.5, y - 31.5) / 32
      data[i] = data[i + 1] = data[i + 2] = 255
      data[i + 3] = 255 * Math.max(0, 1 - r) ** (sharp ? 3 : 1.1)
    }
  const t = new DataTexture(data, n, n)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}
