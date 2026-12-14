import { clamp, dist, type Game, type Ride } from './game'
import { BLOCK, X, Z, closest, type Point } from './world'

export { makeJobProps } from './jobsProps'

// The order doubles as the save-slot order. Only completed jobs are persisted.
export const jobs = [
  { name: '街区出租', detail: '开任意车停稳接客，限时送达', cash: 950, limit: 85 },
  { name: '同城快递', detail: '徒步取件，依次送到两处收件点', cash: 1250, limit: 70 },
  { name: '极速脱围', detail: '驾车穿过路口，摆脱追捕后冲线', cash: 1850, limit: 85 },
  { name: '街头跑酷', detail: '徒步跨栏、蹲过低门再冲线', cash: 1100, limit: 38 },
]

const prompts = {
  pickup: '靠边停稳接客',
  drop: '停稳让乘客下车',
  collect: '徒步拿取包裹',
  deliver: '徒步送件入柜',
  launch: '驾车冲过起点',
  turn: '驾车穿过路口',
  escape: '驾车冲过终点',
  run: '徒步通过起点',
  jump: '起跳跨过矮栏',
  duck: '蹲下穿过低门',
  finish: '徒步冲过终点',
}
type Action = keyof typeof prompts
export type Waypoint = { at: Point; action: Action; yaw: number }

// Choose the street under the player, resolving junctions by heading. A point
// is expressed as a distance along the street and an offset from its centre.
function street(g: Game) {
  const { x, z, yaw } = g.player
  const dx = Math.abs(closest(X, x) - x),
    dz = Math.abs(closest(Z, z) - z)
  const vertical = x > 8 || (dx <= 8 && dz <= 8 ? Math.abs(Math.cos(yaw)) >= Math.abs(Math.sin(yaw)) : dx <= dz)
  const along = vertical ? Z : X,
    across = vertical ? X : Z
  const offset = vertical ? x : z,
    centre = closest(across, offset)
  const dir = (vertical ? Math.cos(yaw) : Math.sin(yaw)) >= 0 ? -1 : 1
  const right = vertical ? -1 : 1
  const side = Math.sign(offset - centre) || dir * right
  const place = (u: number, v: number): Point => (vertical ? { x: v, z: u } : { x: u, z: v })
  return { along, across, dir, right, side, centre, place, u: vertical ? z : x }
}

function route(g: Game, id: number, count: number): Waypoint[] {
  const { along, across, dir, right, side, centre, place, u } = street(g)
  const low = along[0],
    high = along[along.length - 1]
  const heading = (sign: number) => (right === -1 ? (sign < 0 ? 0 : Math.PI) : (-sign * Math.PI) / 2)
  // Stay inside the navigator's 11 m street corridor on both sidewalks.
  const sidewalk = centre + side * 10.92
  // Reserve a whole uninterrupted strip between two crossings. Each hurdle
  // sits between the line of trees at 9.5 m and shop fronts beyond 13 m.
  if (id === 3) {
    const course: Action[] = ['run', 'jump', 'duck', 'jump', 'finish']
    const stride = count % 2 ? 10 : 11
    const span = stride * (course.length - 1)
    let best = Infinity,
      start = 0,
      sign = dir
    for (const block of along.slice(0, -1))
      for (const s of [dir, -dir]) {
        const offset = s < 0 ? span : 0
        const p = clamp(u + s * 14, block + 13 + offset, block + BLOCK - 13 - span + offset)
        const ahead = (p - u) * s
        const cost = Math.abs(ahead - 14) + (ahead < 5 ? 48 : 0) + (s === dir ? 0 : 16)
        if (cost < best) {
          best = cost
          start = p
          sign = s
        }
      }
    return course.map((action, i) => ({
      at: place(start + sign * i * stride, sidewalk),
      action,
      yaw: heading(sign),
    }))
  }

  // Addresses on straight stretches, never at intersections or the parked
  // vehicles near mid-block. At the map boundary turn back into town.
  const courier = id === 1
  const required = courier ? 3 : 1
  const offsets = count % 2 ? [19, 34, 77, 93] : [24, 40, 72, 88]
  const addresses = along.slice(0, -1).flatMap((start) => offsets.map((n) => start + n))
  function stops(sign: number) {
    const list: number[] = []
    const ordered = sign > 0 ? addresses : [...addresses].reverse()
    for (const value of ordered) {
      const gap = list.length ? 42 : courier ? 12 : 24
      if ((value - (list.at(-1) ?? u)) * sign < gap) continue
      if (id === 0) {
        const stop = place(value, centre + right * sign * 5.3)
        if (g.cars.some((c) => !c.traffic && c !== g.driver && dist(c, stop) < 5)) continue
      }
      list.push(value)
      if (list.length === required) break
    }
    return list
  }
  const forward = stops(dir)
  const sign = forward.length === required ? dir : -dir
  const locations = sign === dir ? forward : stops(sign)
  const first = locations[0]
  const yaw = heading(sign)
  if (courier) {
    return locations.map((v, i) => ({
      at: place(v, sidewalk),
      yaw,
      action: i === 0 ? 'collect' : 'deliver',
    }))
  }

  // Right-hand traffic. End on a perpendicular street, varying the block
  // and corner for repeat customers without moving the player or the car.
  const escape = id === 2
  const next = sign > 0 ? Math.ceil(first / BLOCK) : Math.floor(first / BLOCK)
  const crossing = clamp((next + sign * ((count % 2) + (escape ? 1 : 0))) * BLOCK, low, high)
  const length = (escape ? 2 : 1) * BLOCK + 72
  const turn = count % 2 ? 1 : -1
  const end = centre + turn * length
  const bend = end >= across[0] && end <= across[across.length - 1] ? turn : -turn
  const lane = centre + right * sign * 5.3
  const result: Waypoint[] = [{ at: place(first, lane), yaw, action: escape ? 'launch' : 'pickup' }]
  if (escape) result.push({ at: place(crossing, lane), yaw, action: 'turn' })
  result.push({
    at: place(crossing - right * bend * 5.3, centre + bend * length),
    yaw: heading(sign) - (sign * bend * right * Math.PI) / 2,
    action: escape ? 'escape' : 'drop',
  })
  return result
}

export class Jobs {
  id = -1
  private stages: Waypoint[] = []
  private step = 0
  private remaining = 0
  private stopped = 0
  private hint = ''
  private returnToCar = false
  private passengerCar?: Ride

  get current(): Waypoint | undefined {
    return this.stages[this.step]
  }
  get course(): readonly Waypoint[] | undefined {
    return this.id === 3 ? this.stages : undefined
  }
  get taxi() {
    return this.passengerCar
  }
  get goal(): Point | undefined {
    return this.returnToCar ? this.passengerCar : this.current?.at
  }
  get title() {
    return this.id < 0 ? '' : jobs[this.id].name + ' ' + (this.step + 1) + '/' + this.stages.length
  }
  get objective() {
    if (!this.current) return ''
    return (
      (this.hint || prompts[this.current.action]) +
      (this.remaining > 0 ? ' · ' + Math.ceil(this.remaining) + ' 秒' : '')
    )
  }

  start(g: Game, id: number) {
    if (!Number.isInteger(id) || !jobs[id]) return
    this.cancel()
    this.id = id
    this.stages = route(g, id, g.data.jobs?.[id] ?? 0)
    this.hint = this.context(g, this.stages[0].action)
    g.onEvent('start')
    g.say(this.title + ' · ' + this.objective)
  }
  cancel() {
    this.id = -1
    this.stages = []
    this.step = this.remaining = this.stopped = 0
    this.hint = ''
    this.passengerCar = undefined
    this.returnToCar = false
  }
  private context(g: Game, action: Action) {
    if (this.returnToCar) return '乘客在原车，返回上车'
    if (this.id === 0 || this.id === 2) {
      if (!g.driver) return '先上任意车辆'
      if (action === 'escape' && g.level) return '摆脱追捕后冲线'
    } else if (g.driver) return '下车后' + prompts[action]
    return ''
  }
  tick(g: Game, dt: number) {
    const stage = this.current
    if (!stage) return
    if (this.step > 0) this.remaining -= dt
    if (this.step > 0 && this.remaining <= 0) {
      g.say(jobs[this.id].name + '超时 · 可重新接单')
      this.cancel()
      return
    }
    this.returnToCar = !!this.passengerCar && g.driver !== this.passengerCar
    this.hint = this.context(g, stage.action)
    const distance = dist(g.player, stage.at)
    if (this.hint || g.fight.hp <= 0) {
      this.stopped = 0
      return
    }
    switch (stage.action) {
      case 'pickup':
      case 'drop':
        if (distance > 5.5 || Math.abs(g.player.speed) > 1.5) {
          this.stopped = 0
          if (distance < 10) this.hint = '靠近标记后刹停'
          return
        }
        this.hint = '保持停车'
        this.stopped += dt
        if (this.stopped < 0.55) return
        if (stage.action === 'pickup') this.passengerCar = g.driver!
        break
      case 'launch':
      case 'turn':
      case 'escape':
        if (distance > 10) return
        if (stage.action === 'launch') g.alert()
        break
      case 'jump':
        if (distance > 1.75 || (g.fight.hero.lift ?? 0) < 0.36) return
        break
      case 'duck':
        if (distance > 1.65 || (g.fight.hero.crouch ?? 0) < 0.55 || (g.fight.hero.lift ?? 0) > 0.1) return
        break
      default:
        if (distance > 2.1) return
    }

    if (++this.step === this.stages.length) {
      const job = jobs[this.id]
      const counts = jobs.map((_, i) => g.data.jobs?.[i] ?? 0)
      counts[this.id]++
      g.data.jobs = counts
      g.data.cash += job.cash
      this.cancel()
      g.save()
      g.onEvent('win')
      g.say('完成「' + job.name + '」  +$' + job.cash, 4)
      return
    }
    if (this.step === 1) this.remaining = jobs[this.id].limit
    this.stopped = 0
    this.hint = this.context(g, this.stages[this.step].action)
    g.onEvent('gate')
    const message =
      stage.action === 'pickup'
        ? '乘客已上车'
        : stage.action === 'collect'
          ? '已取两件包裹'
          : stage.action === 'deliver'
            ? '第一件已送达'
            : this.title
    g.say(message + ' · ' + this.objective, 2)
  }
}
