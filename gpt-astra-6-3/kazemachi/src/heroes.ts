import {
  Bone,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Uint16BufferAttribute,
  TorusGeometry,
  Uint8BufferAttribute,
  Vector3,
} from 'three'
import type { Hero } from './world.ts'
import { cast } from './cast.ts'

const { sin, cos, PI, abs } = Math
type Point = [number, number, number]
type Ring = [y: number, width: number, depth: number, x?: number, z?: number]
const sides = [-1, 1]
const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.83 })
const light = new MeshBasicMaterial({ vertexColors: true })
const white = 0xfffbf1,
  ink = 0x251d24,
  hair = 0x252830
const outfits = [
  { scale: 1, skin: 0xffc38d, shirt: 0xffc81e, shorts: 0x2a4073, shoes: 0x59badf },
  { scale: 1, skin: 0xffcfaa, shirt: 0xfa8bb4, shorts: 0xbd2149, shoes: 0xf6be29 },
  { scale: 1.15, skin: 0xf8a571, shirt: 0xff8b2a, shorts: 0x234c73, shoes: 0x00727a },
  { scale: 0.9, skin: 0xffc99f, shirt: 0x17b185, shorts: 0x986837, shoes: 0xffbc2d },
]
type Outfit = (typeof outfits)[number]
const modelCache = new Map<string, BufferGeometry>()
const v = (p: Point) => new Vector3(...p)

// A joint is one indexed mesh, including trim, seams and small accessories.
class Part extends Group {
  private actor: string
  private cached?: BufferGeometry
  private positions: number[] = []
  private normals: number[] = []
  private colors: number[] = []
  private indices: number[] = []
  constructor(parent?: Group, name = '', x = 0, y = 0, z = 0) {
    super()
    this.name = name
    this.actor = parent instanceof Part ? parent.actor : (parent?.name ?? '')
    this.cached = modelCache.get(this.actor + ':' + name)
    this.position.set(x, y, z)
    parent?.add(this)
  }
  addShape(geo: BufferGeometry, c: number, x = 0, y = 0, z = 0, rz = 0, rx = 0, ry = 0) {
    if (this.cached) return
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const p = geo.getAttribute('position'),
      n = geo.getAttribute('normal')
    const offset = this.positions.length / 3
    const { r, g, b } = new Color(c)
    for (let i = 0; i < p.count; i++) {
      this.positions.push(p.getX(i), p.getY(i), p.getZ(i))
      this.normals.push(n.getX(i), n.getY(i), n.getZ(i))
      // Keep a soft band of reflected sky across the hair silhouette.
      const sheen = c === hair ? 6 * Math.exp(-(((p.getY(i) - 0.183 - 0.028 * n.getX(i)) / 0.049) ** 2)) : 0
      this.colors.push(
        Math.round(255 * r + sheen),
        Math.round(255 * g + sheen),
        Math.round(255 * b + sheen * 1.3),
      )
    }
    if (geo.index) for (const i of geo.index.array) this.indices.push(i + offset)
    else for (let i = 0; i < p.count; i++) this.indices.push(i + offset)
  }
  oval(
    c: number,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    d: number,
    angle = 0,
    n = 10,
    ry = 0,
  ) {
    if (this.cached) return
    this.addShape(new SphereGeometry(1, n, Math.ceil(n * 0.7)).scale(a, b, d), c, x, y, z, angle, 0, ry)
  }
  rod(c: number, p: Point, q: Point, r: number, r2 = r, n = 8) {
    if (this.cached) return
    const a = v(p),
      b = v(q)
    const mid = a.clone().lerp(b, 0.5)
    const geo = new CylinderGeometry(r2, r, a.distanceTo(b), n)
    geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize()))
    this.addShape(geo, c, mid.x, mid.y, mid.z)
  }
  // Elliptical cross sections can lean independently, e.g. swept bangs and boot toes.
  loft(c: number, rows: Ring[], n = 14, blush = false) {
    if (this.cached) return
    const points: number[] = [],
      indices: number[] = []
    for (const [y, w, d, x = 0, z = 0] of rows) {
      for (let i = 0; i < n; i++) {
        const a = (2 * PI * i) / n
        points.push(x + sin(a) * w, y, z + cos(a) * d)
      }
    }
    for (let row = 0; row < rows.length - 1; row++)
      for (let i = 0; i < n; i++) {
        const a = row * n + i,
          b = row * n + ((i + 1) % n)
        indices.push(a, b, a + n, b, b + n, a + n)
      }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(points, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const offset = this.colors.length
    this.addShape(geo, c)
    if (blush) {
      const base = new Color(c),
        peach = new Color(0xff8067)
      for (let i = 0; i < points.length; i += 3) {
        const dx = (abs(points[i]) - 0.142) / 0.057,
          dy = (points[i + 1] + 0.09) / 0.043
        if (points[i + 2] < 0.08) continue
        const shade = Math.max(0, Math.min(1, (points[i + 1] - 0.043) / 0.12))
        const tone = base
          .clone()
          .lerp(peach, 0.59 * Math.exp(-dx * dx - dy * dy))
          .multiplyScalar(1 - 0.28 * shade)
        this.colors[offset + i] = Math.round(tone.r * 255)
        this.colors[offset + i + 1] = Math.round(tone.g * 255)
        this.colors[offset + i + 2] = Math.round(tone.b * 255)
      }
    }
  }
  // Parametric cloth and facial surfaces are joined into the same static mesh.
  patch(c: number, cols: number, rows: number, sample: (u: number, v: number) => Point) {
    if (this.cached) return
    const points: number[] = [],
      indices: number[] = []
    for (let i = 0; i <= cols; i++) {
      for (let j = 0; j <= rows; j++) {
        points.push(...sample(i / cols, j / rows))
        if (i && j) {
          const k = i * (rows + 1) + j
          indices.push(k - rows - 2, k - 1, k, k - rows - 2, k, k - rows - 1)
        }
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(points, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    this.addShape(geo, c)
  }
  // Subtle contact shadows at the collar, waistband, soles and inner elbows.
  // Kept in the vertex colours so the exported models retain the same depth.
  private contactShade() {
    const giant = this.actor === cast[3]
    for (let i = 0; i < this.positions.length; i += 3) {
      const x = this.positions[i],
        y = this.positions[i + 1],
        z = this.positions[i + 2]
      let shadow = 0
      if (this.name === 'torso') {
        const neck = giant ? 0.494 : 0.388
        const along = (neck - y) / 0.087
        shadow = 0.41 * Math.exp(-along * along - (x * x + z * z) / (giant ? 0.061 : 0.035))
        if (y < 0.056 && y > -0.12) {
          const h = (y - 0.008) / 0.045
          shadow += 0.29 * Math.exp(-h * h)
        }
      } else if (this.name.startsWith('arm') || this.name.startsWith('elbow')) {
        const inward = this.name.endsWith('-1') ? x : -x
        shadow = (0.25 * Math.max(0, inward)) / (giant ? 0.089 : 0.055)
      } else if (this.name.startsWith('hip')) {
        shadow = 0.24 * Math.exp(-((y * y) / 0.003)) + 0.24 * Math.max(0, -this.normals[i + 1])
      } else if (this.name.startsWith('knee')) {
        shadow = 0.24 * Math.exp(-(((y + (giant ? 0.102 : 0.212)) / 0.025) ** 2))
      } else if (this.name.startsWith('foot')) {
        shadow = 0.13 * Math.max(0, -this.normals[i + 1])
      } else if (this.name.startsWith('hand')) {
        shadow = 0.23 * Math.exp(-(y * y) / 0.001)
      } else if (this.name === 'skirt') {
        const pleat = 0.5 + 0.5 * cos(10 * Math.atan2(x, z))
        shadow = pleat ** 5 * 0.22 + 0.21 * Math.exp(-(((y - 0.038) / 0.029) ** 2))
      }
      if (!shadow) continue
      this.colors[i] = Math.round(this.colors[i] * (1 - 0.89 * shadow))
      this.colors[i + 1] = Math.round(this.colors[i + 1] * (1 - shadow))
      this.colors[i + 2] = Math.round(this.colors[i + 2] * (1 - 0.76 * shadow))
    }
  }
  bake(glow = false) {
    let geo = this.cached
    if (!this.positions.length && !geo) return
    if (!geo) {
      this.contactShade()
      geo = new BufferGeometry()
      geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
      geo.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
      geo.setAttribute('color', new Uint8BufferAttribute(this.colors, 3, true))
      geo.setIndex(this.indices)
      modelCache.set(this.actor + ':' + this.name, geo)
    }
    this.positions = []
    this.normals = []
    this.colors = []
    this.indices = []
    const mesh = new Mesh(geo, glow ? light : cloth)
    mesh.castShadow = !glow
    mesh.receiveShadow = !glow
    this.add(mesh)
  }
}

// A cap built from a variable hairline. The temples fall in front of each ear,
// the nape wraps under the skull, and the front overhangs the forehead.
function coiffure(head: Part, index: number) {
  const girl = index === 2,
    giant = index === 3,
    swept = index === 4
  const n = 108,
    m = 20,
    points: number[] = [],
    triangles: number[] = []
  const top = giant ? 0.244 : girl ? 0.284 : 0.269
  for (let j = 0; j <= m; j++) {
    for (let i = 0; i < n; i++) {
      const angle = (i * 2 * PI) / n,
        c = cos(angle),
        s = sin(angle)
      const temple = Math.max(0, Math.min(1, (c - 0.29) * 7))
      let edge = -0.127 + 0.12 * Math.max(0, 1 - Math.abs(c - 0.18)) ** 3
      edge += (0.109 + 0.02 * c + (giant ? 0.04 : girl ? 0.045 : 0) - edge) * temple
      if (giant) edge -= 0.053 * temple * (1 - Math.abs(2 * (((i * 9) / n) % 1) - 1))
      const t = (j - 1) / (m - 1)
      const lat =
        j === 0
          ? Math.asin((edge - 0.027) / (top - 0.027))
          : Math.asin((edge - 0.027) / (top - 0.027)) * (1 - t) + (t * PI) / 2
      const radius = (j === 0 ? 0.83 : 1) * cos(lat) * (1 + 0.034 * sin(t * PI))
      const z = (girl ? 0.266 : 0.252) * radius * c - 0.015
      points.push(0.249 * radius * s, 0.027 + (top - 0.027) * sin(lat), z)
      if (j) {
        const a = (j - 1) * n + i,
          b = (j - 1) * n + ((i + 1) % n)
        triangles.push(a, b, a + n, b, b + n, a + n)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(points, 3))
  geo.setIndex(triangles)
  geo.computeVertexNormals()
  head.addShape(geo, hair)
  if (index === 1) {
    // Little cowlick behind the right ear.
    for (const t of [0, 1])
      head.rod(hair, [0.177, 0.106, -0.126], [0.218 + 0.04 * t, 0.225 - 0.057 * t, -0.151], 0.017, 0.002)
  }
  if (girl) {
    // Slim, curved tips tuck back toward the forehead. Their roots overlap
    // inside the crown, preserving a continuous part in profile.
    const fringe: Ring[][] = [
      [
        [0.017, 0.002, 0.002, -0.197, 0.126],
        [0.053, 0.031, 0.021, -0.175, 0.143],
        [0.102, 0.046, 0.033, -0.167, 0.153],
        [0.159, 0.053, 0.041, -0.143, 0.131],
        [0.219, 0.068, 0.047, -0.11, 0.093],
        [0.26, 0.037, 0.018, -0.065, 0.059],
        [0.27, 0, 0, -0.05, 0.052],
      ],
      [
        [0.059, 0.001, 0.001, -0.023, 0.218],
        [0.07, 0.019, 0.012, -0.041, 0.224],
        [0.106, 0.039, 0.024, -0.07, 0.221],
        [0.148, 0.054, 0.036, -0.081, 0.204],
        [0.183, 0.061, 0.044, -0.081, 0.178],
        [0.213, 0.061, 0.042, -0.075, 0.143],
        [0.247, 0.055, 0.032, -0.048, 0.112],
        [0.276, 0.037, 0.03, -0.021, 0.055],
        [0.278, 0, 0, -0.01, 0.035],
      ],
      [
        [0.066, 0.002, 0.002, 0.108, 0.195],
        [0.085, 0.021, 0.011, 0.09, 0.205],
        [0.113, 0.035, 0.027, 0.063, 0.218],
        [0.149, 0.048, 0.034, 0.049, 0.212],
        [0.181, 0.051, 0.038, 0.035, 0.187],
        [0.216, 0.055, 0.04, 0.02, 0.149],
        [0.25, 0.041, 0.036, 0.007, 0.108],
        [0.277, 0.031, 0.024, 0, 0.055],
        [0.28, 0, 0, -0.007, 0.031],
      ],
      [
        [0.019, 0.001, 0.001, 0.194, 0.123],
        [0.074, 0.027, 0.018, 0.179, 0.142],
        [0.112, 0.046, 0.029, 0.154, 0.154],
        [0.156, 0.055, 0.04, 0.133, 0.152],
        [0.201, 0.066, 0.046, 0.098, 0.132],
        [0.247, 0.06, 0.04, 0.067, 0.083],
        [0.269, 0, 0, 0.036, 0.07],
      ],
    ]
    for (const rows of fringe) head.loft(hair, rows, 24)
  }
  if (swept) {
    // The crest is swept across the forehead before turning forward. Each
    // blade has an independent outer tip, so the zigzag also reads in profile.
    head.loft(
      hair,
      [
        [0.099, 0, 0, -0.008, 0.073],
        [0.111, 0.216, 0.195, -0.01, 0.031],
        [0.127, 0.237, 0.217, -0.002, 0.025],
        [0.158, 0.243, 0.233, 0.002, 0.021],
        [0.187, 0.223, 0.214, 0.024, 0.034],
        [0.219, 0.196, 0.205, 0.069, 0.064],
        [0.247, 0.158, 0.175, 0.119, 0.099],
        [0.273, 0.135, 0.149, 0.167, 0.133],
        [0.302, 0.094, 0.106, 0.215, 0.201],
        [0.332, 0.056, 0.068, 0.271, 0.254],
        [0.374, 0.002, 0.002, 0.361, 0.329],
      ],
      32,
    )
    head.loft(
      hair,
      [
        [0.109, 0, 0, 0.103, 0.155],
        [0.121, 0.099, 0.083, 0.147, 0.15],
        [0.152, 0.129, 0.12, 0.162, 0.17],
        [0.183, 0.121, 0.123, 0.193, 0.189],
        [0.217, 0.097, 0.103, 0.237, 0.222],
        [0.236, 0.071, 0.082, 0.272, 0.254],
        [0.253, 0.05, 0.059, 0.31, 0.289],
        [0.271, 0.002, 0.002, 0.396, 0.341],
      ],
      24,
    )
    head.loft(
      hair,
      [
        [0.082, 0.001, 0.001, 0.359, 0.336],
        [0.112, 0.059, 0.05, 0.272, 0.269],
        [0.128, 0.105, 0.074, 0.212, 0.216],
        [0.142, 0.133, 0.112, 0.147, 0.162],
        [0.163, 0.132, 0.117, 0.138, 0.143],
        [0.182, 0.097, 0.094, 0.134, 0.127],
        [0.197, 0, 0, 0.113, 0.096],
      ],
      24,
    )
  }
  if (!girl) return []
  return sides.map((s) => {
    const tail = new Part(head, 'tail' + s, s * 0.181, -0.063, -0.133)
    tail.oval(0xd9314c, 0.014 * s, 0, 0, 0.049, 0.047, 0.05, 0, 20)
    tail.oval(0xff5874, 0.032 * s, -0.009, -0.005, 0.047, 0.043, 0.042, 0, 20)
    tail.loft(
      hair,
      [
        [-0.213, 0.001, 0.001, 0.173 * s, -0.072],
        [-0.173, 0.029, 0.032, 0.148 * s, -0.078],
        [-0.13, 0.055, 0.051, 0.128 * s, -0.069],
        [-0.09, 0.072, 0.069, 0.103 * s, -0.046],
        [-0.062, 0.071, 0.068, 0.084 * s, -0.031],
        [-0.034, 0.059, 0.056, 0.067 * s, -0.014],
        [-0.01, 0.034, 0.031, 0.047 * s, -0.009],
        [0.004, 0, 0, 0.037 * s, -0.007],
      ],
      22,
    )
    tail.loft(
      hair,
      [
        [-0.195, 0, 0, 0.088 * s, -0.059],
        [-0.166, 0.026, 0.025, 0.081 * s, -0.064],
        [-0.129, 0.05, 0.049, 0.073 * s, -0.061],
        [-0.093, 0.056, 0.06, 0.068 * s, -0.048],
        [-0.057, 0.046, 0.054, 0.059 * s, -0.035],
        [-0.019, 0, 0, 0.039 * s, -0.018],
      ],
      18,
    )
    return tail
  })
}

// All layers track the curved cheek surface, including the lip at each corner.
function smile(head: Part, index: number, profile: Ring[]) {
  const width = [0.102, 0.052, 0.129, 0.14][index - 1]
  const depth = [0.067, 0.044, 0.08, 0.081][index - 1]
  const mouth = new Part(head, 'smile', 0, [-0.129, -0.11, -0.115, -0.116][index - 1], 0)
  function surface(x: number, y: number) {
    const j = profile.findIndex(([h]) => h >= y)
    const [a, w1, d1, , z1 = 0] = profile[j - 1],
      [b, w2, d2, , z2 = 0] = profile[j]
    const f = (y - a) / (b - a)
    return (
      z1 + (z2 - z1) * f + (d1 + (d2 - d1) * f) * Math.sqrt(Math.max(0, 1 - (x / (w1 + (w2 - w1) * f)) ** 2))
    )
  }
  function strip(color: number, span: number, offset: number, top: number, bottom: number, tongue = false) {
    mouth.patch(color, 32, 7, (t, r) => {
      const u = (2 * t - 1) * span + (tongue && index === 1 ? 0.085 : 0)
      const x = width * u
      const upper =
        (index === 3 ? 0.004 : 0.012) * u * u + (index === 4 ? 0.014 : index === 1 ? 0.008 : 0) * u
      const shape = 1 - Math.pow(Math.abs(u), index === 2 ? 2.5 : 2.26)
      const lo = upper - depth * shape
      const thickness = tongue ? 1 - (2 * t - 1) ** 2 : Math.pow(shape, 0.5)
      const y = tongue
        ? lo + 0.006 + depth * 0.42 * thickness * r
        : lo + bottom * thickness + (upper - top * thickness - lo - bottom * thickness) * r
      return [x, y, surface(x, mouth.position.y + y) + offset]
    })
  }
  strip(0x4b1c22, 1, 0.003, 0, 0)
  strip(0x8f2d3a, 0.965, 0.0047, 0.006, 0.007)
  strip(0xf2717e, 0.65, 0.0068, 0, 0, true)
  if (index === 3 || index === 1) {
    // The small curl at the corner is characteristic of the hand-drawn smiles.
    const a = index === 3 ? -0.129 : -0.102
    for (let j = 0; j < 6; j++) {
      const p = (k: number): Point => {
        const t = (k / 6) * PI,
          x = a - 0.01 * sin(t),
          y = (index === 3 ? 0.013 : 0.009) - 0.01 * cos(t)
        return [x, y, surface(x, y + mouth.position.y) + 0.004]
      }
      mouth.rod(0x823726, p(j), p(j + 1), 0.0026, 0.0026, 6)
    }
  }
  return mouth
}

function face(head: Part, index: number, { skin }: Outfit) {
  const glasses = index === 1,
    girl = index === 2,
    giant = index === 3,
    swept = index === 4
  const profile: Ring[] = [
    [-0.219, 0, 0, 0, 0.064],
    [-0.211, 0.067, 0.08, 0, 0.054],
    [-0.19, 0.129, 0.129, 0, 0.036],
    [-0.166, 0.163, 0.156, 0, 0.029],
    [-0.139, 0.19, 0.177, 0, 0.021],
    [-0.113, 0.207, 0.19, 0, 0.016],
    [-0.092, 0.218, 0.2, 0, 0.012],
    [-0.065, 0.226, 0.21, 0, 0.007],
    [-0.023, 0.23, 0.218],
    [0.021, 0.23, 0.216],
    [0.078, 0.222, 0.211],
    [0.117, 0.206, 0.189],
    [0.169, 0.167, 0.157],
    [0.206, 0.115, 0.112],
    [0.229, 0, 0],
  ]
  for (const row of profile) {
    const f = Math.max(0, -row[0] / 0.219)
    if (giant) row[1] *= 1 + 0.117 * f
    if (girl) row[1] *= 1 - 0.09 * f
    if (swept) {
      row[1] *= 1 - 0.18 * f * f
      row[4] = (row[4] ?? 0) + 0.048 * f * f * f
    }
  }
  head.loft(skin, profile, 64, true)
  const eyes = new Part(head, 'eyes', 0, giant ? 0.0 : -0.009, 0.206)
  const lids = new Part(head, 'lids', 0, eyes.position.y, 0)
  const brows = new Part(head, 'brows', 0, 0, 0)
  const x0 = glasses ? 0.085 : girl ? 0.084 : giant ? 0.062 : 0.068
  const radius = glasses ? 0.081 : girl ? 0.047 : giant ? 0.036 : 0.064
  const height = glasses ? 0.088 : girl ? 0.063 : giant ? 0.047 : 0.084
  for (const s of sides) {
    const x = s * x0
    head.oval(skin, s * 0.226, -0.066, 0.004, 0.046, 0.067, 0.041, 0.21 * -s, 18)
    head.oval(
      giant ? 0xce7046 : 0xeb956c,
      s * 0.239,
      -0.064,
      0.033,
      0.023,
      0.039,
      0.015,
      -0.24 * s,
      14,
      0.42 * s,
    )
    head.oval(skin, s * 0.228, -0.078, 0.046, 0.014, 0.021, 0.011, 0, 12)
    // Brows sit just above the forehead. The arch changes with the character,
    // thinner and closer to the spectacle rims for Nobita.
    const browY = giant ? 0.057 : girl ? 0.065 : 0.079
    const browW = giant ? 0.05 : girl ? 0.038 : 0.051
    for (let i = -6; i < 6; i++) {
      const p = (t: number): Point => {
        const y = browY + (giant ? 0.026 : 0.023) * (1 - t * t) + (swept ? 0.012 : -0.008) * t
        const u = x0 + browW * t
        const f = Math.max(0, (y - 0.078) / 0.039)
        const r = 0.222 - f * 0.016
        return [s * u, y, (0.211 - 0.022 * f) * Math.sqrt(1 - (u / r) ** 2) + 0.005]
      }
      const w = giant ? 0.0062 : 0.0045
      brows.rod(ink, p(i / 6), p((i + 1) / 6), w * (1 - 0.023 * i * i), w * (1 - 0.023 * (i + 1) ** 2))
    }
    // A closed smile arc takes over during the narrowest part of a blink.
    const blinkLine = (a: number): Point => {
      const u = x + a * radius * 0.78
      const z = 0.224 * Math.sqrt(1 - (u / 0.24) ** 2)
      return [u, 0.016 * (1 - a * a) - 0.005, z]
    }
    for (let j = -6; j < 6; j++) {
      const width = (k: number) => 0.0056 * (1 - 0.021 * k * k)
      lids.rod(ink, blinkLine(j / 6), blinkLine((j + 1) / 6), width(j), width(j + 1), 6)
    }
    const yaw = s * (girl ? 0.32 : 0.214)
    const depth = glasses || swept ? 0.035 : 0.031
    const pupil = girl ? 0.034 : giant ? 0.013 : glasses ? 0.017 : 0.021
    const cx = -s * radius * (girl ? 0.175 : glasses ? 0.423 : 0.275)
    const cy = giant ? -0.009 : glasses ? -0.003 : -0.001
    eyes.oval(0xfffdf6, x, 0, -0.007, radius, height, depth, 0, 32, yaw)
    // Project the eyelid, irises and paired catchlights onto the eye itself.
    // The painted edge remains curved and attached when the eyes blink.
    const onEye = (u: number, v: number, lift: number): Point => {
      const z = depth * Math.sqrt(Math.max(0, 1 - (u / radius) ** 2 - (v / height) ** 2)) + lift
      return [x + u * cos(yaw) + z * sin(yaw), v, -0.007 + z * cos(yaw) - u * sin(yaw)]
    }
    function iris(color: number, dx: number, dy: number, r: number, h: number, lift: number) {
      eyes.patch(color, 22, 4, (u, v) => {
        const a = u * 2 * PI
        return onEye(cx + (dx + r * v * sin(a)) * pupil, cy + (dy + h * v * cos(a)) * pupil, lift)
      })
    }
    iris(ink, 0, 0, 1, 1.51, 0.0012)
    iris(girl ? 0x9b5334 : 0x894633, 0, -0.49, 0.8, 0.89, 0.0023)
    iris(ink, 0, 0.2, 0.77, 1.075, 0.003)
    iris(0xffffff, -0.23, 0.56, 0.27, 0.36, 0.004)
    if (girl || glasses) iris(0xfff5cf, 0.32, -0.61, 0.14, 0.16, 0.004)
    if (!glasses) {
      const arc = (u: number): Point => {
        const a = u * PI
        return onEye(radius * 0.976 * cos(a), height * 0.981 * sin(a), 0.001)
      }
      const thick = girl ? 0.005 : 0.0031
      for (let j = 0; j < 16; j++) {
        const w = (k: number) => thick * (0.21 + 0.79 * sin((PI * k) / 16))
        eyes.rod(ink, arc(j / 16), arc((j + 1) / 16), w(j), w(j + 1), 6)
      }
      if (girl)
        for (let j = 0; j < 2; j++) {
          const u = 0.26 - 0.1 * j
          const a = arc(s > 0 ? u : 1 - u)
          eyes.rod(
            ink,
            a,
            [a[0] + s * (0.016 + 0.003 * j), a[1] + 0.021 - 0.009 * j, a[2] - 0.009],
            0.006,
            0.0008,
          )
        }
    } else {
      // Thin, rounded tortoiseshell eyewire, nested bevel, and folding temple hinge.
      const rim = s * 0.091
      head.addShape(
        new TorusGeometry(1, 0.048, 10, 56).scale(0.087, 0.095, 0.09),
        0x362429,
        rim,
        -0.01,
        0.241,
        0,
        0,
        s * 0.203,
      )
      head.addShape(
        new TorusGeometry(1, 0.014, 6, 56).scale(0.085, 0.093, 0.09),
        0x745040,
        rim,
        -0.01,
        0.245,
        0,
        0,
        s * 0.203,
      )
      head.rod(ink, [s * 0.178, -0.01, 0.222], [s * 0.227, -0.009, 0.035], 0.0059)
      head.rod(ink, [s * 0.227, -0.009, 0.035], [s * 0.224, -0.036, -0.019], 0.0065)
      head.rod(0x9e7242, [s * 0.181, -0.018, 0.211], [s * 0.181, -0.003, 0.211], 0.0065)
      head.oval(0xffdb98, s * 0.185, -0.009, 0.214, 0.004, 0.004, 0.005)
      head.oval(0xffe4ab, s * 0.017, -0.066, 0.236, 0.007, 0.013, 0.006, s * 0.36, 12)
    }
  }
  if (glasses) head.rod(ink, [-0.009, -0.009, 0.258], [0.009, -0.009, 0.258], 0.0059)
  if (swept) {
    // Angular bridge, upturned tip and lower plane of Suneo's nose.
    head.loft(
      skin,
      [
        [-0.104, 0.001, 0.001, 0, 0.208],
        [-0.097, 0.022, 0.031, 0, 0.228],
        [-0.083, 0.028, 0.058, 0, 0.241],
        [-0.076, 0.023, 0.05, 0, 0.244],
        [-0.068, 0.019, 0.033, 0, 0.231],
        [-0.053, 0.001, 0.001, 0, 0.207],
      ],
      18,
    )
  } else if (giant) {
    head.loft(
      0xf59c66,
      [
        [-0.094, 0, 0, 0, 0.215],
        [-0.09, 0.034, 0.025, 0, 0.221],
        [-0.079, 0.056, 0.042, 0, 0.219],
        [-0.064, 0.058, 0.044, 0, 0.218],
        [-0.048, 0.045, 0.037, 0, 0.216],
        [-0.038, 0.021, 0.018, 0, 0.212],
        [-0.034, 0, 0, 0, 0.21],
      ],
      26,
    )
    head.rod(0xa35339, [0, -0.092, 0.213], [0, -0.107, 0.211], 0.0027, 0.0023, 6)
  } else {
    const size = girl ? 0.012 : 0.021
    head.oval(skin, 0, girl ? -0.073 : -0.087, 0.22, size, size * 0.87, size * 1.06, 0, 26)
    head.oval(0xed9a6a, 0, girl ? -0.08 : -0.099, 0.217, size * 0.72, 0.004, 0.011, 0, 12)
  }
  return { eyes, lids, brows, mouth: smile(head, index, profile), locks: coiffure(head, index) }
}

function outfit(torso: Part, index: number, { skin, shirt, shorts }: Outfit) {
  const girl = index === 2,
    giant = index === 3
  torso.loft(
    giant ? 0xe6905e : skin,
    [
      [0.307, 0.064, 0.064],
      [0.381, 0.069, 0.068],
      [0.424, 0.071, 0.072],
      [0.491, 0.096, 0.098],
    ],
    26,
  )
  if (giant) {
    torso.loft(
      shirt,
      [
        [0.015, 0, 0],
        [0.023, 0.284, 0.201],
        [0.04, 0.322, 0.231],
        [0.075, 0.339, 0.246],
        [0.134, 0.347, 0.255],
        [0.188, 0.343, 0.255],
        [0.303, 0.334, 0.235],
        [0.405, 0.31, 0.209],
        [0.449, 0.275, 0.179],
        [0.49, 0.151, 0.123],
        [0.495, 0, 0],
      ],
      36,
    )
    torso.loft(
      0xffeb8b,
      [
        [0.205, 0.345, 0.255],
        [0.286, 0.339, 0.242],
      ],
      36,
    )
    torso.loft(
      0xe86e22,
      [
        [0.441, 0.182, 0.16],
        [0.474, 0.188, 0.155],
        [0.499, 0.141, 0.137],
        [0.508, 0.098, 0.089],
      ],
      26,
    )
    return
  }
  torso.loft(
    shirt,
    [
      [0, 0, 0],
      [0.008, 0.137, 0.11],
      [0.034, 0.151, 0.119],
      [0.066, 0.149, 0.118],
      [0.17, girl ? 0.124 : 0.138, 0.105],
      [0.272, 0.154, 0.113],
      [0.319, 0.154, 0.106],
      [0.344, 0.129, 0.094],
      [0.375, 0.07, 0.061],
      [0.379, 0, 0],
    ],
    26,
  )
  if (!girl)
    torso.loft(
      shirt,
      [
        [0.017, 0.146, 0.113],
        [0.023, 0.154, 0.121],
        [0.049, 0.153, 0.12],
        [0.055, 0.149, 0.118],
      ],
      26,
    )
  // The collar is draped on the curved pullover, with a folded border and a
  // narrow warm underside. Both points run continuously up to the neck.
  torso.loft(
    white,
    [
      [0.328, 0.135, 0.106],
      [0.344, 0.132, 0.101],
      [0.357, 0.118, 0.095],
      [0.386, 0.085, 0.082],
      [0.394, 0.07, 0.074],
      [0.39, 0.061, 0.067],
    ],
    36,
  )
  for (const s of sides) {
    const lapel = (u: number, v: number, lift: number): Point => {
      const a = s === 1 ? u : 1 - u
      const x = 0.081 + (a * 0.139 - 0.081) * v
      const y = 0.236 + v * (0.146 - 0.04 * a - 0.006 * sin(a * PI)) + 0.005 * a
      const f = Math.max(0, (y - 0.319) / 0.063)
      const width = 0.162 - 0.06 * f
      const z =
        (0.119 - 0.025 * f) * Math.sqrt(Math.max(0.03, 1 - (x / width) ** 2)) + 0.009 * sin(a * PI) * v
      return [x * s, y, z + lift]
    }
    torso.patch(girl ? 0xb86770 : 0xbd933a, 12, 9, (u, v) => {
      const [x, y, z] = lapel(u, v, 0.001)
      return [x, y - 0.006, z]
    })
    torso.patch(0xe3dacb, 14, 10, (u, v) => lapel(u, v, 0.003))
    torso.patch(white, 14, 10, (u, v) => lapel(u, 0.024 + 0.976 * v, 0.006))
    // Raised hem tapering towards the stitched tip.
    for (const e of [0, 1])
      for (let j = 1; j < 8; j++) {
        torso.rod(0xfffdf6, lapel(e, j / 8, 0.006), lapel(e, (j + 1) / 8, 0.006), 0.0021, 0.0021, 6)
      }
  }
  torso.oval(0xeee4d1, 0, 0.321, 0.113, 0.008, 0.008, 0.005)
  torso.oval(0xfffcf6, 0, 0.322, 0.118, 0.005, 0.005, 0.003)
  for (const s of sides) {
    const base = girl ? 0.061 : 0.037
    const crease = girl ? 0xe4758c : index === 1 ? 0xf4ad19 : 0x1a986c
    torso.patch(crease, 9, 2, (u, v) => {
      const a = s === 1 ? u : 1 - u
      const x = 0.075 + 0.061 * a
      const y = base + 0.04 + 0.029 * a + 0.006 * v * sin(a * PI)
      const w = girl ? 0.146 : 0.15
      return [x * s, y, (girl ? 0.109 : 0.115) * Math.sqrt(Math.max(0.01, 1 - (x * x) / (w * w))) + 0.004]
    })
  }
  if (girl) {
    const skirt = new Part(torso, 'skirt')
    skirt.loft(
      shorts,
      [
        [-0.155, 0, 0],
        [-0.157, 0.206, 0.17],
        [-0.15, 0.221, 0.182],
        [-0.112, 0.212, 0.174],
        [0.012, 0.163, 0.131],
        [0.055, 0.153, 0.125],
        [0.058, 0, 0],
      ],
      32,
    )
    skirt.loft(
      0xa91942,
      [
        [-0.145, 0.221, 0.182],
        [-0.135, 0.218, 0.18],
      ],
      32,
    )
    torso.loft(
      shorts,
      [
        [0.039, 0.155, 0.127],
        [0.073, 0.152, 0.121],
        [0.077, 0.127, 0.112],
      ],
      26,
    )
    return skirt
  }
}

function limbs(body: Part, torso: Part, index: number, leg: number, { skin, shirt, shorts, shoes }: Outfit) {
  const giant = index === 3,
    girl = index === 2
  return sides.map((s) => {
    const arm = new Part(torso, 'arm' + s, (giant ? 0.291 : 0.146) * s, giant ? 0.363 : 0.283, 0)
    const elbow = new Part(arm, 'elbow' + s, 0, -0.188, 0)
    const w = giant ? 1.64 : girl ? 0.94 : 1.035
    const rib = giant ? 0xe36f22 : girl ? 0xe87a96 : index === 1 ? 0xf2ae14 : 0x189a6c
    arm.loft(
      shirt,
      [
        [-0.22, 0, 0],
        [-0.206, 0.042 * w, 0.043 * w],
        [-0.186, 0.055 * w, 0.054 * w],
        [-0.15, 0.055 * w, 0.057 * w],
        [-0.103, 0.054 * w, 0.058 * w],
        [-0.041, 0.059 * w, 0.061 * w],
        [-0.012, 0.061 * w, 0.062 * w],
        [0.017 * w, 0.056 * w, 0.057 * w],
        [0.039 * w, 0.042 * w, 0.043 * w],
        [0.052 * w, 0.025 * w, 0.024 * w],
        [0.057 * w, 0, 0],
      ],
      20,
    )
    elbow.loft(
      shirt,
      [
        [-0.159, 0, 0],
        [-0.154, 0.043 * w, 0.044 * w],
        [-0.136, 0.049 * w, 0.048 * w],
        [-0.13, 0.053 * w, 0.052 * w],
        [-0.117, 0.055 * w, 0.054 * w],
        [-0.069, 0.053 * w, 0.054 * w],
        [-0.034, 0.055 * w, 0.056 * w],
        [-0.02, 0.054 * w, 0.054 * w],
        [-0.015, 0.058 * w, 0.058 * w],
        [0.002, 0.057 * w, 0.058 * w],
        [0.027 * w, 0.047 * w, 0.047 * w],
        [0.043 * w, 0.032 * w, 0.032 * w],
        [0.052 * w, 0, 0],
      ],
      20,
    )
    elbow.loft(
      rib,
      [
        [-0.166, 0, 0],
        [-0.166, 0.049 * w, 0.05 * w],
        [-0.14, 0.053 * w, 0.054 * w],
        [-0.138, 0.055 * w, 0.056 * w],
        [-0.136, 0.052 * w, 0.053 * w],
      ],
      20,
    )
    elbow.rod(shirt, [0, -0.159, 0], [0, -0.143, 0], 0.05 * w, 0.053 * w, 20)
    elbow.rod(skin, [0, -0.152, 0], [0, -0.199, 0], 0.033 * w, 0.04 * w, 16)
    elbow.oval(skin, 0, -0.183, 0, 0.035 * w, 0.034 * w, 0.035 * w, 0, 16)
    const hand = new Part(elbow, 'hand' + s, 0, -0.179, 0)
    hand.scale.setScalar(giant ? 1.62 : girl ? 0.96 : 1.13)
    const open = (index === 1 && s === -1) || (girl && s === 1)
    // Four tapered fingers blend into a cupped palm and a separate thumb.
    // The raised hand opens toward the viewer, the resting fist curls inward.
    hand.oval(skin, 0, -0.032, 0, 0.055, 0.052, 0.042, 0, 22)
    for (let k = 0; k < 4; k++) {
      const a = (k - 1.5) / 1.5
      const x = s * a * 0.038
      const tipY = -0.065 - (open ? (girl ? 0.017 : 0.034) : 0.002) + [0.006, 0, 0.003, 0.01][k]
      const tipX = x * (open ? (girl ? 1.06 : 1.27) : 1.01)
      const tipZ = open ? 0.014 : 0.03
      hand.rod(skin, [x, -0.039, 0.002], [tipX, tipY, tipZ], 0.016, 0.013, 12)
      hand.oval(skin, tipX, tipY, tipZ, 0.0145, 0.016, 0.015, 0, 12)
      if (!open) hand.oval(skin, tipX, tipY + 0.017, 0.032, 0.016, 0.025, 0.017, 0, 14)
    }
    const thumb: Point = [
      s * (open ? (girl ? 0.049 : 0.076) : 0.014),
      open ? -0.032 : -0.039,
      open ? 0.039 : 0.053,
    ]
    hand.rod(skin, [s * 0.039, -0.018, 0.026], thumb, 0.025, 0.019, 14)
    hand.oval(skin, ...thumb, 0.02, 0.022, 0.02, 0, 14)
    const hip = new Part(body, 'hip' + s, (giant ? 0.161 : girl ? 0.076 : 0.091) * s, 0, 0)
    const knee = new Part(hip, 'knee' + s, 0, -leg, 0)
    const foot = new Part(knee, 'foot' + s, 0, -leg, 0)
    const r = giant ? 0.089 : girl ? 0.052 : 0.056
    hip.rod(skin, [0, 0, 0], [0, -leg, 0], r * 1.17, r, 16)
    if (girl) hip.rod(shorts, [0, -0.004, 0], [0, -0.09, 0], 0.073, 0.068, 16)
    knee.oval(skin, 0, 0, 0, r, r, r, 0, 14)
    if (!giant) {
      knee.rod(skin, [0, 0, 0], [0, -0.15, 0], r, r * 0.87, 16)
    }
    const sock = girl ? 0.008 : giant ? 0.068 : 0.105
    knee.loft(
      white,
      [
        [-leg, 0, 0],
        [-leg, r * 0.92, r * 0.92],
        [-leg + 0.041, r * 0.97, r * 0.96],
        [-leg + 0.047, r * 1.016, r * 1.016],
        [-leg + 0.053, r * 0.976, r * 0.97],
        [-leg + 0.061, r * 1.01, r * 0.99],
        [-sock - 0.027, r * 1.059, r * 1.062],
        [-sock, r * 1.04, r * 1.046],
      ],
      22,
    )
    knee.loft(
      0xf2efe5,
      [
        [-sock - 0.022, r * 1.049, r * 1.059],
        [-sock - 0.019, r * 1.111, r * 1.119],
        [-sock - 0.003, r * 1.103, r * 1.105],
        [-sock, r * 1.013, r * 1.017],
        [-sock, r * 0.92, r * 0.92],
      ],
      22,
    )
    knee.rod(white, [0, -sock - 0.007, 0], [0, -sock - 0.016, 0], r * 1.119, r * 1.122, 24)
    foot.scale.x = giant ? 1.51 : girl ? 0.954 : 1.067
    foot.rotation.y = s * (giant ? 0.29 : girl ? 0.137 : 0.255)
    foot.loft(
      0xfff6df,
      [
        [-0.088, 0, 0, 0, 0.055],
        [-0.0897, 0.073, 0.14, 0, 0.055],
        [-0.086, 0.08, 0.145, 0, 0.055],
        [-0.08, 0.084, 0.149, 0, 0.055],
        [-0.068, 0.084, 0.15, 0, 0.055],
        [-0.065, 0.081, 0.147, 0, 0.055],
        [-0.065, 0, 0, 0, 0.055],
      ],
      32,
    )
    foot.loft(
      shoes,
      [
        [-0.071, 0.08, 0.147, 0, 0.055],
        [-0.057, 0.084, 0.151, 0, 0.055],
        [-0.036, 0.084, 0.149, 0, 0.054],
        [-0.016, 0.081, 0.14, 0, 0.05],
        [0.002, 0.08, 0.126, 0, 0.039],
        [0.017, 0.076, 0.105, 0, 0.022],
        [0.026, 0.071, 0.085, 0, 0.006],
        [0.032, 0.064, 0.068, 0, -0.004],
        [0.032, 0.052, 0.06, 0, -0.001],
        [0.027, 0, 0],
      ],
      32,
    )
    // Oval instep, welt and heel tab; maintain a rounded toe in profile.
    foot.oval(0xe8e4cc, 0, 0.022, 0.067, 0.057, 0.016, 0.067, 0, 24)
    foot.oval(white, 0, 0.026, 0.066, 0.052, 0.016, 0.061, 0, 24)
    foot.oval(shoes, 0, -0.012, -0.084, 0.031, 0.038, 0.012, 0, 18)
    foot.rod(white, [-0.018, -0.004, -0.095], [0.018, -0.004, -0.095], 0.0027)
    foot.loft(
      0xe1d6be,
      [
        [-0.082, 0.084, 0.149, 0, 0.055],
        [-0.079, 0.0846, 0.1496, 0, 0.055],
      ],
      32,
    )
    // Recessed rubber tread showing beneath the shoe in flight.
    for (let i = -3; i <= 3; i++) {
      const extent = 0.064 * Math.sqrt(1 - 0.073 * i * i)
      foot.rod(0xd8c49f, [-extent, -0.085, 0.055 + i * 0.034], [extent, -0.085, 0.055 + i * 0.034], 0.0055)
    }
    return { s, arm, elbow, hand, hip, knee, foot }
  })
}

// Join a single waist to two cuffs. Both halves share the front/back rise;
// the inner seams split only below the crotch. Skinning the same mesh to the
// existing hip and knee pivots avoids visible stacked cylinders in a stride.
function trousers(body: Part, joints: ReturnType<typeof limbs>, color: number, giant: boolean) {
  const bones = [body, ...joints.flatMap((j) => [j.hip, j.knee])].map((part) => {
    const bone = new Bone()
    bone.name = 'trouser-' + part.name
    part.add(bone)
    return bone
  })
  const key = 'pants:' + color
  let geo = modelCache.get(key)
  if (!geo) {
    const positions: number[] = [],
      colors: number[] = [],
      indices: number[] = [],
      skin: number[] = [],
      weights: number[] = []
    const base = new Color(color)
    const n = 40
    // height, half-width, depth, split, seam shading.
    type Section = [number, number, number, number, number?]
    const rows: Section[] = giant
      ? [
          [0.082, 0.282, 0.19, 0],
          [0.042, 0.301, 0.214, 0, 0.78],
          [0.011, 0.317, 0.225, 0, 0.81],
          [-0.031, 0.323, 0.226, 0],
          [-0.067, 0.326, 0.218, 0.15],
          [-0.091, 0.327, 0.207, 0.42],
          [-0.117, 0.325, 0.192, 0.73],
          [-0.144, 0.322, 0.174, 1],
          [-0.178, 0.323, 0.169, 1],
          [-0.208, 0.318, 0.165, 1],
          [-0.244, 0.311, 0.157, 1],
          [-0.277, 0.301, 0.151, 1],
          [-0.289, 0.299, 0.15, 1, 0.85],
          [-0.294, 0.301, 0.151, 1],
          [-0.307, 0.299, 0.15, 1],
          [-0.311, 0.296, 0.146, 1, 0.87],
          [-0.311, 0.242, 0.088, 1, 0.68],
        ]
      : [
          [0.049, 0.132, 0.1, 0],
          [0.02, 0.141, 0.113, 0, 0.74],
          [0.003, 0.16, 0.123, 0, 0.82],
          [-0.023, 0.168, 0.126, 0],
          [-0.044, 0.173, 0.125, 0.12],
          [-0.061, 0.176, 0.122, 0.37],
          [-0.076, 0.178, 0.118, 0.63],
          [-0.091, 0.179, 0.114, 0.86],
          [-0.104, 0.182, 0.11, 1],
          [-0.123, 0.178, 0.106, 1],
          [-0.132, 0.177, 0.105, 1, 0.82],
          [-0.135, 0.179, 0.107, 1],
          [-0.145, 0.178, 0.106, 1],
          [-0.149, 0.174, 0.103, 1, 0.85],
          [-0.149, 0.149, 0.06, 1, 0.68],
        ]
    joints.forEach(({ s, hip }, side) => {
      const offset = positions.length / 3
      const center = abs(hip.position.x)
      rows.forEach(([y, w, d, split, tone = 1], row) => {
        for (let col = 0; col <= n; col++) {
          const a = (PI * col) / n
          const x0 = w * sin(a)
          const x1 = center - (split === 1 ? w - center : center) * cos(2 * a)
          const x = col === 0 || col === n ? Math.max(0, x1) * split : (1 - split) * x0 + split * x1
          const z = d * ((1 - split ** 1.28) * cos(a) + split ** 1.28 * sin(2 * a))
          positions.push(s * x, y, z)
          const seam = 1 - 0.085 * Math.exp(-(((a - PI / 2) / 0.048) ** 2))
          const crease = 1 - 0.13 * Math.exp(-((x * x) / 0.001)) * split
          colors.push(...base.toArray().map((c) => Math.round(255 * c * tone * seam * crease)))
          const flex = Math.min(1, Math.max(0, (0.014 - y) / (giant ? 0.154 : 0.101)))
          const thigh =
            flex *
            Math.min(1, x / (giant ? 0.098 : 0.055) + Math.max(0, (-y - (giant ? 0.144 : 0.104)) / 0.019))
          const knee = giant ? Math.max(0, Math.min(1, (-y - 0.117) / 0.155)) : 0
          skin.push(0, 1 + side * 2, 2 + side * 2, 0)
          weights.push(1 - thigh, thigh * (1 - knee), thigh * knee, 0)
          if (row > 0 && col > 0) {
            const k = offset + row * (n + 1) + col
            if (s > 0) indices.push(k - n - 2, k - 1, k, k - n - 2, k, k - n - 1)
            else indices.push(k - n - 2, k, k - 1, k - n - 2, k - n - 1, k)
          }
        }
      })
    })
    geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new Uint8BufferAttribute(colors, 3, true))
    geo.setAttribute('skinIndex', new Uint16BufferAttribute(skin, 4))
    geo.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const normals = geo.getAttribute('normal')
    const half = (n + 1) * rows.length
    for (let row = 0; row < rows.length; row++) {
      const boundary = rows[row][3] === 1
      for (const side of [0, half]) {
        const k = side + row * (n + 1)
        if (boundary) {
          const nx = side === 0 ? 1 : -1
          normals.setXYZ(k, nx, 0, 0)
          normals.setXYZ(k + n, nx, 0, 0)
        } else {
          normals.setX(k, 0)
          normals.setX(k + n, 0)
        }
      }
    }
    geo.normalizeNormals()
    modelCache.set(key, geo)
  }
  const mesh = new SkinnedMesh(geo, cloth)
  mesh.name = 'trousers'
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  body.add(mesh)
  body.updateMatrixWorld(true)
  mesh.bind(new Skeleton(bones))
}

export function createHuman(
  index: number,
  attachCopter: (parent: Group, y: number) => (t: number, flying: boolean) => void,
): Hero {
  const look = outfits[index - 1]
  if (!look) throw new RangeError('Unknown human index ' + index)
  const { scale } = look
  const giant = index === 3
  const root = new Group()
  root.name = cast[index]
  const leg = giant ? 0.197 : 0.25
  const body = new Part(root, 'body')
  body.scale.setScalar(scale)
  const torso = new Part(body, 'torso')
  const head = new Part(torso, 'head', 0, giant ? 0.739 : 0.626, 0)
  if (giant) head.scale.set(1.099, 1.128, 1.134)
  if (index === 1 || index === 2) head.scale.setScalar(1.036)
  if (index === 4) head.scale.set(1.065, 0.929, 1)
  const { eyes, lids, brows, mouth, locks } = face(head, index, look)
  const skirt = outfit(torso, index, look)
  const joints = limbs(body, torso, index, leg, look)
  if (index !== 2) trousers(body, joints, look.shorts, giant)
  const parts: Part[] = []
  root.traverse((node) => {
    if (node instanceof Part) parts.push(node)
  })
  for (const part of parts) part.bake(part === eyes)
  const copter = attachCopter(head, [0.266, 0.282, 0.241, 0.265][index - 1])

  let phase = 0,
    stride = 0,
    flight = 0
  const update = (t: number, dt: number, speed: number, flying: boolean) => {
    speed = abs(speed)
    const step = Math.min(0.1, Math.max(dt, 0))
    const idle = sin(t * 2.9 + index)
    const run = Math.min(1, Math.max(0, (speed - 3.6) / 2.8))
    const advance = speed > 0 ? 2 * PI * Math.min(2.45, 0.68 + (speed * 0.28) / scale) : 0
    stride += ((flying ? 0 : Math.min(1, speed / 2.4)) - stride) * (1 - Math.exp(-step * 16))
    flight += ((flying ? 1 : 0) - flight) * (1 - Math.exp(-step * 9))
    phase += advance * step
    const swing = sin(phase) * stride
    const bounce = (0.5 - 0.5 * cos(phase * 2)) * stride
    const beat = t * 3.7 + index
    const blink = ((t + index * 0.37) % (3.45 + index * 0.175)) - 2.56
    eyes.scale.y = 0.00001 + 0.99999 * Math.min(1, Math.max(0, (abs(blink) - 0.03) * 14))
    eyes.position.z = 0.206 - 0.15 * Math.max(0, 1 - eyes.scale.y * 7)
    lids.position.z = -0.17 * eyes.scale.y
    eyes.position.x = 0.0033 * sin(t * 2.6 + index)
    brows.position.y = 0.003 * idle + 0.004 * flight
    mouth.scale.y = 1 + 0.014 * sin(t * 3.6 + index) + 0.022 * flight
    head.rotation.y = 0.125 * sin(t * 1.42 + index) * (1 - stride) + swing * 0.12
    head.rotation.z = 0.04 * sin(t * 1.65 + index) * (1 - stride) + swing * 0.046
    head.rotation.x = 0.028 * idle - (run * 0.11 + 0.066) * stride - 0.276 * flight
    torso.rotation.y = -swing * 0.16
    torso.rotation.z = (0.015 * sin(t * 2.11 + index) + 0.008) * (1 - stride) + 0.041 * swing
    torso.rotation.x = (0.076 + 0.138 * run) * stride + 0.295 * flight + 0.009 * idle
    const rest = (1 - flight) * (1 - stride)
    const tilt = [-0.058, 0.083, -0.017, -0.095][index - 1]
    head.rotation.z += rest * (tilt + 0.038 * sin(t * 1.1 + index))
    head.rotation.y += rest * (index === 4 ? 0.078 : index === 3 ? 0.085 : 0)
    torso.rotation.y +=
      rest * (0.048 * sin(t * 1.92 + index) + (index === 4 ? 0.033 : index === 2 ? 0.104 : 0))
    torso.rotation.z += rest * (index === 2 ? -0.04 : index === 4 ? 0.046 : 0)
    torso.position.y = 0.004 * idle
    // Keep weight over the planted foot, then lift from toe-off into the aerial phase.
    body.position.y =
      scale *
      (leg * 2 +
        0.09 -
        0.062 * swing * swing +
        (0.041 + 0.055 * run) * bounce ** 4 +
        0.025 * flight * sin(beat))
    body.position.x = cos(phase) * 0.028 * stride
    if (skirt) {
      // Let the hem follow the advancing knee and settle around the waist.
      const flare = (0.35 + 0.45 * run + 0.2 * bounce) * stride
      skirt.rotation.x = -0.42 * flare + 0.09 * flight
      skirt.rotation.z = 0.078 * swing
      skirt.scale.z = 1 + 0.34 * flare + 0.05 * flight
    }
    for (const lock of locks) {
      lock.rotation.x = 0.134 * idle + 0.295 * stride - 0.131 * cos(phase * 2) * stride + 0.586 * flight
      lock.rotation.z = Math.sign(lock.position.x) * (0.054 + 0.12 * bounce + 0.024 * idle)
    }
    for (const { arm, elbow, hand, hip, knee, foot, s } of joints) {
      const arc = sin(phase) * s,
        recovery = Math.max(0, cos(phase) * s)
      const fold = (0.064 + (0.75 + 0.595 * run) * recovery) * stride
      hip.rotation.x = -arc * (0.64 + 0.193 * run) * stride - fold * 0.45 + flight * (0.35 + 0.16 * s)
      knee.rotation.x = fold + flight * (0.42 - 0.16 * s + 0.075 * sin(beat + s))
      foot.rotation.x = -hip.rotation.x * 0.84 - fold * 0.52 + flight * 0.89
      // Project the boot's heel and toe onto the floor through the two leg segments.
      const shin = hip.rotation.x + knee.rotation.x,
        sole = shin + foot.rotation.x
      const reach =
        leg * (cos(hip.rotation.x) + cos(shin)) +
        0.09 * cos(sole) +
        0.055 * sin(sole) +
        0.145 * abs(sin(sole))
      body.position.y = Math.max(body.position.y, scale * reach)
      // Blend back into the walk and flight cycles rather than snapping the
      // arms to a new target when the player starts moving.
      const relax = (from: number, to: number) => from + (to - from) * rest
      const gesture = (time: number, period: number, hold: number) => {
        const x = Math.abs((time % period) - hold) / hold
        return x >= 1 ? 0 : Math.min(1, 1.4 * (0.5 + 0.5 * cos(PI * x)))
      }
      let shoulderX = -0.04 + 0.035 * idle,
        shoulderZ = 0.29 + 0.024 * idle,
        shoulderY = -0.05
      let wristX = -0.32,
        wristZ = -0.09,
        wristY = 0,
        palmY = -1.22,
        palmZ = 0
      if (index === 1) {
        if (s === -1) {
          // Nobita's open invitation turns into a wave.
          const wave = gesture(t, 7.8, 1.57)
          shoulderZ = 0.75 + 0.39 * wave + 0.043 * idle
          shoulderX = -0.13 - 0.27 * wave
          wristX = -0.275 - 0.19 * wave
          wristZ = 0.075 + (1.57 + 0.26 * sin(t * 9)) * wave
          palmZ = 0.145 + (0.22 + 0.15 * cos(t * 9)) * wave
          palmY = -0.24 + 0.14 * wave
        } else {
          shoulderZ = 0.47 + 0.038 * idle
          wristZ = -0.087
          wristX = -0.25
        }
      } else if (index === 2) {
        // Hold both hands over the dress, right hand slightly farther forward.
        shoulderX = -0.397 - s * 0.056
        shoulderZ = 0.036 + 0.017 * idle
        wristX = -0.357 - s * 0.07
        wristZ = -0.646
        wristY = -0.074
        palmY = -2.74
        palmZ = -0.35
      } else if (giant) {
        const pump = gesture(t + 0.82, 6.4, 1.74)
        shoulderZ = 0.49 + 0.11 * pump + 0.047 * idle
        shoulderX = -0.115 - (s === -1 ? 1.53 : 0.47) * pump
        wristX = -0.55 - 0.934 * pump
        wristZ = -0.145 - 0.166 * pump
        wristY = -0.196
        palmY = -1.22
      } else {
        if (s === 1) {
          const greet = gesture(t + 1.02, 8.9, 1.83)
          shoulderZ = 0.866 + 0.271 * greet
          shoulderX = -0.346 + 0.015 * greet
          wristX = -0.65 - 0.263 * greet
          wristZ = -1.425 + 2.94 * greet
          palmZ = -0.28 + 0.51 * greet
          palmY = -0.89
        } else {
          shoulderZ = 0.611 + 0.064 * idle
          shoulderX = 0.047
          wristX = -0.493
          wristZ = -0.207
        }
      }
      arm.rotation.x = relax(
        0.107 + s * swing * (0.53 + 0.231 * run) - 0.17 * flight + 0.02 * idle,
        shoulderX,
      )
      arm.rotation.z =
        s *
        relax(
          (giant ? 0.346 : 0.201) + 0.027 * idle + (0.92 + 0.043 * sin(beat + s)) * flight + 0.047 * stride,
          shoulderZ,
        )
      arm.rotation.y = s * relax(-0.1 + 0.045 * sin(beat + s * 0.55) * (1 - stride), shoulderY)
      elbow.rotation.x = relax(
        -0.208 - stride * (0.216 + 0.625 * run) - (0.224 + 0.064 * sin(beat + s)) * flight,
        wristX,
      )
      elbow.rotation.z = s * relax(-0.052 - 0.034 * idle - 0.072 * stride, wristZ)
      elbow.rotation.y = s * rest * wristY
      hand.rotation.y = s * relax(-1.116 + 0.674 * flight, palmY)
      hand.rotation.z = s * relax(0.077 * swing, palmZ)
    }
    copter(t, flying)
  }
  update(0, 0, 0, false)
  return { root, update }
}
