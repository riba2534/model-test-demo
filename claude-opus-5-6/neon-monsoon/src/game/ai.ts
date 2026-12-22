import { clamp, lerp, wrapAngle } from './math.ts'
import { newFrame } from './track.ts'
import { DRIFT_BASE, DRIFT_SWING, driftGrip, newControls, turnRate, type Controls, type Vehicle } from './vehicle.ts'

export interface Driver {
  name: string
  /** 0..1，越高越快越准 */
  skill: number
  /** 赛车线上的个人横向偏好（米） */
  lane: number
}

export const RIVALS: Driver[] = [
  { name: '零号雨', skill: 1, lane: 0 },
  { name: 'V-Kestrel', skill: 0.93, lane: -1.2 },
  { name: '阿铂', skill: 0.86, lane: 1.6 },
  { name: '夜班阿默', skill: 0.8, lane: -2.4 },
  { name: 'Lumen_7', skill: 0.72, lane: 2.6 },
  { name: '蓝鲸打捞队', skill: 0.64, lane: -3 },
  { name: '临时工09', skill: 0.55, lane: 3.2 },
]

/** 沿赛车线驾驶。和玩家用同一套 Vehicle 物理，只产出 Controls。 */
export class Pilot {
  readonly car: Vehicle
  readonly driver: Driver
  private readonly c: Controls = newControls()
  private readonly f = newFrame()
  private avoid = 0
  private hold = 0
  private stuck = 0

  constructor(car: Vehicle, driver: Driver) {
    this.car = car
    this.driver = driver
  }

  update(dt: number, others: Vehicle[], onBeat: boolean): Controls {
    const { car, c, driver } = this
    const tr = car.track
    const v = Math.max(8, car.speed)
    c.boost = false

    // 前方慢车：选空的一侧绕过去
    let push = 0
    for (const o of others) {
      if (o === car) continue
      const gap = tr.delta(car.s, o.s)
      const side = car.t - o.t
      if (gap > 0 && gap < 16 && Math.abs(side) < 2.7) push += (side >= 0 ? 1 : -1) * (o.t > 4 ? -1 : o.t < -4 ? 1 : 1) * 3.2 * (1 - gap / 16)
      else if (Math.abs(gap) < 4.6 && Math.abs(side) < 3) push += Math.sign(side || 1) * 1.2
    }
    this.avoid = lerp(this.avoid, clamp(push, -4.5, 4.5), 1 - Math.exp(-4 * dt))

    // 以下角速度都用 yaw 的符号（向左为正）；t 以右为正
    const bendAt = (sec: number) => -tr.at(tr.curv, car.s + v * sec) * v
    const now = bendAt(0.12)
    const soon = (bendAt(0.35) + bendAt(0.6)) / 2
    const later = bendAt(1)

    const f = tr.frame(car.s, this.f)
    const lim = f.half - 3.4
    const aim = clamp(tr.at(tr.line, car.s + v * 0.45) * 0.8 + driver.lane * 0.7 + this.avoid, -lim, lim)
    const heading = wrapAngle(car.course - Math.atan2(f.tx, f.tz))
    const wantHeading = clamp((car.t - aim) * 0.03, -0.24, 0.24)
    const need = now + (wantHeading - heading) * 3.2

    if (car.drifting) {
      const dir = car.driftDir
      this.hold += dt
      c.steer = -clamp(((need * dir) / driftGrip(car) - DRIFT_BASE) / DRIFT_SWING, -1, 1) * dir
      // 松手后行进方向还会朝车头多转一些，所以弯道收尾前就要放
      const ending = soon * dir < 0.45 && later * dir < 0.5
      const done = need * dir < 0.05 || ending
      const waitBeat = driver.skill > 0.7 && car.level > 0 && !onBeat && this.hold < 4 && need * dir > 0.3
      c.drift = !(done && this.hold > 0.3 && !waitBeat)
    } else {
      this.hold = 0
      const turn = clamp(need / turnRate(car.spec, v), -1, 1)
      c.steer = -turn
      const demand = Math.max(Math.abs(now), Math.abs(soon))
      c.drift = demand > turnRate(car.spec, v) * 0.78 && v > 30 && Math.abs(turn) > 0.3 && Math.sign(turn) === Math.sign(soon)
    }

    // 弯心所需转角超出漂移能力时收油
    const over = Math.max(Math.abs(now), Math.abs(soon), Math.abs(later) * 0.92) - lerp(0.98, 1.08, driver.skill)
    c.throttle = over > 0 ? 0.2 : 1
    c.brake = over > 0.18 ? 0.6 : 0

    const straight = Math.abs(soon) < 0.35 && Math.abs(later) < 0.5
    if (car.energy >= lerp(2.6, 1, driver.skill) && straight && car.boostTime <= 0 && !car.drifting && !car.airborne && v > 30) c.boost = true

    this.stuck = Math.abs(car.speed) < 4 ? this.stuck + dt : 0
    if (this.stuck > 2.5) { this.stuck = 0; car.rescue() }
    return c
  }
}
