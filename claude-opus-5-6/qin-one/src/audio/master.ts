/** 主总线末级：隔直、温和压缩、前瞻限幅。输出峰值不超过 CEILING */
import { db, onePole, TAU } from './dsp.ts'

export const CEILING = db(-1.2)
const THRESHOLD = -17, RATIO = 2.2, KNEE = 10

export class Master {
  private readonly size: number
  private readonly dl: Float32Array; private readonly dr: Float32Array
  /** 前瞻窗口内的最小增益（单调队列）与其滑动平均 */
  private readonly want: Float32Array; private readonly box: Float32Array
  private readonly queue: Int32Array
  private head = 0; private tail = 0; private pos = 0; private sum: number; private hold = 1
  private xl = 0; private xr = 0; private yl = 0; private yr = 0; private sl = 0; private env = 0; private gain = 1
  private readonly hp: number; private readonly side: number; private readonly up: number; private readonly down: number; private readonly release: number

  constructor(sr: number) {
    this.size = Math.max(32, Math.round(sr * 0.0045))
    this.dl = new Float32Array(this.size); this.dr = new Float32Array(this.size)
    this.want = new Float32Array(this.size).fill(1); this.box = new Float32Array(this.size).fill(1); this.queue = new Int32Array(this.size + 1)
    this.sum = this.size
    this.hp = Math.exp(-TAU * 24 / sr); this.side = onePole(110, sr)
    this.up = 1 - Math.exp(-1 / (sr * 0.012)); this.down = 1 - Math.exp(-1 / (sr * 0.28)); this.release = 1 - Math.exp(-1 / (sr * 0.09))
  }

  process(inL: Float32Array, inR: Float32Array, outL: Float32Array, outR: Float32Array): void {
    const { size, want, box, queue, dl, dr } = this
    for (let i = 0; i < inL.length; i++) {
      // 任何上游异常值都不放行到扬声器
      const il = Number.isFinite(inL[i]) ? inL[i] : 0, ir = Number.isFinite(inR[i]) ? inR[i] : 0
      this.yl = il - this.xl + this.hp * this.yl; this.xl = il
      this.yr = ir - this.xr + this.hp * this.yr; this.xr = ir
      // 压缩：检测信号削去低频，大鼓不会把合唱压下去
      const m = (this.yl + this.yr) * 0.5
      this.sl += this.side * (m - this.sl)
      const e = Math.max((m - this.sl) ** 2 * 1.6, m * m * 0.4)
      this.env += (e > this.env ? this.up : this.down) * (e - this.env)
      if ((i & 7) === 0) {
        const over = 10 * Math.log10(this.env + 1e-10) - THRESHOLD, k = 1 / RATIO - 1
        this.gain = db(over < -KNEE / 2 ? 0 : over > KNEE / 2 ? over * k : k * (over + KNEE / 2) ** 2 / (2 * KNEE))
      }
      const l = this.yl * this.gain, r = this.yr * this.gain
      // 前瞻限幅：窗口最小值保证增益在峰值到来之前降到位，滑动平均让它降得平顺
      const peak = Math.max(Math.abs(l), Math.abs(r)), g = peak > CEILING ? CEILING / peak : 1, p = this.pos, at = p % size
      while (this.tail !== this.head && want[queue[(this.tail - 1 + queue.length) % queue.length] % size] >= g) this.tail = (this.tail - 1 + queue.length) % queue.length
      want[at] = g; queue[this.tail] = p; this.tail = (this.tail + 1) % queue.length
      if (queue[this.head] <= p - size) this.head = (this.head + 1) % queue.length
      const low = want[queue[this.head] % size]
      this.hold = low < this.hold ? low : this.hold + (low - this.hold) * this.release
      this.sum += this.hold - box[at]; box[at] = this.hold
      const out = Math.min(1, this.sum / size), nl = dl[at], nr = dr[at]
      dl[at] = l; dr[at] = r
      outL[i] = nl * out; outR[i] = nr * out
      this.pos = p + 1
    }
    // 位置计数回绕，避免长时间运行后溢出 Int32
    if (this.pos > 1 << 29) { const shift = Math.floor((this.pos - size) / size) * size; this.pos -= shift; for (let k = 0; k < queue.length; k++) queue[k] -= shift }
    // 重新求和，消除浮点累积误差
    let s = 0
    for (let k = 0; k < size; k++) s += box[k]
    this.sum = s
  }
}
