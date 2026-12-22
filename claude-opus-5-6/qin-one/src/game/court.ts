import { Group, Vector3, type IUniform, type PerspectiveCamera } from 'three'
import type { CastId } from '../figures/catalog.ts'
import type { FigureLibrary } from '../figures/index.ts'
import type { FigureKind, FigureMesh } from '../figures/types.ts'
import { FIGURE_POSE, FIGURE_SURFACE } from '../figures/glsl.ts'
import { PIECES } from '../figures/wardrobe.ts'
import type { Monument } from '../monument/types.ts'
import { person, Troupe, type Person } from '../world/people.ts'

const ease = (a: number, b: number, k: number) => a + (b - a) * k

/** 旗语：每一拍左右两旗的举落 */
const SEMAPHORE = [[1, 0], [0, 1], [1, 1], [0.55, 1], [1, 0.55], [0, 0.6], [0.6, 0], [0.55, 0.55]] as const

/** 塔上诸人：始皇、两位西洋学者、信号官、旗手、合唱士兵、鼓手，以及演示门部件的三名士兵 */
export class Court {
  readonly group = new Group()
  readonly emperor: Person
  readonly neumann: Person
  readonly newton: Person
  readonly officer: Person
  /** 演示门部件的三人：入一、入二、出 */
  readonly trio: [Person, Person, Person]
  readonly signals: Person[]
  readonly choir: Person[]
  readonly drummers: Person[]
  /** 目标姿态，按人缓动 */
  private goal = new Map<Person, Partial<Person>>()
  private rates = new Map<Person, number>()
  private signalUntil = 0
  private time = 0
  private singing = 0
  private beatAt = -10
  private readonly soldiers: Troupe
  private readonly troupes: Troupe[]

  constructor(lib: FigureLibrary, m: Monument, shared: Record<string, IUniform>) {
    const glsl = { pose: FIGURE_POSE, surface: FIGURE_SURFACE }
    const make = (k: FigureKind, cap: number, ranges: number[]) => { const t = new Troupe(k, k === 'soldier' ? { whole: lib.soldier, pieces: PIECES.map(id => lib[id]) } : { whole: lib[k] }, glsl, cap, ranges, shared); this.group.add(t.group); return t }
    const at = (v: Vector3, p: Partial<Person>) => person({ x: v.x, y: v.y, z: v.z, yaw: Math.PI, ...p })
    const a = m.anchors
    this.emperor = at(a.emperor, { tint: 4, seed: 0.31, flagR: 1 })
    this.neumann = at(a.neumann, { tint: 5, seed: 0.52, yaw: Math.PI * 0.86 })
    this.newton = at(a.newton, { tint: 6, seed: 0.13, yaw: Math.PI * 1.12 })
    this.officer = person({ x: a.emperor.x + 13.5, y: m.heightAt(a.emperor.x + 13.5, a.emperor.z - 9), z: a.emperor.z - 9, yaw: Math.PI, tint: 7, seed: 0.77, flagR: 3, flagL: 6 })
    // 三人都面朝塔心听令：两名入在前，出在后居中，看着前面两人高举的旗
    const d = a.drill, tri = (x: number, z: number, p: Partial<Person>) => person({ x: d.x + x, y: m.heightAt(d.x + x, d.z + z), z: d.z + z, yaw: 0, tint: 0, ...p })
    this.trio = [tri(-1.35, 0.7, { seed: 0.21 }), tri(1.35, 0.7, { seed: 0.64 }), tri(0, -1.0, { seed: 0.43 })]
    this.signals = a.signals.map((v, i) => at(v, { tint: 7, seed: (i * 0.618) % 1, flagR: 3, flagL: 6, scale: 1.05 }))
    this.choir = a.choir.map((v, i) => at(v, { tint: 1, seed: (i * 0.618) % 1, flagR: 3, flagL: 3 }))
    this.drummers = a.drums.map((v, i) => at(v, { tint: 8, seed: i * 0.23 }))
    const heroes = [[make('emperor', 1, [26, 900]), [this.emperor]], [make('neumann', 1, [26, 900]), [this.neumann]], [make('newton', 1, [26, 900]), [this.newton]], [make('officer', 32, [26, 1600]), [this.officer, ...this.signals]], [make('drummer', 8, [26, 900]), this.drummers]] as [Troupe, Person[]][]
    for (const [t, p] of heroes) t.people = p
    this.soldiers = make('soldier', 1000, [16, 60, 200, 1800])
    this.soldiers.people = [...this.trio, ...this.choir]
    this.troupes = [...heroes.map(h => h[0]), this.soldiers]
    for (const t of this.troupes) for (const p of t.people) this.home.push({ p, v: { ...p } })
  }

  /** 后到的精细级：殿上诸人各自换上，步卒按件换 */
  refine(id: CastId, lod: number, mesh: FigureMesh): void {
    const k = (PIECES as readonly CastId[]).indexOf(id)
    if (k >= 0) this.soldiers.refine(lod, mesh, k); else this.troupes.find(t => t.kind === id)?.refine(lod, mesh)
  }

  private readonly home: { p: Person; v: Person }[] = []
  /** 诸人回到原位，放下旗与剑 */
  rest(): void {
    for (const { p, v } of this.home) Object.assign(p, v)
    this.goal.clear(); this.signalUntil = 0; this.singing = 0
  }

  /** 让某人缓动到给定姿态，rate 越大越快 */
  pose(p: Person, to: Partial<Person>, rate = 4): void { this.goal.set(p, { ...this.goal.get(p), ...to }); this.rates.set(p, rate) }

  /** 旗手打旗语 seconds 秒 */
  signal(seconds: number): void { this.signalUntil = this.time + seconds }
  sing(seconds: number): void { this.singing = this.time + seconds }
  /** 鼓手落槌 */
  strike(): void { this.beatAt = this.time }

  update(dt: number, camera: PerspectiveCamera): void {
    this.time += dt
    const t = this.time
    const active = t < this.signalUntil
    ;[this.officer, ...this.signals].forEach((p, i) => {
      if (this.goal.has(p) && !active) return
      const beat = Math.floor(t * 2.6 - i * 0.045), code = SEMAPHORE[((beat * 2654435761) >>> 7) % SEMAPHORE.length]!
      const k = 1 - Math.exp(-dt * 11)
      p.raiseR = ease(p.raiseR, active ? code[0] : 0, k); p.raiseL = ease(p.raiseL, active ? code[1] : 0, k)
    })
    const s = t < this.singing ? 1 : 0, ks = 1 - Math.exp(-dt * 5)
    for (const p of this.choir) { p.headPitch = ease(p.headPitch, s * (0.16 + 0.05 * Math.sin(t * 7 + p.seed * 6)), ks); p.lean = ease(p.lean, s * -0.06, ks) }
    const since = t - this.beatAt
    this.drummers.forEach((p, i) => { const up = Math.min(1, Math.max(0, (since - 0.05) * 3.4)), hit = since < 0.05 ? 0 : up; if (i % 2) { p.raiseL = hit; p.raiseR = 0.85 } else { p.raiseR = hit; p.raiseL = 0.85 } })
    for (const [p, g] of this.goal) {
      const k = 1 - Math.exp(-dt * (this.rates.get(p) ?? 4))
      let rest = false
      for (const key of Object.keys(g) as (keyof Person)[]) { const v = g[key]!, d = v - p[key]; p[key] += d * k; if (Math.abs(d) > 1e-3) rest = true; else p[key] = v }
      if (!rest) this.goal.delete(p)
    }
    for (const x of this.troupes) x.update(camera)
  }

  /** 三人演示：黑旗为 1。null 为双旗放下 */
  show(which: 0 | 1 | 2, bit: 0 | 1 | null): void {
    this.pose(this.trio[which], { raiseR: bit === 0 ? 1 : 0, raiseL: bit === 1 ? 1 : 0 }, 8)
  }

  /** 引力上托时塔上诸人随之飘起 */
  lift(dt: number, strength: number): void {
    const all = [this.emperor, this.neumann, this.newton, this.officer, ...this.trio, ...this.signals, ...this.choir, ...this.drummers]
    for (const p of all) { p.y += strength * dt * (1.2 + 5 * p.seed); p.yaw += dt * (p.seed - 0.5) * 0.7 * Math.min(1, strength); p.lean += dt * (p.seed - 0.4) * 0.25 * Math.min(1, strength); p.raiseR = ease(p.raiseR, 0.4 + 0.5 * Math.sin(t2(this.time, p.seed)), dt); p.raiseL = ease(p.raiseL, 0.4 + 0.5 * Math.cos(t2(this.time, p.seed)), dt) }
  }
}
const t2 = (t: number, s: number) => t * 1.7 + s * 30
