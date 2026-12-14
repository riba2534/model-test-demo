import type { Actor, V } from '../contract.ts'
import { HALF_X, HALF_Z, eye } from '../contract.ts'
import { boxes } from '../layout.ts'

const R = 0.32
const solids = boxes.map((b) => ({
  x0: b.x - b.w / 2,
  x1: b.x + b.w / 2,
  z0: b.z - b.d / 2,
  z1: b.z + b.d / 2,
  y0: b.y,
  y1: b.y + b.h,
}))
const clamp = (n: number, r: number) => Math.max(-r, Math.min(n, r))

// A parallel ray either misses the whole slab or stays inside it.
function entry(p: V, d: V, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  let near = 0,
    far = Infinity
  if (d.x === 0) {
    if (p.x < x0 || p.x > x1) return Infinity
  } else {
    near = Math.max(near, ((d.x > 0 ? x0 : x1) - p.x) / d.x)
    far = Math.min(far, ((d.x > 0 ? x1 : x0) - p.x) / d.x)
  }
  if (d.z === 0) {
    if (p.z < z0 || p.z > z1) return Infinity
  } else {
    near = Math.max(near, ((d.z > 0 ? z0 : z1) - p.z) / d.z)
    far = Math.min(far, ((d.z > 0 ? z1 : z0) - p.z) / d.z)
  }
  if (far < near) return Infinity
  if (d.y === 0) {
    if (p.y < y0 || p.y > y1) return Infinity
  } else {
    near = Math.max(near, ((d.y > 0 ? y0 : y1) - p.y) / d.y)
    far = Math.min(far, ((d.y > 0 ? y1 : y0) - p.y) / d.y)
  }
  return far >= near ? near : Infinity
}

export function scenery(p: V, d: V) {
  let t = d.y < 0 ? -p.y / d.y : 80
  for (const b of solids) {
    t = Math.min(t, entry(p, d, b.x0, b.x1, b.y0, b.y1, b.z0, b.z1))
  }
  return Math.min(t, 80)
}

export function intersect(p: V, d: V, a: Actor) {
  const chin = eye(a) - 0.18
  const head = entry(p, d, a.x - 0.206, a.x + 0.206, chin, eye(a) + 0.21, a.z - 0.206, a.z + 0.206)
  const body = entry(p, d, a.x - R, a.x + R, a.y, chin, a.z - R, a.z + R)
  return { t: Math.min(head, body), head: head < body }
}

export type Motion = { vx: number; vy: number; vz: number; grounded: boolean }
export function move(a: Actor, v: Motion, dx: number, dz: number, jump: boolean, dt: number) {
  const blend = 1 - Math.exp(-(v.grounded ? 23 : 8) * dt)
  v.vx += (dx - v.vx) * blend
  v.vz += (dz - v.vz) * blend
  if (jump && v.grounded) v.vy = 8
  v.vy -= 21 * dt
  const y = a.y + v.vy * dt
  let x = clamp(a.x + v.vx * dt, HALF_X - R)
  let z = clamp(a.z + v.vz * dt, HALF_Z - R)
  const top = Math.max(a.y, y)
  for (const b of solids) {
    if (top >= b.y1 || a.z <= b.z0 - R || a.z >= b.z1 + R) continue
    if (x > b.x0 - R && x < b.x1 + R) x = v.vx > 0 ? b.x0 - R : b.x1 + R
  }
  let floor = 0
  for (const b of solids) {
    if (x <= b.x0 - R || x >= b.x1 + R || z <= b.z0 - R || z >= b.z1 + R) continue
    if (top >= b.y1) floor = Math.max(floor, b.y1)
    else z = v.vz > 0 ? b.z0 - R : b.z1 + R
  }
  a.speed = Math.hypot(x - a.x, z - a.z) / dt
  a.x = x
  a.z = z
  a.y = Math.max(y, floor)
  v.grounded = y <= floor
  if (v.grounded) v.vy = 0
}

type Point = Pick<V, 'x' | 'z'>
export function clearPath(p: Point, q: Point) {
  const from = { x: p.x, y: 0.5, z: p.z }
  const delta = { x: q.x - p.x, y: 0, z: q.z - p.z }
  return solids.every(
    (b) => entry(from, delta, b.x0 - R - 0.03, b.x1 + R + 0.03, b.y0, b.y1, b.z0 - R - 0.03, b.z1 + R + 0.03) > 1,
  )
}

// Build once. A reverse flood per destination gives the entire squad shared routes.
type Cell = Point & { near: Cell[] }
const grid = new Map<number, Cell>()
const key = (x: number, z: number) => x + z * 64
for (let z = -HALF_Z + 1; z < HALF_Z; z++) {
  for (let x = -HALF_X + 1; x < HALF_X; x++) {
    if (!clearPath({ x, z }, { x, z })) continue
    const c: Cell = { x, z, near: [] }
    grid.set(key(x, z), c)
    for (const n of [grid.get(key(x, z - 1)), grid.get(key(x - 1, z))]) {
      if (n && clearPath(n, c)) {
        c.near.push(n)
        n.near.push(c)
      }
    }
  }
}

export function nearest(p: Point) {
  let best: Cell | undefined
  let dist = Infinity
  for (const c of grid.values()) {
    const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2
    if (d < dist) {
      best = c
      dist = d
    }
  }
  return best!
}

const routes = new Map<Cell, Map<Cell, Cell>>()
export function path(p: Point, goal: Point) {
  const end = nearest(goal)
  let route = routes.get(end)
  if (!route) {
    route = new Map()
    routes.set(end, route)
    const queue = [end]
    route.set(end, end)
    for (const c of queue) {
      for (const n of c.near) {
        if (!route.has(n)) {
          route.set(n, c)
          queue.push(n)
        }
      }
    }
  }
  let step = nearest(p)
  while (step !== end) {
    const next = route.get(step)
    if (!next || !clearPath(p, next)) break
    step = next
  }
  return step
}
