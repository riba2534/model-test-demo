import { rng, X, Z } from './world'
type Path = { x: number; z: number; horiz: boolean; length: number; speed: number; phase: number }
/** Each side of the block has its own patrol interval. Coastal intervals
 * are split into disjoint stretches rather than spawning an overlapping crowd. */
export function walks() {
  const rand = rng(93)
  const paths: Path[] = []
  function add(x: number, z: number, horiz: boolean, n: number) {
    const stride = 84 / n
    for (let i = 0; i < n; i++) {
      const length = stride - 2,
        along = 15 + stride * i
      const lane = n > 1 ? ((i % 3) - 1) * 0.31 : 0
      paths.push({
        x: x + (horiz ? along : lane),
        z: z + (horiz ? 0 : along),
        horiz,
        length,
        speed: 1.03 + rand() * 0.62,
        phase: rand() * length * 2,
      })
    }
  }
  for (const x of X)
    for (const z of Z)
      for (const side of [-1, 1]) {
        if (z < Z[Z.length - 1]) add(x + side * (10.92 + rand() * 0.81), z, false, x === 0 ? 5 : 2)
        if (x < X[X.length - 1]) add(x, z + side * (10.92 + rand() * 0.81), true, 2)
      }
  return paths
}

export function walkingPose(p: Path, t: number, pose = { x: 0, z: 0, yaw: 0, phase: 0 }) {
  const d = t * p.speed + p.phase,
    u = d % (2 * p.length)
  const along = Math.min(u, 2 * p.length - u)
  const yaw = (p.horiz ? -Math.PI / 2 : Math.PI) + (u < p.length ? 0 : Math.PI)
  pose.x = p.x + (p.horiz ? along : 0)
  pose.z = p.z + (p.horiz ? 0 : along)
  pose.yaw = yaw
  pose.phase = d * 4.8
  return pose
}
