import * as T from 'three'

import { fabric } from './peopleFabric'
import { paintSphere } from './peopleHands'

// Cross sections of each garment. The UV seam runs down the left side.
// The additional rings wrap the fabric loosely around knees and elbows.
type Section = [y: number, radiusX: number, radiusZ: number, z?: number, shade?: number]
function form(rings: Section[], sides = 12, creases = 0) {
  const geo = new T.BufferGeometry()
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    uv: number[] = []
  const last = rings.length - 1,
    min = rings[0][0],
    span = rings[last][0] - min
  const stride = sides + 1
  for (const [j, [y, w, d, z = 0, shade = 1]] of rings.entries()) {
    for (let i = 0; i <= sides; i++) {
      const u = i / sides,
        v = (y - min) / span
      const a = (u - 0.25) * 2 * Math.PI
      const wave = Math.sin(a * 3 - v * 9) + 0.58 * Math.cos(a * 5 + v * 14) + 0.24 * Math.sin(a * 8)
      const k = Math.sin(v * Math.PI) * creases
      const fold = Math.sin(v * 31 + a * 2) * wave * k
      pos.push((w + 0.0033 * fold) * Math.sin(a), y + 0.008 * k * wave, (d + 0.004 * fold) * Math.cos(a) + z)
      const tint = shade * (1 + 0.081 * fold)
      colors.push(tint, tint, tint)
      uv.push(u, v)
      if (j && i < sides) {
        const n = (j - 1) * stride + i
        indices.push(n, n + 1, n + 1 + stride, n + 1 + stride, n + stride, n)
      }
    }
  }
  const top = last * stride
  for (let i = 1; i < sides - 1; i++) indices.push(0, i + 1, i, top, top + i, top + i + 1)
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const n = geo.getAttribute('normal')
  const vector = new T.Vector3()
  for (let j = 0; j <= last; j++) {
    const a = j * stride,
      b = a + sides
    vector.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize()
    n.setXYZ(a, vector.x, vector.y, vector.z)
    n.setXYZ(b, vector.x, vector.y, vector.z)
  }
  return geo
}

export function peopleShapes() {
  const cloth = new T.MeshLambertMaterial({ vertexColors: true })
  const solid = new T.MeshLambertMaterial()
  const lens = new T.SphereGeometry(1, 20, 10)
  const color = new T.Color()
  const sky = new T.Color(0x98deee),
    water = new T.Color(0x1d3c54)
  const p = lens.getAttribute('position'),
    tint: number[] = []
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i)
    color.copy(water).lerp(sky, Math.max(0, h) * 0.71)
    if (h < 0.1) color.multiplyScalar(0.37)
    tint.push(color.r, color.g, color.b)
  }
  lens.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  const glass = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.14,
    metalness: 0.52,
    envMapIntensity: 1.17,
  })
  const shapes = {
    paintBall: paintSphere(),
    lens,
    beard: form(
      [
        [-0.003, 0.034, 0.034, -0.064, 0.56],
        [0.002, 0.047, 0.052, -0.053],
        [0.014, 0.061, 0.064, -0.042],
        [0.03, 0.072, 0.076, -0.027],
        [0.056, 0.078, 0.083, -0.014],
        [0.094, 0.079, 0.064, 0.003],
      ],
      18
    ),
    cuff: form(
      [
        [-0.018, 0.04, 0.049, 0, 0.66],
        [-0.013, 0.045, 0.05],
        [0.012, 0.045, 0.05],
        [0.018, 0.043, 0.049],
      ],
      12
    ),
    distantShirt: form(
      [
        [-0.015, 0.184, 0.122],
        [0.16, 0.165, 0.118],
        [0.42, 0.265, 0.14],
        [0.498, 0.18, 0.09],
      ],
      8
    ),
    distantLimb: form(
      [
        [-0.85, 0.052, 0.055],
        [-0.46, 0.066, 0.071, -0.034],
        [-0.21, 0.085, 0.097],
        [0.056, 0.096, 0.111],
      ],
      7
    ),
    torso: form(
      [
        [0.017, 0.184, 0.135, 0, 0.61],
        [0.034, 0.185, 0.134],
        [0.047, 0.18, 0.131, 0, 0.84],
        [0.054, 0.187, 0.134],
        [0.069, 0.183, 0.129],
        [0.087, 0.18, 0.127],
        [0.104, 0.177, 0.119],
        [0.128, 0.173, 0.119, 0, 0.92],
        [0.169, 0.17, 0.116],
        [0.22, 0.174, 0.121, -0.003],
        [0.258, 0.188, 0.133, -0.006],
        [0.328, 0.198, 0.136, -0.008],
        [0.399, 0.209, 0.131, -0.006],
        [0.456, 0.223, 0.109],
        [0.491, 0.18, 0.092],
        [0.515, 0.112, 0.081, -0.01, 0.8],
        [0.52, 0.078, 0.073, -0.015, 0.62],
      ],
      20,
      0.6
    ),
    windbreaker: form(
      [
        [0.023, 0.188, 0.139],
        [0.055, 0.19, 0.135],
        [0.07, 0.193, 0.142],
        [0.084, 0.185, 0.133, 0, 0.75],
        [0.094, 0.186, 0.134],
        [0.106, 0.184, 0.135],
        [0.123, 0.18, 0.128],
        [0.14, 0.183, 0.125],
        [0.178, 0.175, 0.125],
        [0.21, 0.178, 0.124, -0.003],
        [0.241, 0.185, 0.13, -0.004],
        [0.273, 0.19, 0.135, -0.006],
        [0.311, 0.2, 0.136, -0.006],
        [0.348, 0.203, 0.135, -0.007],
        [0.393, 0.209, 0.131, -0.006],
        [0.459, 0.223, 0.109],
        [0.491, 0.18, 0.092],
        [0.516, 0.112, 0.081, -0.01, 0.8],
      ],
      28,
      0.91
    ),
    racingSleeve: form(
      [
        [-1.071, 0.065, 0.063],
        [-1.041, 0.064, 0.063],
        [-0.984, 0.063, 0.066],
        [-0.952, 0.058, 0.06],
        [-0.91, 0.066, 0.071],
        [-0.877, 0.062, 0.071],
        [-0.83, 0.065, 0.075],
        [-0.77, 0.068, 0.077],
        [-0.72, 0.071, 0.077],
        [-0.642, 0.069, 0.08],
        [-0.49, 0.078, 0.085],
        [-0.355, 0.083, 0.088],
        [-0.24, 0.084, 0.09],
        [-0.135, 0.083, 0.092],
        [0.043, 0.078, 0.083],
        [0.151, 0.061, 0.058],
        [0.209, 0.026, 0.031],
      ],
      18,
      0.85
    ),
    thigh: form(
      [
        [-1.075, 0.051, 0.056, 0, 0.8],
        [-0.99, 0.064, 0.072],
        [-0.91, 0.068, 0.079, -0.003],
        [-0.85, 0.059, 0.071, 0.005, 0.71],
        [-0.76, 0.071, 0.079],
        [-0.35, 0.089, 0.103],
        [-0.12, 0.094, 0.111],
        [-0.018, 0.085, 0.107, 0.009, 0.86],
        [0.07, 0.068, 0.078, 0.012, 0.65],
      ],
      14,
      0.78
    ),
    waist: form([
      [-0.121, 0.08, 0.07, 0.004, 0.53],
      [-0.096, 0.138, 0.104, 0.012, 0.89],
      [-0.048, 0.17, 0.122, 0.01],
      [-0.012, 0.178, 0.127, 0.004],
      [0.035, 0.17, 0.119],
      [0.067, 0.146, 0.094],
    ]),
    hem: form(
      [
        [-0.002, 0.181, 0.134],
        [0.039, 0.184, 0.133],
        [0.048, 0.18, 0.13],
      ],
      14
    ),
    calf: form(
      [
        [-1.03, 0.054, 0.052],
        [-0.96, 0.06, 0.06],
        [-0.93, 0.053, 0.053, 0, 0.48],
        [-0.88, 0.056, 0.062],
        [-0.78, 0.051, 0.055],
        [-0.43, 0.065, 0.075, 0.014],
        [-0.2, 0.069, 0.079, 0.012],
        [-0.11, 0.06, 0.064, 0, 0.75],
        [0.01, 0.067, 0.071],
        [0.078, 0.048, 0.056],
      ],
      14,
      0.84
    ),
    arm: form([
      [-1.07, 0.044, 0.048],
      [-1, 0.053, 0.058],
      [-0.7, 0.065, 0.066],
      [-0.44, 0.07, 0.079],
      [-0.15, 0.073, 0.082],
      [0.004, 0.07, 0.07],
      [0.12, 0.055, 0.055],
      [0.19, 0.025, 0.03],
    ]),
    sleeve: form([
      [-0.73, 0.069, 0.073, 0, 0.6],
      [-0.7, 0.073, 0.076],
      [-0.66, 0.073, 0.076],
      [-0.62, 0.069, 0.072, 0, 0.73],
      [-0.53, 0.075, 0.079],
      [-0.18, 0.082, 0.089],
      [0.04, 0.073, 0.076],
      [0.16, 0.054, 0.051],
      [0.22, 0.029, 0.032],
    ]),
    forearm: form([
      [-1.02, 0.034, 0.035],
      [-0.89, 0.036, 0.038],
      [-0.71, 0.039, 0.042],
      [-0.35, 0.052, 0.055],
      [-0.18, 0.053, 0.056],
      [-0.06, 0.05, 0.051],
      [0.06, 0.044, 0.05],
      [0.14, 0.028, 0.034],
    ]),
    hand: form(
      [
        [-0.091, 0.012, 0.023, -0.006],
        [-0.068, 0.026, 0.033, -0.007],
        [-0.035, 0.032, 0.042, -0.002],
        [0.007, 0.029, 0.046],
        [0.055, 0.029, 0.034],
      ],
      8
    ),
    face: form(
      [
        [0, 0.031, 0.044, -0.054, 0.72],
        [0.013, 0.054, 0.059, -0.042, 0.84],
        [0.05, 0.074, 0.084, -0.018],
        [0.09, 0.084, 0.098, -0.008],
        [0.113, 0.086, 0.101, -0.001],
        [0.134, 0.086, 0.108],
        [0.18, 0.086, 0.102, 0, 0.87],
        [0.217, 0.074, 0.076, 0.006, 0.7],
        [0.236, 0.053, 0.054, 0.007, 0.54],
      ],
      24
    ),
    hair: form(
      [
        [0.066, 0.049, 0.033, 0.067],
        [0.081, 0.067, 0.05, 0.056],
        [0.098, 0.078, 0.074, 0.036],
        [0.154, 0.09, 0.097, 0.013],
        [0.186, 0.094, 0.108, 0],
        [0.219, 0.086, 0.102, 0.004],
        [0.249, 0.057, 0.072, 0],
        [0.258, 0.03, 0.049, -0.012],
      ],
      20
    ),
    cap: form(
      [
        [0.17, 0.098, 0.115, 0, 0.56],
        [0.177, 0.099, 0.117],
        [0.187, 0.099, 0.116],
        [0.218, 0.094, 0.109],
        [0.244, 0.081, 0.094],
        [0.268, 0.041, 0.047],
        [0.271, 0.018, 0.023],
      ],
      22
    ),
    shoe: form(
      [
        [0, 0.058, 0.136, -0.049, 0.68],
        [0.014, 0.066, 0.142, -0.049],
        [0.035, 0.067, 0.143, -0.049],
        [0.061, 0.066, 0.137, -0.045],
        [0.072, 0.063, 0.121, -0.032],
        [0.102, 0.059, 0.094, -0.007],
        [0.138, 0.052, 0.067, 0.013],
      ],
      16
    ),
    jacket: form(
      [
        [0.335, 0.198, 0.141, -0.008, 0.86],
        [0.358, 0.202, 0.14, -0.008],
        [0.405, 0.217, 0.134, -0.006],
        [0.472, 0.225, 0.115],
        [0.508, 0.129, 0.086, -0.007],
        [0.536, 0.089, 0.084, -0.014],
      ],
      14
    ),
    hood: form(
      [
        [0.371, 0.047, 0.03, 0.139, 0.6],
        [0.39, 0.087, 0.042, 0.135],
        [0.436, 0.137, 0.055, 0.115],
        [0.471, 0.144, 0.062, 0.095, 0.83],
        [0.495, 0.132, 0.081, 0.063, 0.69],
        [0.531, 0.118, 0.09, 0.033],
        [0.542, 0.104, 0.079, 0.031, 0.42],
      ],
      14
    ),
    oval: new T.SphereGeometry(1, 9, 6),
    box: new T.BoxGeometry(1, 1, 1),
  }
  const meshes = {} as Record<keyof typeof shapes, T.InstancedMesh>
  for (const key of Object.keys(shapes) as (keyof typeof shapes)[]) {
    const geo = shapes[key]
    const capacity = key === 'oval' || key === 'box' ? 2048 : 256
    const mapped = [
      'torso',
      'windbreaker',
      'racingSleeve',
      'shoe',
      'cap',
      'hair',
      'face',
      'thigh',
      'calf',
      'hood',
      'sleeve',
    ].includes(key)
    const material = mapped
      ? new T.MeshStandardMaterial({
          vertexColors: true,
          map: fabric(key as Parameters<typeof fabric>[0]),
          roughness: key === 'windbreaker' ? 0.69 : 0.89,
          envMapIntensity: 0.29,
        })
      : geo.getAttribute('color')
        ? cloth
        : solid
    const m = new T.InstancedMesh(geo, key === 'lens' ? glass : material, capacity)
    m.name = 'crowd.' + key
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    meshes[key] = m
  }
  return meshes
}

export function footShadows() {
  const data = new Uint8Array(32 * 32 * 4)
  for (let i = 0; i < 1024; i++) {
    const r2 = (((i % 32) - 15.5) ** 2 + (Math.floor(i / 32) - 15.5) ** 2) / 256
    data.set([255, 255, 255, Math.round(188 * Math.max(0, 1 - r2) ** 2)], 4 * i)
  }
  const map = new T.DataTexture(data, 32, 32)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const plane = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    color: 0x120d20,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const mesh = new T.InstancedMesh(plane, material, 512)
  mesh.name = 'crowd.shadow'
  mesh.frustumCulled = false
  return mesh
}
