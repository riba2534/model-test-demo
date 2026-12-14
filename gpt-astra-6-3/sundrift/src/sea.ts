import { Regatta, resolveSeaPoint } from './regatta'
import { avoidRamps } from './regattaHull'
import { gridStart, offshore } from './bay'
import { angle, clamp, dist, type Game, type Keys } from './game'
import type { Point } from './world'

export const winnings = [3600, 2300, 1500, 900]
const inBay = (p: Point) => p.z >= offshore.minZ && p.z <= offshore.maxZ
const shore = 40.65

export class Sea extends Regatta {
  riding = false
  swimming = false
  swimYaw = 0
  private splits: number[] = []
  private vx = 0
  private vz = 0
  finish?: { until: number; place: number; seconds: number; cash: number; record: boolean }
  get active() {
    return this.swimming || this.riding
  }
  boardable(g: Game) {
    const p = g.walker
    return (
      !g.driver &&
      !this.riding &&
      !!g.fight.hp &&
      inBay(p) &&
      p.x >= 35 &&
      (this.swimming || !g.nearby) &&
      !g.fight.opponent
    )
  }
  private enter(g: Game) {
    g.fight.stop()
    g.clearThrows()
    g.paintMode = g.boosting = false
    this.finish = undefined
    this.vx = this.vz = g.walker.speed = g.slip = g.steer = 0
  }
  launch(g: Game, race: boolean) {
    this.enter(g)
    g.firstPerson = false
    this.riding = true
    this.swimming = false
    this.splits = []
    if (race) this.start()
    else this.mount(gridStart.x, gridStart.z, gridStart.yaw)
    g.until = 0
  }
  stop(g: Game) {
    this.cancel()
    this.finish = undefined
    if (this.active) {
      Object.assign(g.walker, { x: 34, z: g.player.z, yaw: Math.PI / 2, speed: 0 })
      g.firstPerson = false
    }
    this.riding = this.swimming = false
    this.boat.speed = this.boat.lift = this.boat.bank = this.boat.pitch = this.boat.steer = 0
    this.boat.boost = false
    this.boat.splash = 0
  }
  toggle(g: Game) {
    if (this.riding) {
      const p = this.boat
      if (Math.abs(p.speed) > 5 || p.lift > 0.2 || this.countdown > 0) return g.say('请先减速停稳，再下艇')
      this.enter(g)
      this.cancel()
      this.riding = false
      this.swimming = true
      Object.assign(g.walker, { x: Math.max(41.8, p.x - 1.55), z: p.z, yaw: Math.PI / 2 })
      resolveSeaPoint(g.walker, 0.5)
      this.swimYaw = g.walker.yaw
      p.speed = p.bank = p.steer = p.pitch = p.lift = 0
      p.boost = false
      g.say('游向沙滩即可上岸')
      g.onEvent('splash')
    } else if (this.boardable(g)) {
      const p = g.walker
      const near = dist(p, this.boat) < 10
      const b = near ? this.boat : { x: Math.max(46, p.x), z: p.z, yaw: -Math.PI * 0.22 }
      this.enter(g)
      // Boarding ends a land route, but preserves a custom pin at sea.
      if (!g.pin || g.pin.x < 41) g.select(-1)
      this.mount(b.x, b.z, b.yaw)
      this.riding = true
      this.swimming = false
      g.onEvent('door')
      g.say('水上摩托 · M 可参加海湾竞速')
    }
  }
  update(g: Game, k: Keys, d: number) {
    if (this.riding) {
      const gate = this.step,
        count = Math.ceil(this.countdown)
      const result = this.tick(d, k)
      if (this.step > gate) this.splits.push(this.elapsed)
      if (result) {
        const { place, seconds } = result
        const cash = winnings[place - 1] ?? 900
        const record = seconds < (g.data.bay?.best ?? Infinity)
        g.data.bay = {
          best: record ? seconds : g.data.bay!.best,
          wins: (g.data.bay?.wins ?? 0) + Number(place === 1),
          splits: record ? this.splits : g.data.bay?.splits,
        }
        g.data.cash += cash
        this.finish = { until: g.time + 7, record, cash, place, seconds }
        g.save()
        g.onEvent('win')
      } else if (this.racing) {
        if (this.step > gate) {
          const previous = g.data.bay?.splits?.[gate]
          if (previous) {
            const diff = this.elapsed - previous
            const gap = Math.abs(diff).toFixed(2)
            g.say(
              gap === '0.00' ? '与个人最佳持平' : '比个人最佳' + (diff < 0 ? '快 ' : '慢 ') + gap + ' 秒',
              1.25
            )
          }
        }
        if (count > 0 && this.countdown <= 0) g.onEvent('start')
        else if (count !== Math.ceil(this.countdown) || gate !== this.step) g.onEvent('gate')
      }
      return
    }
    const p = g.walker
    if (!this.swimming) {
      if (
        g.driver ||
        p.x < shore ||
        !inBay(p) ||
        g.fight.opponent ||
        !g.fight.hp ||
        g.fight.hero.air !== undefined
      )
        return
      const push = -Math.sin(p.yaw) * k.throttle - Math.cos(p.yaw) * k.turn
      if (push <= 0) return
      this.enter(g)
      this.swimming = true
      this.swimYaw = p.yaw
      p.x = 41.08
      g.onEvent('splash')
    }
    if (k.look) g.fight.turn(g, k.look * 2.5 * d)
    const speed = (k.boost ? 5 : 2.65) / Math.max(1, Math.hypot(k.throttle, k.turn))
    const sn = Math.sin(p.yaw),
      cs = Math.cos(p.yaw),
      blend = 1 - Math.exp(-d * 7)
    this.vx += ((-k.throttle * sn - k.turn * cs) * speed - this.vx) * blend
    this.vz += ((-k.throttle * cs + k.turn * sn) * speed - this.vz) * blend
    p.x += d * this.vx
    p.z += d * this.vz
    resolveSeaPoint(p, 0.65)
    // Keep arms and shoulders clear of the parked craft.
    const dx = p.x - this.boat.x,
      dz = p.z - this.boat.z,
      r = Math.hypot(dx, dz)
    if (r < 1.25 && r > 0) {
      p.x += dx * (1.25 / r - 1)
      p.z += dz * (1.25 / r - 1)
    }
    avoidRamps(p, 0.68)
    p.x = Math.min(offshore.maxX, p.x)
    p.z = clamp(p.z, offshore.minZ, offshore.maxZ)
    p.speed = Math.hypot(this.vx, this.vz)
    if (p.speed > 0.2) this.swimYaw += angle(Math.atan2(-this.vx, -this.vz) - this.swimYaw) * blend
    g.fight.hero.phase += d * (1.7 + p.speed * 1.26)
    if (p.x < shore) {
      this.swimming = false
      p.x = 40.45
      p.speed = 0
      g.onEvent('splash')
    }
  }
}
