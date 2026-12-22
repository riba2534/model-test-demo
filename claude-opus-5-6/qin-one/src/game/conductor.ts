import type { Sound } from '../audio/types.ts'
import type { Beat, InstrInfo, Job, Machine } from '../sim/types.ts'
import type { Cavalry } from '../world/cavalry.ts'
import type { Formation } from '../world/formation.ts'

/** 演示节奏：auto 由慢到快，其余固定。数值为每条指令的秒数 */
export type Pace = 'auto' | 'beat' | 'steady' | 'quick' | 'rush'
const PACE_SECONDS = { beat: 24, steady: 5.5, quick: 1.3 } as const
/** 「由缓入急」开头几条军令各用多少秒，之后成批执行。讲解用的细，演示用的短 */
export const OVERTURE = { lesson: [24, 5.5, 5.5, 1.3, 1.3, 1.3, 1.3, 1.3, 1.3], brisk: [5.5, 1.3, 1.3, 1.3], none: [] } as const satisfies Record<string, readonly number[]>
/** 成批执行时，旗语每传一人的秒数与两次取样的间隔。波前每秒走约一公里，肉眼正好跟得上 */
const WAVE = { step: 0.001, every: 0.3 }

type Action = { t: number; run: () => void }

/** 把机器的真实执行搬到方阵上：慢时逐个信号传播，快时每帧成批执行并同步旗面 */
export class Conductor {
  clock = 0
  pace: Pace = 'auto'
  job: Job | null = null
  state: 'idle' | 'running' | 'done' | 'fault' = 'idle'
  paused = false
  instr: InstrInfo | null = null
  phase = -1
  /** 当前正以批量方式执行 */
  rushing = false
  /** 旗海的翻动程度 0–1，供音效 */
  activity = 0
  /** 已执行指令中，以门级逐条演示过的条数 */
  shown = 0
  onInstr: ((i: InstrInfo, seconds: number) => void) | null = null
  onPhase: ((phase: number, beat: Beat, seconds: number) => void) | null = null
  onDone: (() => void) | null = null
  onFault: ((why: string) => void) | null = null
  overture: readonly number[] = OVERTURE.lesson
  /** 快速执行的目标总时长（秒） */
  rushSeconds = 16
  readonly machine: Machine
  private readonly f: Formation
  private readonly cavalry: Cavalry
  private readonly sound: Sound
  private queue: Action[] = []
  private busyUntil = 0
  private rushTime = 0
  private lastSync = -1
  private rushed = 0

  constructor(machine: Machine, formation: Formation, cavalry: Cavalry, sound: Sound) {
    this.machine = machine; this.f = formation; this.cavalry = cavalry; this.sound = sound
  }

  start(job: Job): void {
    this.stop()
    this.job = job
    this.machine.load(job)
    this.f.setAllWords(this.machine.ram, this.clock)
    this.machine.takeDirty()
    this.f.setNets(this.machine.syncGates(), this.clock, 0.6)
    this.state = 'running'; this.shown = 0; this.rushTime = 0; this.rushed = 0; this.busyUntil = this.clock + 0.9
    this.f.uniforms.fStep.value = 0.0006
  }

  stop(): void {
    this.queue = []; this.state = 'idle'; this.paused = false; this.job = null; this.phase = -1; this.rushing = false; this.cavalry.flow = 0; this.instr = null
    this.cavalry.clear()
  }

  /** 已执行的比例，按预估条数折算 */
  get progress(): number { return this.job ? this.machine.stats.instructions / this.job.estimate : 0 }

  /** 换节奏。正在细演的一条军令当即落到结果，不必等它演完 */
  setPace(p: Pace): void {
    this.pace = p
    if (this.state !== 'running' || !this.queue.length) return
    this.queue = []; this.cavalry.clear(); this.busyUntil = this.clock
    this.f.setAllWords(this.machine.ram, this.clock); this.f.setNets(this.machine.syncGates(), this.clock, 0.3)
    this.check()
  }

  /** 当前一条指令该用多少秒；返回 0 表示成批执行 */
  private seconds(): number {
    if (this.pace === 'rush') return 0
    if (this.pace !== 'auto') return PACE_SECONDS[this.pace]
    return this.overture[this.shown] ?? 0
  }

  update(dt: number): void {
    if (!this.paused) this.clock += dt
    this.f.uniforms.fClock.value = this.clock
    this.activity += ((this.state === 'running' && !this.paused ? (this.rushing ? 1 : 0.5) : 0.06) - this.activity) * (1 - Math.exp(-dt * 2))
    if (this.paused) return
    while (this.queue.length && this.queue[0]!.t <= this.clock) this.queue.shift()!.run()
    if (this.state !== 'running') { this.cavalry.flow *= Math.exp(-dt * 2); return }
    if (this.clock < this.busyUntil) return
    const s = this.seconds()
    if (s > 0) { this.rushing = false; this.cavalry.flow *= Math.exp(-dt * 3); this.step(s) } else this.rush(dt)
  }

  /** 门级逐拍演示一条指令 */
  private step(seconds: number): void {
    const m = this.machine
    this.instr = m.peek()
    this.f.setNets(m.syncGates(), this.clock, 0)
    this.onInstr?.(this.instr, seconds)
    const beats = m.stepGates()
    this.shown++
    const dirty = m.takeDirty()
    // 六拍按信号稳定所需的人次分配时长，有传令骑兵的拍子另加行程
    const weight = beats.map(b => 0.35 + b.settle / 700 + (b.bus ? (seconds > 10 ? 2.6 : 1.6) : 0)), total = weight.reduce((a, b) => a + b, 0)
    const longest = Math.max(1, ...beats.map((b, i) => (b.settle / weight[i]!) * total))
    const step = (seconds * 0.82) / longest
    this.f.uniforms.fStep.value = step
    this.f.uniforms.fTraceStep.value = Math.min(0.0012, (seconds * 0.1) / 1500)
    let t = this.clock
    beats.forEach((b, i) => {
      const len = (seconds * weight[i]!) / total, at = t, ride = b.bus ? len * 0.42 : 0
      this.queue.push({ t: at, run: () => { this.phase = b.phase; this.onPhase?.(b.phase, b, len); if (seconds > 0.8) this.sound.beat(b.phase, seconds > 4 ? 0.9 : 0.55) } })
      if (b.bus) {
        const { addr, data, kind } = b.bus, write = kind === 'store' || kind === 'disk', color = kind === 'fetch' ? 1 : write ? 3 : 6
        this.queue.push({ t: at, run: () => {
          this.f.setBus(write ? data : 0, addr, at)
          this.cavalry.dispatch(addr, at, ride, false, color, seconds > 3 ? 40 : 24)
          if (!write) this.cavalry.dispatch(addr, at + ride * 1.08, ride, true, color, seconds > 3 ? 40 : 24)
          if (kind === 'disk') this.f.uniforms.fDisk.value.set(at + ride, 1, Math.random() * 0.6 + 0.2, 0.3)
        } })
        if (!write) this.queue.push({ t: at + ride, run: () => this.f.setBus(data, addr, at + ride) })
        if (write) this.queue.push({ t: at + ride, run: () => this.applyDirty(dirty, at + ride) })
      }
      // 读内存的拍子：骑兵带着数据回来之后，中军里的信号才开始变
      const t0 = at + (b.bus && b.bus.kind !== 'store' && b.bus.kind !== 'disk' ? ride * 2 : 0)
      for (let k = 0; k < b.net.length; k++) {
        const net = b.net[k]!, v = b.value[k]!, te = t0 + b.t[k]! * step
        this.queue.push({ t: te, run: () => this.f.setNet(net, v, te) })
      }
      t += len
    })
    this.queue.sort((a, b) => a.t - b.t)
    this.queue.push({ t, run: () => { this.applyDirty(dirty, t); this.check() } })
    this.busyUntil = t + 0.001
  }

  private rush(dt: number): void {
    if (!this.rushing) { this.rushing = true; this.rushTime = 0; this.phase = -1; this.instr = null; this.f.uniforms.fStep.value = WAVE.step; this.f.uniforms.fTraceStep.value = WAVE.step }
    this.rushTime += dt
    const m = this.machine, est = this.job!.estimate
    const cap = Math.max(1, (est / this.rushSeconds) * dt * 1.25)
    const n = Math.max(1, Math.min(cap, est * 0.0002 * Math.exp(this.rushTime * 2.4) + this.rushTime * 2))
    const t0 = performance.now()
    let left = Math.floor(n)
    // 单帧执行不超过 7 毫秒，掉帧时宁可晚些算完
    while (left > 0 && !m.halted && !m.fault && performance.now() - t0 < 7) { const c = Math.min(left, 200000), r = m.run(c); this.rushed += r; left -= Math.max(r, 1) }
    this.applyDirty(m.takeDirty(), this.clock)
    if (this.clock - this.lastSync > WAVE.every || this.clock < this.lastSync) {
      this.lastSync = this.clock
      this.f.setNets(m.syncGates(), this.clock, WAVE.every)
      const p = m.peek(); this.f.setBus((p.word ^ (this.rushed * 2654435761)) >>> 0, p.pc, this.clock)
      if (Math.random() < 0.4) this.f.uniforms.fDisk.value.set(this.clock, 0.8, Math.random(), 0.25)
    }
    this.cavalry.flow = Math.min(1, this.rushTime * 0.3)
    this.check()
  }

  private applyDirty(d: number[] | 'all', t: number): void {
    if (d === 'all') this.f.setAllWords(this.machine.ram, t)
    else for (const a of d) this.f.setWord(a, this.machine.ram[a]!, t)
  }

  private check(): void {
    const m = this.machine
    if (m.fault) { this.state = 'fault'; this.finish(); this.onFault?.(m.fault) }
    else if (m.halted) { this.state = 'done'; this.finish(); this.onDone?.() }
  }

  /** 剧情用：某个信号卡死，全阵随之停住 */
  seize(net: number, value: 0 | 1): void {
    this.queue = []; this.machine.setStuck(net, value)
    this.state = 'fault'; this.finish()
  }

  private finish(): void {
    this.applyDirty(this.machine.takeDirty(), this.clock)
    this.f.setNets(this.machine.syncGates(), this.clock, 0.5)
    this.f.uniforms.fDisk.value.set(this.clock, 1, 0.5, 1.2)
    this.phase = -1; this.rushing = false
  }
}
