import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { centers, roads, type WorldPart } from './world.ts'

const PI = Math.PI
const UP = new Vector3(0, 1, 0)
const cube = new BoxGeometry(),
  pipe = new CylinderGeometry(1, 1, 1, 7)
const cable = new CylinderGeometry(1, 1, 1, 4, 1, true)
const quad = new PlaneGeometry(),
  disc = new CircleGeometry(1, 24)
const plain = new MeshLambertMaterial()
const groundFacing = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -PI / 2)
const facing = (yaw: number) => new Quaternion().setFromAxisAngle(UP, yaw)
type XYZ = [number, number, number]
export function randomSequence(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
function segment(a: Vector3, b: Vector3, r: number) {
  const vec = b.clone().sub(a)
  return new Matrix4().compose(
    a.clone().lerp(b, 0.5),
    new Quaternion().setFromUnitVectors(UP, vec.clone().normalize()),
    new Vector3(r, vec.length(), r),
  )
}
export function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  draw(c)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

// Keep one instance buffer per geometry and finish. Colours vary per instance.
export class Batches {
  batches = new Map<
    string,
    { geo: BufferGeometry; mat: Material; casts: boolean; poses: Matrix4[]; tints: Color[] }
  >()
  add(geo: BufferGeometry, mat: Material, color: string, pose: Matrix4, casts = true) {
    const key = geo.id + '-' + mat.uuid + '-' + casts
    if (!this.batches.has(key)) this.batches.set(key, { geo, mat, casts, poses: [], tints: [] })
    const list = this.batches.get(key)!
    list.poses.push(pose)
    list.tints.push(new Color(color))
  }
  flush(root: Group) {
    for (const { geo, mat, casts, poses, tints } of this.batches.values()) {
      const mesh = new InstancedMesh(geo, mat, poses.length)
      poses.forEach((pose, i) => {
        mesh.setMatrixAt(i, pose)
        mesh.setColorAt(i, tints[i])
      })
      mesh.castShadow = casts
      mesh.receiveShadow = true
      root.add(mesh)
    }
  }
}

function tinted(geo: BufferGeometry, source: string) {
  const col = new Color(source)
  const color = new Float32Array(geo.attributes.position.count * 3)
  for (let i = 0; i < color.length; i += 3) col.toArray(color, i)
  geo.setAttribute('color', new Float32BufferAttribute(color, 3))
  return geo.index ? geo.toNonIndexed() : geo
}
const treeModels = new Map<boolean, Mesh[]>()
function treeModel(pink: boolean) {
  const cached = treeModels.get(pink)
  if (cached) return cached
  const rng = randomSequence(pink ? 2460 : 109)
  const limbs: BufferGeometry[] = [],
    leaves: BufferGeometry[] = []
  function branch(a: XYZ, b: XYZ, base: number, tip: number) {
    limbs.push(
      tinted(
        new CylinderGeometry(tip / base, 1, 1, base > 0.13 ? 12 : 6, 1, true).applyMatrix4(
          segment(new Vector3(...a), new Vector3(...b), base),
        ),
        pink ? '#785553' : '#916347',
      ),
    )
  }
  branch([0, 0, 0], [0.08, 1.5, -0.08], 0.22, 0.14)
  branch([0.08, 1.5, -0.08], [0, 4.35, 0], 0.15, 0.045)
  const palette = pink
    ? ['#fb98b4', '#ffaebf', '#ffc4d7', '#ffdfeb', '#fff3f2']
    : ['#256953', '#428946', '#73b94e', '#a3ce4d', '#c6e96f']
  for (let i = 0; i < 11; i++) {
    const phi = i * 2.4,
      r = i < 6 ? 1.29 : i < 10 ? 0.88 : 0.17
    const x = Math.cos(phi) * r,
      z = Math.sin(phi) * r
    const y = (i < 6 ? 3.32 : i < 10 ? 4.1 : 4.65) + rng() * 0.3
    const sx = 0.85 + rng() * 0.33,
      sy = 0.71 + rng() * 0.24
    const mid: XYZ = [x * 0.56, y - 0.9, z * 0.52]
    branch([0.08, 1.37 + 0.85 * rng(), -0.08], mid, 0.093, 0.06)
    branch(mid, [x, y, z], 0.065, 0.03)
    branch(mid, [x + 0.51 * Math.sin(phi), y - 0.15, z + 0.44 * Math.cos(phi)], 0.05, 0.018)
    const core = new IcosahedronGeometry(1, 0).scale(sx, sy, sx).translate(x, y, z)
    limbs.push(tinted(core, palette[i < 6 ? 0 : i < 10 ? 1 : 2]))
    // Overlapping, cut-out sprays soften the crown silhouette from ground and air.
    const spraysPerCrown = 16
    for (let j = 0; j < spraysPerCrown; j++) {
      const a = j * 2.4 + rng() * 0.38,
        v = ((j + 0.5) * 2) / spraysPerCrown - 1,
        h = Math.sqrt(1 - v * v)
      const normal = new Vector3(h * Math.cos(a), v, h * Math.sin(a))
      const center = new Vector3(x + normal.x * sx, y + normal.y * sy, z + normal.z * sx)
      const plane = quad
        .clone()
        .scale(1.34 + rng() * 0.52, 1.24 + rng() * 0.45, 1)
        .rotateZ(rng() * PI)
        .applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), normal))
        .translate(center.x, center.y, center.z)
      const n = plane.attributes.normal
      const lit = normal
        .clone()
        .add(new Vector3(x * 0.4, 1.18, z * 0.4))
        .normalize()
      for (let k = 0; k < n.count; k++) n.setXYZ(k, lit.x, lit.y, lit.z)
      const shade = Math.floor((center.y - 2.55) * 1.32 + rng() - 0.25)
      leaves.push(tinted(plane, palette[Math.min(4, Math.max(0, shade))]))
    }
  }
  const sprays = paint(256, 256, (c) => {
    for (let j = 0; j < 490; j++) {
      const a = rng() * 2 * PI,
        r = Math.pow(rng(), 0.69) * 116
      const brightness = Math.floor(187 + 68 * rng())
      c.fillStyle = 'rgb(' + brightness + ',' + brightness + ',' + brightness + ')'
      c.beginPath()
      c.ellipse(
        128 + Math.cos(a) * r,
        128 + Math.sin(a) * r,
        3 + rng() * 5,
        6 + rng() * 7,
        a + rng() * 1.9,
        0,
        2 * PI,
      )
      c.fill()
    }
  })
  const bark = paint(256, 256, (c) => {
    c.fillStyle = '#f7f7f7'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 390; i++) {
      const x = rng() * 256,
        y = rng() * 256
      c.strokeStyle = i % 4 ? '#77655633' : '#ffffff96'
      c.lineWidth = 0.5 + rng() * 2.3
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + rng() * 8 - 4, y + 13, x + 1, y + 16 + rng() * 52)
      c.stroke()
    }
  })
  const model = [
    new Mesh(mergeGeometries(limbs), new MeshLambertMaterial({ vertexColors: true, map: bark })),
    new Mesh(
      mergeGeometries(leaves),
      new MeshLambertMaterial({
        map: sprays,
        vertexColors: true,
        side: DoubleSide,
        alphaTest: 0.48,
      }),
    ),
  ]
  for (const mesh of model) mesh.castShadow = mesh.receiveShadow = true
  treeModels.set(pink, model)
  return model
}
function treePose(x: number, z: number, s: number, height = s) {
  return new Matrix4().compose(new Vector3(x, 0, z), facing(x * 4.28 + z * 0.43), new Vector3(s, height, s))
}
export function plant(root: Group, x: number, z: number, scale: number, pink: boolean): void {
  for (const part of treeModel(pink)) {
    const mesh = part.clone()
    mesh.applyMatrix4(treePose(x, z, scale))
    root.add(mesh)
  }
}

function paving(asphalt: boolean) {
  const rng = randomSequence(asphalt ? 129 : 894)
  const map = paint(512, 512, (c) => {
    c.fillStyle = asphalt ? '#8b8a87' : '#d8c499'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 42000; i++) {
      const size = i < 900 ? 3 + rng() * 29 : 0.5 + rng() * 1.7
      c.globalAlpha = (i < 900 ? 0.024 : 0.17) * rng()
      c.fillStyle = rng() < 0.5 ? '#ffffff' : '#28252b'
      c.fillRect(rng() * 512, rng() * 512, size, size)
    }
    if (asphalt) {
      // Narrow aggregate and paired hairline fissures in the worn pavement.
      for (let i = 0; i < 11; i++) {
        let x = 48 + rng() * 412,
          y = 43 + rng() * 342
        c.globalAlpha = 0.18
        c.lineWidth = 0.61 + rng() * 0.72
        c.strokeStyle = '#403d41'
        c.beginPath()
        c.moveTo(x, y)
        for (let j = 0; j < 10; j++) {
          x += rng() * 11 - 5
          y += rng() * 8
          c.lineTo(x, y)
        }
        c.stroke()
      }
      c.globalAlpha = 0.09
      for (let i = 0; i < 4100; i++) {
        c.fillStyle = i % 2 ? '#ffedd4' : '#201f2e'
        c.beginPath()
        c.ellipse(rng() * 512, rng() * 512, 1 + rng() * 2, 0.65 + rng() * 0.6, rng() * PI, 0, 2 * PI)
        c.fill()
      }
    }
  })
  if (map) {
    map.wrapS = map.wrapT = RepeatWrapping
    if (asphalt) map.repeat.set(23, 22)
    else map.repeat.set(4, 4)
  }
  return new MeshLambertMaterial({ map })
}
function vendingFront(red: boolean) {
  const rng = randomSequence(red ? 446 : 882)
  const map = paint(512, 768, (c) => {
    c.fillStyle = red ? '#df4339' : '#f0f4f2'
    c.fillRect(0, 0, 512, 768)
    c.fillStyle = '#294354'
    c.fillRect(21, 23, 470, 375)
    for (let j = 0; j < 3; j++) {
      const y = 32 + j * 122
      c.fillStyle = '#f2fbff'
      c.fillRect(30, y, 452, 85)
      for (let i = 0; i < 9; i++) {
        const x = 38 + i * 50
        const tint = ['#e34634', '#7ab643', '#f9bd37', '#496fb5', '#4baebe', '#ec8841'][Math.floor(rng() * 6)]
        c.fillStyle = tint
        c.fillRect(x + 7, y + 12, 17, 11)
        c.fillRect(x, y + 23, 32, 59)
        c.fillStyle = '#f1f5ea'
        c.fillRect(x, y + 38, 32, 21)
        c.fillStyle = tint
        c.fillRect(x + 5, y + 44, 21, 8)
        c.fillStyle = '#ffffff5c'
        c.fillRect(x + 3, y + 26, 5, 53)
        c.fillStyle = j === 2 ? '#f68f59' : '#80cef4'
        c.fillRect(x + 3, y + 91, 26, 9)
        c.fillStyle = '#e9f4f5'
        c.fillRect(x + 6, y + 104, 20, 5)
      }
    }
    c.fillStyle = '#253847'
    c.fillRect(352, 424, 137, 162)
    c.fillStyle = '#7ce2bd'
    c.fillRect(367, 440, 74, 26)
    c.fillStyle = '#d3dce0'
    c.fillRect(370, 481, 102, 14)
    c.fillRect(444, 516, 24, 43)
    c.fillStyle = red ? '#fff6e4' : '#2773be'
    c.font = 'italic bold 60px sans-serif'
    c.fillText('ラムネ', 50, 509)
    c.font = 'bold 23px sans-serif'
    c.fillText('KAZE   SODA', 75, 557)
    c.fillStyle = '#223446'
    c.fillRect(60, 622, 393, 89)
    c.fillStyle = '#506477'
    c.fillRect(73, 637, 368, 53)
  })
  return new MeshLambertMaterial({ map, emissive: 0x151616 })
}

function trafficSign(stop: boolean) {
  return new MeshLambertMaterial({
    side: DoubleSide,
    alphaTest: 0.5,
    map: paint(256, 256, (c) => {
      if (stop) {
        c.beginPath()
        c.moveTo(10, 27)
        c.lineTo(246, 27)
        c.lineTo(128, 229)
        c.closePath()
        c.lineJoin = 'round'
        c.lineWidth = 16
        c.strokeStyle = '#d0392d'
        c.stroke()
        c.fillStyle = '#db3a32'
        c.fill()
        c.lineWidth = 7
        c.strokeStyle = '#fffdf4'
        c.stroke()
        c.fillStyle = '#fff'
        c.font = 'bold 46px sans-serif'
        c.textAlign = 'center'
        c.fillText('止まれ', 128, 98)
        c.font = 'bold 28px sans-serif'
        c.fillText('STOP', 128, 134)
      } else {
        c.beginPath()
        c.arc(128, 128, 107, 0, 2 * PI)
        c.fillStyle = '#fcfcf6'
        c.fill()
        c.lineWidth = 27
        c.strokeStyle = '#dc3f3b'
        c.stroke()
        c.font = 'bold 127px sans-serif'
        c.textAlign = 'center'
        c.fillStyle = '#254784'
        c.fillText('30', 128, 172)
      }
    }),
  })
}

function shoppingArcadeSign() {
  const map = paint(1024, 232, (c) => {
    c.beginPath()
    c.moveTo(8, 80)
    c.quadraticCurveTo(512, -64, 1016, 80)
    c.lineTo(1016, 222)
    c.quadraticCurveTo(512, 176, 8, 222)
    c.closePath()
    c.fillStyle = '#216665'
    c.fill()
    c.lineJoin = 'round'
    c.lineWidth = 11
    c.strokeStyle = '#f1cb77'
    c.stroke()
    c.fillStyle = '#fff8df'
    c.textAlign = 'center'
    c.font = 'bold 124px serif'
    for (const [j, char] of [...'風見商店街'].entries())
      c.fillText(char, 512 + (j - 2) * 143, 153 + 3 * (j - 2) ** 2)
    for (const x of [98, 926]) {
      c.save()
      c.translate(x, 136)
      for (let i = 0; i < 6; i++) {
        c.fillStyle = '#ffb9ac'
        c.beginPath()
        c.ellipse(0, 32, 13, 19, 0, 0, 2 * PI)
        c.fill()
        c.rotate(PI / 3)
      }
      c.fillStyle = '#ffd272'
      c.beginPath()
      c.arc(0, 0, 10, 0, 2 * PI)
      c.fill()
      c.restore()
    }
  })
  return new MeshLambertMaterial({ map, alphaTest: 0.5 })
}

// Blades lean away from a shared root; the same tuft is instanced along verges and drain covers.
function vergeGrass() {
  const vertices: number[] = [],
    texels: number[] = []
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a),
      reach = 0.2 + (i % 5) * 0.203
    const x = dx * 0.12,
      z = dz * 0.12,
      h = 1.26 - reach * 0.62,
      span = 0.083
    vertices.push(
      x - span * dz,
      0,
      z + span * dx,
      x + span * dz,
      0,
      z - span * dx,
      x + dx * reach,
      h,
      z + dz * reach,
    )
    texels.push(0.27, 0.52, 0.14, 0.24, 0.53, 0.13, 0.95, 1, 0.71)
  }
  const tuft = new BufferGeometry()
  tuft.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  tuft.setAttribute('color', new Float32BufferAttribute(texels, 3))
  tuft.computeVertexNormals()
  tuft.name = 'verge'
  return tuft
}

function fenceGrain() {
  const noise = randomSequence(868)
  return new MeshLambertMaterial({
    map: paint(256, 512, (c) => {
      c.fillStyle = '#f9f8f3'
      c.fillRect(0, 0, 256, 512)
      for (let j = 0; j < 340; j++) {
        const x = noise() * 256,
          y = noise() * 695 - 175
        c.strokeStyle = j % 2 ? '#8d623624' : '#fffefd57'
        c.lineWidth = 0.39 + noise() * 2.1
        c.beginPath()
        c.moveTo(x, y)
        c.bezierCurveTo(
          x + 10 * noise() - 5,
          y + 33,
          x + noise() * 12 - 6,
          y + 75,
          x + 1,
          y + 102 + noise() * 142,
        )
        c.stroke()
      }
      for (const x of [24, 232])
        for (const y of [35, 475]) {
          c.fillStyle = '#603e2eb0'
          c.beginPath()
          c.ellipse(x, y, 4, 1.48, 0, 0, 2 * PI)
          c.fill()
        }
      const shadow = c.createLinearGradient(0, 0, 0, 512)
      shadow.addColorStop(0, '#52290f6a')
      shadow.addColorStop(0.06, '#814a2512')
      shadow.addColorStop(0.67, '#47251000')
      shadow.addColorStop(1, '#64462478')
      c.fillStyle = shadow
      c.fillRect(0, 0, 256, 512)
    }),
  })
}

function culvertModel(yaw: number) {
  // Profile is axial position, radius, and tint. Small bevels catch the sky along the socket and rim.
  const profile: [number, number, string][] = [
    [-2.85, 0.579, '#acb9b7'],
    [-2.834, 0.604, '#dfe4e1'],
    [-2.797, 0.611, '#dfe5e5'],
    [-2.254, 0.611, '#d5dedd'],
    [-2.213, 0.608, '#acbdb5'],
    [-2.195, 0.592, '#87998e'],
    [-2.16, 0.557, '#76877b'],
    [-2.14, 0.546, '#97aaa1'],
    [-2.094, 0.545, '#b9c5bd'],
    [-1.92, 0.545, '#dbe4df'],
    [2.78, 0.545, '#dfe6e3'],
    [2.826, 0.542, '#d2dad7'],
    [2.85, 0.527, '#bdc9c5'],
    [2.85, 0.448, '#b1beb9'],
    [2.827, 0.43, '#6b817c'],
    [2.78, 0.428, '#586d65'],
    [2.55, 0.428, '#3b4d49'],
    [1.74, 0.428, '#273833'],
    [-1.74, 0.428, '#273833'],
    [-2.55, 0.428, '#485f55'],
    [-2.789, 0.428, '#688076'],
    [-2.85, 0.454, '#a8b9b4'],
    [-2.85, 0.579, '#acb9b7'],
  ]
  const shell = new LatheGeometry(
    profile.map(([axial, r]) => new Vector2(r, axial)),
    48,
  )
  const shades = profile.map(([, , tint]) => new Color(tint))
  const colors = new Float32Array(shell.attributes.position.count * 3)
  const uv = shell.attributes.uv
  for (let i = 0; i < shell.attributes.position.count; i++) {
    const k = i % profile.length
    const tint = shades[k].clone()
    if (k < 13) {
      const post = shell.attributes.position
      const low = (post.getX(i) * Math.cos(yaw) + post.getZ(i) * Math.sin(yaw)) / profile[k][1]
      const moss = Math.min(1, Math.max(0, low + 0.23))
      tint.multiply(new Color(1 - 0.38 * moss, 1 - 0.04 * moss, 1 - 0.32 * moss))
    }
    tint.toArray(colors, i * 3)
    uv.setY(i, (profile[k][0] + 2.85) / 5.7)
  }
  shell.setAttribute('color', new Float32BufferAttribute(colors, 3))
  shell.name = 'culvert'
  const map = paint(512, 768, (c) => {
    const noise = randomSequence(3641)
    c.fillStyle = '#fcfbf9'
    c.fillRect(0, 0, 512, 768)
    for (let j = 0; j < 12600; j++) {
      const x = noise() * 512,
        y = noise() * 768,
        s = j < 300 ? 3 + noise() * 10 : 0.27 + noise() ** 3 * 1.56
      c.fillStyle = j < 300 ? '#826c4910' : j % 4 ? '#6a544335' : '#aec89b98'
      c.beginPath()
      c.ellipse(x, y, s, s * 0.78, 0, 0, 2 * PI)
      c.fill()
    }
  })
  return { shell, concrete: new MeshLambertMaterial({ map, vertexColors: true, side: DoubleSide }) }
}

export const buildStreets: WorldPart = (root, block) => {
  const rng = randomSequence(736),
    batch = new Batches()
  const white = '#fffbea',
    post = '#91979a',
    iron = '#44525d',
    yellow = '#ffd468'
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tint: string,
    shadow = true,
    rot?: Quaternion,
  ) => {
    batch.add(
      cube,
      plain,
      tint,
      new Matrix4().compose(new Vector3(x, y, z), rot || new Quaternion(), new Vector3(w, h, d)),
      shadow,
    )
  }
  const bar = (start: XYZ, end: XYZ, r: number, tint: string, thin = false) => {
    batch.add(thin ? cable : pipe, plain, tint, segment(new Vector3(...start), new Vector3(...end), r), !thin)
  }
  const mast = (x: number, z: number, h: number, r: number, tint: string, low = 0) =>
    bar([x, low, z], [x, h, z], r, tint)
  const flat = (
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    tint: string,
    mat: Material = plain,
    rot: Quaternion = groundFacing,
    geo: BufferGeometry = quad,
  ) => {
    batch.add(geo, mat, tint, new Matrix4().compose(new Vector3(x, y, z), rot, new Vector3(w, d, 1)), false)
  }
  const circle = (x: number, y: number, z: number, r: number, color: string, mat: Material = plain) =>
    flat(x, y, z, r, r, color, mat, groundFacing, disc)
  const shade = new MeshBasicMaterial({
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    map: paint(128, 128, (c) => {
      const fade = c.createRadialGradient(64, 64, 0, 64, 64, 64)
      fade.addColorStop(0, '#241738')
      fade.addColorStop(0.44, '#231c2f80')
      fade.addColorStop(1, '#15162300')
      c.fillStyle = fade
      c.fillRect(0, 0, 128, 128)
    }),
  })
  const tuft = vergeGrass()
  const shoots = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })
  const grass = (x: number, y: number, z: number, h: number) => {
    const orient = facing(x * 211 + z * 137)
    const pose = new Matrix4().compose(new Vector3(x, y, z), orient, new Vector3(h * 0.75, h, h * 0.75))
    batch.add(tuft, shoots, h > 0.14 ? '#afdb6a' : '#93c85b', pose, false)
  }
  const onStreet = (u: number) => roads.some((r) => Math.abs(u - r) < 2.45)
  const tree = (x: number, z: number, s: number, pink: boolean, base = 0.025, height = s) => {
    for (const m of treeModel(pink))
      batch.add(m.geometry, m.material as Material, '#ffffff', treePose(x, z, s, height))
    block(x, z, 0.43 * s, 0.43 * s, 6.35 * height)
    flat(x, base + 0.004, z, 3 * s, 2.6 * s, '#ffffff', shade)
    if (pink) {
      for (let i = 0; i < 45; i++) {
        const dx = (rng() - 0.5) * 4.8,
          dz = (rng() - 0.5) * 4.8
        const h = onStreet(x + dx) || onStreet(z + dz) ? 0.009 : base + 0.007
        flat(
          x + dx,
          h,
          z + dz,
          0.026 + rng() * 0.037,
          0.021 + rng() * 0.022,
          rng() > 0.54 ? '#ffcbd5' : '#fff1ef',
          plain,
          facing(rng() * PI).multiply(groundFacing),
        )
      }
    }
  }
  flat(2, -0.004, 0, 132, 128, '#ffffff', paving(true))
  const stop = trafficSign(true),
    limit = trafficSign(false)
  const letters = new MeshLambertMaterial({
    alphaTest: 0.5,
    map: paint(160, 512, (c) => {
      c.font = 'bold 151px sans-serif'
      c.fillStyle = '#fffbe9'
      c.textAlign = 'center'
      for (const [i, s] of [...'止まれ'].entries()) c.fillText(s, 80, i * 165 + 146)
    }),
  })
  const address = new MeshLambertMaterial({
    map: paint(128, 256, (c) => {
      c.fillStyle = '#26657a'
      c.fillRect(0, 0, 128, 256)
      c.fillStyle = '#fffada'
      c.textAlign = 'center'
      c.font = 'bold 44px sans-serif'
      for (const [i, s] of [...'風見町'].entries()) c.fillText(s, 64, i * 49 + 49)
      c.fillRect(11, 169, 106, 4)
      c.font = 'bold 57px sans-serif'
      c.fillText('1-2', 64, 235)
    }),
  })
  const notice = new MeshLambertMaterial({
    map: paint(144, 300, (c) => {
      c.fillStyle = '#fff8da'
      c.fillRect(0, 0, 144, 300)
      c.fillStyle = '#216c6e'
      c.fillRect(8, 8, 128, 38)
      c.fillRect(7, 247, 130, 45)
      c.textAlign = 'center'
      c.font = 'bold 26px sans-serif'
      c.fillStyle = '#fffced'
      c.fillText('町内会', 72, 38)
      c.fillText('見守り', 72, 279)
      c.strokeStyle = '#417065'
      c.lineWidth = 9
      c.beginPath()
      c.moveTo(27, 118)
      c.lineTo(72, 82)
      c.lineTo(117, 118)
      c.stroke()
      c.fillStyle = '#417065'
      c.fillRect(40, 114, 64, 42)
      c.fillStyle = '#ffed88'
      c.fillRect(59, 129, 26, 27)
      c.fillStyle = '#d54830'
      c.font = 'bold 30px sans-serif'
      c.fillText('こども', 72, 207)
      c.fillStyle = '#7c7e73'
      for (let i = 0; i < 3; i++) c.fillRect(16, 216 + i * 9, 112 - i * 19, 3)
    }),
  })
  const kerbNoise = randomSequence(4652)
  const powerPole = new CylinderGeometry(0.124, 0.162, 8.1, 12)
  const poleGrain = new MeshLambertMaterial({
    map: paint(144, 768, (c) => {
      const grain = randomSequence(531)
      c.fillStyle = '#84634a'
      c.fillRect(0, 0, 144, 768)
      for (let j = 0; j < 3400; j++) {
        const x = grain() * 144,
          y = grain() * 768
        c.fillStyle = j % 2 ? '#cfb58223' : '#23181632'
        c.fillRect(x, y, 0.35 + grain() * 2, 1 + grain() * 26)
      }
    }),
  })
  const manhole = new MeshLambertMaterial({
    map: paint(256, 256, (c) => {
      c.fillStyle = '#414957'
      c.fillRect(0, 0, 256, 256)
      c.strokeStyle = '#77808a'
      c.lineWidth = 5
      for (let i = 1; i <= 7; i++) {
        c.beginPath()
        c.arc(128, 128, i * 17, 0, 2 * PI)
        c.stroke()
      }
      for (let i = 0; i < 24; i++) {
        c.beginPath()
        c.moveTo(128, 89)
        c.lineTo(128, 10)
        c.stroke()
        c.translate(128, 128)
        c.rotate(PI / 12)
        c.translate(-128, -128)
      }
    }),
  })

  for (const turn of [0, 1]) {
    for (const r of roads) {
      // u is the distance to the right of a street centre, v runs along it.
      const X = (u: number, v: number) => (turn ? v : r + u),
        Z = (u: number, v: number) => (turn ? r - u : v)
      const yaw = (turn * PI) / 2,
        orient = facing(yaw),
        horizontal = orient.clone().multiply(groundFacing)
      const point = (u: number, y: number, v: number): XYZ => [X(u, v), y, Z(u, v)]
      const tile = (
        u: number,
        y: number,
        v: number,
        w: number,
        h: number,
        d: number,
        tint: string,
        cast = false,
      ) => box(...point(u, y, v), w, h, d, tint, cast, orient)
      const mark = (u: number, v: number, w: number, d: number, color = white) =>
        flat(...point(u, 0.002, v), w, d, color, plain, horizontal)
      const wire = (u: number, y: number, v: number, length: number, sag: number, radius: number) => {
        const at = (t: number) => point(u, y - sag * 4 * t * (1 - t), v + t * length)
        for (let i = 0; i < 7; i++) bar(at(i / 7), at((i + 1) / 7), radius, '#3a4151', true)
      }
      for (const [i, v] of centers.entries()) {
        for (const side of [-1, 1]) {
          tile(3 * side, 0.015, v, 1, 0.06, 23, '#aaa59e')
          tile(2.56 * side, 0.047, v, 0.12, 0.012, 23, '#dcdbce')
          for (let p = -11; p <= 11; p++) {
            tile(3.06 * side, 0.046, v + p, 0.866, 0.012, 0.988, rng() > 0.4 ? '#c2c2bd' : '#bebdb8')
          }
          mark(2.26 * side, v, 0.104, 23)
          for (let k = 0; k < 10; k++) {
            const distance = v + kerbNoise() * 22 - 11
            const [x, y, z] = point(2.526 * side, 0.048, distance)
            grass(x, y, z, 0.048 + kerbNoise() * 0.078)
            if (k % 3 === 0) grass(x, y, z + 0.08, 0.064)
          }
          for (const d of [-11.21, -10.87, -10.53]) {
            tile(3.06 * side, 0.054, v + d, 0.321, 0.012, 0.32, '#e6bb5d')
            for (const u of [-1, 0, 1]) {
              tile(3.06 * side + 0.082 * u, 0.064, v + d, 0.039, 0.005, 0.286, '#f6d68b')
            }
          }

          for (const d of [-8, 6]) {
            tile(2.79 * side, 0.052, v + d, 0.26, 0.01, 0.62, iron)
            for (let t = -4; t <= 4; t++)
              tile(2.79 * side, 0.058, v + d + t * 0.06, 0.234, 0.008, 0.027, post)
          }
        }
        circle(X(0.86, v - 1), 0.004, Z(0.86, v - 1), 0.328, white, manhole)
        // Crosswalks at the shopping street; quieter Tōkyō side streets use road paint.
        if (r === 0 || (turn && v === 15 && r === -30)) {
          for (let p = -3; p <= 3; p++) mark(p * 0.632, v - 10.48, 0.369, 1.46)
        }
        mark(-1.17, v - 9.25, 2.24, 0.19)
        if (turn || r === -30) {
          flat(...point(-1.17, 0.003, v - 7.17), 0.85, 3.3, white, letters, horizontal)
        } else {
          for (const side of [-1, 1])
            for (const half of [-1, 1]) {
              flat(
                ...point(-1.17 + side * 0.25, 0.003, v - 6.6 + half * 0.59),
                0.089,
                1.31,
                white,
                plain,
                facing(yaw - side * half * 0.397).multiply(groundFacing),
              )
            }
        }
        const signPos = point(-2.81, 2.15, v - 10.1)
        mast(signPos[0], signPos[2], 2.15, 0.039, post)
        block(signPos[0], signPos[2], 0.15, 0.15, 2.5)
        flat(...point(-2.81, 2.15, v - 10.04), 0.653, 0.653, white, turn ? stop : limit, orient)
        if (!turn) {
          const flower = (i + Math.abs(r / 30)) % 2 === 0
          for (const [side, d, s, pink] of [
            [-1, 6, 1.08, flower],
            [1, -4, 0.94, !flower],
          ] as const) {
            // Leave the river crane shot above the crossing clear of branches.
            const tx = r + side * 3.04,
              tz = r === -60 && v === 45 && side === 1 ? 46 : v + d
            tile(3.04 * side, 0.055, tz, 0.79, 0.068, 1.4, '#ddd2bf')
            tile(3.04 * side, 0.09, tz, 0.66, 0.022, 1.25, '#98805f')
            tree(tx, tz, s, pink, 0.053)
          }
          // Frame the entrance with a flowering tree opposite the shop awnings.
          if (!r && i === 2) tree(r + 3.05, v + 7.8, 1.13, true, 0.053)
        } else if (r === 30 || r === -30) {
          const rightOfWay = r === -30 && v === -15 ? -15.15 : r === 30 && v === 45 ? 55 : v + 6
          tree(X(3, rightOfWay), Z(3, rightOfWay), 0.98, i % 2 === 0, 0.053)
        }

        if (turn && r !== -30 && r !== 30) continue
        const u = turn ? -3 : 3
        // The gap at the Nobi gate is shared by the footpath and the front camera.
        const mastAt = (center: number) => {
          if (turn && r === -30 && center === -15) return -14.3
          if (turn && r === 30 && center === 45) return 42.53
          return center + 3.4
        }
        const p = mastAt(v),
          span = mastAt(v + 30) - p,
          pole = point(u, 0, p)
        const along = (d: number, y: number) => point(u + d, y, p)
        const wooden = !!turn && r !== 0
        if (wooden) {
          batch.add(powerPole, poleGrain, '#ffffff', new Matrix4().makeTranslation(pole[0], 4.05, pole[2]))
          const face = facing(PI / 2)
          flat(...point(u, 1.49, p + 0.163), 0.172, 0.326, '#ffffff', notice, face)
          flat(...point(u + 0.162, 1.25, p), 0.158, 0.29, '#f2f6e8', notice, facing(PI))
          flat(...point(u, 1.66, p - 0.164), 0.168, 0.336, white, address, facing(-PI / 2))
          const support = point(u, 0, p + 1.99)
          const top = point(u, 5.62, p + 0.063)
          bar(support, top, 0.017, iron, true)
          const mid = point(u, 2.14, p + 1.256)
          bar(support, mid, 0.069, '#ffcb39')
          bar(mid, point(u, 2.29, p + 1.207), 0.071, iron)
          block(support[0] - 0.356, support[2], 0.844, 0.164, 2.25)
        } else {
          mast(pole[0], pole[2], 8.1, 0.139, '#93969a')
          for (let j = 0; j < 7; j++) {
            const y = 0.4 + j * 0.146
            mast(pole[0], pole[2], y + 0.147, 0.146, j % 2 === 0 ? iron : yellow, y)
          }
          flat(...point(u, 1.68, p - 0.144), 0.172, 0.325, white, notice, facing(PI))
        }
        flat(pole[0], 0.057, pole[2], 1.24, 1.17, white, shade)
        block(pole[0], pole[2], 0.32, 0.32, 8.18)
        for (const y of [2.89, 4.8, 5.03, 6.9, 7.91]) {
          mast(pole[0], pole[2], y + 0.081, 0.155, iron, y)
        }
        if (r === 0 && !turn && i === 2) {
          flat(...point(u - 0.143, 1.86, p), 0.204, 0.408, white, address, facing(-PI / 2))
          flat(...point(u, 1.86, p + 0.143), 0.204, 0.408, white, address, facing(0))
        }
        const level = turn ? 7.07 : 7.86
        tile(u, level - 0.23, p, 1.79, 0.092, 0.107, iron, true)
        for (const d of [-0.76, -0.25, 0.76]) {
          bar(along(d, level - 0.24), along(d, level), 0.063, '#e1e5df')
          if (i < 3) wire(u + d, level, p, span, 0.73, 0.012)
        }
        const extra = turn ? 5.05 : 5.64
        if (i < 3) {
          wire(u, extra, p, span, 0.91, 0.024)
          wire(u + 0.05, extra - 0.17, p, span, 0.99, 0.011)
        }
        const side = turn ? 1 : -1
        bar(along(0, 4.12), along(side * 0.86, 4.47), 0.049, iron)
        tile(u + side * 0.92, 4.47, p, 0.64, 0.118, 0.18, '#798187', true)
        tile(u + side * 0.92, 4.392, p, 0.57, 0.061, 0.16, '#fffde4')
        if (i % 2 === 0) {
          const can = along(0.37, 6.05)
          mast(can[0], can[2], 6.52, 0.218, '#727f89', 5.87)
          mast(can[0], can[2], 6.56, 0.243, '#536574', 6.5)
          tile(u + 0.2, 5.85, p, 0.55, 0.079, 0.25, iron, true)
          for (const h of [5.93, 6.36]) mast(can[0], can[2], h + 0.029, 0.232, '#47535f', h)
          for (const d of [0.26, 0.49]) {
            bar(along(d, 6.55), along(d, 6.77), 0.047, '#d8d8c7')
            bar(along(d, 6.77), along(0.76, level), 0.011, iron, true)
          }
        }
      }
    }
  }

  // The gateway spans the north end of the shopping street, above the pedestrian path.
  const gate = '#286e72',
    gateTrim = '#e9b754',
    gateway = shoppingArcadeSign()
  for (const side of [-1, 1]) {
    const x = side * 2.885
    mast(x, 3.93, 4.66, 0.134, gate)
    mast(x, 3.93, 0.591, 0.198, gate)
    mast(x, 3.93, 0.64, 0.204, gateTrim, 0.587)
    mast(x, 3.93, 4.705, 0.184, gateTrim, 4.628)
    for (const y of [1.4, 2.76, 3.31, 3.77]) mast(x, 3.93, y + 0.061, 0.147, gateTrim, y)
    bar([x, 3.04, 3.93], [side * 2.234, 3.977, 3.93], 0.057, gate)
    bar([x, 4.336, 3.93], [side * 2.183, 4.336, 3.93], 0.087, gate)
    box(x - side * 0.33, 3.74, 3.93, 0.539, 0.079, 0.06, gate)
    mast(x - side * 0.498, 3.93, 3.73, 0.029, gate, 3.528)
    box(x - side * 0.498, 3.397, 3.93, 0.22, 0.269, 0.22, '#fff1b1')
    for (const y of [3.242, 3.544]) box(x - side * 0.498, y, 3.93, 0.258, 0.051, 0.26, gate)
    flat(0, 4.446, 3.93 + 0.084 * side, 4.411, 1, white, gateway, facing(side === 1 ? 0 : PI))
    block(x, 3.93, 0.39, 0.39, 4.708)
  }
  box(0, 4.28, 3.93, 5.74, 0.223, 0.15, gate)

  const vending = [vendingFront(true), vendingFront(false)]
  const soda = new MeshLambertMaterial({
    map: paint(160, 384, (c) => {
      c.fillStyle = '#fff'
      c.textAlign = 'center'
      c.font = 'bold 46px sans-serif'
      for (const [i, s] of [...'ラムネ'].entries()) c.fillText(s, 80, 96 + 54 * i)
      c.beginPath()
      c.arc(80, 268, 42, 0, 2 * PI)
      c.fill()
      c.fillStyle = '#57afc1'
      c.beginPath()
      c.arc(80, 268, 35, 0, 2 * PI)
      c.fill()
      c.fillStyle = '#ffffff'
      for (const [x, y, r] of [
        [71, 249, 6],
        [93, 268, 9],
        [67, 281, 8],
      ]) {
        c.beginPath()
        c.arc(x, y, r, 0, 2 * PI)
        c.fill()
      }
    }),
    alphaTest: 0.5,
  })
  const towardsStreet = (x: number) => Math.sign(30 * Math.round(x / 30) - x)
  for (const [x, z, i] of [
    [3.08, 12.05, 0],
    [-3.08, 9.38, 1],
    [26.92, -51, 0],
    [-56.92, 25.7, 1],
    [33.08, 37, 1],
    [3.08, -15, 0],
  ]) {
    const side = towardsStreet(x)
    const tint = i ? '#eaf1ef' : '#d13534'
    box(x, 0.138, z, 0.79, 0.166, 1.31, iron)
    box(x, 1.04, z, 0.716, 1.745, 1.21, tint)
    box(x, 1.931, z, 0.761, 0.056, 1.25, '#e7e4db')
    for (const s of [-1, 1])
      flat(x, 1.04, z + s * 0.61, 0.717, 1.74, i ? '#308ea8' : white, soda, facing(s > 0 ? 0 : PI))
    flat(x + side * 0.36, 1.04, z, 1.21, 1.74, '#ffffff', vending[i], facing((side * PI) / 2))
    box(x + side * 0.374, 0.95, z, 0.058, 0.039, 1.133, '#d4d9df')
    box(x + side * 0.378, 0.357, z, 0.067, 0.034, 0.908, iron)
    block(x, z, 0.81, 1.31, 1.958)
  }

  for (const [x, z] of [
    [-3.03, 17.8],
    [-26.98, -5.1],
    [33.02, -55.67],
  ]) {
    const red = '#dd4638'
    mast(x, z, 0.78, 0.071, '#7e4938')
    box(x, 1.044, z, 0.398, 0.691, 0.614, red)
    box(x, 1.395, z, 0.445, 0.067, 0.662, '#fb5842')
    const side = towardsStreet(x)
    box(x + 0.203 * side, 1.225, z, 0.027, 0.08, 0.477, iron)
    box(x + 0.214 * side, 1.05, z, 0.032, 0.028, 0.202, white)
    box(x + 0.214 * side, 0.988, z, 0.032, 0.028, 0.202, white)
    box(x + 0.215 * side, 0.941, z, 0.032, 0.083, 0.028, white)
    block(x, z, 0.438, 0.653, 1.43)
  }
  const convex = new MeshLambertMaterial({
    map: paint(128, 128, (c) => {
      const grad = c.createLinearGradient(0, 0, 0, 128)
      grad.addColorStop(0, '#61b4e3')
      grad.addColorStop(0.5, '#d8eef8')
      grad.addColorStop(0.51, '#91ac8c')
      grad.addColorStop(1, '#737387')
      c.fillStyle = grad
      c.fillRect(0, 0, 128, 128)
      c.fillStyle = '#ede1bc'
      c.fillRect(0, 36, 43, 46)
      c.fillRect(96, 43, 43, 36)
      c.fillStyle = '#ffffff6b'
      c.beginPath()
      c.ellipse(36, 34, 21, 8, -0.84, 0, PI * 2)
      c.fill()
    }),
  })
  for (const [x, z] of [
    [3.02, 4.49],
    [33.04, 34.94],
    [-26.97, -25.61],
    [-56.97, 4.6],
  ]) {
    const orange = '#fe762e',
      angle = -PI / 5
    mast(x, z, 2.29, 0.049, orange)
    bar([x + 0.026, 2.29, z - 0.036], [x - 0.047, 2.29, z + 0.063], 0.422, orange)
    flat(x - 0.054, 2.29, z + 0.073, 0.376, 0.376, white, convex, facing(angle), disc)
    block(x, z, 0.22, 0.22, 2.72)
  }

  const board = (text: string, w: number = 320, h: number = 80) =>
    new MeshLambertMaterial({
      map: paint(w, h, (c) => {
        c.fillStyle = '#31626b'
        c.fillRect(0, 0, w, h)
        c.fillStyle = '#fff5cf'
        c.font = 'bold ' + Math.floor(h * 0.54) + 'px sans-serif'
        c.textAlign = 'center'
        c.fillText(text, w / 2, h * 0.7, w * 0.94)
      }),
    })
  const bench = (x: number, z: number, sign: number) => {
    for (const k of [-1, 1]) {
      box(x + k * 0.778, 0.248, z, 0.111, 0.42, 0.493, '#45595a')
      box(x + k * 0.778, 0.591, z - 0.231 * sign, 0.095, 0.76, 0.082, '#45595a')
    }
    for (let i = -1; i <= 1; i++) {
      box(x, 0.469, z + i * 0.161, 2.08, 0.082, 0.143, '#c77a48')
      box(x, 0.787 + i * 0.139, z - 0.188 * sign, 2.08, 0.124, 0.073, '#d58d51')
    }
    block(x, z, 2.1, 0.52, 1.02)
  }
  const bus = new MeshLambertMaterial({
    map: paint(256, 256, (c) => {
      c.fillStyle = '#fffcdf'
      c.fillRect(0, 0, 256, 256)
      c.lineWidth = 19
      c.strokeStyle = '#df583a'
      c.beginPath()
      c.arc(128, 128, 119, 0, 2 * PI)
      c.stroke()
      c.fillStyle = '#dc4735'
      c.fillRect(14, 68, 228, 33)
      c.fillRect(14, 167, 228, 22)
      c.font = 'bold 43px sans-serif'
      c.fillStyle = '#2b4e65'
      c.textAlign = 'center'
      c.fillText('町内バス', 128, 149)
    }),
  })
  const schedule = new MeshLambertMaterial({
    map: paint(192, 256, (c) => {
      c.fillStyle = '#fff9df'
      c.fillRect(0, 0, 192, 256)
      c.textAlign = 'center'
      c.fillStyle = '#205d73'
      c.font = 'bold 21px sans-serif'
      c.fillText('バス時刻表', 96, 26)
      for (let i = 0; i < 10; i++) {
        c.fillStyle = i % 2 === 0 ? '#afdbda' : '#d3ece2'
        c.fillRect(10, 34 + i * 21, 172, 20)
        c.font = '14px monospace'
        c.fillStyle = '#254257'
        c.fillText(i + 7 + '    05  25  45', 96, 49 + i * 21)
      }
    }),
  })
  for (const [x, z, side] of [
    [23, -56.98, -1],
    [-11, -3, 1],
    [36, 33, -1],
    [8, -27, -1],
  ]) {
    const yaw = facing(side === 1 ? 0 : PI)
    mast(x, z, 2.168, 0.051, '#eaddb7')
    mast(x, z, 0.263, 0.221, '#99928c')
    flat(x, 2.14, z + 0.063 * side, 0.31, 0.31, white, bus, yaw, disc)
    flat(x, 2.14, z - 0.063 * side, 0.31, 0.31, white, bus, facing(side === 1 ? PI : 0), disc)
    box(x, 1.178, z, 0.506, 0.649, 0.126, '#55707e')
    flat(x, 1.178, z + 0.067 * side, 0.462, 0.606, white, schedule, yaw)
    block(x, z, 0.51, 0.445, 2.451)
    bench(x + 1.94, z, side)
  }
  const sand = paving(false)
  const meadow = (x: number, z: number) => {
    flat(x, 0.009, z, 23, 23, '#97bf6b', sand)
    for (let i = 0; i < 435; i++) {
      const px = x + (rng() - 0.5) * 22.95,
        pz = z + (rng() - 0.5) * 22.95
      if (Math.abs(px - x) < 2 || Math.abs(pz - z) < 2) continue
      for (let j = 0; j < 3; j++) {
        const rot = new Quaternion().setFromEuler(new Euler(0.12, rng() * PI, (j - 1) * 0.456))
        box(
          px + 0.043 * (j - 1),
          0.053,
          pz,
          0.026,
          0.076 + rng() * 0.12,
          0.026,
          rng() > 0.5 ? '#71a54a' : '#aecb50',
          false,
          rot,
        )
      }
    }
  }

  meadow(-15, -15)
  flat(-15, 0.012, -15, 23, 2.7, white, sand)
  flat(-15, 0.014, -15, 2.72, 23, white, sand)
  circle(-15, 0.017, -15, 4.52, white, sand)
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      for (const turn of [0, 1]) {
        const x = -15 + (turn ? 11.26 * side : 6.7 * sign),
          z = -15 + (turn ? 6.7 * sign : 11.26 * side)
        for (const k of [-4.4, -2.2, 0, 2.2, 4.4])
          mast(x + (turn ? 0 : k), z + (turn ? k : 0), 0.758, 0.087, '#82573e')
        for (const y of [0.265, 0.598])
          box(x, y, z, turn ? 0.079 : 8.83, 0.097, turn ? 8.83 : 0.079, '#b27b4e')
        block(x, z, turn ? 0.176 : 8.97, turn ? 8.97 : 0.176, 0.758)
      }
    }
  }
  for (const [x, z, s] of [
    [-24, -24, 1.3],
    [-20, -24, 1.45],
    [-24, -19, 1.23],
    [-6, -24, 1.34],
    [-6, -19, 1.27],
    [-6, -11, 1.4],
    [-6, -6, 1.1],
    [-24, -6, 1.22],
    [-11, -6, 1.35],
  ]) {
    tree(x, z, s, x !== -20 && z !== -11, 0.012)
  }
  const blossom = new IcosahedronGeometry(1, 0)
  for (const [x, z] of [
    [-21, -17.83],
    [-9, -17.83],
    [-21, -12.27],
    [-9, -12.27],
  ]) {
    box(x, 0.091, z, 4.55, 0.171, 1.347, '#c07b5e')
    box(x, 0.19, z, 4.35, 0.096, 1.154, '#825643')
    block(x, z, 4.55, 1.35, 0.473)
    for (let j = 0; j < 51; j++) {
      const px = x + (rng() - 0.5) * 4.17,
        pz = z + (rng() - 0.5)
      const pos = new Vector3(px, 0.273, pz),
        size = new Vector3(0.175, 0.127, 0.167)
      batch.add(
        blossom,
        plain,
        rng() > 0.5 ? '#5e9b46' : '#93b449',
        new Matrix4().compose(pos, facing(j), size),
      )
      pos.y = 0.32 + rng() * 0.123
      batch.add(
        blossom,
        plain,
        ['#ffcc44', '#fff8ed', '#f47a86'][j % 3],
        new Matrix4().compose(pos, facing(j), size.multiplyScalar(0.54)),
      )
    }
  }
  bench(-20, -19.37, 1)
  bench(-10, -10.77, -1)
  const clock = new MeshLambertMaterial({
    map: paint(256, 256, (c) => {
      c.fillStyle = '#fcf8e4'
      c.fillRect(0, 0, 256, 256)
      c.translate(128, 128)
      c.fillStyle = '#354a52'
      for (let i = 0; i < 12; i++) {
        c.fillRect(-5, 96, 10, 27)
        c.rotate(PI / 6)
      }
      c.rotate(0.94)
      c.fillRect(-6, -84, 12, 95)
      c.rotate(-1.85)
      c.fillRect(-8, -61, 16, 78)
    }),
  })
  mast(-11, -19.44, 3.03, 0.078, '#447275')
  bar([-11, 3, -19.53], [-11, 3, -19.381], 0.527, '#34777a')
  flat(-11, 3, -19.37, 0.467, 0.467, white, clock, facing(0), disc)
  block(-11, -19.44, 0.18, 0.18, 3.54)
  box(-18, 1.18, -4.27, 2.57, 0.777, 0.13, '#b98962')
  flat(-18, 1.18, -4.193, 2.42, 0.635, white, board('さくら公園'), facing(0))
  for (const x of [-19, -17]) mast(x, -4.27, 1.53, 0.092, '#865234')
  block(-18, -4.27, 2.58, 0.216, 1.58)
  // A double swing, painted climbing steps and a steel slide.
  for (const x of [-21.63, -17.76]) {
    for (const s of [-1, 1]) bar([x, 0.02, -8.24 + s * 1.313], [x, 2.76, -8.24], 0.056, '#3b95a0')
    bar([x, 1.16, -8.96], [x, 1.16, -7.52], 0.045, yellow)
  }
  bar([-21.76, 2.72, -8.24], [-17.62, 2.72, -8.24], 0.072, '#ea6040')
  for (const x of [-20.55, -18.83]) {
    for (const s of [-1, 1]) mast(x + s * 0.323, -8.24, 2.72, 0.012, iron, 0.575)
    box(x, 0.57, -8.24, 0.756, 0.082, 0.354, yellow)
  }
  block(-19.7, -8.24, 4.04, 2.64, 2.76)
  for (const z of [-22.39, -21.54]) {
    bar([-12.83, 0.016, z], [-11.84, 2.32, z], 0.052, '#4182bd')
    mast(-11.13, z, 2.32, 0.054, '#4182bd')
    bar([-11.84, 2.32, z], [-11.13, 2.32, z], 0.051, yellow)
    bar([-11.13, 1.918, z], [-7.79, 0.221, z], 0.102, '#eb5b39')
  }
  for (let i = 0; i < 6; i++) {
    box(-12.7 + i * 0.128, 0.262 + i * 0.303, -21.97, 0.304, 0.053, 0.878, yellow)
  }
  box(-11.48, 1.766, -21.97, 0.81, 0.124, 0.934, '#df4a39')
  box(
    -9.46,
    0.981,
    -21.97,
    3.794,
    0.117,
    0.824,
    '#ccd6d9',
    true,
    new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -0.47),
  )
  block(-10.34, -21.97, 5.26, 1.02, 2.37)

  // A worn sandy clearing, with grass recovering along the boundary walls.
  const clearing = new MeshLambertMaterial({
    map: paint(1024, 1024, (c) => {
      const noise = randomSequence(9832)
      const field = c.createRadialGradient(505, 558, 84, 505, 558, 565)
      field.addColorStop(0, '#f6e4b9')
      field.addColorStop(0.48, '#ead49e')
      field.addColorStop(0.69, '#dacd8c')
      field.addColorStop(0.81, '#b1ca73')
      field.addColorStop(1, '#8bb956')
      c.fillStyle = field
      c.fillRect(0, 0, 1024, 1024)
      for (let i = 0; i < 34000; i++) {
        const x = noise() * 1024,
          y = noise() * 1024
        const edge = Math.hypot(x - 505, y - 558) > 368 + Math.sin(y * 0.07) * 18 + Math.cos(x * 0.031) * 22
        const s = i < 940 ? 8 + noise() * 36 : 1 + noise() * 2.6
        c.fillStyle = noise() < 0.5 ? (edge ? '#68803f1f' : '#84684412') : '#fffee71f'
        c.beginPath()
        c.ellipse(x, y, s, s * (0.09 + 0.33 * noise()), 0.28 * noise(), 0, PI * 2)
        c.fill()
      }
    }),
  })
  flat(45, 0.012, 45, 23, 23, '#ffffff', clearing)
  // Fence rails follow the seam spacing of the two back walls.
  const wood = fenceGrain()
  const timber = (x: number, z: number, length: number, side = false) => {
    const boards = Math.round(length / (side ? 0.346 : 0.885))
    const plank = length / boards
    const turn = side ? facing(PI / 2) : facing(0)
    const along = (
      t: number,
      h: number,
      d: number,
      w: number,
      height: number,
      depth: number,
      tint: string,
      material = plain,
    ) => {
      const pos = new Vector3(x + (side ? d : t), h, z + (side ? t : d))
      batch.add(cube, material, tint, new Matrix4().compose(pos, turn, new Vector3(w, height, depth)))
    }
    const offset = side && x > 45 ? -1 : 1
    const top = side ? 1.616 : 1.9
    for (let j = 0; j < boards; j++) {
      const t = (j + 0.5) * plank - length / 2,
        h = top - 0.1 - rng() * 0.019
      const tint = side ? ['#ac7b53', '#b98558', '#c7915a'][j % 3] : ['#e8d5a6', '#e5cca0', '#f1dcb0'][j % 3]
      along(t, h / 2 + 0.085, 0, plank - 0.009, h, 0.067, tint, wood)
      if (!side || j % 2 === 0)
        along(
          t - plank * 0.5,
          top / 2,
          0.048 * offset,
          side ? 0.075 : 0.037,
          top,
          0.066,
          side ? '#95623f' : '#b99c6a',
        )
    }
    if (side) {
      for (const h of [0.171, 0.664, 1.24, 1.51])
        along(0, h, -0.065 * offset, length, 0.068, 0.071, '#8c613e')
    }
    along(0, 0.092, 0, length, 0.184, 0.15, side ? '#866342' : '#afbbbd')
    along(0, top, 0, length, 0.068, 0.198, side ? '#b98c5b' : '#c19e65')
    along(0, top + 0.038, 0, length, 0.014, 0.193, side ? '#d7af79' : '#e5c089')
    block(x, z, side ? 0.22 : length, side ? length : 0.22, top + 0.05)
  }
  timber(39.73, 33.83, 11.84)
  for (const x of [33.81, 56.19]) {
    timber(x, 38.07, 8.43, true)
    timber(x, 52.1, 8.21, true)
  }
  for (let i = 0; i < 6; i++) {
    box(50.9, 0.156 + i * 0.308, 33.83, 10.59, 0.299, 0.17, i % 2 ? '#d8dbde' : '#d4dbdf')
    box(50.9, 0.301 + i * 0.308, 33.922, 10.59, 0.014, 0.014, '#ececec', false)
  }
  for (let j = 0; j < 5; j++) {
    const x = 45.62 + j * 2.64
    box(x, 0.93, 33.83, 0.104, 1.86, 0.245, '#8d99a8')
    box(x, 0.94, 33.96, 0.067, 1.85, 0.018, '#bbc2ce')
  }
  box(50.9, 1.879, 33.83, 10.59, 0.089, 0.26, '#9aa5b2')
  box(50.9, 1.93, 33.83, 10.59, 0.023, 0.263, '#cccdd5')
  block(50.9, 33.83, 10.59, 0.24, 1.94)

  tree(43.19, 36.18, 1.08, false, 0.012, 1.54)
  tree(34.41, 37.28, 1.16, false, 0.012)
  tree(55.47, 35.9, 0.79, false, 0.012, 0.87)
  const shrub = new IcosahedronGeometry(1, 1)
  const leaves = new MeshLambertMaterial({
    side: DoubleSide,
    alphaTest: 0.45,
    map: paint(192, 192, (c) => {
      const leaf = randomSequence(810)
      for (let i = 0; i < 240; i++) {
        const a = leaf() * PI * 2,
          r = leaf() ** 0.65 * 82
        c.fillStyle = ['#abcab1', '#dff9db', '#fffee6', '#d2e6bc'][i % 4]
        c.beginPath()
        c.ellipse(
          96 + r * Math.sin(a),
          96 + r * Math.cos(a),
          3 + leaf() * 5,
          7 + leaf() * 9,
          -a + leaf(),
          0,
          2 * PI,
        )
        c.fill()
      }
    }),
  })
  function bush(x: number, z: number, s: number) {
    const colour = ['#6ea64f', '#598b4a', '#7baa42', '#90b651'][Math.floor(rng() * 4)]
    batch.add(
      shrub,
      plain,
      colour,
      new Matrix4().compose(
        new Vector3(x, s * 0.39, z),
        facing(s),
        new Vector3(s * 0.84, s * 0.71, s * 0.76),
      ),
    )
    flat(x, 0.023, z, s * 3.42, s * 2.77, white, shade)
    for (let j = 0; j < 32; j++) {
      const a = 2.4 * j,
        h = 0.14 + 0.85 * (j / 31),
        r = 0.97 * Math.sqrt(1 - h * h)
      const turn = facing(a).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -h * 1.07))
      const tint = j < 12 ? '#549850' : j < 24 ? '#82bf5a' : '#a3cd65'
      flat(
        x + Math.sin(a) * s * r,
        (h + 0.19) * s,
        z + Math.cos(a) * r * s,
        1.06 * s,
        0.9 * s,
        tint,
        leaves,
        turn,
      )
    }
  }
  for (let i = 0; i < 48; i++) {
    const x = 34.42 + i * 0.438,
      z = 34.65 + rng() * 0.53
    if (x > 44 && x < 52.4) continue
    bush(x, z, 0.38 + rng() * 0.65)
  }
  for (const x of [34.61, 55.36])
    for (const z of [36.69, 38, 39.85, 41, 51.61, 52.6, 53.76]) {
      bush(x, z, 0.56 + rng() * 0.58)
      block(x, z, 1.22, 1.17, 1.28)
    }
  for (const [x, z, s] of [
    [38.29, 37.15, 0.62],
    [39.13, 36.66, 0.9],
    [39.9, 36.95, 1.05],
    [40.51, 37.29, 0.57],
  ]) {
    bush(x, z, s)
    block(x, z, s * 1.42, s * 1.32, s * 1.08)
  }
  block(39.01, 34.99, 10.06, 1.78, 0.98)
  block(54.31, 34.99, 3.49, 1.78, 0.98)
  for (let j = 0; j < 5; j++) bush(45.56 + j * 0.78, 34.86, 1.21 + rng() * 0.65)
  block(47.31, 34.92, 5.56, 2.56, 2.21)
  for (let i = 0; i < 1050; i++) {
    const x = 34.1 + rng() * 21.8,
      z = 34.15 + rng() * 21.71
    const d = Math.hypot(x - 45, z - 46.2)
    if (d < 7.75 + rng() * 0.92) continue
    const h = 0.079 + rng() * 0.178
    grass(x, 0.013, z, h)
    if (i % 8 === 0) {
      batch.add(
        blossom,
        plain,
        i % 3 ? '#fbd353' : '#f8eee3',
        new Matrix4().compose(
          new Vector3(x, 0.018 + h * 0.92, z),
          facing(i),
          new Vector3(0.042, 0.025, 0.042),
        ),
      )
    }
  }
  for (let j = 0; j < 278; j++) {
    const x = 35 + rng() * 20,
      z = 36 + rng() * 19
    const s = 0.009 + 0.045 * rng() ** 2
    batch.add(
      blossom,
      plain,
      ['#be905c', '#d6af75', '#dcc899', '#a28361'][j % 4],
      new Matrix4().compose(new Vector3(x, 0.013, z), facing(j), new Vector3(s, 0.52 * s, 0.73 * s)),
      false,
    )
    flat(x + 0.005, 0.021, z + 0.007, 0.19, 0.13, white, shade)
  }

  // The socket is wider than the barrel. Tilt the pipes so both ends bear weight,
  // and converge the two bottom axes slightly to keep all three in contact.
  const a = 0.297
  const { shell, concrete } = culvertModel(a)
  const pipePoint = (t: number, s: number, y: number) =>
    new Vector3(44.34 + t * Math.cos(a) - s * Math.sin(a), y, 38.33 + t * Math.sin(a) + s * Math.cos(a))
  for (const side of [-1, 0, 1]) {
    const socket = pipePoint(-2.21, side * 0.611, 0.625 + (side === 0 ? Math.sqrt(3) * 0.611 : 0))
    const tip = pipePoint(2.83, side * 0.545, 0.559 + (side === 0 ? Math.sqrt(3) * 0.545 : 0))
    const axis = new Quaternion().setFromUnitVectors(UP, tip.clone().sub(socket).normalize())
    const center = socket.clone().lerp(tip, 2.21 / 5.04)
    batch.add(shell, concrete, '#ffffff', new Matrix4().compose(center, axis, new Vector3(1, 1, 1)))
    if (side) {
      const tilt = facing(-a).multiply(groundFacing)
      for (let j = -3; j <= 3; j++) {
        const { x, z } = pipePoint(j * 0.79, side * 0.59, 0)
        flat(x, 0.024, z, 3.06, 1.36, white, shade, tilt)
      }
    }
  }
  const gloveX = 46.32,
    gloveZ = 40.45
  for (let j = 0; j < 196; j++) {
    const { x, z } = pipePoint(-3 + rng() * 5.88, 1.12 + rng() ** 1.8 * 0.54, 0)
    if (x > gloveX - 1.32 && z > gloveZ - 0.39) continue
    grass(x, 0.013, z, 0.073 + rng() * 0.124)
  }
  for (let j = -2; j <= 2; j++) {
    // Collision follows the oblique stack instead of fencing off its entire bounding box.
    const { x, z } = pipePoint(j * 1.097, 0, 0)
    block(x, z, 1.34, 2.54, 2.32)
  }
  // A leather mitt, a stitched ball and a wooden bat at the base of the stack.
  const leather = new SphereGeometry(1, 14, 8)
  leather.name = 'mitt'
  const pad = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: string,
    angle = 0,
    pitch = 0,
  ) => {
    batch.add(
      leather,
      plain,
      col,
      new Matrix4().compose(
        new Vector3(gloveX + x, y, gloveZ + z),
        new Quaternion().setFromEuler(new Euler(pitch, angle, 0, 'YXZ')),
        new Vector3(w, h, d),
      ),
    )
  }
  flat(gloveX, 0.029, gloveZ, 0.86, 0.68, white, shade)
  pad(0, 0.078, 0, 0.178, 0.065, 0.158, '#8b4024')
  pad(0, 0.106, 0.005, 0.146, 0.04, 0.133, '#cd783e')
  for (let j = 0; j < 4; j++) {
    const x = (j - 1.5) * 0.064
    pad(x, 0.152, -0.087, 0.043, 0.05, 0.117, '#8e4225', -x * 3, 0.49)
    pad(x, 0.169, -0.09, 0.035, 0.046, 0.11, '#e59747', -x * 3, 0.49)
    const tip: XYZ = [gloveX + x * 1.24, 0.228, gloveZ - 0.156]
    bar([tip[0] - 0.009, tip[1], tip[2] + 0.006], [tip[0] + 0.009, tip[1], tip[2] - 0.005], 0.005, '#72321e')
  }
  pad(-0.154, 0.125, 0.034, 0.047, 0.061, 0.129, '#af5929', 0.57, 0.45)
  pad(0.021, 0.102, 0.119, 0.117, 0.07, 0.047, '#e29047')
  pad(0.021, 0.114, 0.134, 0.09, 0.05, 0.039, '#552d22')
  const seam = new TorusGeometry(1, 0.086, 6, 24)
  batch.add(
    seam,
    plain,
    '#ffba64',
    new Matrix4().compose(
      new Vector3(gloveX + 0.021, 0.115, gloveZ + 0.156),
      new Quaternion(),
      new Vector3(0.08, 0.047, 0.048),
    ),
  )
  for (let j = 0; j < 4; j++)
    bar(
      [gloveX - 0.185, 0.16 + j * 0.014, gloveZ - 0.027 - j * 0.018],
      [gloveX - 0.086, 0.167 + j * 0.011, gloveZ - 0.059 - j * 0.022],
      0.007,
      '#91472a',
    )
  const ball = new SphereGeometry(0.053, 24, 16)
  ball.name = 'baseball'
  const baseball = new MeshLambertMaterial({
    map: paint(256, 128, (c) => {
      c.fillStyle = '#fff6db'
      c.fillRect(0, 0, 256, 128)
      c.strokeStyle = '#ad3728'
      c.lineWidth = 2.6
      const seam = (x: number) => 64 + Math.sin((PI * x) / 64) * 29
      c.beginPath()
      for (let x = 0; x <= 256; x++) {
        if (!x) c.moveTo(x, seam(x))
        else c.lineTo(x, seam(x))
      }
      c.stroke()
      for (let x = 0; x <= 256; x += 6) {
        c.beginPath()
        c.moveTo(x - 1, seam(x) - 5)
        c.lineTo(x + 1, seam(x) + 5)
        c.stroke()
      }
    }),
  })
  batch.add(ball, baseball, '#ffffff', new Matrix4().makeTranslation(gloveX, 0.192, gloveZ))
  const bat = new LatheGeometry(
    [
      [0.001, 0],
      [0.033, 0.003],
      [0.033, 0.018],
      [0.019, 0.029],
      [0.019, 0.33],
      [0.039, 0.568],
      [0.043, 0.806],
      [0.038, 0.832],
      [0.026, 0.841],
      [0.001, 0.847],
    ].map(([x, y]) => new Vector2(x, y)),
    16,
  )
  bat.name = 'bat'
  const start = new Vector3(gloveX - 0.31, 0.047, gloveZ + 0.196)
  const shaft = new Vector3(-0.813, 0.009, -0.242).normalize()
  batch.add(
    bat,
    plain,
    '#d59b58',
    new Matrix4().compose(start, new Quaternion().setFromUnitVectors(UP, shaft), new Vector3(1, 1, 1)),
  )
  for (const [t, d, r, color] of [
    [0.025, 0.222, 0.022, '#49515d'],
    [0.232, 0.029, 0.024, '#bf4826'],
    [0.704, 0.044, 0.044, '#ab592e'],
  ] as const)
    batch.add(
      pipe,
      plain,
      color,
      segment(start.clone().addScaledVector(shaft, t), start.clone().addScaledVector(shaft, t + d), r),
    )
  flat(start.x - 0.4, 0.023, start.z - 0.124, 1.43, 0.25, white, shade, facing(-0.288).multiply(groundFacing))
  // Low refuse box and broom beside the western opening.
  const binX = 34.43,
    binZ = 49.86
  const binSide = binX + 0.424
  block(binX, binZ, 0.92, 1.54, 1.04)
  flat(binX, 0.026, binZ, 2.12, 3.04, white, shade)
  for (const x of [binX - 0.337, binX + 0.337]) {
    for (const z of [binZ - 0.56, binZ + 0.56]) box(x, 0.081, z, 0.067, 0.143, 0.093, '#643a24')
  }
  box(binX, 0.48, binZ, 0.82, 0.739, 1.47, '#745139')
  for (let j = 0; j < 12; j++) {
    const z = binZ - 0.671 + j * 0.122
    const top = 0.854 + j * 0.013
    batch.add(
      cube,
      wood,
      j % 3 ? '#b0834f' : '#ae7947',
      new Matrix4().compose(
        new Vector3(binSide, top * 0.5 + 0.064, z),
        facing(PI / 2),
        new Vector3(0.118, top - 0.095, 0.053),
      ),
    )
  }
  for (const x of [binX - 0.436, binX + 0.436]) box(x, 0.165, binZ, 0.068, 0.073, 1.53, '#8c6037')
  const slope = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.106)
  for (let j = 0; j < 6; j++) {
    batch.add(
      cube,
      wood,
      '#ae8053',
      new Matrix4().compose(
        new Vector3(binX + 0.153 * (j - 2.5), 0.943, binZ),
        slope,
        new Vector3(0.149, 0.075, 1.608),
      ),
    )
  }
  box(binX, 0.84, binZ - 0.806, 0.97, 0.076, 0.054, '#805936')
  flat(binX, 0.505, binZ - 0.739, 0.443, 0.194, white, board('不燃', 180, 76), facing(PI))
  for (const x of [34.14, 34.61]) box(x, 0.057, 48.62, 0.078, 0.089, 0.519, '#745239')
  for (let j = 0; j < 6; j++) box(34.36, 0.107, 48.378 + j * 0.09, 0.722, 0.047, 0.084, '#b68549')
  const broomTop: XYZ = [33.97, 1.24, 48.72]
  bar([34.315, 0.389, 48.66], broomTop, 0.015, '#9f703d')
  for (let j = -5; j <= 5; j++) {
    bar(
      [34.362, 0.14, 48.66 + 0.03 * j],
      [34.315, 0.405, 48.66 + 0.012 * j],
      0.018,
      j % 2 ? '#e8bf7a' : '#b58544',
    )
  }
  for (const y of [0.313, 0.368]) bar([34.327, y, 48.585], [34.327, y, 48.74], 0.018, '#606450')
  block(34.36, 48.61, 0.742, 0.514, 1.22)
  batch.flush(root)
}
