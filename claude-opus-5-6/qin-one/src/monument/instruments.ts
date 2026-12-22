/** 天文仪器：浑仪、日晷、漏壶，以及折射镜、大反射镜、象限仪、地球仪与三球仪 */
import { Matrix4, Vector3 } from 'three'
import { Geo, type V3 } from './geo.ts'
import { C, parts } from './kit.ts'
import { TOP } from './layout.ts'
import { PYRAMID } from './types.ts'
import type { Sculpt } from './sdf.ts'

const H = PYRAMID.height
/** 极轴仰角：约合长安的纬度 */
const POLAR = 0.6
/** 活动部件编号 */
export const Part = { SAN: 1, SI: 2, GLOBE: 3, SUN0: 4, PLANET: 7, GEAR: 8, GEAR2: 9 } as const

/** 浑仪 */
function armillary(g: Geo, x: number, z: number, head: Sculpt): void {
  const cy = 3.05, R = 1.86
  g.push().move(x, H, z)
  g.mat = C.STONE; g.seed = 0.4; g.box(0, 0.14, 0, 5.6, 0.28, 5.6, 0.05); g.box(0, 0.36, 0, 5.0, 0.18, 5.0, 0.05)
  // 十字水趺，槽中注水以定平
  g.mat = C.BRONZE; g.seed = 0.5
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    g.push().rotY(a)
    g.box(0, 0.55, 0.17, 4.9, 0.24, 0.12, 0.02); g.box(0, 0.55, -0.17, 4.9, 0.24, 0.12, 0.02); g.box(0, 0.49, 0, 4.8, 0.1, 0.3)
    g.mat = C.GLASS; g.box(0, 0.6, 0, 4.7, 0.02, 0.24, 0, 0b110111); g.mat = C.BRONZE
    for (const s of [-1, 1]) g.box(s * 2.5, 0.52, 0, 0.42, 0.42, 0.62, 0.04)
    g.pop()
  }
  // 鳌云柱
  g.lathe([[0.62, 0.45], [0.66, 0.55], [0.46, 0.68], [0.24, 0.86], [0.2, 0.98], [0.3, 1.04], [0.31, 1.1], [0.2, 1.16], [0.17, cy - R - 0.03]], 20)
  // 四龙擎规
  for (let k = 0; k < 4; k++) {
    g.push().rotY(Math.PI / 4 + (k * Math.PI) / 2)
    const p: V3[] = [], n = 56, top = cy - 0.34
    for (let i = 0; i <= n; i++) {
      const t = i / n, y = 0.66 + (top - 0.66) * Math.min(1, t * 1.06), a = t * 11, r = 0.24 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.62) * (1 - 0.72 * t)
      p.push([Math.sin(a) * r, y, 2.12 + Math.cos(a) * r - 0.1 * t])
    }
    g.mat = C.BRONZE
    g.tube(p, t => 0.05 + 0.085 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.6), 9)
    // 背鳍
    for (let i = 3; i < n - 3; i += 2) {
      const a = p[i], b = p[i + 1], dx = a[0], dz = a[2] - 2.12, l = Math.hypot(dx, dz) || 1, ox = (dx / l) * 0.2, oz = (dz / l) * 0.2
      g.face([a[0], a[1], a[2], b[0], b[1], b[2], b[0] + ox * 0.9, b[1] + 0.05, b[2] + oz * 0.9, a[0] + ox, a[1] + 0.09, a[2] + oz], [0, 0, 1, 0, 1, 1, 0, 1]); g.face([a[0] + ox, a[1] + 0.09, a[2] + oz, b[0] + ox * 0.9, b[1] + 0.05, b[2] + oz * 0.9, b[0], b[1], b[2], a[0], a[1], a[2]], [0, 0, 1, 0, 1, 1, 0, 1])
    }
    // 前爪托住地平环
    for (const s of [-1, 1]) { g.tube([[s * 0.06, top - 0.34, 2.05], [s * 0.26, top - 0.28, 2.16], [s * 0.3, top - 0.06, 2.0], [s * 0.2, top + 0.2, 1.93]], t => 0.055 * (1 - 0.45 * t), 7); for (const q of [-1, 0, 1]) g.rod([s * 0.2, top + 0.17, 1.95], [s * 0.2 + q * 0.07, top + 0.3, 1.98], 0.022, 0.006, 5) }
    g.push().move(0, top + 0.03, 2.06).rotX(-0.55).scale(0.62); g.add(head); g.pop()
    g.pop()
  }
  // 六合仪：地平、子午双环、天常赤道
  g.push().move(0, cy, 0)
  g.mat = C.SCALE; g.ring(R + 0.1, 0.24, 0.11, 96)
  g.mat = C.BRONZE; g.push().rotZ(Math.PI / 2); for (const s of [-1, 1]) { g.push().move(0, s * 0.1, 0); g.mat = C.SCALE; g.ring(R - 0.1, 0.17, 0.05, 96); g.pop() } g.pop()
  g.push().rotX(Math.PI / 2 - POLAR); g.mat = C.SCALE; g.ring(R - 0.26, 0.13, 0.07, 96)
  g.mat = C.BRASS; for (const s of [-1, 1]) g.rod([0, s * (R - 0.5), 0], [0, s * (R + 0.04), 0], 0.06, 0.06, 10); g.pop()
  g.pop(); g.pop()
  // 三辰仪与四游仪在部件坐标里建模，y 为极轴
  g.push().reset(); g.part = Part.SAN
  g.mat = C.SCALE; g.ring(1.4, 0.13, 0.055, 80); g.push().rotX(0.41); g.ring(1.4, 0.12, 0.05, 80); g.pop()
  g.push().rotZ(Math.PI / 2); for (const s of [-1, 1]) { g.push().move(0, s * 0.07, 0); g.ring(1.44, 0.12, 0.035, 80); g.pop() } g.pop()
  g.part = Part.SI
  g.push().rotZ(Math.PI / 2); for (const s of [-1, 1]) { g.push().move(0, s * 0.085, 0); g.ring(1.17, 0.12, 0.035, 72); g.pop() } g.pop()
  g.mat = C.BRASS
  g.push().rotX(0.95); g.box(0, 0, 0, 0.1, 2.3, 0.1, 0.012); g.box(0, 1.17, 0, 0.17, 0.06, 0.17, 0.01); g.box(0, -1.17, 0, 0.17, 0.06, 0.17, 0.01); g.pop()
  for (const s of [-1, 1]) g.box(s * 0.085, 0, 0, 0.03, 2.3, 0.09)
  g.lathe([[0.07, -0.13], [0.07, 0.13]], 12); g.push().rotZ(Math.PI / 2); g.lathe([[0, -0.15], [0.09, -0.15], [0.09, 0.15], [0, 0.15]], 14); g.pop()
  g.part = 0; g.pop()
}

/** 赤道日晷 */
function sundial(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z)
  g.mat = C.STONE; g.seed = 0.55
  g.box(0, 0.14, 0, 2.2, 0.28, 2.2, 0.04); g.box(0, 0.36, 0, 1.8, 0.16, 1.8, 0.04)
  g.frustum(0, 0.44, 0, 0.86, 0.86, 1.28, 0.62, 0.62, 0.05); g.box(0, 1.34, 0, 0.98, 0.13, 0.98, 0.03)
  g.push().move(0, 1.98, 0).rotX(Math.PI / 2 - POLAR)
  g.lathe([[0, -0.08], [0.86, -0.08], [0.9, -0.05], [0.9, 0.05], [0.86, 0.08], [0, 0.08]], 64)
  g.mat = C.SCALE; for (const s of [-1, 1]) { g.push().move(0, s * 0.083, 0); g.ring(0.76, 0.12, 0.012, 64); g.ring(0.42, 0.05, 0.012, 48); g.pop() }
  g.mat = C.BRONZE; g.rod([0, -0.74, 0], [0, 0.74, 0], 0.028, 0.012, 10)
  g.pop()
  g.mat = C.STONE; for (const s of [-1, 1]) g.frustum(s * 0.36, 1.4, 0, 0.16, 0.42, 1.72, 0.12, 0.2, 0.02)
  g.pop()
}

/** 四级漏壶，末级为带箭尺的受水壶 */
function clepsydra(g: Geo, x: number, z: number, head: Sculpt): void {
  g.push().move(x, H, z).rotY(Math.PI / 2)
  const stand = [[-1.95, 2.0], [-0.72, 1.38], [0.5, 0.78]] as const
  for (const [px, h] of stand) {
    g.mat = C.STONE; g.seed = 0.5; g.box(px, 0.06, 0, 1.34, 0.12, 1.5, 0.03)
    g.mat = C.LACQUER; g.box(px, 0.12 + (h - 0.2) / 2, 0, 1.18, h - 0.24, 1.3, 0.02)
    g.mat = C.VERMILION; g.box(px, h - 0.05, 0, 1.28, 0.1, 1.42, 0.02); g.box(px, 0.18, 0, 1.24, 0.12, 1.36, 0.02)
    // 斗形铜壶，双耳衔环
    g.mat = C.BRONZE; g.seed = 0.35
    g.push().move(px, h, 0)
    g.lathe([[0, 0.02], [0.3, 0.02], [0.33, 0], [0.36, 0.03], [0.4, 0.3], [0.455, 0.72], [0.47, 0.78], [0.52, 0.8], [0.52, 0.86], [0.45, 0.86], [0.42, 0.78], [0, 0.76]], 32, { ao: i => (i > 9 ? 0.5 : 1) })
    for (const y of [0.24, 0.56]) { g.push().move(0, y, 0); g.ring(0.392 + (y - 0.3) * 0.13, 0.05, 0.05, 32); g.pop() }
    g.mat = C.GLASS; g.lathe([[0.44, 0.8], [0, 0.8]], 24)
    g.mat = C.BRONZE; for (const s of [-1, 1]) { g.push().move(0, 0.55, s * 0.47).rotX(Math.PI / 2).rotZ(0); g.ring(0.1, 0.025, 0.025, 16); g.pop(); g.push().move(0, 0.63, s * 0.44); g.lathe([[0.07, -0.05], [0.05, 0.02], [0, 0.05]], 8); g.pop() }
    // 龙口流管
    g.tube([[0.4, 0.13, 0], [0.56, 0.12, 0], [0.7, 0.05, 0]], 0.03, 8); g.push().move(0.72, 0.06, 0).rotY(Math.PI / 2).rotX(0.3).scale(0.2); g.add(head); g.pop()
    g.pop()
  }
  g.mat = C.STONE; g.box(1.72, 0.06, 0, 1.3, 0.12, 1.5, 0.03)
  g.push().move(1.72, 0.12, 0); g.mat = C.BRONZE
  g.lathe([[0.42, 0], [0.42, 0.06], [0.34, 0.1], [0.33, 0.9], [0.37, 0.94], [0.37, 1.0], [0.3, 1.0], [0.28, 0.9], [0, 0.88]], 32, { ao: i => (i > 7 ? 0.4 : 1) })
  for (const y of [0.3, 0.66]) { g.push().move(0, y, 0); g.ring(0.345, 0.05, 0.05, 32); g.pop() }
  g.lathe([[0.37, 1.0], [0.3, 1.1], [0.06, 1.14]], 24); g.mat = C.SCALE; g.box(0, 1.6, 0, 0.055, 1.0, 0.018); g.mat = C.GOLD; g.lathe([[0.05, 2.1], [0.07, 2.16], [0, 2.24]], 10)
  g.mat = C.BRONZE; g.rod([0.2, 1.08, 0], [0.24, 1.62, 0], 0.03, 0.022, 8); g.lathe([[0, 0]], 3)
  g.pop(); g.pop()
}

/** 黄铜折射镜，三脚木架。目镜处见 anchors.telescope */
function refractor(g: Geo, x: number, z: number): void {
  const eye: V3 = [0, 1.62, 1.35], a = 0.2, dir: V3 = [0, -Math.sin(a), -Math.cos(a)], at = (t: number): V3 => [0, eye[1] + dir[1] * t, eye[2] + dir[2] * t]
  g.push().move(x, H, z)
  const pv = at(1.42), hub: V3 = [0, pv[1] - 0.26, pv[2]]
  g.push(); g.aim(eye, at(1)); g.seed = 0.3
  g.mat = C.BRASS
  g.lathe([[0, 0.0], [0.028, 0], [0.036, 0.015], [0.036, 0.06], [0.026, 0.07], [0.026, 0.3], [0.036, 0.31], [0.036, 0.35], [0.046, 0.36], [0.046, 0.62], [0.06, 0.63], [0.06, 0.68], [0.07, 0.69]], 24)
  g.mat = C.HIDE; g.mat = C.LACQUER; g.lathe([[0.072, 0.69], [0.074, 2.28]], 24, { uScale: 0.45 })
  g.mat = C.BRASS; for (const y of [0.72, 1.18, 1.66, 2.26]) g.lathe([[0.074, y - 0.03], [0.083, y - 0.025], [0.083, y + 0.025], [0.074, y + 0.03]], 24)
  g.lathe([[0.075, 2.28], [0.086, 2.32], [0.09, 2.74], [0.104, 2.75], [0.104, 2.83], [0.09, 2.84], [0.088, 2.78]], 24); g.mat = C.GLASS; g.lathe([[0.088, 2.79], [0.05, 2.806], [0, 2.81]], 20)
  g.mat = C.BRASS; g.push().move(0.0, 0.5, 0); g.rod([-0.12, 0, 0], [0.12, 0, 0], 0.012, 0.012, 8); for (const s of [-1, 1]) { g.push().move(s * 0.12, 0, 0).rotZ(Math.PI / 2); g.ring(0.022, 0.012, 0.018, 14); g.pop() } g.pop()
  // 寻星镜
  g.push().move(0.105, 0, 0); g.lathe([[0, 0.5], [0.014, 0.5], [0.014, 1.0], [0.021, 1.02], [0.021, 1.12], [0, 1.12]], 12); g.pop(); g.box(0.09, 0.66, 0, 0.05, 0.02, 0.02); g.box(0.09, 0.96, 0, 0.05, 0.02, 0.02)
  g.pop()
  // 托架与三足
  for (const s of [-1, 1]) g.beam([s * 0.09, hub[1], hub[2]], [s * 0.09, pv[1] + 0.03, pv[2]], 0.02, 0.05)
  g.rod([-0.11, pv[1], pv[2]], [0.11, pv[1], pv[2]], 0.018, 0.018, 10); g.push().move(0, hub[1], hub[2]); g.lathe([[0, -0.14], [0.05, -0.13], [0.05, -0.06], [0.11, -0.05], [0.115, 0], [0, 0.01]], 20); g.pop()
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2 + Math.PI, fx = Math.sin(t) * 0.78, fz = Math.cos(t) * 0.78 + pv[2], q: V3 = [Math.sin(t) * 0.09, hub[1] - 0.03, hub[2] + Math.cos(t) * 0.09]
    g.mat = C.OAK; g.seed = 0.2 + k * 0.2; g.beam(q, [fx * 0.98, 0.1, (fz - pv[2]) * 0.98 + pv[2]], 0.055, 0.04, 0.006)
    g.mat = C.BRASS; g.rod([fx * 0.965, 0.13, (fz - pv[2]) * 0.965 + pv[2]], [fx, 0, fz], 0.034, 0.008, 8); const m = (r: number): V3 => [q[0] + (fx - q[0]) * r, q[1] + (0 - q[1]) * r, q[2] + (fz - q[2]) * r]
    g.rod([0, 0.52, pv[2]], m(0.56), 0.008, 0.008, 6)
  }
  g.push().move(0, 0.52, pv[2]); g.ring(0.04, 0.03, 0.02, 14); g.pop()
  g.pop()
}

/** 赫歇尔式大反射镜：圆轨底座、人字木架、滑轮绳索 */
function herschel(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z).rotY(-0.62)
  const O = C.OAK
  g.mat = O; g.seed = 0.3
  g.push().move(0, 0.12, 0); g.ring(3.55, 0.34, 0.24, 48); g.pop()
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.mat = C.IRON; g.push().move(Math.sin(a) * 3.2, 0.2, Math.cos(a) * 3.2).rotY(a).rotX(Math.PI / 2); g.lathe([[0, -0.07], [0.12, -0.07], [0.12, 0.07], [0, 0.07]], 12); g.pop() }
  g.mat = O
  for (const s of [-1, 1]) { g.box(s * 1.55, 0.42, 0, 0.26, 0.24, 6.3, 0.02); g.box(0, 0.42, s * 2.9, 3.4, 0.22, 0.26, 0.02) } g.box(0, 0.4, 0, 3.2, 0.2, 0.26, 0.02)
  // 两侧人字架与横档
  const apex = 7.5
  for (const s of [-1, 1]) {
    const foot = (q: number): V3 => [s * 1.55, 0.5, q], tip = (q: number): V3 => [s * 1.16, apex, q]
    for (const [a, b] of [[2.9, 0.16], [2.35, 0.1], [-2.9, -0.16], [-2.35, -0.1]]) g.beam(foot(a), tip(b), 0.14, 0.12, 0.012)
    for (const d of [-1, 1]) for (let i = 1; i < 21; i++) { const t = i / 21, L = (a: number, b: number): V3 => [s * (1.55 - 0.39 * t), 0.5 + (apex - 0.5) * t, a + (b - a) * t]; const p = L(d * 2.9, d * 0.16), q = L(d * 2.35, d * 0.1); if (Math.abs(p[2] - q[2]) > 0.08) g.rod(p, q, 0.026, 0.026, 5, false) }
    g.beam([s * 1.42, 2.9, -1.95], [s * 1.42, 2.9, 1.95], 0.1); g.beam([s * 1.29, 5.2, -1.0], [s * 1.29, 5.2, 1.0], 0.1)
  }
  for (const [y, q] of [[apex, 0], [2.9, 1.95], [2.9, -1.95], [5.2, 1.0]]) g.beam([-(1.55 - (0.39 * (y - 0.5)) / 7), y, q], [1.55 - (0.39 * (y - 0.5)) / 7, y, q], 0.15, 0.15, 0.012)
  for (const d of [-1, 1]) { g.beam([-1.5, 0.6, d * 2.85], [1.3, 5.1, d * 1.05], 0.07); g.beam([1.5, 0.6, d * 2.85], [-1.3, 5.1, d * 1.05], 0.07) }
  // 镜筒：铁皮卷制，铁箍，下端反射镜箱，上端观测口
  const lo: V3 = [0, 1.25, 2.35], hi: V3 = [0, 6.0, -2.35]
  g.push(); const L = g.aim(lo, hi)
  g.mat = C.IRON; g.seed = 0.7; g.lathe([[0.0, 0], [0.6, 0], [0.62, 0.05], [0.62, 0.7], [0.56, 0.74], [0.56, L], [0.53, L], [0.52, L - 1.6], [0, L - 1.7]], 40, { ao: i => (i > 6 ? 0.25 : 1) })
  g.mat = C.BRASS; for (const y of [0.1, 0.66, L - 0.05]) g.lathe([[y < 1 ? 0.62 : 0.56, y - 0.05], [y < 1 ? 0.65 : 0.6, y - 0.04], [y < 1 ? 0.65 : 0.6, y + 0.04], [y < 1 ? 0.62 : 0.56, y + 0.05]], 40)
  g.mat = C.WOOD; for (let k = 1; k < 6; k++) { const y = 0.74 + ((L - 0.9) * k) / 6; g.lathe([[0.56, y - 0.045], [0.595, y - 0.04], [0.595, y + 0.04], [0.56, y + 0.045]], 40) }
  g.mat = C.BRASS; g.rod([0, L - 0.35, 0.5], [0, L - 0.22, 0.86], 0.05, 0.04, 12); g.rod([0.0, L - 0.23, 0.84], [0.0, L - 0.19, 0.95], 0.03, 0.034, 12)
  g.pop()
  // 观测台
  g.mat = O; const gy = 4.35; g.box(0, gy, -2.55, 2.5, 0.09, 0.95, 0.01); for (const s of [-1, 1]) { g.beam([s * 1.15, gy, -2.95], [s * 1.35, 2.9, -1.95], 0.09); g.rod([s * 1.2, gy, -2.98], [s * 1.2, gy + 1.0, -2.98], 0.035, 0.035, 6); g.rod([s * 1.2, gy, -2.12], [s * 1.2, gy + 1.0, -2.12], 0.035, 0.035, 6); g.rod([s * 1.2, gy + 0.98, -2.98], [s * 1.2, gy + 0.98, -2.12], 0.03, 0.03, 6) } g.rod([-1.2, gy + 0.98, -2.98], [1.2, gy + 0.98, -2.98], 0.03, 0.03, 6); g.rod([-1.2, gy + 0.52, -2.98], [1.2, gy + 0.52, -2.98], 0.025, 0.025, 6)
  // 滑轮与绳
  for (const s of [-1, 1]) {
    g.mat = C.WOOD; g.push().move(s * 0.5, apex - 0.28, 0).rotZ(Math.PI / 2); g.lathe([[0, -0.06], [0.17, -0.06], [0.13, 0], [0.17, 0.06], [0, 0.06]], 16); g.pop()
    g.mat = C.ROPE; const top: V3 = [s * 0.5, apex - 0.28, -0.15]
    g.rod(top, [s * 0.5, 5.55, -1.62], 0.018, 0.018, 5, false); g.rod([s * 0.5, apex - 0.28, 0.16], [s * 0.7, 1.05, 2.6], 0.018, 0.018, 5, false)
    g.mat = C.WOOD; g.push().move(s * 0.7, 1.0, 2.62).rotZ(Math.PI / 2); g.lathe([[0, -0.26], [0.09, -0.26], [0.1, -0.2], [0.07, 0], [0.1, 0.2], [0.09, 0.26], [0, 0.26]], 12); g.pop(); g.rod([s * 0.42, 1.0, 2.62], [s * 0.42, 1.34, 2.62], 0.02, 0.02, 6)
  }
  g.pop()
}

/** 第谷式象限仪 */
function quadrant(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z).rotY(-Math.PI / 2 + 0.25)
  g.mat = C.OAK; g.seed = 0.4
  g.box(0, 0.12, 0, 2.7, 0.22, 0.34, 0.02); g.box(0, 0.12, 0, 0.34, 0.24, 2.0, 0.02); g.box(0, 1.5, -0.12, 0.26, 2.6, 0.26, 0.02)
  for (const s of [-1, 1]) { g.beam([s * 1.15, 0.2, 0], [0, 1.55, -0.12], 0.12, 0.12, 0.01); g.beam([0, 0.2, s * 0.85], [0, 1.2, -0.12], 0.12, 0.12, 0.01) }
  // 四分弧：圆心在左上，弧朝右下
  const R = 1.95, cx = -0.95, cy = 3.35
  g.push().move(cx, cy, 0.08).rotX(-Math.PI / 2)
  g.mat = C.SCALE
  g.lathe([[R - 0.13, -0.025], [R + 0.02, -0.025], [R + 0.02, 0.025], [R - 0.13, 0.025], [R - 0.13, -0.025]], 40, { a0: 0, a1: Math.PI / 2, uScale: 0.25 })
  g.mat = C.BRASS
  for (const r of [0.55, 1.15]) g.lathe([[r - 0.025, -0.015], [r + 0.025, -0.015], [r + 0.025, 0.015], [r - 0.025, 0.015], [r - 0.025, -0.015]], 28, { a0: 0, a1: Math.PI / 2 })
  g.pop()
  g.push().move(cx, cy, 0.08)
  g.mat = C.BRASS
  g.box(R / 2, 0, 0, R + 0.1, 0.085, 0.05, 0.008); g.box(0, -R / 2, 0, 0.085, R + 0.1, 0.05, 0.008)
  for (const a of [0.39, 0.785, 1.18]) g.beam([Math.cos(a) * 0.08, -Math.sin(a) * 0.08, 0], [Math.cos(a) * (R - 0.08), -Math.sin(a) * (R - 0.08), 0], 0.035, 0.025)
  // 照准尺
  g.mat = C.GOLD; const b = 0.62; g.beam([-Math.cos(b) * 0.25, Math.sin(b) * 0.25, 0.06], [Math.cos(b) * (R + 0.18), -Math.sin(b) * (R + 0.18), 0.06], 0.05, 0.02)
  for (const t of [0.1, R + 0.02]) { g.push().move(Math.cos(b) * t, -Math.sin(b) * t, 0.11).rotZ(-b); g.box(0, 0, 0, 0.02, 0.09, 0.1); g.pop() }
  g.push().rotX(Math.PI / 2); g.lathe([[0, -0.06], [0.07, -0.06], [0.07, 0.09], [0, 0.11]], 14); g.pop()
  g.mat = C.ROPE; g.rod([0.0, 0, 0.13], [0, -2.25, 0.13], 0.004, 0.004, 4, false); g.mat = C.BRASS; g.push().move(0, -2.32, 0.13); g.lathe([[0, -0.09], [0.035, 0], [0.012, 0.07], [0, 0.07]], 10); g.pop()
  g.pop(); g.pop()
}

function globe(g: Geo, x: number, z: number): void {
  const cy = 1.32, R = 0.62
  g.push().move(x, H, z); g.mat = C.OAK; g.seed = 0.6
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.785, s = Math.sin(a), c = Math.cos(a); g.push().move(s * 0.76, 0, c * 0.76); g.lathe([[0, 0], [0.07, 0], [0.085, 0.05], [0.05, 0.1], [0.04, 0.3], [0.068, 0.5], [0.045, 0.62], [0.04, 0.95], [0.065, 1.08], [0.05, 1.2], [0.05, cy - 0.04]], 12); g.pop(); g.beam([s * 0.74, 0.3, c * 0.74], [0, 0.3, 0], 0.06, 0.05) }
  g.lathe([[0, 0.26], [0.11, 0.26], [0.12, 0.33], [0.06, 0.38], [0.05, 0.6], [0.03, cy - R - 0.06]], 14)
  g.push().move(0, cy, 0); g.ring(0.8, 0.22, 0.05, 48); g.mat = C.SCALE; g.push().move(0, 0.028, 0); g.ring(0.74, 0.07, 0.01, 48); g.pop(); g.push().rotZ(Math.PI / 2); g.ring(R + 0.05, 0.045, 0.03, 48); g.pop(); g.pop()
  g.pop()
  g.push().reset(); g.part = Part.GLOBE; g.mat = C.GLOBE
  g.surf(40, 24, (u, v, o) => { const a = -u * Math.PI * 2, t = v * Math.PI; o[0] = Math.sin(t) * Math.cos(a) * R; o[1] = Math.cos(t) * R; o[2] = Math.sin(t) * Math.sin(a) * R }, { wrapU: true, flip: true, uv: (u, v) => [u, v] })
  g.mat = C.BRASS; for (const s of [-1, 1]) g.rod([0, s * R, 0], [0, s * (R + 0.07), 0], 0.02, 0.02, 8)
  g.part = 0; g.pop()
}

const ORRERY_TOP = 1.02
/** 三体的八字解：三星等相位追逐于同一条轨道 */
const eight = (t: number): [number, number] => [1.0959 * Math.sin(t) - 0.024 * Math.sin(5 * t) + 0.0058 * Math.sin(7 * t), 0.3379 * Math.sin(2 * t) + 0.0553 * Math.sin(4 * t)]
const EIGHT = 1.02

function orrery(g: Geo, x: number, z: number): void {
  g.push().move(x, H, z)
  g.mat = C.OAK; g.seed = 0.35
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.push().move(Math.sin(a) * 1.12, 0, Math.cos(a) * 1.12); g.lathe([[0, 0], [0.09, 0], [0.1, 0.06], [0.055, 0.12], [0.05, 0.36], [0.085, 0.56], [0.05, 0.68], [0.06, 0.8]], 12); g.pop(); g.beam([Math.sin(a) * 1.1, 0.24, Math.cos(a) * 1.1], [0, 0.24, 0], 0.07, 0.06) }
  g.lathe([[0, 0.78], [1.38, 0.78], [1.42, 0.82], [1.42, 0.94], [1.36, 0.97], [1.32, 0.97]], 64)
  g.lathe([[0, 0.18], [0.16, 0.18], [0.17, 0.3], [0.08, 0.36], [0.07, 0.78]], 16)
  g.mat = C.SCALE; g.push().move(0, 0.975, 0); g.ring(1.24, 0.17, 0.03, 72); g.pop()
  g.mat = C.BRONZE; g.lathe([[1.17, 0.972], [0, 0.972]].reverse().map(q => q as [number, number]).reverse(), 48); g.lathe([[1.16, 0.974], [0, 0.976]], 48)
  // 八字轨
  const track: V3[] = []
  for (let i = 0; i < 120; i++) { const [a, b] = eight((i / 120) * Math.PI * 2); track.push([a * EIGHT, ORRERY_TOP - 0.03, b * EIGHT * 1.35]) }
  g.mat = C.BRASS; g.tube(track, 0.022, 6, { closed: true })
  g.lathe([[0.1, 0.97], [0.1, 1.06], [0.05, 1.08], [0.03, 1.5], [0.05, 1.53], [0, 1.58]], 16)
  g.pop()
  g.push().reset()
  // 三颗小太阳与一颗行星，各随部件矩阵移动
  for (let k = 0; k < 3; k++) {
    g.part = Part.SUN0 + k; const h = [0.52, 0.66, 0.44][k], r = [0.135, 0.115, 0.15][k]
    g.mat = C.BRASS; g.lathe([[0, -0.02], [0.05, -0.02], [0.05, 0.03], [0.018, 0.05], [0.012, h - r]], 12)
    g.mat = C.SUN; g.push().move(0, h, 0); g.lathe(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r] as [number, number] }), 28)
    g.mat = C.GOLD; for (let q = 0; q < 12; q++) { const a = (q / 12) * Math.PI * 2; g.rod([Math.sin(a) * r * 0.98, Math.cos(a) * r * 0.98, 0], [Math.sin(a) * (r + 0.075), Math.cos(a) * (r + 0.075), 0], 0.014, 0.002, 5, false) }
    g.pop()
  }
  g.part = Part.PLANET; g.mat = C.BRASS; g.rod([0, 0, 0], [0, 0.6, 0], 0.007, 0.006, 6); g.lathe([[0, -0.03], [0.03, -0.03], [0.03, 0.01], [0, 0.015]], 10); g.mat = C.IRON; g.push().move(0, 0.63, 0); g.lathe(Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI - Math.PI / 2; return [Math.cos(a) * 0.045, Math.sin(a) * 0.045] as [number, number] }), 16); g.pop()
  // 桌下齿轮
  for (const [p, n, r] of [[Part.GEAR, 40, 0.62], [Part.GEAR2, 18, 0.27]] as const) {
    g.part = p; g.mat = C.BRASS; const pts: [number, number][] = []
    for (let i = 0; i < n; i++) for (const [q, w] of [[0, 0.95], [0.28, 1.05], [0.5, 1.05], [0.78, 0.95]]) { const a = ((i + q) / n) * Math.PI * 2; pts.push([Math.cos(a) * r * w, Math.sin(a) * r * w]) }
    const hole = (cx: number, cy: number, s: number): [number, number][] => Array.from({ length: 8 }, (_, i) => { const a = -(i / 8) * Math.PI * 2; return [cx + Math.cos(a) * s, cy + Math.sin(a) * s] })
    g.push().rotX(Math.PI / 2); g.prism(pts, 0.035, Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * Math.PI * 2; return hole(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.2) })); g.pop()
  }
  g.part = 0; g.pop()
}

export function buildInstruments(g: Geo, head: Sculpt): void {
  armillary(g, ...TOP.armillary, head)
  sundial(g, ...TOP.sundial)
  clepsydra(g, ...TOP.clepsydra, head)
  refractor(g, ...TOP.telescope)
  herschel(g, ...TOP.herschel)
  quadrant(g, ...TOP.quadrant)
  globe(g, ...TOP.globe)
  orrery(g, ...TOP.orrery)
}

const m1 = new Matrix4(), axisX = new Vector3(1, 0, 0), axisY = new Vector3(0, 1, 0)
/** 推进活动部件 */
export function animateInstruments(t: number): void {
  const [ax, az] = TOP.armillary, [gx, gz] = TOP.globe, [ox, oz] = TOP.orrery
  const polar = (m: Matrix4, spin: number) => m.makeRotationAxis(axisX, Math.PI / 2 - POLAR).multiply(m1.makeRotationAxis(axisY, spin)).setPosition(ax, H + 3.05, az)
  polar(parts[Part.SAN], t * 0.035 + 0.6)
  polar(parts[Part.SI], 0.9 + 0.7 * Math.sin(t * 0.045))
  parts[Part.GLOBE].makeRotationZ(0.41).multiply(m1.makeRotationY(t * 0.05)).setPosition(gx, H + 1.32, gz)
  const w = t * 0.32
  for (let k = 0; k < 3; k++) { const [a, b] = eight(w + (k * Math.PI * 2) / 3); parts[Part.SUN0 + k].makeTranslation(ox + a * EIGHT, H + ORRERY_TOP, oz + b * EIGHT * 1.35) }
  const pr = 0.72 + 0.22 * Math.sin(w * 1.37 + 1), pa = w * 0.83 + 1.1 * Math.sin(w * 0.61)
  parts[Part.PLANET].makeTranslation(ox + Math.sin(pa) * pr, H + ORRERY_TOP - 0.02, oz + Math.cos(pa) * pr)
  parts[Part.GEAR].makeRotationY(w * 0.5).setPosition(ox, H + 0.66, oz)
  parts[Part.GEAR2].makeRotationY((-w * 0.5 * 40) / 18 + 0.08).setPosition(ox + 0.86, H + 0.66, oz)
}
