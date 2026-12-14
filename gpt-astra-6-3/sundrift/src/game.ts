import { BOUNDS, START, X, Z, closest, onRoad, rng, type Point, type CarType, type Obstacle } from './world'
import { advanceTraffic } from './traffic'
import { Street } from './street'
import { Splash } from './splash'
import { Jobs } from './jobs'
import { nearbyStation } from './garage'
import { Sea } from './sea'
import { gates } from './bay'

export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const angle = (n: number) => Math.atan2(Math.sin(n), Math.cos(n))
const move = (p: Point, yaw: number, d: number) => {
  p.x -= Math.sin(yaw) * d
  p.z -= Math.cos(yaw) * d
}
const point = ([x, z]: number[]) => ({ x, z })
export const routes = [
  {
    name: '海岸冲刺',
    cash: 2400,
    limit: 80,
    pts: [
      [4, 112],
      [4, -112],
      [-3, -225],
      [-224, -228],
      [-335, -222],
      [-331, 2],
      [-220, 5],
      [-4, 4],
    ],
  },
  {
    name: '霓虹街区',
    cash: 3800,
    limit: 100,
    pts: [
      [-108, 224],
      [-113, -4],
      [-336, -4],
      [-451, -2],
      [-452, 225],
      [-558, 220],
      [-556, -223],
      [-336, -220],
      [-114, -220],
    ],
  },
  {
    name: '环岛拉力',
    cash: 6500,
    limit: 150,
    pts: [
      [4, -336],
      [0, -448],
      [-335, -451],
      [-672, -448],
      [-676, -112],
      [-676, 220],
      [-672, 448],
      [-448, 452],
      [-223, 452],
      [0, 448],
      [4, 224],
    ],
  },
].map((r) => ({ ...r, pts: r.pts.map(point) }))
export const tokens = [
  [23, 75],
  [-115, 295],
  [-204, -335],
  [-453, -293],
  [-600, 110],
  [-556, 415],
  [-52, 333],
  [25, -290],
  [-440, 19],
  [-211, 116],
  [-513, -448],
  [-669, -340],
].map(point)
export type Ride = Point & {
  yaw: number
  speed: number
  type: CarType
  color: number
  traffic: boolean
  cruise: number
  hero: boolean
  condition?: number // 0..100, absent = undamaged
}
export type Save = {
  cash: number
  best: number[]
  found: number[]
  paint: number
  jobs?: number[]
  upgrades?: number[]
  driftBest?: number
  bay?: { best: number; wins: number; splits?: number[] }
}
export const newSave = (): Save => ({ cash: 12500, best: [], found: [], paint: 0xff410c })
// Validate browser data before any HUD, route or simulation code uses it.
// A sparse array of best times has nulls after a JSON round trip.
export function restore(value: unknown): Save {
  const data = value as Partial<Save> | null
  if (
    !data ||
    !Array.isArray(data.best) ||
    !Array.isArray(data.found) ||
    typeof data.cash !== 'number' ||
    !Number.isFinite(data.cash) ||
    typeof data.paint !== 'number' ||
    !Number.isInteger(data.paint)
  )
    return newSave()
  const splits = data.bay?.splits
  const valid =
    Array.isArray(splits) &&
    splits.length === gates.length &&
    splits.every((v, i) => Number.isFinite(v) && v > (splits[i - 1] ?? 0))
  const counts = (v: number) => Number.isSafeInteger(v) && v >= 0
  return {
    cash: data.cash,
    paint: data.paint,
    best: data.best.slice(0, routes.length).map((v) => (Number.isFinite(v) && v > 0 ? v : 0)),
    found: [...new Set(data.found.filter((v) => counts(v) && v < tokens.length))],
    jobs: Array.isArray(data.jobs) ? data.jobs.map((v) => (counts(v) ? v : 0)) : [],
    upgrades: Array.isArray(data.upgrades) ? data.upgrades.filter(counts) : [],
    driftBest: data.driftBest !== undefined && counts(data.driftBest) ? data.driftBest : 0,
    ...(data.bay && Number.isFinite(data.bay.best) && data.bay.best > 0 && counts(data.bay.wins)
      ? { bay: { best: data.bay.best, wins: data.bay.wins, ...(valid ? { splits } : {}) } }
      : {}),
  }
}
export type Keys = {
  throttle: number
  turn: number
  brake: boolean
  boost: boolean
  light?: boolean
  heavy?: boolean
  jump?: boolean
  crouch?: boolean
  guard?: boolean
  look?: number
}
export const idle: Keys = { throttle: 0, turn: 0, brake: false, boost: false }
export const paints = [0xff410c, 0x10cfdf, 0xffca08, 0xbf174f, 0x4661f4, 0xf7f9ff, 0x262939]
const makeCar = (x: number, z: number, yaw: number, type: CarType, color: number, cruise = 0): Ride => ({
  x,
  z,
  yaw,
  type,
  color,
  speed: cruise,
  cruise,
  traffic: cruise > 0,
  hero: false,
})

export function roadAnchor(p: Point) {
  const x = closest(X, p.x),
    z = closest(Z, p.z)
  if (p.x > 8 || Math.abs(x - p.x) <= Math.abs(z - p.z)) {
    return { x, z: clamp(p.z, Z[0], Z[Z.length - 1]) }
  }
  return { x: clamp(p.x, X[0], X[X.length - 1]), z }
}
export function mapPin(p: Point) {
  return p.x >= 15 || onRoad(p) ? { ...p } : roadAnchor(p)
}

// A route between two points on this rectangular road network needs at most
// two right-angle turns. Snap only the bends, leaving the endpoints in lane.
export function directions(a: Point, b: Point): Point[] {
  const ax = closest(X, a.x),
    az = closest(Z, a.z),
    bx = closest(X, b.x),
    bz = closest(Z, b.z)
  const lane = 11
  const av = Math.abs(ax - a.x) < lane,
    ah = Math.abs(az - a.z) < lane
  const bv = Math.abs(bx - b.x) < lane,
    bh = Math.abs(bz - b.z) < lane
  if (dist(a, b) < 22 || (av && bv && ax === bx) || (ah && bh && az === bz)) return [b]
  if (a.x >= 11 && b.x >= 11) return [b]
  if ((!av && !ah) || a.x > 11) {
    const start = roadAnchor(a)
    return [start, ...directions(start, b)]
  }
  if ((!bv && !bh) || b.x > 11) {
    const end = roadAnchor(b)
    return [...directions(a, end), b]
  }
  const candidates: Point[][] = []
  if (av && bh) candidates.push([{ x: ax, z: bz }])
  if (ah && bv) candidates.push([{ x: bx, z: az }])
  if (av && bv)
    for (const z of Z)
      candidates.push([
        { x: ax, z },
        { x: bx, z },
      ])
  if (ah && bh)
    for (const x of X)
      candidates.push([
        { x, z: az },
        { x, z: bz },
      ])
  let best = [b],
    cost = Infinity
  for (const turns of candidates) {
    let length = 0,
      prev = a
    for (const q of turns) {
      length += dist(prev, q)
      prev = q
    }
    length += dist(prev, b)
    if (length < cost) {
      best = [...turns.filter((q) => dist(q, a) > 10 && dist(q, b) > 10), b]
      cost = length
    }
  }
  return best
}

export function ground(x: number, z: number) {
  if (onRoad({ x, z })) return 0
  if (x >= 15) return Math.max(-0.26, 0.11 - ((x - 15) * 0.37) / 26)
  return 0.12
}
export function district(p: Point) {
  if (p.x > 41) return '日落湾'
  if (p.x > -12) return p.x >= 15 ? '白沙滩' : '海滨大道'
  if (p.z <= -276) return '北湾金融区'
  if (p.z >= 274) return '日落港'
  if (p.x <= -450) return '西岭大道'
  if (p.x <= -190) return '中央广场'
  return '棕榈街区'
}

// Static geometry is partitioned so that contact and camera tests stay local.
export class Grid {
  cells = new Map<number, Obstacle[]>()
  constructor(items: Obstacle[]) {
    for (const o of items)
      for (let x = Math.floor((o.x - o.hx) / 32); x <= Math.floor((o.x + o.hx) / 32); x++)
        for (let z = Math.floor((o.z - o.hz) / 32); z <= Math.floor((o.z + o.hz) / 32); z++) {
          const k = x * 1000 + z
          if (!this.cells.has(k)) this.cells.set(k, [])
          this.cells.get(k)!.push(o)
        }
  }
  resolve(p: Point, r: number, view = false, clearance = 0) {
    const x0 = p.x,
      z0 = p.z
    if (!view) {
      p.x = clamp(p.x, BOUNDS.minX + r, BOUNDS.maxX - r)
      p.z = clamp(p.z, BOUNDS.minZ + r, BOUNDS.maxZ - r)
    }
    for (let x = Math.floor((x0 - r) / 32); x <= Math.floor((x0 + r) / 32); x++)
      for (let z = Math.floor((z0 - r) / 32); z <= Math.floor((z0 + r) / 32); z++) {
        const obs = this.cells.get(x * 1000 + z)
        if (!obs) continue
        for (const o of obs) {
          if (view && Math.max(o.hx, o.hz) < 2) continue
          if (o.height !== undefined && clearance >= o.height) continue
          const dx = p.x - o.x,
            dz = p.z - o.z
          const px = o.hx + r - Math.abs(dx),
            pz = o.hz + r - Math.abs(dz)
          if (px <= 0 || pz <= 0) continue
          if (px < pz) p.x += dx < 0 ? -px : px
          else p.z += dz < 0 ? -pz : pz
        }
      }
    return p.x !== x0 || p.z !== z0
  }
}
// Minimum separating axis of the two cars' oriented footprints.
export function contact(a: Ride, b: Ride) {
  const dx = a.x - b.x,
    dz = a.z - b.z
  const c = Math.abs(Math.cos(a.yaw - b.yaw)),
    s = Math.abs(Math.sin(a.yaw - b.yaw))
  let x = 0,
    z = 0,
    depth = Infinity
  for (const p of [a, b]) {
    const cx = Math.cos(p.yaw),
      sn = Math.sin(p.yaw)
    const side = dx * cx - dz * sn,
      along = dx * sn + dz * cx
    const width = 0.99 * (1 + c) + 2.26 * s - Math.abs(side)
    const length = 2.26 * (1 + c) + 0.99 * s - Math.abs(along)
    if (width <= 0 || length <= 0) return null
    if (width < depth) {
      depth = width
      x = side >= 0 ? cx : -cx
      z = side >= 0 ? -sn : sn
    }
    if (length < depth) {
      depth = length
      x = along >= 0 ? sn : -sn
      z = along >= 0 ? cx : -cx
    }
  }
  return { x, z, depth }
}
export class Game {
  sea = new Sea()
  fight = new Street()
  splash = new Splash()
  jobs = new Jobs()
  get driving() {
    return !!this.driver || this.sea.riding
  }
  startBay(race: boolean) {
    this.select(-1)
    this.calm()
    if (this.driver) this.driver.speed = 0
    this.driver = null
    if (!this.fight.hp) this.fight.hp = 65
    this.sea.launch(this, race)
  }
  startJob(id: number) {
    if (this.sea.active) this.returnToCoast()
    this.select(-1)
    this.jobs.start(this, id)
  }
  headlights = true
  horn() {
    if (!this.driver) return
    this.onEvent('horn')
    for (const a of this.fight.crowd) {
      if (dist(this.driver, a) < 13) this.fight.startle(a)
    }
  }
  firstPerson = false
  paintMode = false
  toss = 0 // 1 at release, decays to zero over .37 seconds
  cars: Ride[] = []
  police: Ride[] = []
  driver: Ride | null
  owned: Ride
  walker = { ...START, speed: 0 }
  drift = 0
  private straight = 0
  private updateDrift(dt: number) {
    const c = this.driver
    if (!c || this.immunity > 0 || this.jobs.id >= 0 || (this.selected >= 0 && this.step > 0)) {
      this.drift = this.straight = 0
      return
    }
    const sideways = Math.abs(Math.sin(this.slip))
    if (sideways > 0.135 && c.speed > 8 && onRoad(c)) {
      this.drift += dt * c.speed
      this.straight = 0
    } else if (this.drift > 0 && (this.straight += dt) > 0.94) {
      const length = Math.floor(this.drift)
      this.drift = this.straight = 0
      if (length < 6) return
      const cash = Math.min(450, 10 * length)
      this.data.cash += cash
      this.data.driftBest = Math.max(length, this.data.driftBest ?? 0)
      this.save()
      this.onEvent('coin')
      this.say('漂移 ' + length + ' 米  ·  +$' + cash, 1.8)
    }
  }
  steer = 0
  slip = 0
  nitro = 1
  boosting = false
  time = 0
  shake = 0
  heat = 0
  custody = 0
  immunity = 0
  selected = 0
  step = 0
  elapsed = 0
  pin: Point | null = null
  message = ''
  until = 0
  grid: Grid
  onEvent: (
    kind:
      | 'impact'
      | 'coin'
      | 'win'
      | 'start'
      | 'alert'
      | 'door'
      | 'gate'
      | 'swing'
      | 'block'
      | 'slam'
      | 'punch'
      | 'jump'
      | 'land'
      | 'horn'
      | 'splash'
  ) => void = () => {}
  save = () => {}
  constructor(
    public data = newSave(),
    obstacles: Obstacle[] = []
  ) {
    this.grid = new Grid(obstacles)
    const hero = makeCar(START.x, START.z, 0, 'sport', data.paint)
    this.driver = this.owned = hero
    hero.hero = true
    this.cars.push(hero)
    const random = rng(741)
    const colors = [0xf1e5c8, 0x83939a, 0x08599b, 0xedb83a, 0x303d51, 0xf6f3eb, 0x962731, 0x139596]
    const traffic = (x: number, z: number, yaw: number) => {
      const r = random()
      this.cars.push(
        makeCar(
          x,
          z,
          yaw,
          r < 0.17 ? 'taxi' : r < 0.46 ? 'suv' : r < 0.9 ? 'sedan' : 'sport',
          colors[Math.floor(random() * colors.length)],
          9 + random() * 6
        )
      )
    }
    for (const x of X)
      for (let j = 0; j < 5; j++) {
        const lane = j % 2 ? 2 : -2
        traffic(x + lane, -410 + 176 * j + random() * 62, lane > 0 ? 0 : Math.PI)
      }
    for (const z of Z)
      for (let j = 0; j < 3; j++) {
        const lane = j % 2 ? 2 : -2
        traffic(-645 + j * 207 + random() * 90, z + lane, lane > 0 ? -Math.PI / 2 : Math.PI / 2)
      }
    traffic(-2, 56, Math.PI)
    this.cars.push(makeCar(-6.58, 152, Math.PI, 'sport', 0x1ba5c4), makeCar(6.6, 210, 0, 'suv', 0xf1e5db))
    for (const x of X.slice(0, -1))
      for (const z of [-393, -169, 57, 281]) {
        const side = x === -112 || x === -560 ? -1 : 1
        this.cars.push(
          makeCar(
            x + side * 6.6,
            z,
            side === 1 ? 0 : Math.PI,
            random() < 0.48 ? 'sport' : 'sedan',
            colors[Math.floor(random() * colors.length)]
          )
        )
      }
  }
  startOnFoot() {
    this.driver = null
    Object.assign(this.walker, { x: 7.49, z: 174.36, yaw: 0, speed: 0 })
  }
  clearThrows() {
    this.splash.balls.length = this.splash.bursts.length = 0
    this.splash.scored = this.splash.last = -10
    this.toss = this.splash.streak = 0
  }
  returnToCoast() {
    this.fight = new Street()
    this.select(0)
    this.startOnFoot()
    this.until = 0
  }
  get player() {
    return this.sea.riding ? this.sea.boat : this.driver || this.walker
  }
  get goal() {
    return (
      this.sea.goal ??
      this.jobs.goal ??
      this.pin ??
      (this.driver || this.step ? routes[this.selected]?.pts[this.step] : undefined)
    )
  }
  get level() {
    return Math.ceil(this.heat / 12)
  }
  say(s: string, seconds = 2.6) {
    this.message = s
    this.until = this.time + seconds
  }
  get nearby() {
    let nearest: Ride | undefined,
      d = 5.8
    for (const c of this.cars) {
      const r = dist(this.player, c)
      if (r < d) {
        nearest = c
        d = r
      }
    }
    return nearest
  }
  private calm() {
    this.heat = this.custody = 0
    this.police.length = 0
  }
  alert() {
    if (!this.level) this.onEvent('alert')
    this.heat = Math.min(60, Math.max(12, this.heat + 11))
    const n = Math.min(3, this.level)
    while (this.police.length < n) {
      const p = this.player,
        i = this.police.length
      const c = makeCar(p.x, p.z, p.yaw, 'police', 0xffffff)
      move(c, p.yaw, -(32 + i * 15))
      c.x = clamp(c.x, -672, 0)
      c.z = clamp(c.z, -448, 448)
      if (!onRoad(c)) {
        if (Math.abs(c.x - closest(X, c.x)) < Math.abs(c.z - closest(Z, c.z))) c.x = closest(X, c.x)
        else c.z = closest(Z, c.z)
      }
      this.police.push(c)
    }
  }
  switchCar() {
    if (this.fight.hp <= 0 || this.fight.hero.air !== undefined) return
    if (this.sea.riding || this.sea.boardable(this)) return this.sea.toggle(this)
    const c = this.driver
    if (c) {
      if (Math.abs(c.speed) > 7) {
        this.say('请先刹车，再下车')
        return
      }
      const p = this.walker
      for (const side of [-1, 1]) {
        p.x = c.x
        p.z = c.z
        p.yaw = c.yaw
        p.speed = 0
        move(p, c.yaw + (side * Math.PI) / 2, 1.95)
        this.grid.resolve(p, 0.32)
        if (dist(p, c) > 1.45) break
      }
      c.speed = 0
      this.driver = null
      this.slip = this.steer = 0
      this.boosting = false
      this.until = 0
    } else {
      const next = this.nearby
      if (!next) {
        this.say('靠近车辆后再上车')
        return
      }
      this.fight.stop()
      this.firstPerson = this.paintMode = false
      next.traffic = false
      this.driver = next
      if (next.cruise) {
        next.cruise = 0
        this.alert()
        this.say('接管了路人车辆 · 摆脱追捕')
      } else this.until = 0
    }
    this.onEvent('door')
  }
  private clearSpawn() {
    const p = this.player
    const start = { x: p.x, z: p.z }
    for (const d of [0, -6, 6, -12, 12, -18, 18]) {
      Object.assign(p, start)
      move(p, p.yaw, d)
      if (!onRoad(p)) continue
      if (!this.cars.some((c) => c !== p && dist(c, p) < 5.5 && (this.driver ? contact(this.driver, c) : true)))
        return
    }
    Object.assign(p, start)
  }
  reset() {
    if (!this.fight.hp) return
    if (this.sea.racing) {
      this.sea.reset()
      this.say('已回到航道', 1)
      return
    }
    if (this.sea.active) {
      this.sea.stop(this)
      this.say('已返回白沙滩')
      return
    }
    this.fight.stop()
    const p = this.player
    const x = closest(X, p.x),
      z = closest(Z, p.z)
    if (Math.abs(x - p.x) <= Math.abs(z - p.z)) {
      p.yaw = p.z < -426 ? Math.PI : p.z > 426 ? 0 : Math.cos(p.yaw) > 0 ? 0 : Math.PI
      p.x = x + 5.25 * Math.cos(p.yaw)
      p.z = clamp(p.z, -437, 437)
    } else {
      p.yaw =
        p.x < -650 ? -Math.PI / 2 : p.x > -22 ? Math.PI / 2 : Math.sin(p.yaw) > 0 ? Math.PI / 2 : -Math.PI / 2
      p.z = z - 5.25 * Math.sin(p.yaw)
      p.x = clamp(p.x, -660, -12)
    }
    this.clearSpawn()
    p.speed = this.steer = this.slip = 0
    this.immunity = 1
    this.say('已返回公路')
  }
  select(id: number) {
    this.jobs.cancel()
    if (id >= 0) this.sea.stop(this)
    else if (this.sea.racing || this.sea.finish) {
      this.sea.cancel()
      this.sea.finish = undefined
    }
    this.pin = null
    this.selected = id
    this.step = this.elapsed = 0
    if (id < 0) {
      if (this.fight.hp > 0) this.fight.stop()
      this.say('自由探索')
      return
    }
    this.fight.stop()
    if (this.fight.hp === 0) this.fight.hp = 65
    this.firstPerson = this.paintMode = false
    this.clearThrows()
    const start = routes[id].pts[0]
    if (this.driver) this.driver.speed = 0
    const p = (this.driver = this.owned)
    Object.assign(p, { x: closest(X, start.x) + 5.16, z: start.z + 59.9, yaw: 0, speed: 0 })
    this.clearSpawn()
    this.slip = this.steer = 0
    this.nitro = 1
    this.calm()
    this.immunity = 1
    this.say(routes[id].name + ' · 通过起点开始计时')
  }
  private hit(strength: number, traffic = false) {
    if (this.immunity > 0 || strength < 3) return
    this.immunity = 0.65
    this.shake = Math.min(1, strength / 22)
    this.onEvent('impact')
    if (this.driver) {
      const c = this.driver,
        previous = c.condition ?? 100
      const loss = Math.min(35, strength * 0.79) * (this.data.upgrades?.includes(1) ? 0.5 : 1)
      c.condition = Math.max(0, previous - loss)
      if (previous > 35 && c.condition <= 35) this.say('车辆受损 · 前往修车站恢复动力')
    }
    if (traffic && strength > 8) {
      this.alert()
      this.say('交通事故 · 摆脱追捕')
    }
  }
  private drive(d: number, k: Keys) {
    const p = this.driver!
    const v = Math.abs(p.speed)
    const throttle = k.throttle
    this.boosting = k.boost && throttle > 0 && p.speed >= 0 && this.nitro > 0
    const drain = this.data.upgrades?.includes(2) ? 0.162 : 0.27
    this.nitro = clamp(this.nitro + d * (this.boosting ? -drain : k.boost ? 0 : 0.091), 0, 1)
    const engine = this.data.upgrades?.includes(0) ? 1.18 : 1
    const condition = 0.46 + 0.54 * Math.min(1, (p.condition ?? 100) / 60)
    const power = (p.type === 'sport' ? 1 : p.type === 'suv' ? 0.79 : 0.87) * condition * engine
    const braking = throttle * p.speed < 0
    const drag =
      0.0046 * v * v + 1.08 + (throttle ? 0 : 0.85) + (k.brake ? 13 : 0) + (!onRoad(p) ? v * 0.72 : 0)
    p.speed = Math.sign(p.speed) * Math.max(0, v - d * drag)
    if (!k.brake)
      p.speed += d * throttle * (braking ? 25 : throttle < 0 ? 8 : power * 14.8 + (this.boosting ? 22 : 0))
    p.speed = clamp(p.speed, -13, this.boosting ? 74 : Math.max(54 * power, v - 7 * d))
    this.steer += (k.turn - this.steer) * (1 - Math.exp(-d * 10))
    const yawRate =
      this.steer * Math.sign(p.speed) * Math.min(1, v / 6) * (k.brake ? 2.42 : 1.98 / (1 + v * 0.022))
    p.yaw += yawRate * d
    this.slip +=
      (yawRate * (k.brake ? 0.36 : 0.043) * Math.min(1, v / 16) - this.slip) *
      (1 - Math.exp(-d * (k.brake ? 4 : 6)))
    const heading = p.yaw - this.slip
    move(p, heading, p.speed * d)
    let impact = 0
    for (const offset of [-1.24, 0, 1.24]) {
      const h = { x: p.x, z: p.z }
      move(h, p.yaw, offset)
      const x = h.x,
        z = h.z
      if (this.grid.resolve(h, 0.96)) {
        const dx = h.x - x,
          dz = h.z - z
        p.x += dx
        p.z += dz
        impact = Math.max(impact, Math.abs(dx * Math.sin(heading) + dz * Math.cos(heading)))
      }
    }
    if (impact > 0.001) {
      const severity = impact / d
      this.hit(Math.min(severity, v))
      if (severity > v * 0.5) {
        p.speed *= -0.18
        this.slip = 0
      } else p.speed *= 1 - 0.6 * d
    }
    for (const c of this.cars) {
      if (c === p || Math.abs(p.x - c.x) > 5 || Math.abs(p.z - c.z) > 5) continue
      const hit = contact(p, c)
      if (!hit) continue
      p.x += hit.x * hit.depth
      p.z += hit.z * hit.depth
      const towards = (hit.x * Math.sin(heading) + hit.z * Math.cos(heading)) * p.speed
      const rel = towards - (hit.x * Math.sin(c.yaw) + hit.z * Math.cos(c.yaw)) * c.speed
      if (towards > 0) {
        this.hit(rel, true)
        if (towards > Math.abs(p.speed) * 0.52) p.speed *= -0.22
        else p.speed *= 1 - 0.7 * d
      }
    }
  }
  private chase(d: number) {
    const p = this.player
    let close = false
    for (const c of this.police) {
      const distance = dist(p, c)
      const q = distance < 24 ? p : directions(c, p)[0]
      const target = Math.atan2(c.x - q.x, c.z - q.z)
      c.yaw += clamp(angle(target - c.yaw), -d * 2.9, d * 2.9)
      c.speed += (clamp(distance * 0.8, 0, 21 + this.level * 3) - c.speed) * d * 2
      const gap = distance - (this.driver ? 5.1 : 3.2)
      if (gap > 0) move(c, c.yaw, Math.min(gap, c.speed * d))
      else if (distance > 0.01) move(c, target, gap)
      else move(c, c.yaw, -5.1)
      this.grid.resolve(c, 1.48)
      if (distance < 7 && Math.abs(p.speed) < 3) close = true
    }
    this.custody = clamp(this.custody + d * (close ? 1 : -2), 0, 4)
    if (this.custody >= 4) {
      this.data.cash = Math.max(0, this.data.cash - 500)
      this.save()
      this.calm()
      this.step = this.elapsed = 0
      if (this.jobs.id === 2) this.jobs.cancel()
      this.reset()
      this.say('被拦截 · 罚款 $500', 4)
    } else if ((this.heat = Math.max(0, this.heat - (close ? 0 : d))) === 0) {
      this.calm()
      this.say('已摆脱追捕')
    }
  }
  private objectives(d: number) {
    const p = this.player,
      goal = this.goal
    for (let i = 0; i < tokens.length; i++)
      if (!this.data.found.includes(i) && dist(p, tokens[i]) < 3.8) {
        this.data.found.push(i)
        this.data.cash += 500
        this.save()
        this.say('发现日落徽章  ' + this.data.found.length + ' / ' + tokens.length + '   +$500')
        this.onEvent('coin')
      }
    if (this.sea.racing) return
    if (this.jobs.id >= 0) {
      this.jobs.tick(this, d)
      return
    }
    if (!goal) return
    if (this.pin) {
      if ('kind' in this.pin ? nearbyStation(this) === this.pin : dist(p, goal) < 8) {
        this.pin = null
        this.say('已抵达目的地')
        this.onEvent('gate')
      }
      return
    }
    const r = routes[this.selected]
    if (this.step > 0) {
      this.elapsed += d
      if (this.elapsed > r.limit) {
        this.say('挑战超时 · 可在地图中重试')
        this.step = this.elapsed = 0
        return
      }
    }
    if (this.driver && dist(p, goal) < 11.9) {
      if (++this.step === r.pts.length) {
        this.data.cash += r.cash
        this.data.best[this.selected] = Math.min(this.elapsed, this.data.best[this.selected] || Infinity)
        this.save()
        this.onEvent('win')
        this.say('完成「' + r.name + '」  ' + this.elapsed.toFixed(2) + ' 秒   +$' + r.cash, 5)
        this.step = this.elapsed = 0
        this.selected = (this.selected + 1) % routes.length
      } else {
        this.onEvent(this.step === 1 ? 'start' : 'gate')
        if (this.step === 1) this.say('计时开始 · 穿过金色检查点', 1.8)
        this.nitro = Math.min(1, this.nitro + 0.2)
      }
    }
  }
  tick(d: number, k: Keys) {
    this.time += d

    this.immunity = Math.max(0, this.immunity - d)
    this.shake *= Math.exp(-6 * d)
    advanceTraffic(this.cars, this.player, this.time, d)
    if (this.driver) this.drive(d, k)
    this.updateDrift(d)
    this.fight.tick(this, k, d)
    this.sea.update(this, k, d)
    this.splash.tick(this, d)
    if (this.level) this.chase(d)
    this.objectives(d)
  }
}
