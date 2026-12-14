import { craft, moorings, offshore, ramps, type Boat } from './bay'
import type { Point } from './world'

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
export const angle = (n: number) => Math.atan2(Math.sin(n), Math.cos(n))
const mix = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt))

// scenery.ts places the deck 12 m west of the ferris wheel in local space.
const pc = Math.cos(-0.46),
  ps = Math.sin(-0.46)
const sc = Math.cos(0.36),
  ss = Math.sin(0.36)

/** Also used by swimmers. This deliberately does not impose riding bounds. */
export function resolveSeaPoint(p: Point, r: number) {
  if (p.x < 139 + r && p.z > -69 - r && p.z < 0 + r) {
    const x = p.x - 96,
      z = p.z + 33
    const u = x * pc - z * ps + 12,
      v = x * ps + z * pc
    const a = 46.5 + r - Math.abs(u),
      b = 6 + r - Math.abs(v)
    if (a > 0 && b > 0) {
      const du = a < b ? (u < 0 ? -a : a) : 0,
        dv = a < b ? 0 : v < 0 ? -b : b
      p.x += pc * du + ps * dv
      p.z += pc * dv - ps * du
    }
  }
  // Each 11.6 x 3.5 m hull is a capsule swept along its keel.
  for (const m of moorings) {
    const x = p.x - m.x,
      z = p.z - m.z
    if (Math.abs(x) > 4 + r || Math.abs(z) > 6 + r) continue
    const along = clamp(x * ss + z * sc, -4.05, 4.05)
    const dx = x - along * ss,
      dz = z - along * sc,
      d = Math.hypot(dx, dz)
    const overlap = 1.75 + r - d
    if (overlap > 0) {
      p.x += overlap * (d > 1e-6 ? dx / d : sc)
      p.z += overlap * (d > 1e-6 ? dz / d : -ss)
    }
  }
}

function constrain(p: Point) {
  const radius = 1.38
  p.x = clamp(p.x, offshore.minX, offshore.maxX)
  p.z = clamp(p.z, offshore.minZ, offshore.maxZ)
  resolveSeaPoint(p, radius)
  // At the landward end the deck meets the shoreline. Project onto the
  // nearer long face at the water boundary instead of pushing into sand.
  if (p.x < offshore.minX) {
    p.x = offshore.minX
    const centre = -33 - ((p.x - 96) * ps) / pc
    p.z = centre + ((p.z < centre ? -1 : 1) * (6 + radius)) / pc
  }
}

const jumps = ramps.map((p) => ({ ...p, s: Math.sin(p.yaw), c: Math.cos(p.yaw) }))
type Jump = (typeof jumps)[number]

// Swimming bodies and newly placed hulls cannot spawn inside a pontoon.
// Under way a rider may still approach the low end and ride up its deck.
function projectRamp(p: Point, ramp: Jump, along: number, across: number, radius: number) {
  const side = 6 + radius - Math.abs(across),
    end = 5.5 + radius - Math.abs(along)
  if (side <= 0 || end <= 0) return
  const u = side < end ? (across < 0 ? -side : side) : 0
  const v = side < end ? 0 : along < 0 ? -end : end
  p.x += u * ramp.c - v * ramp.s
  p.z -= u * ramp.s + v * ramp.c
}
export function avoidRamps(p: Point, radius: number) {
  for (const ramp of jumps) {
    const x = p.x - ramp.x,
      z = p.z - ramp.z
    projectRamp(p, ramp, -x * ramp.s - z * ramp.c, x * ramp.c - z * ramp.s, radius)
  }
}

export class Hull {
  private ramp?: Jump
  private flying = false
  private rise = 0
  private slip = 0
  private phase = 0

  constructor(readonly boat: Boat) {}

  place(x: number, z: number, yaw: number) {
    Object.assign(this.boat, craft(x, z, yaw))
    this.ramp = undefined
    this.flying = false
    this.rise = this.slip = this.phase = 0
    constrain(this.boat)
    avoidRamps(this.boat, 1.34)
  }

  private jump(dt: number, dx: number, dz: number) {
    const b = this.boat
    if (this.flying) {
      // Integrate height in the water-relative frame, independently of the
      // visual bobbing of the animated water surface.
      b.lift += this.rise * dt - 6.5 * dt * dt
      this.rise -= 13 * dt
      if (b.lift <= 0) {
        b.lift = 0
        b.splash = 1
        b.speed *= 0.94
        this.rise = 0
        this.flying = false
      }
      return
    }
    for (const ramp of jumps) {
      const x = b.x - ramp.x,
        z = b.z - ramp.z
      if (ramp !== this.ramp && (Math.abs(x) > 10 || Math.abs(z) > 10)) continue
      const along = -x * ramp.s - z * ramp.c,
        across = x * ramp.c - z * ramp.s
      const advance = -dx * ramp.s - dz * ramp.c
      if (this.ramp === ramp) {
        if (along < -5.5) {
          this.ramp = undefined
          b.lift = 0
        } else if (along >= 5.5 || Math.abs(across) > 6) {
          this.ramp = undefined
          this.flying = true
          b.lift = clamp((along + 5.5) * 0.2, 0, 2.2)
          this.rise = along >= 5.5 ? (advance / dt) * 0.2 : 0
        } else b.lift = (along + 5.5) * 0.2
        return
      }
      if (Math.abs(across) > 6 || Math.abs(along) > 5.5) continue
      if (along - advance <= -5.5 + 1e-5) {
        this.ramp = ramp
        b.lift = (along + 5.5) * 0.2
      } else {
        // A side or back approach hits the pontoon rather than being
        // instantly lifted onto the high lip.
        projectRamp(b, ramp, along, across, 0)
      }
      return
    }
  }

  // Late physical contact is a fallback after the pilot's anticipatory
  // steering. Only the yielding hull moves, never the player's controls.
  yieldTo(other: Boat) {
    const b = this.boat
    const dx = b.x - other.x,
      dz = b.z - other.z,
      d = Math.hypot(dx, dz)
    if (d >= 3.3 || Math.abs(other.lift - b.lift) > 1.4) return
    b.x += (d < 1e-6 ? 1 : dx / d) * (3.3 - d)
    b.z += (d < 1e-6 ? 0 : dz / d) * (3.3 - d)
    constrain(b)
  }

  move(dt: number, throttle: number, turn: number, brake: boolean, boost: boolean) {
    const b = this.boat
    b.splash = Math.max(0, b.splash - dt * 2.2)
    b.steer = mix(b.steer, clamp(turn, -1, 1), turn === 0 ? 16 : 11, dt)
    b.boost = boost && throttle > 0 && !brake
    const v = Math.abs(b.speed)
    const grip = this.flying ? 0.42 : this.ramp ? 0.68 : 1
    if (!this.flying) {
      const backing = throttle * b.speed < 0
      const drag =
        0.68 + v * v * (b.boost ? 0.012 : 0.0135) + (throttle ? 0 : 2.6) + Math.abs(b.steer) * v * 0.21
      const decel = drag + (brake ? 22 : backing ? 13 : 0)
      b.speed = Math.sign(b.speed) * Math.max(0, v - decel * dt)
      if (!brake) b.speed += throttle * (b.boost ? 20 : throttle < 0 ? 7 : 14.5) * dt
      b.speed = clamp(b.speed, -7, 41)
    }
    // A little steering at rest prevents a deadlock against a pier wall.
    // Banking and side slip build with speed and relax once the bars centre.
    const rate = (1.35 + Math.min(1, v / 6) * 1.45) / (1 + v * 0.022)
    b.yaw += b.steer * dt * rate * grip * (b.speed < -0.2 ? -1 : 1)
    this.slip = mix(this.slip, b.steer * clamp(b.speed / 28, -1, 1) * 0.15, 8, dt)
    const yaw = b.yaw - this.slip
    const dx = -Math.sin(yaw) * b.speed * dt,
      dz = -Math.cos(yaw) * b.speed * dt
    b.x += dx
    b.z += dz
    const x = b.x,
      z = b.z
    this.jump(dt, dx, dz)
    constrain(b)
    const nx = b.x - x,
      nz = b.z - z,
      len = Math.hypot(nx, nz)
    if (len > 1e-6) {
      const inward = -(nx * dx + nz * dz) / (len * dt)
      if (inward > 0) {
        const loss = clamp(inward / Math.max(0.01, Math.abs(b.speed)), 0, 1)
        b.speed *= 1 - 1.13 * loss * loss
        this.slip *= 0.33
        b.boost = false
      }
    }

    this.phase += dt * (2 + v * 0.29)
    const roll = b.steer * clamp(b.speed / 19, -1, 1) * 0.48
    b.bank = mix(b.bank, roll + 0.018 * Math.sin(this.phase * 0.72), 9, dt)
    const trim = 0.023 + 0.0014 * v + (b.boost ? 0.052 : 0) + 0.018 * Math.sin(this.phase)
    const pitch = this.flying
      ? clamp(this.rise * 0.037, -0.28, 0.27)
      : this.ramp
        ? Math.atan(0.2)
        : trim - (brake && v > 3 ? 0.11 : 0) - 0.12 * b.splash
    b.pitch = mix(b.pitch, pitch, 12, dt)
  }
}
