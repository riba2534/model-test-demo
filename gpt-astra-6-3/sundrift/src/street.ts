import { walks, walkingPose } from './walks'
import { START, type Point } from './world'
import { angle, clamp, dist, type Game, type Keys } from './game'

export type Action =
  'idle' | 'guard' | 'jab' | 'cross' | 'hook' | 'heavy' | 'dodge' | 'hurt' | 'down' | 'rise' | 'flee'
export type Motion = {
  action: Action
  progress: number // normalized 0..1, impact at 0.48, hold down after 0.36
  fighting: boolean
  side: number // -1 is left, +1 right; main striking arm or recoil side
  stride: number // signed forward movement -1..1
  strafe: number // signed side movement -1..1, positive to person's right
  run: number // 0..1
  phase: number // walking phase, radians
  lift?: number // actual height above ground in metres 0..1.02
  air?: number // airborne phase 0..1, absent on ground
  crouch?: number // 0..1
  landing?: number // 0..1, peak on landing
}
export type Pedestrian = Motion & Point & { yaw: number; id: number; style: number; hp: number }
export function motion(): Motion {
  return { action: 'idle', progress: 0, fighting: false, side: 1, stride: 0, strafe: 0, run: 0, phase: 0 }
}
export type Intent = 'light' | 'heavy' | 'dodge'
type Body = Point & { yaw: number }
type Strike = 'jab' | 'cross' | 'hook' | 'heavy'
const duration = {
  jab: 0.36,
  cross: 0.4,
  hook: 0.51,
  heavy: 0.68,
  dodge: 0.42,
  hurt: 0.29,
  down: 3.2,
  rise: 0.95,
}
const attacks: Strike[] = ['jab', 'cross', 'hook']
function striking(a: Action): a is Strike {
  return a === 'jab' || a === 'cross' || a === 'hook' || a === 'heavy'
}
function ready(a: Motion) {
  return a.action === 'idle' || a.action === 'guard'
}
function fallen(a: Motion) {
  return a.action === 'down' || a.action === 'rise'
}
function begin(a: Motion, action: Action, side = 1) {
  a.action = action
  a.progress = 0
  a.side = side
}
function toward(a: Point, b: Point) {
  return Math.atan2(a.x - b.x, a.z - b.z)
}
function walk(p: Body, a: Motion, f: number, s: number, dt: number) {
  const sin = Math.sin(p.yaw),
    cos = Math.cos(p.yaw)
  p.x += (-f * sin + s * cos) * dt
  p.z -= (f * cos + s * sin) * dt
  const v = Math.hypot(f, s)
  const t = 1 - Math.exp(-18 * dt)
  a.stride += (f / Math.max(v, 1.4) - a.stride) * t
  a.strafe += (s / Math.max(v, 1.4) - a.strafe) * t
  a.run += (clamp((v - 1.9) / 3.3, 0, 1) - a.run) * t
  a.phase += Math.min(15, v * 4.7) * dt
}
// Resolve the nearest face of an oriented car instead of always teleporting
// someone at the bonnet to the driver's door.
function constrain(g: Game, p: Point) {
  // The tucked feet clear a little more height than the hips gain during a jump.
  const clearance = p === g.walker ? (g.fight.hero.lift ?? 0) * 1.34 : 0
  g.grid.resolve(p, 0.32, false, clearance)
  for (const c of g.cars) {
    const x = p.x - c.x,
      z = p.z - c.z
    if (Math.abs(x) > 3 || Math.abs(z) > 3) continue
    const cs = Math.cos(c.yaw),
      sn = Math.sin(c.yaw)
    const side = x * cs - z * sn,
      along = x * sn + z * cs
    const w = 1.29 - Math.abs(side),
      l = 2.5 - Math.abs(along)
    if (w <= 0 || l <= 0) continue
    const u = w < l ? (side < 0 ? -w : w) : 0,
      v = w >= l ? (along < 0 ? -l : l) : 0
    p.x += cs * u + sn * v
    p.z += cs * v - sn * u
  }
  g.grid.resolve(p, 0.32, false, clearance)
}

// Keep interactions on the same side of a wall, tree or parked car.
function clearPath(g: Game, a: Point, b: Point, d: number) {
  const steps = Math.ceil(d / 0.24)
  const pt = { x: 0, z: 0 }
  for (let i = 1; i < steps; i++) {
    const x = (pt.x = a.x + ((b.x - a.x) * i) / steps)
    const z = (pt.z = a.z + ((b.z - a.z) * i) / steps)
    constrain(g, pt)
    if (Math.abs(x - pt.x) + Math.abs(z - pt.z) > 0.14) return false
  }
  return true
}

export class Street {
  hero = motion()
  private lateral = 0
  private jumpHeld = false
  private airTime = 0
  private freeLook = 0
  private lastWin = -100
  turn(g: Game, delta: number) {
    if (g.driver || fallen(this.hero)) return
    g.walker.yaw = angle(g.walker.yaw + delta)
    this.freeLook = 0.68
  }
  jump(g: Game) {
    const a = this.hero
    if (
      g.driver ||
      g.sea.active ||
      fallen(a) ||
      a.air !== undefined ||
      a.action === 'hurt' ||
      a.action === 'dodge' ||
      this.stamina < 8
    )
      return
    this.stamina -= 8
    this.airTime = 0
    a.air = 0
    a.crouch = 0
    g.onEvent('jump')
  }
  private elevation(g: Game, k: Keys, dt: number) {
    const a = this.hero
    if (k.jump && !this.jumpHeld) this.jump(g)
    this.jumpHeld = !!k.jump
    a.landing = Math.max(0, (a.landing ?? 0) - dt * 5.4)
    if (a.air !== undefined) {
      this.airTime += dt
      const u = Math.min(1, this.airTime / 0.69)
      a.air = u
      a.lift = 4 * u * (1 - u)
      if (u >= 1) {
        a.air = undefined
        a.landing = 1
        g.onEvent('land')
      }
    }
    const low = k.crouch && a.air === undefined && !a.fighting && !fallen(a)
    a.crouch = (a.crouch ?? 0) + ((low ? 1 : 0) - (a.crouch ?? 0)) * (1 - Math.exp(-dt * 14))
  }
  paths = walks()
  crowd: Pedestrian[] = this.paths.map((p, id) => ({
    ...motion(),
    ...walkingPose(p, 0),
    id,
    style: id,
    hp: 100,
    stride: 1,
  }))
  hp = 100
  stamina = 100
  combo = 0
  wins = 0
  opponent?: Pedestrian
  impact?: Point & { at: number; blocked: boolean; hurt: boolean; heavy: boolean }
  private pending?: Intent
  private buffer = 0
  private freeze = 0
  private relax = 0
  private regen = 0
  private chain = 0
  private next = 0
  private replies = 0
  private defend = 0
  private escape = new Map<Pedestrian, number>()
  private lastPath = -1
  private greeter = this.crowd.find((a) => {
    const path = this.paths[a.id]
    return !path.horiz && path.x > 0 && path.z <= START.z && path.z + path.length > START.z
  })
  constructor() {
    // A resident pauses at the waterfront. After the first encounter they
    // become a regular walker again, even if the player leaves in a car.
    if (this.greeter) Object.assign(this.greeter, { x: 10.98, z: 170.72, yaw: 2.45, stride: 0, style: 22 })
  }
  updatePaths(time: number) {
    for (const a of this.crowd) {
      if (a === this.greeter || a === this.opponent || this.escape.has(a)) continue
      walkingPose(this.paths[a.id], time, a)
    }
    this.lastPath = time
  }
  input(intent: Intent) {
    if (fallen(this.hero)) return
    this.pending = intent
    this.buffer = 0.32
  }
  nearest(g: Game) {
    const p = g.walker
    let best: Pedestrian | undefined,
      d = 6.2
    for (const a of this.crowd) {
      if (Math.abs(a.x - p.x) > d || Math.abs(a.z - p.z) > d || fallen(a)) continue
      const gap = dist(p, a)
      if (g.firstPerson && Math.abs(angle(toward(p, a) - p.yaw)) > 1.08) continue
      if (gap < d && clearPath(g, p, a, gap)) {
        d = gap
        best = a
      }
    }
    return best
  }
  startle(a: Pedestrian) {
    if (a !== this.opponent && !fallen(a)) this.leave(a)
  }
  private leave(a: Pedestrian) {
    if (a === this.greeter) this.greeter = undefined
    this.escape.set(a, 2.5)
    a.fighting = false
    if (!fallen(a)) begin(a, 'flee')
  }
  disengage() {
    const { air, lift, landing, crouch } = this.hero
    this.stop()
    Object.assign(this.hero, { air, lift, landing, crouch })
  }
  stop() {
    if (this.opponent) this.leave(this.opponent)
    this.opponent = undefined
    this.pending = undefined
    this.freeze = this.relax = this.combo = this.chain = 0
    this.lateral = this.freeLook = 0
    Object.assign(this.hero, motion(), { air: undefined, lift: 0, landing: 0, crouch: 0 })
  }
  private engage(g: Game, a: Pedestrian) {
    this.escape.delete(a)
    if (this.greeter === a) this.greeter = undefined
    this.opponent = a
    this.hero.fighting = a.fighting = true
    begin(a, 'idle')
    this.next = 0.84
    this.replies = this.defend = 0
    this.buffer = 1.95
    g.until = 0
    for (const b of this.crowd) {
      if (b !== a && dist(a, b) < 17 && !this.escape.has(b)) this.leave(b)
    }
  }
  private recover(m: Motion, dt: number) {
    if (m.action !== 'down' && m.action !== 'rise') return false
    m.progress += dt / duration[m.action]
    if (m.progress >= 1) begin(m, m.action === 'down' ? 'rise' : 'idle')
    return true
  }
  private bystanders(g: Game, dt: number) {
    if (g.time - this.lastPath >= 1 / 65) this.updatePaths(g.time)
    for (const [a, left] of this.escape) {
      if (this.recover(a, dt)) {
        if (!fallen(a)) {
          a.hp = 100
          begin(a, 'flee')
        }
        continue
      }
      const path = this.paths[a.id],
        dest = walkingPose(path, g.time)
      if (left <= 0 && (dist(a, dest) < 0.16 || dist(a, g.player) > 95)) {
        Object.assign(a, motion(), dest, { hp: 100, stride: 1 })
        this.escape.delete(a)
        continue
      }
      this.escape.set(a, left - dt)
      const dir =
        left > 0
          ? path.horiz
            ? ((a.x > g.player.x ? -1 : 1) * Math.PI) / 2
            : a.z > g.player.z
              ? Math.PI
              : 0
          : toward(a, dest)
      a.yaw += angle(dir - a.yaw) * Math.min(1, dt * 13)
      a.action = left > 0 ? 'flee' : 'idle'
      walk(a, a, left > 0 ? 4.7 : 2.45, 0, dt)
      constrain(g, a)
    }
  }
  private contact(g: Game, player: boolean, action: Strike) {
    const bot = this.opponent
    if (!bot || fallen(bot) || fallen(this.hero)) return
    const from = player ? g.walker : bot,
      to = player ? bot : g.walker
    const victim = player ? bot : this.hero,
      heavy = action === 'heavy'
    const gap = dist(from, to)
    if (gap > (heavy ? 1.31 : 1.21) || victim.action === 'dodge' || !clearPath(g, from, to, gap)) return
    if ((this.hero.lift ?? 0) > 0.56 || Math.abs(angle(toward(from, to) - from.yaw)) > 1.24) return
    const blocked = victim.action === 'guard' && (player ? !heavy : this.stamina >= 9)
    if (!player && blocked) this.stamina = Math.max(0, this.stamina - (heavy ? 20 : 9))
    const damage = blocked ? 0 : player ? { jab: 15, cross: 18, hook: 23, heavy: 33 }[action] : heavy ? 24 : 15
    if (player) {
      bot.hp = Math.max(0, bot.hp - damage)
      if (!blocked) {
        this.combo++
        this.relax = 1.12
        if (this.combo % 2 === 0) this.defend = 0.72
      }
    } else if (!blocked) {
      this.hp = Math.max(0, this.hp - damage)
      this.combo = this.chain = 0
      this.regen = 6
    }
    const ko = bot.hp === 0 || this.hp === 0
    this.freeze = ko ? 0.103 : blocked ? 0.028 : heavy ? 0.076 : 0.049
    g.shake = blocked ? 0.12 : heavy ? 0.72 : 0.42
    g.onEvent(blocked ? 'block' : heavy ? 'slam' : 'punch')
    this.impact = {
      x: to.x * 0.78 + from.x * 0.22,
      z: to.z * 0.78 + from.z * 0.22,
      at: g.time,
      blocked,
      heavy,
      hurt: !player && !blocked,
    }
    if (!blocked) {
      begin(victim, ko ? 'down' : 'hurt', -(player ? this.hero : bot).side)
      if (ko) {
        if (player) {
          this.wins++
          if (g.time - this.lastWin < 45) {
            g.alert()
            g.say('街头冲突升级 · 摆脱追捕')
          } else g.say('击倒对手  ·  累计 ' + this.wins + ' 次', 2.4)
          this.lastWin = g.time
        } else g.say('倒地  ·  正在恢复', 2.4)
        this.leave(bot)
        this.opponent = undefined
        this.pending = undefined
        this.hero.fighting = false
      }
    }
  }
  private animate(g: Game, m: Motion, dt: number, player: boolean) {
    const action = m.action
    if (action === 'guard' || action === 'idle' || action === 'flee' || action === 'down' || action === 'rise')
      return
    const prev = m.progress
    m.progress += dt / (duration[action] * (!player && striking(action) ? 1.43 : 1))
    if (striking(action) && prev < 0.48 && m.progress >= 0.48) this.contact(g, player, action)
    if (m.progress >= 1) begin(m, 'idle')
  }
  private respond(g: Game, bot: Pedestrian, gap: number, dt: number) {
    this.next -= dt
    this.defend -= dt
    bot.yaw += angle(toward(bot, g.walker) - bot.yaw) * Math.min(1, dt * 21)
    if (ready(bot)) {
      if (this.defend > 0) bot.action = 'guard'
      else if (this.next <= 0 && gap < 1.24) {
        this.replies++
        const heavy = this.replies % 3 === 0
        begin(bot, heavy ? 'heavy' : this.replies % 2 === 1 ? 'cross' : 'jab', this.replies % 2 === 1 ? 1 : -1)
        this.next = heavy ? 1.8 : 1.25
        g.onEvent('swing')
      } else bot.action = 'idle'
    }
    const back = bot.action === 'hurt' ? -1.55 * (1 - bot.progress) : 0
    const f = ready(bot) ? clamp((gap - 1.01) * 6, -1, 2.7) : back
    walk(bot, bot, f, ready(bot) && gap < 1.6 ? 0.27 * Math.sin(g.time * 2.2) : 0, dt)
    constrain(g, bot)
    this.animate(g, bot, dt, false)
  }
  tick(g: Game, k: Keys, dt: number) {
    if (this.freeze > 0) {
      this.freeze -= dt
      return
    }
    this.bystanders(g, dt)
    const m = this.hero,
      p = g.walker
    this.regen -= dt
    if (!this.opponent && this.regen <= 0 && !fallen(m)) this.hp = Math.min(100, this.hp + dt * 9)
    if (m.action !== 'guard' && !striking(m.action) && m.action !== 'dodge')
      this.stamina = Math.min(100, this.stamina + dt * 32)
    if (g.driver || g.sea.active) {
      this.jumpHeld = false
      return
    }
    this.elevation(g, k, dt)
    this.freeLook -= dt
    if (k.look) this.turn(g, k.look * 2.5 * dt)
    if (this.recover(m, dt)) {
      p.speed = 0
      if (!fallen(m)) this.hp = 65
      return
    }
    if ((this.relax -= dt) <= 0) this.combo = this.chain = 0
    if ((this.buffer -= dt) <= 0) this.pending = undefined
    const intent = this.pending ?? (k.heavy ? 'heavy' : k.light ? 'light' : undefined)
    const escape = k.boost && !!(k.throttle || k.turn)
    if (intent && intent !== 'dodge' && !this.opponent && ready(m) && !escape) {
      const a = this.nearest(g)
      if (a) {
        this.pending = intent
        this.engage(g, a)
      }
    }
    let bot = this.opponent
    const gap = bot ? dist(p, bot) : Infinity
    if (bot && (gap > 6.7 || escape || (this.freeLook > 0 && Math.abs(angle(toward(p, bot) - p.yaw)) > 1.75))) {
      this.disengage()
      bot = undefined
    }
    if (bot && (this.freeLook <= 0 || intent)) p.yaw += angle(toward(p, bot) - p.yaw) * Math.min(1, dt * 18)
    if (ready(m)) {
      if (intent === 'dodge' && this.stamina >= 19) {
        this.stamina -= 19
        begin(m, 'dodge', k.turn ? -Math.sign(k.turn) : 1)
        this.pending = undefined
        g.onEvent('swing')
      } else if ((k.guard ?? k.brake) && this.stamina >= 9) {
        m.action = 'guard'
      } else {
        m.action = 'idle'
        if (intent && intent !== 'dodge' && !escape && (!bot || gap < 1.15)) {
          const cost = intent === 'heavy' ? 24 : 11
          if (this.stamina >= cost) {
            this.stamina -= cost
            const strike = intent === 'heavy' ? 'heavy' : attacks[this.chain++ % 3]
            begin(m, strike, strike === 'cross' || strike === 'heavy' ? 1 : -1)
            this.pending = undefined
            this.relax = 1.12
            g.onEvent('swing')
          }
        }
      }
    }
    m.fighting = !!bot || m.action !== 'idle' || this.relax > 0
    const speed = (k.boost ? 8.6 : 4.5) * (1 - 0.62 * (m.crouch ?? 0))
    const norm = Math.max(1, Math.hypot(k.throttle, k.turn))
    let f = (k.throttle * speed) / norm,
      s = (-k.turn * speed) / norm
    if (bot) {
      f = (k.throttle * 2.9) / norm
      if (intent && gap > 1.02 && k.throttle >= 0 && !(k.guard ?? k.brake)) f = clamp((gap - 1) * 9, 0, 5.2)
      if (gap < 0.97 && f > 0) f = 0
      s = (-k.turn * 2.42) / norm
    }
    if (m.action === 'guard') {
      f *= 0.45
      s *= 0.48
    }
    if (striking(m.action)) {
      f = bot && m.progress < 0.48 ? clamp((gap - 0.94) * 10, 0, 2.3) : 0
      s = 0
    }
    if (m.action === 'dodge') {
      f = -1.4
      s = m.side * Math.sin(Math.PI * m.progress) * 4.1
    }
    if (m.action === 'hurt') {
      f = -2 * (1 - m.progress)
      s = 0
    }
    const rate = 1 - Math.exp(-dt * (m.fighting ? 36 : m.air !== undefined ? 9 : 23))
    p.speed += (f - p.speed) * rate
    this.lateral += (s - this.lateral) * rate
    walk(p, m, p.speed, this.lateral, dt)
    constrain(g, p)
    this.animate(g, m, dt, true)
    if (bot && this.opponent) this.respond(g, bot, dist(p, bot), dt)
    for (const a of this.crowd) {
      const radius = a === bot ? 0.86 : 0.55
      if (fallen(a) || Math.abs(a.x - p.x) > radius || Math.abs(a.z - p.z) > radius) continue
      const d = dist(a, p)
      if (d >= radius) continue
      const dir = toward(p, a)
      p.x += Math.sin(dir) * (radius - d)
      p.z += Math.cos(dir) * (radius - d)
      constrain(g, p)
    }
  }
}
