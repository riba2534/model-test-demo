import { mod } from './math.ts'

/** 踩拍窗口：距离最近一拍的时间差（秒） */
export const SYNC_WINDOW = 0.105

/**
 * 全局节拍钟。时间源由外部提供（音频时钟优先），
 * 所以听到的鼓点、街灯的脉动和出弯判定用的是同一个时刻。
 */
export class BeatClock {
  bpm = 120
  origin = 0
  private now: () => number

  constructor(now: () => number) { this.now = now }

  setSource(now: () => number) {
    const pos = this.position()
    this.now = now
    this.origin = now() - pos * this.period
  }

  start(bpm: number, delay = 0) {
    this.bpm = bpm
    this.origin = this.now() + delay
  }

  get period() { return 60 / this.bpm }
  /** 从起点算起的拍数，可为小数 */
  position() { return (this.now() - this.origin) / this.period }
  phase() { return mod(this.position(), 1) }
  /** 距最近一拍的秒数，负为提前 */
  offset() {
    const p = this.phase()
    return (p > 0.5 ? p - 1 : p) * this.period
  }
  onBeat() { return Math.abs(this.offset()) <= SYNC_WINDOW }
  /** 每拍起始为 1，随后衰减，用来驱动灯光 */
  pulse() { return Math.exp(-this.phase() * 4.2) }
}
