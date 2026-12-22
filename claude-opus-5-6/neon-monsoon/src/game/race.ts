import { Pilot, RIVALS, type Driver } from './ai.ts'
import type { BeatClock } from './beat.ts'
import { CARS, type CarSpec } from './cars.ts'
import { clamp, rng, wrapAngle } from './math.ts'
import type { Track } from './track.ts'
import { collideCars, gateCharged, newControls, Vehicle, type Controls } from './vehicle.ts'

export type Mode = 'race' | 'trial'
export type Difficulty = 'easy' | 'normal' | 'hard'

export interface Entrant {
  car: Vehicle
  name: string
  isPlayer: boolean
  pilot: Pilot
  paint: number
  spec: number
  rank: number
  lapTimes: number[]
  lapStart: number
  finish: number | null
}

export interface RaceOptions {
  mode: Mode
  difficulty: Difficulty
  spec: number
  paint: number
  playerName?: string
}

export type RaceEvent =
  | { type: 'count'; n: number }
  | { type: 'go'; perfect: boolean }
  | { type: 'lap'; lap: number; time: number; best: boolean }
  | { type: 'finalLap' }
  | { type: 'finish'; rank: number; time: number }
  | { type: 'rank'; from: number; to: number }

const SCALE: Record<Difficulty, number> = { easy: 0.9, normal: 0.965, hard: 1.015 }
/** 倒计时长度（拍）。发车恰好落在拍点上 */
export const COUNT_BEATS = 4
const STEP = 1 / 120

export class Race {
  readonly track: Track
  readonly opts: RaceOptions
  readonly beat: BeatClock
  readonly entrants: Entrant[] = []
  readonly player: Entrant
  phase: 'grid' | 'running' | 'done' = 'grid'
  time = 0
  events: RaceEvent[] = []
  wrongWay = 0
  /** 由托管端打开：玩家车也交给自动驾驶（演示、完赛后） */
  autopilot = false
  private acc = 0
  private lastCount = -1
  private throttleAt = -1
  private boostLatch = false
  private readonly idle = newControls()

  constructor(track: Track, beat: BeatClock, opts: RaceOptions) {
    this.track = track
    this.beat = beat
    this.opts = opts
    const r = rng(track.def.seed ^ (opts.spec * 97 + opts.paint))
    const field: { d: Driver; spec: number; paint: number; me: boolean }[] = []
    if (opts.mode === 'race') {
      const paints = [0, 1, 2, 3, 4, 5, 6, 7].filter((p) => p !== opts.paint)
      RIVALS.forEach((d, i) => field.push({ d, spec: Math.floor(r() * CARS.length), paint: paints[i % paints.length], me: false }))
    }
    const me = { d: { name: opts.playerName ?? '你', skill: 0.9, lane: 0 }, spec: opts.spec, paint: opts.paint, me: true }
    // 玩家从第 6 位发车，前面有车可追，后面也有压力
    field.splice(Math.min(5, field.length), 0, me)
    field.forEach((e, i) => {
      const car = new Vehicle(track, CARS[e.spec] as CarSpec)
      const row = Math.floor(i / 2)
      const s = field.length === 1 ? -8 : -8 - row * 9 - (i % 2) * 4
      car.place(track.wrap(s), field.length === 1 ? 0 : i % 2 ? 3.6 : -3.6, s)
      this.entrants.push({
        car, name: e.d.name, isPlayer: e.me, pilot: new Pilot(car, e.d), paint: e.paint, spec: e.spec,
        rank: i + 1, lapTimes: [], lapStart: 0, finish: null,
      })
    })
    this.player = this.entrants.find((e) => e.isPlayer)!
  }

  get laps() { return this.track.def.laps }
  lapOf(e: Entrant) { return clamp(Math.floor(e.car.progress / this.track.length) + 1, 1, this.laps) }

  update(dt: number, input: Controls) {
    // 按键沿跨越零个或多个物理步时都只生效一次
    this.boostLatch ||= input.boost
    this.acc = Math.min(this.acc + dt, 0.1)
    while (this.acc >= STEP) {
      this.acc -= STEP
      this.tick(STEP, { ...input, boost: this.boostLatch })
      this.boostLatch = false
    }
  }

  private tick(dt: number, input: Controls) {
    const bp = this.beat.position()
    if (this.phase === 'grid') {
      const n = Math.floor(bp)
      if (n > this.lastCount && n >= 0 && n < COUNT_BEATS) {
        this.lastCount = n
        this.events.push({ type: 'count', n: COUNT_BEATS - n })
      }
      if (input.throttle > 0) { if (this.throttleAt < 0) this.throttleAt = bp } else this.throttleAt = -1
      if (bp < COUNT_BEATS) return
      this.phase = 'running'
      // 最后一拍附近才踩油门 → 完美起步
      const perfect = this.throttleAt > COUNT_BEATS - 0.55
      if (perfect) this.player.car.kick(16, 1.2, 0.9)
      this.events.push({ type: 'go', perfect })
    }
    this.time += dt
    const cars = this.entrants.map((e) => e.car)
    const onBeat = this.beat.onBeat()
    const lead = this.player.car.progress
    for (const e of this.entrants) {
      const human = e.isPlayer && !this.autopilot && e.finish === null
      let c: Controls
      if (human) c = input
      else {
        c = e.pilot.update(dt, cars, onBeat)
        if (!e.isPlayer) {
          // 温和的橡皮筋：离玩家越远修正越多，封顶约 7%
          const gap = clamp((lead - e.car.progress) / 160, -1, 1)
          const skill = 0.9 + e.pilot.driver.skill * 0.1
          e.car.powerScale = SCALE[this.opts.difficulty] * skill * (1 + gap * (gap > 0 ? 0.05 : 0.07))
        }
        if (e.finish !== null) { c.boost = false; c.throttle = Math.min(c.throttle, 0.62) }
      }
      e.car.puddle = puddleAt(this.track, e.car.x, e.car.z, e.car.s)
      e.car.step(dt, this.phase === 'running' ? c : this.idle, onBeat)
      this.drafting(e.car, cars, dt)
      for (const ev of e.car.events) {
        if (ev.type === 'gate' && gateCharged(bp)) { ev.charged = true; e.car.addEnergy(1) }
      }
      this.checkLap(e)
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) collideCars(cars[i], cars[j])

    const before = this.player.rank
    this.rank()
    if (this.player.rank !== before && this.player.finish === null && this.time > 2) {
      this.events.push({ type: 'rank', from: before, to: this.player.rank })
    }
    const p = this.player.car
    const f = this.track.at(this.track.tx, p.s), g = this.track.at(this.track.tz, p.s)
    const facing = Math.abs(wrapAngle(p.yaw - Math.atan2(f, g)))
    this.wrongWay = facing > 2 && p.speed > 4 ? this.wrongWay + dt : 0
  }

  private drafting(car: Vehicle, cars: Vehicle[], dt: number) {
    let hit = false
    if (car.speed > 30) for (const o of cars) {
      if (o === car || o.speed < 25) continue
      const gap = this.track.delta(car.s, o.s)
      if (gap > 3.5 && gap < 26 && Math.abs(o.t - car.t) < 1.9) { hit = true; break }
    }
    const was = car.draft
    car.draft = clamp(car.draft + (hit ? dt * 0.9 : -dt * 1.6), 0, 1)
    if (car.draft > 0.6) {
      car.addEnergy(dt * 0.12)
      if (was <= 0.6) car.events.push({ type: 'draft' })
    }
  }

  private checkLap(e: Entrant) {
    if (e.finish !== null) return
    const done = Math.floor(e.car.progress / this.track.length)
    if (done <= e.lapTimes.length) return
    const time = this.time - e.lapStart
    const best = e.lapTimes.every((t) => time < t)
    e.lapTimes.push(time)
    e.lapStart = this.time
    if (e.isPlayer) this.events.push({ type: 'lap', lap: e.lapTimes.length, time, best })
    if (e.lapTimes.length >= this.laps) {
      e.finish = this.time
      if (e.isPlayer) {
        this.rank()
        this.phase = 'done'
        this.events.push({ type: 'finish', rank: e.rank, time: this.time })
      }
    } else if (e.isPlayer && e.lapTimes.length === this.laps - 1) this.events.push({ type: 'finalLap' })
  }

  private rank() {
    const order = [...this.entrants].sort((a, b) => {
      if (a.finish !== null || b.finish !== null) return (a.finish ?? Infinity) - (b.finish ?? Infinity)
      return b.car.progress - a.car.progress
    })
    order.forEach((e, i) => (e.rank = i + 1))
  }

  /** 名次表；未完赛的按剩余路程估算时间 */
  standings() {
    return [...this.entrants].sort((a, b) => a.rank - b.rank).map((e) => {
      const left = this.laps * this.track.length - e.car.progress
      return { rank: e.rank, name: e.name, isPlayer: e.isPlayer, time: e.finish ?? this.time + left / 54, best: e.lapTimes.length ? Math.min(...e.lapTimes) : null, estimated: e.finish === null }
    })
  }
}

/** 积水分布。渲染端的 GLSL 用同一个公式，画面上看得见的水洼就是真的水洼。 */
export function puddleAt(track: Track, x: number, z: number, s: number) {
  if (track.inTunnel(s)) return 0
  const w = Math.sin(x * 0.071 + Math.sin(z * 0.043) * 1.7) * Math.sin(z * 0.083 + Math.sin(x * 0.057) * 1.9)
  const a = (0.62 - track.def.theme.puddle * 0.2)
  const k = clamp((w - a) / 0.16, 0, 1)
  return k * k * (3 - 2 * k)
}

