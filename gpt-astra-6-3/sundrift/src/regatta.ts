import { craft, gateRadius, gates, gridStart, offshore, type Boat, type CourseResult } from './bay'
import type { Keys } from './game'
import type { Point } from './world'
import { Hull, angle, clamp } from './regattaHull'
export { resolveSeaPoint } from './regattaHull'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const bearing = (a: Point, b: Point) => Math.atan2(a.x - b.x, a.z - b.z)
const startOf = (step: number) => (step ? gates[step - 1] : gridStart)
const legs = gates.map((end, i) => distance(startOf(i), end))

// Completed gates outrank all partial legs. Then compare remaining distance
// in the current leg, which also rewards taking a tighter line around turns.
function progress(b: Boat, step: number) {
  if (step === gates.length) return step
  const remaining = distance(b, gates[step]) - gateRadius
  return step + clamp(1 - remaining / (legs[step] - gateRadius), 0, 0.9999)
}

class Pilot {
  step = 0
  readonly hull: Hull
  constructor(
    readonly boat: Boat,
    private lane: number,
    private pace: number
  ) {
    this.hull = new Hull(boat)
  }
  get score() {
    return progress(this.boat, this.step)
  }
  // Bias the helm toward clear water. Looking farther ahead when overtaking
  // lets a rider pass a stationary player without shoving either boat.
  private avoid(other: Boat) {
    const b = this.boat
    const dx = other.x - b.x,
      dz = other.z - b.z
    if (Math.abs(dx) > 17 || Math.abs(dz) > 17 || Math.abs(b.lift - other.lift) > 1.4) return 0
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw)
    const ahead = -dx * s - dz * c,
      side = dx * c - dz * s
    const closing = b.speed - other.speed * Math.cos(other.yaw - b.yaw)
    const range = clamp(6 + 0.5 * closing, 4, 17)
    if (ahead <= 0 || ahead >= range || Math.abs(side) > 4.3) return 0
    const sign = Math.abs(side) < 0.1 ? (this.lane < 0 ? 1 : -1) : Math.sign(side)
    return sign * (1 - Math.abs(side) / 4.3) * clamp(1.8 - ahead / range, 0, 1)
  }
  tick(dt: number, leader: number, player: Boat, riders: Boat[]) {
    const b = this.boat,
      gate = gates[this.step]
    if (!gate) {
      // Coast clear of the finish so late arrivals have a free lane.
      this.hull.move(dt, 0, 0, b.z < 158, false)
      return
    }
    const yaw = bearing(startOf(this.step), gate)
    const dx = b.x - gate.x - this.lane * Math.cos(yaw)
    const dz = b.z - gate.z + this.lane * Math.sin(yaw)
    const error = angle(Math.atan2(dx, dz) - b.yaw)
    let avoid = this.avoid(player)
    for (const other of riders) if (other !== b) avoid += this.avoid(other)
    const turn = clamp(error * 2.7 - b.steer * 0.23 + avoid, -1, 1)
    // Small pace adjustments, no position shortcuts or instant steering.
    // Each rider actually navigates the course with the same hull physics.
    const gap = leader - this.score
    const straight = Math.abs(error) < 0.11
    const boost =
      (this.step === 0 && this.lane < 0) || (straight && gap > 0.4 && b.speed > 17 && this.step % 3 === 1)
    const target = this.pace + clamp(gap * 1.5, -3.5, 2) - Math.min(Math.abs(error) * 7, 14)
    const gas = clamp((target - b.speed) * 0.13 + (0.68 + 0.0135 * target * target) / 14.5, 0, 1)
    this.hull.move(dt, gas, turn, Math.abs(error) > 1.38 && b.speed > 12, boost)
  }
}

export class Regatta {
  boat = craft(45, 174.36)
  rivals: Boat[] = []
  racing = false
  step = 0
  elapsed = 0
  countdown = 0
  place = 1
  energy = 1
  private hull = new Hull(this.boat)
  private pilots: Pilot[] = []
  private cooling = false
  private recharge = 0

  get goal(): Point | undefined {
    return this.racing ? gates[this.step] : undefined
  }
  start() {
    this.mount(gridStart.x, gridStart.z, gridStart.yaw)
    this.racing = true
    this.countdown = 3
    this.pilots = [
      new Pilot(craft(gridStart.x - 7, gridStart.z), -4.4, 29.6),
      new Pilot(craft(gridStart.x + 7, gridStart.z), 4.4, 26.7),
      new Pilot(craft(gridStart.x, gridStart.z + 6), 0, 24.4),
    ]
    this.rivals = this.pilots.map((p) => p.boat)
  }
  private clearGrid() {
    this.racing = false
    this.rivals = []
    this.pilots = []
    this.countdown = 0
  }
  cancel() {
    this.clearGrid()
    this.step = 0
    this.place = 1
    this.elapsed = 0
  }
  reset() {
    if (this.racing) {
      const p = startOf(this.step)
      this.hull.place(p.x, p.z, bearing(p, gates[this.step]))
    } else {
      const { x, z, yaw } = this.boat
      const edge = Math.min(x - offshore.minX, offshore.maxX - x, z - offshore.minZ, offshore.maxZ - z)
      this.hull.place(x, z, edge < 4 ? bearing(this.boat, { x: 170, z: 40 }) : yaw)
    }
  }
  mount(x: number, z: number, yaw: number) {
    this.cancel()
    this.hull.place(x, z, yaw)
    this.energy = 1
    this.recharge = 0
    this.cooling = false
  }
  private ride(dt: number, k: Keys) {
    const gas = clamp(k.throttle, -1, 1)
    const boost = k.boost && gas > 0 && !k.brake && !this.cooling && this.energy > 0
    if (boost) {
      this.energy = Math.max(0, this.energy - dt * 0.25)
      this.recharge = 0.55
      if (!this.energy) this.cooling = true
    } else if (this.recharge > 0) this.recharge -= dt
    else {
      this.energy = Math.min(1, this.energy + dt * 0.13)
      if (this.energy >= 0.3) this.cooling = false
    }
    let turn = clamp(k.turn, -1, 1)
    // Only trim shallow errors on a straight. Explicit steering, sharp
    // bends and all free riding stay entirely under the player's control.
    const gate = this.goal
    if (gate && Math.abs(turn) < 0.02 && gas > 0 && this.boat.speed > 5) {
      const error = angle(bearing(this.boat, gate) - this.boat.yaw)
      if (Math.abs(error) < 0.48) turn = clamp(error * 1.08, -0.16, 0.16)
    }
    this.hull.move(dt, gas, turn, k.brake, boost)
  }

  private race(dt: number): CourseResult | undefined {
    this.elapsed += dt
    if (distance(this.boat, gates[this.step]) <= gateRadius) this.step++
    const score = progress(this.boat, this.step)
    this.place = 1
    for (let i = 0; i < this.pilots.length; i++) {
      const rival = this.pilots[i]
      rival.tick(dt, score, this.boat, this.rivals)
      // Yield to the player, then to riders already placed this step.
      rival.hull.yieldTo(this.boat)
      for (let j = 0; j < i; j++) rival.hull.yieldTo(this.rivals[j])
      const next = gates[rival.step]
      if (next && distance(rival.boat, next) <= gateRadius) rival.step++
      if (rival.step === gates.length || rival.score > score) this.place++
    }
    if (this.step === gates.length) {
      this.clearGrid()
      return { place: this.place, seconds: this.elapsed }
    }
  }

  tick(d: number, k: Keys): CourseResult | undefined {
    if (!Number.isFinite(d) || d <= 0) return
    if (this.countdown > 0) {
      const held = Math.min(this.countdown, d)
      this.countdown -= held
      if (this.countdown < 1e-8) this.countdown = 0
      d -= held
    }
    // Fixed upper bound on step length avoids tunnelling through ramps,
    // checkpoints and narrow hulls even with irregular mobile frame times.
    if (d < 1e-9) return
    const steps = Math.ceil(d * 120 - 1e-9),
      dt = d / steps
    let result: CourseResult | undefined
    for (let i = 0; i < steps; i++) {
      this.ride(dt, k)
      if (this.racing) result = this.race(dt)
    }
    return result
  }
}
