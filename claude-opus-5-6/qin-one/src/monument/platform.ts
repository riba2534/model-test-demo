/** 塔顶平台：方砖、星图、石栏、观阵台、伞盖屏风、鼓、编钟、火炬 */
import { Geo, rng, type V3 } from './geo.ts'
import { K } from './body.ts'
import { C } from './kit.ts'
import { TOP, rampOf, type Face } from './layout.ts'
import { PYRAMID } from './types.ts'
import type { Sculpt } from './sdf.ts'

const H = PYRAMID.height, T = PYRAMID.top
const YAW = [Math.PI, Math.PI / 2, 0, -Math.PI / 2] as const

/** 方砖与星图，用塔身材质 */
export function buildFloor(g: Geo): void {
  const rnd = rng(8), ts = 2.4, n = (T * 2) / ts
  g.push().move(0, H, 0).rotX(-Math.PI / 2)
  g.mat = K.TILE
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -T + i * ts, y = -T + j * ts
    g.block(0, -9000, 0, rnd()); g.slab(x, x + ts, y, y + ts, -0.6, 0, 0)
  }
  g.pop()
  g.push().move(TOP.chart.x, H, TOP.chart.z); g.mat = K.CHART; g.block(0, -9000, 0, 0.5)
  const base = g.n, seg = 96, R = TOP.chart.r
  g.v(0, 0.014, 0, 0, 1, 0, 0, 0)
  for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, x = Math.sin(a) * R, z = Math.cos(a) * R; g.v(x, 0.014, z, 0, 1, 0, x, z) }
  for (let k = 0; k < seg; k++) g.tri(base, base + 1 + k, base + 2 + k)
  g.pop()
  // 鼎座
  g.mat = K.STONE
  for (const [x, z] of TOP.dings) {
    const h = TOP.dingBase.half, r = TOP.dingBase.rise
    g.push().move(x, H, z); g.block(0, -9000, 0, 0.45)
    g.frustum(0, 0, 0, h * 2 + 1, h * 2 + 1, r / 2, h * 2 + 0.94, h * 2 + 0.94, 0.04, 0b100); g.block(0, -9000, 0, 0.6); g.frustum(0, r / 2, 0, h * 2, h * 2, r, h * 2 - 0.06, h * 2 - 0.06, 0.04, 0b100)
    g.pop()
  }
}

/** 石栏：青铜柱头与压条。-z 面只到膝上，御道口敞开 */
function railing(g: Geo): void {
  const r = T + 0.95, pitch = 2.4
  for (let f = 0; f < 4; f++) {
    const gap = rampOf(f as Face).cheek + 0.2, h = f === 0 ? 0.66 : 0.98
    g.push().rotY(YAW[f]).move(0, H + 0.12, r)
    const n = Math.floor(r / pitch)
    const post = (u: number) => {
      g.mat = C.STONE; g.seed = (Math.abs(u) * 0.37) % 1; g.box(u, h / 2 + 0.05, 0, 0.27, h + 0.1, 0.27, 0.025, 0b100)
      g.push().move(u, h + 0.1, 0); g.mat = C.BRONZE; g.lathe([[0.155, 0], [0.165, 0.03], [0.1, 0.07], [0.145, 0.15], [0.15, 0.21], [0.1, 0.29], [0, 0.36]], 8); g.pop()
    }
    const us: number[] = []
    for (let k = -n; k <= n; k++) { const u = k * pitch; if (Math.abs(u) > gap) us.push(u) }
    for (const s of [-1, 1]) us.push(s * gap, s * (r - 0.02))
    us.sort((a, b) => a - b)
    us.forEach((u, i) => {
      if (Math.abs(u) < r - 0.1 || f < 2) post(u)
      const v = us[i + 1]
      if (v === undefined || (u < 0 && v > 0)) return
      const c = (u + v) / 2, w = v - u - 0.25
      if (w < 0.1) return
      g.mat = C.STONE; g.seed = ((i * 0.31 + f * 0.17) % 1)
      g.box(c, h - 0.06, 0, w, 0.13, 0.2, 0.02); g.box(c, (h - 0.12) * 0.33, 0, w, (h - 0.12) * 0.62, 0.11, 0.015, 0b100)
      const m = Math.max(1, Math.round(w / 0.75)); for (let k = 0; k < m; k++) g.box(c - w / 2 + ((k + 0.5) * w) / m, h - 0.24, 0, 0.17, 0.24, 0.13)
      g.mat = C.BRONZE; g.box(c, h + 0.015, 0, w, 0.035, 0.225, 0.008, 0b100)
    })
    g.pop()
  }
}

/** 平顶钉帽 */
const stud = (g: Geo, r: number, h: number) => g.lathe([[r, 0], [r * 0.7, h * 0.7], [0, h]], 6)

/** 鼓身轴沿 z，两端蒙皮 */
function drumBody(g: Geo, R: number, L: number, nails: number): void {
  const prof: [number, number][] = [[R * 0.86, -L / 2]]
  for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([R * (0.9 + 0.22 * Math.sin(t * Math.PI)), -L / 2 + 0.01 + (L - 0.02) * t]) }
  prof.push([R * 0.86, L / 2])
  g.push().rotX(Math.PI / 2)
  g.mat = C.LACQUER; g.lathe(prof, 40, { uScale: R * 4.2 })
  g.mat = C.VERMILION
  for (const s of [-1, 1]) { g.push().move(0, s * (L / 2 - 0.1), 0); g.lathe([[R * 0.935, -0.07], [R * 0.965, -0.05], [R * 0.93, 0.07]].map(q => [q[0], q[1] * s] as [number, number]).sort((a, b) => a[1] - b[1]), 40); g.pop() }
  g.mat = C.HIDE
  for (const s of [-1, 1]) {
    const base = g.n, seg = 40
    g.v(0, s * (L / 2 + 0.012), 0, 0, s, 0, 0, 0)
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); g.v(x * R * 0.9, s * (L / 2), z * R * 0.9, x * 0.15, s, z * 0.15, x * s, z) }
    for (let k = 0; k < seg; k++) if (s > 0) g.tri(base, base + 1 + k, base + 2 + k); else g.tri(base, base + 2 + k, base + 1 + k)
  }
  g.pop()
  g.mat = C.BRONZE
  for (const s of [-1, 1]) for (let k = 0; k < nails; k++) { const a = (k / nails) * Math.PI * 2; g.push().rotZ(a).move(0, R * 0.925, s * (L / 2 - 0.045)).rotX(s * 0.5); stud(g, 0.03, 0.028); g.pop() }
}

/** 大战鼓：横置木架，鼓手立于 +z 侧 */
function warDrum(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z)
  g.push().move(0, 1.72, 0); drumBody(g, 1.08, 1.5, 34)
  g.mat = C.IRON; for (const s of [-1, 1]) { g.push().move(s * 1.24, 0.1, 0).rotX(Math.PI / 2).rotZ(0); g.ring(0.14, 0.035, 0.035, 18); g.pop() }
  g.pop()
  g.mat = C.WOOD; g.seed = 0.4
  for (const s of [-1, 1]) {
    g.box(s * 1.02, 0.1, 0, 0.26, 0.2, 2.1, 0.02)
    for (const q of [-1, 1]) g.beam([s * 1.02, 0.18, q * 0.72], [s * 1.3, 2.15, q * 0.28], 0.17, 0.17, 0.015)
    g.box(s * 1.3, 2.16, 0, 0.2, 0.2, 0.95, 0.02); g.box(s * 1.16, 1.1, 0, 0.13, 0.15, 1.1, 0.01)
    g.beam([s * 0.72, 0.66, -0.55], [s * 0.72, 0.66, 0.55], 0.2, 0.2, 0.02)
    g.mat = C.BRONZE; g.push().move(s * 1.3, 2.27, 0.52); stud(g, 0.1, 0.1); g.pop(); g.push().move(s * 1.3, 2.27, -0.52); stud(g, 0.1, 0.1); g.pop(); g.mat = C.WOOD
  }
  for (const q of [-1, 1]) { g.box(0, 0.3, q * 0.7, 2.1, 0.16, 0.16, 0.015); g.box(0, 0.62, q * 0.42, 1.75, 0.14, 0.14, 0.015) }
  g.pop()
}

/** 建鼓：立柱贯鼓，下踞双兽，上张羽葆，顶立飞鸟 */
function jiangu(g: Geo, x: number, z: number, beast: Sculpt, bird: Sculpt): void {
  g.push().move(x, H, z)
  g.mat = C.BRONZE; g.seed = 0.55
  g.lathe([[0.92, 0], [0.92, 0.1], [0.8, 0.16], [0.62, 0.34], [0.36, 0.5], [0.2, 0.58], [0.16, 0.8], [0.13, 0.84]], 32)
  for (const s of [-1, 1]) { g.push().rotY(s * Math.PI / 2).move(0, 0.12, 0.55).scale(0.62); g.add(beast); g.pop() }
  g.mat = C.LACQUER; g.lathe([[0.085, 0.8], [0.075, 5.6]], 14, { uScale: 0.6 })
  g.push().move(0, 2.35, 0); drumBody(g, 0.74, 1.35, 26); g.pop()
  g.mat = C.BRONZE; for (const y of [1.36, 3.24]) { g.push().move(0, y, 0); g.ring(0.13, 0.1, 0.12, 16); g.pop() }
  // 羽葆两重
  for (const [y, r] of [[4.05, 0.78], [4.85, 0.56]]) {
    g.mat = C.SILK
    g.lathe([[r, y - 0.42], [r * 0.99, y - 0.12], [r * 0.9, y], [0.1, y + 0.24]], 32, { uScale: 5 }); g.lathe([[0.1, y + 0.2], [r * 0.88, y - 0.03], [r * 0.97, y - 0.14], [r * 0.98, y - 0.42]], 32, { uScale: 5, ao: () => 0.5 })
    g.mat = C.GOLD; g.push().move(0, y - 0.42, 0); g.ring(r, 0.03, 0.03, 32); g.pop()
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.mat = C.VERMILION; g.push().move(Math.sin(a) * r, y - 0.78, Math.cos(a) * r); g.lathe([[0, 0], [0.035, 0.02], [0.022, 0.26], [0.006, 0.35]], 6); g.pop() }
  }
  g.mat = C.GOLD; g.seed = 0.5; g.push().move(0, 5.92, 0).rotY(Math.PI).scale(0.82); g.add(bird); g.pop()
  g.lathe([[0.1, 5.45], [0.13, 5.5], [0.06, 5.58], [0, 5.66]], 12)
  g.pop()
}

/** 甬钟：合瓦形腔体，弧口，枚三十六 */
function bell(g: Geo, h: number, bosses: boolean): void {
  const w = h * 0.37, d = w * 0.76
  g.mat = C.BRONZE
  const body = (k: number, flip: boolean) => g.surf(20, 5, (u, v, o) => {
    const a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), t = 1 - v, W = (w * (0.80 + 0.2 * t)) * k, D = d * (0.80 + 0.2 * t) * k
    // 尖叶形截面，铣角在 ±x
    const p = Math.pow(Math.abs(c), 1.25) * Math.sign(c)
    o[0] = s * W; o[2] = p * D * 0.92; o[1] = -h + v * h + (1 - v) * h * 0.17 * (1 - s * s)
  }, { wrapU: true, flip, uv: (u, v) => [u * 2, v], ao: () => (flip ? 0.3 : 1) })
  body(1, false); if (bosses) body(0.9, true)
  g.lathe([[w * 0.8, -0.002], [w * 0.7, 0.012], [0, 0.014]], 16, { sz: 0.72 })
  g.lathe([[w * 0.24, 0.01], [w * 0.2, h * 0.12], [w * 0.27, h * 0.15], [w * 0.17, h * 0.2], [w * 0.13, h * 0.42], [0, h * 0.43]], 8)
  if (!bosses) return
  for (const z of [-1, 1]) for (const s of [-1, 1]) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const v = 0.62 + j * 0.125, sx = s * (0.24 + i * 0.2), t = 1 - v, W = w * (0.80 + 0.2 * t), D = d * (0.80 + 0.2 * t), c = Math.sqrt(1 - sx * sx)
    g.push().move(sx * W, -h + v * h, z * Math.pow(c, 1.25) * D * 0.92 - z * 0.004).rotY(Math.atan2(sx * 0.8, z * c)).rotX(Math.PI / 2); g.lathe([[h * 0.024, 0], [0, h * 0.052]], 5); g.pop()
  }
}

/** 三层编钟架 */
function chimes(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z).rotY(Math.PI)
  const L = 9.8, rows = [[1.62, 9, 0.94, 0.66], [2.62, 14, 0.62, 0.38], [3.38, 19, 0.32, 0.2]] as const
  for (const u of [-L / 2, -L / 6, L / 6, L / 2]) {
    const end = Math.abs(u) > L / 3
    g.mat = C.BRONZE; g.seed = 0.4; g.push().move(u, 0, 0); g.lathe([[0.5, 0], [0.5, 0.08], [0.42, 0.13], [0.36, 0.26], [0.2, 0.36], [0.12, 0.42]], 20); g.pop()
    g.mat = C.LACQUER; g.box(u, 0.4 + (3.5 - 0.4) / 2, 0, 0.17, 3.1, 0.17, 0.02)
    g.mat = C.BRONZE; for (const y of [0.52, 1.58, 2.58]) g.box(u, y, 0, 0.23, 0.13, 0.23, 0.02)
    if (end) g.box(u, 3.56, 0, 0.26, 0.12, 0.3, 0.03)
  }
  for (const [y, n, h0, h1] of rows) {
    g.mat = C.LACQUER; g.box(0, y + 0.1, 0, L + 0.5, 0.21, 0.2, 0.02)
    g.mat = C.BRONZE; g.seed = 0.3; for (const s of [-1, 1]) { g.box(s * (L / 2 + 0.36), y + 0.1, 0, 0.3, 0.3, 0.29, 0.05) }
    g.mat = C.VERMILION; g.box(0, y - 0.015, 0, L + 0.2, 0.03, 0.14)
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), h = h0 + (h1 - h0) * t, u = -L / 2 + 0.52 + (L - 1.04) * t
      if ([-L / 6, L / 6].some(p => Math.abs(u - p) < h * 0.36 + 0.02)) continue
      g.seed = (k * 0.37) % 1
      g.push().move(u, y - h * 0.44, 0.0).rotX(0.05); bell(g, h, h > 0.36); g.pop()
    }
  }
  // 撞钟木与立槌
  g.mat = C.WOOD; g.rod([-3.2, 0.12, 0.9], [-0.2, 0.18, 1.1], 0.05, 0.05, 10)
  g.pop()
}

/** 庭燎：高柄铜灯，盛脂火 */
function brazier(g: Geo, x: number, y: number, z: number, s = 1): void {
  g.push().move(x, y, z).scale(s)
  g.mat = C.BRONZE; g.seed = 0.45
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; g.tube([[Math.sin(a) * 0.52, 0.02, Math.cos(a) * 0.52], [Math.sin(a) * 0.46, 0.16, Math.cos(a) * 0.46], [Math.sin(a) * 0.2, 0.34, Math.cos(a) * 0.2], [Math.sin(a) * 0.05, 0.62, Math.cos(a) * 0.05]], t => 0.06 - 0.02 * t, 8) }
  g.lathe([[0, 0.3], [0.13, 0.42], [0.08, 0.55], [0.055, 0.7], [0.05, 1.15], [0.1, 1.2], [0.1, 1.26], [0.05, 1.31], [0.05, 1.62], [0.16, 1.7], [0.4, 1.8], [0.5, 1.98], [0.53, 2.02], [0.53, 2.07], [0.47, 2.07], [0.42, 1.94], [0, 1.88]], 28, { ao: i => (i > 14 ? 0.4 : 1) })
  g.mat = C.COAL; g.lathe([[0.45, 1.97], [0.3, 2.04], [0, 2.07]], 14)
  g.pop()
}

/** 多枝灯：主干上三层弯枝，各托灯盏。返回火苗位置 */
function lampTree(g: Geo, x: number, y: number, z: number, out: V3[]): void {
  g.push().move(x, y, z); g.mat = C.BRONZE; g.seed = 0.5
  g.lathe([[0.36, 0], [0.36, 0.05], [0.26, 0.09], [0.1, 0.2], [0.045, 0.28], [0.035, 1.7], [0.09, 1.74], [0.11, 1.8], [0.08, 1.8], [0, 1.76]], 18)
  const dish = (p: V3) => { g.push().move(...p); g.lathe([[0.02, -0.05], [0.09, -0.02], [0.105, 0.03], [0.09, 0.03], [0, 0.0]], 12); g.pop(); out.push([x + p[0], y + p[1] + 0.05, z + p[2]]) }
  dish([0, 1.84, 0])
  for (let j = 0; j < 3; j++) for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + j * 0.785, r = 0.56 - j * 0.11, y0 = 0.62 + j * 0.36, s = Math.sin(a), c = Math.cos(a)
    g.tube([[0, y0, 0], [s * r * 0.5, y0 - 0.04, c * r * 0.5], [s * r * 0.95, y0 + 0.08, c * r * 0.95], [s * r, y0 + 0.24, c * r]], t => 0.02 - 0.007 * t, 6)
    dish([s * r, y0 + 0.29, c * r])
  }
  g.pop()
}

/** 观阵台：四级矮台、屏风、伞盖、漆案与灯 */
function throne(g: Geo, flames: V3[]): void {
  const d = TOP.dais
  g.push().move(d.x, H, d.z)
  for (let k = 0; k < d.steps; k++) {
    const o = (d.steps - 1 - k) * d.tread, w = (d.hw + o) * 2, l = (d.hd + o) * 2, y = k * d.rise
    g.mat = C.STONE; g.seed = 0.1 + k * 0.05; g.box(0, y + d.rise / 2, 0, w, d.rise, l, 0.02, 0b100)
    g.mat = C.BRONZE; g.seed = 0.4; for (const s of [-1, 1]) { g.box(0, y + d.rise - 0.02, s * (l / 2 - 0.005), w - 0.1, 0.035, 0.035); g.box(s * (w / 2 - 0.005), y + d.rise - 0.02, 0, 0.035, 0.035, l - 0.1) }
  }
  const y = d.steps * d.rise
  // 席：黑地朱纹，锦缘
  g.mat = C.SILK; g.box(0, y + 0.012, -0.5, 7.4, 0.024, 5.2, 0, 0b100); g.mat = C.VERMILION; for (const s of [-1, 1]) { g.box(s * 3.62, y + 0.014, -0.5, 0.18, 0.03, 5.24, 0, 0b100); g.box(0, y + 0.014, -0.5 + s * 2.55, 7.4, 0.03, 0.16, 0, 0b100) }
  // 五扇屏风，微折成弧
  const pw = 1.5, ph = 2.9, th = 0.2, arc = pw / (2 * Math.tan(th / 2)), hinge = (k: number): [number, number] => { const r = arc / Math.cos(th / 2), a = (k + 0.5) * th; return [Math.sin(a) * r, 3.05 - arc + Math.cos(a) * r] }
  for (let k = -2; k <= 2; k++) {
    g.push().move(Math.sin(k * th) * arc, y, 3.05 - arc * (1 - Math.cos(k * th))).rotY(k * th)
    g.mat = C.LACQUER; g.seed = 0.5; g.box(0, 0.2 + ph / 2, 0, pw - 0.1, ph - 0.1, 0.07)
    g.mat = C.VERMILION; for (const s of [-1, 1]) { g.box(s * (pw / 2 - 0.03), 0.2 + ph / 2, 0, 0.1, ph + 0.1, 0.12, 0.012); g.box(0, 0.2 + ph / 2 + s * (ph / 2), 0, pw - 0.1, 0.13, 0.12, 0.012) } g.box(0, 0.92, 0, pw - 0.12, 0.06, 0.1)
    g.mat = C.GOLD; for (const s of [-1, 1]) for (const q of [-1, 1]) for (const zz of [-1, 1]) g.box(s * (pw / 2 - 0.09), 0.2 + ph / 2 + q * (ph / 2 - 0.05), zz * 0.058, 0.2, 0.2, 0.014)
    // 中列铜铺首
    g.push().move(0, 1.95, -0.045).rotY(Math.PI); g.mat = C.GOLD; g.push().rotX(Math.PI / 2); g.lathe([[0.26, 0], [0.25, 0.02], [0.2, 0.025], [0.17, 0.012], [0.09, 0.02], [0, 0.05]], 24); g.pop(); g.pop()
    g.pop()
    if (k < 2) { const [hx, hz] = hinge(k); g.mat = C.BRONZE; g.rod([hx, y, hz], [hx, y + 3.34, hz], 0.05, 0.05, 10); g.push().move(hx, y + 3.34, hz); g.lathe([[0.07, 0], [0.09, 0.05], [0.04, 0.13], [0, 0.16]], 10); g.pop() }
  }
  // 华盖
  const px = 0, pz = 1.35, top = y + 4.7
  g.mat = C.BRONZE; g.push().move(px, y, pz); g.lathe([[0.4, 0], [0.4, 0.06], [0.3, 0.12], [0.12, 0.2], [0.09, 0.3]], 20); g.pop()
  g.mat = C.LACQUER; g.rod([px, y + 0.2, pz], [px, top - 0.1, pz], 0.055, 0.045, 12, false)
  g.push().move(px, top, pz); const R = 2.75
  g.mat = C.SILK
  const wave = (a: number) => 1 + 0.018 * Math.sin(a * 24)
  for (const [flip, off] of [[false, 0], [true, -0.03]] as const) {
    g.surf(96, 7, (u, v, o) => { const a = u * Math.PI * 2, r = R * (1 - v) + 0.06 * v; o[0] = Math.sin(a) * r; o[2] = Math.cos(a) * r; o[1] = off + 0.82 * Math.pow(v, 1.25) + 0.05 * Math.cos(a * 12) * (1 - v) * (1 - v) }, { wrapU: true, flip, uv: (u, v) => [u * 9, v * 2.6], ao: () => (flip ? 0.45 : 1) })
    for (const [rr, y0, y1] of [[R, 0.05, -0.55], [R * 0.985, 0.0, -0.28]]) g.surf(192, 3, (u, v, o) => { const a = u * Math.PI * 2, r = rr * (wave(a) * v + (1 - v)) + (flip ? -0.012 : 0); o[0] = Math.sin(a) * r; o[2] = Math.cos(a) * r; o[1] = y0 + (y1 - y0) * v + 0.05 * Math.cos(a * 12) * (1 - v) }, { wrapU: true, flip: !flip, uv: (u, v) => [u * 14, v * 0.7 + rr], ao: () => (flip ? 0.5 : 1) })
  }
  for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); g.mat = C.WOOD; g.rod([0, 0.62, 0], [s * R * 0.99, -0.03, c * R * 0.99], 0.022, 0.016, 5, false); if (k & 1) continue; g.mat = C.GOLD; g.push().move(s * R, -0.6, c * R); g.lathe([[0, -0.05], [0.04, 0], [0.03, 0.05], [0, 0.06]], 8); g.mat = C.VERMILION; g.lathe([[0, -0.46], [0.045, -0.44], [0.026, -0.08], [0, -0.05]], 8); g.pop() }
  g.mat = C.GOLD; g.push().move(0, 0.8, 0); g.lathe([[0.16, 0], [0.18, 0.05], [0.08, 0.1], [0.06, 0.2], [0.14, 0.32], [0.13, 0.42], [0.04, 0.54], [0, 0.72]], 20); g.pop()
  g.pop()
  // 漆案与简册，偏在一侧，不挡视线
  g.push().move(-2.55, y + 0.03, -1.7).rotY(0.32)
  g.mat = C.LACQUER; g.box(0, 0.5, 0, 1.9, 0.055, 0.66, 0.012); g.mat = C.VERMILION; for (const s of [-1, 1]) { g.box(s * 0.94, 0.535, 0, 0.05, 0.06, 0.68, 0.01); g.box(0, 0.47, s * 0.31, 1.84, 0.05, 0.04) ; g.mat = C.LACQUER; for (const q of [-0.24, -0.08, 0.08, 0.24]) g.beam([s * 0.78, 0.48, q], [s * 0.86, 0.05, q], 0.045, 0.035); g.box(s * 0.86, 0.03, 0, 0.09, 0.06, 0.66, 0.01); g.mat = C.VERMILION }
  g.mat = C.BAMBOO
  g.surf(44, 4, (u, v, o) => { const L = u * 0.95; o[0] = -0.42 + L; o[1] = 0.535 + (u > 0.86 ? 0.35 * (u - 0.86) ** 1 : 0) + 0.004 * Math.sin(L * 190); o[2] = -0.12 + 0.25 * v }, { flip: true, uv: (u, v) => [u * 0.95, v * 0.25] })
  for (const [a, b, r] of [[-0.6, 0.02, 0.05], [-0.71, 0.03, 0.045], [-0.655, 0.02, 0.045], [0.66, 0.0, 0.055]]) { g.push().move(a, r === 0.045 && a > -0.7 ? 0.61 : 0.53 + r, b).rotX(Math.PI / 2); g.mat = C.BAMBOO; g.lathe([[0, -0.13], [r, -0.13], [r, 0.13], [0, 0.13]], 22, { uScale: Math.PI * 2 * r }); g.mat = C.VERMILION; g.ring(r + 0.002, 0.006, 0.012, 16); g.pop() }
  g.mat = C.GLASS; g.box(0.4, 0.55, -0.2, 0.16, 0.04, 0.11, 0.008); g.mat = C.GOLD; g.push().move(0.74, 0.53, -0.18); g.box(0, 0.03, 0, 0.1, 0.06, 0.1, 0.008); g.lathe([[0.03, 0.06], [0.045, 0.1], [0, 0.13]], 8); g.pop()
  g.pop()
  // 博山炉
  g.push().move(3.0, y + 0.02, -2.3); g.mat = C.BRONZE; g.seed = 0.6
  g.lathe([[0.2, 0], [0.21, 0.03], [0.07, 0.07], [0.035, 0.12], [0.03, 0.42], [0.08, 0.46], [0.19, 0.53], [0.215, 0.6], [0.2, 0.63]], 24)
  for (let j = 0; j < 4; j++) for (let k = 0; k < 9 - j * 2; k++) { const n = 9 - j * 2, a = ((k + (j & 1) * 0.5) / n) * Math.PI * 2, r = 0.155 - j * 0.045; g.push().move(Math.sin(a) * r, 0.62 + j * 0.075, Math.cos(a) * r).rotY(a).rotX(-0.2 - j * 0.05); g.lathe([[0.055, 0], [0.038, 0.06], [0, 0.13]], 6); g.pop() }
  g.pop()
  g.pop()
  for (const [x, z] of TOP.lampTrees) lampTree(g, x, H + y, z, flames)
}

/** 全部塔顶陈设。返回灯苗与庭燎的火口 */
export function buildTop(g: Geo, beast: Sculpt, bird: Sculpt): { lamps: V3[]; torches: V3[]; sconces: V3[] } {
  const lamps: V3[] = [], torches: V3[] = [], sconces: V3[] = []
  railing(g)
  throne(g, lamps)
  for (const [x, z] of TOP.drums) warDrum(g, x, z)
  for (const [x, z] of TOP.jiangu) jiangu(g, x, z, beast, bird)
  chimes(g, ...TOP.bells)
  for (const [x, z] of TOP.torches) { brazier(g, x, H, z); torches.push([x, H + 2.05, z]) }
  for (const [x, z] of TOP.sconces) { brazier(g, x, H, z); sconces.push([x, H + 2.05, z]) }
  return { lamps, torches, sconces }
}
