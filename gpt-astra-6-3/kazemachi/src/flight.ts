import * as T from 'three'
import { distance, type Point } from './motion.ts'

export const course: Point[] = [
  { x: 0, z: 7 },
  { x: 0, z: -16 },
  { x: -21, z: -34 },
  { x: -45, z: -22 },
  { x: -45, z: 7 },
]
export function bearing(p: Point, goal: Point, yaw: number) {
  const d = Math.atan2(goal.x - p.x, p.z - goal.z) - yaw
  return Math.atan2(Math.sin(d), Math.cos(d))
}
export function airCourse(root: T.Group, announce: (s: string) => void) {
  const group = new T.Group()
  const material = new T.MeshBasicMaterial({ color: 0xffec76 })
  const gold = new T.Mesh(new T.TorusGeometry(2.12, 0.119, 9, 64), material)
  const core = new T.Mesh(
    new T.TorusGeometry(2.12, 0.058, 9, 64),
    new T.MeshBasicMaterial({ color: 0xfffbe6 }),
  )
  const stud = new T.Mesh(new T.OctahedronGeometry(0.19), new T.MeshBasicMaterial({ color: 0xfffcdd }))
  group.add(gold, core)
  for (let i = 0; i < 8; i++) {
    const s = stud.clone(),
      a = (i * Math.PI) / 4
    s.position.set(2.47 * Math.cos(a), 2.47 * Math.sin(a), 0)
    group.add(s)
  }
  root.add(group)
  let current = 0
  let axis: Point | undefined
  return (t: number, player: T.Vector3, enabled: boolean, yaw: number) => {
    group.visible = enabled
    if (!enabled) {
      axis = undefined
      return ''
    }
    const goal = course[current],
      range = distance(player, goal)
    if (range > 4.5 || !axis) {
      axis = { x: (player.x - goal.x) / (range || 1), z: (player.z - goal.z) / (range || 1) }
    }
    const side = (player.x - goal.x) * axis.x + (player.z - goal.z) * axis.z
    if (range < 2.12 && side <= 0) {
      current++
      axis = undefined
      if (current === course.length) {
        current = 0
        announce('飞行挑战完成 · 穿过五道光环')
      } else announce('穿越光环  ' + current + ' / ' + course.length)
    }
    const next = course[current]
    group.position.set(next.x, 14.31, next.z)
    group.rotation.set(
      0,
      axis ? Math.atan2(axis.x, axis.z) : Math.atan2(player.x - next.x, player.z - next.z),
      t * 0.65,
      'YXZ',
    )
    core.position.z = 0.104
    core.scale.setScalar(0.97 + 0.025 * Math.sin(t * 3))
    const angle = bearing(player, next, yaw)
    const arrow = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(Math.round((angle * 4) / Math.PI) + 8) % 8]
    return '光环 ' + (current + 1) + '/5　' + arrow + '  ' + Math.ceil(distance(player, next)) + ' m'
  }
}
