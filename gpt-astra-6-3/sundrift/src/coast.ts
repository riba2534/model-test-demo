import {
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Scene,
  Texture,
  Vector3,
} from 'three'
import { BLOCK, ROAD, X, Z, rng, type BuildScene, type Obstacle } from './world'
import { coastTextures } from './coastTextures'
import { hardware } from './coastHardware'
import {
  Shapes,
  bench,
  bollard,
  broadleaf,
  cabana,
  grass,
  heads,
  lamp,
  lensY,
  palm,
  signal,
  tower,
} from './coastShapes'
import { lightAt, type Light } from './traffic'

const pavement = 0.12
const sandHeight = (x: number) => 0.11 - ((x - 15) * 0.37) / 26

// Five continuous surfaces, with a shared street texture rotated onto each axis.
// No coplanar overlays: junctions, marked lengths and raised curbs tile exactly.
export function roadSurfaces() {
  const road = new Shapes(),
    junction = new Shapes(),
    slabs = new Shapes(),
    sand = new Shapes(),
    trim = new Shapes()
  const left = X[0] - ROAD,
    right = X[X.length - 1] + ROAD
  const north = Z[0] - ROAD,
    south = Z[Z.length - 1] + ROAD
  for (const x of X)
    for (const z of Z) {
      const l = x - ROAD,
        r = x + ROAD,
        n = z - ROAD,
        s = z + ROAD
      const x1 = l + BLOCK,
        z1 = n + BLOCK
      junction.quad([l, 0, n], [r, 0, n], [r, 0, s], [l, 0, s], 0xffffff, [0, 0, 1024, 1024])
      if (s < south) road.quad([l, 0, s], [r, 0, s], [r, 0, z1], [l, 0, z1], 0xffffff, [0, 0, 1024, 1024])
      if (r < right) road.quad([x1, 0, n], [x1, 0, s], [r, 0, s], [r, 0, n], 0xffffff, [0, 0, 1024, 1024])
      if (r < right && s < south) sidewalk(r, s, x1, z1)
    }
  function sidewalk(l: number, n: number, r: number, s: number, coast = false) {
    // Mitre the curb corners so adjoining stone bands never overlap.
    const width = 0.245
    function edge(x: number, z: number, dx: number, dz: number) {
      const length = Math.hypot(dx, dz)
      const at = (inset: number, y: number, end: boolean): [number, number, number] => {
        const u = end ? 1 - inset / length : inset / length
        return [x + dx * u - (dz * inset) / length, y, z + dz * u + (dx * inset) / length]
      }
      const profile = [
        [0, 0, 0],
        [0, 0.093, 270],
        [0.028, pavement, 378],
        [width, pavement, 1024],
      ]
      for (let i = 1; i < profile.length; i++) {
        const [a, ay, v] = profile[i - 1],
          [b, by, w] = profile[i]
        trim.quad(at(a, ay, false), at(a, ay, true), at(b, by, true), at(b, by, false), 0xffffff, [
          0,
          v,
          length * 128,
          w,
        ])
      }
    }
    edge(l, n, r - l, 0)
    edge(r, n, 0, s - n)
    edge(r, s, l - r, 0)
    edge(l, s, 0, n - s)
    const y = pavement,
      a = l + width,
      b = r - width,
      u = n + width,
      v = s - width
    slabs.quad(
      [a, y, u],
      [b, y, u],
      [b, y, v],
      [a, y, v],
      0xffffff,
      coast ? [(a - right) * 128, u * 64, (b - right) * 128, v * 64] : [a * 64, u * 64, b * 64, v * 64]
    )
  }
  sidewalk(-960, -700, left, 700)
  sidewalk(left, -700, right, north)
  sidewalk(left, south, right, 700)
  const ordinary = slabs.index.length
  sidewalk(right, -700, 15, 700, true)
  const sidewalkMesh = slabs.geometry()
  sidewalkMesh.addGroup(0, ordinary, 0)
  sidewalkMesh.addGroup(ordinary, slabs.index.length - ordinary, 1)
  for (const [a, b, dry, wet] of [
    [15, 36, 0xffffff, 0xffffff],
    [36, 39, 0xffffff, 0xebdeb8],
    [39, 45, 0xebdeb8, 0xa48e72],
  ]) {
    const index = sand.pos.length / 3
    for (const [x, z] of [
      [a, -700],
      [b, -700],
      [b, 700],
      [a, 700],
    ]) {
      sand.vertex([x, sandHeight(x), z], x === a ? dry : wet, 85 * x + 24 * z, 85 * z - 24 * x)
    }
    sand.index.push(index, index + 1, index + 2, index, index + 2, index + 3)
  }
  return {
    road: road.geometry(),
    junction: junction.geometry(),
    sidewalk: sidewalkMesh,
    sand: sand.geometry(),
    curb: trim.geometry(),
  }
}

type Prop =
  | 'palm'
  | 'tree'
  | 'signal'
  | 'avenue'
  | 'lamp'
  | 'tower'
  | 'cabana'
  | 'parasol'
  | 'grass'
  | 'bench'
  | 'bollard'
type Placement = { prop: Prop; x: number; y: number; z: number; yaw: number; scale: number }
export function coastLayout() {
  const random = rng(9514)
  const placements: Placement[] = [],
    obstacles: Obstacle[] = []
  function at(prop: Prop, x: number, z: number, yaw = 0, scale = 1, hx = 0, hz = hx) {
    const y = x > 15 ? sandHeight(x) : pavement
    placements.push({ prop, x, y, z, yaw, scale })
    if (hx > 0) {
      const height = prop === 'bench' ? 1.16 : prop === 'bollard' ? 0.91 : undefined
      obstacles.push({ x, z, hx, hz, height })
    }
  }
  function plant(x: number, z: number, coastal: boolean) {
    const type = coastal || random() < 0.45 ? 'palm' : 'tree'
    const scale = 0.75 + random() * 0.42
    at(type, x, z, random() * 2 * Math.PI, scale, 0.22 * scale)
  }
  const half = Math.PI / 2
  for (const x of X)
    for (const z of Z) {
      const coast = x === 0
      if (z !== Z[Z.length - 1]) at(coast ? 'avenue' : 'signal', x + 8.86, z - 8.86, 0, 1, 0.14)
      if (z !== Z[0]) at(coast ? 'avenue' : 'signal', x - 8.86, z + 8.86, Math.PI, 1, 0.14)
      if (!coast) at('signal', x - 8.86, z - 8.86, half, 1, 0.14)
      if (x !== X[0]) at('signal', x + 8.86, z + 8.86, -half, 1, 0.14)
      for (const s of [-1, 1]) {
        if (z < Z[Z.length - 1]) {
          const pole = x + 8.95 * s
          at('lamp', pole, z + (s > 0 ? 35 : 74), s > 0 ? 0 : Math.PI, 1, 0.15)
          if (coast) {
            const offsets = s > 0 ? [17.5, 46, 57, 87] : [22, 42, 61, 90]
            for (const off of offsets) plant(x + s * 9.56, z + off + random() * 3 - 1.5, true)
          } else {
            for (const off of [20, 54, 91]) plant(x + s * 9.48, z + off + random() * 5 - 2.5, false)
          }
        }
        if (x < 0) {
          at('lamp', x + (s > 0 ? 39 : 74), z + 8.95 * s, -s * half, 1, 0.15)
          for (const off of [21, 55, 91]) plant(x + off + random() * 5 - 2.5, z + s * 9.48, x === -BLOCK)
        }
      }
    }
  for (let j = -5; j < 5; j++) {
    const start = j * BLOCK
    at('tower', 26, start + 24, -half, 1, 2, 2.05)
    // The lifeguard stairs point inland.
    obstacles.push({ x: 22.9, z: start + 24, hx: 1.1, hz: 0.7 })
    for (let i = 0; i < 16; i++) {
      const z = start + 7 * i
      if (i !== 0 && i !== 8) at('bollard', 14.58, z, 0, 1, 0.075)
      if (i % 4 === 1) at('bench', 13.4, z, half, 1, 0.32, 1.01)
      if (i % 4 === 2) plant(18, z + 5 + random() * 2, true)
      for (let k = 0; k < 3; k++)
        at('grass', 15.52 + random() * 2.5, z + random() * 5, random() * Math.PI, 0.6 + random() * 0.8)
    }
    for (let i = 0; i < 4; i++) {
      const z = start + i * 24 + random() * 7
      if (i !== 1)
        at('cabana', 26 + random() * 5, z, half + random() * 0.7 - 0.35, 0.77 + random() * 0.25, 0.24)
      if (i !== 2)
        at('parasol', 22 + random(), z - 7, half + random() * 0.9 - 0.45, 0.82 + random() * 0.27, 0.24)
    }
  }
  return { placements, obstacles }
}

function ground(scene: Scene, texture: ReturnType<typeof coastTextures>) {
  const surfaces = roadSurfaces()
  function add(g: BufferGeometry, map: Texture | Texture[], strength: number) {
    // A second UV channel ties the close-up grain to world metres, not to
    // the dimensions or direction of the underlying painted road segment.
    const p = g.getAttribute('position'),
      uv = []
    for (let i = 0; i < p.count; i++) uv.push(p.getX(i) * 0.47, -p.getZ(i) * 0.47)
    g.setAttribute('uv1', new Float32BufferAttribute(uv, 2))
    const material = (map: Texture) => {
      const m = new MeshLambertMaterial({ map, vertexColors: true, side: DoubleSide })
      if (strength) {
        m.normalMap = texture.grain
        m.normalScale.setScalar(strength)
        m.aoMap = texture.shade
        m.aoMapIntensity = strength
        m.color.multiplyScalar(1 + 0.08 * strength)
      }
      return m
    }
    const mat = Array.isArray(map) ? map.map(material) : material(map)
    const mesh = new Mesh(g, mat)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  add(surfaces.road, texture.road, 0.91)
  add(surfaces.junction, texture.junction, 0.91)
  add(surfaces.sidewalk, [texture.sidewalk, texture.promenade], 0.46)
  add(surfaces.curb, texture.curb, 0)
  add(surfaces.sand, texture.sand, 0.58)
}

function contactShadows(scene: Scene, placements: Placement[]) {
  const g = new Shapes()
  const alpha: number[] = []
  for (const { prop, x, y, z, scale } of placements) {
    if (prop === 'grass' || prop === 'bollard') continue
    const r =
      scale *
      (prop === 'tower'
        ? 3.5
        : prop === 'cabana' || prop === 'parasol'
          ? 1.9
          : prop === 'palm' || prop === 'tree'
            ? 1.18
            : 0.69)
    const center = g.vertex([x, y + 0.003, z], 0x100e1b)
    alpha.push(0.53)
    for (let i = 0; i < 9; i++) {
      const a = (2 * Math.PI * i) / 9
      const tx = x + r * Math.cos(a)
      g.vertex([tx, x > 15 ? sandHeight(tx) + 0.003 : y + 0.003, z + r * Math.sin(a)], 0x100e1b)
      g.index.push(center, center + i + 1, center + ((i + 1) % 9) + 1)
      alpha.push(0)
    }
  }
  const geometry = g.geometry()
  const rgba = alpha.flatMap((a, i) => [g.colors[i * 3], g.colors[i * 3 + 1], g.colors[i * 3 + 2], a])
  geometry.setAttribute('color', new Float32BufferAttribute(rgba, 4))
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  material.forceSinglePass = true
  scene.add(new Mesh(geometry, material))
}

// Put the lit lenses in one draw call. Only upload the transforms and
// colours when a signal changes phase. Signs and metalwork stay static.
export function signalLights(scene: Scene, placements: Placement[]) {
  const lights = placements.filter((p) => p.prop === 'signal' || p.prop === 'avenue')
  const mesh = new InstancedMesh(
    new CircleGeometry(0.139, 12),
    new MeshBasicMaterial(),
    lights.length * heads.length
  )
  const lenses = {
    red: { row: 0, color: new Color(0xff310a) },
    amber: { row: 1, color: new Color(0xffb800) },
    green: { row: 2, color: new Color(0x08ff95) },
  }
  const current: Light[] = []
  const matrix = new Matrix4()
  scene.add(mesh)
  const update = (t: number) => {
    let changed = false
    for (let i = 0; i < lights.length; i++) {
      const p = lights[i]
      const x = Math.round(p.x / BLOCK) * BLOCK,
        z = Math.round(p.z / BLOCK) * BLOCK
      const phase = lightAt(x, z, t, Math.abs(p.yaw) !== Math.PI / 2)
      if (current[i] === phase) continue
      current[i] = phase
      changed = true
      const { row, color } = lenses[phase]
      matrix.makeRotationY(p.yaw)
      const sn = Math.sin(p.yaw),
        cs = Math.cos(p.yaw)
      for (let j = 0; j < heads.length; j++) {
        const index = i * heads.length + j
        matrix.setPosition(p.x + cs * heads[j] + sn * 0.224, p.y + lensY(row), p.z - sn * heads[j] + cs * 0.224)
        mesh.setMatrixAt(index, matrix)
        mesh.setColorAt(index, color)
      }
    }
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }
  update(0)
  return update
}

export const buildCoast: BuildScene = (scene) => {
  const texture = coastTextures()
  ground(scene, texture)
  const { placements, obstacles } = coastLayout()
  scene.add(hardware(placements))
  contactShadows(scene, placements)
  const high: Record<Prop, BufferGeometry> = {
    palm: palm(true),
    tree: broadleaf(),
    lamp: lamp(),
    signal: signal(null, false),
    avenue: signal(null, true),
    tower: tower(),
    cabana: cabana(),
    parasol: cabana(0x169db9),
    grass: grass(),
    bench: bench(),
    bollard: bollard(),
  }
  const farPalm = palm(false)
  const mat = new MeshLambertMaterial({
    map: texture.atlas,
    vertexColors: true,
    alphaTest: 0.13,
    alphaToCoverage: true,
    side: DoubleSide,
  })
  // Instancing per city sector keeps culling local. Distant trunks and leaves
  // have a much lower triangle budget. All placements share the same atlas.
  const sector = 160
  const chunks = new Map<string, { x: number; z: number; models: Map<Prop, Matrix4[]> }>()
  for (const { prop, x, y, z, yaw, scale } of placements) {
    const cx = Math.round(x / sector) * sector,
      cz = Math.round(z / sector) * sector,
      key = cx + ',' + cz
    if (!chunks.has(key)) chunks.set(key, { x: cx, z: cz, models: new Map() })
    const models = chunks.get(key)!.models
    if (!models.has(prop)) models.set(prop, [])
    models.get(prop)!.push(
      new Matrix4()
        .makeRotationY(yaw)
        .scale(new Vector3(scale, scale, scale))
        .setPosition(x - cx, y, z - cz)
    )
  }
  for (const { x, z, models } of chunks.values()) {
    const lod = new LOD(),
      close = new Group(),
      far = new Group()
    lod.position.set(x, 0, z)
    for (const [prop, matrices] of models) {
      function instances(group: Group, geometry: BufferGeometry, casts: boolean) {
        const mesh = new InstancedMesh(geometry, mat, matrices.length)
        for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i])
        mesh.castShadow = casts
        mesh.receiveShadow = casts
        group.add(mesh)
      }
      instances(close, high[prop], true)
      if (prop === 'palm') instances(far, farPalm, false)
      else if (!['grass', 'bench', 'bollard', 'cabana', 'parasol'].includes(prop))
        instances(far, high[prop], false)
    }
    lod.addLevel(close, 0)
    lod.addLevel(far, 211, 0.05)
    lod.addLevel(new Group(), 440, 0.04)
    scene.add(lod)
  }
  return { obstacles, update: signalLights(scene, placements) }
}
