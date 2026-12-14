import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { rng } from './world'

type P = [number, number, number]
const { sin, cos, PI } = Math
const tau = 2 * PI
const tempColor = new Color()
const metal = 0x364258,
  bolt = 0x566270,
  pale = 0xf1f1e0,
  dark = 0x18202b

// Tiny shape writer shared by the instanced prop models. Coordinates in atlas
// space start in the upper left. Untextured vertices point at a white patch.
export class Shapes {
  pos: number[] = []
  colors: number[] = []
  uvs: number[] = []
  index: number[] = []

  vertex(p: P, color: number, u = 565, v = 990, brightness = 1) {
    const c = tempColor.setHex(color)
    this.pos.push(...p)
    this.uvs.push(u / 1024, 1 - v / 1024)
    this.colors.push(c.r * brightness, c.g * brightness, c.b * brightness)
    return this.pos.length / 3 - 1
  }

  quad(a: P, b: P, c: P, d: P, color: number, uv?: [number, number, number, number]) {
    const i = this.pos.length / 3
    this.vertex(a, color, uv?.[0], uv?.[1])
    this.vertex(b, color, uv?.[2], uv?.[1])
    this.vertex(c, color, uv?.[2], uv?.[3])
    this.vertex(d, color, uv?.[0], uv?.[3])
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  tri(a: P, b: P, c: P, color: number) {
    this.index.push(this.vertex(a, color), this.vertex(b, color), this.vertex(c, color))
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      f = z + d / 2,
      k = z - d / 2
    this.quad([l, t, f], [l, b, f], [r, b, f], [r, t, f], color)
    this.quad([l, t, k], [l, t, f], [r, t, f], [r, t, k], color)
    this.quad([l, b, k], [l, t, k], [r, t, k], [r, b, k], color)
    this.quad([l, b, f], [l, b, k], [r, b, k], [r, b, f], color)
    this.quad([l, t, k], [l, b, k], [l, b, f], [l, t, f], color)
    this.quad([r, t, f], [r, b, f], [r, b, k], [r, t, k], color)
  }

  // Smoothly joined rings. Pole caps are omitted where two pieces meet.
  tube(a: P, b: P, r1: number, r2: number, color: number, n = 7) {
    const av = new Vector3(...a),
      bv = new Vector3(...b)
    const axis = bv.clone().sub(av).normalize()
    const ux = new Vector3()
      .crossVectors(axis, Math.abs(axis.z) < 0.95 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0))
      .normalize()
    const uz = axis.clone().cross(ux)
    const start = this.pos.length / 3
    for (let j = 0; j < n; j++) {
      const t = (j * tau) / n
      const v = ux.clone().multiplyScalar(cos(t)).addScaledVector(uz, sin(t))
      this.vertex(av.clone().addScaledVector(v, r1).toArray(), color)
      this.vertex(bv.clone().addScaledVector(v, r2).toArray(), color)
      const i = start + j * 2,
        k = start + ((j + 1) % n) * 2
      this.index.push(i, k, k + 1, i, k + 1, i + 1)
    }
  }
  pole(x: number, y: number, z: number, h: number, r: number, color: number, n = 7) {
    this.tube([x, y, z], [x, y + h, z], r, r, color, n)
  }
  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.index)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

export function palm(detailed: boolean) {
  const g = new Shapes(),
    random = rng(447)
  const height = 8.7
  const at = (t: number): P => [1.25 * t * t - 0.23 * t, height * t, 0.38 * sin(t * PI)]
  const rings = detailed ? 24 : 4
  const radius = (t: number) => 0.187 + 0.119 * Math.exp(-t * 16) + 0.079 * t ** 9
  const tone = (y: number) => 0.73 + 0.25 * Math.min(1, y / 4) + 0.07 * Math.sin(y * 1.63)
  for (let j = 0; j < rings; j++) {
    const f = j / rings,
      f1 = (j + 1) / rings
    if (!detailed) {
      g.tube(at(f), at(f1), radius(f), radius(f1), 0x89715d, 5)
      continue
    }
    const base = g.pos.length / 3
    const t = at(f),
      next = at(f1),
      r = radius(f) * (j % 2 ? 0.96 : 1.04),
      r1 = radius(f1) * (j % 2 ? 1.04 : 0.96)
    for (let i = 0; i <= 9; i++) {
      const u = i / 9,
        a = tau * u
      g.vertex(
        [t[0] + r * cos(a), t[1], t[2] + r * sin(a)],
        0xfff6ea,
        8 + u * 496,
        1016 - (j % 3) * 79,
        tone(j)
      )
      g.vertex(
        [next[0] + r1 * cos(a), next[1], next[2] + r1 * sin(a)],
        0xfff6ea,
        8 + u * 496,
        937 - (j % 3) * 79,
        tone(j + 1)
      )
      const v = base + 2 * i
      if (i) g.index.push(v - 2, v - 1, v, v - 1, v + 1, v)
    }
  }
  if (detailed) {
    for (let j = 0; j < 15; j++) {
      const t = (j * tau) / 15
      g.tube(
        [1, 8.67 - (j % 3) * 0.23, 0],
        [1 + 0.46 * sin(t), 8.27 - (j % 3) * 0.23, 0.46 * cos(t)],
        0.14,
        0.04,
        [0x756034, 0x857144, 0x5c4e2c][j % 3],
        4
      )
    }
    // Dark soil opening with a cast-iron rim.
    g.pole(0, 0.003, 0, 0.02, 0.55, 0x665545, 12)
    for (let i = 0; i < 12; i++) {
      const t = (tau * i) / 12,
        t1 = t + tau / 12
      g.tri(
        [0, 0.024, 0],
        [0.55 * cos(t), 0.024, 0.55 * sin(t)],
        [0.55 * cos(t1), 0.024, 0.55 * sin(t1)],
        0x544635
      )
    }
  }
  // A spiral of leaf stems carrying longitudinally curved leaflets. Three
  // vertices across each frond let the edges dip and twist independently.
  const lengthSteps = detailed ? 8 : 3,
    widthSteps = detailed ? 2 : 1
  for (let j = 0; j < 21; j++) {
    const angle = j * 2.39996 + random() * 0.15
    const phase = j / 20
    const spread = 1.72 + 2.35 * Math.sin(0.15 + phase * 2.76) + random() * 0.65
    const rise = 1.8 + random() * 0.9,
      fall = phase * 6 + random() * 0.62
    const twist = (random() - 0.5) * 1.4
    const tint = j < 6 ? 0xf4ffc0 : j < 15 ? 0xe7f4bd : j < 18 ? 0xb5c17e : 0xd0ab62
    if (!detailed && j % 2) continue
    const start = g.pos.length / 3
    for (let i = 0; i <= lengthSteps; i++) {
      const f = i / lengthSteps
      const angleHere = angle + twist * f * 0.2
      for (let k = 0; k <= widthSteps; k++) {
        const side = (k * 2) / widthSteps - 1
        const lateral = side * (0.86 + spread * 0.033)
        const p: P = [
          1.02 + spread * f * cos(angleHere) - lateral * sin(angleHere),
          height + rise * f - f * f * fall - 0.31 * side * side + side * twist * (f - 0.32) - phase * 0.23,
          spread * f * sin(angleHere) + lateral * cos(angleHere),
        ]
        g.vertex(p, tint, 8 + 1000 * f, 339 + side * 330, 0.91 + f * 0.6)
        if (!i || !k) continue
        const v = start + i * (widthSteps + 1) + k,
          u = v - widthSteps - 1
        g.index.push(u - 1, u, v, u - 1, v, v - 1)
      }
    }
  }
  return g.geometry()
}

function foot(g: Shapes) {
  g.pole(0, 0, 0, 0.09, 0.25, bolt)
  g.tube([0, 0.09, 0], [0, 0.87, 0], 0.195, 0.16, metal)
  g.tube([0, 0.87, 0], [0, 1, 0], 0.165, 0.09, bolt)
  g.pole(0, 0.26, 0, 0.07, 0.21, 0xd2c39a)
}

export function lamp() {
  const g = new Shapes()
  foot(g)
  g.tube([0, 0.92, 0], [0, 6.7, 0], 0.101, 0.066, metal)
  let p: P = [0, 6.7, 0]
  for (let i = 1; i <= 6; i++) {
    const a = (i * PI) / 12
    const end: P = [1.63 * cos(a) - 1.63, 6.7 + 1.1 * sin(a), 0]
    g.tube(p, end, 0.065, 0.065, metal)
    p = end
  }
  g.tube(p, [-2.9, 7.8, 0], 0.065, 0.065, metal)
  g.box(-3.14, 7.8, 0, 1.32, 0.175, 0.41, bolt)
  g.box(-3.2, 7.695, 0, 1.1, 0.066, 0.34, 0xffefbe)
  // Two-tone boardwalk banners and metal hangers.
  for (const y of [4.2, 6.1]) g.box(0.43, y, 0, 1.1, 0.042, 0.042, metal)
  g.box(0.528, 5.14, 0, 0.73, 1.89, 0.038, 0x067e8c)
  for (const sign of [1, -1]) {
    const z = 0.021 * sign
    g.tri([0.16, 4.2, z], [0.89, 5.61, z], [0.89, 4.2, z], 0xff7051)
    for (let j = 0; j < 5; j++) {
      const y = 5.78 - j * 0.12,
        w = 0.46 * Math.sin(((j + 0.5) * PI) / 5)
      g.quad(
        [0.528 - w / 2, y, z],
        [0.528 + w / 2, y, z],
        [0.528 + w / 2, y - 0.08, z],
        [0.528 - w / 2, y - 0.08, z],
        0xffca60
      )
    }
  }
  return g.geometry()
}

export const heads = [-3.7, -7.36]
export const lensY = (row: number) => 6.24 - row * 0.34

export function signal(green: boolean | null, avenue: boolean) {
  const g = new Shapes()
  foot(g)
  g.tube([0, 0.97, 0], [0, 6.9, 0], 0.124, 0.094, metal)
  g.tube([0, 6.4, 0], [-8.6, 6.4, 0], 0.111, 0.057, bolt)
  g.tube([0, 5.16, 0], [-2.4, 6.4, 0], 0.064, 0.064, bolt)
  g.box(0, 1.83, 0, 0.37, 0.63, 0.36, 0xbcb7a3)
  if (avenue) {
    g.box(-1.8, 6, 0, 2.82, 0.62, 0.1, 0x19504a)
    g.quad(
      [-3.2, 6.29, 0.056],
      [-0.4, 6.29, 0.056],
      [-0.4, 5.71, 0.056],
      [-3.2, 5.71, 0.056],
      0xffffff,
      [12, 670, 610, 763]
    )
  }
  for (const x of heads) {
    g.box(x, 5.89, 0, 0.48, 1.2, 0.34, 0xcb861d)
    g.box(x, 5.9, 0.17, 0.415, 1.11, 0.05, dark)
    for (let j = 0; j < 3; j++) {
      const y = lensY(j)
      const lit = green !== null && (green ? j === 2 : j === 0)
      const color = lit ? (green ? 0x03ff87 : 0xff2307) : [0x6e231d, 0x654922, 0x174032][j]
      for (let i = 0; i < 10; i++) {
        const t = (tau * i) / 10,
          t1 = t + tau / 10
        const u = g.vertex([x, y, 0.21], color, 565, 990, lit ? 3 : 1)
        const v = g.vertex([x + 0.139 * cos(t), y + 0.139 * sin(t), 0.21], color)
        const w = g.vertex([x + 0.139 * cos(t1), y + 0.139 * sin(t1), 0.21], color)
        g.index.push(u, v, w)
      }
      g.box(x, y + 0.149, 0.275, 0.346, 0.041, 0.22, dark)
    }
  }
  return g.geometry()
}

// Beach club parasol, lounge chair with cushions and a striped towel.
export function cabana(accent = 0xe74c38) {
  const g = new Shapes()
  g.pole(0, 0, 0, 2.32, 0.038, pale)
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      b = (tau * (i + 1)) / 12
    const u: P = [1.68 * cos(a), 1.87, 1.68 * sin(a)],
      v: P = [1.68 * cos(b), 1.87, 1.68 * sin(b)]
    const c = i % 2 ? 0xfff9db : accent
    g.tri([0, 2.43, 0], u, v, c)
    g.tri(u, [0.5 * (u[0] + v[0]), 1.61, 0.5 * (u[2] + v[2])], v, c)
  }
  // Sun loungers with sloping backs.
  for (const x of [-0.83, 0.83]) {
    for (const q of [-1, 1]) {
      const xx = x + 0.35 * q
      g.tube([xx, -0.09, -0.46], [xx, 0.27, 0.64], 0.034, 0.034, pale, 4)
      g.tube([xx, -0.07, 0.91], [xx, 0.3, -0.39], 0.034, 0.034, pale, 4)
      g.tube([xx, 0.27, -0.38], [xx, 0.88, -0.98], 0.03, 0.03, pale, 4)
    }
    g.box(x, 0.29, 0.33, 0.72, 0.074, 1.47, pale)
    g.quad(
      [x - 0.34, 0.31, -0.39],
      [x + 0.34, 0.31, -0.39],
      [x + 0.34, 0.88, -0.98],
      [x - 0.34, 0.88, -0.98],
      0x5dbbbb
    )
    for (const z of [0.32, 0.49, 0.66, 0.83]) g.box(x, 0.328, z, 0.64, 0.01, 0.095, 0x5dbbbb)
  }
  return g.geometry()
}

export function tower() {
  const g = new Shapes()
  const coral = 0xf36752,
    aqua = 0x3ac1bf,
    wood = 0xab8159
  for (const x of [-1.54, 1.54]) for (const z of [-1.27, 1.27]) g.pole(x, -0.18, z, 1.74, 0.135, wood)
  for (const z of [-1.29, 1.29])
    for (const q of [-1, 1]) {
      g.tube([q * 1.56, 0.3, z], [0, 1.54, z], 0.07, 0.07, wood)
    }
  g.box(0, 1.54, 0, 4.22, 0.22, 4, coral)
  g.box(0, 2.17, -0.39, 3.15, 1.05, 2.49, aqua)
  g.box(0, 3.19, -0.39, 3.12, 1.03, 2.45, 0x1f4651)
  g.box(0, 3.78, -0.39, 3.91, 0.2, 3.23, pale)
  g.box(0, 3.93, -0.39, 4, 0.15, 3.33, coral)
  g.box(0, 2.73, -0.39, 3.37, 0.082, 2.69, pale)
  for (let i = 1; i < 7; i++) g.box(0, 1.64 + i * 0.148, -0.39, 3.18, 0.024, 2.51, 0x239e9d)
  const u = g.vertex([-0.75, 2.5, 0.884], 0xffffff, 596, 776)
  g.vertex([0.75, 2.5, 0.884], 0xffffff, 596, 956)
  g.vertex([0.75, 2.13, 0.884], 0xffffff, 552, 956)
  g.vertex([-0.75, 2.13, 0.884], 0xffffff, 552, 776)
  g.index.push(u, u + 2, u + 1, u, u + 3, u + 2)
  // Lifebuoys mounted either side of the entry.
  for (const x of [-1.19, 1.19])
    for (let i = 0; i < 24; i++) {
      const ring = (a: number): P => [x + 0.262 * Math.cos(a), 2.19 + 0.262 * Math.sin(a), 0.937]
      g.tube(ring((i * tau) / 24), ring(((i + 1) * tau) / 24), 0.065, 0.065, i % 6 < 2 ? pale : 0xf04e24, 5)
    }
  for (const x of [-1.56, 0, 1.56]) for (const z of [-1.61, 0.83]) g.box(x, 3.18, z, 0.079, 1, 0.083, pale)
  for (const x of [-2.07, 2.07]) {
    for (const z of [-1.9, -0.55, 0.62, 1.91]) g.pole(x, 1.6, z, 0.87, 0.036, pale)
    for (const h of [1.98, 2.46]) g.box(x, h, 0, 0.048, 0.061, 3.96, pale)
  }
  for (let j = 0; j < 8; j++) g.box(0, 1.56 - j * 0.219, 2 + j * 0.3, 1.35, 0.105, 0.348, wood)
  for (const x of [-0.65, 0.65]) {
    g.tube([x, 1.55, 1.93], [x, -0.04, 4.14], 0.08, 0.08, wood)
    g.tube([x, 2.45, 1.93], [x, 0.86, 4.14], 0.042, 0.042, pale)
    for (const z of [1.93, 4.14]) g.pole(x, z < 2 ? 1.53 : -0.04, z, 1, 0.043, pale)
  }
  g.pole(1.11, 3.98, 0.42, 2.13, 0.03, pale)
  g.quad([1.1, 6.08, 0.42], [2, 6.02, 0.55], [2, 5.38, 0.55], [1.1, 5.45, 0.42], 0xffc93e)
  g.quad([2, 6.02, 0.55], [2.65, 6.1, 0.31], [2.65, 5.46, 0.31], [2, 5.38, 0.55], 0xffae2b)
  g.box(-1.31, 3.99, 0, 0.37, 0.84, 0.35, metal)
  g.pole(-1.31, 4.42, 0, 0.27, 0.17, 0xff573c)
  return g.geometry()
}

export function broadleaf() {
  const g = new Shapes(),
    random = rng(903)
  g.tube([0, 0, 0], [0.19, 3, 0], 0.23, 0.128, 0x70523d)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      rad = 1.67 - i * 0.16,
      x = rad * cos(a),
      z = rad * sin(a),
      y = 3.7 + i * 0.325
    g.tube([0.15, 2.12, 0], [x, y, z], 0.097, 0.051, 0x765344, 5)
    const col = i < 4 ? 0x699970 : 0xbbd88b
    for (let j = 0; j < 4; j++) {
      const t = a + j * tau * 0.13
      const p = 1.9 * sin(t),
        q = 1.9 * cos(t)
      const s = (random() - 0.5) * 1.9
      g.quad(
        [x - p + s * cos(t), y + 1.4, z - q - s * sin(t)],
        [x + p + s * cos(t), y + 1.4, z + q - s * sin(t)],
        [x + p - s * cos(t), y - 1.4, z + q + s * sin(t)],
        [x - p - s * cos(t), y - 1.4, z - q + s * sin(t)],
        col,
        [622, 664, 1021, 1019]
      )
    }
  }
  return g.geometry()
}

export function bench() {
  const g = new Shapes()
  for (const x of [-0.73, 0.73]) {
    g.box(x, 0.22, 0, 0.085, 0.44, 0.49, metal)
    g.box(x, 0.77, -0.246, 0.085, 0.74, 0.067, metal)
  }
  for (let j = 0; j < 5; j++) {
    g.box(0, 0.46, -0.24 + j * 0.122, 1.97, 0.073, 0.113, 0xc07644)
    g.box(0, 0.61 + j * 0.123, -0.214, 1.97, 0.112, 0.06, 0xc87f48)
  }
  return g.geometry()
}

export function bollard() {
  const g = new Shapes()
  g.pole(0, 0, 0, 0.84, 0.08, metal)
  g.pole(0, 0.73, 0, 0.134, 0.083, 0xffe392)
  g.tube([0, 0.864, 0], [0, 0.91, 0], 0.09, 0, metal)
  return g.geometry()
}

export function grass() {
  const g = new Shapes(),
    r = rng(230)
  for (let i = 0; i < 36; i++) {
    const a = r() * tau,
      rad = 0.18 + r() * 0.79,
      x = rad * cos(a),
      z = rad * sin(a)
    const h = 0.12 + r() * 0.43
    const w = 0.017 + r() * 0.031,
      dx = sin(a) * w,
      dz = cos(a) * w
    const col = [0xa0b54d, 0x86ac66, 0xd0b454, 0x849b3d][i % 4]
    const p = g.vertex([x * 0.43 - dx, -0.026, z * 0.43 + dz], 0x65713d)
    g.vertex([x * 0.43 + dx, -0.026, z * 0.43 - dz], 0x65713d)
    g.vertex([x * 0.58 - dx, h * 0.82, z * 0.58 + dz], col)
    g.vertex([x * 0.58 + dx, h * 0.82, z * 0.58 - dz], col)
    g.vertex([x, h * (0.55 + r() * 0.8), z], 0xe0cf77)
    g.index.push(p, p + 1, p + 2, p + 2, p + 1, p + 3, p + 2, p + 3, p + 4)
  }
  return g.geometry()
}
