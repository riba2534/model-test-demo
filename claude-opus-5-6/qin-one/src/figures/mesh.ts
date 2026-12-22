/** 距离场 → 三角网格：稀疏求值、表面网、二次误差简化 */
import type { Box, F3 } from './sdf.ts'

export interface Tri { pos: Float64Array; idx: Uint32Array }

/** 表面网：每个跨越零值的格子一个顶点，再沿梯度落回零等值面 */
export function polygonize(f: F3, b: Box, h: number, lip = 1.25): Tri {
  const m = h * 1.5, x0 = b[0] - m, y0 = b[1] - m, z0 = b[2] - m
  const up = (l: number) => Math.ceil((l + 2 * m) / h / 4) * 4
  const cx = up(b[3] - b[0]), cy = up(b[4] - b[1]), cz = up(b[5] - b[2])
  const nx = cx + 1, ny = cy + 1, nz = cz + 1, sxy = nx * ny
  const val = new Float32Array(sxy * nz).fill(NaN), leaves: number[] = []
  const visit = (i: number, j: number, k: number, s: number) => {
    if (i >= cx || j >= cy || k >= cz) return
    const c = s / 2, d = f(x0 + (i + c) * h, y0 + (j + c) * h, z0 + (k + c) * h)
    if (Math.abs(d) > c * h * 1.7321 * lip) return
    if (s > 4) { const q = s / 2; for (let n = 0; n < 8; n++) visit(i + (n & 1) * q, j + ((n >> 1) & 1) * q, k + (n >> 2) * q, q); return }
    leaves.push(i, j, k)
    for (let c2 = 0; c2 <= 4; c2++) for (let b2 = 0; b2 <= 4; b2++) for (let a2 = 0; a2 <= 4; a2++) {
      const o = i + a2 + (j + b2) * nx + (k + c2) * sxy
      if (val[o] !== val[o]) val[o] = f(x0 + (i + a2) * h, y0 + (j + b2) * h, z0 + (k + c2) * h)
    }
  }
  for (let k = 0; k < cz; k += 16) for (let j = 0; j < cy; j += 16) for (let i = 0; i < cx; i += 16) visit(i, j, k, 16)

  const id = new Int32Array(sxy * nz).fill(-1), P: number[] = [], cells: number[] = []
  const co = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1], E = [0, 1, 0, 2, 0, 4, 1, 3, 1, 5, 2, 3, 2, 6, 3, 7, 4, 5, 4, 6, 5, 7, 6, 7]
  const v = new Float64Array(8)
  for (let l = 0; l < leaves.length; l += 3) for (let c = 0; c < 4; c++) for (let b2 = 0; b2 < 4; b2++) for (let a = 0; a < 4; a++) {
    const i = leaves[l]! + a, j = leaves[l + 1]! + b2, k = leaves[l + 2]! + c, o = i + j * nx + k * sxy
    let s = 0
    for (let n = 0; n < 8; n++) { v[n] = val[o + co[n]!]!; if (v[n]! < 0) s |= 1 << n }
    if (s === 0 || s === 255) continue
    let px = 0, py = 0, pz = 0, cnt = 0
    for (let e = 0; e < 24; e += 2) {
      const p = E[e]!, q = E[e + 1]!, vp = v[p]!, vq = v[q]!
      if (vp < 0 === vq < 0) continue
      const t = vp / (vp - vq)
      px += (p & 1) + ((q & 1) - (p & 1)) * t; py += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; pz += (p >> 2) + ((q >> 2) - (p >> 2)) * t; cnt++
    }
    id[o] = P.length / 3; cells.push(i, j, k)
    P.push(x0 + (i + px / cnt) * h, y0 + (j + py / cnt) * h, z0 + (k + pz / cnt) * h)
  }
  const pos = Float64Array.from(P), e = h * 0.35
  for (let i = 0; i < pos.length; i += 3) for (let it = 0; it < 2; it++) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!
    const a = f(x + e, y - e, z - e), b2 = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e)
    const gx = a - b2 - c + d, gy = -a - b2 + c + d, gz = -a + b2 - c + d, g2 = gx * gx + gy * gy + gz * gz
    if (g2 < 1e-14) break
    const s = Math.max(-0.7 * h, Math.min(0.7 * h, (a + b2 + c + d) / 4 * 4 * e / Math.sqrt(g2))) / Math.sqrt(g2)
    pos[i] = x - gx * s; pos[i + 1] = y - gy * s; pos[i + 2] = z - gz * s
  }
  const I: number[] = [], quad = (a: number, b2: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b2 < 0 || c < 0 || d < 0) return
    // 沿较短的对角线切开
    const l = (p: number, q: number) => (pos[p * 3]! - pos[q * 3]!) ** 2 + (pos[p * 3 + 1]! - pos[q * 3 + 1]!) ** 2 + (pos[p * 3 + 2]! - pos[q * 3 + 2]!) ** 2
    if (l(a, c) > l(b2, d)) { const t = a; a = b2; b2 = c; c = d; d = t }
    if (flip) I.push(a, c, b2, a, d, c); else I.push(a, b2, c, a, c, d)
  }
  for (let n = 0; n < cells.length; n += 3) {
    const i = cells[n]!, j = cells[n + 1]!, k = cells[n + 2]!, o = i + j * nx + k * sxy, s = val[o]! < 0
    if (j > 0 && k > 0 && s !== val[o + 1]! < 0) quad(id[o]!, id[o - nx]!, id[o - nx - sxy]!, id[o - sxy]!, s)
    if (i > 0 && k > 0 && s !== val[o + nx]! < 0) quad(id[o]!, id[o - sxy]!, id[o - 1 - sxy]!, id[o - 1]!, s)
    if (i > 0 && j > 0 && s !== val[o + sxy]! < 0) quad(id[o]!, id[o - 1]!, id[o - 1 - nx]!, id[o - nx]!, s)
  }
  return orient({ pos, idx: Uint32Array.from(I) }, f)
}

/** 以梯度校正整体朝向 */
function orient(t: Tri, f: F3): Tri {
  const { pos, idx } = t, step = Math.max(3, Math.floor(idx.length / 3 / 64) * 3)
  let s = 0
  for (let i = 0; i < idx.length; i += step) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (l < 1e-12) continue
    const e = 0.002 / l, x = (pos[a]! + pos[b]! + pos[c]!) / 3, y = (pos[a + 1]! + pos[b + 1]! + pos[c + 1]!) / 3, z = (pos[a + 2]! + pos[b + 2]! + pos[c + 2]!) / 3
    s += Math.sign(f(x + nx * e, y + ny * e, z + nz * e) - f(x - nx * e, y - ny * e, z - nz * e))
  }
  if (s < 0) for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = q }
  return t
}

/** 去掉未引用的顶点 */
export function compact(pos: ArrayLike<number>, idx: ArrayLike<number>): Tri {
  const map = new Int32Array(pos.length / 3).fill(-1), P: number[] = [], I = new Uint32Array(idx.length)
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i]!
    if (map[v]! < 0) { map[v] = P.length / 3; P.push(pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!) }
    I[i] = map[v]!
  }
  return { pos: Float64Array.from(P), idx: I }
}

/**
 * 边折叠简化。targets 为递减的三角形数，逐个给出快照；weight 越大的部位保留越多细节。
 */
export function simplify(src: Tri, targets: number[], weight?: F3): Tri[] {
  const nv = src.pos.length / 3, nf = src.idx.length / 3
  const P = src.pos.slice(), F = Int32Array.from(src.idx), Q = new Float64Array(nv * 10)
  const head = new Int32Array(nv).fill(-1), tail = new Int32Array(nv).fill(-1), next = new Int32Array(nf * 3).fill(-1)
  const dead = new Uint8Array(nf), gone = new Uint8Array(nv), ver = new Int32Array(nv)
  const link = (v: number, c: number) => { if (head[v]! < 0) head[v] = c; else next[tail[v]!] = c; tail[v] = c }
  const plane = (v: number, a: number, b: number, c: number, d: number, w: number) => {
    const o = v * 10
    Q[o]! += w * a * a; Q[o + 1]! += w * a * b; Q[o + 2]! += w * a * c; Q[o + 3]! += w * a * d; Q[o + 4]! += w * b * b
    Q[o + 5]! += w * b * c; Q[o + 6]! += w * b * d; Q[o + 7]! += w * c * c; Q[o + 8]! += w * c * d; Q[o + 9]! += w * d * d
  }
  const N = new Float64Array(nf * 3)
  for (let t = 0; t < nf; t++) {
    const a = F[t * 3]! * 3, b = F[t * 3 + 1]! * 3, c = F[t * 3 + 2]! * 3
    const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-20
    nx /= l; ny /= l; nz /= l
    N[t * 3] = nx; N[t * 3 + 1] = ny; N[t * 3 + 2] = nz
    const d = -(nx * P[a]! + ny * P[a + 1]! + nz * P[a + 2]!)
    const w = l / 6 * (weight ? weight((P[a]! + P[b]! + P[c]!) / 3, (P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3, (P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3) : 1)
    for (let k = 0; k < 3; k++) { const v = F[t * 3 + k]!; link(v, t * 3 + k); plane(v, nx, ny, nz, d, w) }
  }
  // 开放边界加垂直约束面
  for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) {
    const a = F[t * 3 + k]!, b = F[t * 3 + (k + 1) % 3]!
    let paired = false
    for (let c = head[b]!; c >= 0 && !paired; c = next[c]!) { const q = (c / 3 | 0) * 3; paired = F[q + (c - q + 1) % 3] === a }
    if (paired) continue
    const ex = P[b * 3]! - P[a * 3]!, ey = P[b * 3 + 1]! - P[a * 3 + 1]!, ez = P[b * 3 + 2]! - P[a * 3 + 2]!, nx = N[t * 3]!, ny = N[t * 3 + 1]!, nz = N[t * 3 + 2]!
    let px = ey * nz - ez * ny, py = ez * nx - ex * nz, pz = ex * ny - ey * nx
    const l = Math.sqrt(px * px + py * py + pz * pz) || 1e-20
    px /= l; py /= l; pz /= l
    const d = -(px * P[a * 3]! + py * P[a * 3 + 1]! + pz * P[a * 3 + 2]!), w = l * l * 0.6
    plane(a, px, py, pz, d, w); plane(b, px, py, pz, d, w)
  }

  // 可复用编号的二叉堆
  let cap = nf * 3 + 1024, hu = new Int32Array(cap), hv = new Int32Array(cap), hs = new Int32Array(cap), hc = new Float64Array(cap), heap = new Int32Array(cap), size = 0, top = 0
  const free: number[] = [], opt = new Float64Array(3)
  const solve = (u: number, v: number): number => {
    const a = u * 10, b = v * 10
    const q0 = Q[a]! + Q[b]!, q1 = Q[a + 1]! + Q[b + 1]!, q2 = Q[a + 2]! + Q[b + 2]!, q3 = Q[a + 3]! + Q[b + 3]!, q4 = Q[a + 4]! + Q[b + 4]!
    const q5 = Q[a + 5]! + Q[b + 5]!, q6 = Q[a + 6]! + Q[b + 6]!, q7 = Q[a + 7]! + Q[b + 7]!, q8 = Q[a + 8]! + Q[b + 8]!, q9 = Q[a + 9]! + Q[b + 9]!
    const ux = P[u * 3]!, uy = P[u * 3 + 1]!, uz = P[u * 3 + 2]!, vx = P[v * 3]!, vy = P[v * 3 + 1]!, vz = P[v * 3 + 2]!
    const mx = (ux + vx) / 2, my = (uy + vy) / 2, mz = (uz + vz) / 2, L = (ux - vx) ** 2 + (uy - vy) ** 2 + (uz - vz) ** 2
    const g = (q0 + q4 + q7) * 2e-3 + 1e-18, A = q0 + g, D = q4 + g, H = q7 + g, rx = g * mx - q3, ry = g * my - q6, rz = g * mz - q8
    const c0 = D * H - q5 * q5, c1 = q2 * q5 - q1 * H, c2 = q1 * q5 - q2 * D, det = A * c0 + q1 * c1 + q2 * c2
    let x = (c0 * rx + c1 * ry + c2 * rz) / det, y = (c1 * rx + (A * H - q2 * q2) * ry + (q1 * q2 - A * q5) * rz) / det, z = (c2 * rx + (q1 * q2 - A * q5) * ry + (A * D - q1 * q1) * rz) / det
    if (!((x - mx) ** 2 + (y - my) ** 2 + (z - mz) ** 2 < L * 2)) { x = mx; y = my; z = mz }
    opt[0] = x; opt[1] = y; opt[2] = z
    const e = q0 * x * x + 2 * q1 * x * y + 2 * q2 * x * z + 2 * q3 * x + q4 * y * y + 2 * q5 * y * z + 2 * q6 * y + q7 * z * z + 2 * q8 * z + q9
    return Math.max(e, 0) + (q0 + q4 + q7) * L * 4e-4
  }
  const push = (u: number, v: number) => {
    if (top >= cap && !free.length) {
      const n = cap * 2, G = <T extends Int32Array | Float64Array>(o: T, C: new (n: number) => T) => { const r = new C(n); r.set(o as never); return r }
      hu = G(hu, Int32Array); hv = G(hv, Int32Array); hs = G(hs, Int32Array); hc = G(hc, Float64Array); heap = G(heap, Int32Array); cap = n
    }
    const e = free.length ? free.pop()! : top++, c = solve(u, v)
    hu[e] = u; hv[e] = v; hs[e] = ver[u]! + ver[v]!; hc[e] = c
    let i = size++
    while (i > 0) { const p = (i - 1) >> 1; if (hc[heap[p]!]! <= c) break; heap[i] = heap[p]!; i = p }
    heap[i] = e
  }
  const pop = (): number => {
    const r = heap[0]!, l = heap[--size]!, c = hc[l]!
    let i = 0
    for (;;) { let k = 2 * i + 1; if (k >= size) break; if (k + 1 < size && hc[heap[k + 1]!]! < hc[heap[k]!]!) k++; if (hc[heap[k]!]! >= c) break; heap[i] = heap[k]!; i = k }
    heap[i] = l
    return r
  }
  for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) { const a = F[t * 3 + k]!, b = F[t * 3 + (k + 1) % 3]!; if (a < b) push(a, b); else { let paired = false; for (let c = head[b]!; c >= 0 && !paired; c = next[c]!) { const q = (c / 3 | 0) * 3; paired = F[q + (c - q + 1) % 3] === a } if (!paired) push(b, a) } }

  let live = nf
  const mark = new Int32Array(nv), out: Tri[] = []
  let tick = 0, strict = 0.25
  const snap = () => { const I: number[] = []; for (let t = 0; t < nf; t++) if (!dead[t]) I.push(F[t * 3]!, F[t * 3 + 1]!, F[t * 3 + 2]!); return compact(P, I) }
  const flips = (v: number, o: number, x: number, y: number, z: number): boolean => {
    for (let c = head[v]!; c >= 0; c = next[c]!) {
      const t = c / 3 | 0
      if (dead[t]) continue
      const k = c - t * 3, a = F[t * 3 + (k + 1) % 3]!, b = F[t * 3 + (k + 2) % 3]!
      if (a === o || b === o) continue
      const ax = P[a * 3]! - x, ay = P[a * 3 + 1]! - y, az = P[a * 3 + 2]! - z, bx = P[b * 3]! - x, by = P[b * 3 + 1]! - y, bz = P[b * 3 + 2]! - z
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.sqrt(nx * nx + ny * ny + nz * nz)
      if (nx * N[t * 3]! + ny * N[t * 3 + 1]! + nz * N[t * 3 + 2]! < strict * l || l < 1e-14) return true
    }
    return false
  }
  for (const goal of targets) {
    for (;;) {
      // 走投无路时放宽翻面限制，全部边重新入堆
      if (live > goal && size === 0 && strict > -0.6) { strict -= 0.4; for (let t = 0; t < nf; t++) if (!dead[t]) for (let k = 0; k < 3; k++) push(F[t * 3 + k]!, F[t * 3 + (k + 1) % 3]!) }
      if (live <= goal || size === 0) break
      const e = pop(), u = hu[e]!, v = hv[e]!, s = hs[e]!
      free.push(e)
      if (gone[u] || gone[v] || s !== ver[u]! + ver[v]!) continue
      // 连通性检查：公共邻点数不得多于公共面数
      tick += 2
      let shared = 0, common = 0
      for (let c = head[u]!; c >= 0; c = next[c]!) { const t = c / 3 | 0; if (dead[t]) continue; for (let k = 0; k < 3; k++) { const w = F[t * 3 + k]!; if (w === v) shared++; if (w !== u) mark[w] = tick } }
      if (!shared) continue
      for (let c = head[v]!; c >= 0; c = next[c]!) { const t = c / 3 | 0; if (dead[t]) continue; for (let k = 0; k < 3; k++) { const w = F[t * 3 + k]!; if (w !== v && mark[w] === tick) { mark[w] = tick + 1; common++ } } }
      if (common > shared) continue
      solve(u, v)
      const x = opt[0]!, y = opt[1]!, z = opt[2]!
      if (flips(u, v, x, y, z) || flips(v, u, x, y, z)) continue
      P[u * 3] = x; P[u * 3 + 1] = y; P[u * 3 + 2] = z
      for (let k = 0; k < 10; k++) Q[u * 10 + k]! += Q[v * 10 + k]!
      for (let c = head[v]!; c >= 0;) {
        const n = next[c]!, t = c / 3 | 0
        next[c] = -1
        if (!dead[t]) { if (F[t * 3] === u || F[t * 3 + 1] === u || F[t * 3 + 2] === u) { dead[t] = 1; live-- } else { F[c] = u; link(u, c) } }
        c = n
      }
      gone[v] = 1; ver[u]!++
      // 整理环，重算法线，邻边重新入堆
      let prev = -1
      tick += 2
      for (let c = head[u]!; c >= 0;) {
        const n = next[c]!, t = c / 3 | 0
        if (dead[t]) { if (prev < 0) head[u] = n; else next[prev] = n; if (n < 0) tail[u] = prev; c = n; continue }
        const a = F[t * 3]! * 3, b = F[t * 3 + 1]! * 3, d = F[t * 3 + 2]! * 3
        const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!, vx = P[d]! - P[a]!, vy = P[d + 1]! - P[a + 1]!, vz = P[d + 2]! - P[a + 2]!
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-20
        N[t * 3] = nx / l; N[t * 3 + 1] = ny / l; N[t * 3 + 2] = nz / l
        for (let k = 0; k < 3; k++) { const w = F[t * 3 + k]!; if (w !== u && mark[w] !== tick) { mark[w] = tick; push(u, w) } }
        prev = c; c = n
      }
    }
    out.push(snap())
  }
  return out
}
