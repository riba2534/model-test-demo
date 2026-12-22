import { BANK_CELLS, BANK_PITCH, BOARD_M, CELLS, CPU, CPU_W, DISK, DISPLAY, PIXEL_CELLS, RAM_V, WORD_CELLS, wordCell } from '../world/board.ts'
import { OP_COST } from './calibration.ts'
import { Op, describe, faultText } from './isa.ts'
import { FB_ADDR, FB_WORDS, Gate, IO_DISK, Phase } from './types.ts'
import type { Beat, BusTransfer, Chip, InstrInfo, Job, Machine, Stats } from './types.ts'

const NONE = 0xffff
/** 时间轮的格数，须大于最长的一条传令队列 */
const WHEEL = 8192
/** 一个节拍里最多处理这么多次抵达，防止网表出错时无休止地振荡 */
const MAX_EVENTS = 2_000_000
/** 有人举错旗时 run 只能按门级逐条执行，每次最多走这么多条 */
const STUCK_BATCH = 256
const DIRTY_LIMIT = 8192

export const REACTION_S = 0.25
export const RIDER_MPS = 12

const METRE = BOARD_M / CELLS
const MID = CELLS / 2
/** 中军远边到外存近边 */
const DISK_CELLS = DISK.v - (CPU.v + CPU.h)

/** 中军到各字所在营地的单程（站位数）。只走驰道与各行营前的横街，近处的营从中军近边出发，两侧的从侧边，远处的从远边 */
const reachOf = (() => {
  let table: Float64Array | null = null
  return () => {
    if (table) return table
    table = new Float64Array(65536)
    for (let a = 0; a < 65536; a++) {
      const i = a - FB_ADDR
      if (i >= 0 && i < FB_WORDS) {
        table[a] = CPU.v - (DISPLAY.v + DISPLAY.h) + Math.abs(DISPLAY.u + ((i & 31) + 0.5) * 8 * PIXEL_CELLS - MID)
        continue
      }
      const u = wordCell(a).u + WORD_CELLS / 2, street = RAM_V + (a >>> 13) * BANK_PITCH + BANK_CELLS + 16
      const beside = street > CPU.v && street < CPU.v + CPU.h
      table[a] = beside ? Math.abs(u - MID) - CPU.w / 2 + Math.abs(street - (CPU.v + CPU.h / 2))
        : Math.abs(u - MID) + (street <= CPU.v ? CPU.v - street : street - CPU.v - CPU.h)
    }
    return table
  }
})()

/** 门级网表：事件驱动，信号从源头翻转到各门的入，要走过真实的传令队列 */
class GateSim {
  readonly chip: Chip
  readonly value: Uint8Array
  /** 每个信号的队列总人数与最远一人的距离 */
  readonly crowd: Uint32Array
  readonly reach: Uint16Array
  private readonly pinValue: Uint8Array
  private readonly pinDelay: Uint16Array
  private readonly fanStart: Uint32Array
  private readonly fanPin: Uint16Array
  /** 三态门在总线上的并入点距源头的人数；其他门为 0 */
  private readonly offset: Uint16Array
  /** 三态门当前的主张：0、1 或 2（偃旗） */
  private readonly claim: Uint8Array
  private readonly votes0: Int16Array
  private readonly votes1: Int16Array
  private readonly shared: Uint8Array
  private readonly lastFlip: Int32Array
  private readonly driver: Int32Array
  /** 锁存器成对的两名与非：[旗, 反旗] */
  readonly pairs: [number, number][] = []
  readonly inverse: Map<number, number> = new Map()
  private readonly pinned: Uint8Array
  private readonly head = new Int32Array(WHEEL).fill(-1)
  private readonly tail = new Int32Array(WHEEL).fill(-1)
  private evNext = new Int32Array(1 << 14)
  private evData = new Int32Array(1 << 14)
  private evCount = 0
  private pending = 0
  private now = 0
  settle = 0
  /** 本节拍内的翻转记录 */
  recNet = new Uint16Array(1 << 14)
  recValue = new Uint8Array(1 << 14)
  recTime = new Float32Array(1 << 14)
  recCount = 0
  private late = false
  private readonly touched: Uint16Array
  private readonly isTouched: Uint8Array
  stuckNet = -1
  stuckValue = 0
  unstable = false

  constructor(chip: Chip) {
    this.chip = chip
    const { netCount, gateCount, gateIn0, gateIn1, gateOut, gateType, map } = chip
    this.value = new Uint8Array(netCount)
    this.crowd = new Uint32Array(netCount)
    this.reach = new Uint16Array(netCount)
    for (let o = 0; o < map.length; o += 4) {
      const id = map[o]
      if (id === 0) continue
      this.crowd[id - 1]++
      if (map[o + 1] > this.reach[id - 1]) this.reach[id - 1] = map[o + 1]
    }
    this.pinValue = new Uint8Array(gateCount * 2)
    this.pinDelay = new Uint16Array(gateCount * 2)
    this.offset = new Uint16Array(gateCount)
    this.claim = new Uint8Array(gateCount).fill(2)
    this.votes0 = new Int16Array(netCount)
    this.votes1 = new Int16Array(netCount)
    this.shared = new Uint8Array(netCount)
    this.lastFlip = new Int32Array(netCount)
    this.driver = new Int32Array(netCount).fill(-1)
    this.pinned = new Uint8Array(gateCount)
    this.touched = new Uint16Array(gateCount)
    this.isTouched = new Uint8Array(gateCount)
    const count = new Uint32Array(netCount + 1)
    for (let g = 0; g < gateCount; g++) {
      count[gateIn0[g] + 1]++
      if (gateIn1[g] !== NONE) count[gateIn1[g] + 1]++
      if (gateType[g] === Gate.TRI) {
        this.shared[gateOut[g]] = 1
        this.offset[g] = map[(chip.gateY[g] * CPU_W + chip.gateX[g]) * 4 + 1]
      }
      this.driver[gateOut[g]] = g
      for (let k = 0; k < 2; k++) this.pinDelay[g * 2 + k] = map[(chip.gateInY[g * 2 + k] * CPU_W + chip.gateInX[g * 2 + k]) * 4 + 1]
    }
    for (let n = 0; n < netCount; n++) count[n + 1] += count[n]
    this.fanStart = count.slice()
    const at = count.slice()
    this.fanPin = new Uint16Array(count[netCount])
    for (let g = 0; g < gateCount; g++) {
      this.fanPin[at[gateIn0[g]]++] = g * 2
      if (gateIn1[g] !== NONE) this.fanPin[at[gateIn1[g]]++] = g * 2 + 1
    }
    for (let g = 0; g < gateCount; g++) {
      if (gateType[g] !== Gate.NAND) continue
      for (const n of [gateIn0[g], gateIn1[g]]) {
        const o = this.driver[n]
        if (o <= g || gateType[o] !== Gate.NAND) continue
        if (gateIn0[o] === gateOut[g] || gateIn1[o] === gateOut[g]) {
          this.pairs.push([gateOut[g], gateOut[o]])
          this.inverse.set(gateOut[g], gateOut[o])
          this.pinned[g] = this.pinned[o] = 1
        }
      }
    }
    for (const [, qn] of this.pairs) this.value[qn] = 1
  }

  private record(net: number, v: number, t: number): void {
    if (this.recCount === this.recNet.length) {
      const n = this.recNet.length * 2
      const a = new Uint16Array(n); a.set(this.recNet); this.recNet = a
      const b = new Uint8Array(n); b.set(this.recValue); this.recValue = b
      const c = new Float32Array(n); c.set(this.recTime); this.recTime = c
    }
    if (this.recCount > 0 && t < this.recTime[this.recCount - 1]) this.late = true
    this.recNet[this.recCount] = net
    this.recValue[this.recCount] = v
    this.recTime[this.recCount++] = t
    const end = t + this.reach[net]
    if (end > this.settle) this.settle = end
  }

  /** 源头在时刻 t 改举 v，给每个入排上抵达时刻 */
  private flip(net: number, v: number, t: number): void {
    if (net === this.stuckNet || this.value[net] === v) return
    this.value[net] = v
    this.record(net, v, t)
    const { fanStart, fanPin, pinDelay, head, tail } = this
    for (let i = fanStart[net], e = fanStart[net + 1]; i < e; i++) {
      const pin = fanPin[i]
      const k = this.evCount++
      if (k >= this.evData.length) {
        const n = this.evData.length * 2
        const a = new Int32Array(n); a.set(this.evNext); this.evNext = a
        const b = new Int32Array(n); b.set(this.evData); this.evData = b
      }
      this.evData[k] = (pin << 1) | v
      this.evNext[k] = -1
      const slot = (t + pinDelay[pin]) & (WHEEL - 1)
      if (tail[slot] < 0) head[slot] = k
      else this.evNext[tail[slot]] = k
      tail[slot] = k
      this.pending++
    }
  }

  /** 总线上由各三态门的主张决定旗色；无人主张时队列保持前旗 */
  private vote(net: number): number {
    return this.votes1[net] > 0 ? 1 : this.votes0[net] > 0 ? 0 : this.value[net]
  }

  private setClaim(g: number, net: number, c: number): void {
    const old = this.claim[g]
    if (old === 0) this.votes0[net]--
    else if (old === 1) this.votes1[net]--
    if (c === 0) this.votes0[net]++
    else if (c === 1) this.votes1[net]++
    this.claim[g] = c
  }

  private static logic(type: number, a: number, b: number): number {
    switch (type) {
      case Gate.AND: return a & b
      case Gate.OR: return a | b
      case Gate.NAND: return (a & b) ^ 1
      case Gate.NOR: return (a | b) ^ 1
      case Gate.XOR: return a ^ b
      case Gate.XNOR: return a ^ b ^ 1
      case Gate.NOT: return a ^ 1
      default: return a
    }
  }

  /** 处理到全军安静为止 */
  private drain(): void {
    const { head, tail, pinValue, touched, isTouched, chip, value, offset, lastFlip } = this
    const { gateType, gateOut } = chip
    let budget = MAX_EVENTS
    while (this.pending > 0) {
      const slot = this.now & (WHEEL - 1)
      let e = head[slot]
      if (e < 0) { this.now++; continue }
      head[slot] = tail[slot] = -1
      let n = 0
      for (; e >= 0; e = this.evNext[e]) {
        const d = this.evData[e], pin = d >> 1, g = pin >> 1
        pinValue[pin] = d & 1
        this.pending--
        if (isTouched[g] === 0) { isTouched[g] = 1; touched[n++] = g }
      }
      budget -= n
      const t = this.now + 1
      for (let i = 0; i < n; i++) {
        const g = touched[i], net = gateOut[g], type = gateType[g]
        isTouched[g] = 0
        const a = pinValue[g * 2], b = pinValue[g * 2 + 1]
        if (type === Gate.TRI) {
          const c = b === 0 ? 2 : a
          if (c === this.claim[g]) continue
          this.setClaim(g, net, c)
          const v = this.vote(net)
          if (v === value[net] || net === this.stuckNet) continue
          // 中途并入的门按它在队列里的位置折算成源头时刻，同一信号的先后次序不许颠倒
          const at = Math.max(t - offset[g], lastFlip[net])
          lastFlip[net] = at
          this.flip(net, v, at)
        } else {
          const v = GateSim.logic(type, a, b)
          if (v !== value[net]) this.flip(net, v, t)
        }
      }
      if (budget < 0) {
        // 振荡不止：清空队列，由上层判为报错
        this.unstable = true
        head.fill(-1)
        tail.fill(-1)
        this.pending = 0
      }
    }
    this.evCount = 0
  }

  begin(): void {
    this.now = 0
    this.settle = 0
    this.recCount = 0
    this.late = false
    this.lastFlip.fill(0)
  }

  /** 从外部改举若干信号，然后等全军安静。时刻取上一次安静之后 */
  drive(nets: ArrayLike<number>, word: number): void {
    this.now = this.settle
    for (let i = 0; i < nets.length; i++) this.flip(nets[i], (word >>> i) & 1, this.now)
    this.drain()
  }

  takeBeat(phase: Phase, bus?: BusTransfer): Beat {
    const n = this.recCount
    let net = this.recNet.slice(0, n), value = this.recValue.slice(0, n), t = this.recTime.slice(0, n)
    if (this.late) {
      const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => t[p] - t[q] || p - q)
      net = net.map((_, i) => this.recNet[order[i]])
      value = value.map((_, i) => this.recValue[order[i]])
      t = t.map((_, i) => this.recTime[order[i]])
    }
    return { phase, net, value, t, settle: this.settle, ...(bus ? { bus } : {}) }
  }

  read(nets: ArrayLike<number>): number {
    let v = 0
    for (let i = 0; i < nets.length; i++) v |= this.value[nets[i]] << i
    return v
  }

  /** 直接写锁存器（两名互锁的士兵一起改），随后须调用 relax */
  force(nets: ArrayLike<number>, word: number): void {
    for (let i = 0; i < nets.length; i++) {
      const v = (word >>> i) & 1
      if (nets[i] === this.stuckNet) continue
      this.value[nets[i]] = v
      const n = this.inverse.get(nets[i])
      if (n !== undefined && n !== this.stuckNet) this.value[n] = v ^ 1
    }
  }

  /** 锁存器不动，其余信号不计时间地推到稳定；随后让锁存器自己核对一遍 */
  relax(): void {
    const { gateType, gateIn0, gateIn1, gateOut, gateCount } = this.chip
    const { value, fanStart, fanPin, pinned, isTouched, pinValue } = this
    if (this.stuckNet >= 0) value[this.stuckNet] = this.stuckValue
    const queue: number[] = []
    for (let g = 0; g < gateCount; g++) { queue.push(g); isTouched[g] = 1 }
    for (let i = 0; i < queue.length && i < MAX_EVENTS; i++) {
      const g = queue[i], net = gateOut[g]
      isTouched[g] = 0
      if (pinned[g] !== 0) continue
      const a = value[gateIn0[g]], b = gateIn1[g] === NONE ? 0 : value[gateIn1[g]]
      let v: number
      if (gateType[g] === Gate.TRI) {
        this.setClaim(g, net, b === 0 ? 2 : a)
        v = this.vote(net)
      } else v = GateSim.logic(gateType[g], a, b)
      if (v === value[net] || net === this.stuckNet) continue
      value[net] = v
      for (let k = fanStart[net], e = fanStart[net + 1]; k < e; k++) {
        const o = fanPin[k] >> 1
        if (isTouched[o] === 0) { isTouched[o] = 1; queue.push(o) }
      }
    }
    for (let g = 0; g < gateCount; g++) {
      pinValue[g * 2] = value[gateIn0[g]]
      pinValue[g * 2 + 1] = gateIn1[g] === NONE ? 0 : value[gateIn1[g]]
    }
    this.begin()
    for (let g = 0; g < gateCount; g++) {
      if (pinned[g] === 0) continue
      const v = GateSim.logic(gateType[g], pinValue[g * 2], pinValue[g * 2 + 1])
      if (v !== value[gateOut[g]]) this.flip(gateOut[g], v, 1)
    }
    this.drain()
    this.begin()
  }
}

class QinMachine implements Machine {
  readonly chip: Chip
  readonly ram = new Uint32Array(65536)
  readonly netValue: Uint8Array
  halted = false
  fault: string | null = null
  readonly stats: Stats = { instructions: 0, flags: 0, flips: 0, trips: 0, meters: 0, humanSeconds: 0 }
  output: number[] = []
  private readonly sim: GateSim
  private readonly regs = new Int32Array(8)
  private readonly stack = new Int32Array(16)
  private pc = 0
  private sp = 0
  private lastWord = 0
  private synced = false
  private readonly mem: Int32Array
  private readonly reach = reachOf()
  private readonly counts = new Float64Array(64)
  private readonly dirty = new Uint16Array(65536)
  private readonly dirtyMark = new Uint8Array(65536)
  private dirtyCount = 0
  private dirtyAll = true

  constructor(chip: Chip) {
    this.chip = chip
    this.mem = new Int32Array(this.ram.buffer)
    this.sim = new GateSim(chip)
    this.netValue = this.sim.value
    this.syncGates()
  }

  takeDirty(): number[] | 'all' {
    const all = this.dirtyAll || this.dirtyCount > DIRTY_LIMIT
    const list = all ? [] : Array.from(this.dirty.subarray(0, this.dirtyCount))
    for (let i = 0; i < this.dirtyCount; i++) this.dirtyMark[this.dirty[i]] = 0
    this.dirtyCount = 0
    this.dirtyAll = false
    return all ? 'all' : list
  }

  load(job: Job): void {
    this.ram.fill(0)
    for (const s of job.segments) this.ram.set(s.data, s.addr)
    this.regs.fill(0)
    this.stack.fill(0)
    this.pc = job.entry
    this.sp = 0
    this.lastWord = 0
    this.halted = false
    this.fault = null
    this.output = []
    Object.assign(this.stats, { instructions: 0, flags: 0, flips: 0, trips: 0, meters: 0, humanSeconds: 0 })
    this.dirtyAll = true
    this.syncGates()
  }

  peek(): InstrInfo {
    return describe(this.pc, this.ram[this.pc])
  }

  run(n: number): number {
    if (this.halted || n <= 0) return 0
    if (this.sim.stuckNet >= 0) return this.runStuck(Math.min(n, STUCK_BATCH))
    const { mem, regs: r, stack, reach, counts, dirty, dirtyMark, output } = this
    let pc = this.pc, sp = this.sp, word = 0, done = 0, cells = 0, trips = 0, dirtyCount = this.dirtyCount
    counts.fill(0)
    loop: while (done < n) {
      word = mem[pc]
      cells += 2 * reach[pc]
      pc = (pc + 1) & 0xffff
      done++
      const op = word >>> 26
      counts[op]++
      const rd = (word >>> 23) & 7
      const a = r[(word >>> 20) & 7]
      const b = (word & 0x10000) !== 0 ? (word << 16) >> 16 : r[(word >>> 17) & 7]
      switch (op) {
        case Op.ADD: r[rd] = a + b; r[0] = 0; break
        case Op.SUB: r[rd] = a - b; r[0] = 0; break
        case Op.AND: r[rd] = a & b; r[0] = 0; break
        case Op.OR: r[rd] = a | b; r[0] = 0; break
        case Op.XOR: r[rd] = a ^ b; r[0] = 0; break
        case Op.SHL: r[rd] = a << b; r[0] = 0; break
        case Op.SHR: r[rd] = a >>> b; r[0] = 0; break
        case Op.SAR: r[rd] = a >> b; r[0] = 0; break
        case Op.LD: {
          const at = (a + b) & 0xffff
          r[rd] = mem[at]
          r[0] = 0
          cells += 2 * reach[at]
          trips++
          break
        }
        case Op.ST: {
          const at = (a + b) & 0xffff
          trips++
          if (at === IO_DISK) { output.push(r[(word >>> 17) & 7] >>> 0); cells += DISK_CELLS; break }
          mem[at] = r[(word >>> 17) & 7]
          cells += reach[at]
          if (dirtyMark[at] === 0) { dirtyMark[at] = 1; dirty[dirtyCount++] = at }
          break
        }
        case Op.PUSH:
          stack[sp & 15] = r[(word >>> 17) & 7]
          if ((sp & 16) !== 0) { this.trip(word); sp = (sp + 1) & 31; break loop }
          sp++
          break
        case Op.POP:
          r[rd] = stack[(sp - 1) & 15]
          r[0] = 0
          if (sp === 0) { this.trip(word); sp = 31; break loop }
          sp--
          break
        case Op.CALL:
          stack[sp & 15] = pc
          pc = word & 0xffff
          if ((sp & 16) !== 0) { this.trip(word); sp = (sp + 1) & 31; break loop }
          sp++
          break
        case Op.RET:
          pc = stack[(sp - 1) & 15] & 0xffff
          if (sp === 0) { this.trip(word); sp = 31; break loop }
          sp--
          break
        case Op.JMP: pc = word & 0xffff; break
        case Op.BEQ: if (a === b) pc = word & 0xffff; break
        case Op.BNE: if (a !== b) pc = word & 0xffff; break
        case Op.BLT: if (a < b) pc = word & 0xffff; break
        case Op.BGE: if (a >= b) pc = word & 0xffff; break
        case Op.BLTU: if (a >>> 0 < b >>> 0) pc = word & 0xffff; break
        case Op.BGEU: if (a >>> 0 >= b >>> 0) pc = word & 0xffff; break
        case Op.BRK: break loop
        case Op.HALT: this.halted = true; break loop
        default: this.trip(word); break loop
      }
    }
    this.pc = pc
    this.sp = sp
    this.lastWord = word >>> 0
    this.dirtyCount = dirtyCount
    this.synced = false
    this.account(done, trips + done, cells)
    return done
  }

  private trip(word: number): void {
    this.halted = true
    this.fault = faultText(word >>> 0)
  }

  /** 旗语、翻转与耗时：指令数精确，其余按各类指令的门级采样均值累计；骑兵行程逐次累计真实路程 */
  private account(done: number, trips: number, cells: number): void {
    const { stats, counts } = this
    let steps = 0
    for (let op = 0; op < 64; op++) {
      const n = counts[op]
      if (n === 0) continue
      const c = OP_COST[op] ?? OP_COST[Op.ADD]
      stats.flips += n * c[0]
      stats.flags += n * c[1]
      steps += n * c[2]
    }
    const metres = cells * METRE
    stats.instructions += done
    stats.trips += trips
    stats.meters += metres
    stats.humanSeconds += steps * REACTION_S + metres / RIDER_MPS
  }

  private runStuck(n: number): number {
    let done = 0
    while (done < n && !this.halted) {
      const word = this.ram[this.pc]
      this.step(null)
      done++
      if (word >>> 26 === Op.BRK) break
    }
    return done
  }

  stepGates(): Beat[] {
    if (this.halted) return []
    const beats: Beat[] = []
    this.step(beats)
    return beats
  }

  private store(at: number, v: number): void {
    if (at === IO_DISK) { this.output.push(v); return }
    this.ram[at] = v
    if (this.dirtyMark[at] === 0) { this.dirtyMark[at] = 1; this.dirty[this.dirtyCount++] = at }
  }

  /** 六通鼓：每拍先击鼓（选通举旗）等全军安静，再鸣金（选通落旗）等锁存器关稳 */
  private step(beats: Beat[] | null): void {
    if (!this.synced) this.syncGates()
    const { sim, stats, chip: { buses } } = this
    const phases = buses['ext.phase'], mdi = buses['ext.mdi']
    const inMem = buses['ctl.inMem'][0], storing = buses['ctl.store'][0]
    let cells = 0
    for (let p = 0; p < 6; p++) {
      const strobe = phases.subarray(p, p + 1)
      let bus: BusTransfer | undefined
      sim.begin()
      sim.drive(strobe, 1)
      if (p === Phase.FETCH || p === Phase.MEMORY) {
        const at = sim.read(buses.addr)
        if (sim.value[inMem] === 1) {
          const data = this.ram[at]
          bus = { kind: p === Phase.FETCH ? 'fetch' : 'load', addr: at, data }
          cells += 2 * this.reach[at]
          sim.drive(mdi, data)
        }
        if (sim.value[storing] === 1) {
          const data = sim.read(buses.dout) >>> 0
          bus = { kind: at === IO_DISK ? 'disk' : 'store', addr: at, data }
          cells += at === IO_DISK ? DISK_CELLS : this.reach[at]
          this.store(at, data)
        }
        if (bus) stats.trips++
      }
      sim.drive(strobe, 0)
      stats.flips += sim.recCount
      for (let i = 0; i < sim.recCount; i++) stats.flags += sim.crowd[sim.recNet[i]]
      stats.humanSeconds += sim.settle * REACTION_S
      if (beats) beats.push(sim.takeBeat(p as Phase, bus))
    }
    stats.instructions++
    stats.meters += cells * METRE
    stats.humanSeconds += (cells * METRE) / RIDER_MPS
    this.pc = sim.read(buses.pc)
    this.sp = sim.read(buses.sp)
    for (let j = 1; j < 8; j++) this.regs[j] = sim.read(buses[`reg[${j}]`])
    for (let j = 0; j < 16; j++) this.stack[j] = sim.read(buses[`stack[${j}]`])
    this.lastWord = sim.read(buses.ir) >>> 0
    this.halted = sim.value[buses.halt[0]] === 1
    if (sim.value[buses.fault[0]] === 1) { this.halted = true; this.fault = faultText(this.lastWord) }
    if (sim.unstable) {
      sim.unstable = false
      this.halted = true
      this.fault = '旗号反复不定，全军无法安定'
      this.synced = false
    }
  }

  syncGates(): Uint8Array {
    const { sim, chip: { buses } } = this
    sim.force(buses.pc, this.pc)
    sim.force(buses['pc.next'], this.pc)
    sim.force(buses.sp, this.sp)
    for (let j = 1; j < 8; j++) sim.force(buses[`reg[${j}]`], this.regs[j])
    for (let j = 0; j < 16; j++) sim.force(buses[`stack[${j}]`], this.stack[j])
    sim.force(buses.ir, this.lastWord)
    sim.force(buses.mdr, this.lastWord)
    sim.force(buses.halt, this.halted ? 1 : 0)
    sim.force(buses.fault, this.fault ? 1 : 0)
    sim.relax()
    this.synced = true
    return this.netValue
  }

  setStuck(net: number | null, value: 0 | 1 = 0): void {
    if (!this.synced) this.syncGates()
    this.sim.stuckNet = net ?? -1
    this.sim.stuckValue = value
    this.sim.relax()
  }
}

export function createMachine(chip: Chip): Machine {
  return new QinMachine(chip)
}
