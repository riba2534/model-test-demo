import type { V3 } from './sdf.ts'

/** 雕刻与着色器共用的关节和尺寸。只放数据，不引用雕刻代码 */

/** 左侧关节（右侧镜像） */
export const J = { shoulder: [0.188, 1.425, -0.012] as V3, elbow: [0.252, 1.14, -0.03] as V3, hand: [0.3, 0.815, 0.1] as V3, wrist: [0.3, 0.818, 0.046] as V3, hip: [0.092, 0.92, 0] as V3, knee: [0.097, 0.5, 0.004] as V3, ankle: [0.106, 0.085, -0.02] as V3 }
/** 札甲的分排：腰线以上每排上压下，腰线以下下压上 */
export const PLATE = { waist: 1.02, up: 0.058, down: 0.052, cols: 20, arm: 0.046 }
/** 小旗的杆：顶端 y 1.575，底端 0.675；旗面占顶部 0.4 米 */
export const POLE = { x: J.hand[0], z: J.hand[2], y0: 0.675, y1: 1.575, w: 0.52, h: 0.4 }
/** 大旗：杆自足侧直到头顶上方 */
export const BIG = { x: POLE.x, z: POLE.z, y0: 0.42, y1: 2.24, w: 0.96, h: 0.68 }
/** 马的关节（左侧） */
export const HJ = {
  neck: [0, 1.2, 0.42] as V3,
  fore: { root: [0.13, 1.06, 0.43] as V3, elbow: [0.145, 0.8, 0.37] as V3, mid: [0.133, 0.42, 0.4] as V3, low: [0.129, 0.152, 0.394] as V3 },
  hind: { root: [0.12, 1.1, -0.53] as V3, stifle: [0.135, 0.84, -0.41] as V3, mid: [0.126, 0.5, -0.638] as V3, low: [0.125, 0.152, -0.638] as V3 },
}
/** 骑手相对步卒站姿的位移，与持缰的肩、肘、手 */
export const SEAT: V3 = [0, 0.56, -0.03]
export const REIN = { S: [0.17, 1.408, -0.005] as V3, E: [0.252, 1.16, 0.02] as V3, H: [0.088, 1.03, 0.262] as V3 }
