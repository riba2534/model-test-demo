import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Batches, paint, randomSequence } from './streets.ts'
import { bedroom } from './cast.ts'
import type { Block } from './world.ts'

const { halfWidth: X, halfDepth: Z } = bedroom
const H = 3.18,
  P = Math.PI
const turn = (x = 0, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z))
const down = turn(-P / 2),
  east = turn(0, P / 2),
  west = turn(0, -P / 2),
  forward = turn(P / 2)
const cube = new T.BoxGeometry(),
  rounded = new RoundedBoxGeometry(1, 1, 1, 1, 0.12),
  cylinder = new T.CylinderGeometry(1, 1, 1, 24),
  ring = new T.TorusGeometry(1, 0.089, 8, 30),
  quad = new T.PlaneGeometry(),
  orb = new T.SphereGeometry(1, 18, 12)
const diffuse = new T.MeshLambertMaterial(),
  light = new T.MeshBasicMaterial()
const beams = '#bf8750',
  trim = '#965c3c',
  honey = '#d39956',
  silver = '#9aaac5',
  cream = '#ffedce',
  pine = '#f7d899',
  jade = '#159777',
  pages = '#fff8e4',
  ink = '#374466',
  navy = '#496594'
const jackets = ['#ed6260', '#ffce54', '#52b5d8', '#9bc36a', '#4979b1', '#f9aa79', '#ecb6c4', '#8092bc']

// Seed only the individual textures so the headless and rendered meshes always match.
function straw() {
  return new T.MeshLambertMaterial({
    map: paint(1024, 512, (c) => {
      const rand = randomSequence(357)
      c.fillStyle = '#bcd38a'
      c.fillRect(0, 0, 1024, 512)
      for (let i = 0; i < 256; i++) {
        c.fillStyle = 'rgba(57,96,45,' + (0.042 + rand() * 0.09) + ')'
        c.fillRect(i * 4, 0, 1, 512)
        c.fillStyle = '#fbffcb39'
        c.fillRect(i * 4 + 1, 0, 1, 512)
        for (let j = 0; j < 19; j++) {
          c.fillStyle = rand() < 0.5 ? '#67754013' : '#ffffe023'
          c.fillRect(i * 4, j * 27, 3, 25)
        }
      }
      for (const y of [0, 501]) {
        c.fillStyle = '#628962'
        c.fillRect(0, y, 1024, 11)
        c.fillStyle = '#90aa71'
        for (let i = 0; i < 128; i++) c.fillRect(i * 8, y + 3, 4, 5)
      }
    }),
  })
}

function april() {
  return new T.MeshLambertMaterial({
    map: paint(420, 552, (c) => {
      c.fillStyle = '#fff9ed'
      c.fillRect(0, 0, 420, 552)
      const sky = c.createLinearGradient(0, 38, 0, 252)
      sky.addColorStop(0, '#8cd9ff')
      sky.addColorStop(1, '#ffe4d1')
      c.fillStyle = sky
      c.fillRect(24, 30, 372, 226)
      c.fillStyle = '#fff7c4'
      c.beginPath()
      c.arc(300, 84, 35, 0, P * 2)
      c.fill()
      for (const [x, y, h, tint] of [
        [227, 91, 148, '#878fbf'],
        [227, 91, 45, '#fffaf5'],
        [120, 153, 100, '#71a997'],
        [301, 180, 73, '#53958c'],
      ] as const) {
        c.fillStyle = tint
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(Math.max(24, x - h * 1.6), y + h)
        c.lineTo(Math.min(396, x + h * 1.6), y + h)
        c.fill()
      }
      c.textAlign = 'center'
      c.font = 'bold 52px sans-serif'
      c.fillStyle = '#3263a7'
      c.fillText('4', 210, 311)
      c.font = 'bold 26px sans-serif'
      for (let i = 0; i < 30; i++) {
        const j = i + 3
        c.fillStyle = j % 7 === 0 ? '#ec6c65' : j % 7 === 6 ? '#2c8bc6' : '#335276'
        c.fillText(String(i + 1), 54 + (j % 7) * 52, 357 + Math.floor(j / 7) * 40)
      }
    }),
  })
}

function drape(folds: number) {
  const g = new T.PlaneGeometry(1, 1, folds * 12, 14),
    v = g.attributes.position
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i),
      t = (x + 0.5) * folds * P * 2,
      weight = 0.5 - y
    v.setXYZ(
      i,
      x * (1 + 0.035 * weight) + weight * 0.005 * Math.sin(t / 2),
      y + weight * 0.009 * Math.cos(t),
      (0.033 + 0.012 * weight) * Math.sin(t + 0.6 * weight) + 0.006 * Math.sin(2 * t),
    )
  }
  g.computeVertexNormals()
  return g
}

export function buildRoom(root: T.Group, block: Block) {
  const rand = randomSequence(2212)
  const main = new Batches(),
    south = new Batches()
  let batch = main
  const shape = (
    g: T.BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    rot = new T.Quaternion(),
    mat: T.Material = diffuse,
    shadow = true,
  ) => {
    batch.add(
      g,
      mat,
      tint,
      new T.Matrix4().compose(new T.Vector3(x, y, z), rot, new T.Vector3(w, h, d)),
      shadow,
    )
  }
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    rot?: T.Quaternion,
    shadow = true,
  ) => shape(cube, x, y, z, w, h, d, tint, rot, diffuse, shadow)
  const soft = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    rot?: T.Quaternion,
  ) => shape(rounded, x, y, z, w, h, d, tint, rot)
  const tube = (x: number, y: number, z: number, r: number, h: number, tint: string, rot?: T.Quaternion) =>
    shape(cylinder, x, y, z, r, h, r, tint, rot)
  const loop = (x: number, y: number, z: number, r: number, tint: string, rot?: T.Quaternion) =>
    shape(ring, x, y, z, r, r, r, tint, rot)
  const shadow = new T.MeshBasicMaterial({
    map: paint(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, '#1e473fab')
      g.addColorStop(0.58, '#20373e54')
      g.addColorStop(1, '#1f294000')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    }),
    transparent: true,
    depthWrite: false,
  })
  const shade = (x: number, z: number, w: number, d: number, y = 0.004) =>
    shape(quad, x, y, z, w, d, 1, '#ffffff', down, shadow, false)

  // The south wall is a detachable part of the set for tracking shots through the doorway.
  const panel = (x: number, y: number, z: number, w: number, h: number, d: number, c = cream) =>
    box(x, y, z, w, h, d, c, undefined, false)
  for (const s of [-1, 1]) {
    block(X * s, 0, 0.13, Z * 2, H)
    block(0, Z * s, X * 2, 0.13, H)
    if (s === 1) panel(X, H / 2, 0, 0.12, H, 2 * Z)
    else {
      panel(-X, 0.471, 0, 0.12, 0.942, 2 * Z)
      panel(-X, 2.756, 0, 0.12, 0.848, 2 * Z)
      for (const t of [-1, 1]) panel(-X, 1.637, (t * (Z + 1.155)) / 2, 0.12, 1.39, Z - 1.155)
    }
    for (const z of [-2.99, -1.45, 1.45, 2.99]) panel(s * 3.31, H / 2, z, 0.09, H, 0.13, beams)
    for (const [y, h] of [
      [0.045, 0.09],
      [2.4, 0.19],
      [3.13, 0.1],
    ])
      panel(s * 3.31, y, 0, 0.085, h, 2 * Z, beams)
    batch = s === 1 ? south : main
    if (s === 1) panel(0, H / 2, Z, 2 * X, H, 0.12)
    else {
      panel(0, 0.471, -Z, 2 * X, 0.942, 0.12)
      panel(0, 2.756, -Z, 2 * X, 0.848, 0.12)
      for (const t of [-1, 1]) panel((t * (X + 1.775)) / 2, 1.637, -Z, X - 1.775, 1.39, 0.12)
    }
    for (const x of [-3.29, -1.88, 1.88, 3.29]) panel(x, H / 2, s * 2.99, 0.144, H, 0.12, beams)
    for (const [y, h] of [
      [0.045, 0.09],
      [2.4, 0.19],
      [3.13, 0.1],
    ])
      panel(0, y, s * 2.99, 6.6, h, 0.09, beams)
    batch = main
  }
  batch = south
  for (const s of [-1, 1]) panel(s * 0.581, 1.15, 2.94, 0.104, 2.32, 0.17, beams)
  panel(0, 1.15, 2.997, 1.06, 2.3, 0.08, trim)
  panel(0, 1.15, 2.943, 1.03, 2.265, 0.055, '#e2875f')
  tube(-0.397, 1.02, 2.89, 0.066, 0.044, ink, forward)
  shape(orb, -0.397, 1.02, 2.836, 0.066, 0.066, 0.059, silver)
  const removable = new T.Group()
  removable.name = 'south-wall'
  south.flush(removable)
  root.add(removable)
  batch = main

  // Closely spaced ceiling slats and the square pendant with two concentric bulbs.
  panel(0, 3.227, 0, 6.8, 0.075, 6.2, trim)
  for (let j = -12; j <= 12; j++) panel(0.27 * j, 3.186, 0, 0.266, 0.012, 6.18, '#eac687')
  for (let j = -3; j <= 3; j++) panel(0, 3.145, j * 0.828, 6.71, 0.07, 0.055, beams)
  tube(0, 3.049, 0, 0.031, 0.218, ink)
  box(0, 2.936, 0, 0.908, 0.108, 0.908, beams)
  box(0, 2.888, 0, 0.86, 0.054, 0.86, '#92b3d5')
  for (const r of [0.235, 0.337]) shape(ring, 0, 2.845, 0, r, r, r, '#fff5cb', down, light, false)
  tube(0, 2.85, 0, 0.135, 0.064, cream)
  tube(0.045, 2.53, 0, 0.004, 0.607, ink)
  tube(0.045, 2.213, 0, 0.012, 0.049, trim)
  panel(0, -0.063, 0, 6.78, 0.11, 6.18, '#66865a')
  const mat = straw()
  for (let j = -1; j <= 1; j++)
    for (let i = 0; i < 6; i++)
      shape(quad, j * 2.231, 0, (i - 2.5) * 1.015, 2.228, 1.012, 1, '#ffffff', down, mat, false)

  // Open casements. A small, independently lit neighbourhood beyond them has
  // real parallax as the camera moves around the study.
  function casement(width: number, x: number, z: number, yaw: number) {
    const q = turn(0, yaw),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const frame = (u: number, v: number, l: number, w: number, h: number, d: number, color: string) =>
      shape(cube, x + u * cos + l * sin, v, z - u * sin + l * cos, w, h, d, color, q, diffuse, false)
    for (const u of [-width / 2, 0, width / 2]) frame(u, 1.645, 0.06, 0.044, 1.414, 0.045, '#809bb4')
    for (const y of [0.943, 1.755, 2.334]) frame(0, y, 0.056, width, 0.04, 0.044, '#809bb4')
    frame(0, 0.9, 0.077, width + 0.08, 0.068, 0.128, beams)
  }
  casement(3.55, 0, -3.029, 0)
  casement(2.31, -3.328, 0, P / 2)

  const outside = new Batches()
  batch = outside
  const sky = new T.MeshBasicMaterial({
    map: paint(8, 256, (c) => {
      const gradient = c.createLinearGradient(0, 0, 0, 256)
      gradient.addColorStop(0, '#6ac7fc')
      gradient.addColorStop(0.65, '#c6edff')
      gradient.addColorStop(1, '#fffefc')
      c.fillStyle = gradient
      c.fillRect(0, 0, 8, 256)
    }),
  })
  shape(quad, 0, -3.68, 0, 69, 69, 1, '#b0d883', down, light, false)
  const leaf = new T.IcosahedronGeometry(1, 1)
  const gableProfile = new T.Shape([new T.Vector2(-0.5, 0), new T.Vector2(0.5, 0), new T.Vector2(0, 1)])
  const gable = new T.ExtrudeGeometry(gableProfile, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5)
  function avenue(x: number, z: number, yaw: number) {
    const q = turn(0, yaw),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    function facade(
      u: number,
      v: number,
      l: number,
      w: number,
      h: number,
      d: number,
      color: string,
      angle = 0,
      g: T.BufferGeometry = cube,
    ) {
      shape(
        g,
        x + u * cos + l * sin,
        v,
        z - u * sin + l * cos,
        w,
        h,
        d,
        color,
        q.clone().multiply(turn(0, 0, angle)),
        light,
        false,
      )
    }
    shape(quad, x - 10 * sin, 1, z - 10 * cos, 66, 29, 1, '#ffffff', q, sky, false)
    for (let k = 0; k < 8; k++) {
      const u = rand() * 29 - 14,
        y = 2.55 + rand() * 2.76
      for (let i = 0; i < 4; i++)
        facade(u + i * 0.573, y, -8.629, 0.8, 0.17 + rand() * 0.418, 0.42, '#f4fdff', 0, leaf)
    }
    for (let i = -2; i <= 2; i++) {
      const u = i * 4.389,
        y = 1.032 + rand() * 0.444,
        l = i % 2 ? -0.829 : -1.523
      const roof = ['#8499ba', '#69abb5', '#a58281', '#7e9ca7', '#8d92ad'][i + 2]
      facade(u, y - 2.5, l, 3.936, 5, 3.855, ['#ffecd5', '#f5ead4', '#ffe3c3'][(i + 2) % 3])
      facade(u, y, l, 3.936, 0.799, 3.855, '#ffeed9', 0, gable)
      for (const s of [-1, 1]) {
        facade(u + s * 1.072, y + 0.39, l, 2.366, 0.138, 4.265, roof, -s * 0.368)
        for (let j = 0; j < 2; j++) {
          const wy = y - 0.768 - j * 2.264
          facade(u + s * 0.917, wy, l + 1.945, 1.234, 1.081, 0.075, '#778aa2')
          for (const inner of [-1, 1])
            facade(u + s * 0.917 + inner * 0.29, wy, l + 1.994, 0.525, 0.936, 0.05, '#b6def4')
          facade(u + s * 0.917, wy + 0.575, l + 2.095, 1.452, 0.117, 0.424, roof)
        }
      }
      for (let j = 0; j < 15; j++) {
        const r = 0.358 + rand() * 0.563
        facade(
          u + 2.041 + rand() * 0.866,
          0.343 + rand() * 0.48,
          l + 3.708,
          r,
          r,
          r,
          ['#8ec568', '#a2d678', '#78ba78'][j % 3],
          0,
          leaf,
        )
      }
    }
  }
  avenue(0, -8.81, 0)
  avenue(-9.6, 0, P / 2)
  const vista = new T.Group()
  vista.name = 'through-windows'
  outside.flush(vista)
  root.add(vista)
  batch = main
  tube(0, 2.449, -2.809, 0.031, 3.876, navy, turn(0, 0, P / 2))
  for (const s of [-1, 1]) {
    const width = s === -1 ? 1.382 : 0.634,
      folds = s === -1 ? 9 : 5
    shape(orb, s * 1.931, 2.449, -2.809, 0.055, 0.072, 0.072, navy)
    for (let i = 0; i <= folds; i++)
      loop(s * (1.863 - (width * i) / folds), 2.449, -2.809, 0.052, silver, east)
    shape(
      drape(folds),
      s * (1.863 - width / 2),
      1.497,
      -2.81,
      width,
      1.814,
      1,
      '#8fd998',
      undefined,
      new T.MeshLambertMaterial({ side: T.DoubleSide }),
      false,
    )
  }

  // Oak study desk. Drawer fronts sit proud of the carcass and each has its own finger pull.
  shade(0.63, -2.36, 4.02, 1.921)
  box(0.63, 0.914, -2.476, 2.666, 0.081, 0.895, pine)
  box(0.63, 0.874, -2.476, 2.591, 0.044, 0.832, beams)
  for (const z of [-2.82, -2.135]) box(-0.583, 0.435, z, 0.109, 0.87, 0.122, pine)
  box(-0.583, 0.765, -2.468, 0.096, 0.188, 0.739, pine)
  box(0.145, 0.203, -2.809, 1.445, 0.064, 0.125, pine)
  box(1.385, 0.432, -2.486, 0.959, 0.864, 0.756, '#b08a54')
  box(1.861, 0.429, -2.484, 0.052, 0.859, 0.779, pine)
  const drawer = new T.Group()
  drawer.name = 'desk-drawer'
  const movable = new Batches()
  batch = movable
  for (const [x, w, y, h] of [
    [0.172, 1.449, 0.779, 0.153],
    [1.385, 0.95, 0.768, 0.175],
    [1.385, 0.95, 0.584, 0.174],
    [1.385, 0.95, 0.396, 0.18],
    [1.385, 0.95, 0.162, 0.265],
  ]) {
    box(x, y, -2.079, w, h, 0.066, pine)
    box(x, y + h * 0.226, -2.043, w * 0.92, 0.019, 0.014, '#b4844f')
    box(x, y + h * 0.27, -2.031, w * 0.944, 0.018, 0.034, '#ffe6aa')
    batch = main
  }
  batch = movable
  for (const x of [-0.52, 0.866]) box(x, 0.771, -2.45, 0.046, 0.121, 0.7, honey)
  box(0.172, 0.713, -2.45, 1.37, 0.021, 0.72, trim)
  const well = new T.MeshBasicMaterial({
    map: paint(768, 384, (c) => {
      const glow = c.createRadialGradient(384, 192, 1, 384, 192, 399)
      for (const [v, color] of [
        [0, '#ffffff'],
        [0.12, '#59ffff'],
        [0.3, '#379edc'],
        [0.59, '#593ea8'],
        [1, '#222951'],
      ] as const)
        glow.addColorStop(v, color)
      c.fillStyle = glow
      c.fillRect(0, 0, 768, 384)
      c.translate(384, 192)
      c.scale(1, 0.62)
      for (let j = 0; j < 3; j++) {
        c.strokeStyle = ['#f6e8ffb0', '#66e7ffbd', '#ffffff7c'][j]
        c.lineWidth = 6 - j
        c.beginPath()
        for (let i = 0; i < 620; i++) {
          const a = i * 0.048 + j * 2.094,
            r = i * 0.63
          c.lineTo(r * Math.cos(a), r * Math.sin(a))
        }
        c.stroke()
      }
      for (let i = 0; i < 8; i++) {
        const a = i * 2.4 + 0.6,
          r = i * 31 + 68
        c.save()
        c.translate(r * Math.cos(a), r * Math.sin(a))
        c.rotate(a)
        c.fillStyle = '#fffee4'
        c.strokeStyle = ['#ffab24', '#eb527a', '#67edd1'][i % 3]
        c.lineWidth = 4
        c.beginPath()
        c.arc(0, 0, 14 + i * 2, 0, 2 * P)
        c.fill()
        c.stroke()
        c.beginPath()
        c.moveTo(0, -9 - i)
        c.lineTo(0, 0)
        c.lineTo(6, 3)
        c.strokeStyle = ink
        c.lineWidth = 2
        c.stroke()
        c.restore()
      }
    }),
  })
  shape(quad, 0.172, 0.765, -2.455, 1.34, 0.697, 1, '#ffffff', down, well, false)
  movable.flush(drawer)
  root.add(drawer)
  batch = main
  const sums = new T.MeshLambertMaterial({
    map: paint(360, 480, (c) => {
      c.fillStyle = '#fffcf4'
      c.fillRect(0, 0, 360, 480)
      c.fillStyle = '#3c566e'
      c.font = 'bold 29px sans-serif'
      c.fillText('算 数', 24, 44)
      c.font = '18px sans-serif'
      c.fillText('野比 のび太', 153, 47)
      c.strokeStyle = '#889ca3'
      c.lineWidth = 2
      c.strokeRect(18, 66, 324, 393)
      for (let r = 0; r < 5; r++) {
        const y = 121 + 77 * r
        c.fillStyle = '#384f60'
        c.font = '27px serif'
        c.fillText(['25 + 56', '19 × 7', '72 ÷ 8', '35 + 26', '81 – 19'][r] + '   =', 37, y)
        c.fillStyle = '#736655'
        c.fillText(['71', '116', '8', '52', '64'][r], 195, y)
        c.strokeStyle = '#e63a35'
        c.lineWidth = 4
        c.beginPath()
        c.moveTo(218, y - 29)
        c.lineTo(251, y + 4)
        c.moveTo(248, y - 31)
        c.lineTo(214, y + 4)
        c.stroke()
      }
      c.strokeStyle = '#e83b34'
      c.lineWidth = 6
      c.beginPath()
      c.ellipse(309, 62, 30, 49, 0.26, 0, 2 * P)
      c.stroke()
    }),
  })
  shape(quad, 0.141, 0.958, -2.3, 0.274, 0.355, 1, '#ffffff', turn(-P / 2, 0.0, -0.18), sums, false)
  soft(0.373, 0.971, -2.207, 0.052, 0.032, 0.082, pages, turn(0, 0.07, 0))
  soft(0.373, 0.972, -2.208, 0.053, 0.033, 0.044, '#386fb5', turn(0, 0.07, 0))
  block(0.63, -2.476, 2.666, 0.895, 0.954)
  // A powder-blue reading light with a gooseneck and a reflector.
  const blue = '#1688c0'
  soft(-0.246, 0.98, -2.451, 0.422, 0.056, 0.298, blue)
  soft(-0.246, 1.009, -2.451, 0.39, 0.025, 0.25, '#60c3e3')
  soft(-0.365, 1.025, -2.382, 0.052, 0.019, 0.036, ink)
  soft(-0.246, 1.169, -2.536, 0.11, 0.339, 0.108, blue)
  const neck = new T.CatmullRomCurve3(
    [
      [-0.246, 1.325, -2.536],
      [-0.254, 1.492, -2.536],
      [-0.218, 1.596, -2.504],
      [-0.17, 1.617, -2.486],
    ].map((v) => new T.Vector3(...v)),
  )
  shape(new T.TubeGeometry(neck, 12, 0.019, 8), 0, 0, 0, 1, 1, 1, silver)
  soft(-0.166, 1.629, -2.449, 0.823, 0.076, 0.169, blue, turn(0, -0.086, 0.051))
  shape(cube, -0.166, 1.589, -2.449, 0.769, 0.016, 0.115, '#fff2be', turn(0, -0.086, 0.051), light, false)
  tube(0.562, 1.057, -2.301, 0.102, 0.205, '#f19c57')
  tube(0.562, 1.102, -2.301, 0.104, 0.08, '#ffcbc5')
  tube(0.562, 1.16, -2.301, 0.094, 0.004, ink)
  for (let i = -2; i <= 2; i++) {
    const y = 1.184 + rand() * 0.055,
      z = -2.296 + rand() * 0.065 - 0.032
    const tilt = turn(-0.142 * i, 0, -i * 0.142)
    tube(0.562 + i * 0.031, y, z, 0.009, 0.263, jackets[i + 3], tilt)
    tube(0.562 + i * 0.048, y + 0.133, z - i * 0.018, 0.01, 0.023, cream, tilt)
  }
  // Upright books, including the coloured bindings and the inset page blocks.
  function shelf(x: number, y: number, z: number, span: number, side: boolean, scale = 1) {
    let offset = 0
    while (offset < span - 0.04) {
      const w = Math.min(span - offset, (0.056 + rand() * 0.066) * scale),
        h = (0.321 + rand() * 0.144) * scale
      const depth = (0.22 + rand() * 0.043) * scale
      const tint = jackets[Math.floor(rand() * jackets.length)]
      const layer = (a: number, b: number, c: number, W: number, H: number, D: number, color: string) => {
        if (side) box(x + c, y + b, z + offset + a, D, H, W, color)
        else box(x + offset + a, y + b, z + c, W, H, D, color)
      }
      layer(w / 2, h / 2, 0, w - 0.003, h, depth, tint)
      layer(w / 2, h - 0.004, -0.007, w * 0.8, 0.011, depth * 0.91, pages)
      layer(w / 2, h * 0.786, depth / 2, w * 0.936, 0.012, 0.004, pages)
      if (rand() > 0.33) layer(w / 2, h * 0.54, depth / 2, w * 0.654, h * 0.237, 0.004, pages)
      layer(w / 2, h * 0.104, depth / 2, w * 0.888, 0.012, 0.004, navy)
      offset += w
    }
  }
  shelf(0.707, 0.954, -2.595, 0.751, false)
  soft(1.587, 1.055, -2.547, 0.19, 0.194, 0.261, blue)
  shape(orb, 1.587, 1.144, -2.547, 0.095, 0.086, 0.126, blue)
  tube(1.587, 1.143, -2.422, 0.019, 0.018, ink, forward)
  box(1.587, 1.053, -2.413, 0.182, 0.027, 0.012, navy)
  tube(2.062, 0.233, -2.414, 0.156, 0.464, '#9cd7ed')
  tube(2.062, 0.223, -2.414, 0.16, 0.246, '#80d9ad')
  tube(2.062, 0.465, -2.414, 0.146, 0.002, navy)
  loop(2.062, 0.467, -2.414, 0.156, silver, down)
  shade(2.062, -2.414, 0.646, 0.646)
  block(2.062, -2.414, 0.32, 0.32, 0.48)

  // Adjustable chair. The five legs and casters rotate around the central spindle.
  shade(0.28, -1.555, 1.42, 1.31)
  const hub = 0.28,
    cz = -1.555
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * P) / 5,
      dx = Math.sin(a),
      dz = Math.cos(a)
    soft(hub + dx * 0.156, 0.106, cz + dz * 0.156, 0.06, 0.047, 0.35, silver, turn(0.137, a, 0))
    tube(hub + dx * 0.31, 0.048, cz + dz * 0.31, 0.042, 0.045, ink, turn(0, a, P / 2))
  }
  tube(hub, 0.171, cz, 0.066, 0.192, silver)
  tube(hub, 0.349, cz, 0.039, 0.207, navy)
  soft(hub, 0.473, cz, 0.589, 0.149, 0.489, jade)
  for (const x of [0.206, 0.354]) soft(x, 0.703, -1.293, 0.035, 0.569, 0.044, silver)
  soft(hub, 0.985, -1.308, 0.532, 0.351, 0.113, jade, turn(0.049))
  soft(hub, 0.983, -1.239, 0.244, 0.188, 0.043, silver)
  soft(hub, 0.986, -1.211, 0.199, 0.142, 0.02, '#c1cde4')
  block(hub, cz, 0.632, 0.655, 1.178)

  // A recessed oshiire. Slide the rear panel aside to expose the two tiers.
  shade(2.825, 0, 1.284, 4.324)
  box(3.206, 1.15, 0, 0.074, 2.29, 3.145, '#a17b63')
  for (const s of [-1, 1]) {
    box(2.969, 1.16, 1.488 * s, 0.676, 2.323, 0.199, beams)
    box(2.653, 1.16, 1.488 * s, 0.088, 2.323, 0.189, honey)
  }
  for (const y of [0.041, 2.337]) {
    box(2.952, y, 0, 0.677, y > 1 ? 0.143 : 0.066, 3.15, beams)
    for (const x of [2.684, 2.765]) box(x, y + (y > 1 ? -0.076 : 0.035), 0, 0.029, 0.008, 2.791, trim)
  }
  box(2.981, 2.764, 0, 0.669, 0.718, 3.1, cream)
  box(2.639, 3.122, 0, 0.078, 0.091, 3.178, beams)
  box(2.976, 1.111, 0, 0.379, 0.201, 2.886, beams)
  box(2.96, 1.225, 0, 0.394, 0.039, 2.885, pine)
  for (const [x, z, handle] of [
    [2.773, 0.227, -0.343],
    [2.691, 0.658, 1.221],
  ]) {
    box(x, 1.169, z, 0.068, 2.185, 1.397, navy)
    box(x - 0.033, 1.169, z, 0.021, 2.098, 1.325, '#e6ebf7')
    box(x - 0.046, 1.029, z, 0.012, 0.501, 1.321, '#f4bc99')
    box(x - 0.056, 1.087, handle, 0.012, 0.146, 0.146, navy)
    tube(x - 0.07, 1.087, handle, 0.052, 0.018, ink, turn(0, 0, P / 2))
    tube(x - 0.081, 1.087, handle, 0.041, 0.01, silver, turn(0, 0, P / 2))
  }
  for (let i = 0; i < 2; i++) {
    soft(2.997, 0.28 + 0.451 * i, -0.868, 0.394, 0.398, 0.854, '#afceed')
    soft(2.999, 0.491 + 0.451 * i, -0.868, 0.413, 0.049, 0.9, '#86abd8')
    soft(2.79, 0.429 + 0.451 * i, -0.868, 0.031, 0.047, 0.181, navy)
  }
  soft(2.981, 1.299, -0.274, 0.394, 0.115, 2.096, '#b2d7f2')
  soft(2.981, 1.375, -0.274, 0.391, 0.055, 2.072, pages)
  for (let i = 0; i < 2; i++) soft(2.981, 1.447 + i * 0.092, -0.282, 0.386, 0.096, 1.024, '#95c0df')
  soft(2.969, 1.467, -1.047, 0.344, 0.149, 0.458, '#fff8eb', turn(0, -0.041, 0.084))
  block(2.977, 0, 0.744, 3.178, H)
  shape(quad, 3.25, 1.673, -2.236, 0.676, 0.889, 1, '#ffffff', west, april(), false)
  box(3.245, 2.122, -2.236, 0.035, 0.039, 0.719, navy)
  loop(3.28, 2.149, -2.236, 0.039, ink, west)

  // Low cabinet, satchel and a basket of school supplies by the side window.
  shade(-2.987, -1.884, 1.451, 2.896)
  const salmon = '#ef9558'
  box(-3.139, 0.552, -1.911, 0.21, 1.06, 1.821, trim)
  box(-2.881, 0.348, -1.911, 0.316, 0.55, 1.743, trim)
  box(-3.018, 1.106, -1.911, 0.621, 0.079, 1.927, salmon)
  for (const z of [-2.807, -1.014]) box(-3.015, 0.536, z, 0.54, 1.063, 0.061, salmon)
  for (const y of [0.085, 0.637]) box(-3.015, y, -1.914, 0.551, 0.058, 1.821, salmon)
  for (const s of [-1, 1]) {
    box(-2.703, 0.368, -1.914 + s * 0.432, 0.065, 0.48, 0.851, salmon)
    shape(orb, -2.649, 0.528, -1.914 + s * 0.109, 0.042, 0.042, 0.042, beams)
  }
  // Shadowed shelf recess with a pink plastic bin and its hinged handles.
  box(-3.036, 0.873, -1.915, 0.026, 0.394, 1.709, trim)
  shelf(-2.858, 0.667, -2.73, 0.86, true, 0.843)
  soft(-2.858, 0.76, -1.457, 0.238, 0.176, 0.666, '#efa4ad')
  box(-2.859, 0.853, -1.457, 0.257, 0.038, 0.69, '#f9bdad')
  box(-2.859, 0.876, -1.457, 0.211, 0.012, 0.65, navy)
  for (const s of [-1, 1]) {
    shape(orb, -2.73, 0.83, -1.457 + s * 0.278, 0.021, 0.021, 0.021, ink)
    soft(-2.709, 0.766, -1.457 + s * 0.222, 0.021, 0.025, 0.177, navy, turn(s * -0.818))
  }
  box(-2.709, 0.704, -1.457, 0.021, 0.025, 0.335, navy)
  for (let i = 0; i < 7; i++)
    tube(-2.817, 0.893, -1.72 + i * 0.078, 0.012, 0.174, jackets[i], turn(i * 0.161 - 0.511))
  block(-2.981, -1.916, 0.676, 1.932, 1.146)
  // A rectangular leather randoseru with a flap, gold clasp and twin straps.
  const bag = '#395a8e'
  soft(-3.008, 0.567, -0.842, 0.418, 0.481, 0.243, navy)
  for (const s of [-1, 1]) {
    shape(ring, -3.008 + s * 0.119, 0.429, -0.967, 0.098, 0.254, 0.151, bag, east)
    soft(-3.008 + s * 0.2, 0.559, -0.848, 0.058, 0.295, 0.193, bag)
  }
  soft(-3.008, 0.634, -0.732, 0.412, 0.418, 0.081, bag)
  soft(-3.008, 0.827, -0.815, 0.398, 0.067, 0.198, bag)
  soft(-3.008, 0.415, -0.682, 0.076, 0.067, 0.029, '#ffcb67')
  loop(-3.008, 0.872, -0.851, 0.047, bag)
  shade(-2.962, -0.807, 1.108, 0.881)
  block(-3.008, -0.833, 0.488, 0.31, 0.911)
  // A lunch box, water bottle and tiny red spinning robot on the cabinet.
  soft(-3.028, 1.216, -1.337, 0.201, 0.157, 0.21, '#5cc7d8')
  soft(-3.027, 1.411, -1.337, 0.201, 0.305, 0.21, '#7cdceb')
  tube(-3.028, 1.566, -1.337, 0.065, 0.052, '#f39968')
  tube(-3.028, 1.417, -1.222, 0.064, 0.022, pages, forward)
  tube(-2.919, 1.417, -1.337, 0.064, 0.022, pages, turn(0, 0, P / 2))
  for (const [h, color] of [
    [1.204, jade],
    [1.289, '#8eddb1'],
  ] as const)
    soft(-3.017, h, -1.853, 0.292, 0.092, 0.449, color)
  soft(-2.867, 1.265, -1.853, 0.028, 0.056, 0.146, pine)
  for (const s of [-1, 1]) soft(-3.027, 1.169, -2.399 + s * 0.078, 0.124, 0.047, 0.071, ink)
  soft(-3.027, 1.264, -2.399, 0.135, 0.171, 0.208, '#dd563d')
  soft(-3.027, 1.417, -2.399, 0.18, 0.149, 0.239, '#e25839')
  soft(-2.933, 1.419, -2.399, 0.028, 0.081, 0.19, ink)
  for (const s of [-1, 1]) shape(orb, -2.917, 1.42, -2.399 + s * 0.041, 0.011, 0.018, 0.018, pages)
  tube(-3.027, 1.521, -2.399, 0.013, 0.073, navy)
  shape(orb, -3.027, 1.567, -2.399, 0.036, 0.036, 0.036, '#e85134')

  // A yellow PE bag propped against the cabinet.
  const lemon = '#ffda60'
  shade(-2.248, -2.463, 1.088, 0.728)
  soft(-2.248, 0.367, -2.463, 0.542, 0.698, 0.158, lemon, turn(-0.254, 0.096, -0.092))
  shape(ring, -2.248, 0.643, -2.477, 0.126, 0.169, 0.134, navy, turn(-0.249))
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * P) / 5
    box(
      -2.116 + Math.sin(a) * 0.021,
      0.18 + Math.cos(a) * 0.021,
      -2.321,
      0.022,
      0.079,
      0.013,
      '#ef7853',
      turn(-0.252, 0.096, -a),
    )
  }
  block(-2.248, -2.463, 0.531, 0.309, 0.723)

  // Bookcase with separate paper blocks, spine labels, two magazine files and a CRT television.
  shade(-2.942, 1.789, 1.446, 3.041)
  const gold = '#efb845'
  box(-3.231, 1.275, 1.717, 0.064, 2.536, 2.31, '#9c6a43')
  for (const z of [0.567, 2.884]) box(-2.993, 1.268, z, 0.537, 2.536, 0.066, gold)
  for (const y of [0.102, 0.583, 1.233, 1.847, 2.481]) box(-2.997, y, 1.727, 0.567, 0.066, 2.3, gold)
  for (const z of [1.163, 2.283]) {
    box(-2.738, 0.34, z, 0.077, 0.399, 1.106, gold)
    shape(orb, -2.678, 0.454, 1.715 + Math.sign(z - 1.715) * 0.097, 0.038, 0.038, 0.038, beams)
  }
  for (const y of [1.266, 1.88]) shelf(-2.951, y, 0.636, 2.206, true, 1.177)
  for (const y of [0.747, 1.012]) {
    soft(-2.966, y, 1.008, 0.468, 0.256, 0.723, '#74cce4')
    soft(-2.722, y, 1.008, 0.034, 0.208, 0.65, pages)
    soft(-2.694, y + 0.063, 1.008, 0.03, 0.032, 0.134, blue)
  }
  soft(-2.972, 0.916, 1.867, 0.477, 0.583, 0.811, '#424e65')
  soft(-2.729, 0.924, 1.801, 0.088, 0.46, 0.538, ink)
  soft(-2.689, 0.924, 1.801, 0.061, 0.415, 0.487, '#668da5')
  shape(orb, -2.67, 0.924, 1.801, 0.032, 0.188, 0.224, '#87a9b8')
  for (const y of [0.937, 1.078]) tube(-2.719, y, 2.172, 0.048, 0.057, silver, turn(0, 0, P / 2))
  for (let i = 0; i < 5; i++) box(-2.726, 0.697 + i * 0.026, 2.172, 0.034, 0.01, 0.124, ink)
  shelf(-2.947, 0.616, 2.338, 0.49, true, 1.242)
  block(-2.954, 1.725, 0.646, 2.396, 2.538)
  // The low tray under the shelf holds a rubber ball and a few scattered picture books.
  shade(-2.316, 1.432, 1.237, 1.81)
  box(-2.281, 0.027, 1.487, 0.54, 0.049, 1.017, '#8ba6b9')
  for (const s of [-1, 1]) {
    soft(-2.281 + s * 0.267, 0.104, 1.487, 0.026, 0.181, 1.029, '#bbc9d5')
    soft(-2.281, 0.104, 1.487 + s * 0.499, 0.523, 0.18, 0.025, '#bbc9d5')
  }
  shelf(-2.245, 0.052, 1.067, 0.322, true, 0.827)
  shape(orb, -2.26, 0.243, 1.696, 0.195, 0.195, 0.195, '#e97551')
  shape(ring, -2.26, 0.243, 1.696, 0.188, 0.188, 0.131, pages, turn(1.027, 0, 0.252))
  block(-2.281, 1.487, 0.572, 1.039, 0.416)

  // Two tufted cushions and the book left open by the cupboard.
  function zabuton(x: number, y: number, z: number, yaw: number, roll: number, cloth: string) {
    const q = turn(0, yaw, roll)
    soft(x, y, z, 0.961, 0.161, 0.879, cloth, q)
    soft(x, y, z, 0.97, 0.032, 0.885, '#69a7cb', q)
    shape(orb, x, y + 0.083, z, 0.033, 0.012, 0.033, '#58a1b7', q)
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        const v = new T.Vector3(0.39 * s, 0.086, 0.341 * t).applyQuaternion(q)
        shape(orb, x + v.x, y + v.y, z + v.z, 0.089, 0.014, 0.067, cloth, q)
      }
    shade(x, z, 1.626, 1.393)
  }
  zabuton(1.947, 0.107, 2.094, 0.283, 0, '#a4d5e7')
  zabuton(2.377, 0.283, 2.302, -0.368, -0.185, '#87cce2')
  block(2.161, 2.171, 1.419, 1.124, 0.462)
  for (let i = 0; i < 2; i++) {
    const y = 0.05 + i * 0.09,
      r = turn(0, 0.329 - 0.536 * i)
    soft(1.247, y, 2.299, 0.398, 0.084, 0.507, i ? '#fbafa8' : lemon, r)
    box(1.247, y, 2.299, 0.391, 0.064, 0.511, pages, r)
    box(1.247, y + 0.044, 2.299, 0.324, 0.008, 0.249, i ? '#ffe7c4' : '#76ccde', r)
  }
  shade(1.247, 2.299, 0.828, 0.904)
  for (const s of [-1, 1]) {
    const rot = turn(0, 0.152, -s * 0.34)
    soft(1.126 + s * 0.154, 0.091, 1.371 - s * 0.024, 0.328, 0.082, 0.397, pages, rot)
    box(1.126 + s * 0.169, 0.131, 1.371 - s * 0.024, 0.344, 0.012, 0.418, '#ed9751', rot)
  }
  shade(1.126, 1.371, 1, 0.733)
  block(1.206, 1.82, 0.62, 1.342, 0.187)
  main.flush(root)
  return (opening: number) => {
    drawer.position.z = 0.436 * T.MathUtils.smoothstep(opening, 0, 1)
  }
}
