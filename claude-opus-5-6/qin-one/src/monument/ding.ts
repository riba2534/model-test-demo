/** 青铜大鼎：三足圆鼎，双耳，饕餮纹腹，六道扉棱，鼎中炭火 */
import type { BufferGeometry } from 'three'
import { Geo, rng, vnoise, type V3 } from './geo.ts'
import { C } from './kit.ts'
import { maskHeight } from './tex.ts'

const Y0 = 1.45, YM = 3.0, RM = 2.05, BAND0 = 2.2, BAND1 = 3.8
export const DING_RIM = 4.15
const RELIEF = 0.075
/** 鼎腹外壁半径 */
const belly = (y: number) => (y < YM ? RM * Math.sqrt(Math.max(0, 1 - ((YM - y) / (YM - Y0)) ** 2)) : RM - 0.075 * ((y - YM) / 0.85) ** 2)

export function ding(fine: boolean): BufferGeometry {
  const g = new Geo(fine ? 60000 : 20000)
  g.part = 15
  g.mat = C.BRONZE; g.seed = 0.3
  // 腹底，烟熏
  const low: [number, number][] = []
  for (let i = 0; i <= 12; i++) { const y = Y0 + (BAND0 - Y0) * (1 - Math.cos((i / 12) * Math.PI / 2)); low.push([i ? belly(y) : 0, y]) }
  g.lathe(low, 60, { ao: i => 0.35 + 0.045 * i })
  { const r = belly(BAND0); g.lathe([[r - 0.06, BAND0 - 0.07], [r + 0.035, BAND0 - 0.055], [r + 0.06, BAND0 - 0.015], [r + 0.05, BAND0 + 0.025], [r - 0.03, BAND0 + 0.035]], 96, { ao: () => 0.7 }) }
  // 纹带：几何位移与法线取同一张高度图，三个单元对应三足
  g.mat = C.MASK
  const nu = fine ? 360 : 108, nv = fine ? 64 : 14
  const row = (h: (u: number, v: number) => number) => {
    const base = g.n
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 3, v = j / nv, y = BAND0 + (BAND1 - BAND0) * v, a = (i / nu) * Math.PI * 2, e = 0.02, r = belly(y) + h(u, v), dr = (belly(y + e) - belly(y - e)) / (2 * e), s = Math.sin(a), c = Math.cos(a)
      g.v(s * r, y, c * r, s, -dr, c, u, v)
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = base + j * (nu + 1) + i; g.quad(o, o + 1, o + nu + 2, o + nu + 1) }
  }
  // 位移取一格内的平均，陡壁才不会随网格起锯齿
  const du = 1 / nu, dv = 0.3 / nv
  row((u, v) => { let h = 0; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) h += maskHeight(u + a * du, Math.min(1, Math.max(0, v + b * dv))); return 0.01 + (RELIEF * h) / 9 })
  g.mat = C.BRONZE
  // 口沿、折唇与内壁
  const rb = belly(BAND1)
  g.lathe([[rb, BAND1 - 0.02], [rb + 0.02, BAND1 + 0.08], [rb + 0.17, BAND1 + 0.2], [rb + 0.19, BAND1 + 0.24], [rb + 0.19, DING_RIM - 0.02], [rb + 0.17, DING_RIM], [rb - 0.08, DING_RIM], [rb - 0.1, DING_RIM - 0.03], [rb - 0.13, 3.6], [rb - 0.3, 3.1]], 72, { ao: i => (i > 6 ? 0.55 - (i - 7) * 0.2 : 1) })
  // 扉棱：带钩牙的立脊
  for (let k = 0; k < 6; k++) {
    const pts: [number, number][] = [], n = 7
    for (let i = 0; i < n; i++) {
      const y = BAND0 + 0.33 + ((BAND1 - BAND0 - 0.36) * i) / n, h = (BAND1 - BAND0 - 0.36) / n, r = belly(y + h / 2) + 0.05
      pts.push([r + 0.07, y], [r + 0.21, y + h * 0.12], [r + 0.23, y + h * 0.55], [r + 0.13, y + h * 0.62], [r + 0.14, y + h * 0.8], [r + 0.07, y + h * 0.88])
    }
    const top = BAND1 - 0.03
    pts.push([belly(top) + 0.05, top], [belly(top) - 0.05, top])
    for (let i = 4; i >= 0; i--) { const y = BAND0 + 0.33 + ((top - BAND0 - 0.33) * i) / 5; pts.push([belly(y) - 0.05, y]) }
    g.push().rotY((k / 6) * Math.PI * 2 + Math.PI / 6 - Math.PI / 2); g.prism(pts, 0.1); g.pop()
  }
  // 三足：上端兽面隆起，下端蹄形
  for (let k = 0; k < 3; k++) {
    g.push().rotY((k / 3) * Math.PI * 2 + Math.PI / 3)
    const p: V3[] = [], n = 16
    for (let i = 0; i <= n; i++) { const t = i / n; p.push([0, 2.35 * (1 - t), 1.36 + 0.24 * Math.sin(t * 2.2) - 0.05 * t]) }
    g.shade = (_x, y) => 0.55 + 0.45 * Math.min(1, Math.abs(y - 1.0) / 1.2)
    g.tube(p, t => (t < 0.42 ? 0.5 - 0.24 * Math.sin((t / 0.42) * Math.PI / 2) : 0.26 + (t > 0.72 ? 0.15 * ((t - 0.72) / 0.28) ** 1.4 : 0)), 20)
    g.shade = null
    for (const y of [1.18, 1.05, 0.92]) { g.push().move(0, y, 1.58); g.ring(0.285, 0.07, 0.055, 20); g.pop() }
    // 足根兽面：双角、双目与脊
    for (const s of [-1, 1]) {
      g.push().move(s * 0.2, 1.93, 1.80).rotX(-0.35); g.lathe([[0.1, -0.03], [0.095, 0.02], [0.05, 0.065], [0, 0.08]].map(q => [q[0], q[1]] as [number, number]), 12); g.pop()
      const horn: V3[] = []
      for (let i = 0; i <= 14; i++) { const a = i / 14; horn.push([s * (0.1 + 0.26 * Math.sin(a * 2.4)), 2.05 + 0.24 * a + 0.05 * Math.sin(a * 5), 1.86 - 0.18 * a]) }
      g.tube(horn, t => 0.062 * (1 - t * 0.75), 8)
    }
    g.push().move(0, 0, 1.79).rotY(-Math.PI / 2); g.prism([[-0.08, 1.35], [0.1, 1.42], [0.13, 1.6], [0.08, 1.66], [0.16, 1.74], [0.17, 1.95], [0.1, 2.03], [0.14, 2.2], [-0.05, 2.28]], 0.09); g.pop()
    g.pop()
  }
  // 双耳
  for (const s of [-1, 1]) {
    g.push().rotY(s * Math.PI / 2 + Math.PI / 2 * 0).move(0, DING_RIM - 0.04, rb + 0.02).rotX(0.1)
    const arc = (w: number, h: number): [number, number][] => [[-w, 0], [w, 0], [w * 1.06, h * 0.62], [w * 0.92, h * 0.88], [w * 0.62, h], [-w * 0.62, h], [-w * 0.92, h * 0.88], [-w * 1.06, h * 0.62]]
    g.prism(arc(0.5, 0.96), 0.2, [arc(0.27, 0.66).map(([x, y]) => [x, y + 0.04] as [number, number])])
    for (const z of [-0.1, 0.1]) { const q = arc(0.385, 0.83).map(([x, y]) => [x, y, z] as V3); g.tube(q.slice(1).concat([q[0]]), 0.035, 6, { cap: true }) }
    g.pop()
  }
  // 炭火
  g.mat = C.COAL
  g.surf(26, 8, (u, v, o) => { const a = u * Math.PI * 2, r = v * 1.86; o[0] = Math.sin(a) * r; o[2] = Math.cos(a) * r; o[1] = 3.42 + 0.34 * (1 - v * v) + (vnoise(o[0] * 3 + 9, o[2] * 3) - 0.5) * 0.3 }, { flip: true, wrapU: true })
  const rnd = rng(5)
  for (let i = 0; i < (fine ? 46 : 20); i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 1.6
    g.seed = rnd()
    g.push().move(Math.sin(a) * r, 3.62 + 0.3 * (1 - (r / 1.8) ** 2) + rnd() * 0.1, Math.cos(a) * r).rotY(rnd() * 6).rotX(rnd() - 0.5).rotZ(rnd() - 0.5)
    const l = 0.24 + rnd() * 0.42
    g.box(0, 0, 0, l * 1.7, 0.13 + rnd() * 0.12, 0.14 + rnd() * 0.1, 0.03); g.pop()
  }
  return g.build()
}
