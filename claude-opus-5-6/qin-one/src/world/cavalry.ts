import type { Dust } from './dust.ts'
import { person, type Person, type Troupe } from './people.ts'
import { routeTo, sample, SPINE_HALF_M, type Route } from './routes.ts'
import { cellZ, CPU, DISK, DISPLAY } from './board.ts'

/** 沿主驰道成建制行进的马队，匀速，不受执行节奏影响 */
export interface Column { z: number; dir: 1 | -1; speed: number; until: number; riders: Person[]; cols: number; /** 已跑过的步数 */ steps: number }

interface Squad { route: Route; start: number; duration: number; back: boolean; color: number; riders: Person[]; cols: number; done: boolean; at: number; steps: number }

/** 步态随速度：站立 0，慢步 1，快步 2，奔腾 3，之间渐变 */
const gaitAt = (v: number) => v < 1.6 ? v / 1.6 : v < 4 ? 1 + (v - 1.6) / 2.4 : v < 8 ? 2 + (v - 4) / 4 : 3
/** 一个步幅走过的米数，与着色器中支撑相的蹄程相合；奔腾越快步幅越长 */
const strideAt = (v: number) => v < 1.6 ? 1.15 : v < 4 ? 1.15 + (v - 1.6) * 0.354 : v < 8 ? 2 + (v - 4) * 0.62 : Math.min(4.48 + (v - 8) * 0.18, 6.4)
/** 每秒最多的步数：再快就只加位移 */
const MAX_BEAT = 2.9
/** 各马步频略有快慢，同队里不会踩到一个拍子上 */
const beat = (p: Person, steps: number) => (steps * (0.93 + 0.14 * ((p.seed * 7.13) % 1)) + p.seed * 7) * Math.PI * 2

/** 系统总线上的轻骑兵：驰道两侧列队待命，奉令成队出发 */
export class Cavalry {
  private squads: Squad[] = []
  private columns: Column[] = []
  private idle: Person[] = []
  private river: { p: Person; route: Route; s: number; speed: number; lane: number; back: boolean }[] = []
  /** 急流强度 0–1：快速执行时驰道上的骑兵密度 */
  flow = 0
  private readonly o = { x: 0, z: 0, dx: 0, dz: 0 }
  private readonly troupe: Troupe
  private readonly dust: Dust
  /** 最近出发的一队，供镜头跟随 */
  lead: { x: number; z: number; dx: number; dz: number; active: boolean; speed: number } = { x: 0, z: 0, dx: 0, dz: -1, active: false, speed: 0 }

  constructor(troupe: Troupe, dust: Dust) {
    this.troupe = troupe; this.dust = dust
    // 驰道两侧待命的骑兵，面朝道中
    const spans: [number, number][] = [[cellZ(DISPLAY.v + DISPLAY.h + 90), cellZ(CPU.v - 30)], [cellZ(CPU.v + CPU.h + 30), cellZ(DISK.v - 60)]]
    for (const [a, b] of spans) for (let z = a, i = 0; z > b; z -= 3.4, i++) for (const side of [-1, 1]) {
      if (i % 9 === 8) continue
      this.idle.push(person({ x: side * (SPINE_HALF_M - 3.2 + (Math.random() - 0.5) * 0.7), z: z + Math.random() * 0.8, yaw: (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (Math.random() - 0.5) * 0.22, scale: 0.95 + Math.random() * 0.09, tint: 3, flagR: side > 0 ? 3 : 1, flagL: 2, headYaw: Math.random() * 0.6 - 0.3 }))
    }
  }

  /** 派出一队骑兵传送一个字。back 为真时自目的地返回中军。返回里程（米） */
  dispatch(addr: number, start: number, duration: number, back: boolean, color: number, size = 32): number {
    const route = routeTo(addr), cols = 8, riders: Person[] = []
    for (let i = 0; i < size; i++) riders.push(person({ tint: 3, flagR: color, flagL: 2, stride: 3, scale: 0.95 + Math.random() * 0.09 }))
    this.squads.push({ route, start, duration, back, color, riders, cols, done: false, at: 0, steps: 0 })
    return route.length
  }

  /** 行程随时间的分配：起步与到达按真实马速，中段快进 */
  private pace(k: number, length: number, duration: number): number {
    const real = 13 * duration * 0.32
    if (k <= 0) return k * 13 * duration
    if (duration < 2 || length < real * 3) return k * length
    if (k < 0.32) return (k / 0.32) * real
    if (k > 0.68) return length - Math.max(0, (1 - k) / 0.32) * real + Math.max(0, k - 1) * 13 * duration
    const m = (k - 0.32) / 0.36, e = m * m * m * (m * (m * 6 - 15) + 10), a = 13 * duration * 0.36
    // 首尾速度与两端衔接
    return real + a * m * (1 - m) * (1 - 2 * m) + (length - 2 * real) * e
  }

  /** 派一支大队自 z 处沿驰道奔行 seconds 秒。dir 为 1 朝塔，-1 离塔 */
  charge(z: number, dir: 1 | -1, seconds: number, size = 260, speed = 17): Column {
    const riders: Person[] = []
    for (let i = 0; i < size; i++) riders.push(person({ tint: 3, flagR: [3, 1, 3, 6][(i >> 4) & 3]!, flagL: 2, stride: 3, lean: 0.24, yaw: dir > 0 ? 0 : Math.PI, scale: 0.95 + Math.random() * 0.09 }))
    const c: Column = { z, dir, speed, until: seconds, riders, cols: 13, steps: 0 }
    this.columns.push(c)
    return c
  }

  clear(): void { this.squads = []; this.river = []; this.columns = [] }

  update(time: number, clock: number, dt: number): void {
    const out: Person[] = [...this.idle]
    this.lead.active = false
    for (const s of this.squads) {
      const k = (clock - s.start) / s.duration
      if (k < 0) continue
      // 整队出发、整队勒停：队首自队深处起步，末段渐渐收住
      const L = s.route.length, depth = Math.min((Math.ceil(s.riders.length / s.cols) - 1) * 4.6 + 3, L * 0.6)
      const run = (k: number) => depth + this.pace(k, L, s.duration) * (1 - depth / L), head = (k: number) => { const r = (L - run(k)) / 5; return L - (r > 30 ? r : Math.log1p(Math.exp(r))) * 5 }
      const e = Math.max(head(k), 0), speed = (head(k + 0.004) - head(k)) / (0.004 * s.duration)
      if (k > 1.02 && run(k) > L + 30) { s.done = true; continue }
      s.steps += Math.min((e - s.at) / strideAt(speed), MAX_BEAT * dt); s.at = e
      const stride = gaitAt(speed)
      s.riders.forEach((p, i) => {
        const row = Math.floor(i / s.cols), col = i % s.cols - (s.cols - 1) / 2
        const d = e - Math.min(row * 4.6 + Math.abs(col) * 0.5 + p.seed * 1.4, e)
        this.place(p, s.route, s.back ? L - d : d, col * 2.1 + Math.sin(p.seed * 40) * 0.4, s.back)
        p.walk = beat(p, s.steps); p.stride = stride; p.lean = 0.07 * stride
        if (speed > 3 && Math.random() < (dt * 9) / (1 + speed / 30)) this.dust.emit(p.x, 0.15, p.z, 0.7 + Math.random() * 1.3, 1.8 + Math.random(), 0.26)
        out.push(p)
      })
      sample(s.route, s.back ? L - e : e, this.o)
      Object.assign(this.lead, { x: this.o.x, z: this.o.z, dx: s.back ? -this.o.dx : this.o.dx, dz: s.back ? -this.o.dz : this.o.dz, active: k < 1, speed })
    }
    this.squads = this.squads.filter(s => !s.done)
    for (const c of this.columns) {
      c.z += c.dir * c.speed * dt; c.until -= dt; c.steps += c.speed * dt / strideAt(c.speed)
      c.riders.forEach((p, i) => {
        const row = Math.floor(i / c.cols), col = (i % c.cols) - (c.cols - 1) / 2, drift = Math.sin(time * (0.5 + p.seed * 0.5) + p.seed * 50)
        p.x = col * 2.9 + (p.seed - 0.5) * 1.5 + drift * 0.35
        p.z = c.z - c.dir * (row * 4.9 + Math.abs(col) * 0.7 + p.seed * 2.6 + drift * 0.7)
        p.walk = beat(p, c.steps); p.headYaw = drift * 0.15
        if (Math.random() < dt * 2.2) this.dust.emit(p.x, 0.15, p.z, 0.9 + Math.random() * 2, 2.2 + Math.random() * 1.4, 0.3)
        out.push(p)
      })
    }
    this.columns = this.columns.filter(c => c.until > 0)
    // 急流：随机地址间往来的骑兵
    const want = Math.floor(this.flow * 900)
    while (this.river.length < want && this.river.length < 900) {
      const r = Math.random(), addr = r < 0.5 ? Math.floor(Math.random() * 0xf000) : r < 0.86 ? 0xf000 + Math.floor(Math.random() * 3072) : 0xff00
      const route = routeTo(addr)
      this.river.push({ p: person({ tint: 3, flagR: [1, 3, 6, 11, 8][Math.floor(Math.random() * 5)]!, stride: 3 }), route, s: Math.random() * route.length, speed: 60 + Math.random() * 50, lane: (Math.random() - 0.5) * 2, back: Math.random() < 0.5 })
    }
    for (let i = this.river.length - 1; i >= 0; i--) {
      const q = this.river[i]!
      q.s += q.speed * dt
      if (q.s > q.route.length) { if (this.river.length > want) { this.river.splice(i, 1); continue } q.route = routeTo(Math.random() < 0.55 ? Math.floor(Math.random() * 0xf000) : 0xf000 + Math.floor(Math.random() * 3072)); q.s = 0; q.back = Math.random() < 0.5 }
      const half = q.route.length > 800 ? 26 : 10
      this.place(q.p, q.route, q.back ? q.route.length - q.s : q.s, (Math.abs(q.lane) * half * 0.8 + 3) * (q.back ? -1 : 1), q.back)
      q.p.walk = beat(q.p, time * MAX_BEAT * 0.85); q.p.lean = 0.25
      if (Math.random() < dt * 2.4) this.dust.emit(q.p.x, 0.3, q.p.z, 3 + Math.random() * 4, 3.4)
      out.push(q.p)
    }
    this.troupe.people = out
  }

  private place(p: Person, r: Route, s: number, lateral: number, back: boolean): void {
    const o = this.o
    sample(r, s, o)
    // 转弯处内切
    const ax = o.x, az = o.z, dx0 = o.dx, dz0 = o.dz
    sample(r, s + (back ? -7 : 7), o)
    let dx = dx0 + o.dx, dz = dz0 + o.dz
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l
    const g = back ? -1 : 1
    p.x = ax - dz * lateral * g; p.z = az + dx * lateral * g
    const yaw = Math.atan2(dx * g, dz * g)
    let d = yaw - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d))
    p.yaw += Math.abs(d) > 2.4 ? d : d * 0.25
  }
}
