import type { Ride } from './game'
import { BLOCK, ROAD, X, Z, type Point } from './world'

export type Light = 'red' | 'amber' | 'green'

// Stagger the signals by a block of driving time along the promenade.
// Each direction gets a short all-red clearance interval after amber.
export function lightAt(x: number, z: number, t: number, vertical: boolean): Light {
  const phase = (t + (z / BLOCK - 1) * 8.5 + (x / BLOCK) * 5 + 104 + (vertical ? 0 : 13)) % 26
  return phase < 10.5 ? 'green' : phase < 12 ? 'amber' : 'red'
}

export function trafficActive(x: number, z: number, t: number): boolean {
  return lightAt(x, z, t, true) === 'green'
}

const lane = 2
const arc = Math.PI * lane
const margin = 3.5
const stop = ROAD + 6.45 // stop line, front overhang, and a small clearance
const buffer = 5.75
const accel = 4.4
const brake = 6.5

// A road is one continuous circuit: inward lane, semicircle, outward lane,
// semicircle. Arc length gives the same following distance even in U-turns.
class Route {
  readonly vertical: boolean
  readonly center: number
  readonly low: number
  readonly high: number
  readonly straight: number
  readonly lap: number
  s: number
  speed = 0
  constructor(c: Ride) {
    this.vertical = Math.abs(Math.cos(c.yaw)) > 0.5
    const grid = this.vertical ? Z : X
    this.low = grid[0] - margin
    this.high = grid[grid.length - 1] + margin
    this.straight = this.high - this.low
    this.lap = 2 * (this.straight + arc)
    this.center = Math.round((this.vertical ? c.x : c.z) / BLOCK) * BLOCK
    const along = this.vertical ? c.z : c.x
    const negative = (this.vertical ? Math.cos(c.yaw) : Math.sin(c.yaw)) > 0
    this.s = negative ? this.high - along : this.straight + arc + along - this.low
  }
  get positive() {
    return this.s >= this.straight + arc
  }
  get remaining() {
    return (this.positive ? this.lap - arc : this.straight) - this.s
  }

  place(c: Ride, ds: number) {
    this.s = (this.s + ds) % this.lap
    const end = this.positive ? this.high : this.low
    const sign = this.positive ? 1 : -1
    const left = this.remaining
    const theta = Math.max(0, -left / lane)
    const along = end + sign * (left > 0 ? -left : lane * Math.sin(theta))
    const normal = this.center - sign * (this.vertical ? 1 : -1) * lane * Math.cos(theta)
    c.x = this.vertical ? normal : along
    c.z = this.vertical ? along : normal
    c.yaw = (this.vertical ? 0 : Math.PI / 2) + (this.positive ? Math.PI : 0) + theta
  }
}

const routes = new WeakMap<Ride, Route>()

// Compute all desired speeds before moving any car so a queue behaves the
// same regardless of array order. Controller state leaves with the NPC car.
export function advanceTraffic(cars: Ride[], player: Point, t: number, d: number): void {
  if (d <= 0) return
  for (const c of cars) if (c.traffic && !routes.has(c)) routes.set(c, new Route(c))
  for (const c of cars) {
    if (!c.traffic) continue
    const route = routes.get(c)!
    const vertical = route.vertical
    const along = vertical ? c.z : c.x
    const next = Math.round(along / BLOCK) * BLOCK
    const delta = (next - along) * (route.positive ? 1 : -1)
    const x = vertical ? route.center : next,
      z = vertical ? next : route.center
    const before = delta >= stop - 1e-6
    const inTurn = route.remaining < 0
    let gap = Infinity
    let limit = c.cruise
    if (route.remaining < 23) {
      // The far end of the street stays clear of the outer sidewalk.
      limit = Math.min(limit, Math.sqrt(3.6 ** 2 + 2 * brake * Math.max(0, route.remaining)))
    }
    if (before && delta < 40) {
      const phase = lightAt(x, z, t, vertical)
      // Cars already too close to brake at the onset of amber clear the
      // crossing. A stationary queue never starts on amber.
      const distance = Math.max(0, delta - stop)
      if (phase === 'red' || (phase === 'amber' && c.speed ** 2 <= 2 * brake * distance)) gap = distance
    }

    const fx = -Math.sin(c.yaw),
      fz = -Math.cos(c.yaw)
    function blockedBy(p: Point, space: number) {
      const dx = p.x - c.x,
        dz = p.z - c.z
      const forward = dx * fx + dz * fz
      if (forward > 0 && forward < 35 && Math.abs(dx * fz - dz * fx) < 2.32)
        gap = Math.min(gap, forward - space)
    }
    blockedBy(player, 5.35)
    for (const other of cars) {
      if (other === c || other === player || Math.abs(other.x - c.x) > 41 || Math.abs(other.z - c.z) > 41)
        continue
      if (!other.traffic) {
        blockedBy(other, 5.35)
        continue
      }
      const peer = routes.get(other)!
      if (peer.vertical === vertical) {
        if (peer.center !== route.center) continue
        let distance = peer.s - route.s
        if (distance < 0) distance += route.lap
        if (distance > 40) continue
        const room = Math.max(0, distance - buffer)
        limit = Math.min(limit, Math.sqrt(other.speed ** 2 + 2 * brake * room), room / d)
        continue
      }
      // Let a car already inside clear the crossing even if the lights
      // changed while it waited for a player, or while turning at the edge.
      if (inTurn || delta < 0 || peer.center !== next) continue
      const crossing = vertical ? other.x : other.z
      const ahead = (route.center - crossing) * (peer.positive ? 1 : -1)
      if (ahead >= stop - 1e-6 || ahead < -9) continue
      if (before) gap = Math.min(gap, delta - stop)
      else if (ahead < delta || (ahead === delta && !vertical)) gap = Math.min(gap, delta - 6)
    }
    if (gap !== Infinity) limit = Math.min(limit, Math.sqrt(2 * brake * Math.max(0, gap)))
    // The hard cap covers a player stepping into the lane at the last instant.
    route.speed = Math.max(0, Math.min(c.speed + accel * d, limit, gap / d))
  }
  for (const c of cars)
    if (c.traffic) {
      const route = routes.get(c)!
      c.speed = route.speed
      route.place(c, d * c.speed)
    }
}
