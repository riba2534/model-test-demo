/**
 * 布线底座。
 *
 * 站位图分横、竖两层：横向队列占横层，竖向队列占竖层，转弯处两层都占。
 * 两条不同信号在一个站位上一横一竖，就是一次十字交叉：站位归其中一条，另一条隔人相望。
 */

/** 门的占地里不许走线的空位 */
const BLOCKED = 0xffff

export const PIN_IN = 1
export const PIN_OUT = 2
/** 三态门汇流段：不许从中间接出去，保证先汇齐再分发 */
export const SEALED = 3

export class Grid {
  readonly w: number
  readonly h: number
  /** 横层、竖层各站位所属的信号编号 + 1 */
  readonly H: Uint16Array
  readonly V: Uint16Array
  /** 0 无，1 入，2 出或外部信号的端点，3 汇流段 */
  readonly pin: Uint8Array

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.H = new Uint16Array(w * h)
    this.V = new Uint16Array(w * h)
    this.pin = new Uint8Array(w * h)
  }

  private put(layer: Uint16Array, c: number, net: number): void {
    const old = layer[c]
    if (old !== 0 && old !== net + 1) {
      const x = c % this.w
      throw new Error(`站位冲突 (${x}, ${(c - x) / this.w})：信号 ${net} 与 ${old - 1}`)
    }
    layer[c] = net + 1
  }

  hline(net: number, y: number, xa: number, xb: number): void {
    const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb)
    for (let c = y * this.w + x0, e = y * this.w + x1; c <= e; c++) this.put(this.H, c, net)
  }

  vline(net: number, x: number, ya: number, yb: number): void {
    const y0 = Math.min(ya, yb), y1 = Math.max(ya, yb)
    for (let c = y0 * this.w + x, e = y1 * this.w + x; c <= e; c += this.w) this.put(this.V, c, net)
  }

  setPin(net: number, x: number, y: number, kind: number): void {
    const c = y * this.w + x
    this.put(this.H, c, net)
    this.put(this.V, c, net)
    this.pin[c] = kind
  }

  block(x: number, y: number): void {
    const c = y * this.w + x
    if (this.H[c] !== 0 || this.V[c] !== 0) throw new Error(`门压住了队列 (${x}, ${y})：信号 ${this.H[c] - 1} / ${this.V[c] - 1}`)
    this.H[c] = BLOCKED
    this.V[c] = BLOCKED
  }
}

/**
 * 门的朝向：E/W/N/S 是「出」相对两名「入」的方向（E = +u，N = +v）。
 * 小写表示两名入对调。门占 3 × 3 个站位，入在底边两端，出在顶端。
 */
export type Dir = 'E' | 'W' | 'N' | 'S' | 'e' | 'w' | 'n' | 's'

export interface Pins { in0: [number, number]; in1: [number, number] | null; out: [number, number] }

const PINS2: Record<'E' | 'W' | 'N' | 'S', Pins> = {
  E: { in0: [0, 0], in1: [0, 2], out: [2, 1] },
  W: { in0: [2, 0], in1: [2, 2], out: [0, 1] },
  N: { in0: [0, 0], in1: [2, 0], out: [1, 2] },
  S: { in0: [0, 2], in1: [2, 2], out: [1, 0] },
}
const PINS1: Record<'E' | 'W' | 'N' | 'S', Pins> = {
  E: { in0: [0, 1], in1: null, out: [2, 1] },
  W: { in0: [2, 1], in1: null, out: [0, 1] },
  N: { in0: [1, 0], in1: null, out: [1, 2] },
  S: { in0: [1, 2], in1: null, out: [1, 0] },
}

export function gatePins(dir: Dir, inputs: 1 | 2): Pins {
  const up = dir.toUpperCase() as 'E' | 'W' | 'N' | 'S'
  if (inputs === 1) return PINS1[up]
  const p = PINS2[up]
  return dir === up ? p : { in0: p.in1!, in1: p.in0, out: p.out }
}

/** 在网格上占好一个门的位置 */
export function occupyGate(g: Grid, x: number, y: number, dir: Dir, a: number, b: number | null, out: number): void {
  const p = gatePins(dir, b === null ? 1 : 2)
  const taken = new Set<number>()
  const pin = (net: number, at: [number, number], kind: number) => {
    g.setPin(net, x + at[0], y + at[1], kind)
    taken.add(at[1] * 3 + at[0])
  }
  pin(a, p.in0, PIN_IN)
  if (b !== null) pin(b, p.in1!, PIN_IN)
  pin(out, p.out, PIN_OUT)
  for (let i = 0; i < 9; i++) if (!taken.has(i)) g.block(x + (i % 3), y + ((i / 3) | 0))
}

export interface Window { x0: number; y0: number; x1: number; y1: number }

const STEP = 4
const TURN = 14
const CROSS = 3
const NEAR = 8
const RIP = 50
const BUCKETS = 512

/**
 * 迷宫布线：带转弯、交叉、贴邻代价的 A*。硬走不通时允许压过别的软线，再把被压的线拆掉重布。
 */
export class Router {
  readonly grid: Grid
  private readonly cost: Int32Array
  private readonly seen: Int32Array
  private readonly from: Int32Array
  private readonly goal: Int32Array
  private readonly mark: Int32Array
  private readonly history: Uint8Array
  private readonly head = new Int32Array(BUCKETS)
  private poolNext = new Int32Array(1 << 16)
  private poolState = new Int32Array(1 << 16)
  private stamp = 0
  private markStamp = 0
  /** 每个信号由布线器铺设、可以拆的站位（状态编号 = 站位 * 2 + 层） */
  private readonly soft = new Map<number, number[]>()
  private readonly isSoft: Uint8Array
  expansions = 0

  constructor(grid: Grid) {
    this.grid = grid
    const n = grid.w * grid.h
    this.cost = new Int32Array(n * 2)
    this.seen = new Int32Array(n * 2)
    this.from = new Int32Array(n * 2)
    this.goal = new Int32Array(n)
    this.mark = new Int32Array(n)
    this.history = new Uint8Array(n * 2)
    this.isSoft = new Uint8Array(n * 2)
  }

  /** 从 start 出发收集与之连通的同信号站位。入是末梢，不从入继续往外走 */
  private flood(net: number, start: number, out: number[]): void {
    const { H, V, pin, w } = this.grid
    const id = net + 1, m = this.markStamp, mark = this.mark
    out.push(start)
    mark[start] = m
    for (let i = out.length - 1; i < out.length; i++) {
      const c = out[i]
      if (pin[c] === PIN_IN && c !== start) continue
      if (H[c] === id) {
        const x = c % w
        if (x + 1 < w && H[c + 1] === id && mark[c + 1] !== m) { mark[c + 1] = m; out.push(c + 1) }
        if (x > 0 && H[c - 1] === id && mark[c - 1] !== m) { mark[c - 1] = m; out.push(c - 1) }
      }
      if (V[c] === id) {
        if (c + w < V.length && V[c + w] === id && mark[c + w] !== m) { mark[c + w] = m; out.push(c + w) }
        if (c >= w && V[c - w] === id && mark[c - w] !== m) { mark[c - w] = m; out.push(c - w) }
      }
    }
  }

  private push(count: number, bucket: number, state: number): number {
    if (count >= this.poolNext.length) {
      const n = new Int32Array(this.poolNext.length * 2); n.set(this.poolNext); this.poolNext = n
      const s = new Int32Array(this.poolState.length * 2); s.set(this.poolState); this.poolState = s
    }
    this.poolState[count] = state
    this.poolNext[count] = this.head[bucket]
    this.head[bucket] = count
    return count + 1
  }

  /** 从 sources 走到任一目标站位，返回到达的状态，走不通返回 -1 */
  private search(net: number, sources: readonly number[], targets: readonly number[], win: Window, rip: boolean): number {
    const { H, V, pin, w } = this.grid
    const { cost, seen, from, goal, history, head, isSoft } = this
    const id = net + 1, st = ++this.stamp
    let tx0 = 1e9, tx1 = -1, ty0 = 1e9, ty1 = -1
    for (const c of targets) {
      goal[c] = st
      const x = c % w, y = (c / w) | 0
      if (x < tx0) tx0 = x
      if (x > tx1) tx1 = x
      if (y < ty0) ty0 = y
      if (y > ty1) ty1 = y
    }
    head.fill(-1)
    let count = 0, live = 0, floor = 1 << 30
    const estimate = (x: number, y: number) => {
      const dx = x < tx0 ? tx0 - x : x > tx1 ? x - tx1 : 0
      const dy = y < ty0 ? ty0 - y : y > ty1 ? y - ty1 : 0
      return (dx + dy) * STEP + (dx > 0 && dy > 0 ? TURN : 0)
    }
    for (const c of sources) {
      if (pin[c] === PIN_IN || pin[c] === SEALED) continue
      const x = c % w, y = (c / w) | 0
      if (x < win.x0 || x > win.x1 || y < win.y0 || y > win.y1) continue
      const f = estimate(x, y)
      for (let l = 0; l < 2; l++) {
        const layer = l === 0 ? H : V
        if (layer[c] !== id && layer[c] !== 0) continue
        const s = c * 2 + l
        seen[s] = st
        cost[s] = layer[c] === id ? 0 : TURN
        from[s] = layer[c] === id ? -1 : s ^ 1
        const ff = f + cost[s]
        count = this.push(count, ff & (BUCKETS - 1), s)
        live++
        if (ff < floor) floor = ff
      }
    }
    while (live > 0) {
      const b = floor & (BUCKETS - 1)
      const e = head[b]
      if (e < 0) { floor++; continue }
      head[b] = this.poolNext[e]
      live--
      const s = this.poolState[e]
      const c = s >> 1, l = s & 1
      const x = c % w, y = (c / w) | 0
      const g = cost[s]
      if (g + estimate(x, y) !== floor) continue
      if (goal[c] === st) return s
      this.expansions++
      const layer = l === 0 ? H : V
      const other = l === 0 ? V : H
      const side = l === 0 ? w : 1
      for (let k = 0; k < 2; k++) {
        const nx = l === 0 ? x + (k === 0 ? 1 : -1) : x
        const ny = l === 0 ? y : y + (k === 0 ? 1 : -1)
        if (nx < win.x0 || nx > win.x1 || ny < win.y0 || ny > win.y1) continue
        const nc = ny * w + nx, ns = nc * 2 + l
        const occ = layer[nc]
        if (occ === BLOCKED) continue
        let step = STEP
        if (occ !== 0 && occ !== id) {
          if (!rip || pin[nc] !== 0 || isSoft[ns] === 0) continue
          step += RIP + history[ns] * 12
        }
        if ((pin[nc] === PIN_IN || pin[nc] === SEALED) && goal[nc] !== st) continue
        const cross = other[nc]
        if (cross !== 0 && cross !== id) step += CROSS
        const s1 = layer[nc + side], s2 = layer[nc - side]
        if (s1 !== 0 && s1 !== undefined && s1 !== id) step += NEAR
        if (s2 !== 0 && s2 !== undefined && s2 !== id) step += NEAR
        const ng = g + step
        if (seen[ns] === st && cost[ns] <= ng) continue
        seen[ns] = st
        cost[ns] = ng
        from[ns] = s
        const f = ng + estimate(nx, ny)
        count = this.push(count, f & (BUCKETS - 1), ns)
        live++
        if (f < floor) floor = f
      }
      const oc = other[c], ts = s ^ 1
      let turn = TURN
      if (oc !== 0 && oc !== id) {
        if (oc === BLOCKED || !rip || pin[c] !== 0 || isSoft[ts] === 0) continue
        turn += RIP + history[ts] * 12
      }
      const ng = g + turn
      if (seen[ts] === st && cost[ts] <= ng) continue
      seen[ts] = st
      cost[ts] = ng
      from[ts] = s
      count = this.push(count, (floor + turn) & (BUCKETS - 1), ts)
      live++
    }
    return -1
  }

  private unroute(net: number): void {
    const list = this.soft.get(net)
    if (!list) return
    const { H, V } = this.grid
    for (const s of list) {
      const layer = (s & 1) === 0 ? H : V
      layer[s >> 1] = 0
      this.isSoft[s] = 0
      if (this.history[s] < 20) this.history[s]++
    }
    this.soft.delete(net)
  }

  /** 把 net 的所有端点连成一体。返回被拆掉的信号；仍有端点连不上时抛错 */
  connect(net: number, pins: readonly number[], win: Window, allowRip = true): number[] {
    const { H, V } = this.grid
    const ripped: number[] = []
    const id = net + 1
    const root = pins.find((c) => this.grid.pin[c] === PIN_OUT) ?? pins[0]
    for (let guard = 0; guard < 400; guard++) {
      this.markStamp++
      const reached: number[] = []
      this.flood(net, root, reached)
      const m = this.markStamp
      const missing = pins.find((c) => this.mark[c] !== m)
      if (missing === undefined) return ripped
      const targets: number[] = []
      this.flood(net, missing, targets)
      const others = targets.filter((c) => this.grid.pin[c] !== PIN_IN && this.grid.pin[c] !== SEALED)
      const goals = others.length > 0 ? others : [missing]
      let end = this.search(net, reached, goals, win, false)
      if (end < 0 && allowRip) end = this.search(net, reached, goals, win, true)
      if (end < 0) {
        const at = (c: number) => `(${c % this.grid.w}, ${(c / this.grid.w) | 0})`
        throw new Error(`信号 ${net} 布不通：${at(root)} → ${at(missing)}`)
      }
      let list = this.soft.get(net)
      if (!list) this.soft.set(net, (list = []))
      for (let s = end; s >= 0; s = this.from[s]) {
        const layer = (s & 1) === 0 ? H : V
        const c = s >> 1
        if (layer[c] === id) continue
        if (layer[c] !== 0) {
          const victim = layer[c] - 1
          this.unroute(victim)
          if (!ripped.includes(victim)) ripped.push(victim)
        }
        layer[c] = id
        this.isSoft[s] = 1
        list.push(s)
      }
    }
    throw new Error(`信号 ${net} 反复布线仍未完成`)
  }

  /** 依次布完一批信号，拆线后自动重排队 */
  connectAll(jobs: readonly { net: number; pins: readonly number[]; near?: Window }[], win: Window): void {
    const queue = jobs.slice()
    const byNet = new Map(jobs.map((j) => [j.net, j]))
    let budget = jobs.length * 12 + 60
    for (let i = 0; i < queue.length; i++) {
      if (budget-- < 0) throw new Error('拆线次数过多，版图太挤')
      for (const r of this.connect(queue[i].net, queue[i].pins, queue[i].near ?? win)) {
        const j = byNet.get(r)
        if (!j) throw new Error(`拆了不该拆的信号 ${r}`)
        queue.push(j)
      }
    }
  }
}
