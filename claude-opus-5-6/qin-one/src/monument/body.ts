/** 塔身：夯土坡墙、包砌条石、马面、台沿、御道、合唱台与塔基 */
import { Group, Mesh } from 'three'
import { BUMP, surfaceMaterial, type LitMaterial } from '../render/lit.ts'
import { Geo, rng, vnoise } from './geo.ts'
import { BODY_GLSL } from './bodyglsl.ts'
import { BUMP2, BLK_GLSL, CRACK, MACRO_SHADOW, S, TOWER_LIGHT } from './glsl.ts'
import { BATTER, CHOIR, PIER, PLINTH_R, PLINTH_Y, RE, RF, RS, SIGNAL, STEP, TIERS, TY, rampOf, rampY, wallFree, type Face } from './layout.ts'

/** 塔身材质编号 */
export const K = { EARTH: 0, STONE: 1, PAVE: 2, STEP: 3, RELIEF: 4, CORE: 5, TILE: 6, MASONRY: 7, CHART: 8, ROOF: 9, WOOD: 10 } as const

/** 坡墙表面起伏：只留很缓的鼓凹与零星冲沟，硬边的剥蚀交给着色器，否则低日头下像布褶 */
function relief(u: number, v: number, S: number): number {
  const e = Math.min(1, v / 3) * Math.min(1, (S - v) / 3)
  const w = (vnoise(u * 0.05 + 31, v * 0.06) - 0.5) * 0.45 + (vnoise(u * 0.31, v * 0.27 + 9) - 0.5) * 0.2
  return (w - Math.max(0, vnoise(u * 0.24 + 5, v * 0.022) - 0.62) * 1.5 * (0.45 + 0.55 * (v / S))) * e
}

const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2] as const

/** 把 u 区间按约 len 米一块错缝切开，避开 gaps */
function cut(u0: number, u1: number, len: number, rnd: () => number, f: (a: number, b: number) => void): void {
  let a = u0 - rnd() * len * 0.5
  while (a < u1) {
    const b = a + len * (0.72 + rnd() * 0.56), x0 = Math.max(a, u0), x1 = b > u1 - len * 0.3 ? u1 : b
    if (x1 > x0 + 0.05) f(x0, x1)
    a = x1 === u1 ? u1 : b
  }
}

function wall(g: Geo, f: Face, i: number, fine: number): void {
  const y0 = TY[i], y1 = TY[i + 1], r0 = RF[i], r1 = RE[i]
  const len = Math.hypot(y1 - y0, r0 - r1), sr = (r1 - r0) / len
  const R = (v: number) => r0 + sr * v
  const rnd = rng(f * 977 + i * 131 + 7)
  const ramp = rampOf(f).cheek, hide = f === 0 && CHOIR.tiers.includes(i) ? CHOIR.x1 : ramp
  g.push().rotY(YAW[f]).move(0, y0, r0).rotX(Math.atan2(r1 - r0, y1 - y0))
  // 夯土面：按不规则四边形分块，每块自带侧壁，崩解时可见厚度
  const cw = [10.6, 16.5, 18][fine], ch = [8.4, 13, 14][fine], sub = [3, 2, 1][fine]
  const nx = Math.max(6, Math.round((2 * r0) / cw)), ny = Math.max(3, Math.round(len / ch))
  const nodes = new Float64Array((nx + 1) * (ny + 1) * 2)
  for (let b = 0; b <= ny; b++) for (let a = 0; a <= nx; a++) {
    const v = (b / ny) * len + (b && b < ny ? (rnd() - 0.5) * ch * 0.55 : 0)
    const u = (a / nx) * 2 - 1, q = (b * (nx + 1) + a) * 2
    nodes[q] = u * R(v) + (a && a < nx ? (rnd() - 0.5) * cw * 0.55 : 0); nodes[q + 1] = v
  }
  const eps = 0.4
  const put = (u: number, v: number) => {
    const w = relief(u, v, len)
    return g.v(u, v, w, -(relief(u + eps, v, len) - w) / eps, -(relief(u, v + eps, len) - w) / eps, 1, u, v)
  }
  g.mat = K.EARTH
  for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
    const q = [(b * (nx + 1) + a) * 2, (b * (nx + 1) + a + 1) * 2, ((b + 1) * (nx + 1) + a + 1) * 2, ((b + 1) * (nx + 1) + a) * 2]
    const X = q.map(k => nodes[k]), Y = q.map(k => nodes[k + 1])
    if (Math.max(...X.map(Math.abs)) < hide - 0.5) continue
    g.block((X[0] + X[1] + X[2] + X[3]) / 4, (Y[0] + Y[1] + Y[2] + Y[3]) / 4, -1.4, rnd())
    const at = (s: number, t: number): [number, number] => [(X[0] * (1 - s) + X[1] * s) * (1 - t) + (X[3] * (1 - s) + X[2] * s) * t, (Y[0] * (1 - s) + Y[1] * s) * (1 - t) + (Y[3] * (1 - s) + Y[2] * s) * t]
    const base = g.n
    for (let t = 0; t <= sub; t++) for (let s = 0; s <= sub; s++) { const p = at(s / sub, t / sub); put(p[0], p[1]) }
    for (let t = 0; t < sub; t++) for (let s = 0; s < sub; s++) { const o = base + t * (sub + 1) + s; g.quad(o, o + 1, o + sub + 2, o + sub + 1) }
    g.mat = K.CORE
    for (let e = 0; e < 4; e++) {
      const p = [[0, 0], [1, 0], [1, 1], [0, 1]][e], r = [[1, 0], [1, 1], [0, 1], [0, 0]][e]
      const dx = X[(e + 1) & 3] - X[e], dy = Y[(e + 1) & 3] - Y[e]
      const k0 = g.n, c0 = at(p[0], p[1]), c1 = at(r[0], r[1]), h0 = relief(c0[0], c0[1], len), h1 = relief(c1[0], c1[1], len)
      // 侧壁上沿是直线，压到夯土面以下，免得在凹处露头
      let sink = 0.03
      for (let s = 1; s < sub; s++) { const t = s / sub, c = at(p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t); sink = Math.max(sink, h0 + (h1 - h0) * t - relief(c[0], c[1], len) + 0.03) }
      for (const [c, h] of [[c0, h0], [c1, h1]] as const) { g.v(c[0], c[1], -3.2, dy, -dx, 0, c[0], c[1], 0.8); g.v(c[0], c[1], h - sink, dy, -dx, 0, c[0], c[1]) }
      g.quad(k0, k0 + 2, k0 + 3, k0 + 1)
    }
    g.mat = K.EARTH
  }
  // 墙脚三层条石
  g.mat = K.STONE
  const L = [4.4, 7, 11][fine], courses = fine ? [[0, 2.8, 1.25], [2.8, 5.6, 0.9]] : [[0, 2.1, 1.25], [2.1, 4, 1.0], [4, 5.6, 0.8]]
  for (const [v0, v1, w] of courses) cut(-R(v0), R(v0), L, rnd, (a, b) => {
    if (Math.max(Math.abs(a), Math.abs(b)) < hide) return
    g.block((a + b) / 2, (v0 + v1) / 2, 0, rnd())
    g.slab(a, b, v0, v1, -1.5, w + (rnd() - 0.5) * 0.16, fine > 1 ? 0 : 0.09)
  })
  // 马面：分段收分的夯土立柱，下承石础
  for (let k = -Math.ceil(r0 / PIER); k < r0 / PIER; k++) {
    const u = (k + 0.5) * PIER
    if (!wallFree(f, i, u, 5)) continue
    const n = [5, 4, 3][fine], top = len - 7.4
    for (let s = 0; s < n; s++) {
      const a = s / n, b = (s + 1) / n, w0 = s ? 2.7 - a * 0.7 : 3.15, w1 = s ? 2.7 - b * 0.7 : 3.1, d0 = s ? 2.3 - a * 0.9 : 2.75, d1 = s ? 2.3 - b * 0.9 : 2.7
      const j = () => (rnd() - 0.5) * 0.12
      g.mat = s ? K.EARTH : K.STONE
      g.block(u, (a + b) / 2 * top, 0.4, rnd())
      g.rock([u - w0 + j(), a * top, -1.5, u + w0 + j(), a * top, -1.5, u - w1, b * top, -1.5, u + w1, b * top, -1.5,
        u - w0 + j(), a * top, d0 + j(), u + w0 + j(), a * top, d0 + j(), u - w1, b * top, d1, u + w1, b * top, d1], 0.14, 0b010000 | (s < n - 1 ? 0b1000 : 0) | (s ? 0b100 : 0), 0.85)
    }
  }
  g.pop()

  // 转角巨石：长短相错
  g.push().rotY(YAW[f])
  g.mat = K.STONE
  const nq = Math.round((y1 - y0) / [3.4, 3.4, 5][fine])
  for (let q = 0; q < nq; q++) {
    const a = y0 + ((y1 - y0 - 1.6) * q) / nq, b = y0 + ((y1 - y0 - 1.6) * (q + 1)) / nq
    const rA = r0 - BATTER * (a - y0) + 0.75 + rnd() * 0.25, rB = rA - BATTER * (b - a), lx = q & 1 ? 8.6 + rnd() : 5 + rnd(), lz = q & 1 ? 5 + rnd() : 8.6 + rnd()
    g.block(rA - lx / 2, (a + b) / 2, rA - lz / 2, rnd())
    g.rock([rA - lx, a, rA - lz, rA, a, rA - lz, rB - lx, b, rB - lz, rB, b, rB - lz, rA - lx, a, rA, rA, a, rA, rB - lx, b, rB, rB, b, rB], 0.22, 0, 0.8)
  }
  g.pop()
}

/** 台沿：两层挑檐石、栏板与望柱；其内为铺石台面 */
function terrace(g: Geo, f: Face, i: number, fine: number): void {
  const y = TY[i + 1], r = RE[i], inner = i + 1 < TIERS ? RF[i + 1] : 0
  const rnd = rng(f * 733 + i * 57 + 3), cheek = rampOf(f).cheek, L = [3.6, 6, 9][fine]
  g.push().rotY(YAW[f])
  g.mat = K.STONE
  cut(-r - 1.2, r + 1.2, L, rnd, (a, b) => {
    if (Math.max(Math.abs(a), Math.abs(b)) < cheek + 0.3) return
    g.block((a + b) / 2, y - 1.4, r, rnd())
    g.push().move(0, 0, r - 0.2); g.slab(a, b, y - 2.3, y - 1.05, -2, 1.75, 0.1, 0.5); g.pop()
  })
  cut(-r - 1.9, r + 1.9, L * 1.2, rnd, (a, b) => {
    if (Math.max(Math.abs(a), Math.abs(b)) < cheek + 0.3) return
    const o = r + 2.1 + (rnd() - 0.5) * 0.1
    g.block((a + b) / 2, y - 0.5, r, rnd())
    g.rock([a, y - 1.05, r - 1.6, b, y - 1.05, r - 1.6, a, y + 0.12, r - 1.6, b, y + 0.12, r - 1.6, a, y - 1.05, o, b, y - 1.05, o, a, y + 0.12, o, b, y + 0.12, o], fine ? 0 : 0.11, 0b10000, 0.7)
  })
  if (i < TIERS - 1) {
    // 栏板与望柱
    const pr = r + 1.35, gapSignal = f === 0 && i === SIGNAL.tier
    const pitch = [6, 12, 12][fine], n = Math.floor(pr / pitch)
    const open = (u: number) => Math.abs(u) < cheek + 0.6 || (gapSignal && Math.abs(u) < SIGNAL.x0 + (SIGNAL.n / 2 - 1) * SIGNAL.pitch + 3.2)
    for (let k = -n; k <= n; k++) {
      const u = k * pitch
      if (!open(u)) {
        g.mat = K.STONE
        g.block(u, y + 0.8, pr, rnd())
        g.frustum(u, y, pr, 0.82, 0.82, y + 1.55, 0.7, 0.7, 0, 0b1100)
        g.frustum(u, y + 1.55, pr, 1.02, 1.02, y + 1.78, 1.02, 1.02, fine ? 0 : 0.05)
        g.frustum(u, y + 1.78, pr, 0.72, 0.72, y + 2.3, 0.16, 0.16, 0, 0b100)
      }
      if (k < n && !open(u + pitch / 2)) {
        g.mat = K.MASONRY
        g.block(u + pitch / 2, y + 0.5, pr, rnd())
        g.box(u + pitch / 2, y + 0.56, pr, pitch - 0.7, 1.12, 0.42, fine ? 0 : 0.06, 0b111)
      }
    }
    // 旗台
    if (gapSignal) for (const s of [-1, 1]) for (let k = 0; k < SIGNAL.n / 2; k++) {
      g.mat = K.STONE
      const u = s * (SIGNAL.x0 + k * SIGNAL.pitch), h = SIGNAL.half
      g.block(u, y + 0.4, SIGNAL.r, rnd())
      g.frustum(u, y, SIGNAL.r, h * 2 + 0.5, h * 2 + 0.5, y + SIGNAL.rise, h * 2, h * 2, 0.07, 0b100)
      if (k) { g.mat = K.MASONRY; g.box(u - s * SIGNAL.pitch / 2, y + 0.3, SIGNAL.r + 1.6, SIGNAL.pitch - 3.2, 0.6, 0.42, 0.05, 0b100) }
    }
    paving(g, y, f & 1 ? inner : r + 0.4, inner - 0.6, r - 1.5, [7.6, 10, 13][fine], rnd)
  }
  g.pop()
}

/** 腰檐：墙顶挑出的瓦檐，下有斜撑与挑梁，转角起翘 */
function eave(g: Geo, f: Face, i: number, fine: number): void {
  const y = TY[i + 1], r = RE[i], rnd = rng(f * 311 + i * 17), hide = f === 0 && CHOIR.tiers.includes(i) ? CHOIR.x1 + 1.5 : rampOf(f).cheek
  const prof: [number, number][] = [[r + 1.2, y - 2.2], [r + 4, y - 3.9], [r + 7, y - 4.95]]
  const end = prof[2][0], pitch = [6, 8, 12][fine], n = Math.ceil(end / pitch)
  const lift = (u: number, j: number) => { const t = Math.max(0, 1 - (end - Math.abs(u)) / 11); return t * t * [0, 0.7, 2.1][j] }
  g.push().rotY(YAW[f])
  for (let k = -n * 2; k < n * 2; k++) {
    const a = Math.max((k * pitch) / 2, -end), b = Math.min(((k + 1) * pitch) / 2, end)
    if (b - a < 0.1 || (Math.max(Math.abs(a), Math.abs(b)) < hide + 0.2)) continue
    const lim = (u: number, q: number) => (Math.abs(u) < hide ? Math.sign(u) * hide : Math.max(-q, Math.min(q, u)))
    if (k & 1 || k === -n * 2) g.block((a + b) / 2, y - 3.6, r + 2.6, rnd())
    let v = 0
    for (let j = 0; j < 2; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], L = Math.hypot(r1 - r0, y1 - y0)
      const A = lim(a, r1), B = lim(b, r1), C = lim(b, r0), D = lim(a, r0), la = lift(A, j + 1), lb = lift(B, j + 1), lc = lift(C, j), ld = lift(D, j)
      g.mat = K.ROOF; g.face([A, y1 + la, r1, B, y1 + lb, r1, C, y0 + lc, r0, D, y0 + ld, r0], [A, v + L, B, v + L, C, v, D, v], 1, 1, 0.8, 0.8)
      g.mat = K.WOOD; g.face([D, y0 - 0.4 + ld, r0, C, y0 - 0.4 + lc, r0, B, y1 - 0.36 + lb, r1 - 0.12, A, y1 - 0.36 + la, r1 - 0.12], [D, v, C, v, B, v + L, A, v + L], 0.3, 0.3, 0.6, 0.6)
      v += L
    }
    const A = lim(a, end), B = lim(b, end), ye = prof[2][1], la = lift(A, 2), lb = lift(B, 2)
    g.mat = K.ROOF; g.face([A, ye - 0.36 + la, end - 0.12, B, ye - 0.36 + lb, end - 0.12, B, ye + lb, end, A, ye + la, end], [A, 90, B, 90, B, 90.36, A, 90.36], 0.8)
    const u = (k * pitch) / 2
    if (!(k & 1) && Math.abs(u) > hide + 0.4 && Math.abs(u) < r) {
      const w = 0.24, rw = r + BATTER * 9
      g.mat = K.WOOD
      g.rock([u - w, y - 9, rw - 0.6, u + w, y - 9, rw - 0.6, u - w, y - 5.3, r + 5.3, u + w, y - 5.3, r + 5.3, u - w, y - 8.5, rw + 0.1, u + w, y - 8.5, rw + 0.1, u - w, y - 4.9, r + 5.8, u + w, y - 4.9, r + 5.8], 0)
      if (!fine) g.box(u, y - 4.75, r + 4, 0.4, 0.44, 4.6)
    }
  }
  g.pop()
}

/** 水平铺石带：u 在 ±U，r 从 r0 到 r1 */
function paving(g: Geo, y: number, U: number, r0: number, r1: number, size: number, rnd: () => number): void {
  g.mat = K.PAVE
  const n = Math.max(1, Math.round((r1 - r0) / size))
  g.push().move(0, y, 0).rotX(-Math.PI / 2)
  for (let j = 0; j < n; j++) {
    const a = r0 + ((r1 - r0) * j) / n, b = r0 + ((r1 - r0) * (j + 1)) / n
    cut(-U, U, size, rnd, (u0, u1) => { g.block((u0 + u1) / 2, -(a + b) / 2, -0.6, rnd()); g.slab(u0, u1, -b, -a, -1.6, 0, 0) })
  }
  g.pop()
}

/** 御道：两侧踏跺夹丹陛，外缘垂带。四面共用，-z 面最宽 */
function ramp(g: Geo, f: Face, tiers: number[], base: boolean): void {
  const { danbi, stair, cheek, cheekRise } = rampOf(f), rnd = rng(f * 71 + 5)
  g.push().rotY(YAW[f])
  const step = STEP[f], seg = f === 0 ? 5 : 7.5
  /** 一段踏跺：自 (rA, yA) 起，n 级 */
  const flight = (rA: number, yA: number, rise: number, run: number) => {
    const n = Math.round(rise / step), h = rise / n, d = run / n
    for (const s of [-1, 1]) for (let x = danbi; x < stair - 0.01; x += seg) {
      const u0 = s > 0 ? x : -x - seg, u1 = u0 + seg
      let sd = rnd()
      for (let k = 0; k < n; k++) {
        if (k % 6 === 0) { sd = rnd(); const m = Math.min(k + 3, n); g.block((u0 + u1) / 2, yA + m * h - 0.6, rA - m * d, sd) }
        const y = yA + k * h, r = rA - k * d, w = 0.02 * (rnd() - 0.5)
        g.mat = K.STEP
        g.face([u0, y, r, u1, y, r, u1, y + h, r - w, u0, y + h, r - w], [u0, 0, u1, 0, u1, h, u0, h], 0.45, 0.45, 1, 1)
        g.face([u0, y + h, r - w, u1, y + h, r - w, u1, y + h, r - d, u0, y + h, r - d], [u0, h, u1, h, u1, h + d, u0, h + d], 1, 1, 0.55, 0.55)
      }
    }
    // 丹陛
    if (danbi) {
      const L = Math.hypot(rise, run), m = Math.max(1, Math.round(L / 4)), a = Math.atan2(run, rise)
      g.push().move(0, yA, rA).rotX(-a)
      for (let k = 0; k < m; k++) {
        const v0 = (L * k) / m, v1 = (L * (k + 1)) / m - (k === m - 1 ? 0.42 : 0)
        g.block(0, (v0 + v1) / 2, -0.5, rnd()); g.mat = K.RELIEF
        g.slab(-danbi + 0.75, danbi - 0.75, v0, v1, -1.2, 0.26, 0)
        g.mat = K.STONE
        for (const s of [-1, 1]) { const c = s * (danbi - 0.38); g.block(c, (v0 + v1) / 2, 0, rnd()); g.slab(c - 0.38, c + 0.38, v0, v1, -1.2, 0.46, 0.05, 0.6) }
      }
      g.pop()
    }
    // 垂带石
    const L = Math.hypot(rise, run), m = Math.max(1, Math.round(L / 3.2)), a = Math.atan2(run, rise)
    g.push().move(0, yA, rA).rotX(-a)
    for (const s of [-1, 1]) for (let k = 0; k < m; k++) {
      const c = s * (stair + cheek) / 2, w = (cheek - stair) / 2
      g.mat = K.STONE; g.block(c, (L * (k + 0.5)) / m, 0, rnd())
      g.slab(c - w, c + w, (L * k) / m, (L * (k + 1)) / m, -1.6, cheekRise * 0.72 + (rnd() - 0.5) * 0.05, 0.07, 0.5)
    }
    g.pop()
  }
  const landing = (r0: number, r1: number, y: number) => {
    g.push().move(0, y, 0).rotX(-Math.PI / 2)
    const n = Math.max(1, Math.round((r1 - r0) / 3))
    for (let j = 0; j < n; j++) {
      const a = r0 + ((r1 - r0) * j) / n, b = r0 + ((r1 - r0) * (j + 1)) / n
      g.mat = K.PAVE
      cut(-stair, stair, 4, rnd, (u0, u1) => { g.block((u0 + u1) / 2, -(a + b) / 2, -0.5, rnd()); g.slab(u0, u1, -b, -a, -1.4, 0, 0) })
      g.mat = K.STONE
      for (const s of [-1, 1]) { const c = s * (stair + cheek) / 2, w = (cheek - stair) / 2; g.block(c, -(a + b) / 2, 0, rnd()); g.slab(c - w, c + w, -b, -a, -1.6, cheekRise, 0.07, 0.5) }
    }
    g.pop()
  }
  /** 御道侧墙，从台面起到垂带 */
  const flank = (r0: number, r1: number) => {
    const n = Math.max(1, Math.round((r1 - r0) / 4))
    for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
      const a = r0 + ((r1 - r0) * k) / n, b = r0 + ((r1 - r0) * (k + 1)) / n, ya = rampY(a) + cheekRise * 0.7, yb = rampY(b) + cheekRise * 0.7
      let bottom = 0
      for (let i = 0; i < TIERS; i++) if (b <= RF[i] + 0.01) bottom = TY[i]
      if (b > RF[0]) bottom = a > PLINTH_R ? 0 : PLINTH_Y
      const x = s * (cheek - 0.04), q = s > 0 ? [b, a] : [a, b], y = s > 0 ? [yb, ya] : [ya, yb]
      g.mat = K.MASONRY; g.block(x, (Math.max(ya, yb) + bottom) / 2, (a + b) / 2, rnd())
      g.face([x, bottom, q[0], x, bottom, q[1], x, y[1], q[1], x, y[0], q[0]], [q[0], bottom, q[1], bottom, q[1], y[1], q[0], y[0]], 0.6, 0.6, 1, 1)
    }
  }
  if (base) { flight(PLINTH_R + PLINTH_Y, 0, PLINTH_Y, PLINTH_Y); landing(RS[0], PLINTH_R, PLINTH_Y); flank(RF[0], PLINTH_R + PLINTH_Y) }
  for (const i of tiers) {
    const rise = TY[i + 1] - TY[i]
    flight(RS[i], TY[i], rise, RS[i] - RE[i])
    if (i + 1 < TIERS) landing(RS[i + 1], RE[i], TY[i + 1])
    flank(i + 1 < TIERS ? RF[i + 1] : RE[i], RF[i])
  }
  g.pop()
}

/** 合唱台 */
function choirStand(g: Geo, i: number): void {
  const n = Math.round((TY[i + 1] - TY[i]) / CHOIR.step), h = CHOIR.step, y0 = TY[i], r0 = RE[i] + n, rnd = rng(i * 19)
  g.push().rotY(YAW[0])
  for (const s of [-1, 1]) {
    const a = s > 0 ? CHOIR.x0 : -CHOIR.x1, b = s > 0 ? CHOIR.x1 : -CHOIR.x0, w = (b - a) / 5
    for (let c = 0; c < 5; c++) for (let k = 0; k < n; k++) {
      const u0 = a + c * w, u1 = u0 + w, y = y0 + k * h, r = r0 - k * h
      g.mat = K.STEP; if (k % 2 === 0) g.block((u0 + u1) / 2, y + 0.2, r - 1, rnd())
      g.face([u0, y, r, u1, y, r, u1, y + h, r, u0, y + h, r], [u0, 0, u1, 0, u1, h, u0, h], 0.5, 0.5, 1, 1)
      g.face([u0, y + h, r, u1, y + h, r, u1, y + h, r - h, u0, y + h, r - h], [u0, h, u1, h, u1, h * 2, u0, h * 2], 1, 1, 0.6, 0.6)
    }
    // 外侧挡墙与压顶
    const x = s * CHOIR.x1, m = Math.round(n / 4)
    for (let k = 0; k < m; k++) {
      const ra = r0 - (n * k) / m, rb = r0 - (n * (k + 1)) / m, ya = y0 + (n * k) / m, yb = y0 + (n * (k + 1)) / m, o = s > 0 ? x : x - 1.5
      g.mat = K.STONE; g.block(x, (ya + yb) / 2, (ra + rb) / 2, rnd())
      g.rock([o, y0 - 0.1, rb, o + 1.5, y0 - 0.1, rb, o, yb + 1.1, rb, o + 1.5, yb + 1.1, rb, o, y0 - 0.1, ra, o + 1.5, y0 - 0.1, ra, o, ya + 1.1, ra, o + 1.5, ya + 1.1, ra], 0.08, 0b010100, 0.7)
    }
  }
  g.pop()
}

/** 塔基须弥座与神道铺地 */
function plinth(g: Geo, f: Face, fine: number): void {
  const rnd = rng(f + 401), cheek = rampOf(f).cheek, L = [3.8, 7, 10][fine], P = PLINTH_R
  g.push().rotY(YAW[f])
  g.mat = K.STONE
  for (const [y0, y1, o] of [[-1.5, 0.75, 0.9], [0.75, 2.25, 0.25], [2.25, 3.02, 0.8]]) cut(-P - o, P + o, L, rnd, (a, b) => {
    if (Math.max(Math.abs(a), Math.abs(b)) < cheek) return
    g.block((a + b) / 2, (y0 + y1) / 2, P, rnd())
    g.rock([a, y0, P - 2, b, y0, P - 2, a, y1, P - 2, b, y1, P - 2, a, y0, P + o, b, y0, P + o, a, y1, P + o, b, y1, P + o], 0.09, 0b010100, 0.6)
  })
  const n = Math.floor(P / [6, 12, 12][fine])
  for (let k = -n; k <= n; k++) {
    const u = k * [6, 12, 12][fine]
    if (Math.abs(u) < cheek + 1) continue
    g.mat = K.STONE; g.block(u, 3.8, P, rnd())
    g.frustum(u, PLINTH_Y, P - 0.4, 0.9, 0.9, PLINTH_Y + 1.6, 0.78, 0.78, 0.05, 0b1100)
    g.frustum(u, PLINTH_Y + 1.6, P - 0.4, 1.1, 1.1, PLINTH_Y + 1.85, 1.1, 1.1, 0.05)
    g.frustum(u, PLINTH_Y + 1.85, P - 0.4, 0.8, 0.8, PLINTH_Y + 2.45, 0.16, 0.16, 0)
  }
  paving(g, PLINTH_Y, f & 1 ? RF[0] : P - 1.5, RF[0] - 0.6, P - 1.5, [6.5, 10, 13][fine], rnd)
  g.pop()
}

/** 内核：石块剥离后露出的夯土芯，另有一层更深的实体兜底 */
function core(g: Geo): void {
  g.mat = K.CORE
  const rnd = rng(99)
  for (let i = 0; i < TIERS; i++) for (let f = 0; f < 4; f++) {
    const y0 = TY[i] - 3, y1 = TY[i + 1] - 1.7, a = RF[i] - 2.4, b = RE[i] - 2.4, len = Math.hypot(y1 - y0, a - b), n = Math.max(3, Math.round((2 * a) / 26))
    g.push().rotY(YAW[f]).move(0, y0, a).rotX(Math.atan2(b - a, y1 - y0))
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const v0 = (len * j) / 2, v1 = (len * (j + 1)) / 2, w = (v: number) => a + ((b - a) * v) / len, t0 = (k / n) * 2 - 1, t1 = ((k + 1) / n) * 2 - 1
      g.block(((t0 + t1) / 2) * w((v0 + v1) / 2), (v0 + v1) / 2, -5, Math.min(0.999, 0.75 + rnd() * 0.25))
      const p = [t0 * w(v0), v0, t1 * w(v0), v0, t1 * w(v1), v1, t0 * w(v1), v1]
      g.face([p[0], p[1], 0, p[2], p[3], 0, p[4], p[5], 0, p[6], p[7], 0], p)
      for (let e = 0; e < 4; e++) { const c = e * 2, d = ((e + 1) & 3) * 2; g.face([p[c], p[c + 1], -11, p[d], p[d + 1], -11, p[d], p[d + 1], 0, p[c], p[c + 1], 0], [p[c], 0, p[d], 0, p[d], 11, p[c], 11], 0.4, 0.4, 0.9, 0.9) }
    }
    g.pop()
    g.push().rotY(YAW[f]).rotX(-Math.PI / 2)
    const inner = i + 1 < TIERS ? RF[i + 1] - 4 : 0
    for (let k = 0; k < n; k++) {
      const t0 = (k / n) * 2 - 1, t1 = ((k + 1) / n) * 2 - 1
      // 塔顶平台下的一层不动，托住方砖
      if (inner) g.block(((t0 + t1) / 2) * b, -(inner + b) / 2, y1, 0.75 + rnd() * 0.24); else g.still(0)
      g.face([t0 * b, -b, y1, t1 * b, -b, y1, t1 * inner, -inner, y1, t0 * inner, -inner, y1], [t0 * b, -b, t1 * b, -b, t1 * inner, -inner, t0 * inner, -inner])
    }
    g.pop()
  }
  // 兜底实体，不参与崩解
  g.push()
  for (let f = 0; f < 4; f++) for (let i = 0; i < TIERS; i++) {
    const a = RF[i] - 17, b = RE[i] - 17, y0 = TY[i] - 12, y1 = TY[i + 1] - 12, c = i + 1 < TIERS ? RF[i + 1] - 17 : 0
    g.push().rotY(YAW[f]); g.still(0)
    if (b > 2) { g.face([-a, y0, a, a, y0, a, b, y1, b, -b, y1, b], [-a, y0, a, y0, b, y1, -b, y1], 0.5); if (c > 0) g.face([-b, y1, b, b, y1, b, c, y1, c, -c, y1, c], [-b, 0, b, 0, c, 20, -c, 20], 0.5) }
    g.pop()
  }
  g.pop()
}

export function bodyMaterial(): LitMaterial {
  return surfaceMaterial({
    name: 'pagoda-body',
    uniforms: { ...S },
    varyings: 'VARY vec2 vUv; VARY vec3 vK; VARY vec3 vR; VARY vec4 vC;',
    vertexHead: `in vec2 aUv; in vec4 aKey; in vec4 aBlk;\n${BLK_GLSL}${CRACK}`,
    vertex: /* glsl */ `
      vUv=aUv; vK=vec3(aKey.x,aKey.y/255.,aKey.z/255.); vR=P; vec3 C=aBlk.xyz*BLK_RANGE; vC=vec4(C,aBlk.w);
      if(aBlk.y*BLK_RANGE>-300.) crackMove(P,N,C,aBlk.w);`,
    fragmentHead: BUMP + BUMP2 + TOWER_LIGHT + MACRO_SHADOW + BODY_GLSL,
    surface: /* glsl */ `body(s,P);`,
  })
}

export function buildBody(): { group: Group; material: LitMaterial; faces: Mesh[][] } {
  const group = new Group(), material = bodyMaterial()
  const add = (g: Geo, name: string): Mesh => { const m = new Mesh(g.build(), material); m.name = name; m.castShadow = true; m.frustumCulled = true; group.add(m); return m }
  const faces: Mesh[][] = [[], [], [], []]
  const parts: [Face, number[], number][] = [[0, [0, 1, 2], 0], [0, [3, 4, 5], 0], [0, [6, 7, 8], 0], [1, [0, 1, 2, 3, 4, 5, 6, 7, 8], 1], [3, [0, 1, 2, 3, 4, 5, 6, 7, 8], 1], [2, [0, 1, 2, 3, 4, 5, 6, 7, 8], 2]]
  for (const [f, tiers, fine] of parts) {
    const g = new Geo(f === 0 ? 110000 : 130000, true)
    for (const i of tiers) { wall(g, f, i, fine); terrace(g, f, i, fine); eave(g, f, i, fine); if (f === 0 && CHOIR.tiers.includes(i)) choirStand(g, i) }
    ramp(g, f, tiers, tiers[0] === 0)
    if (tiers[0] === 0) plinth(g, f, fine)
    faces[f].push(add(g, `body-${f}-${tiers[0]}`))
  }
  const c = new Geo(20000, true)
  core(c)
  add(c, 'body-core')
  return { group, material, faces }
}
