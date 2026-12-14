import * as T from 'three'
import { moorings, waterY } from './bay'
import { Shapes } from './coastShapes'
import type { Point } from './world'

type P = [number, number, number]
const canvas = 0xfbf3dd,
  white = 0xfffdf6,
  hull = 0xe4ebef,
  rail = 0xb4bfc4,
  teak = 0xa46a42,
  navy = 0x193446
export const yachtHeading = 0.36

// Sections run bow to stern. The keel continues below the trough of the waves;
// the topsides flare out and back into a narrow mahogany gunwale.
const frames = [
  [-5.8, 0.035, 1.36],
  [-5.45, 0.43, 1.28],
  [-4.7, 0.84, 1.18],
  [-3.6, 1.26, 1.08],
  [-2.2, 1.56, 0.99],
  [-0.4, 1.75, 0.94],
  [1.6, 1.7, 0.93],
  [3.1, 1.55, 0.97],
  [4.72, 1.39, 1.02],
  [5.56, 1.27, 1.04],
]
function deck(g: Shapes, accent: number) {
  for (const side of [-1, 1]) {
    const section = ([z, w, y]: number[]): P[] => [
      [0, -0.91, z * 0.86],
      [side * w * 0.59, -0.57, z * 0.901],
      [side * w * 0.889, 0.077, z * 0.965],
      [side * w * 0.91, 0.186, z * 0.974],
      [side * w * 0.98, y - 0.145, z * 0.994],
      [side * w, y - 0.06, z],
      [side * w, y, z],
      [side * w * 0.94, y + 0.012, z],
      [0, y + 0.012, z],
    ]
    const colors = [navy, 0x356579, accent, hull, navy, white, teak, 0xd6a272]
    const first = section(frames[0]),
      last = section(frames[frames.length - 1])
    let prev = first
    for (let i = 1; i < frames.length; i++) {
      const current = section(frames[i])
      for (let j = 0; j < colors.length; j++)
        g.quad(prev[j], prev[j + 1], current[j + 1], current[j], colors[j])
      const a = prev[7],
        b = current[7]
      const upper = (p: P): P => [p[0], p[1] + 0.49, p[2]]
      g.tube(a, upper(a), 0.021, 0.019, rail, 5)
      g.tube(upper(a), upper(b), 0.019, 0.019, white, 4)
      if (i === frames.length - 1) g.tube(b, upper(b), 0.021, 0.021, rail, 5)
      prev = current
    }
    for (const end of [first, last])
      for (let i = 0; i < end.length - 2; i++) g.tri(end[i], end[i + 1], end[end.length - 1], hull)
    for (let i = 0; i < 3; i++) {
      const z = -1.65 + i * 1.28
      const x = (1.57 + 0.084 * Math.sin(i)) * side
      g.tube([x, 0.68, z], [x + 0.065 * side, 0.68, z], 0.147, 0.147, rail, 10)
      g.box(x + 0.073 * side, 0.68, z, 0.041, 0.193, 0.235, navy)
    }
    // Deck cleats, hanging fenders and the two bench seats.
    for (const z of [-1.73, 1.24]) {
      g.tube([side * 1.55, 1.384, z], [side * 1.791, 0.925, z], 0.018, 0.018, teak, 4)
      g.tube([side * 1.791, 0.969, z], [side * 1.791, 0.803, z], 0.052, 0.127, navy, 7)
      g.pole(side * 1.791, 0.357, z, 0.456, 0.127, white, 7)
      g.tube([side * 1.791, 0.357, z], [side * 1.792, 0.267, z], 0.13, 0.048, navy, 7)
    }
    g.box(side * 1.02, 1.12, 3.8, 0.51, 0.32, 2.65, hull)
    g.box(side * 1.02, 1.31, 3.8, 0.49, 0.09, 2.55, canvas)
    g.box(side * 0.817, 1.107, 5.25, 0.23, 0.08, 0.16, rail)
  }
  // Faceted cabin with wraparound smoked glass.
  g.box(0, 1.19, 0.08, 2.37, 0.48, 4.43, hull)
  g.box(0, 1.552, 0.16, 2.264, 0.292, 4.068, navy)
  g.box(0, 1.731, 0.16, 2.326, 0.107, 4.18, white)
  g.box(0, 1.8, 1.17, 0.836, 0.064, 1.01, rail)
  g.box(0, 1.844, 1.17, 0.722, 0.032, 0.9, 0x386579)
  for (const s of [-1, 1])
    for (let j = 0; j < 3; j++) g.box(s * 1.14, 1.538, j * 1.32 - 1.06, 0.033, 0.315, 0.073, rail)
  g.box(0, 1.326, 2.304, 0.775, 0.698, 0.064, teak)
  g.box(0, 1.398, 2.342, 0.666, 0.426, 0.042, navy)
  g.box(0, 1.36, 4.44, 0.39, 0.698, 0.387, hull)
  g.tube([0, 1.603, 4.64], [0, 1.681, 4.865], 0.07, 0.054, rail, 7)
  for (let i = 0; i < 12; i++) {
    const p = (a: number): P => [Math.sin(a) * 0.358, 1.681 + 0.358 * Math.cos(a), 4.865]
    const a = (i * Math.PI) / 6
    g.tube(p(a), p(a + Math.PI / 6), 0.023, 0.023, teak, 5)
    if (i % 3 === 0) g.tube([0, 1.681, 4.865], p(a), 0.012, 0.012, rail, 4)
  }
  g.box(0, 0.42, 5.543, 2.189, 0.12, 0.457, teak)
}

function rig(g: Shapes, accent: number) {
  const mast = -1.09,
    top = 14.13
  g.tube([0, 1.735, mast], [0, top, mast], 0.103, 0.051, hull, 9)
  g.tube([0, 2.71, mast], [0.17, 2.87, 4.143], 0.096, 0.071, rail, 7)
  for (const z of [-5.604, 5.248]) {
    g.tube([0, top, mast], [0, 1.365, z], 0.015, 0.015, 0x7b8586, 4)
  }
  for (const side of [-1, 1]) {
    const a: P = [side * 1.24, 7.14, mast]
    g.tube([0, 7.14, mast], a, 0.041, 0.024, rail, 5)
    g.tube([0, top, mast], a, 0.014, 0.014, rail, 4)
    g.tube(a, [side * 1.53, 1.168, -0.34], 0.014, 0.014, rail, 4)
  }
  // A curved luff, draft and leech. Cross seams taper towards the masthead.
  for (const forward of [false, true]) {
    const cloth = (u: number, v: number): P => {
      const curve = Math.sin(Math.PI * u)
      const f = 1 - v
      const z = forward ? mast - 0.18 - 4.22 * f * u : mast + 0.183 + 5.055 * f * u + 0.33 * v * curve * f
      const y = forward ? 2.229 + 11.12 * v - 0.434 * u * f : 2.852 + 10.825 * v + 0.152 * u * f
      return [0.069 + 0.126 * f * u + 0.794 * curve * f, y, z]
    }
    for (let i = 0; i < 9; i++) {
      const a = i / 9,
        b = (i + 1) / 9
      for (let j = 0; j < 7; j++) {
        const u = j / 7,
          w = (j + 1) / 7
        const color = forward
          ? i === 2 || i === 7
            ? accent
            : canvas
          : i === 4 || i === 7
            ? accent
            : i === 3
              ? navy
              : i % 2
                ? white
                : 0xf5ecd7
        const p = cloth(u, a),
          q = cloth(w, a)
        if (i === 8) g.tri(p, q, cloth(u, 1), color)
        else g.quad(p, q, cloth(w, b), cloth(u, b), color)
        if (i > 0 && i < 7 && i % 2 === 0) g.tube(p, q, 0.011, 0.011, 0xc0bdae, 3)
      }
    }
  }
  g.tri([0, top, mast], [0, top - 0.36, mast], [0.17, top - 0.19, 0.37], accent)
  g.pole(0, top, mast, 0.1, 0.072, 0xffdc97)
}

export function yachtGeometry(accent: number) {
  const g = new Shapes()
  deck(g, accent)
  rig(g, accent)
  return g.geometry()
}

// Only three instanced batches for the fleet. Keep centres and headings fixed
// so mooring collision tests share the same 11.6 × 3.5 metre hull as the mesh.
export function mooredYachts(scene: T.Scene) {
  const transform = new T.Object3D()
  transform.rotation.order = 'YXZ'
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  const batches = [0xef573b, 0x229ca9, 0x32557d].map((color, i) => {
    const anchors = moorings.filter((_, j) => j % 3 === i)
    const mesh = new T.InstancedMesh(yachtGeometry(color), material, anchors.length)
    mesh.name = 'Sailboats ' + i
    mesh.receiveShadow = true
    scene.add(mesh)
    return { mesh, anchors }
  })
  return (time: number, view: Point, night: boolean) => {
    material.emissive.setHex(night ? 0x091425 : 0)
    for (const { mesh, anchors } of batches) {
      const near = anchors.some((p) => (p.x - view.x) ** 2 + (p.z - view.z) ** 2 < 110 ** 2)
      if (!near && mesh.userData.ready && Math.abs(time - mesh.userData.last) < 0.15) continue
      mesh.userData.ready = true
      mesh.userData.last = time
      for (const [index, p] of anchors.entries()) {
        const { x, z } = p
        transform.position.set(x, waterY(x, z, time), z)
        const slope = (waterY(x, z - 3, time) - waterY(x, z + 3, time)) / 6
        transform.rotation.set(slope, yachtHeading, 0.019 * Math.sin(1.37 * time + 0.054 * z))
        transform.updateMatrix()
        mesh.setMatrixAt(index, transform.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
