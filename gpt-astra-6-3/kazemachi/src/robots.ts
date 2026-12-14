import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rotorName } from './cast.ts'
import type { Hero } from './world.ts'

const { sin, cos, PI, sqrt, exp, max } = Math
const white = 0xfffefa,
  ink = 0x261821,
  blue = 0x0098df,
  red = 0xf00d25,
  yellow = 0xffd123,
  gold = 0xffb519
const lacquer = new MeshStandardMaterial({ vertexColors: true, roughness: 0.39, metalness: 0.022 })
const polished = new MeshStandardMaterial({ vertexColors: true, roughness: 0.235, metalness: 0.16 })
type XYZ = [number, number, number]
type Surface = (x: number, y: number) => number
const both = [-1, 1]

const geometryCache = new Map<string, BufferGeometry>()
// Parts that move together share a mesh. The movable limbs and rotor keep their own pivots.
function joint(parent: Group, name: string, x = 0, y = 0, z = 0) {
  const p = new Group()
  p.name = name
  p.position.set(x, y, z)
  parent.add(p)
  return p
}
class Batch {
  shapes: BufferGeometry[] = []
  add(geo: BufferGeometry, color: number) {
    const n = geo.getAttribute('position').count,
      colors = new Float32Array(3 * n)
    const c = new Color(color)
    for (let i = 0; i < n; i++) c.toArray(colors, 3 * i)
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geo.deleteAttribute('uv')
    this.shapes.push(geo)
  }
  shade(amount: (x: number, y: number, z: number) => number) {
    const shape = this.shapes[this.shapes.length - 1]
    const p = shape.getAttribute('position'),
      c = shape.getAttribute('color')
    for (let i = 0; i < p.count; i++) {
      const a = amount(p.getX(i), p.getY(i), p.getZ(i))
      c.setXYZ(i, c.getX(i) * a, c.getY(i) * a, c.getZ(i) * a)
    }
  }
  ball(c: number, x: number, y: number, z: number, a: number, b = a, d = a, n = 16) {
    this.add(new SphereGeometry(1, n, Math.ceil(n * 0.68)).scale(a, b, d).translate(x, y, z), c)
  }
  curve(c: number, r: number, points: XYZ[], steps = 14) {
    const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)))
    this.add(new TubeGeometry(path, steps, r, 6), c)
  }
  torus(c: number, x: number, y: number, z: number, r: number, tube: number, squash = 1) {
    this.add(
      new TorusGeometry(r, tube, 10, 40)
        .rotateX(PI * 0.5)
        .scale(1, 1, squash)
        .translate(x, y, z),
      c,
    )
  }
  // Sample a curved detail in local surface coordinates, never on a flat sprite.
  surface(c: number, nu: number, nv: number, point: (u: number, v: number) => XYZ) {
    const xyz: number[] = [],
      triangles: number[] = []
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const k = j * (nu + 1) + i,
          l = k + nu + 1
        xyz.push(...point(i / nu, j / nv))
        if (i < nu && j < nv) triangles.push(k, k + 1, l, l, k + 1, l + 1)
      }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(xyz, 3))
    geo.setIndex(triangles)
    geo.computeVertexNormals()
    this.add(geo, c)
  }
  disc(c: number, x: number, y: number, a: number, b: number, surface: Surface, n = 24) {
    this.surface(c, n, 5, (u, v) => {
      const px = x + cos(-2 * PI * u) * a * v,
        py = y + sin(-2 * PI * u) * b * v
      return [px, py, surface(px, py)]
    })
  }
}

function bake(parent: Group, key: string, build: (b: Batch) => void, material = lacquer) {
  let geo = geometryCache.get(key)
  if (!geo) {
    const b = new Batch()
    build(b)
    geo = mergeGeometries(b.shapes)
    geometryCache.set(key, geo)
  }
  const part = new Mesh(geo, material)
  part.name = key
  part.castShadow = true
  part.receiveShadow = true
  parent.add(part)
  return part
}

export function attachCopter(parent: Group, y: number) {
  const prop = joint(parent, rotorName, 0, y)
  const rotor = joint(prop, 'blades', 0, 0.215)
  bake(
    prop,
    'copter-base',
    (b) => {
      b.ball(gold, 0, 0.001, 0, 0.067, 0.029, 0.067)
      b.torus(0xea8406, 0, 0.005, 0, 0.055, 0.008)
      b.add(new CylinderGeometry(0.012, 0.016, 0.2, 12).translate(0, 0.115, 0), yellow)
      b.add(new CylinderGeometry(0.03, 0.032, 0.025, 14).translate(0, 0.197, 0), 0xc16c11)
    },
    polished,
  )
  bake(
    rotor,
    'copter-rotor',
    (b) => {
      for (const s of both) {
        const blade = new RoundedBoxGeometry(0.384, 0.016, 0.078, 2, 0.007)
        if (!blade.index)
          blade.setIndex(Array.from({ length: blade.getAttribute('position').count }, (_, i) => i))
        b.add(blade.rotateX(s * 0.185).translate(s * 0.203, 0, 0), 0xffc727)
      }
      b.ball(0xffa610, 0, 0.011, 0, 0.039, 0.029, 0.039)
      b.ball(0xffeb7f, 0, 0.035, 0, 0.014, 0.008, 0.014)
    },
    polished,
  )
  prop.visible = false
  return (t: number, flying: boolean) => {
    prop.visible = flying
    if (flying) rotor.rotation.y = t * 33
  }
}

const headX = 0.477,
  headY = 0.426,
  headZ = 0.449
const curveOfSmile = (u: number) => -0.055 + 0.038 * u * u
const arc = (u: number) => curveOfSmile(u) - 0.218 * (1 - u * u)
const depth: Surface = (x, y) => {
  const u = x / 0.285,
    height = curveOfSmile(u) - arc(u)
  if (height <= 0) return 0
  const v = (y - arc(u)) / height
  return v <= 0 || v >= 1 ? 0 : 0.078 * (1 - u * u) * Math.sin(v * PI)
}
const surfaceOfHead: Surface = (x, y) => headZ * sqrt(max(0, 1 - (x / headX) ** 2 - (y / headY) ** 2))
const face: Surface = (x, y) =>
  surfaceOfHead(x, y) +
  0.005 +
  0.027 * exp(-((x / 0.284) ** 2 + ((y + 0.061) / 0.175) ** 2)) +
  0.019 * exp(-(((Math.abs(x) - 0.275) / 0.098) ** 2 + ((y + 0.034) / 0.103) ** 2))
function headShell(b: Batch, sister: boolean) {
  const colour = sister ? yellow : blue
  const shell = new SphereGeometry(1, 76, 50, 0, PI * 2, 0, Math.acos(-0.335 / headY)).scale(
    headX,
    headY,
    headZ,
  )
  if (!sister) {
    const p = shell.getAttribute('position')
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) > 0) {
        const x = p.getX(i),
          y = p.getY(i)
        p.setZ(i, p.getZ(i) - 0.106 * Math.exp(-((x / 0.26) ** 4 + ((y + 0.14) / 0.14) ** 4)))
      }
    shell.computeVertexNormals()
  }
  b.add(shell, colour)
  b.shade((_x, y) => 0.74 + 0.26 * Math.min(1, (y + 0.335) * 3.4))
  b.add(
    new SphereGeometry(1, 40, 10, 0, PI * 2, PI / 2, PI / 2)
      .scale(0.284, 0.034, 0.27)
      .translate(0, -0.335, 0),
    colour,
  )
  const top = sister ? 0.367 : 0.27
  const cy = sister ? -0.017 : -0.07
  b.surface(white, 70, 48, (u, v) => {
    const y = -0.334 + (top + 0.334) * sin((v * PI) / 2)
    const width = (sister ? 0.44 : 0.433) * sqrt(max(0, 1 - ((y - cy) / (top - cy)) ** 2))
    const x = (2 * u - 1) * width
    return [x, y, face(x, y) - (sister ? 0 : depth(x, y) * 1.24)]
  })
  b.shade(
    (x, y) =>
      1 -
      0.17 * exp(-(((Math.abs(x) - 0.113) / 0.098) ** 2 + ((y - 0.127) / 0.057) ** 2)) -
      0.13 * exp(-((x / 0.07) ** 2 + ((y - 0.063) / 0.031) ** 2)),
  )
  if (sister) {
    // The bow folds at the back of her head and projects above the crown.
    for (const s of both) {
      const lobe = new SphereGeometry(1, 28, 18)
      const p = lobe.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.42 * p.getY(i)))
      b.add(
        lobe
          .scale(0.14, 0.175, 0.09)
          .rotateZ(-0.59 * s)
          .translate(0.206 * s, 0.353, -0.192),
        red,
      )
      b.add(
        new SphereGeometry(1, 20, 12)
          .scale(0.094, 0.025, 0.014)
          .rotateZ(0.49 * s)
          .translate(0.151 * s, 0.327, -0.267),
        0xc90b2d,
      )
      b.add(
        new SphereGeometry(1, 20, 12)
          .scale(0.078, 0.019, 0.013)
          .rotateZ(0.83 * s)
          .translate(0.128 * s, 0.365, -0.25),
        0xff354f,
      )
      const cheekX = 0.273 * s,
        cheekY = -0.055
      b.disc(0xffc6d4, cheekX, cheekY, 0.053, 0.045, (x, y) => face(x, y) + 0.002)
      b.disc(0xffaec2, cheekX, cheekY, 0.042, 0.034, (x, y) => face(x, y) + 0.003)
      b.curve(
        ink,
        0.004,
        Array.from({ length: 7 }, (_, i) => {
          const x = s * (0.104 + (0.102 * i) / 6),
            y = 0.227 + 0.022 * sin((i * PI) / 6) - i * 0.003
          return [x, y, face(x, y) + 0.004]
        }),
      )
    }
    b.ball(0xe21330, 0, 0.307, -0.294, 0.095, 0.085, 0.067)
  } else {
    for (const s of both) {
      for (const j of [-1, 0, 1]) {
        const xyz: XYZ[] = Array.from({ length: 7 }, (_, i) => {
          const v = i / 6,
            x = s * (0.136 + 0.274 * v),
            y = 0.071 + j * (0.037 + 0.06 * v) - 0.003 * v
          return [x, y, face(x, y) + 0.008 + 0.122 * v * v]
        })
        b.curve(0x18212d, 0.00365, xyz)
      }
    }
    b.curve(
      ink,
      0.0038,
      [0.105, 0.059, 0.011, -0.055].map((y) => [0, y, face(0, y) + 0.004]),
    )
  }
}

function smile(b: Batch, sister: boolean) {
  const half = sister ? 0.149 : 0.285,
    height = sister ? 0.133 : 0.218
  const lip = (u: number) => (sister ? -0.114 + 0.012 * u * u : curveOfSmile(u))
  const floor = (u: number) => lip(u) - height * (1 - u * u)
  const mouth: Surface = (x, y) => face(x, y) - (sister ? 0 : depth(x, y))
  b.surface(0xc21023, 42, 14, (u, v) => {
    const f = 2 * u - 1,
      x = f * half,
      y = floor(f) * (1 - v) + lip(f) * v
    return [x, y, mouth(x, y) + (sister ? 0.004 : 0.012)]
  })
  b.shade((x, y) => 0.31 + 0.67 * Math.min(1, Math.abs(y - lip(x / half)) / 0.19))
  const tongueHalf = sister ? 0.72 : 0.707
  b.surface(0xff6d42, 26, 6, (u, v) => {
    const f = 2 * u - 1,
      x = f * half * tongueHalf,
      y = floor(f * tongueHalf) + v * height * 0.6 * (1 - f * f) * (1 - 0.42 * f * f)
    return [x, y, mouth(x, y) + (sister ? 0.008 : 0.016) + 0.012 * (1 - f * f) * sin(v * PI)]
  })
  b.shade((_, y) => 0.85 + 0.15 * Math.cos((y + 0.16) * 21))
  for (const edge of [lip, floor]) {
    b.curve(
      ink,
      0.004,
      Array.from({ length: 17 }, (_, i) => {
        const f = i / 8 - 1,
          x = half * f,
          y = edge(f)
        return [x, y, face(x, y) + (sister ? 0.007 : 0.013)]
      }),
      28,
    )
  }
  if (sister) {
    b.curve(
      ink,
      0.0045,
      [
        [-0.137, -0.102],
        [-0.168, -0.09],
        [-0.16, -0.066],
        [-0.139, -0.069],
      ].map(([x, y]) => [x, y, face(x, y) + 0.004]),
    )
  }
}

function nose(b: Batch, sister: boolean) {
  const cy = sister ? -0.012 : 0.109,
    cz = face(0, cy) + (sister ? 0.011 : 0.036)
  if (sister) {
    b.ball(0xf681aa, 0, cy, cz, 0.047, 0.032, 0.031, 24)
    b.ball(white, -0.015, cy + 0.012, cz + 0.026, 0.01, 0.006, 0.004)
    b.curve(
      ink,
      0.0035,
      [
        [-0.053, 0.012],
        [-0.03, 0.033],
        [0.007, 0.037],
        [0.046, 0.024],
      ].map(([x, y]) => [x, y, face(x, y) + 0.005]),
    )
  } else {
    b.ball(0xe40714, 0, cy, cz, 0.064, 0.063, 0.062, 36)
    b.ball(white, -0.021, cy + 0.023, cz + 0.046, 0.012, 0.011, 0.009)
  }
}
function eyes(b: Batch, sister: boolean, closed: boolean) {
  for (const s of both) {
    const cx = (sister ? 0.155 : 0.112) * s,
      cy = sister ? 0.082 : 0.213,
      rx = sister ? 0.074 : 0.112,
      ry = sister ? 0.099 : 0.121
    if (closed) {
      b.curve(
        ink,
        0.007,
        Array.from({ length: 12 }, (_, i) => {
          const x = cx + rx * (i / 6 - 0.92),
            y = cy + 0.03 * sin((i * PI) / 11)
          return [x, y, face(x, y) + 0.006]
        }),
      )
      continue
    }
    const lens = (x: number, y: number) =>
      face(x, y) + 0.014 + 0.025 * (1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2)
    b.disc(0x3e4653, cx, cy, rx + 0.004, ry + 0.004, (x, y) => lens(x, y) - 0.002, 36)
    b.disc(0xffffff, cx, cy, rx, ry, lens, 36)
    b.shade((x, y) => 1 - 0.125 * (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2))
    const px = cx - (sister ? 0.011 : 0.05) * s,
      py = cy - (sister ? 0.006 : 0.015)
    const a = sister ? 0.047 : 0.0315,
      h = sister ? 0.067 : 0.043
    b.disc(0x23141c, px, py, a, h, (x, y) => lens(x, y) + 0.003)
    b.disc(0x925027, px, py - 0.2 * h, a * 0.79, h * 0.75, (x, y) => lens(x, y) + 0.004)
    b.disc(0x1d1118, px, py + 0.07 * h, a * 0.74, h * 0.75, (x, y) => lens(x, y) + 0.006)
    b.disc(0xffffff, px - 0.28 * a, py + 0.28 * h, a * 0.32, h * 0.24, (x, y) => lens(x, y) + 0.008, 16)
    if (sister) {
      b.disc(white, px + 0.32 * a, py - 0.37 * h, 0.007, 0.007, (x, y) => lens(x, y) + 0.007, 12)
      for (let i = 0; i < 3; i++) {
        const u = i * 0.42 - 0.2,
          tx = cx + rx * sin(u) * s,
          ty = cy + ry * cos(u)
        b.curve(
          ink,
          0.004,
          [
            [tx, ty],
            [tx + s * 0.002, ty + 0.025],
            [tx + s * (0.002 + 0.012 * i), ty + 0.038],
          ].map(([x, y]) => [x, y, face(x, y) + 0.011]),
          6,
        )
      }
    }
  }
}
const bodyY = 0.348
function radius(y: number) {
  return (
    0.296 * sqrt(max(0.01, 1 - ((y - 0.355) / 0.49) ** 2)) * (1 - 0.38 * max(0, 1 - (y - 0.167) / 0.083) ** 2)
  )
}
const belly: Surface = (x, y) =>
  0.94 * sqrt(max(0, radius(y) ** 2 - x * x)) +
  0.003 +
  0.024 * max(0, 1 - (x / 0.202) ** 2 - ((y - 0.405) / 0.208) ** 2)
function suit(b: Batch, sister: boolean) {
  const colour = sister ? yellow : blue
  b.surface(colour, 42, 18, (u, v) => {
    const y = 0.167 + 0.45 * v
    const r = radius(y)
    return [r * sin(2 * PI * u), y, r * 0.94 * cos(2 * PI * u)]
  })
  b.shade(
    (x, y) =>
      0.99 -
      0.29 * exp(-(((y - 0.619) / 0.087) ** 2)) -
      0.16 * exp(-(((Math.abs(x) - 0.28) / 0.057) ** 2 + ((y - 0.4) / 0.145) ** 2)),
  )
  b.ball(colour, 0, 0.205, 0, 0.214, 0.073, 0.191, 24)
  b.surface(white, 44, 12, (u, v) => {
    const x = 0.211 * v * cos(-PI * 2 * u),
      y = 0.405 + 0.203 * v * sin(-PI * 2 * u)
    return [x, y, belly(x, y)]
  })
  // The pocket has a rounded volume and a separate raised welt along its opening.
  const pocket = (x: number, y: number) =>
    belly(x, y) + 0.006 + 0.011 * max(0, 1 - (x / 0.158) ** 2 - ((y - 0.426) / 0.151) ** 2)
  b.surface(white, 28, 12, (u, v) => {
    const x = 0.158 * sin((u - 0.5) * PI),
      y = 0.426 - 0.151 * cos((u - 0.5) * PI) * (1 - v)
    return [x, y, pocket(x, y)]
  })
  const edge = sister ? 0xd73641 : 0x3c566c
  b.curve(
    edge,
    0.004,
    Array.from({ length: 14 }, (_, i) => {
      const x = (i / 13 - 0.5) * 0.316
      return [x, 0.426, pocket(x, 0.426)]
    }),
  )
  b.curve(
    edge,
    0.0038,
    Array.from({ length: 16 }, (_, i) => {
      const x = 0.158 * cos((i * PI) / 15),
        y = 0.426 - 0.151 * sin((i * PI) / 15)
      return [x, y, pocket(x, y) + 0.001]
    }),
    26,
  )
  if (sister) {
    // Bias-cut checked fabric clipped to a semicircle.
    for (const sign of both)
      for (let j = -2; j <= 2; j++)
        for (const gap of [0, 0.012]) {
          const a = j * 0.093 + gap,
            span = sqrt(max(0, 0.15 ** 2 - (a * a) / 2))
          const lo = -a / 2 - span * 0.707,
            hi = Math.min(-a, -a / 2 + span * 0.707)
          if (hi - lo < 0.004) continue
          b.curve(
            red,
            gap ? 0.0018 : 0.003,
            Array.from({ length: 10 }, (_, i) => {
              const offset = lo + ((hi - lo) * i) / 9,
                x = sign * offset,
                y = 0.426 + offset + a
              return [x, y, pocket(x, y) + 0.002]
            }),
            10,
          )
        }
  }
  b.torus(sister ? blue : red, 0, 0.619, 0, 0.278, 0.034, 0.974)
  b.torus(sister ? 0x167bb7 : 0xc50821, 0, 0.601, 0, 0.276, 0.011, 0.968)
}
function bell(b: Batch) {
  b.ball(gold, 0, 0.559, 0.304, 0.065, 0.064, 0.065, 28)
  b.torus(0xffce27, 0, 0.572, 0.304, 0.064, 0.009)
  b.torus(0xe68c15, 0, 0.561, 0.304, 0.065, 0.004)
  b.ball(ink, 0, 0.542, 0.366, 0.014, 0.014, 0.007)
  b.curve(
    ink,
    0.004,
    [
      [0, 0.542, 0.365],
      [0, 0.521, 0.356],
      [0, 0.499, 0.328],
    ],
    7,
  )
  b.ball(0xffffb1, -0.021, 0.589, 0.354, 0.012, 0.008, 0.006)
}
function tailShape(b: Batch, sister: boolean) {
  b.curve(
    0x433245,
    0.011,
    [
      [0, 0, 0],
      [0, 0.007, -0.067],
      [0, 0.031, -0.114],
    ],
    9,
  )
  if (sister) {
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3
      b.add(
        new SphereGeometry(1, 13, 8)
          .scale(0.036, 0.055, 0.026)
          .rotateZ(a)
          .translate(-sin(a) * 0.055, 0.039 + cos(a) * 0.055, -0.117),
        white,
      )
    }
    b.ball(red, 0, 0.039, -0.139, 0.039, 0.039, 0.034)
  } else b.ball(red, 0, 0.035, -0.113, 0.063, 0.063, 0.063, 24)
}

export function createRobot(index: number): Hero {
  const sister = index === 5
  const prefix = sister ? 'dorami' : 'doraemon'
  const colour = sister ? yellow : blue
  const root = new Group()
  root.name = prefix
  // The two actors use the same rig at slightly different scales.
  root.scale.setScalar((sister ? 1 : 1.293) / (0.95 + headY))
  const pivot = joint(root, 'hips', 0, bodyY)
  const torso = joint(pivot, 'torso', 0, -bodyY)
  const head = joint(torso, 'head', 0, 0.95)
  const tail = joint(torso, 'tail', 0, 0.281, -0.233)
  bake(torso, prefix + '-body', (b) => suit(b, sister))
  const pendant = joint(torso, 'bell-hinge', 0, 0.61, 0.318)
  const chime = bake(pendant, 'bell', bell, polished)
  chime.position.set(0, -0.61, -0.304)
  bake(tail, prefix + '-tail', (b) => tailShape(b, sister), polished)
  bake(head, prefix + '-face', (b) => {
    headShell(b, sister)
    smile(b, sister)
  })
  bake(head, prefix + '-nose', (b) => nose(b, sister), polished)
  const open = bake(head, prefix + '-eyes', (b) => eyes(b, sister, false))
  const shut = bake(head, prefix + '-lids', (b) => eyes(b, sister, true))
  const propeller = attachCopter(head, sister ? 0.446 : headY)
  const limbs = both.map((s) => {
    const arm = joint(torso, 'arm' + s, s * 0.228, 0.52)
    bake(arm, prefix + '-arm', (b) => {
      b.ball(colour, 0, -0.122, 0, 0.081, 0.186, 0.081, 20)
      b.add(new CylinderGeometry(0.079, 0.062, 0.165, 18).translate(0, -0.163, 0), colour)
      b.ball(white, 0, -0.282, 0, 0.091, 0.093, 0.093, 24)
    })
    const leg = joint(torso, 'leg' + s, s * 0.123, 0.25)
    bake(leg, prefix + '-leg', (b) => {
      b.add(new CylinderGeometry(0.132, 0.121, 0.16, 24).scale(1, 1, 1.17).translate(0, -0.07, 0), colour)
      b.ball(colour, 0, -0.019, 0, 0.132, 0.101, 0.153, 20)
    })
    const shoe = joint(leg, 'shoe', 0, -0.178)
    bake(shoe, 'boot', (b) => {
      const sole = new SphereGeometry(1, 24, 16).scale(0.138, 0.089, 0.185)
      const a = sole.getAttribute('position')
      for (let i = 0; i < a.count; i++) a.setY(i, max(a.getY(i), -0.071))
      sole.computeVertexNormals()
      b.add(sole.translate(0, 0, 0.028), white)
    })
    return { arm, leg, shoe, s }
  })
  let phase = 0,
    walk = 0,
    flight = 0
  function update(t: number, dt: number, speed: number, flying: boolean) {
    const slice = Math.min(max(dt, 0), 0.08)
    const run = Math.min(speed / 6.4, 1)
    const blend = 1 - exp(-16 * slice)
    walk += ((flying ? 0 : Math.min(speed / 2.75, 1)) - walk) * blend
    flight += (Number(flying) - flight) * (1 - exp(-8 * slice))
    phase += slice * (4.8 + 11.1 * run) * Math.min(1, speed / 0.65)
    const stride = sin(phase) * walk
    const bob = cos(phase) ** 2 * walk
    const sway = sin(t * 3.6 + index)
    const blink = (t + 0.379 * index) % 3.8
    shut.visible = blink > 3.57 && blink < 3.68
    open.visible = !shut.visible
    pendant.rotation.z = 0.087 * sin(3.2 * t) * (1 - walk) + 0.275 * stride
    pendant.rotation.x = -0.15 * (0.5 + sway * 0.5) - 0.3 * walk * Math.abs(cos(phase))
    const wave = Math.max(0, Math.sin(t * 1.16 + 1.5 + index)) ** 2 * (1 - walk) * (1 - flight)
    const swing = stride * (0.58 + 0.168 * run)
    // Shorten the stance by the arc of the planted foot to keep the sole on the street.
    pivot.position.y = bodyY - 0.178 * (1 - cos(swing)) + 0.018 * run * bob + 0.04 * flight * sway
    pivot.position.x = 0.021 * walk * cos(phase)
    torso.rotation.y = -stride * 0.118
    // Pitch about the centre of mass, compensate at the neck to keep the gaze level.
    const pitch = 0.82 * flight
    pivot.rotation.x = pitch
    head.rotation.x = 0.022 * sway - pitch * 0.987 - 0.044 * walk
    head.rotation.y = 0.121 * sin(t * 1.23 + index) * (1 - walk) + 0.058 * stride
    head.rotation.z = 0.026 * sin(t * 1.75 + index) * (1 - walk) + 0.055 * stride
    tail.rotation.y = 0.31 * sin(t * 3.26) + 0.17 * stride
    tail.rotation.x = 0.16 * sway + 0.28 * bob
    for (const { arm, leg, shoe, s } of limbs) {
      const lift = max(0, cos(phase) * s) * walk
      arm.rotation.order = 'ZXY'
      arm.rotation.z = s * (0.44 + 0.033 * sway + 0.16 * walk + 0.67 * flight)
      arm.rotation.x = 0.072 * sway + s * stride * (0.63 + 0.33 * run) - 1.38 * flight
      if (s === (sister ? 1 : -1)) {
        arm.rotation.z += s * wave * (1.45 + 0.27 * sin(12 * t))
        arm.rotation.x -= wave * 1.05
      }
      leg.rotation.x = -s * swing + 0.45 * flight
      leg.position.y = 0.25 + lift * (0.029 + 0.021 * run)
      shoe.rotation.x = -leg.rotation.x - 0.18 * lift + 0.51 * flight
    }
    propeller(t, flying)
  }
  update(0, 0, 0, false)
  return { root, update }
}
