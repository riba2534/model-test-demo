/** 专用姿势的手臂：静止位与 raise = 1 的目标位，雕刻与着色器共用 */
import type { V3 } from './sdf.ts'

export interface ArmPose {
  S: V3; E: V3; H: V3
  /** 目标肘、拳心 */
  E1: V3; H1: V3
  /** 前臂绕自身轴的附加旋转（度） */
  roll?: number
  /** 手中物的静止朝向与目标朝向，缺省则随前臂 */
  prop?: V3; prop1?: V3
}
type Q = [number, number, number, number]
const mul = (a: Q, b: Q): Q => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
const inv = (a: Q): Q => [-a[0], -a[1], -a[2], a[3]]
const turn = (q: Q, v: V3): V3 => { const r = mul(mul(q, [v[0], v[1], v[2], 0]), inv(q)); return [r[0], r[1], r[2]] }
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const dir = (a: V3, b: V3) => unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]])
/** 把 a 转到 b 的最小旋转 */
function between(a: V3, b: V3): Q {
  const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], q: Q = [c[0], c[1], c[2], 1 + d]
  if (q[3] < 1e-4) return [1, 0, 0, 0]
  const l = Math.hypot(...q); return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]
}
/** 四元数 → 轴角 vec4 */
function axis(q: Q): string {
  const s = Math.hypot(q[0], q[1], q[2]), a = 2 * Math.atan2(s, q[3]), w = a > Math.PI ? a - 2 * Math.PI : a
  const v = s < 1e-6 ? [0, 1, 0] : [q[0] / s, q[1] / s, q[2] / s]
  return `vec4(${[...v, w].map(n => n.toFixed(5)).join(',')})`
}
const vec = (v: V3) => `vec3(${v.map(n => n.toFixed(4)).join(',')})`

function lines(n: string, p: ArmPose): string {
  const u = dir(p.S, p.E), f = dir(p.E, p.H), U = between(u, dir(p.S, p.E1)), V = between(turn(U, f), dir(p.E1, p.H1)), F = mul(V, U)
  const r = (p.roll ?? 0) * Math.PI / 360, roll: Q = [f[0] * Math.sin(r), f[1] * Math.sin(r), f[2] * Math.sin(r), Math.cos(r)]
  const lo = mul(mul(inv(U), F), roll), G = mul(U, lo)
  const W = p.prop && p.prop1 ? mul(mul(inv(G), between(turn(G, unit(p.prop)), unit(p.prop1))), G) : [0, 0, 0, 1] as Q
  return `const vec3 A${n}_S=${vec(p.S)},A${n}_E=${vec(p.E)},A${n}_H=${vec(p.H)}; const vec4 A${n}_U=${axis(U)},A${n}_F=${axis(lo)},A${n}_P=${axis(W)};`
}
export const armConsts = (r: ArmPose, l: ArmPose) => lines('R', r) + '\n' + lines('L', l)

const flip = (v: V3): V3 => [-v[0], v[1], v[2]]
export const mirrorPose = (p: ArmPose): ArmPose => ({ ...p, S: flip(p.S), E: flip(p.E), H: flip(p.H), E1: flip(p.E1), H1: flip(p.H1), ...(p.roll ? { roll: -p.roll } : {}), ...(p.prop ? { prop: flip(p.prop) } : {}), ...(p.prop1 ? { prop1: flip(p.prop1) } : {}) })

export type Arms = { R: ArmPose; L: ArmPose }
/** 文吏坐姿的下沉量，肩肘坐标仍按站姿给出 */
export const SIT = -0.68

const drumL: ArmPose = { S: [0.18, 1.41, -0.01], E: [0.29, 1.19, 0.12], H: [0.2, 1.24, 0.34], E1: [0.36, 1.5, 0.1], H1: [0.27, 1.78, 0.14], prop: [-0.3, -0.36, 0.88], prop1: [-0.1, 0.93, 0.32] }
export const POSES: Record<'scribe' | 'emperor' | 'neumann' | 'newton' | 'drummer', Arms> = {
  scribe: {
    R: { S: [-0.176, 1.41, -0.01], E: [-0.27, 1.16, 0.09], H: [-0.1, 1.1, 0.33], E1: [-0.3, 1.2, 0.13], H1: [-0.14, 1.32, 0.33], prop: [0.12, -0.9, 0.18], prop1: [0.1, -0.7, 0.6] },
    L: { S: [0.176, 1.41, -0.01], E: [0.26, 1.16, 0.06], H: [0.165, 1.03, 0.29], E1: [0.27, 1.17, 0.09], H1: [0.12, 1.16, 0.33] },
  },
  // 水正：右手扶腰侧铜水尺，举起时尺身指天；左手叉按腰带
  emperor: {
    R: { S: [-0.174, 1.372, -0.01], E: [-0.3, 1.15, -0.06], H: [-0.236, 0.945, 0.1], E1: [-0.33, 1.6, 0.11], H1: [-0.27, 1.88, 0.19], prop: [-0.06, -0.96, -0.26], prop1: [0.04, 0.965, 0.26] },
    L: { S: [0.174, 1.372, -0.01], E: [0.268, 1.125, -0.03], H: [0.29, 0.865, 0.06], E1: [0.35, 1.18, 0.02], H1: [0.165, 1.07, 0.17], roll: -30 },
  },
  // 算师：右手前指；左手捻一根算筹，抬到唇边
  neumann: {
    R: { S: [-0.166, 1.385, -0.01], E: [-0.222, 1.12, -0.03], H: [-0.24, 0.85, 0.05], E1: [-0.24, 1.33, 0.26], H1: [-0.21, 1.43, 0.51] },
    L: { S: [0.166, 1.385, -0.01], E: [0.238, 1.13, 0.0], H: [0.15, 1.09, 0.25], E1: [0.24, 1.29, 0.21], H1: [0.05, 1.5, 0.19], prop: [-0.45, 0.6, 0.66], prop1: [-0.5, 0.75, 0.3] },
  },
  // 沧君：右手抬起前指；左手抚胸
  newton: {
    R: { S: [-0.174, 1.385, -0.01], E: [-0.262, 1.125, -0.02], H: [-0.262, 0.875, 0.1], E1: [-0.27, 1.33, 0.25], H1: [-0.22, 1.47, 0.5] },
    L: { S: [0.174, 1.385, -0.01], E: [0.262, 1.125, -0.02], H: [0.262, 0.875, 0.1], E1: [0.3, 1.17, 0.1], H1: [0.045, 1.25, 0.2], roll: -60 },
  },
  drummer: { R: mirrorPose(drumL), L: drumL },
}
