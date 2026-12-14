import * as T from 'three'
import { Laminate, digits, segments, type V } from './fleetMesh'
import { bars, paintwork } from './fleetRig'

const snow = 0xfff8e7,
  steel = 0xa5b3c0,
  carbon = 0x121826,
  jet = 0x090e19,
  slate = 0x303b4d,
  rubber = 0x191e26,
  orange = 0xff5317
const numbers = [7, 23, 56, 89]

function plate(m: Laminate, c: number, n: number, x: number, y: number, z: number, yaw: number, scale: number) {
  const tile = (color: number, u: number, v: number, w: number, h: number, d: number, layer: number) => {
    m.box(
      color,
      [
        x + scale * (u * Math.cos(yaw) + layer * Math.sin(yaw)),
        y + scale * v,
        z + scale * (-u * Math.sin(yaw) + layer * Math.cos(yaw)),
      ],
      [w * scale, h * scale, d * scale],
      0,
      yaw
    )
  }
  tile(carbon, 0, 0, 4, 2.95, 0.18, 0)
  tile(snow, 0, 0, 3.86, 2.8, 0.15, 0.056)
  tile(c, -1.74, 0, 0.28, 2.8, 0.12, 0.094)
  for (let j = 0; j < 2; j++) {
    const code = digits[j ? n % 10 : Math.floor(n / 10)]
    segments.forEach(([u, v], k) => {
      if (!(code & (1 << k))) return
      tile(jet, u + 0.155 + 1.58 * (j - 0.5) + v * 0.071, v, u ? 0.286 : 1, u ? 0.944 : 0.272, 0.054, 0.15)
    })
  }
}

function buildShell(paint: Laminate, trim: Laminate, lights: Laminate, c: number, index: number) {
  const edge = index === 0 ? orange : snow
  paint.sweep(
    [
      [-1.822, 0.052, 0.343, 0.429],
      [-1.751, 0.244, 0.161, 0.447],
      [-1.61, 0.397, 0.026, 0.454],
      [-1.397, 0.515, -0.101, 0.447],
      [-1.14, 0.586, -0.215, 0.43],
      [-0.81, 0.627, -0.288, 0.394],
      [-0.44, 0.64, -0.329, 0.297],
      [-0.078, 0.64, -0.341, 0.219],
      [0.48, 0.629, -0.327, 0.215],
      [0.93, 0.602, -0.299, 0.215],
      [1.371, 0.555, -0.227, 0.217],
      [1.51, 0.512, -0.131, 0.215],
      [1.56, 0.466, -0.069, 0.211],
    ],
    [
      [0, 0, jet],
      [0.53, 0.231, carbon],
      [0.742, 0.248, slate],
      [0.72, 0.28, carbon],
      [0.865, 0.58, carbon],
      [0.91, 0.61, steel],
      [0.928, 0.654, jet],
      [0.951, 0.666, edge],
      [0.959, 0.724, c],
      [0.982, 0.764, snow],
      [1, 0.793, jet],
      [1, 0.875, slate],
      [0.992, 0.894, rubber],
      [0.949, 0.938, c],
      [0.907, 1, c],
      [0, 1, carbon],
    ],
    slate
  )

  // Two-tone fairing, inset shoulder vents and a stepped centre bonnet.
  paint.sweep(
    [
      [-1.798, 0.048, 0.386, 0.463],
      [-1.678, 0.29, 0.372, 0.538],
      [-1.474, 0.426, 0.362, 0.619],
      [-1.176, 0.49, 0.327, 0.712],
      [-0.807, 0.48, 0.29, 0.796],
      [-0.565, 0.415, 0.243, 0.798],
      [-0.426, 0.315, 0.204, 0.771],
      [-0.268, 0.242, 0.192, 0.716],
      [-0.064, 0.18, 0.2, 0.637],
    ],
    [
      [0, 0, c],
      [0.953, 0.026, carbon],
      [1, 0.228, c],
      [0.987, 0.328, edge],
      [0.96, 0.357, snow],
      [0.943, 0.618, c],
      [0.963, 0.66, carbon],
      [0.972, 0.739, carbon],
      [0.921, 0.768, snow],
      [0.852, 0.863, c],
      [0.682, 0.927, c],
      [0.663, 0.913, jet],
      [0.476, 0.983, snow],
      [0.412, 1, edge],
      [0, 1, carbon],
    ],
    c
  )
  paint.sweep(
    [
      [-1.656, 0.081, 0.491, 0.533],
      [-1.405, 0.18, 0.536, 0.724],
      [-1.161, 0.23, 0.584, 0.883],
      [-0.997, 0.25, 0.643, 1.028],
      [-0.891, 0.237, 0.704, 1.102],
      [-0.797, 0.225, 0.72, 0.956],
      [-0.705, 0.189, 0.691, 0.81],
    ],
    [
      [0, 0, carbon],
      [0.88, 0.032, carbon],
      [1, 0.45, c],
      [0.975, 0.478, snow],
      [0.844, 0.698, c],
      [0.757, 0.724, jet],
      [0.75, 0.788, slate],
      [0.785, 0.842, jet],
      [0.617, 0.919, carbon],
      [0.59, 0.933, c],
      [0.564, 0.941, snow],
      [0.433, 0.944, carbon],
      [0.388, 0.978, slate],
      [0, 1, jet],
    ],
    carbon
  )

  // Foot channels, grip pads and individual drain slots at the back.
  for (const s of [-1, 1]) {
    const x = s * 0.38
    trim.box(rubber, [x, 0.208, 0.399], [0.282, 0.021, 1.352])
    for (let j = 0; j < 14; j++)
      trim.box(slate, [x, 0.22, -0.219 + j * 0.092], [0.199, 0.006, 0.027], 0, 0.435 * s)
    paint.sweep(
      [
        [-0.54, 0.022, 0.211, 0.352],
        [-0.363, 0.052, 0.192, 0.366],
        [-0.066, 0.069, 0.195, 0.335],
        [0.541, 0.068, 0.191, 0.316],
        [0.98, 0.059, 0.185, 0.254],
        [1.34, 0.013, 0.188, 0.212],
      ],
      [
        [0, 0, jet],
        [0.767, 0.056, c],
        [1, 0.626, c],
        [0.926, 0.728, snow],
        [0.81, 0.941, carbon],
        [0.56, 1, slate],
        [0, 1, carbon],
      ],
      c,
      s * 0.531
    )
    trim.rod(steel, [s * 0.361, 0.236, 1.092], [s * 0.338, 0.236, 1.408], 0.016)
    for (let j = 0; j < 5; j++)
      trim.box(rubber, [s * 0.237, 0.211, 1.165 + j * 0.069], [0.414, 0.022, 0.054], 0, s * 0.088)
    paint.rod(c, [s * 0.541, 0.071, 1.29], [s * 0.466, 0.086, 1.544], 0.029)
    trim.rod(jet, [s * 0.465, 0.087, 1.544], [s * 0.381, 0.087, 1.567], 0.03)
    const yaw = s * (Math.PI / 2 + 0.008)
    plate(paint, c, numbers[index], 0.486 * s, 0.533, -0.997, yaw, 0.076)
    // Raked side vanes and light blades following the nose curvature.
    for (let k = 0; k < 3; k++) {
      const z = -0.796 + k * 0.077
      trim.box(jet, [s * (0.468 - k * 0.02), 0.551 + k * 0.012, z], [0.038, 0.16, 0.044], -0.498, -s * 0.248)
      paint.box(steel, [s * (0.49 - k * 0.02), 0.552 + k * 0.012, z], [0.014, 0.152, 0.011], -0.498, -s * 0.248)
    }
    trim.rod(carbon, [s * 0.209, 0.503, -1.697], [s * 0.465, 0.609, -1.295], 0.044)
    lights.rod(0xc7f9ff, [s * 0.23, 0.523, -1.709], [s * 0.465, 0.616, -1.34], 0.018)
    lights.rod(0x68daff, [s * 0.466, 0.616, -1.34], [s * 0.481, 0.563, -1.28], 0.018)
    trim.rod(jet, [s * 0.284, 0.637, -0.552], [s * 0.45, 0.822, -0.702], 0.024)
    paint.pod(c, [s * 0.455, 0.831, -0.717], [0.119, 0.061, 0.071], 0, s * 0.225, s * 0.16)
    trim.pod(carbon, [s * 0.465, 0.833, -0.692], [0.115, 0.059, 0.06], 0, s * 0.225, s * 0.16)
    paint.pod(0x91bbce, [s * 0.465, 0.834, -0.674], [0.102, 0.049, 0.049], 0, s * 0.225, s * 0.16)
  }
}

function saddle(paint: Laminate, trim: Laminate, lights: Laminate, c: number, index: number) {
  paint.sweep(
    [
      [-0.394, 0.169, 0.219, 0.655],
      [-0.17, 0.183, 0.2, 0.651],
      [0.16, 0.184, 0.192, 0.601],
      [0.466, 0.199, 0.189, 0.619],
      [0.762, 0.249, 0.196, 0.72],
      [1.025, 0.281, 0.191, 0.702],
      [1.205, 0.254, 0.188, 0.627],
      [1.252, 0.225, 0.215, 0.57],
    ],
    [
      [0, 0, jet],
      [0.921, 0.004, carbon],
      [1, 0.114, slate],
      [0.965, 0.196, c],
      [0.906, 0.56, c],
      [0.887, 0.601, snow],
      [0.845, 0.799, carbon],
      [0.917, 0.83, c],
      [0.93, 0.895, c],
      [0.8, 1, jet],
      [0, 1, jet],
    ],
    c
  )
  trim.sweep(
    [
      [-0.27, 0.052, 0.584, 0.69],
      [-0.125, 0.127, 0.55, 0.732],
      [0.106, 0.146, 0.542, 0.703],
      [0.259, 0.152, 0.545, 0.71],
      [0.388, 0.157, 0.556, 0.762],
      [0.472, 0.173, 0.574, 0.817],
      [0.664, 0.188, 0.61, 0.833],
      [0.869, 0.205, 0.62, 0.82],
      [1.029, 0.187, 0.605, 0.785],
      [1.113, 0.119, 0.622, 0.719],
    ],
    [
      [0, 0, carbon],
      [0.9, 0.044, jet],
      [1, 0.284, slate],
      [0.994, 0.328, c],
      [0.955, 0.6, jet],
      [0.9, 0.791, carbon],
      [0.807, 0.834, snow],
      [0.754, 0.928, slate],
      [0.581, 0.961, carbon],
      [0.517, 0.983, rubber],
      [0, 1, slate],
    ],
    jet
  )
  for (let j = 0; j < 6; j++)
    trim.box(rubber, [0, 0.834 - j * 0.004, 0.624 + j * 0.051], [0.236, 0.009, 0.012], 0.068)
  plate(paint, c, numbers[index], 0, 0.432, 1.253, 0, 0.084)
  for (const s of [-1, 1]) {
    trim.rod(carbon, [s * 0.21, 0.54, 0.808], [s * 0.314, 0.612, 1.208], 0.028)
    trim.rod(carbon, [s * 0.314, 0.612, 1.208], [s * 0.261, 0.634, 1.289], 0.029)
    trim.rod(slate, [s * 0.261, 0.634, 1.289], [s * 0.055, 0.634, 1.289], 0.03)
    paint.rod(steel, [s * 0.182, 0.589, 1.183], [s * 0.16, 0.633, 1.29], 0.02)
    trim.box(jet, [s * 0.295, 0.151, 1.561], [0.302, 0.079, 0.041], 0, 0, s * 0.095)
    lights.box(0xff220d, [s * 0.297, 0.156, 1.583], [0.258, 0.029, 0.011], 0, 0, s * 0.095)
    for (let j = 0; j < 4; j++) {
      const z = 0.649 + j * 0.1
      trim.box(jet, [s * (0.228 + j * 0.009), 0.439, z], [0.019, 0.134, 0.05], 0.479, s * 0.129)
    }
  }
  trim.rod(slate, [-0.069, 0.634, 1.289], [0.069, 0.634, 1.289], 0.031)
  trim.rod(jet, [0, 0.038, 1.427], [0, 0.038, 1.639], 0.158)
  paint.rod(steel, [0, 0.038, 1.584], [0, 0.038, 1.642], 0.127)
  trim.rod(jet, [0, 0.038, 1.638], [0, 0.038, 1.645], 0.107)
  trim.rod(slate, [0, 0.038, 1.642], [0, 0.038, 1.659], 0.064)
  trim.rod(carbon, [0, 0.038, 1.658], [0, 0.038, 1.662], 0.05)
}

function handlebars(c: number) {
  const bar = new Laminate()
  for (const s of [-1, 1]) {
    const collar: V = [s * 0.218, 0, bars.reach]
    bar.rod(steel, [s * 0.044, -0.039, 0], [s * 0.158, -0.024, 0.037], 0.019)
    bar.rod(steel, [s * 0.156, -0.024, 0.037], collar, 0.019)
    bar.rod(carbon, collar, [s * 0.257, 0, bars.reach], 0.047)
    for (let k = 0; k < 3; k++)
      bar.box(
        k ? slate : s < 0 ? 0xf3312f : 0x40dba5,
        [s * 0.232, 0.043, 0.065 + k * 0.026],
        [0.029, 0.012, 0.018]
      )
    bar.rod(c, [s * 0.258, 0, bars.reach], [s * 0.398, 0, bars.reach], 0.028)
    bar.rod(rubber, [s * 0.266, 0, bars.reach], [s * 0.391, 0, bars.reach], 0.03)
    for (let j = 0; j < 11; j++) {
      const x = s * (0.271 + j * 0.011)
      bar.rod(slate, [x, 0, bars.reach], [x + 0.004 * s, 0, bars.reach], 0.031)
    }
    bar.rod(steel, [s * 0.399, 0, bars.reach], [s * 0.411, 0, bars.reach], 0.024)
    bar.rod(slate, [s * 0.23, -0.018, 0.075], [s * 0.253, -0.024, 0.002], 0.012)
    bar.rod(steel, [s * 0.253, -0.024, 0.002], [s * 0.38, -0.017, 0.026], 0.009)
    bar.pod(steel, [s * 0.38, -0.017, 0.026], [0.014, 0.014, 0.014])
    bar.rod(carbon, [s * 0.219, -0.027, 0.087], [s * 0.1, -0.184, 0.045], 0.009)
    bar.rod(c, [s * 0.11, -0.01, 0.055], [s * 0.058, 0.007, 0.076], 0.028)
    bar.pod(steel, [s * 0.067, 0.029, 0.073], [0.011, 0.009, 0.01])
  }
  bar.box(slate, [0, -0.034, 0.031], [0.18, 0.084, 0.115], -0.21)
  bar.box(carbon, [0, 0.009, 0.039], [0.117, 0.008, 0.093], -0.21)
  for (const x of [-0.031, 0, 0.031]) bar.box(c, [x, 0.016, 0.042], [0.018, 0.006, 0.052], -0.21, -0.4)
  return bar
}

export function sculpt(index: number) {
  const c = paintwork[index]
  const finish = new Laminate(),
    trim = new Laminate(),
    lights = new Laminate()
  buildShell(finish, trim, lights, c, index)
  saddle(finish, trim, lights, c, index)
  trim.rod(slate, [0, 0.649, -0.526], [0, 1.087, bars.z], 0.089)
  finish.rod(c, [0, 0.905, -0.534], [0, 1.02, bars.z], 0.105)
  trim.rod(carbon, [0, 0.952, -0.534], [0, 1.039, bars.z], 0.106)
  for (const s of [-1, 1]) {
    trim.rod(carbon, [s * 0.068, 0.78, -0.502], [s * 0.193, 0.913, -0.764], 0.024)
    finish.rod(c, [s * 0.074, 0.779, -0.529], [s * 0.216, 0.961, -0.775], 0.018)
  }
  trim.box(jet, [0, 0.988, -0.863], [0.452, 0.257, 0.061], -0.671)
  finish.box(c, [0, 1.007, -0.839], [0.439, 0.239, 0.016], -0.671)
  trim.box(carbon, [0, 1.016, -0.829], [0.427, 0.226, 0.018], -0.671)
  const paint = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.23,
    roughness: 0.234,
    envMapIntensity: 1.18,
  })
  const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.655, metalness: 0.104 })
  const lens = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const group = new T.Group()
  group.name = 'Jet ' + index
  const wheel = handlebars(c).mesh('Helm', matte)
  wheel.position.set(0, bars.y, bars.z)
  group.add(finish.mesh('Gelcoat', paint), trim.mesh('Deck', matte), lights.mesh('Running lights', lens), wheel)
  return { group, wheel, lens }
}
