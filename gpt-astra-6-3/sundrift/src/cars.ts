import {
  AdditiveBlending,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  BufferGeometry,
  Float32BufferAttribute,
  PlaneGeometry,
  RGBAFormat,
  CanvasTexture,
  SRGBColorSpace,
  MeshPhysicalMaterial,
} from 'three'
import type { BuildCar, CarType } from './world'

type Point3 = [number, number, number]
type Surface = (u: number, v: number) => Point3
const white = 0xffffff,
  tire = 0x15161b,
  grille = 0x090a0f,
  carbon = 0x222630
const steel = 0xb8bdc8,
  graphite = 0x515562,
  orange = 0xff410c
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const sides = [-1, 1]
const tau = 2 * Math.PI
const rgb = new Color()

// Disjoint patches share one GPU buffer per finish. Keep vertices shared
// across a patch to get smooth highlights and split at the pressed creases.
class Panels {
  positions: number[] = []
  colors: number[] = []
  indices: number[] = []
  patch(n: number, m: number, fn: Surface, color = white) {
    const base = this.positions.length / 3
    rgb.setHex(color)
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        this.positions.push(...fn(i / n, j / m))
        this.colors.push(rgb.r, rgb.g, rgb.b)
        if (i && j) {
          const k = base + j * (n + 1) + i
          this.indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
        }
      }
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color = white) {
    for (const s of sides) {
      this.patch(1, 1, (u, v) => [x + w * (u - 0.5), y + h * (v - 0.5), z + (s * d) / 2], color)
      this.patch(1, 1, (u, v) => [x + (s * w) / 2, y + h * (v - 0.5), z + d * (u - 0.5)], color)
      this.patch(1, 1, (u, v) => [x + w * (u - 0.5), y + (s * h) / 2, z + d * (v - 0.5)], color)
    }
  }
  geometry(occlude = false) {
    // Bake soft ground bounce into the paint below the belt line.
    if (occlude)
      for (let i = 0; i < this.positions.length; i += 3) {
        const intensity = Math.min(1, 0.446 + this.positions[i + 1] * 0.756)
        for (let j = 0; j < 3; j++) this.colors[i + j] *= intensity
      }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    return geo
  }
}

function tireSet(detail: boolean) {
  const p = new Panels()
  const count = detail ? 40 : 14
  // Wheel axle runs along X. Work in positive X, then mirror the whole wheel.
  const ring = (x: number, a: number, end: number, b: number, color: number) =>
    p.patch(
      count,
      1,
      (u, v) => [mix(x, end, v), Math.cos(tau * u) * mix(a, b, v), Math.sin(tau * u) * mix(a, b, v)],
      color
    )
  ring(-0.145, 0.32, -0.105, 0.355, tire)
  ring(-0.105, 0.355, 0.105, 0.355, tire)
  ring(0.105, 0.355, 0.145, 0.32, tire)
  ring(0.145, 0.32, 0.151, 0.265, 0x191b1c)
  ring(0.151, 0.265, 0.153, 0.25, steel)
  ring(0.153, 0.25, 0.118, 0.243, graphite)
  ring(0.118, 0.243, 0.118, 0, 0x16171b)
  if (detail) {
    for (let i = 0; i < 4; i++) ring(-0.086 + i * 0.052, 0.356, -0.078 + i * 0.052, 0.356, grille)
    ring(0.12, 0.2, 0.12, 0.076, 0x62636a)
    ring(0.125, 0.219, 0.125, 0.211, graphite)
    ring(0.15, 0.304, 0.15, 0.299, carbon)
    for (let i = 0; i < 24; i++) {
      const y = Math.cos((i * tau) / 24) * 0.178,
        z = Math.sin((i * tau) / 24) * 0.178
      p.patch(
        5,
        1,
        (u, v) => [0.122, y + 0.009 * v * Math.cos(tau * u), z + 0.009 * v * Math.sin(tau * u)],
        carbon
      )
    }
    ring(0.15, 0.29, 0.15, 0.286, 0x28292a)
  }
  for (let i = 0; i < 5; i++)
    for (const s of detail ? sides : [1]) {
      p.patch(
        1,
        3,
        (u, v) => {
          const a = (i * tau) / 5 + (u - 0.5) * mix(0.46, 0.09, v) + v * (0.21 + 0.145 * s)
          const r = mix(0.034, 0.255, v)
          return [0.145 + 0.014 * v, r * Math.cos(a), r * Math.sin(a)]
        },
        detail ? 0xbec2ca : steel
      )
    }
  ring(0.149, 0.064, 0.166, 0.047, graphite)
  ring(0.166, 0.047, 0.166, 0, carbon)
  if (detail) {
    ring(0.167, 0.023, 0.167, 0, orange)
    for (let i = 0; i < 5; i++)
      p.box(0.168, 0.036 * Math.cos((i * tau) / 5), 0.036 * Math.sin((i * tau) / 5), 0.012, 0.008, 0.008, steel)
  }
  return p
}

// Cubic interpolation keeps the silhouette continuous at each body station.
function spline(points: number[][], z: number) {
  let i = 0
  while (i < points.length - 2 && z > points[i + 1][0]) i++
  const a = points[Math.max(0, i - 1)],
    b = points[i],
    c = points[i + 1],
    d = points[Math.min(points.length - 1, i + 2)]
  const span = c[0] - b[0],
    t = (z - b[0]) / span
  const m = ((c[1] - a[1]) / (c[0] - a[0])) * span,
    n = ((d[1] - b[1]) / (d[0] - b[0])) * span
  return mix(b[1], c[1], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * m - t * n)
}

const stance = [
  [-2.08, 0.913],
  [-1.43, 1.006],
  [-0.14, 0.943],
  [0.55, 0.975],
  [1.37, 1.065],
  [2.06, 1.009],
]
const deck = [
  [-2.08, 0.585],
  [-1.47, 0.698],
  [-0.53, 0.767],
  [0.55, 0.82],
  [1.35, 0.858],
  [2.06, 0.91],
]
const axles = [-1.39, 1.36]
const yBase = 0.356
function body(type: CarType, hero: boolean) {
  const sport = type === 'sport',
    suv = type === 'suv',
    police = type === 'police'
  const cabinY = sport ? 1.235 : suv ? 1.74 : 1.465
  const high = sport ? 0 : suv ? 0.21 : 0.085
  const roofStart = sport ? -0.34 : -0.485,
    roofEnd = sport ? 0.53 : suv ? 1.635 : 0.87
  const rearEnd = suv ? 2.045 : sport ? 1.72 : 1.64
  const windshield = -1.235
  const paint = new Panels(),
    trim = new Panels(),
    glass = new Panels(),
    tail = new Panels(),
    light = new Panels()
  const beam = new Panels(),
    flash = new Panels()
  const detail = hero ? 2 : 1
  const width = (z: number) => spline(stance, z)
  const arch = (z: number) => Math.min(Math.abs(axles[0] - z), Math.abs(axles[1] - z))
  const top = (u: number, z: number) => {
    const h = spline(deck, z),
      bulge = Math.exp(-((arch(z) / 0.64) ** 2))
    const fender = bulge * (z < 0 ? 0.176 : 0.088) + 0.019
    return h + high + fender * Math.exp(-(((Math.abs(u) - 0.84) / 0.236) ** 2)) - 0.053 * u ** 8
  }
  const hood = (u: number, z: number, lift = 0): Point3 => [u * width(z), top(u, z) + lift, z]
  // Upper fenders and the beltline. The side panel stops at the cutout,
  // revealing the tires rather than sinking them into a solid shell.
  const lip = (z: number) => {
    const q = arch(z)
    if (q > 0.414) return 0.152
    if (q > 0.394) return mix(yBase, 0.152, (q - 0.394) / 0.02)
    return yBase + Math.sqrt(0.394 ** 2 - q * q)
  }
  const flank = (s: number, v: number, z: number, offset = 0): Point3 => {
    const scoop =
      arch(z) > 0.413 && sport ? 0.056 * Math.sin(v * Math.PI) ** 2 * Math.exp(-(((z - 0.515) / 0.59) ** 2)) : 0
    const x = width(z) + offset + 0.023 * Math.sin(v * 5.04) - 0.028 * v ** 4 - scoop
    return [s * x, mix(top(1, z), lip(z), v), z]
  }
  // Use the same set of samples for both sides and the hood, with a tight
  // spacing just where the wheelwell turns down towards the asphalt.
  const stations = [-2.08]
  function span(to: number, count: number) {
    const start = stations[stations.length - 1]
    for (let i = 1; i <= count; i++) stations.push(mix(start, to, i / count))
  }
  for (const z of axles) {
    span(z - 0.414, z > 0 ? detail * 7 : 2)
    for (let i = 0; i <= detail * 10; i++) stations.push(z - 0.394 * Math.cos((Math.PI * i) / (detail * 10)))
    stations.push(z + 0.414)
  }
  span(2.06, 2)
  const sample = (v: number) => stations[Math.round(v * (stations.length - 1))]
  paint.patch(detail * 16, stations.length - 1, (u, v) => hood(2 * u - 1, sample(v)))
  trim.box(0, 0.305, 0, 1.44, 0.324, 4.28, grille)
  for (const s of sides) {
    paint.patch(stations.length - 1, detail * 4, (u, v) => flank(s, v, sample(u)))
    trim.patch(
      stations.length - 1,
      1,
      (u, v) => {
        const z = sample(u),
          p = flank(s, 1, z)
        return [mix(p[0], s * 0.702, v), p[1] - 0.002, z]
      },
      grille
    )
    trim.box(0.938 * s, 0.143, 0, 0.172, 0.055, 1.94, carbon)
    if (hero) {
      for (const z of [-0.913, sport ? 0.533 : 0.77]) {
        trim.patch(1, 14, (u, v) => flank(s, v, z + 0.005 * u - 0.032 * v, 0.003), 0x451f19)
      }
      if (!sport) trim.patch(1, 12, (u, v) => flank(s, v, 0.005 * u, 0.003), carbon)
      trim.patch(10, 1, (u, v) => flank(s, 0.093 + 0.042 * v, mix(0.216, 0.417, u), 0.008), graphite)
      trim.patch(
        28,
        1,
        (u, v) => hood(s * (0.565 + 0.059 * u + 0.006 * v), mix(-2.02, -1.23, u), 0.006),
        carbon
      )
      if (sport) {
        // A small heat exchanger on either side of the pressed bonnet.
        trim.patch(6, 6, (u, v) => hood(s * (0.27 + 0.133 * u + 0.036 * v), -1.689 + 0.211 * v, 0.006), grille)
        for (let j = 0; j < 4; j++)
          trim.patch(
            6,
            1,
            (u, v) => hood(s * (0.27 + 0.133 * u + 0.009 * j), -1.671 + 0.05 * j + 0.013 * v, 0.012),
            graphite
          )
      }
      if (sport) {
        const scoop = (u: number, v: number, d: number) =>
          flank(s, 0.33 + 0.539 * v - 0.124 * u, mix(0.151 + 0.353 * v, 0.827 + 0.024 * v, u), d)
        trim.patch(12, 6, (u, v) => scoop(u, v, 0.011), grille)
        for (let j = 0; j < 5; j++)
          trim.patch(8, 1, (u, v) => scoop(u, 0.078 + 0.175 * j + 0.034 * v, 0.016), 0x38363a)
        paint.patch(
          20,
          2,
          (u, v) => scoop(u, 0.935 + 0.122 * v, 0.011 + 0.044 * Math.sin(u * Math.PI)),
          0xececec
        )
      }
    }
    // Short mirror stalk and sculpted outer housing
    trim.box(s * 0.88, 0.889 + high, -0.65, 0.33, 0.047, 0.041, grille)
    paint.patch(detail * 8, 6, (u, v) => [
      s * (1.022 + 0.14 * Math.sin(tau * u) * Math.sin(Math.PI * v)),
      0.922 + high + 0.061 * Math.cos(Math.PI * v),
      -0.66 + 0.084 * Math.cos(tau * u) * Math.sin(Math.PI * v),
    ])
    trim.box(s * 1.022, 0.916 + high, -0.585, 0.203, 0.066, 0.025, carbon)
    glass.box(s * 1.022, 0.916 + high, -0.571, 0.178, 0.054, 0.009)
  }
  // Windscreen, canopy and rear glass. The canopy narrows towards its crown.
  const canopy = (z: number) => {
    const s =
      z < roofStart
        ? (roofStart - z) / (roofStart - windshield)
        : z > roofEnd
          ? (z - roofEnd) / (rearEnd - roofEnd)
          : 0
    const t = Math.min(1, Math.max(0, s))
    const base = top(0, z) - 0.012
    const crown =
      z > roofStart && z < roofEnd ? 0.029 * Math.sin((Math.PI * (z - roofStart)) / (roofEnd - roofStart)) : 0
    const y = mix(cabinY, base, suv && z > roofEnd ? t : t * (0.56 + 0.44 * t)) + crown
    return { y, w: mix(sport ? 0.625 : 0.685, 0.786, t) }
  }
  const pane = (u: number, z: number, dy = 0): Point3 => {
    const { y, w } = canopy(z)
    return [u * w, y - 0.055 * u * u + dy, z]
  }
  for (const [a, b] of [
    [windshield, roofStart],
    [roofStart, roofEnd],
    [roofEnd, rearEnd],
  ]) {
    const roof = a === roofStart
    const finish = roof ? paint : glass
    finish.patch(12 * detail, 6 * detail, (u, v) => pane(u * 2 - 1, mix(a, b, v)))
    for (const s of sides) {
      const sideGlass = (u: number, v: number, dx = 0): Point3 => {
        const z = mix(a, b, u),
          lower = hood(s * 0.891, z),
          upper = pane(s, z)
        return [mix(lower[0], upper[0], v) + dx * s, mix(lower[1], upper[1], v), z]
      }
      const pillar = a === roofEnd && !suv
      const windowMaterial = pillar ? paint : glass
      windowMaterial.patch(detail * 7, 1, (u, v) => sideGlass(u, v))
      paint.patch(12, 1, (u, v) => pane((0.914 + 0.086 * v) * s, mix(a, b, u), 0.009))
      if (!pillar) {
        trim.patch(12, 1, (u, v) => sideGlass(u, 0.064 * v, 0.003), carbon)
        if (hero) trim.patch(12, 1, (u, v) => sideGlass(u, 0.961 + 0.039 * v, 0.004), carbon)
        if (!sport && roof) trim.patch(1, 1, (u, v) => sideGlass(0.44 + 0.075 * u, v, 0.012), carbon)
      }
    }
  }
  if (sport) {
    // Above the mid-engine bay, the blades stand proud of the dark glass.
    const n = hero ? 7 : 5
    for (let i = 0; i < n; i++) {
      const z = mix(0.834, 1.567, i / n)
      trim.patch(14, 1, (u, v) => pane((u * 2 - 1) * 0.87, z + v * 0.066, 0.019 + v * 0.012), carbon)
      if (hero) {
        trim.patch(14, 1, (u, v) => pane((u * 2 - 1) * 0.87, z + v * 0.051, 0.025 + v * 0.012), 0x35383d)
        trim.patch(14, 1, (u, v) => pane((u * 2 - 1) * 0.87, z + 0.059, 0.008 + v * 0.021), 0x17181b)
      }
    }
    for (const s of sides) {
      trim.patch(1, 9, (u, v) => hood(s * (0.747 + 0.099 * u), mix(1.324, 1.927, v), 0.014), grille)
      if (hero)
        for (let j = 0; j < 12; j++) {
          trim.patch(
            1,
            1,
            (u, v) => hood(s * (0.751 + 0.091 * u), 1.342 + j * 0.051 + 0.012 * v, 0.021),
            graphite
          )
        }
    }
  }
  // Rounded ends built from bands that taper beneath the rocker.
  const end = (back: boolean, u: number, v: number, d = 0): Point3 => {
    const z = back ? 2.06 : -2.08,
      s = back ? 1 : -1
    const t = top(u, z)
    const bow = 1 - u ** 4
    const depth = (back ? 0.204 : 0.245) + 0.013 * Math.sin(v * 9.21)
    return [
      u * (width(z) + 0.023 * Math.sin(v * 5.04) - 0.028 * v ** 4),
      mix(t, 0.152, v) - 0.023 * (1 - v) * bow,
      z + s * (bow * depth * (1 - 0.24 * v ** 2) + d),
    ]
  }
  for (const back of [false, true]) {
    const z = back ? 2.06 : -2.08
    paint.patch(16 * detail, 1, (u, v) => {
      const x = u * 2 - 1,
        p = hood(x, z),
        q = end(back, x, 0)
      return [p[0], mix(p[1], q[1], v), mix(z, q[2], v)]
    })
    paint.patch(16 * detail, detail * 4, (u, v) => end(back, 2 * u - 1, v))
    trim.patch(20, 1, (u, v) => end(back, 2 * u - 1, 0.916 + 0.084 * v, 0.046), carbon)
    trim.patch(20, 1, (u, v) => end(back, 2 * u - 1, 0.916, 0.048 * v), carbon)
  }
  for (const s of sides) {
    // Front air intakes and headlight blades
    trim.patch(
      12,
      1,
      (u, v) => end(false, s * (0.018 + 0.937 * u - 0.071 * u * v), 0.506 + 0.392 * v, 0.015),
      grille
    )
    paint.patch(1, 1, (u, v) => end(false, s * (0.522 + 0.051 * u + 0.14 * v), 0.493 + 0.42 * v, 0.027))
    trim.patch(8, 2, (u, v) => end(false, s * (0.411 + 0.553 * u), 0.063 + 0.288 * v, 0.012), carbon)
    light.patch(8, 1, (u, v) => end(false, s * (0.453 + 0.473 * u), 0.131 + 0.064 * v, 0.023), 0xe2f5ff)
    if (hero) {
      for (let i = 0; i < 4; i++) {
        light.patch(
          1,
          1,
          (u, v) => end(false, s * (0.602 + 0.042 * u + 0.074 * i), 0.235 + 0.059 * v, 0.031),
          0xefffff
        )
      }
      for (let i = 0; i < 4; i++) {
        trim.patch(
          15,
          1,
          (u, v) => end(false, s * (0.04 + 0.842 * u), 0.554 + 0.094 * i + 0.019 * v, 0.023),
          graphite
        )
      }
    }
  }
  // Rear light bar, recessed black honeycomb and angular double LED signatures.
  trim.patch(32, 2, (u, v) => end(true, (2 * u - 1) * (0.975 - 0.067 * v), 0.112 + 0.282 * v, 0.015), grille)
  if (hero) {
    for (let row = 0; row < 4; row++) {
      for (let i = -17; i <= 17; i++) {
        const x = i * 0.05 + (row % 2) * 0.025
        trim.patch(
          6,
          1,
          (u, v) =>
            end(
              true,
              x + Math.sin(u * tau) * (0.022 - 0.006 * v),
              0.154 + row * 0.063 + Math.cos(u * tau) * (0.034 - 0.008 * v),
              0.017
            ),
          0x242331
        )
      }
    }
  }
  for (const s of sides) {
    // Wrap around outer corners, rising towards the rear quarter.
    const edge = (u: number) => 0.19 - 0.041 * u + 0.019 * Math.sin(u * Math.PI)
    const lens = police ? 0.49 : sport ? 0.165 : 0.425
    trim.patch(
      18,
      3,
      (u, v) => end(true, s * (lens + (0.946 - lens) * u), edge(u) - 0.031 + 0.172 * v, 0.021),
      0x68000d
    )
    tail.patch(
      18,
      1,
      (u, v) => end(true, s * (lens + (0.928 - lens) * u), edge(u) + 0.045 * v, 0.028),
      0xff0a1b
    )
    tail.patch(
      16,
      1,
      (u, v) => end(true, s * (0.499 + 0.401 * u), 0.298 - 0.037 * u + 0.033 * v, 0.028),
      0xff1025
    )
    tail.patch(
      3,
      1,
      (u, v) => end(true, s * (0.889 + 0.038 * u - 0.031 * v), 0.165 + 0.106 * v, 0.03),
      0xfa0618
    )
    if (hero) {
      tail.patch(
        18,
        1,
        (u, v) => end(true, s * (lens + (0.92 - lens) * u), edge(u) + 0.012 + 0.011 * v, 0.032),
        0xff7067
      )
      light.patch(2, 1, (u, v) => end(true, s * (0.345 + 0.117 * u), 0.302 + 0.018 * v, 0.026), 0xcccccc)
    }
    // Rear diffuser, two large recessed exhaust nacelles
    trim.patch(
      12,
      1,
      (u, v) => end(true, s * (0.31 + (0.582 - 0.044 * v) * u), 0.471 + 0.475 * v, 0.018),
      grille
    )
    trim.patch(16, 1, (u, v) => end(true, s * 0.918 * u, 0.733 + 0.267 * v, 0.028), carbon)
    if (hero) {
      for (let i = 0; i < 3; i++) {
        trim.patch(
          14,
          1,
          (u, v) => end(true, s * (0.37 + 0.457 * u), 0.514 + i * 0.066 + 0.017 * v, 0.024),
          0x34383d
        )
      }
      for (let i = 0; i < 3; i++) {
        const x = s * (0.13 + i * 0.103)
        trim.box(x, 0.207, 2.231, 0.023, 0.187, 0.227, 0x15171d)
      }
      trim.patch(8, 1, (u, v) => end(true, s * (0.764 + 0.122 * u), 0.815 + 0.039 * v, 0.04), 0xa00912)
    }
    for (const center of sport ? [0.496, 0.689] : [0.589]) {
      const tube = (r: number, d: number, r2: number, d2: number, color: number) => {
        trim.patch(
          detail * 12,
          1,
          (u, v) => {
            const x = center + mix(r, r2, v) * Math.cos(tau * u)
            return [
              s * x,
              0.36 + high * 0.38 + mix(r, r2, v) * Math.sin(tau * u),
              2.3 + mix(d, d2, v) - 0.21 * x ** 4,
            ]
          },
          color
        )
      }
      tube(0.094, -0.108, 0.094, 0, graphite)
      tube(0.094, 0, 0.083, 0.006, steel)
      tube(0.083, 0.006, 0.071, -0.014, 0x5c5562)
      tube(0.071, -0.014, 0, -0.022, 0x050608)
    }
  }
  // Inset number plate and brushed-metal four-stroke sun emblem.
  trim.box(0, 0.49 + high * 0.43, 2.266, 0.516, 0.192, 0.069, carbon)
  trim.box(0, 0.492 + high * 0.43, 2.302, 0.463, 0.151, 0.006, 0xe7e8df)
  if (!hero)
    for (let i = 0; i < 7; i++)
      trim.box((i - 3) * 0.051, 0.492 + high * 0.43, 2.306, 0.032, 0.073, 0.005, graphite)
  for (let i = 0; i < 4; i++) {
    trim.patch(
      1,
      1,
      (u, v) => end(true, -0.095 + 0.045 * i + 0.028 * u + 0.034 * v, 0.207 + 0.087 * (1 - v), 0.027),
      steel
    )
  }
  if (sport) {
    // Carbon lip with turned-up tips and a narrow painted reveal underneath.
    for (const s of sides) {
      trim.box(0.618 * s, 0.942, 2.02, 0.048, 0.107, 0.118, carbon)
      if (hero) trim.box(0.615 * s, 0.958, 2.092, 0.032, 0.088, 0.027, graphite)
    }
    const foil = (u: number, v: number, dy: number): Point3 => [
      u * 0.982,
      0.995 + 0.027 * u ** 4 + v * 0.032 + dy,
      1.944 + 0.201 * v - 0.086 * u ** 4,
    ]
    trim.patch(32, 1, (u, v) => foil(2 * u - 1, v, 0), carbon)
    trim.patch(32, 1, (u, v) => foil(2 * u - 1, 1, -v * 0.023), 0x101117)
    trim.patch(32, 1, (u, v) => foil(2 * u - 1, 0, -v * 0.023), carbon)
    for (const s of sides) trim.patch(1, 1, (u, v) => foil(s, u, -0.022 + 0.064 * v), carbon)
    if (hero) tail.patch(1, 1, (u, v) => foil((2 * u - 1) * 0.2, 1.004, -0.008 - 0.009 * v), 0xf10018)
  }
  if (police) {
    trim.box(0, cabinY + 0.021, 0.08, 1.101, 0.06, 0.18, carbon)
    beam.box(-0.296, cabinY + 0.098, 0.08, 0.511, 0.114, 0.164, 0x006dff)
    flash.box(0.296, cabinY + 0.098, 0.08, 0.511, 0.114, 0.164, 0xff131f)
    for (const s of sides) {
      light.patch(6, 4, (u, v) => flank(s, v, mix(-0.841, 0.745, u), 0.006), 0xdce2ec)
      trim.patch(6, 2, (u, v) => flank(s, 0.41 + 0.13 * v, mix(-0.841, 0.745, u), 0.01), 0x212733)
      // Brass door badges and synchronized strobes in the front grille.
      trim.patch(
        10,
        1,
        (u, v) => flank(s, 0.45 + 0.211 * v * Math.cos(tau * u), -0.36 + 0.125 * v * Math.sin(tau * u), 0.022),
        0xf4ac30
      )
      const strobe = s < 0 ? beam : flash
      strobe.patch(6, 1, (u, v) => end(false, s * (0.185 + 0.191 * u), 0.58 + 0.1 * v, 0.041))
    }
  }
  if (type === 'taxi') {
    trim.box(0, cabinY + 0.025, 0.043, 0.578, 0.057, 0.175, carbon)
    light.box(0, cabinY + 0.112, 0.043, 0.479, 0.134, 0.167, 0xffc120)
    const lettering = ['1110111010101', '0100101010101', '0100111001001', '0100101010101', '0100101010101']
    lettering.forEach((row, i) =>
      row.split('').forEach((bit, j) => {
        if (bit === '1')
          for (const s of sides)
            trim.patch(
              1,
              1,
              (u, v) => [s * (j + u - 6.5) * 0.025, cabinY + 0.112 + (2.5 - i - v) * 0.02, 0.043 + s * 0.087],
              grille
            )
      })
    )
    for (const s of sides)
      for (let i = 0; i < 16; i++)
        trim.patch(1, 1, (u, v) => flank(s, 0.15 + ((i % 2) + v) * 0.109, -0.87 + 0.106 * (i + u), 0.01), tire)
  }
  if (suv) {
    for (const s of sides) trim.box(s * 0.571, cabinY, 0.57, 0.063, 0.052, 2.051, carbon)
  }
  return {
    paint: paint.geometry(true),
    trim: trim.geometry(),
    glass: glass.geometry(),
    tail: tail.geometry(),
    light: light.geometry(),
    beam: police ? beam.geometry() : null,
    flash: police ? flash.geometry() : null,
    plate: 0.492 + high * 0.43,
    exhaust: 0.36 + high * 0.38,
  }
}

const models = new Map<string, ReturnType<typeof body>>()
const wheels = new Map<boolean, BufferGeometry>()
const fixed = { vertexColors: true, side: DoubleSide } as const
const satin = new MeshStandardMaterial({ ...fixed, roughness: 0.55, metalness: 0.24 })
const obsidian = new MeshStandardMaterial({
  ...fixed,
  color: 0x112739,
  roughness: 0.091,
  metalness: 0.58,
  envMapIntensity: 0.88,
})
const lamps = new MeshBasicMaterial(fixed)
const rim = new MeshStandardMaterial({ ...fixed, roughness: 0.441, metalness: 0.43 })
const contact = new PlaneGeometry(2.61, 5.36)
const plateFace = new PlaneGeometry(0.465, 0.153)
const flareFace = new PlaneGeometry(0.37, 1.531)
const haloFace = new PlaneGeometry(1.021, 0.416)
const caliperPanels = new Panels()
caliperPanels.box(0.134, 0, 0.149, 0.019, 0.18, 0.059, 0xec341c)
const caliper = caliperPanels.geometry()

function softness(shadow: boolean) {
  const size = 96,
    data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) * 2) / size - 1,
      y = ((Math.floor(i / size) + 0.5) * 2) / size - 1
    const radius = shadow ? (x ** 6 + y ** 6) ** (1 / 6) : Math.hypot(x, y)
    const alpha = shadow ? Math.min(0.86, Math.max(0, (1 - radius) * 3.22)) : Math.max(0, 1 - radius) ** 2.4
    data.set([255, 255, 255, Math.round(alpha * 255)], 4 * i)
  }
  const t = new DataTexture(data, size, size, RGBAFormat)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}
const gradient = softness(false)
const ambient = new MeshBasicMaterial({
  map: softness(true),
  transparent: true,
  color: 0x0d0711,
  depthWrite: false,
})
const haze = (color: number) =>
  new MeshBasicMaterial({
    map: gradient,
    color,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  })

function makeJet() {
  const shape = new Panels()
  shape.patch(12, 10, (u, v) => [
    0.067 * Math.cos(tau * u) * (1 - v * 0.72),
    0.067 * Math.sin(tau * u) * (1 - v * 0.72),
    v * 0.76,
  ])
  // The brightest part is inside the exhaust. The additive contribution
  // falls to zero at the far end, leaving a soft blue streak in motion.
  for (let i = 0; i < shape.colors.length; i += 3) {
    const a = 1 - shape.positions[i + 2] / 0.76
    shape.colors[i] = 0.46 * a ** 7
    shape.colors[i + 1] = 0.9 * a ** 3
    shape.colors[i + 2] = a ** 1.6
  }
  const jet = new Group()
  jet.add(
    new Mesh(
      shape.geometry(),
      new MeshBasicMaterial({
        ...fixed,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        forceSinglePass: true,
      })
    )
  )
  const flare = new Mesh(flareFace, haze(0x118cff))
  flare.position.z = 0.12
  flare.rotation.x = -Math.PI / 2
  const core = flare.clone()
  core.rotation.y = Math.PI / 2
  jet.add(flare, core)
  return jet
}
const exhaustJet = makeJet()

let plateMaterial: MeshBasicMaterial | undefined
function makePlate() {
  if (!plateMaterial) {
    const image = document.createElement('canvas')
    image.width = 512
    image.height = 164
    const ctx = image.getContext('2d')!
    ctx.fillStyle = '#ebe9de'
    ctx.fillRect(0, 0, 512, 164)
    ctx.fillStyle = '#dd4724'
    ctx.textAlign = 'center'
    ctx.font = 'italic 900 27px Arial'
    ctx.fillText('Sundrift Bay', 256, 30)
    ctx.fillStyle = '#15294a'
    ctx.font = '900 95px Arial'
    ctx.fillText('SUNDRFT', 256, 114, 445)
    ctx.font = '700 16px Arial'
    ctx.fillText('S U N S H I N E   C O A S T', 256, 146)
    ctx.lineWidth = 6
    ctx.strokeStyle = '#3f4660'
    ctx.strokeRect(3, 3, 506, 158)
    for (const s of [28, 484]) {
      ctx.beginPath()
      ctx.arc(s, 24, 7, 0, tau)
      ctx.fill()
    }
    const t = new CanvasTexture(image)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 4
    plateMaterial = new MeshBasicMaterial({ map: t })
  }
  return new Mesh(plateFace, plateMaterial)
}

function tires(hero: boolean) {
  if (wheels.has(hero)) return wheels.get(hero)!
  const p = tireSet(hero)
  if (!hero) {
    const base = [...p.positions],
      colors = [...p.colors],
      indices = [...p.indices]
    p.positions.length = p.colors.length = p.indices.length = 0
    for (const z of axles)
      for (const s of sides) {
        const offset = p.positions.length / 3
        for (let i = 0; i < base.length; i += 3)
          p.positions.push(s * (base[i] + (z > 0 ? 0.879 : 0.826)), base[i + 1] + yBase, base[i + 2] + z)
        p.colors.push(...colors)
        p.indices.push(...indices.map((i) => i + offset))
      }
  }
  const geometry = p.geometry()
  wheels.set(hero, geometry)
  return geometry
}

export const buildCar: BuildCar = (type, color, hero = false) => {
  const sport = type === 'sport',
    police = type === 'police'
  const key = type + (hero ? '-hero' : '')
  if (!models.has(key)) models.set(key, body(type, hero))
  const model = models.get(key)!
  const root = new Group(),
    chassis = new Group(),
    jets = new Group()
  root.name = type
  const livery = police ? 0x131b2a : type === 'taxi' ? 0xffad0c : (color ?? (sport ? orange : 0x9cabbc))
  const paintOptions = {
    ...fixed,
    color: livery,
    metalness: hero ? 0.31 : 0.21,
    roughness: hero ? 0.22 : 0.32,
    envMapIntensity: 0.91,
  }
  const enamel = hero
    ? new MeshPhysicalMaterial({ ...paintOptions, clearcoat: 0.94, clearcoatRoughness: 0.114 })
    : new MeshStandardMaterial(paintOptions)
  const stop = new MeshBasicMaterial(fixed)
  const headlight = new Mesh(model.light, lamps)
  const exterior = new Mesh(model.paint, enamel)
  exterior.name = 'paint'
  const canopy = new Mesh(model.glass, obsidian)
  const detail = new Mesh(model.trim, satin)
  exterior.castShadow = canopy.castShadow = true
  exterior.receiveShadow = detail.receiveShadow = hero
  const undercar = new Mesh(contact, ambient)
  undercar.position.y = 0.027
  undercar.rotation.x = -Math.PI / 2
  root.add(chassis, undercar)
  chassis.add(exterior, detail, canopy, new Mesh(model.tail, stop), headlight)
  let blue: MeshBasicMaterial | undefined, red: MeshBasicMaterial | undefined
  if (model.beam && model.flash) {
    blue = new MeshBasicMaterial(fixed)
    red = new MeshBasicMaterial(fixed)
    chassis.add(new Mesh(model.beam, blue), new Mesh(model.flash, red))
  }

  const rotating: Mesh[] = [],
    steering: Group[] = []
  const glow = hero ? haze(0xff2014) : null
  if (hero) {
    if (typeof document !== 'undefined') {
      const plate = makePlate()
      plate.position.set(0, model.plate, 2.308)
      chassis.add(plate)
    }
    for (const s of sides) {
      for (const z of axles) {
        const hub = new Group()
        hub.position.set(s * (z > 0 ? 0.879 : 0.826), yBase, z)
        hub.scale.x = s
        const wheel = new Mesh(tires(true), rim)
        wheel.castShadow = true
        rotating.push(wheel)
        if (z < 0) steering.push(hub)
        // The caliper steers with the hub but doesn't spin with the rotor.
        hub.add(wheel, new Mesh(caliper, satin))
        root.add(hub)
      }
      const halo = new Mesh(haloFace, glow!)
      halo.position.set(0.637 * s, model.plate + 0.251, 2.312)
      chassis.add(halo)
      for (const x of sport ? [0.496, 0.689] : [0.589]) {
        const jet = exhaustJet.clone()
        jet.position.set(x * s, model.exhaust, 2.291 - 0.21 * x ** 4)
        jets.add(jet)
      }
    }
    chassis.add(jets)
    jets.name = 'boost'
    jets.visible = false
  } else root.add(new Mesh(tires(false), satin))

  return {
    root,
    update(dt, speed, steer, brake, boost, time) {
      const t = 1 - Math.exp(-dt * 11)
      for (const w of rotating) w.rotation.x = (w.rotation.x - (speed * dt) / yBase) % tau
      const steeringAngle = 0.416 / (1 + Math.abs(speed) * 0.034)
      for (const hub of steering) hub.rotation.y = mix(hub.rotation.y, steer * steeringAngle, t)
      chassis.rotation.z = mix(chassis.rotation.z, -steer * Math.min(1, Math.abs(speed) * 0.045) * 0.052, t)
      chassis.rotation.x = mix(chassis.rotation.x, brake && speed > 1 ? -0.029 : boost ? 0.014 : 0, t)
      stop.color.setScalar(brake ? 3.51 : 0.94)
      if (glow) glow.opacity = brake ? 0.996 : 0.368
      jets.visible = boost
      if (boost) jets.children.forEach((p, i) => (p.scale.z = 0.821 + 0.263 * Math.sin(time * 105 + i)))
      if (blue && red) {
        const on = (time * 3.6) % 1 < 0.5
        blue.color.setScalar(on ? 3.5 : 0.155)
        red.color.setScalar(on ? 0.155 : 3.5)
      }
    },
  }
}
