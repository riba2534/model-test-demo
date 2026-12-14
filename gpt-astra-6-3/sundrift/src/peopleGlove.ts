import * as T from 'three'
import { rng } from './world'

// The view model is built in metres. +Y runs from wrist to knuckles, +Z
// points out of the back of the right hand. The left hand mirrors that mesh.
const leather = 0x292c34,
  rubber = 0x16181d,
  copper = 0xf56524,
  cream = 0xffe3af
const skin = 0xc28560
const pi = Math.PI
type Row = [number, number, number, number?, number?, number?]
type Vec = [number, number, number]
const hue = new T.Color()
const tmp = new T.Object3D()
const p = new T.Vector3()
const unitSphere = new T.SphereGeometry(1, 14, 10)
const unitBox = new T.BoxGeometry(1, 1, 1)

/** Bake all stitches, glove panels, bare fingertips and watch elements
 * into the same indexed geometry so none generate their own draw call. */
class Tailor {
  position: number[] = []
  colors: number[] = []
  indices: number[] = []
  uv: number[] = []

  append(
    geo: T.BufferGeometry,
    c: number,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
    ax = 0,
    ay = 0,
    az = 0
  ) {
    tmp.position.set(x, y, z)
    tmp.rotation.set(ax, ay, az)
    tmp.scale.set(sx, sy, sz)
    tmp.updateMatrix()
    const vertex = geo.getAttribute('position'),
      uv = geo.getAttribute('uv')
    const offset = this.position.length / 3
    hue.setHex(c)
    for (let i = 0; i < vertex.count; i++) {
      p.fromBufferAttribute(vertex, i).applyMatrix4(tmp.matrix)
      this.position.push(p.x, p.y, p.z)
      const light = 0.78 + 0.22 * uv.getY(i)
      this.colors.push(hue.r * light, hue.g * light, hue.b * light)
      this.uv.push(uv.getX(i), uv.getY(i))
    }
    for (const i of geo.index!.array) this.indices.push(i + offset)
  }

  pad(c: number, x: number, y: number, z: number, w: number, h: number, d: number, ax = 0, ay = 0, az = 0) {
    this.append(unitSphere, c, x, y, z, w, h, d, ax, ay, az)
  }
  bar(c: number, x: number, y: number, z: number, w: number, h: number, d: number, az = 0, ay = 0, ax = 0) {
    this.append(unitBox, c, x, y, z, w, h, d, ax, ay, az)
  }
  line(c: number, width: number, nodes: Vec[]) {
    const curve = new T.CatmullRomCurve3(nodes.map((q) => new T.Vector3(...q)))
    this.append(new T.TubeGeometry(curve, nodes.length * 2, width, 5, false), c, 0, 0, 0)
  }
  // Sections are interpolated with indexed rings. Optional coloured panels
  // on a sleeve follow the radius changes at the elbow and cuff.
  loft(c: number, rows: Row[], sides = 24, stripe = false) {
    const first = this.position.length / 3
    for (const [j, [y, w, d, x = 0, z = 0, light = 1]] of rows.entries()) {
      for (let i = 0; i <= sides; i++) {
        const u = i / sides,
          a = 2 * pi * u,
          v = j / (rows.length - 1)
        const seam = stripe ? 0.0035 * Math.sin(pi * v) * Math.cos(a * 5 + 8 * v) : 0
        this.position.push(x + (w + seam) * Math.sin(a), y, z + (d + seam) * Math.cos(a))
        const band = Math.abs(i - sides * 0.901)
        const cloth = stripe && band <= 4 ? (band === 4 ? rubber : band === 3 ? 0xe25a26 : cream) : c
        hue.setHex(cloth)
        const lit = light * (1 + seam * 27)
        this.colors.push(hue.r * lit, hue.g * lit, hue.b * lit)
        this.uv.push(u, v)
        if (j && i < sides) {
          const a = first + (j - 1) * (sides + 1) + i,
            b = a + sides + 1
          this.indices.push(a, a + 1, b + 1, b + 1, b, a)
        }
      }
    }
    const last = first + (rows.length - 1) * (sides + 1)
    for (let i = 1; i < sides - 1; i++)
      this.indices.push(first, first + i + 1, first + i, last, last + i, last + i + 1)
  }
  finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.position, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    return geo
  }
}

// A coarse leather grain and a finer crossed weave for the cuffs. This remains
// deterministic in browsers without Canvas2D, including the headless tests.
export function riderMaterial() {
  const random = rng(162)
  const n = 256,
    pixels = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = Math.min(255, 224 + random() * 31 + ((x + y) % 4 === 0 ? -11 : 3))
      pixels.set([v, v, v, 255], (y * n + x) * 4)
    }
  const map = new T.DataTexture(pixels, n, n)
  map.needsUpdate = map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(1.5, 1)
  return new T.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.042,
    envMapIntensity: 0.44,
  })
}

function chronograph(a: Tailor) {
  const cx = 0,
    cy = -0.034,
    cz = 0.043
  a.loft(0x20222a, [
    [-0.056, 0.039, 0.034],
    [-0.052, 0.043, 0.037],
    [-0.016, 0.044, 0.036],
    [-0.013, 0.039, 0.033],
  ])
  for (const s of [-1, 1]) {
    a.bar(0x4c535d, s * 0.015, cy, cz - 0.006, 0.006, 0.048, 0.012)
    a.bar(0xa59477, s * 0.015, cy, cz + 0.001, 0.0065, 0.031, 0.002)
  }
  a.pad(rubber, cx, cy, cz, 0.027, 0.027, 0.007)
  a.append(new T.CylinderGeometry(0.024, 0.025, 0.007, 40), 0xb7a381, cx, cy, cz + 0.002, 1, 1, 1, pi / 2)
  a.append(new T.CylinderGeometry(0.022, 0.022, 0.006, 40), 0x142332, cx, cy, cz + 0.0035, 1, 1, 1, pi / 2)
  a.append(new T.TorusGeometry(0.022, 0.0018, 7, 42), 0x776b5d, cx, cy, cz + 0.006)
  for (let j = 0; j < 60; j++) {
    const angle = (2 * pi * j) / 60,
      big = j % 5 === 0,
      r = big ? 0.0179 : 0.019
    a.bar(
      j === 0 ? copper : big ? cream : 0x97afbe,
      cx - r * Math.sin(angle),
      cy + r * Math.cos(angle),
      cz + 0.007,
      big ? 0.00175 : 0.00047,
      big ? 0.0042 : 0.00146,
      0.00065,
      angle
    )
  }
  a.bar(cream, cx - 0.004, cy + 0.002, cz + 0.008, 0.011, 0.0018, 0.0007, -0.45)
  a.bar(cream, cx + 0.004, cy + 0.0062, cz + 0.008, 0.0014, 0.018, 0.0007, -0.58)
  a.bar(copper, cx + 0.003, cy - 0.005, cz + 0.0085, 0.00088, 0.021, 0.0008, 0.52)
  a.pad(copper, cx, cy, cz + 0.009, 0.00165, 0.00165, 0.0007)
  a.append(
    new T.CylinderGeometry(0.004, 0.004, 0.005, 12),
    0x9b9485,
    0.024,
    cy,
    cz + 0.001,
    1,
    1,
    1,
    0,
    0,
    pi / 2
  )
}

export function sleeveGeometry(left: boolean) {
  const a = new Tailor()
  // Y is negative along the sleeve. Its length is set from the projected
  // elbow position while a rigid hand cuff keeps the watch round.
  a.loft(
    0xf14f1b,
    [
      [-1, 0.083, 0.081],
      [-0.78, 0.076, 0.073, 0, 0, 0.89],
      [-0.74, 0.077, 0.076],
      [-0.69, 0.071, 0.069],
      [-0.51, 0.07, 0.062],
      [-0.45, 0.069, 0.063],
      [-0.4, 0.065, 0.059, 0, 0, 0.82],
      [-0.37, 0.067, 0.061],
      [-0.31, 0.059, 0.057, 0, 0, 0.77],
      [-0.29, 0.065, 0.059],
      [-0.23, 0.058, 0.057],
      [-0.19, 0.056, 0.053, 0, 0, 0.72],
      [-0.16, 0.058, 0.055],
      [-0.124, 0.053, 0.048],
      [-0.094, 0.05, 0.045, 0, 0, 0.71],
      [-0.065, 0.049, 0.044],
    ],
    48,
    true
  )
  a.loft(rubber, [
    [-0.087, 0.048, 0.043],
    [-0.069, 0.053, 0.048],
    [-0.053, 0.053, 0.048],
    [-0.041, 0.05, 0.046],
  ])
  a.loft(leather, [
    [-0.042, 0.05, 0.046],
    [-0.003, 0.045, 0.042],
    [0.035, 0.042, 0.036],
    [0.069, 0.035, 0.032],
  ])
  a.loft(left ? 0xdd9e65 : 0xf44a1c, [
    [-0.041, 0.051, 0.047],
    [-0.026, 0.05, 0.046],
  ])
  return a.finish()
}

function glove(left: boolean, open: boolean) {
  const a = new Tailor()
  a.loft(
    0x302f36,
    [
      [-0.087, 0.033, 0.028],
      [-0.064, 0.042, 0.038],
      [-0.048, 0.042, 0.036],
      [-0.021, 0.041, 0.034],
      [-0.008, 0.039, 0.03, 0, 0, 0.78],
      [0.011, 0.04, 0.028],
      [0.041, 0.051, 0.03, 0, -0.003],
      [0.062, 0.053, 0.029, 0, -0.004],
      [0.079, 0.05, 0.026, 0, -0.006],
      [0.088, 0.043, 0.018, 0, -0.007],
    ],
    28
  )
  a.loft(rubber, [
    [-0.013, 0.041, 0.033],
    [-0.008, 0.043, 0.034],
    [0.005, 0.043, 0.033],
    [0.01, 0.041, 0.03],
  ])
  a.loft(copper, [
    [-0.009, 0.0434, 0.0344],
    [-0.006, 0.0433, 0.0344],
  ])
  // Soft leather reinforcement and a stitched piping line on the knuckles.
  a.pad(0x181a20, 0, 0.05, 0.023, 0.046, 0.033, 0.008)
  a.pad(0x393d46, 0, 0.041, 0.027, 0.041, 0.024, 0.007)
  for (const s of [-1, 1]) {
    a.line(rubber, 0.0024, [
      [0.007 * s, 0.008, 0.03],
      [0.034 * s, 0.029, 0.022],
      [0.047 * s, 0.054, 0.012],
      [0.047 * s, 0.072, 0.01],
    ])
    a.line(0xdb6025, 0.0012, [
      [0.006 * s, 0.007, 0.032],
      [0.032 * s, 0.028, 0.026],
      [0.044 * s, 0.045, 0.019],
      [0.047 * s, 0.065, 0.012],
    ])
    for (let j = 0; j < 6; j++)
      a.bar(
        0xc7854d,
        s * (0.012 + j * 0.0032),
        0.015 + j * 0.0027,
        0.0315 - j * 0.00052,
        0.0028,
        0.00072,
        0.001,
        s * 0.6
      )
    for (let j = 0; j < 3; j++) {
      const u = 0.04 - j * 0.0045
      a.bar(j === 0 ? cream : copper, s * 0.006, u, 0.0347, 0.013, 0.00265, 0.0015, -s * 0.31)
    }
  }
  for (let j = 0; j < 4; j++) {
    const x = (j - 1.5) * 0.024,
      y = 0.08 - 0.0048 * Math.max(0, j - 1)
    const r = [0.0128, 0.0132, 0.0121, 0.0107][j]
    const d = 1 - Math.abs(j - 1) * 0.074
    const xx = x * (open ? 1.23 : 0.976)
    const tipX = open ? x * 1.43 : x * 0.91
    // Each fingertip and its first two joints have a second pose for
    // catching and releasing the soft paint ball.
    const tipY = open ? y + 0.084 * d : y - 0.024 * d
    const tipZ = open ? -0.021 : -0.043
    const jointY = open ? y + 0.05 * d : y + 0.019 * d,
      jointZ = open ? -0.011 : -0.041
    a.pad(0x171a1f, x, y - 0.012, 0.021, r * 0.975, 0.017, 0.009, -0.29)
    a.pad(0x444851, x, y - 0.013, 0.024, r * 0.79, 0.014, 0.007, -0.28)
    a.pad(leather, x, y, 0.001, r * 1.16, 0.021, 0.021)
    a.pad(0xcf8054, x, y + 0.009, 0.001, r * 1.01, 0.013, 0.017)
    a.pad(skin, xx, jointY, jointZ, r, 0.0142, r * 1.036)
    a.pad(0xc88b6c, tipX, tipY, tipZ, r * 0.94, 0.013, 0.012)
    const points: Vec[] = [
      [x, y + 0.011, 0.003],
      [xx, y + (open ? 0.034 : 0.025) * d, open ? -0.002 : -0.024],
      [xx, jointY, jointZ],
      [tipX, tipY, tipZ],
    ]
    a.line(skin, r, points)
    a.pad(0xe0a289, tipX, tipY, tipZ + (open ? 0.011 : -0.01), r * 0.61, 0.008, 0.0029, open ? -0.3 : 0.24)
  }
  const thumbX = open ? -0.079 : -0.035
  a.pad(0x191c25, -0.043, 0.037, -0.012, 0.021, 0.032, 0.026, 0.1, -0.1, 0.28)
  a.pad(leather, -0.054, 0.058, -0.024, 0.016, 0.026, 0.019, -0.6, 0.09, 0.19)
  a.line(skin, 0.013, [
    [-0.056, 0.058, -0.028],
    [-0.065, 0.071, -0.039],
    [thumbX, open ? 0.101 : 0.055, open ? -0.054 : -0.065],
  ])
  a.pad(0xd18b64, thumbX, open ? 0.101 : 0.055, open ? -0.054 : -0.065, 0.014, 0.015, 0.013)
  if (left) chronograph(a)
  else {
    a.loft(rubber, [
      [-0.048, 0.045, 0.039],
      [-0.02, 0.044, 0.037],
    ])
    a.bar(0x494c53, 0, -0.035, 0.039, 0.048, 0.022, 0.004)
    for (let i = 0; i < 3; i++) a.bar(copper, (i - 1) * 0.011, -0.035, 0.0415, 0.006, 0.013, 0.002, -0.37)
  }
  return a.finish()
}

export function gloveGeometry(left: boolean) {
  const mesh = glove(left, false),
    spread = glove(left, true)
  mesh.morphAttributes.position = [spread.getAttribute('position')]
  mesh.morphAttributes.normal = [spread.getAttribute('normal')]
  mesh.computeBoundingSphere()
  return mesh
}
