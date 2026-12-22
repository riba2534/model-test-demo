/** 札甲的外形与分排，近处的真甲片、中远处的凹凸与着色器共用同一套尺寸 */
import { ball, cap, Clay, ell, loft, smooth, type V3 } from './sdf.ts'
import { J, PLATE } from './joints.ts'

/** 分排的起伏：每片外倾，上下叠压 */
export const lames = (y: number) => {
  if (y > PLATE.waist) { const t = (y - PLATE.waist) / PLATE.up; return 0.0065 * (1 - (t - Math.floor(t))) }
  const t = (PLATE.waist - y) / PLATE.down; return 0.0065 * (1 - (t - Math.floor(t)))
}
export const CUIRASS: [number, number, number, number][] = [
  [0.79, 0.212, 0.172, 0.004], [0.88, 0.2, 0.16, 0.004], [0.96, 0.184, 0.143, 0.004], [1.03, 0.173, 0.13, 0.004], [1.12, 0.18, 0.132, 0.004],
  [1.24, 0.193, 0.138, 0.004], [1.33, 0.192, 0.133, 0], [1.4, 0.176, 0.116, -0.006], [1.445, 0.142, 0.094, -0.012], [1.485, 0.095, 0.07, -0.016],
]
/** 胸廓与肩胛的起伏 */
export const ribs = (x: number, y: number, z: number) => 0.006 * Math.exp(-(((Math.abs(x) - 0.075) / 0.06) ** 2) - ((y - 1.29) / 0.09) ** 2) * (z > 0 ? 1 : 0.8)
/** 开出领口与袖笼 */
export const opened = (c: Clay): Clay => c.sub(ell([0, 1.49, 0.012], [0.083, 0.075, 0.088]), 0.006).sub(ell([0, 1.475, 0.1], [0.062, 0.062, 0.06]), 0.012).sub(ball([0.262, 1.385, -0.012], 0.098), 0.008, true)
/** 甲身外形。d 为外扩量，lame 为真时带分排的起伏 */
export function hull(d = 0, lame = true): Clay {
  return new Clay().add(loft(d ? CUIRASS.map(([y, a, b, z]) => [y, a + d, b + d, z] as const) : CUIRASS, 0.006, lame ? lames : undefined))
    .shape((x, y, z, e) => e - ribs(x, y, z))
}
const S = J.shoulder, D: V3 = [J.elbow[0] - S[0], J.elbow[1] - S[1], J.elbow[2] - S[2]], L = Math.hypot(...D)
export const alongArm = (t: number): V3 => [S[0] + D[0] * t / L, S[1] + D[1] * t / L, S[2] + D[2] * t / L]
/** 沿上臂轴向到肩点的距离 */
export const armS = (x: number, y: number, z: number) => ((x - S[0]) * D[0] + (y - S[1]) * D[1] + (z - S[2]) * D[2]) / L
/** 披膊外形 */
export function sleeveHull(lame = true): Clay {
  const c = new Clay().add(cap(alongArm(0.012), alongArm(0.24), 0.0715, 0.0735)).add(ell([0.148, 1.445, -0.014], [0.066, 0.036, 0.07], [0, 0, -26]), 0.035)
  return lame ? c.shape((x, y, z, d) => { const s = armS(x, y, z), t = (s + 0.08) / PLATE.arm; return d - 0.007 * (t - Math.floor(t)) * smooth(-0.075, -0.03, s) }) : c
}
