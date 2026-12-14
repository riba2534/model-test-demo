import { MAP_HALF, clamp } from '../config.ts'
import { BRIDGES, groundNormalAt, isWater } from '../world/heightfield.ts'
import { MIN_GROUND_NORMAL_Y, circleHitsObstacle } from '../world/collision.ts'
import { OBSTACLES } from '../world/mapLayout.ts'

/**
 * Static 10 m navigation grid over the map (100 x 100 cells).
 * A cell is walkable when its centre is dry, clear of non-rail obstacles (radius 1.6 m)
 * and not steeper than the drivable slope limit. Grid + bridge lookup are built once.
 */
export const NAV_N = 100
export const NAV_CELL = 10
const HALF = (NAV_N * NAV_CELL) / 2

export interface NavPoint {
  x: number
  z: number
}

let gridCache: Uint8Array | null = null
let bridgeCellCache: Int8Array | null = null
let edgeCache: Uint8Array | null = null

export function cellCenter(ix: number, iz: number): NavPoint {
  return { x: -HALF + (ix + 0.5) * NAV_CELL, z: -HALF + (iz + 0.5) * NAV_CELL }
}

export function cellPointToIndex(x: number, z: number): { ix: number; iz: number } {
  const ix = Math.min(NAV_N - 1, Math.max(0, Math.floor((x + HALF) / NAV_CELL)))
  const iz = Math.min(NAV_N - 1, Math.max(0, Math.floor((z + HALF) / NAV_CELL)))
  return { ix, iz }
}

function bridgeLocal(def: (typeof BRIDGES)[number], x: number, z: number): { s: number; u: number } {
  const dx = x - def.x
  const dz = z - def.z
  const c = Math.cos(def.yaw)
  const sn = Math.sin(def.yaw)
  return { s: dx * sn + dz * c, u: dx * c - dz * sn }
}

function bridgeIndexAt(x: number, z: number): number {
  for (let i = 0; i < BRIDGES.length; i++) {
    const { s, u } = bridgeLocal(BRIDGES[i], x, z)
    if (Math.abs(s) <= BRIDGES[i].halfLength && Math.abs(u) <= BRIDGES[i].halfWidth) return i
  }
  return -1
}

function bridgeCenterPoint(def: (typeof BRIDGES)[number], s: number): NavPoint {
  return { x: def.x + Math.sin(def.yaw) * s, z: def.z + Math.cos(def.yaw) * s }
}

const OPPOSITE_DIR = [1, 0, 3, 2, 7, 6, 5, 4]

function ensureCaches(): void {
  if (gridCache && bridgeCellCache) return
  const g = new Uint8Array(NAV_N * NAV_N)
  const bg = new Int8Array(NAV_N * NAV_N).fill(-1)
  for (let iz = 0; iz < NAV_N; iz++) {
    for (let ix = 0; ix < NAV_N; ix++) {
      const x = -HALF + (ix + 0.5) * NAV_CELL
      const z = -HALF + (iz + 0.5) * NAV_CELL
      const idx = iz * NAV_N + ix
      bg[idx] = bridgeIndexAt(x, z)
      let ok = Math.abs(x) <= MAP_HALF - 10 && Math.abs(z) <= MAP_HALF - 10
      if (ok && isWater(x, z)) ok = false
      if (ok && circleHitsObstacle(x, z, 1.6)) ok = false
      if (ok && groundNormalAt(x, z).y < MIN_GROUND_NORMAL_Y) ok = false
      g[idx] = ok ? 1 : 0
    }
  }
  gridCache = g
  bridgeCellCache = bg
  edgeCache = new Uint8Array(NAV_N * NAV_N * DIRS.length)
}

export function navGrid(): Uint8Array {
  ensureCaches()
  return gridCache as Uint8Array
}

function bridgeGrid(): Int8Array {
  ensureCaches()
  return bridgeCellCache as Int8Array
}

function cellWalkable(g: Uint8Array, ix: number, iz: number): boolean {
  return ix >= 0 && ix < NAV_N && iz >= 0 && iz < NAV_N && g[iz * NAV_N + ix] === 1
}

export function isWalkablePoint(x: number, z: number): boolean {
  if (isWater(x, z)) return false
  if (circleHitsObstacle(x, z, 1.6)) return false
  if (groundNormalAt(x, z).y < MIN_GROUND_NORMAL_Y) return false
  const c = cellPointToIndex(x, z)
  return cellWalkable(navGrid(), c.ix, c.iz)
}

function nearestWalkableIndex(g: Uint8Array, ix: number, iz: number): number {
  if (cellWalkable(g, ix, iz)) return iz * NAV_N + ix
  for (let r = 1; r <= 15; r++) {
    let best = -1
    let bestD = Infinity
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
        const cx = ix + dx
        const cz = iz + dz
        if (!cellWalkable(g, cx, cz)) continue
        const d = dx * dx + dz * dz
        if (d < bestD) {
          bestD = d
          best = cz * NAV_N + cx
        }
      }
    }
    if (best >= 0) return best
  }
  return -1
}

/** Resolve an arbitrary point to a nearby walkable point (exact if already walkable). */
export function resolveWalkablePoint(x: number, z: number): NavPoint | null {
  const g = navGrid()
  const c = cellPointToIndex(x, z)
  if (cellWalkable(g, c.ix, c.iz) && isWalkablePoint(x, z)) return { x, z }
  const idx = nearestWalkableIndex(g, c.ix, c.iz)
  if (idx < 0) return null
  return cellCenter(idx % NAV_N, Math.floor(idx / NAV_N))
}

/* ---- swept-line clearance for path smoothing (all obstacles incl. bridge rails) ---- */

interface CachedObstacle {
  circle: boolean
  x: number
  z: number
  c: number
  s: number
  hw: number
  hd: number
  r: number
}

const OBSTACLE_CACHE: CachedObstacle[] = OBSTACLES.map((o) => ({
  circle: o.shape === 'circle',
  x: o.x,
  z: o.z,
  c: Math.cos(o.yaw),
  s: Math.sin(o.yaw),
  hw: o.hw,
  hd: o.hd,
  r: o.r,
}))

function pointHitsAnyObstacle(x: number, z: number, radius: number): boolean {
  const r2 = radius * radius
  for (const o of OBSTACLE_CACHE) {
    const dx = x - o.x
    const dz = z - o.z
    if (o.circle) {
      const min = radius + o.r
      if (dx * dx + dz * dz < min * min) return true
    } else {
      const lx = dx * o.c - dz * o.s
      const lz = dx * o.s + dz * o.c
      const qx = clamp(lx, -o.hw, o.hw)
      const qz = clamp(lz, -o.hd, o.hd)
      const ex = lx - qx
      const ez = lz - qz
      if (ex * ex + ez * ez < r2) return true
    }
  }
  return false
}

function lineClearAll(a: NavPoint, b: NavPoint): boolean {
  const g = navGrid()
  const dist = Math.hypot(b.x - a.x, b.z - a.z)
  const steps = Math.max(1, Math.ceil(dist / 2))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = a.x + (b.x - a.x) * t
    const z = a.z + (b.z - a.z) * t
    const c = cellPointToIndex(x, z)
    if (!cellWalkable(g, c.ix, c.iz)) return false
    if (pointHitsAnyObstacle(x, z, 1.9)) return false
    if (isWater(x, z)) return false
  }
  return true
}

function obstacleSegmentBlocked(ax: number, az: number, bx: number, bz: number): boolean {
  const dist = Math.hypot(bx - ax, bz - az)
  const steps = Math.max(1, Math.ceil(dist / 2))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (pointHitsAnyObstacle(ax + (bx - ax) * t, az + (bz - az) * t, 1.9)) return true
  }
  return false
}

function edgeBlocked(idx: number, dirIndex: number, cx: number, cz: number, nx: number, nz: number): boolean {
  const cache = edgeCache as Uint8Array
  const key = idx * DIRS.length + dirIndex
  const cached = cache[key]
  if (cached !== 0) return cached === 1
  const a = cellCenter(cx, cz)
  const b = cellCenter(nx, nz)
  const blocked = obstacleSegmentBlocked(a.x, a.z, b.x, b.z)
  const value = blocked ? 1 : 2
  cache[key] = value
  const opp = OPPOSITE_DIR[dirIndex]
  if (opp !== undefined) cache[(nz * NAV_N + nx) * DIRS.length + opp] = value
  return blocked
}

interface HeapItem {
  idx: number
  f: number
}

class MinHeap {
  private items: HeapItem[] = []

  get size(): number {
    return this.items.length
  }

  private less(a: HeapItem, b: HeapItem): boolean {
    return a.f < b.f || (a.f === b.f && a.idx < b.idx)
  }

  push(item: HeapItem): void {
    const items = this.items
    items.push(item)
    let i = items.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!this.less(items[i], items[p])) break
      const tmp = items[i]
      items[i] = items[p]
      items[p] = tmp
      i = p
    }
  }

  pop(): HeapItem | undefined {
    const items = this.items
    if (items.length === 0) return undefined
    const top = items[0]
    const last = items.pop() as HeapItem
    if (items.length > 0) {
      items[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1
        const r = l + 1
        let m = i
        if (l < items.length && this.less(items[l], items[m])) m = l
        if (r < items.length && this.less(items[r], items[m])) m = r
        if (m === i) break
        const tmp = items[i]
        items[i] = items[m]
        items[m] = tmp
        i = m
      }
    }
    return top
  }
}

const DIRS: Array<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
]

function astar(g: Uint8Array, bg: Int8Array, start: number, goal: number): number[] | null {
  const total = NAV_N * NAV_N
  const gScore = new Float32Array(total).fill(Infinity)
  const came = new Int32Array(total).fill(-1)
  const closed = new Uint8Array(total)
  const heap = new MinHeap()
  const gx = goal % NAV_N
  const gz = Math.floor(goal / NAV_N)
  const heuristic = (idx: number): number => {
    const x = idx % NAV_N
    const z = Math.floor(idx / NAV_N)
    const dx = Math.abs(x - gx)
    const dz = Math.abs(z - gz)
    return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)
  }

  gScore[start] = 0
  heap.push({ idx: start, f: heuristic(start) })
  while (heap.size > 0) {
    const cur = heap.pop()
    if (!cur) break
    if (closed[cur.idx]) continue
    if (cur.idx === goal) break
    closed[cur.idx] = 1
    const cx = cur.idx % NAV_N
    const cz = Math.floor(cur.idx / NAV_N)
    const curBridge = bg[cur.idx]
    for (let di = 0; di < DIRS.length; di++) {
      const [dx, dz, cost] = DIRS[di]
      const nx = cx + dx
      const nz = cz + dz
      if (nx < 0 || nx >= NAV_N || nz < 0 || nz >= NAV_N) continue
      const ni = nz * NAV_N + nx
      if (g[ni] !== 1 || closed[ni]) continue
      if (dx !== 0 && dz !== 0) {
        if (g[cz * NAV_N + nx] !== 1 || g[nz * NAV_N + cx] !== 1) continue
      }
      const nextBridge = bg[ni]
      if (curBridge !== nextBridge) {
        if (curBridge >= 0 && nextBridge >= 0) continue
        const bi = curBridge >= 0 ? curBridge : nextBridge
        const b = BRIDGES[bi]
        // entering / leaving a bridge is only allowed along its span axis
        const perp = dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)
        if (Math.abs(perp) > 1e-6) continue
      }
      if (edgeBlocked(cur.idx, di, cx, cz, nx, nz)) continue
      const ng = gScore[cur.idx] + cost
      if (ng < gScore[ni]) {
        gScore[ni] = ng
        came[ni] = cur.idx
        heap.push({ idx: ni, f: ng + heuristic(ni) })
      }
    }
  }

  if (goal !== start && came[goal] === -1) return null
  const out: number[] = []
  let cur = goal
  for (let guard = 0; guard < total; guard++) {
    out.push(cur)
    if (cur === start) break
    cur = came[cur]
    if (cur < 0) return null
  }
  if (out[out.length - 1] !== start) return null
  out.reverse()
  return out
}

/** Find a smoothed 8-direction grid path from (sx,sz) to (tx,tz). */
export function findPath(sx: number, sz: number, tx: number, tz: number): NavPoint[] | null {
  const g = navGrid()
  const bg = bridgeGrid()
  const sc = cellPointToIndex(sx, sz)
  const tc = cellPointToIndex(tx, tz)
  const start = nearestWalkableIndex(g, sc.ix, sc.iz)
  const goal = nearestWalkableIndex(g, tc.ix, tc.iz)
  if (start < 0 || goal < 0) return null
  const raw = astar(g, bg, start, goal)
  if (!raw) return null

  const pts: NavPoint[] = [{ x: sx, z: sz }]
  const pushPoint = (p: NavPoint): void => {
    const last = pts[pts.length - 1]
    if (Math.hypot(p.x - last.x, p.z - last.z) > 0.5) pts.push(p)
  }
  let activeBridge = -1
  let activeS = 0
  for (const idx of raw) {
    const cc = cellCenter(idx % NAV_N, Math.floor(idx / NAV_N))
    const bi = bg[idx]
    if (bi >= 0) {
      const b = BRIDGES[bi]
      const local = bridgeLocal(b, cc.x, cc.z)
      if (activeBridge !== bi) {
        const sign = local.s >= 0 ? 1 : -1
        pushPoint(bridgeCenterPoint(b, sign * (b.halfLength + 1)))
      }
      pushPoint(bridgeCenterPoint(b, local.s))
      activeBridge = bi
      activeS = local.s
    } else {
      if (activeBridge >= 0) {
        const b = BRIDGES[activeBridge]
        const sign = activeS >= 0 ? 1 : -1
        pushPoint(bridgeCenterPoint(b, sign * (b.halfLength + 1)))
        activeBridge = -1
      }
      pushPoint(cc)
    }
  }
  if (activeBridge >= 0) {
    const b = BRIDGES[activeBridge]
    const sign = activeS >= 0 ? 1 : -1
    pushPoint(bridgeCenterPoint(b, sign * (b.halfLength + 1)))
  }
  if (isWalkablePoint(tx, tz)) pushPoint({ x: tx, z: tz })

  if (pts.length <= 1) return pts
  const smoothed: NavPoint[] = [pts[0]]
  let i = 0
  while (i < pts.length - 1) {
    let j = i + 1
    while (j + 1 < pts.length && lineClearAll(pts[i], pts[j + 1])) j++
    smoothed.push(pts[j])
    i = j
  }
  return smoothed
}
