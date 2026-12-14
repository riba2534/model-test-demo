import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
} from 'three'
import type { Block } from './world.ts'

type Brush = CanvasRenderingContext2D
type Draft = {
  cube: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    p: string,
    rx?: number,
    ry?: number,
    rz?: number,
  ) => void
  card: (x: number, y: number, z: number, w: number, h: number, p: CanvasTexture, yaw?: number) => void
  solid: (
    shape: BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    p: string,
    rx?: number,
    ry?: number,
    rz?: number,
  ) => void
  gable: BufferGeometry
  obstruct: Block
  painted: (w: number, h: number, draw: (c: Brush) => void) => CanvasTexture
  label: (c: Brush, s: string, x: number, y: number, h: number, col: string, serif: boolean) => void
  flowers: (x: number, z: number, y: number, size: number, full: boolean) => void
  glazed: (x: number, y: number, z: number, w: number, h: number, side?: number) => void
  antenna: (x: number, y: number, z: number) => void
}

const cream = '#fff1d8',
  stucco = '#fff4d5',
  shadow = '#694538',
  red = '#b74133',
  trim = '#e2694e'
const oak = '#bd7850',
  sill = '#fff6e1',
  zinc = '#828792',
  fence = '#6791a7'
const half = Math.PI / 2

function leafFan() {
  const points: number[] = []
  // Double-wound tapered blades are visible from both sides of a hedge.
  for (let n = 0; n < 4; n++) {
    const a = n * 2.4,
      x = Math.sin(a),
      z = Math.cos(a)
    const tip = [x * 0.62, 0.25 + Math.sin(a * 3) * 0.23, z * 0.62]
    const edge = (s: number) => [x * 0.29 + s * z * 0.157, 0.085, z * 0.29 - s * x * 0.157]
    for (const s of [-1, 1]) {
      points.push(0, 0, 0, ...edge(s), ...tip, ...tip, ...edge(s), 0, 0, 0)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(points, 3))
  g.computeVertexNormals()
  return g
}

// The main gable faces the street, with a narrower offset bedroom over the living room.
// The entry path is separated from both gardens by low walls, as in the museum miniature.
export function nobiResidence({
  cube,
  card,
  solid,
  gable,
  obstruct,
  painted,
  label,
  flowers,
  glazed,
  antenna,
}: Draft) {
  const tube = new CylinderGeometry(0.5, 0.5, 1, 10)
  const leaves = new IcosahedronGeometry(0.5, 1)
  const bud = leafFan()
  const sides = [-1, 1]
  const door = 2.11,
    front = 3.07,
    back = -3.48
  cube(0, 0.173, (front + back) / 2, 6.57, 0.346, front - back + 0.04, '#a49b92')
  cube(0, 1.554, (front + back) / 2, 6.45, 2.434, front - back, cream)
  cube(-0.71, 4.453, -0.713, 4.55, 2.478, 5.534, stucco)
  // Single-storey washroom on the far side of the garden.
  cube(3.69, 1.305, -1.7, 1.31, 2.61, 3.69, cream)
  cube(3.69, 0.18, -1.7, 1.36, 0.36, 3.71, '#a09588')
  cube(3.99, 2.916, -1.73, 1.65, 0.131, 4.34, red, 0, 0, -0.27)
  for (let i = 0; i < 9; i++) cube(4, 2.989, i * 0.51 - 3.74, 1.65, 0.049, 0.033, trim, 0, 0, -0.27)
  glazed(3.75, 1.89, 0.14, 0.54, 0.5)
  obstruct(0, (front + back) / 2, 6.55, front - back, 7.17)
  obstruct(3.77, -1.71, 1.18, 3.69, 2.86)

  // Two folded standing-seam roofs. Each slope has a dark soffit, fascia, rain gutter
  // and rolled ridge, all visible from the street as well as in flight.
  function roof(x: number, z: number, w: number, d: number, y: number, h: number) {
    const span = w / 2 + 0.429
    const angle = Math.atan2(h, span),
      len = Math.hypot(span, h)
    const v = y + h - 0.448
    for (const s of sides) {
      solid(gable, x, y, z + (s * d) / 2, w, h, 1, stucco, 0, s === 1 ? 0 : Math.PI)
      const cx = x + (s * span) / 2,
        cy = y + h / 2,
        rz = -angle * s
      cube(cx, cy - 0.029, z, len + 0.038, 0.132, d + 0.8, shadow, 0, 0, rz)
      cube(cx, cy + 0.061, z, len + 0.035, 0.096, d + 0.88, red, 0, 0, rz)
      for (let i = 0; i <= 14; i++) {
        const p = z + (d + 0.827) * (i / 14 - 0.5)
        cube(cx, cy + 0.133, p, len + 0.035, 0.047, 0.036, trim, 0, 0, rz)
      }
      for (const end of sides) {
        cube(cx, cy - 0.052, z + end * (d / 2 + 0.448), len + 0.017, 0.177, 0.079, sill, 0, 0, rz)
        cube(cx, cy + 0.082, z + end * (d / 2 + 0.465), len + 0.066, 0.098, 0.096, '#96392b', 0, 0, rz)
      }
      solid(tube, x + s * (span + 0.012), y - 0.074, z, 0.119, d + 0.84, 0.119, shadow, half)
      const down = x + s * (w / 2 + 0.041)
      solid(tube, down, y * 0.5 - 0.046, z + d / 2 - 0.307, 0.084, y - 0.092, 0.084, '#985b44')
      cube(down + s * 0.201, y - 0.235, z + d / 2 - 0.307, 0.465, 0.071, 0.074, '#985b44', 0, 0, s * 0.61)
      for (let i = 0; i < 4; i++)
        solid(tube, down, y - 0.46 - i * 0.66, z + d / 2 - 0.307, 0.109, 0.043, 0.109, shadow)
    }
    solid(tube, x, y + h + 0.102, z, 0.176, d + 0.995, 0.176, red, half)
    cube(x, v, z + d / 2 + 0.016, 0.423, 0.174, 0.041, '#b39c86')
    cube(x, v, z + d / 2 + 0.041, 0.377, 0.132, 0.026, '#4e3c3b')
    for (let i = -3; i <= 3; i++) cube(x + i * 0.051, v, z + d / 2 + 0.058, 0.017, 0.14, 0.018, '#9e886f')
  }
  roof(0, (front + back) / 2, 6.45, front - back, 2.768, 1.039)
  roof(-0.71, -0.713, 4.55, 5.534, 5.684, 1.337)
  antenna(-0.71, 7.171, -2.615)
  for (const s of sides) {
    glazed(s * 3.225, 1.678, 1.389, 1.57, 1.326, s)
    glazed(-0.71 + s * 2.275, 4.789, 0.479, 1.688, 1.285, s)
    glazed(-0.71 + s * 2.275, 4.853, -2.22, 0.962, 0.917, s)
    glazed(s * 1.61, 1.55, back, 1.898, 1.226, 2)
  }
  glazed(-0.71, 4.78, -3.48, 1.574, 1.249, 2)

  const sky = painted(768, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512)
    g.addColorStop(0, '#37557a')
    g.addColorStop(0.62, '#8bbed8')
    g.addColorStop(1, '#b9d9ec')
    c.fillStyle = g
    c.fillRect(0, 0, 768, 512)
    for (let i = 0; i < 18; i++) {
      c.fillStyle = '#4e769654'
      c.fillRect(i * 45, 383 + Math.sin(i * 1.7) * 44, 45, 154)
    }
    for (const s of sides) {
      c.save()
      if (s < 0) {
        c.translate(768, 0)
        c.scale(-1, 1)
      }
      for (let i = 0; i < 151; i += 4) {
        c.fillStyle = 'rgba(194,235,188,' + (0.48 + 0.19 * Math.sin(i * 0.139)) + ')'
        c.beginPath()
        c.moveTo(i, 0)
        c.lineTo(i + 5, 0)
        c.quadraticCurveTo(i * 0.53, 280, i + 19, 512)
        c.lineTo(i + 13, 512)
        c.quadraticCurveTo(i * 0.53 - 5, 280, i, 0)
        c.fill()
      }
      c.restore()
    }
    c.fillStyle = '#eefaff30'
    c.transform(1, 0, -0.51, 1, 0, 0)
    for (const x of [295, 426, 774]) c.fillRect(x, 0, x === 426 ? 24 : 101, 512)
  })
  sky.name = 'nobi-curtains'
  function awning(x: number, y: number, z: number, w: number) {
    cube(x, y, z + 0.24, w, 0.079, 0.543, red, 0.146)
    cube(x, y - 0.063, z + 0.503, w, 0.072, 0.054, trim)
    cube(x, y - 0.114, z + 0.475, w, 0.06, 0.073, sill)
    const n = Math.ceil(w / 0.45)
    for (let i = 0; i < n; i++)
      cube(x + (i / (n - 1) - 0.5) * (w - 0.062), y + 0.044, z + 0.24, 0.021, 0.033, 0.541, trim, 0.146)
  }
  function shutteredWindow(x: number, y: number, z: number) {
    const h = 1.19,
      w = 1.866
    cube(x, y, z + 0.043, w + 0.163, h + 0.159, 0.103, shadow)
    card(x, y, z + 0.103, w, h, sky)
    for (const s of sides) {
      cube(x + (s * w) / 2, y, z + 0.129, 0.049, h + 0.073, 0.057, zinc)
      cube(x, y + (s * h) / 2, z + 0.129, w + 0.048, 0.052, 0.054, zinc)
    }
    cube(x, y, z + 0.143, 0.064, h + 0.035, 0.059, '#455975')
    cube(x - 0.023, y, z + 0.174, 0.012, h + 0.026, 0.019, sill)
    // Sliding storm shutter pulled clear of Nobita's desk.
    const sx = x - 1.477
    cube(sx, y, z + 0.068, 1.066, h + 0.141, 0.12, shadow)
    for (let i = 0; i < 21; i++)
      cube(sx, y - 0.567 + i * 0.057, z + 0.14, 0.957, 0.051, 0.077, i % 3 ? '#cb965c' : '#be8550', -0.35)
    cube(x - 0.492, y - 0.693, z + 0.093, 3.17, 0.064, 0.257, '#e3cead')
    awning(x - 0.485, y + 0.789, z, 3.253)
  }
  shutteredWindow(-1.088, 1.727, front)
  shutteredWindow(-0.408, 4.765, 2.054)
  // Varnished front door with a frosted pane, overlight and a fixed sidelight.
  const z = front + 0.124
  cube(door, 1.313, front + 0.056, 1.802, 2.503, 0.125, shadow)
  cube(door, 2.359, z, 1.634, 0.271, 0.036, '#6386a1')
  cube(door - 0.237, 1.135, z, 1.168, 2.039, 0.073, '#ba6643')
  for (let i = 0; i < 10; i++)
    cube(door - 0.741 + i * 0.112, 1.131, z + 0.038, 0.102, 1.967, 0.006, i % 2 ? '#c16f4a' : '#c8764e')
  cube(door - 0.237, 1.053, z + 0.063, 0.991, 1.797, 0.028, '#aa5f3b')
  cube(door - 0.237, 1.053, z + 0.078, 0.937, 1.74, 0.014, '#c97551')
  cube(door - 0.236, 1.531, z + 0.093, 0.615, 0.694, 0.042, shadow)
  cube(door - 0.236, 1.531, z + 0.117, 0.528, 0.612, 0.033, '#8facbc')
  for (let i = 0; i < 7; i++) cube(door + 0.626, 0.285 + i * 0.29, z + 0.03, 0.372, 0.25, 0.092, '#90b2c7')
  cube(door + 0.187, 1.037, z + 0.103, 0.112, 0.281, 0.028, shadow)
  solid(tube, door + 0.187, 1.091, z + 0.157, 0.057, 0.105, 0.057, '#eac476', half)
  solid(leaves, door + 0.187, 1.091, z + 0.221, 0.134, 0.135, 0.123, '#ffdb96')
  awning(door, 2.651, front, 2.267)
  cube(door, 0.082, front + 0.421, 1.946, 0.142, 0.832, '#d2c8b7')
  cube(door, 0.127, front + 0.797, 1.925, 0.067, 0.09, '#b6afa8')
  for (const s of sides) {
    cube(door + s * 0.963, 1.243, front + 0.112, 0.084, 2.48, 0.196, '#ddd1bb')
    cube(door + s * 0.963, 2.506, front + 0.225, 0.078, 0.066, 0.485, shadow, 0.18)
  }

  // Mortared block wall with paired diamond breeze blocks just above the ground.
  const edge = 5.31,
    street = 5.392
  const wall = '#a6abb1'
  for (const s of sides) {
    const inside = door + s * 1.066
    const width = Math.abs(s * edge - inside)
    const mid = (inside + s * edge) / 2
    cube(mid, 0.76, street, width, 1.52, 0.153, wall)
    obstruct(mid, street, width, 0.161, 1.57)
    cube(mid, 1.535, street, width + 0.028, 0.077, 0.194, '#c8cbcd')
    const count = Math.round(width / 0.504)
    for (let j = 0; j < count; j++) {
      const x = inside + (s * width * (j + 0.5)) / count
      for (let k = 0; k < 6; k++) {
        const y = 0.128 + k * 0.249
        const isVent = k === 1 && j % 2 === 1
        cube(
          x,
          y,
          street + 0.076,
          width / count - 0.012,
          0.241,
          0.024,
          isVent ? '#adb4bd' : ['#ced2d3', '#c6cbce', '#cbd0d4'][(j * 5 + k * 3 + j * k) % 3],
        )
        if (isVent) {
          cube(x, y, street + 0.094, 0.397, 0.174, 0.013, '#657080')
          for (const t of sides)
            for (const p of sides)
              cube(
                x + 0.091 * t,
                y + 0.045 * p,
                street + 0.107,
                0.224,
                0.037,
                0.029,
                '#d7dbdc',
                0,
                0,
                -p * t * 0.464,
              )
        }
      }
    }
    cube(s * 5.241, 0.745, 0.933, 0.138, 1.49, 8.791, '#c8c6c1')
    obstruct(s * 5.241, 0.933, 0.138, 8.791, 1.5)
    cube(s * 5.241, 1.51, 0.933, 0.182, 0.069, 8.795, wall)
    cube(inside, 0.532, 4.268, 0.156, 1.064, 2.352, '#c4c8c9')
    obstruct(inside, 4.268, 0.16, 2.352, 1.48)
    for (const y of [1.077, 1.462]) cube(inside, y, 4.268, 0.061, 0.042, 2.315, '#9c7049')
    for (let j = 0; j < 17; j++) cube(inside, 1.267, 3.212 + j * 0.127, 0.033, 0.374, 0.029, fence)
    cube(inside, 1.253, 5.361, 0.08, 0.437, 0.079, zinc)
    cube(inside, 0.769, street, 0.183, 1.539, 0.209, '#c7cbce')
    // Gate leaves folded against the walls, leaving a clear playable path.
    for (const y of [0.158, 1.309]) cube(inside - s * 0.132, y, 4.875, 0.048, 0.062, 0.939, fence)
    for (let j = 0; j < 7; j++) cube(inside - s * 0.132, 0.736, 4.446 + j * 0.145, 0.043, 1.136, 0.047, fence)
  }
  for (let i = 0; i < 5; i++)
    for (let j = -1; j <= 1; j++)
      cube(
        door + 0.621 * j,
        0.046,
        3.72 + 0.385 * i,
        0.614,
        0.036,
        0.377,
        (i + j) % 2 ? '#ccc9c1' : '#d3cec3',
      )
  const badge = painted(512, 152, (c) => {
    c.fillStyle = '#fff7dd'
    c.fillRect(0, 0, 512, 152)
    c.strokeStyle = '#ad8059'
    c.lineWidth = 7
    c.strokeRect(9, 9, 494, 134)
    label(c, '野　比', 256, 81, 105, '#403326', true)
  })
  cube(3.627, 1.277, street + 0.112, 0.776, 0.244, 0.049, shadow)
  card(3.627, 1.277, street + 0.14, 0.76, 0.225, badge)
  cube(3.575, 0.838, street + 0.119, 0.454, 0.35, 0.153, '#b73829')
  cube(3.575, 0.938, street + 0.201, 0.366, 0.049, 0.028, '#60261e')
  cube(3.575, 0.993, street + 0.185, 0.474, 0.039, 0.081, '#e65834', 0.13)
  cube(3.575, 0.827, street + 0.201, 0.206, 0.047, 0.022, '#f3e8cb')
  cube(3.174, 1.006, street + 0.122, 0.119, 0.211, 0.033, '#3d525f')
  solid(tube, 3.174, 1.019, street + 0.144, 0.068, 0.024, 0.068, cream, half)

  // Layered foliage catches flecks of sun over the wall, without obscuring the entry path.
  let seed = 7551
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  function crown(x: number, y: number, z: number, r: number) {
    solid(leaves, x, y, z, r * 1.61, r * 1.73, r * 1.53, '#417236')
    for (let i = 0; i < 38; i++) {
      const a = 2.39996 * i,
        dy = rand() * 1.68 - 0.72,
        d = Math.sqrt(1 - dy * dy)
      const size = r * (0.22 + rand() * 0.37)
      const color =
        dy > 0.48
          ? ['#99c648', '#91bb3b', '#aacf4a']
          : dy > -0.16
            ? ['#77ad36', '#6c9931', '#699c31']
            : ['#477b33', '#548a37', '#4e8229']
      const dx = Math.cos(a) * d,
        dz = Math.sin(a) * d
      const cx = x + dx * r * 0.77,
        cy = y + dy * r * 0.828,
        cz = z + dz * r * 0.706
      solid(leaves, cx, cy, cz, size * 1.4, size * 1.24, size, color[i % 3], a * 0.5, a)
      for (let j = -2; j <= 2; j++) {
        const dist = size * (0.48 - 0.041 * j * j)
        solid(
          bud,
          cx + dx * dist + 0.064 * Math.sin(a + j),
          cy + dy * dist + j * size * 0.213,
          cz + dz * dist + 0.064 * Math.cos(a + j),
          0.214,
          0.184,
          0.218,
          color[(i + j + 3) % 3],
          a + j,
          j * 0.177,
        )
      }
    }
  }
  for (const [x, z, s] of [
    [-4.24, 3.709, 1.13],
    [4.102, 3.876, 0.974],
  ]) {
    solid(tube, x, 1.018, z, 0.22, 2.036, 0.206, shadow)
    for (const side of sides)
      solid(tube, x + side * 0.246, 1.717, z, 0.105, 1.307, 0.115, oak, 0, 0, -side * 0.53)
    crown(x, 2.177, z, s)
    crown(x - 0.447, 1.432, z + 0.562, 0.582)
    crown(x + 0.356, 1.206, z + 0.752, 0.527)
    obstruct(x, z, 0.405, 0.45, 2.96)
  }
  for (const [x, y, r] of [
    [-3.056, 1.44, 0.724],
    [-2.073, 1.246, 0.53],
    [-1.27, 1.251, 0.464],
    [0.393, 1.67, 0.666],
  ])
    crown(x, y, 4.515, r)
  for (let j = 0; j < 3; j++) flowers(-3.852 + j * 0.497, 4.957, 0, 0.416, true)
}
