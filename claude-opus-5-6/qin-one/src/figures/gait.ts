/**
 * 马的步态：各关节一个步幅内的角度取自迈布里奇的连续摄影与步态测量，
 * 写成关键帧，展开为四阶傅里叶级数交给着色器，周期内处处平滑。
 * 相位 0 为该腿落蹄。
 */
type Keys = readonly (readonly [number, number])[]
interface Leg {
  /** 前臂（或整条后腿）相对铅垂线的角，向前为正 */ reach: Keys
  /** 腕（或膝与飞节）的屈曲 */ fold: Keys
  /** 球节：负为负重时的背伸，正为离地后的掌屈 */ fetlock: Keys
}
interface Gait { fore: Leg; hind: Leg; /** 占空比：一步之中着地的比例 */ duty: number; /** 领先侧后腿、另一侧后腿、领先侧前腿、另一侧前腿的落蹄时刻 */ beat: readonly [number, number, number, number] }

const WALK: Gait = {
  duty: 0.62, beat: [0, 0.5, 0.25, 0.75],
  fore: { reach: [[0, 0.33], [0.62, -0.4], [0.72, -0.18], [0.84, 0.36], [0.93, 0.42]], fold: [[0, 0], [0.55, 0.02], [0.66, 0.45], [0.76, 0.95], [0.86, 0.5], [0.95, 0.02]], fetlock: [[0, 0.02], [0.3, -0.24], [0.52, -0.2], [0.64, 0.45], [0.76, 0.6], [0.9, 0.1]] },
  hind: { reach: [[0, 0.34], [0.62, -0.42], [0.7, -0.38], [0.85, 0.3], [0.94, 0.42]], fold: [[0, 0.04], [0.3, 0.02], [0.56, 0.06], [0.68, 0.5], [0.78, 0.66], [0.9, 0.24]], fetlock: [[0, 0], [0.3, -0.24], [0.5, -0.18], [0.64, 0.4], [0.78, 0.4], [0.92, 0.08]] },
}
const TROT: Gait = {
  duty: 0.42, beat: [0, 0.5, 0.5, 1],
  fore: { reach: [[0, 0.42], [0.42, -0.46], [0.52, -0.3], [0.68, 0.45], [0.8, 0.86], [0.92, 0.62]], fold: [[0, 0], [0.38, 0.02], [0.5, 0.75], [0.62, 1.45], [0.74, 1.2], [0.86, 0.35], [0.95, 0]], fetlock: [[0, -0.05], [0.2, -0.5], [0.38, -0.2], [0.5, 0.7], [0.68, 0.7], [0.88, 0.1]] },
  hind: { reach: [[0, 0.42], [0.42, -0.5], [0.5, -0.48], [0.66, 0.05], [0.82, 0.55], [0.93, 0.52]], fold: [[0, 0.06], [0.2, 0.1], [0.42, 0.04], [0.54, 0.55], [0.68, 0.95], [0.82, 0.55], [0.94, 0.1]], fetlock: [[0, -0.05], [0.2, -0.45], [0.38, -0.2], [0.5, 0.55], [0.7, 0.55], [0.9, 0.05]] },
}
const GALLOP: Gait = {
  duty: 0.21, beat: [0, 0.12, 0.29, 0.49],
  fore: { reach: [[0, 0.54], [0.21, -0.6], [0.32, -0.54], [0.46, 0.12], [0.61, 0.95], [0.76, 1.18], [0.9, 0.9]], fold: [[0, 0], [0.19, 0.02], [0.3, 0.75], [0.45, 1.7], [0.61, 1.68], [0.78, 1.0], [0.91, 0.16]], fetlock: [[0, -0.1], [0.11, -0.72], [0.2, -0.3], [0.33, 0.85], [0.55, 0.9], [0.8, 0.35], [0.94, 0]] },
  hind: { reach: [[0, 0.54], [0.22, -0.62], [0.32, -0.7], [0.48, -0.3], [0.65, 0.32], [0.81, 0.74], [0.93, 0.7]], fold: [[0, 0.06], [0.1, 0.12], [0.23, -0.2], [0.33, 0.1], [0.5, 0.95], [0.68, 1.12], [0.85, 0.6], [0.95, 0.2]], fetlock: [[0, -0.1], [0.11, -0.62], [0.2, -0.25], [0.33, 0.7], [0.55, 0.75], [0.8, 0.3], [0.94, 0]] },
}
const GAITS = [WALK, TROT, GALLOP] as const

/** 周期三次插值 */
function periodic(keys: Keys): (t: number) => number {
  const n = keys.length, X = (i: number) => keys[((i % n) + n) % n]![0] + Math.floor(i / n), Y = (i: number) => keys[((i % n) + n) % n]![1]
  const M = keys.map((_, i) => (Y(i + 1) - Y(i - 1)) / (X(i + 1) - X(i - 1)))
  return t => {
    t -= Math.floor(t)
    let i = n - 1
    while (i >= 0 && X(i) > t) i--
    const h = X(i + 1) - X(i), s = (t - X(i)) / h, q = s * s, c = q * s
    return (2 * c - 3 * q + 1) * Y(i) + (c - 2 * q + s) * h * M[((i % n) + n) % n]! + (3 * q - 2 * c) * Y(i + 1) + (c - q) * h * M[(i + 1) % n]!
  }
}
/** 常数项、四个余弦系数、四个正弦系数 */
function series(keys: Keys): number[] {
  const f = periodic(keys), N = 256, o = [0, 0, 0, 0, 0, 0, 0, 0, 0]
  for (let i = 0; i < N; i++) { const t = i / N, v = f(t); o[0]! += v / N; for (let k = 1; k <= 4; k++) { o[k]! += 2 * v * Math.cos(2 * Math.PI * k * t) / N; o[k + 4]! += 2 * v * Math.sin(2 * Math.PI * k * t) / N } }
  return o
}
const num = (v: number) => { const s = v.toFixed(4); return s.includes('.') ? s : s + '.' }
/** 着色器常量：GC[步态*6+前后*3+关节]，常数项在 G0，余弦在 GC，正弦在 GS；DUTY 为各步态的占空比，BEAT 为落蹄时刻 */
export const GAIT_GLSL = (() => {
  const rows = GAITS.flatMap(g => [g.fore, g.hind].flatMap(l => [series(l.reach), series(l.fold), series(l.fetlock)]))
  return `const float G0[18]=float[18](${rows.map(r => num(r[0]!)).join(',')});
const vec4 GC[18]=vec4[18](${rows.map(r => `vec4(${r.slice(1, 5).map(num).join(',')})`).join(',')});
const vec4 GS[18]=vec4[18](${rows.map(r => `vec4(${r.slice(5).map(num).join(',')})`).join(',')});
const vec3 DUTY=vec3(${GAITS.map(g => num(g.duty)).join(',')}); const vec4 BEAT[3]=vec4[3](${GAITS.map(g => `vec4(${g.beat.map(num).join(',')})`).join(',')});`
})()
