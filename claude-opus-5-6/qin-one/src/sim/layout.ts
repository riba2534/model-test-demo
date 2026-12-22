import { Grid, Router, gatePins, occupyGate, PIN_IN, PIN_OUT, SEALED } from './fabric.ts'
import type { Dir, Window } from './fabric.ts'
import { Gate, Role } from './types.ts'
import type { Block } from './types.ts'

const NO_NET = 0xffff

interface CellGate { type: Gate; a: number; b: number; out: number; x: number; y: number; dir: Dir }

/**
 * 单元模板：在小网格里摆好门与贯穿线，自动布完内部连线，之后可以反复盖印到大图上。
 * 贯穿线（h / v）默认横贯或纵贯整个单元，相邻单元靠它们首尾相接。
 */
export class Cell {
  readonly w: number
  readonly h: number
  readonly names: string[] = []
  readonly gates: CellGate[] = []
  /** 布好的线段，每五个数一组：信号、层、x、y、长度 */
  runs: number[] = []
  private readonly grid: Grid
  private readonly pins: number[][] = []
  private readonly index = new Map<string, number>()

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.grid = new Grid(w, h)
  }

  private net(name: string): number {
    let i = this.index.get(name)
    if (i === undefined) {
      i = this.names.length
      this.index.set(name, i)
      this.names.push(name)
      this.pins.push([])
    }
    return i
  }

  hrail(name: string, y: number, x0 = 0, x1 = this.w - 1): this {
    const n = this.net(name)
    this.grid.hline(n, y, x0, x1)
    this.pins[n].unshift(y * this.w + x0)
    return this
  }

  vrail(name: string, x: number, y0 = 0, y1 = this.h - 1): this {
    const n = this.net(name)
    this.grid.vline(n, x, y0, y1)
    this.pins[n].unshift(y0 * this.w + x)
    return this
  }

  /** 单元边缘上的接头：线必须经过这里 */
  port(name: string, x: number, y: number): this {
    const n = this.net(name)
    this.grid.setPin(n, x, y, 0)
    this.pins[n].unshift(y * this.w + x)
    return this
  }

  /** 封住一段竖向（或横向）汇流线，只留 (ex, ey) 一个出口 */
  seal(x0: number, y0: number, x1: number, y1: number, ex: number, ey: number): this {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (x !== ex || y !== ey) this.grid.pin[y * this.w + x] = SEALED
    }
    return this
  }

  gate(type: Gate, a: string, b: string | null, out: string, x: number, y: number, dir: Dir): this {
    const na = this.net(a), nb = b === null ? null : this.net(b), no = this.net(out)
    try {
      occupyGate(this.grid, x, y, dir, na, nb, no)
    } catch (e) {
      throw new Error(`门 ${out} @(${x}, ${y})：${(e as Error).message}；${this.names.join(' ')}`)
    }
    const p = gatePins(dir, nb === null ? 1 : 2)
    const at = (q: [number, number]) => (y + q[1]) * this.w + x + q[0]
    this.pins[na].push(at(p.in0))
    if (nb !== null) this.pins[nb].push(at(p.in1!))
    this.pins[no].push(at(p.out))
    this.gates.push({ type, a: na, b: nb ?? NO_NET, out: no, x, y, dir })
    return this
  }

  /** 布完内部连线。order 里的信号优先布 */
  finish(order: readonly string[] = []): this {
    const { w, h, grid } = this
    const jobs: { net: number; pins: number[]; span: number }[] = []
    this.pins.forEach((pins, net) => {
      if (pins.length < 2) return
      const xs = pins.map((c) => c % w), ys = pins.map((c) => (c / w) | 0)
      const rank = order.indexOf(this.names[net])
      const span = rank >= 0 ? rank - 1e6 : Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)
      jobs.push({ net, pins, span })
    })
    jobs.sort((p, q) => p.span - q.span || p.net - q.net)
    try {
      new Router(grid).connectAll(jobs, { x0: 0, y0: 0, x1: w - 1, y1: h - 1 })
    } catch (e) {
      throw new Error(`${(e as Error).message}；信号表 ${this.names.map((n, i) => `${i}=${n}`).join(' ')}`)
    }
    const valid = this.names.length
    for (let y = 0; y < h; y++) this.collect(grid.H, 0, y * w, 1, w, valid)
    for (let x = 0; x < w; x++) this.collect(grid.V, 1, x, w, h, valid)
    return this
  }

  private collect(layer: Uint16Array, l: number, start: number, step: number, n: number, valid: number): void {
    for (let i = 0; i < n; ) {
      const id = layer[start + i * step]
      let j = i + 1
      while (j < n && layer[start + j * step] === id) j++
      if (id !== 0 && id <= valid) {
        const c = start + i * step
        this.runs.push(id - 1, l, c % this.w, (c / this.w) | 0, j - i)
      }
      i = j
    }
  }
}

/** 整张版图：网表与站位图一起生长 */
export class Layout {
  readonly grid: Grid
  readonly router: Router
  readonly type: number[] = []
  readonly in0: number[] = []
  readonly in1: number[] = []
  readonly out: number[] = []
  readonly gateBlock: number[] = []
  readonly gx: number[] = []
  readonly gy: number[] = []
  readonly gdir: Dir[] = []
  readonly names: string[] = []
  /** 每个信号必须连通的站位：门的入与出、外部端点 */
  readonly pins: number[][] = []
  /** 外部输入的起点（没有门驱动的信号） */
  readonly sources = new Map<number, number>()
  /** 送出中军的信号的终点 */
  readonly sinks = new Map<number, number>()

  constructor(w: number, h: number) {
    this.grid = new Grid(w, h)
    this.router = new Router(this.grid)
  }

  net(name: string): number {
    this.names.push(name)
    this.pins.push([])
    return this.names.length - 1
  }

  nets(name: string, n: number): number[] {
    return Array.from({ length: n }, (_, i) => this.net(`${name}[${i}]`))
  }

  private wrap<T>(what: string, f: () => T): T {
    try {
      return f()
    } catch (e) {
      const m = (e as Error).message.replace(/信号 (\d+)( 与 (\d+))?/g, (s, a, _b, c) => `${s}「${this.names[+a]}」${c ? `「${this.names[+c]}」` : ''}`)
      throw new Error(`${what}：${m}`)
    }
  }

  hline(net: number, y: number, x0: number, x1: number): void {
    this.wrap('横线', () => this.grid.hline(net, y, x0, x1))
  }

  vline(net: number, x: number, y0: number, y1: number): void {
    this.wrap('竖线', () => this.grid.vline(net, x, y0, y1))
  }

  gate(type: Gate, a: number, b: number | null, out: number, x: number, y: number, dir: Dir, block: Block): void {
    this.wrap(`门 ${this.names[out]}`, () => occupyGate(this.grid, x, y, dir, a, b, out))
    this.record(type, a, b === null ? NO_NET : b, out, x, y, dir, block)
  }

  private record(type: Gate, a: number, b: number, out: number, x: number, y: number, dir: Dir, block: Block): void {
    this.type.push(type)
    this.in0.push(a)
    this.in1.push(b)
    this.out.push(out)
    this.gateBlock.push(block)
    this.gx.push(x)
    this.gy.push(y)
    this.gdir.push(dir)
    const p = gatePins(dir, b === NO_NET ? 1 : 2)
    const w = this.grid.w
    this.pins[a].push((y + p.in0[1]) * w + x + p.in0[0])
    if (b !== NO_NET) this.pins[b].push((y + p.in1![1]) * w + x + p.in1![0])
    this.pins[out].push((y + p.out[1]) * w + x + p.out[0])
  }

  source(net: number, x: number, y: number): void {
    this.wrap('外部输入', () => this.grid.setPin(net, x, y, PIN_OUT))
    this.sources.set(net, y * this.grid.w + x)
    this.pins[net].push(y * this.grid.w + x)
  }

  sink(net: number, x: number, y: number): void {
    this.wrap('外部输出', () => this.grid.setPin(net, x, y, PIN_IN))
    this.sinks.set(net, y * this.grid.w + x)
    this.pins[net].push(y * this.grid.w + x)
  }

  /** 盖印。bind 给出模板里各信号对应的全局信号，没写的内部信号新建 */
  stamp(cell: Cell, x0: number, y0: number, block: Block, bind: Readonly<Record<string, number>>, tag: string): void {
    const map = cell.names.map((n) => bind[n] ?? this.net(`${tag}.${n}`))
    this.wrap(`盖印 ${tag} @(${x0}, ${y0})`, () => {
      const { runs } = cell
      for (let i = 0; i < runs.length; i += 5) {
        const net = map[runs[i]], x = x0 + runs[i + 2], y = y0 + runs[i + 3], n = runs[i + 4] - 1
        if (runs[i + 1] === 0) this.grid.hline(net, y, x, x + n)
        else this.grid.vline(net, x, y, y + n)
      }
      for (const g of cell.gates) {
        const b = g.b === NO_NET ? null : map[g.b]
        occupyGate(this.grid, x0 + g.x, y0 + g.y, g.dir, map[g.a], b, map[g.out])
        this.record(g.type, map[g.a], b ?? NO_NET, map[g.out], x0 + g.x, y0 + g.y, g.dir, block)
      }
    })
  }

  /** 把一批信号里还没连上的端点用迷宫布线连好 */
  route(nets: readonly number[], win: Window): void {
    const slack = 48
    const w = this.grid.w
    const jobs = nets.filter((n) => this.pins[n].length > 1).map((net) => {
      let x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0
      for (const c of this.pins[net]) {
        const x = c % w, y = (c / w) | 0
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      }
      const near = { x0: Math.max(win.x0, x0 - slack), y0: Math.max(win.y0, y0 - slack), x1: Math.min(win.x1, x1 + slack), y1: Math.min(win.y1, y1 + slack) }
      return { net, pins: this.pins[net], span: x1 - x0 + y1 - y0, near }
    })
    jobs.sort((p, q) => p.span - q.span || p.net - q.net)
    this.wrap('布线', () => this.router.connectAll(jobs, win))
  }
}

export interface Extracted {
  map: Uint16Array
  soldiers: number
  gateX: Uint16Array
  gateY: Uint16Array
  gateInX: Uint16Array
  gateInY: Uint16Array
}

const FACING = [5, 4, 3, 6, 0, 2, 7, 0, 1]
/** 由相对方向求朝向编号，见 types.ts */
const facingOf = (dx: number, dy: number) => FACING[(Math.sign(dy) + 1) * 3 + Math.sign(dx) + 1]

/**
 * 从两层布线求出每名士兵站哪里、听谁的、距源头几人。
 * 没有人需要的断头线在这里剪掉；多个三态门共用的总线按「离得最远的门为源头，其余中途并入」计数。
 */
export function extract(L: Layout, blockAt: (x: number, y: number) => number): Extracted {
  const { grid } = L
  const { w, h, H, V, pin } = grid
  const cells = w * h
  const netCount = L.names.length
  const drivers: number[][] = Array.from({ length: netCount }, () => [])
  const gates = L.type.length
  const gateX = new Uint16Array(gates), gateY = new Uint16Array(gates)
  const gateInX = new Uint16Array(gates * 2), gateInY = new Uint16Array(gates * 2)
  for (let g = 0; g < gates; g++) {
    const p = gatePins(L.gdir[g], L.in1[g] === NO_NET ? 1 : 2)
    const b = p.in1 ?? p.in0
    gateX[g] = L.gx[g] + p.out[0]
    gateY[g] = L.gy[g] + p.out[1]
    gateInX[g * 2] = L.gx[g] + p.in0[0]
    gateInY[g * 2] = L.gy[g] + p.in0[1]
    gateInX[g * 2 + 1] = L.gx[g] + b[0]
    gateInY[g * 2 + 1] = L.gy[g] + b[1]
    if (drivers[L.out[g]].length > 0 && L.type[g] !== Gate.TRI) throw new Error(`信号 ${L.names[L.out[g]]} 有两个门同时驱动`)
    drivers[L.out[g]].push(gateY[g] * w + gateX[g])
  }
  for (const [net, c] of L.sources) drivers[net].push(c)

  // 第一遍：每个信号从源头广度优先，留下通向各端点的路，记住上一人
  const pred = new Int32Array(cells * 2).fill(-2)
  const seen = new Int32Array(cells), parent = new Int32Array(cells)
  const keep = new Int32Array(cells)
  const slot = (net: number, c: number) => (H[c] === net + 1 ? c * 2 : c * 2 + 1)
  /** 按「上一人在前」的次序排列；负数 -1-c 是从并入点往回数的支线上的站位，其后跟着它的下一人 */
  const order: number[] = []
  const starts = new Int32Array(netCount + 1)
  let queue: number[] = []
  for (let net = 0; net < netCount; net++) {
    starts[net] = order.length
    const D = drivers[net]
    if (D.length === 0) {
      if (L.pins[net].length > 0) throw new Error(`信号 ${L.names[net]} 没有源头`)
      continue
    }
    const st = net + 1
    const walk = (root: number) => {
      queue = [root]
      seen[root] = st
      parent[root] = -1
      for (let i = 0; i < queue.length; i++) {
        const c = queue[i]
        if (pin[c] === PIN_IN) continue
        const visit = (n: number) => { if (seen[n] !== st) { seen[n] = st; parent[n] = c; queue.push(n) } }
        if (H[c] === st) {
          const x = c % w
          if (x + 1 < w && H[c + 1] === st) visit(c + 1)
          if (x > 0 && H[c - 1] === st) visit(c - 1)
        }
        if (V[c] === st) {
          if (c + w < cells && V[c + w] === st) visit(c + w)
          if (c >= w && V[c - w] === st) visit(c - w)
        }
      }
    }
    let root = D[0]
    const ends = L.pins[net].filter((c) => pin[c] === PIN_IN)
    if (D.length > 1 && ends.length > 0) {
      // 以离第一个去处最远的三态门为源头
      walk(root)
      const path = new Map<number, number>()
      let n = 0
      for (let c = ends[0]; c >= 0; c = parent[c]) path.set(c, n++)
      let best = -1
      for (const d of D) {
        let k = 0, c = d
        while (!path.has(c)) { c = parent[c]; k++; if (c < 0) throw new Error(`信号 ${L.names[net]} 的源头没有连上`) }
        const far = k + path.get(c)!
        if (far > best) { best = far; root = d }
      }
      for (const c of queue) seen[c] = 0
    }
    walk(root)
    keep[root] = st
    const flow: number[] = []
    for (const e of ends) {
      if (seen[e] !== st) throw new Error(`信号 ${L.names[net]} 没有连到 (${e % w}, ${(e / w) | 0})`)
      for (let c = e; keep[c] !== st; c = parent[c]) keep[c] = st
    }
    pred[slot(net, root)] = -1
    for (const c of queue) {
      if (keep[c] !== st) continue
      if (c !== root) pred[slot(net, c)] = parent[c]
      flow.push(c)
    }
    for (const c of flow) order.push(c)
    for (const d of D) {
      if (keep[d] === st) continue
      const stub: number[] = []
      let c = d
      while (keep[c] !== st) { keep[c] = st; stub.push(c); c = parent[c] }
      // stub 由门向并入点排列；计数要从并入点往回减
      for (let i = stub.length - 1; i >= 0; i--) {
        pred[slot(net, stub[i])] = i === 0 ? -1 : stub[i - 1]
        order.push(-1 - stub[i], i === stub.length - 1 ? c : stub[i + 1])
      }
    }
  }
  starts[netCount] = order.length

  // 剪掉断头线后重新决定交叉处归谁：按站位奇偶轮流，保证没有人要连续跨过两名外人
  const owner = new Uint16Array(cells)
  for (let c = 0; c < cells; c++) {
    const hOn = H[c] !== 0 && H[c] !== NO_NET && pred[c * 2] !== -2
    const vOn = V[c] !== 0 && V[c] !== NO_NET && (H[c] === V[c] ? hOn : pred[c * 2 + 1] !== -2)
    if (hOn && vOn) owner[c] = ((c % w) + ((c / w) | 0)) & 1 ? H[c] : V[c]
    else if (hOn) owner[c] = H[c]
    else if (vOn) owner[c] = V[c]
  }

  // 第二遍：计数与朝向
  const map = new Uint16Array(cells * 4)
  const dist = new Int32Array(cells)
  let soldiers = 0
  const place = (net: number, c: number, shift: number) => {
    if (owner[c] !== net + 1) return
    let p = pred[slot(net, c)]
    if (p >= 0 && owner[p] !== net + 1) p = pred[slot(net, p)]
    const o = c * 4
    if (map[o] !== 0) return
    soldiers++
    const face = p < 0 ? 0 : facingOf((p % w) - (c % w), ((p / w) | 0) - ((c / w) | 0))
    map[o] = net + 1
    map[o + 1] = dist[c] + shift
    map[o + 2] = Role.RELAY | (face << 4)
  }
  for (let net = 0; net < netCount; net++) {
    const a = starts[net], b = starts[net + 1]
    let low = 0
    for (let i = a; i < b; i++) {
      const v = order[i]
      if (v >= 0) {
        const p = pred[slot(net, v)]
        dist[v] = p < 0 ? 0 : dist[p] + (owner[v] === net + 1 ? 1 : 0)
      } else {
        const c = -1 - v, next = order[++i]
        dist[c] = dist[next] - (owner[next] === net + 1 ? 1 : 0)
        if (dist[c] < low) low = dist[c]
      }
    }
    for (let i = a; i < b; i++) {
      const v = order[i]
      place(net, v < 0 ? -1 - v : v, -low)
      if (v < 0) i++
    }
  }

  const setRole = (x: number, y: number, role: number, gate: number, face: number) => {
    const o = (y * w + x) * 4
    map[o + 2] = role | ((face < 0 ? (map[o + 2] >> 4) & 7 : face) << 4)
    map[o + 3] = gate + 1
  }
  for (let g = 0; g < gates; g++) {
    const p = gatePins(L.gdir[g], 1)
    setRole(gateX[g], gateY[g], Role.OUT, g, facingOf(p.in0[0] - p.out[0], p.in0[1] - p.out[1]))
    setRole(gateInX[g * 2], gateInY[g * 2], Role.IN, g, -1)
    setRole(gateInX[g * 2 + 1], gateInY[g * 2 + 1], Role.IN, g, -1)
  }
  for (let c = 0; c < cells; c++) if (map[c * 4] !== 0) map[c * 4 + 2] |= blockAt(c % w, (c / w) | 0) << 8
  return { map, soldiers, gateX, gateY, gateInX, gateInY }
}
