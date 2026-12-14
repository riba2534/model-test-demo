import { Shapes } from './coastShapes'
import type { Station } from './garage'

type UV = [number, number, number, number]
type P = [number, number, number]
const navy = 0x162332,
  steel = 0xa4b2bf,
  ice = 0xf7f3da,
  charcoal = 0x283442
const golden = 0xffab28,
  mint = 0x34c393,
  cyan = 0x05a9e5,
  vermilion = 0xfc6443
const tau = 2 * Math.PI
const toolWall: UV = [2, 386, 510, 638],
  menu: UV = [3, 657, 509, 965],
  display: UV = [515, 3, 765, 253]
const diagnostic: UV = [514, 258, 766, 510],
  wheel: UV = [768, 256, 1024, 512],
  fridge: UV = [514, 514, 1022, 766]
const vents: UV = [770, 770, 1022, 1022],
  stripe: UV = [771, 84, 1022, 156]

class Parts extends Shapes {
  // Front faces point out from the counter, towards the stopping place.
  front(x: number, y: number, z: number, w: number, h: number, uv: UV, back = false) {
    const d = back ? -w * 0.5 : w * 0.5
    this.quad(
      [x - d, y + h * 0.5, z],
      [x + d, y + h * 0.5, z],
      [x + d, y - h * 0.5, z],
      [x - d, y - h * 0.5, z],
      0xffffff,
      uv
    )
  }
  end(x: number, y: number, z: number, w: number, h: number, uv: UV) {
    const d = Math.sign(x) * w * 0.5
    this.quad(
      [x, y + h * 0.5, z + d],
      [x, y + h * 0.5, z - d],
      [x, y - h * 0.5, z - d],
      [x, y - h * 0.5, z + d],
      0xffffff,
      uv
    )
  }
  top(x: number, y: number, z: number, r: number, color: number) {
    for (let i = 0; i < 9; i++) {
      const a = (tau * i) / 9,
        b = (tau * (i + 1)) / 9
      this.tri(
        [x, y, z],
        [x + r * Math.cos(b), y, z + r * Math.sin(b)],
        [x + r * Math.cos(a), y, z + r * Math.sin(a)],
        color
      )
    }
  }
  warning(y: number, z: number, w: number, h: number) {
    const tiles = Math.round(w / (h * 6))
    for (let i = 0; i < tiles; i++) this.front(w * ((i + 0.5) / tiles - 0.5), y, z, w / tiles, h, stripe)
  }
  tyre(x: number, y: number, z: number, r: number, thickness: number) {
    const front = z + thickness / 2
    this.tube([x, y, z - thickness / 2], [x, y, front], r, r, 0x17191f, 18)
    for (let i = 0; i < 18; i++) {
      const a = (tau * i) / 18,
        b = (tau * (i + 1)) / 18
      const point = (t: number): P => [x + r * Math.cos(t), y + r * Math.sin(t), front]
      const p = this.vertex([x, y, front], 0xffffff, 896, 384)
      for (const t of [a, b]) this.vertex(point(t), 0xffffff, 896 + 126 * Math.cos(t), 384 - 126 * Math.sin(t))
      this.index.push(p, p + 1, p + 2)
      this.tri(
        [x, y, front - thickness],
        [x + r * Math.cos(a), y + r * Math.sin(a), front - thickness],
        [x + r * Math.cos(b), y + r * Math.sin(b), front - thickness],
        0x16191e
      )
    }
  }
}

function marquee(frame: Parts, lit: Parts, y: number, w: number, h: number, color: number, row: number) {
  const uv: UV = [2, row + 2, 510, row + 110]
  frame.box(0, y, 0, w, h, 1.16, navy)
  frame.box(0, y + h * 0.5, 0, w + 0.06, 0.045, 1.19, color)
  for (const s of [-1, 1]) {
    lit.front(0, y, 0.585 * s, w - 0.09, h - 0.045, uv, s === -1)
    frame.box(s * (w / 2 - 0.04), y, 0, 0.09, h, 1.18, color)
    frame.end(s * (w / 2 + 0.011), y, 0, 1.11, 0.24, uv)
    lit.box(0, y - h * 0.5, 0.55 * s, w - 0.1, 0.018, 0.035, 0xfff7cf)
  }
}

function garage(g: Parts, lit: Parts) {
  // Mobile service bay: one roller cabinet, a vertical wheel rack, overhead
  // strip lights, pegboard and a separate inspection terminal.
  g.box(0, 0.072, 0, 4.06, 0.144, 1.29, 0x4c525b)
  for (const x of [-1.89, 1.89]) {
    g.box(x, 1.47, -0.36, 0.165, 2.87, 0.17, navy)
    g.box(x, 0.68, -0.36, 0.185, 0.92, 0.19, golden)
    g.box(x, 2.68, 0, 0.165, 0.16, 1.12, steel)
    g.tube([x, 2.16, -0.36], [x, 2.66, 0.47], 0.056, 0.056, steel)
  }
  g.box(0, 1.42, -0.435, 3.82, 2.55, 0.126, charcoal)
  g.box(0, 2.73, 0, 4, 0.11, 1.2, navy)
  marquee(g, lit, 3.04, 4, 0.54, golden, 0)
  for (const x of [-1.31, 1.31]) {
    g.box(x, 1.35, -0.521, 0.96, 1.85, 0.053, steel)
    g.front(x, 1.35, -0.553, 0.79, 1.68, vents, true)
  }
  g.box(-0.46, 0.59, 0.035, 2.36, 0.91, 0.88, navy)
  for (let i = 0; i < 5; i++) {
    for (const x of [-1.03, 0.109]) {
      g.box(x, 0.29 + i * 0.154, 0.487, 1.091, 0.133, 0.052, i === 4 ? golden : 0xbc392c)
      g.box(x, 0.325 + i * 0.154, 0.533, 0.72, 0.028, 0.054, steel)
    }
  }
  g.box(-0.46, 1.071, 0.04, 2.47, 0.105, 1.024, steel)
  g.front(-0.44, 1.88, -0.362, 2.54, 1.31, toolWall)
  g.box(-1.21, 1.443, 0.16, 0.74, 0.554, 0.181, 0x17202d)
  lit.front(-1.21, 1.443, 0.253, 0.666, 0.487, diagnostic)
  g.box(-1.21, 1.164, 0.152, 0.39, 0.109, 0.291, charcoal)
  for (const dx of [-0.51, -0.31, -0.11, 0.09]) {
    g.pole(dx, 1.124, 0.246, 0.211, 0.075, dx < -0.24 ? vermilion : steel, 9)
    g.top(dx, 1.335, 0.246, 0.075, steel)
    g.pole(dx, 1.336, 0.246, 0.048, 0.039, navy)
    g.top(dx, 1.384, 0.246, 0.039, navy)
  }
  for (const x of [0.96, 1.759]) g.box(x, 1.32, 0, 0.06, 2.37, 0.84, golden)
  for (let i = 0; i < 3; i++) {
    g.box(1.36, 0.196 + i * 0.748, 0, 0.846, 0.045, 0.882, steel)
    g.tyre(1.36, 0.553 + i * 0.748, 0.08, 0.33, 0.32)
  }
  g.warning(0.077, 0.647, 3.95, 0.084)
  for (const x of [-1.89, 1.89]) {
    g.pole(x, 0.14, 0.502, 0.499, 0.053, golden, 8)
    g.pole(x, 0.54, 0.502, 0.053, 0.054, navy, 8)
    g.top(x, 0.639, 0.502, 0.053, golden)
  }
}

function fuel(g: Parts, lit: Parts) {
  // A matched pair of nitrous dispensers under a sheet-metal canopy.
  g.box(0, 0.105, 0, 3.56, 0.21, 1.255, 0x888c8e)
  g.warning(0.114, 0.631, 3.47, 0.107)
  g.box(0, 1.56, -0.184, 0.38, 2.83, 0.395, navy)
  g.box(0, 1.59, 0.018, 0.25, 2.76, 0.013, cyan)
  g.box(0, 2.965, 0, 3.49, 0.154, 1.26, ice)
  marquee(g, lit, 3.274, 3.5, 0.45, cyan, 256)
  for (const s of [-1, 1]) {
    const x = s * 0.841
    g.tube([0, 2.3, -0.19], [s * 0.81, 2.91, -0.19], 0.072, 0.072, steel)
    g.box(x, 0.958, 0, 0.761, 1.47, 0.755, ice)
    g.box(x, 0.592, 0, 0.79, 0.69, 0.77, cyan)
    g.front(x, 0.595, 0.39, 0.648, 0.509, vents)
    g.front(x, 1.12, -0.381, 0.62, 0.84, vents, true)
    g.box(x, 1.664, 0.005, 0.86, 0.864, 0.806, navy)
    g.box(x, 2.113, 0.005, 0.873, 0.076, 0.84, cyan)
    lit.box(x, 2.057, 0.416, 0.784, 0.024, 0.041, 0x7dfaff)
    lit.box(x, 2.875, 0.29, 0.97, 0.026, 0.142, 0xe6f9ff)
    lit.front(x, 1.675, 0.414, 0.701, 0.637, display)
    for (let i = 0; i < 4; i++)
      g.box(x - 0.236 + i * 0.157, 1.127, 0.39, 0.122, 0.081, 0.056, [mint, cyan, golden, vermilion][i])
    // Flexible hose loop and docked coupling.
    const loop: P[] = [
      [x + s * 0.397, 1.8, 0.073],
      [x + s * 0.613, 1.7, 0.116],
      [x + s * 0.689, 1.424, 0.137],
      [x + s * 0.705, 0.658, 0.149],
      [x + s * 0.624, 0.474, 0.188],
      [x + s * 0.488, 0.488, 0.31],
      [x + s * 0.421, 0.734, 0.36],
      [x + s * 0.477, 1.135, 0.317],
    ]
    for (let i = 1; i < loop.length; i++) g.tube(loop[i - 1], loop[i], 0.037, 0.037, navy)
    g.tube(loop[loop.length - 1], [x + s * 0.351, 1.368, 0.297], 0.056, 0.057, steel)
    g.tube([x + s * 0.41, 1.253, 0.307], [x + s * 0.391, 1.445, 0.273], 0.081, 0.064, cyan)
    g.pole(s * 1.623, 0.21, 0.491, 0.68, 0.066, steel, 9)
    g.pole(s * 1.623, 0.67, 0.491, 0.084, 0.07, cyan)
    g.top(s * 1.623, 0.89, 0.491, 0.066, steel)
  }
}

function food(g: Parts, lit: Parts) {
  // A vendor cart on alloy wheels with a scalloped striped awning, a cold
  // case, a timber fruit crate and an open counter with lidded drinks.
  for (const x of [-1.02, 1.02]) {
    for (const z of [-0.424, 0.432]) g.tyre(x, 0.218, z, 0.215, 0.119)
  }
  g.box(0, 0.735, 0, 2.68, 0.764, 0.891, 0x19755e)
  g.box(0, 0.392, 0, 2.7, 0.066, 0.934, ice)
  for (let j = 0; j < 16; j++)
    g.box((j - 7.5) * 0.161, 0.742, 0.46, 0.149, 0.598, 0.037, j % 2 ? mint : 0x34b58d)
  for (const s of [-1, 1]) {
    g.box(1.256 * s, 1.608, -0.36, 0.072, 2.081, 0.072, 0xd3a85d)
    g.box(1.256 * s, 0.764, 0, 0.06, 0.648, 0.958, 0xd6b367)
    g.box(1.256 * s, 2.47, 0, 0.066, 0.085, 1.118, steel)
    g.tube([1.256 * s, 2.034, -0.36], [1.256 * s, 2.46, 0.493], 0.021, 0.021, 0xd3a85d)
  }
  g.box(0, 1.123, 0, 2.854, 0.092, 1.107, ice)
  g.box(0, 1.189, 0.427, 2.854, 0.052, 0.209, 0xb96a45)
  g.box(0, 0.752, 0.481, 1.474, 0.33, 0.04, navy)
  lit.front(0, 0.752, 0.508, 1.44, 0.309, [2, 130, 510, 237])
  g.box(0, 1.712, -0.385, 2.43, 1.02, 0.092, 0x245648)
  g.front(-0.482, 1.758, -0.331, 1.38, 0.85, menu)
  g.box(0.731, 1.548, -0.063, 0.823, 0.741, 0.641, ice)
  lit.front(0.731, 1.553, 0.262, 0.72, 0.635, fridge)
  g.box(0.731, 1.548, 0.275, 0.027, 0.643, 0.036, ice)
  g.front(0, 1.731, -0.437, 1.66, 0.86, menu, true)
  // Alternating fabric panels with individually curved valances.
  for (let i = 0; i < 12; i++) {
    const a = -1.445 + (i * 2.89) / 12,
      b = a + 2.89 / 12
    const col = i % 2 ? 0xfff1bb : 0xed6651
    g.quad([a, 2.684, -0.564], [b, 2.684, -0.564], [b, 2.42, 0.6], [a, 2.42, 0.6], col)
    g.quad([a, 2.42, 0.6], [b, 2.42, 0.6], [b, 2.317, 0.6], [a, 2.317, 0.6], col)
    const mid = (a + b) / 2
    for (let k = 0; k < 6; k++) {
      const arc = (j: number): P => [
        mid + 0.12 * Math.cos((j * Math.PI) / 6),
        2.317 - 0.081 * Math.sin((j * Math.PI) / 6),
        0.6,
      ]
      g.tri([mid, 2.317, 0.6], arc(k), arc(k + 1), col)
    }
  }
  g.box(0, 2.67, -0.43, 2.8, 0.081, 0.15, mint)
  // Double-sided projecting sign. Narrow enough to keep the sea in view.
  for (const x of [-0.66, 0.66]) g.pole(x, 2.584, 0, 0.182, 0.024, steel)
  g.box(0, 2.898, 0, 2.016, 0.416, 0.085, navy)
  for (const s of [-1, 1]) lit.front(0, 2.897, 0.046 * s, 1.981, 0.4, [2, 130, 510, 237], s < 0)
  for (const x of [-1.021, -0.817, -0.613]) {
    g.tube([x, 1.171, 0.182], [x, 1.426, 0.182], 0.049, 0.078, vermilion, 9)
    g.pole(x, 1.422, 0.182, 0.029, 0.082, ice, 9)
    g.top(x, 1.451, 0.182, 0.082, ice)
    g.tube([x, 1.451, 0.182], [x + 0.047, 1.578, 0.172], 0.011, 0.011, 0xffc622, 5)
  }
  g.box(-0.049, 1.233, 0.201, 0.654, 0.123, 0.302, 0xa95b3f)
  for (let j = 0; j < 4; j++) {
    for (let k = 0; k < 2; k++) {
      const x = -0.277 + j * 0.15,
        z = 0.122 + k * 0.15
      g.tube([x, 1.272, z], [x, 1.366, z], 0.079, 0.055, j % 2 ? 0xc6d844 : 0xffaa17, 7)
      g.tube([x, 1.366, z], [x, 1.384, z], 0.055, 0.005, j % 2 ? 0xd2d740 : 0xffab17, 7)
    }
  }
}

function paintBay(g: Parts, color: number) {
  // Road marking, intentionally below the tyres and clear of lane lines.
  const y = -0.115
  for (const s of [-1, 1])
    for (const k of [-1, 1]) {
      const x = s * 2.89,
        z = 2.78 + k * 1.267
      g.quad([x, y, z], [x - 0.67 * s, y, z], [x - 0.67 * s, y, z - 0.083 * k], [x, y, z - 0.083 * k], color)
      g.quad(
        [x, y, z - 0.083 * k],
        [x - 0.083 * s, y, z - 0.083 * k],
        [x - 0.083 * s, y, z - 0.514 * k],
        [x, y, z - 0.514 * k],
        color
      )
    }
}

export function buildStand(kind: Station['kind']) {
  const body = new Parts(),
    signs = new Parts()
  if (kind === 'garage') garage(body, signs)
  else if (kind === 'fuel') fuel(body, signs)
  else food(body, signs)
  if (kind !== 'food') paintBay(signs, kind === 'fuel' ? cyan : golden)
  return { body: body.geometry(), signs: signs.geometry() }
}
