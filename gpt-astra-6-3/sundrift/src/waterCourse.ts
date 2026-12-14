import * as T from 'three'
import { gateRadius, gates, gridStart, ramps, waterY } from './bay'
import type { Game } from './game'
import { Shapes } from './coastShapes'

type P = [number, number, number]
const dark = 0x162840,
  light = 0xfffbeb,
  orange = 0xff6425,
  gold = 0xffcb23

function ramp() {
  const g = new Shapes()
  const top = (x: number, z: number, h = 0): P => [x, 1.1 - 0.2 * z + h, z]
  const strip = (x: number, w: number, z: number, end: number, color: number) => {
    g.quad(top(x, z), top(x, end), top(w, end), top(w, z), color)
  }
  for (let j = 0; j < 11; j++) {
    const z = j - 5.5
    for (const side of [-1, 1]) {
      const x = 6 * side
      strip(0, 4.79 * side, z, z + 0.956, j % 2 ? 0x29415b : 0x254158)
      strip(0, 4.79 * side, z + 0.956, z + 1, dark)
      strip(4.79 * side, 4.96 * side, z, z + 1, light)
      strip(4.96 * side, 5.28 * side, z, z + 1, dark)
      strip(5.28 * side, x, z, z + 1, j % 2 ? orange : gold)
      g.quad(top(x, z), [x, -0.5, z], [x, -0.5, z + 1], top(x, z + 1), j % 2 ? orange : 0xd94521)
      if (j % 2 === 0) g.tube(top(x, z, 0.02), top(x, z + 0.84, 0.02), 0.104, 0.104, dark)
    }
  }
  for (const z of [-5.5, 5.5]) g.quad(top(-6, z), [-6, -0.5, z], [6, -0.5, z], top(6, z), dark)
  for (let i = 0; i < 3; i++) {
    const z = i * 3.1 - 4.85
    for (const side of [-1, 1]) {
      const x = 3.6 * side
      g.quad(
        top(0, z, 0.018),
        top(x, z + 1.72, 0.018),
        top(x, z + 2.71, 0.018),
        top(0, z + 0.99, 0.018),
        i === 1 ? gold : light
      )
    }
  }
  g.box(0, 1.78, -5.52, 12, 0.24, 0.07, orange)
  return g.geometry()
}

function marker(active: boolean, finish: boolean) {
  const g = new Shapes(),
    accent = active ? gold : 0x2bdbc9
  const cone = (y: number, h: number, a: number, b: number, c: number) =>
    g.tube([0, y, 0], [0, y + h, 0], a, b, c, 12)
  cone(-0.43, 0.68, 0.79, 0.97, dark)
  cone(0.25, 0.32, 0.97, 0.78, accent)
  cone(0.57, 0.14, 0.78, 0.53, light)
  cone(0.71, 2.51, 0.53, 0.29, accent)
  cone(3.22, 0.27, 0.29, 0.26, dark)
  cone(3.49, 0.27, 0.26, 0.09, light)
  for (let i = 0; i < 2; i++)
    cone(1.03 + i * 0.49, 0.2, 0.51 - 0.046 * i, 0.49 - 0.046 * i, finish ? dark : light)
  g.pole(0, 3.4, 0, 2.38, 0.05, light)
  // Windward arch of the two fabric pennants leaves a 32 m gap clear.
  for (let i = 0; i < 6; i++) {
    const p = (j: number, f: number): P => [
      -0.89 * f * (1 - j * j * 0.021),
      3.09 + 0.45 * j,
      0.16 * Math.sin(j * 0.65) * f,
    ]
    for (let j = 0; j < 3; j++)
      g.quad(
        p(i, j / 3),
        p(i + 1, j / 3),
        p(i + 1, (j + 1) / 3),
        p(i, (j + 1) / 3),
        finish ? ((i + j) % 2 ? dark : light) : i === 1 ? light : accent
      )
  }
  // A pair of inward pointing chevrons, readable from either side of a turn.
  if (active) {
    for (const x of [0.28, 1.81]) {
      for (const side of [-1, 1]) {
        const y = 4.49 + side * 1.21
        g.quad([x, y, 0], [x + 0.77, y, 0], [x + 1.78, 4.49, 0], [x + 1.01, 4.49, 0], gold)
      }
    }
  }
  return g.geometry()
}

export function makeCourse(scene: T.Scene) {
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  const slope = ramp()
  const jumps = ramps.map(({ x, z, yaw }, i) => {
    const geometry = slope.clone().rotateY(yaw).translate(x, 0, z)
    const mesh = new T.Mesh(geometry, material)
    mesh.name = 'Launch ramp ' + i
    const position = geometry.getAttribute('position') as T.BufferAttribute
    position.setUsage(T.DynamicDrawUsage)
    const base = Array.from({ length: position.count }, (_, i) => position.getY(i))
    scene.add(mesh)
    return { x, z, mesh, base, position, last: -Infinity }
  })
  const transform = new T.Object3D()
  const sets = [false, true].flatMap((active) =>
    [false, true].map((finish) => {
      const m = active ? new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }) : material
      const mesh = new T.InstancedMesh(marker(active, finish), m, 2 * gates.length)
      mesh.name = (active ? 'Current' : 'Course') + (finish ? ' finish' : ' gate')
      mesh.frustumCulled = false
      mesh.visible = false
      scene.add(mesh)
      return { active, finish, mesh }
    })
  )
  return (game: Game, night: boolean) => {
    const { player, sea, time } = game
    material.emissive.setHex(night ? 0x101d32 : 0)
    material.color.setScalar(night ? 1.84 : 1)
    for (const j of jumps) {
      const d = (player.x - j.x) ** 2 + (player.z - j.z) ** 2
      j.mesh.visible = d < 430 ** 2
      if (!j.mesh.visible || (d > 130 ** 2 && Math.abs(time - j.last) < 0.31)) continue
      j.last = time
      const { position, base } = j
      for (let i = 0; i < base.length; i++)
        position.setY(i, base[i] + waterY(position.getX(i), position.getZ(i), time))
      position.needsUpdate = true
    }
    for (const s of sets) {
      const { mesh, active, finish } = s
      mesh.visible = false
      if (!sea.racing) continue
      let count = 0
      for (let i = sea.step; i < gates.length; i++) {
        if ((i === sea.step) !== active || (i === gates.length - 1) !== finish) continue
        const { x, z } = gates[i]
        if (!active && (x - player.x) ** 2 + (z - player.z) ** 2 > 230 ** 2) continue
        const prev = gates[i - 1] || gridStart,
          next = gates[i + 1] || gates[0]
        const yaw = Math.atan2(prev.x - next.x, prev.z - next.z)
        for (const side of [-1, 1]) {
          const a = x + side * (gateRadius + 1.1) * Math.cos(yaw),
            b = z - side * (gateRadius + 1.1) * Math.sin(yaw)
          transform.position.set(a, waterY(a, b, time), b)
          transform.rotation.set(0, yaw + (side > 0 ? Math.PI : 0), 0.024 * Math.sin(time * 1.72 + a))
          transform.scale.set(1, active ? 1.27 + 0.044 * Math.sin(time * 5) : 0.89, 1)
          transform.updateMatrix()
          mesh.setMatrixAt(count++, transform.matrix)
        }
      }
      mesh.count = count
      mesh.visible = count > 0
      mesh.instanceMatrix.needsUpdate = count > 0
    }
  }
}
