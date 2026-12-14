import { Vector3 } from 'three'
import type { Theme, Track } from './types.ts'

export const courses = [
  {
    theme: 'bay',
    name: '蔚蓝海湾',
    label: 'Azure Bay',
    halfWidth: 12,
    path: [
      [-220, 10, 100],
      [-220, 10, -65],
      [-200, 16, -195],
      [-40, 26, -264],
      [135, 12, -214],
      [196, 10, -122],
      [107, 9, -26],
      [157, 8, 65],
      [292, 15, 102],
      [290, 21, 235],
      [117, 23, 272],
      [4, 14, 147],
      [-150, 10, 284],
      [-220, 10, 230],
    ],
  },
  {
    theme: 'sunset',
    name: '落日峡湾',
    label: 'Amber Fjord',
    halfWidth: 11,
    path: [
      [-290, 16, 130],
      [-290, 16, -26],
      [-304, 23, -238],
      [-151, 30, -295],
      [-35, 16, -51],
      [76, 10, -92],
      [142, 13, -302],
      [255, 24, -274],
      [244, 31, -121],
      [338, 20, 37],
      [285, 14, 139],
      [124, 9, 19],
      [34, 10, 89],
      [108, 27, 252],
      [-55, 26, 311],
      [-154, 16, 258],
      [-290, 16, 263],
    ],
  },
  {
    theme: 'night',
    name: '霓虹都会',
    label: 'Neon Metro',
    halfWidth: 10,
    path: [
      [-302, 10, 120],
      [-302, 10, -60],
      [-311, 11, -248],
      [-128, 12, -291],
      [11, 22, -159],
      [103, 24, -308],
      [260, 14, -282],
      [268, 10, -151],
      [153, 12, -50],
      [275, 18, 50],
      [313, 20, 227],
      [188, 23, 282],
      [59, 13, 110],
      [-5, 10, 8],
      [-144, 13, 76],
      [-41, 21, 197],
      [-119, 18, 300],
      [-302, 10, 259],
    ],
  },
] as const

// A periodic cubic B-spline has continuous curvature, even across the finish line.
// Resample by arc length so that physics and scenery use the same metre scale.
export function makeTrack(theme: Theme): Track {
  const course = courses.find((c) => c.theme === theme)!
  const pts = course.path.map(([x, y, z]) => new Vector3(x, y, z))
  const path: Vector3[] = []
  const distances = [0]
  const count = pts.length * 100
  for (let i = 0; i <= count; i++) {
    const j = Math.floor(i / 100)
    const t = (i % 100) / 100,
      v = 1 - t
    const sample = new Vector3()
    const weights = [v ** 3, 4 - 6 * t * t + 3 * t ** 3, 4 - 6 * v * v + 3 * v ** 3, t ** 3]
    for (let k = 0; k < 4; k++)
      sample.addScaledVector(pts[(j + k - 1 + pts.length) % pts.length], weights[k] / 6)
    if (i > 0) distances.push(distances[i - 1] + sample.distanceTo(path[i - 1]))
    path.push(sample)
  }
  const length = distances[count]
  const origin = pts[0].clone().sub(path[0])
  function pointAt(s: number) {
    const d = ((s % length) + length) % length
    let a = 0,
      b = count
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (distances[m] <= d) a = m
      else b = m
    }
    return path[a]
      .clone()
      .lerp(path[b], (d - distances[a]) / (distances[b] - distances[a]))
      .add(origin)
  }
  function at(s: number) {
    const point = pointAt(s),
      front = pointAt(s + 4),
      rear = pointAt(s - 4)
    const forward = front.clone().sub(rear).normalize()
    const right = new Vector3(-forward.z, 0, forward.x).normalize()
    const up = new Vector3().crossVectors(right, forward)
    const curvature = front.add(rear).addScaledVector(point, -2).dot(right) / 16
    return { point, forward, right, up, curvature }
  }
  const pads = [0.076, 0.233, 0.377, 0.548, 0.687, 0.865].map((part, i) => ({
    s: part * length,
    x: [0, 4, -4, 0, -4, 4][i],
  }))
  return { theme, at, halfWidth: course.halfWidth, length, pads }
}
export const tracks = courses.map((c) => makeTrack(c.theme))
