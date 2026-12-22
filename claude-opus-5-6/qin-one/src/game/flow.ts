/** 章节脚本的执行环境：等待都由游戏时钟推进，暂停时一并停住；换章时未完成的等待以 Cancelled 结束 */
export class Cancelled extends Error {}

interface Wait { at: number; pred?: () => boolean; skippable: boolean; ok: (skipped: boolean) => void; no: (e: Error) => void; scope: Scope }

export class Flow {
  time = 0
  /** 快进：可跳过的等待立即结束，直到下一处需要玩家动手的地方 */
  fast = false
  private waits: Wait[] = []
  private current: Scope | null = null

  update(dt: number): void {
    this.time += dt
    for (const w of [...this.waits]) if (this.waits.includes(w) && ((w.pred && w.pred()) || this.time >= w.at)) { this.drop(w); w.ok(false) }
  }

  /** 开始新的一段脚本，旧的一段立即作废 */
  begin(): Scope {
    this.cancel(); this.fast = false
    return (this.current = new Scope(this))
  }

  cancel(): void {
    const s = this.current
    this.current = null
    if (!s) return
    s.dead = true
    for (const w of this.waits.filter(w => w.scope === s)) { this.drop(w); w.no(new Cancelled()) }
    for (const f of s.cleanups.splice(0).reverse()) f()
  }

  /** 玩家跳过：结束当前所有可跳过的等待 */
  skip(): boolean {
    const k = this.waits.filter(w => w.skippable)
    for (const w of k) { this.drop(w); w.ok(true) }
    return k.length > 0
  }

  add(w: Wait): void { this.waits.push(w) }
  private drop(w: Wait): void { const i = this.waits.indexOf(w); if (i >= 0) this.waits.splice(i, 1) }
}

export class Scope {
  dead = false
  readonly cleanups: (() => void)[] = []
  private readonly flow: Flow
  constructor(flow: Flow) { this.flow = flow }

  /** 换章时执行的清理 */
  onEnd(f: () => void): void { this.cleanups.push(f) }

  /** 等 seconds 秒，返回是否被跳过 */
  wait(seconds: number, skippable = true): Promise<boolean> { return this.make({ at: this.flow.time + seconds, skippable }) }
  until(pred: () => boolean, timeout = Infinity): Promise<boolean> { return this.make({ at: this.flow.time + timeout, pred, skippable: false }) }
  /** 包装外部的 Promise，使其在换章后不再继续 */
  async of<T>(p: Promise<T>): Promise<T> { const v = await p; this.check(); return v }
  check(): void { if (this.dead) throw new Cancelled() }

  private make(o: { at: number; pred?: () => boolean; skippable: boolean }): Promise<boolean> {
    if (this.dead) return Promise.reject(new Cancelled())
    if (o.skippable && this.flow.fast) return Promise.resolve(true)
    return new Promise((ok, no) => this.flow.add({ ...o, ok, no, scope: this }))
  }
}
