import { clamp, damp, lerp, smooth, wrapAngle } from './math.ts'
import type { CarSpec } from './cars.ts'
import { newFrame, type Projection, type Track } from './track.ts'

export interface Controls {
  throttle: number
  brake: number
  /** -1 左，+1 右 */
  steer: number
  drift: boolean
  /** 只在按下的那一帧为 true */
  boost: boolean
}

export const newControls = (): Controls => ({ throttle: 0, brake: 0, steer: 0, drift: false, boost: false })

export type VehicleEvent =
  | { type: 'driftStart' }
  | { type: 'level'; level: number }
  | { type: 'pulse'; level: number; sync: boolean; combo: number }
  | { type: 'driftDrop' }
  | { type: 'overclock' }
  | { type: 'noEnergy' }
  | { type: 'pad' }
  | { type: 'gate'; charged: boolean }
  | { type: 'draft' }
  | { type: 'wall'; force: number; side: number }
  | { type: 'bump'; force: number }
  | { type: 'land'; force: number }

export const LEVELS = [0.5, 1.25, 2.2]
export const MAX_ENERGY = 3
export const CAR_HALF_WIDTH = 1.0
export const CAR_HALF_LENGTH = 2.2
const GRAVITY = 27
const KICK_SPEED = [5, 8.5, 12]
const KICK_TIME = [0.55, 0.95, 1.5]

/** 漂移时的转向角速度 = (BASE + SWING × 向弯内打的方向) × grip */
export const DRIFT_BASE = 0.6
export const DRIFT_SWING = 0.56
export const driftGrip = (car: { spec: CarSpec }) => 0.92 + car.spec.drift * 0.2
/** 抓地行驶时的最大转向角速度 */
export const turnRate = (spec: CarSpec, v: number) => lerp(1.9, 0.74 + spec.drift * 0.1, smooth(12, 62, v))

export class Vehicle {
  readonly track: Track
  readonly spec: CarSpec
  x = 0; y = 0; z = 0
  vy = 0
  /** 车头朝向；前向量 = (sin, cos)，因此向右转时 yaw 减小 */
  yaw = 0
  /** 速度方向 */
  course = 0
  speed = 0
  yawRate = 0
  airborne = false
  airTime = 0
  s = 0; t = 0
  /** 不取模的总进度，圈数由它推出 */
  progress = 0
  drifting = false
  /** 漂移方向，以 yaw 增大（向左）为正 */
  driftDir = 0
  charge = 0
  level = 0
  combo = 0
  energy = 1
  boostTime = 0
  boostPower = 0
  overclocked = false
  draft = 0
  puddle = 0
  /** 平滑后的转向量，供前轮显示 */
  steerVis = 0
  braking = false
  throttle = 0
  /** 比赛规则对极速的缩放（橡皮筋） */
  powerScale = 1
  events: VehicleEvent[] = []
  private padCooldown = 0
  private readonly proj: Projection = { s: 0, t: 0, ground: 0 }
  private readonly f = newFrame()

  constructor(track: Track, spec: CarSpec) {
    this.track = track
    this.spec = spec
  }

  get maxSpeed() { return (57 + this.spec.speed * 9) * this.powerScale }
  get slip() { return wrapAngle(this.yaw - this.course) }

  place(s: number, t: number, progress = s) {
    const f = this.track.frame(s, this.f)
    this.x = f.x + f.rx * t; this.z = f.z + f.rz * t; this.y = f.y + f.ry * t
    this.yaw = this.course = Math.atan2(f.tx, f.tz)
    this.s = this.track.wrap(s); this.t = t; this.progress = progress
    this.speed = this.vy = this.yawRate = 0
    this.airborne = false
    this.boostTime = this.boostPower = 0
    this.overclocked = false
    this.cancelDrift()
  }

  /** 原地救援：回到赛道中央，保留进度与能量 */
  rescue() {
    this.place(this.s, 0, this.progress)
    this.speed = 14
  }

  kick(dv: number, time: number, power: number) {
    this.speed += dv
    this.boostTime = Math.max(this.boostTime, time)
    this.boostPower = Math.max(this.boostPower, power)
  }

  addEnergy(e: number) { this.energy = clamp(this.energy + e, 0, MAX_ENERGY) }

  private cancelDrift() {
    this.drifting = false
    this.charge = 0
    this.level = 0
  }

  private releaseDrift(onBeat: boolean) {
    const level = this.level
    if (level > 0) {
      this.combo = onBeat ? this.combo + 1 : 0
      const bonus = onBeat ? 1.35 + Math.min(this.combo - 1, 4) * 0.06 : 1
      this.kick(KICK_SPEED[level - 1] * bonus, KICK_TIME[level - 1] * bonus, 0.55 + level * 0.12)
      if (onBeat) this.addEnergy(0.12 + level * 0.07)
      this.events.push({ type: 'pulse', level, sync: onBeat, combo: this.combo })
    } else this.events.push({ type: 'driftDrop' })
    this.cancelDrift()
  }

  step(dt: number, c: Controls, onBeat: boolean) {
    const { spec } = this
    const v = this.speed
    const steer = -c.steer
    this.throttle = c.throttle
    this.braking = c.brake > 0 && v > 2
    this.steerVis += (c.steer - this.steerVis) * damp(12, dt)

    if (c.boost && !this.airborne) {
      if (this.energy >= 1) {
        this.energy -= 1
        this.overclocked = true
        this.kick(5, 2.1 + spec.boost * 0.5, 0.85 + spec.boost * 0.35)
        this.events.push({ type: 'overclock' })
      } else this.events.push({ type: 'noEnergy' })
    }

    // —— 纵向 ——
    const boosting = this.boostTime > 0
    if (boosting) {
      this.boostTime -= dt
      if (this.boostTime <= 0) { this.boostTime = 0; this.boostPower = 0; this.overclocked = false }
    }
    const draftBonus = this.draft > 0.6 ? 0.055 : 0
    const top = this.maxSpeed * (1 + (boosting ? 0.27 * this.boostPower : 0) + draftBonus)
    if (!this.airborne) {
      const pull = (15 + spec.accel * 9) * (boosting ? 1.5 + this.boostPower : 1)
      if (v < top) {
        const gas = boosting ? 1 : c.throttle
        this.speed += gas * pull * Math.max(0, 1 - Math.max(0, v) / top) ** 0.75 * dt
      } else this.speed += (top - v) * damp(1.3, dt)
      if (c.brake > 0) this.speed -= (v > 0.5 ? 34 : 12) * c.brake * dt
      if (c.throttle === 0 && !boosting) this.speed -= Math.sign(v) * Math.min(Math.abs(v), (2.5 + Math.abs(v) * 0.12) * dt)
      this.speed = Math.max(this.speed, -9)
    }

    // —— 横向 ——
    const fast = Math.abs(this.speed)
    if (this.drifting && (!c.drift || fast < 13 || this.airborne)) {
      if (this.airborne || fast < 13) this.cancelDrift()
      else this.releaseDrift(onBeat)
    } else if (!this.drifting && c.drift && !this.airborne && fast > 18 && Math.abs(c.steer) > 0.25) {
      this.drifting = true
      this.driftDir = Math.sign(steer)
      this.events.push({ type: 'driftStart' })
    }

    if (this.airborne) {
      this.yawRate += (steer * 0.5 - this.yawRate) * damp(3, dt)
      this.yaw += this.yawRate * dt
    } else if (this.drifting) {
      const into = steer * this.driftDir
      const pathRate = this.driftDir * Math.max(0.04, DRIFT_BASE + DRIFT_SWING * into) * driftGrip(this) * lerp(1.25, 1, smooth(18, 55, fast))
      this.course += pathRate * dt
      const slipTarget = this.driftDir * (0.46 + 0.24 * into)
      const slip = this.slip + (slipTarget - this.slip) * damp(5.5, dt)
      this.yawRate = pathRate
      this.yaw = this.course + slip
      // 侧滑本身要吃掉速度，角度越大越明显
      const cap = this.maxSpeed * (0.97 - Math.abs(slip) * 0.14)
      if (this.speed > cap && !boosting) this.speed += (cap - this.speed) * damp(0.8, dt)
      const gain = (Math.abs(slip) / 0.5) * clamp(fast / 52, 0.4, 1.25) * (0.85 + spec.drift * 0.35) * (1 + this.puddle * 0.6)
      this.charge += gain * dt
      this.addEnergy(gain * dt * 0.2)
      const lv = this.charge > LEVELS[2] ? 3 : this.charge > LEVELS[1] ? 2 : this.charge > LEVELS[0] ? 1 : 0
      if (lv > this.level) { this.level = lv; this.events.push({ type: 'level', level: lv }) }
    } else {
      const turn = turnRate(spec, fast) * smooth(0, 7, fast) * Math.sign(this.speed || 1)
      this.yawRate += (steer * turn - this.yawRate) * damp(9, dt)
      this.yaw += this.yawRate * dt
      const grip = 7.5 - this.puddle * 2
      const slip = this.slip
      this.course += slip * damp(grip, dt)
      // 自回正：出漂移后车头也向行进方向靠，避免整个侧滑角都变成多余的转向
      if (Math.abs(slip) > 0.04) this.yaw -= slip * damp(5, dt)
      this.speed -= Math.abs(this.yawRate) * this.speed * 0.055 * dt
    }
    this.yaw = wrapAngle(this.yaw)
    this.course = wrapAngle(this.course)

    // —— 位移与贴地 ——
    const prevS = this.s
    const step = this.speed * dt
    // 沿坡面前进时水平位移要按坡度折减
    const f = this.track.frame(this.s, this.f)
    const flat = Math.hypot(f.tx, f.tz)
    const cosTo = (Math.sin(this.course) * f.tx + Math.cos(this.course) * f.tz) / flat
    const slope = (f.ty / flat) * cosTo
    const h = this.airborne ? 1 : 1 / Math.sqrt(1 + slope * slope)
    this.x += Math.sin(this.course) * step * h
    this.z += Math.cos(this.course) * step * h
    const p = this.track.project(this.x, this.z, this.s, this.proj)
    this.s = p.s; this.t = p.t
    this.progress += this.track.delta(prevS, p.s)

    if (this.airborne) {
      this.vy -= GRAVITY * dt
      this.y += this.vy * dt
      this.airTime += dt
      if (this.y <= p.ground) {
        // 冲击按相对路面的速度算；落地后接上路面坡度，否则下坡会反复弹起
        const climb = slope * this.speed * h
        const force = Math.max(0, climb - this.vy)
        this.y = p.ground
        this.airborne = false
        this.vy = climb
        this.events.push({ type: 'land', force })
        if (this.airTime > 0.35) this.addEnergy(0.3)
      }
    } else {
      const climb = (p.ground - this.y) / dt
      // 路面下坠比自由落体快出一截时才离地，避免小起伏处反复弹跳
      if (climb < this.vy - GRAVITY * dt - 0.9 && fast > 20) {
        this.airborne = true
        this.airTime = 0
        this.vy -= GRAVITY * dt
        this.y += this.vy * dt
      } else {
        this.y = p.ground
        this.vy = climb
        this.speed -= slope * 7 * dt
      }
    }
    this.collideWalls(dt)
    this.triggers(prevS, dt)
  }

  private collideWalls(dt: number) {
    const f = this.track.frame(this.s, this.f)
    // 车身斜着时外侧角更靠近护栏
    const lim = f.half - 0.35 - lerp(CAR_HALF_WIDTH, CAR_HALF_LENGTH * 0.72, Math.min(1, Math.abs(this.slip) * 1.2))
    const over = Math.abs(this.t) - lim
    if (over <= 0) return
    const side = Math.sign(this.t)
    const rh = Math.hypot(f.rx, f.rz)
    const nx = f.rx / rh, nz = f.rz / rh
    this.x -= nx * side * over; this.z -= nz * side * over
    this.t = side * lim
    let vx = Math.sin(this.course) * this.speed, vz = Math.cos(this.course) * this.speed
    const out = (vx * nx + vz * nz) * side
    if (out <= 0) return
    vx -= nx * side * out * 1.22; vz -= nz * side * out * 1.22
    const sign = this.speed < 0 ? -1 : 1
    const keep = 1 - clamp(out / 60, 0, 0.45)
    this.speed = sign * Math.hypot(vx, vz) * keep
    if (Math.abs(this.speed) > 0.5) this.course = Math.atan2(vx * sign, vz * sign)
    const tangent = Math.atan2(f.tx, f.tz)
    const facing = Math.abs(wrapAngle(this.yaw - tangent)) < Math.PI / 2 ? tangent : tangent + Math.PI
    this.yaw += wrapAngle(facing - this.yaw) * clamp(out / 22, damp(6, dt), 0.55)
    if (out > 3.5) {
      this.events.push({ type: 'wall', force: out, side })
      if (out > 9) { this.combo = 0; this.cancelDrift(); this.boostTime *= 0.4 }
    }
  }

  private triggers(prevS: number, dt: number) {
    this.padCooldown -= dt
    const L = this.track.length
    if (this.airborne) return
    for (const b of this.track.def.boosts) {
      const rel = this.track.delta(b.u * L, this.s)
      if (rel > -1 && rel < PAD_LENGTH && Math.abs(this.t - b.t) < PAD_HALF_WIDTH + 0.6 && this.padCooldown <= 0) {
        this.padCooldown = 1
        this.kick(7, 1.1, 0.8)
        this.events.push({ type: 'pad' })
      }
    }
    for (const u of this.track.def.gates) {
      const at = u * L
      if (this.track.delta(prevS, at) >= 0 && this.track.delta(this.s, at) < 0 && this.speed > 0) {
        this.events.push({ type: 'gate', charged: false })
      }
    }
  }
}

export const PAD_LENGTH = 13
export const PAD_HALF_WIDTH = 2.1

/** 风暴门：每 4 拍里前 2 拍带电，带电时穿过获得一格能量 */
export const gateCharged = (beatPos: number) => ((beatPos % 4) + 4) % 4 < 2

/** 车与车的碰撞：各用前后两个圆近似，沿法线推开并交换法向速度 */
export function collideCars(a: Vehicle, b: Vehicle) {
  const dx = b.x - a.x, dz = b.z - a.z
  if (dx * dx + dz * dz > 30 || Math.abs(a.y - b.y) > 1.6) return
  const R = 1.02, O = 1.12
  let bestPen = 0, nx = 0, nz = 0
  for (const i of [-O, O]) for (const j of [-O, O]) {
    const px = b.x + Math.sin(b.yaw) * j - a.x - Math.sin(a.yaw) * i
    const pz = b.z + Math.cos(b.yaw) * j - a.z - Math.cos(a.yaw) * i
    const d = Math.hypot(px, pz)
    const pen = R * 2 - d
    if (pen > bestPen && d > 1e-4) { bestPen = pen; nx = px / d; nz = pz / d }
  }
  if (bestPen <= 0) return
  a.x -= nx * bestPen * 0.5; a.z -= nz * bestPen * 0.5
  b.x += nx * bestPen * 0.5; b.z += nz * bestPen * 0.5
  const av = vel(a), bv = vel(b)
  const rel = (av[0] - bv[0]) * nx + (av[1] - bv[1]) * nz
  if (rel <= 0) return
  const j = rel * 0.62
  setVel(a, av[0] - nx * j, av[1] - nz * j)
  setVel(b, bv[0] + nx * j, bv[1] + nz * j)
  if (rel > 1.5) {
    a.events.push({ type: 'bump', force: rel })
    b.events.push({ type: 'bump', force: rel })
  }
}

const vel = (v: Vehicle): [number, number] => [Math.sin(v.course) * v.speed, Math.cos(v.course) * v.speed]
function setVel(v: Vehicle, x: number, z: number) {
  const sp = Math.hypot(x, z)
  const back = Math.sin(v.yaw) * x + Math.cos(v.yaw) * z < 0
  v.speed = back ? -Math.min(sp, 6) : sp
  if (sp > 1) {
    const to = back ? Math.atan2(-x, -z) : Math.atan2(x, z)
    // 碰撞不应把行进方向瞬间甩飞
    v.course += clamp(wrapAngle(to - v.course), -0.22, 0.22)
  }
}
