/** 金字塔的剖面、御道、合唱台与塔顶各处的位置。几何、站位与 heightAt 都由这里推出 */
import { Vector3 } from 'three'
import { PYRAMID } from './types.ts'

const H = PYRAMID.height, B = PYRAMID.base, T = PYRAMID.top
/** 塔基须弥座高度与外缘半宽 */
export const PLINTH_Y = 3
export const PLINTH_R = 396.5
/** 各级台面标高，TY[i] 为第 i 段坡墙的墙脚，TY[i+1] 为其墙顶 */
export const TY = [PLINTH_Y, 46, 88, 126, 161, 193, 223, 251, 277, H] as const
/** 坡墙收分：每升高一米向内收的米数 */
export const BATTER = 0.57
/** 御道每升高一米的水平进深 */
export const RAMP_RUN = 1.02
/** 台沿都落在从塔脚到塔顶的一条直线上，御道因此凸出于坡墙 */
const edgeAt = (y: number) => T + ((H - y) * (B - T)) / H
export const TIERS = PYRAMID.tiers
/** 第 i 段坡墙墙顶（台沿）与墙脚的半宽 */
export const RE = Array.from({ length: TIERS }, (_, i) => edgeAt(TY[i + 1]))
export const RF = Array.from({ length: TIERS }, (_, i) => RE[i] + BATTER * (TY[i + 1] - TY[i]))
/** 御道第 i 段踏跺起步处的半宽 */
export const RS = Array.from({ length: TIERS }, (_, i) => RE[i] + RAMP_RUN * (TY[i + 1] - TY[i]))

/** 面：0 朝方阵（-z），1 朝 +x，2 朝 +z，3 朝 -x */
export type Face = 0 | 1 | 2 | 3
/** 御道半宽：丹陛、踏跺外缘、垂带外缘 */
export const RAMP = { danbi: 6, stair: 16, cheek: 19, cheekRise: 0.55 }
export const SIDE_RAMP = { danbi: 0, stair: 7.5, cheek: 9.5, cheekRise: 0.55 }
export const rampOf = (f: Face) => (f === 0 ? RAMP : SIDE_RAMP)

/** 合唱台：御道两侧、第六与第七段坡墙前的大台阶，每级高宽各一米 */
export const CHOIR = { tiers: [5, 6], x0: RAMP.cheek, x1: 45.5, step: 1 }
/** 旗手所在的台面（第五级），与旗台尺寸 */
export const SIGNAL = { tier: 4, x0: 23, pitch: 6, n: 24, rise: 0.9, half: 1.3, r: RE[4] - 1.7 }

/** 坡墙立柱（马面）的间距；火盆落在两柱正中 */
export const PIER = 24
/** 某级坡墙上、沿面坐标 u 处能否放立柱或火盆 */
export function wallFree(f: Face, tier: number, u: number, margin: number): boolean {
  const a = Math.abs(u)
  if (a < rampOf(f).cheek + margin) return false
  if (f === 0 && CHOIR.tiers.includes(tier) && a < CHOIR.x1 + margin) return false
  return a < RE[tier] - 7
}

/** 御道垂带上的火盆：每段踏跺两座，每处平台一座；由塔脚向上排列 */
export const RAMP_FIRE = Array.from({ length: TIERS }, (_, i) => [0.26, 0.74].map(t => RS[i] + (RE[i] - RS[i]) * t).concat(i + 1 < TIERS ? [(RE[i] + RS[i + 1]) / 2] : [])).flat()
/** 合唱台脚下的火盆：离台脚的距离与面坐标 */
export const CHOIR_FIRE = { out: 2.2, u: [25, 34, 43] }
/** 塔基前沿照亮金人的大火盆 */
export const PLAZA_FIRE = { r: 391.5, x0: 60, pitch: 36, n: 9, s: 2.1 }

/** 塔顶陈设的位置（塔顶局部坐标，y 相对平台面） */
export const TOP = {
  dings: [[-28.4, -28.4], [28.4, -28.4], [-28.4, 28.4], [28.4, 28.4]] as [number, number][],
  dingBase: { half: 3, rise: 0.7 },
  dais: { x: 0, z: -7.4, hw: 5.4, hd: 3.9, steps: 4, rise: 0.2, tread: 0.42 },
  /** 由点光源照明的庭燎 */
  torches: [[-15.4, -31.6], [15.4, -31.6], [-9.3, -11.6], [9.3, -11.6]] as [number, number][],
  /** 后半场的庭燎，与灯树一样只在着色器里近似照明 */
  sconces: [[-10.6, 18.4], [10.6, 18.4]] as [number, number][],
  lampTrees: [[-4.55, -5.5], [4.55, -5.5]] as [number, number][],
  drums: [[-31, -15], [31, -15], [-31, -4], [31, -4]] as [number, number][],
  jiangu: [[-9.4, -6.6], [9.4, -6.6]] as [number, number][],
  telescope: [12.6, -32.4] as [number, number],
  armillary: [-17.5, 6] as [number, number],
  orrery: [17, 4.6] as [number, number],
  herschel: [18.6, 18.6] as [number, number],
  clepsydra: [-20, 17.5] as [number, number],
  sundial: [-10.8, 24.4] as [number, number],
  quadrant: [28.6, 8.4] as [number, number],
  globe: [-28.4, 8.6] as [number, number],
  bells: [0, 28.4] as [number, number],
  /** 地面星图 */
  chart: { x: 0, z: 9.5, r: 8.6 },
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** 御道在半宽 r 处的踏面高度（含平台），step 为踏步高 */
export function rampY(r: number, step = 0): number {
  if (r >= PLINTH_R + PLINTH_Y) return 0
  if (r > PLINTH_R) return PLINTH_R + PLINTH_Y - r
  for (let i = 0; i < TIERS; i++) {
    if (r > RS[i]) return TY[i]
    if (r > RE[i]) {
      const rise = TY[i + 1] - TY[i], y = (RS[i] - r) / RAMP_RUN
      if (!step) return TY[i] + y
      const n = Math.round(rise / step), s = rise / n
      return TY[i] + clamp(Math.ceil(y / s - 1e-6), 0, n) * s
    }
  }
  return H
}

/** 不计御道与合唱台时的塔身剖面 */
export function profile(r: number): number {
  if (r > PLINTH_R) return 0
  for (let i = 0; i < TIERS; i++) {
    if (r > RF[i]) return TY[i]
    if (r > RE[i]) return TY[i] + (RF[i] - r) / BATTER
  }
  return H
}

/** 御道踏步高：-z 面按人的尺度，其余三面放宽 */
export const STEP = [0.34, 0.6, 0.6, 0.6] as const

export function heightAt(x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), r = Math.max(ax, az)
  if (r > B) return 0
  if (r <= T) return H + topY(x, z)
  const f: Face = az >= ax ? (z < 0 ? 0 : 2) : x > 0 ? 1 : 3
  const u = az >= ax ? ax : az, w = rampOf(f)
  if (u < w.stair) return rampY(r, u < w.danbi ? 0 : STEP[f])
  if (u < w.cheek) return Math.max(rampY(r) + w.cheekRise, profile(r))
  if (f === 0) {
    for (const i of CHOIR.tiers) {
      const n = Math.round((TY[i + 1] - TY[i]) / CHOIR.step)
      if (u < CHOIR.x1 && r > RE[i] && r < RE[i] + n) return TY[i] + Math.ceil(RE[i] + n - r - 1e-6) * CHOIR.step
    }
    if (Math.abs(r - SIGNAL.r) < SIGNAL.half && u > SIGNAL.x0 - SIGNAL.half) {
      const k = Math.round((u - SIGNAL.x0) / SIGNAL.pitch)
      if (k < SIGNAL.n / 2 && Math.abs(u - SIGNAL.x0 - k * SIGNAL.pitch) < SIGNAL.half) return TY[SIGNAL.tier + 1] + SIGNAL.rise
    }
  }
  return profile(r)
}

/** 塔顶矮台与鼎座的高度 */
function topY(x: number, z: number): number {
  const d = TOP.dais
  const o = Math.max(Math.abs(x - d.x) - d.hw, Math.abs(z - d.z) - d.hd)
  if (o < d.tread * (d.steps - 1)) return (d.steps - Math.max(0, Math.ceil(o / d.tread - 1e-6))) * d.rise
  for (const [dx, dz] of TOP.dings) {
    const q = Math.max(Math.abs(x - dx), Math.abs(z - dz))
    if (q < TOP.dingBase.half) return TOP.dingBase.rise
    if (q < TOP.dingBase.half + 0.5) return TOP.dingBase.rise / 2
  }
  // 压沿石略高于方砖，御道口除外
  const ax = Math.abs(x), az = Math.abs(z), r = Math.max(ax, az), u = az >= ax ? ax : az
  return r > T - 1.6 && u > rampOf(az >= ax ? (z < 0 ? 0 : 2) : x > 0 ? 1 : 3).cheek + 0.3 ? 0.12 : 0
}

export function anchors() {
  const at = (x: number, z: number) => new Vector3(x, heightAt(x, z), z)
  const signals: Vector3[] = []
  for (let i = 0; i < SIGNAL.n; i++) {
    const k = i - SIGNAL.n / 2, x = k < 0 ? -SIGNAL.x0 + (k + 1) * SIGNAL.pitch : SIGNAL.x0 + k * SIGNAL.pitch
    signals.push(at(x, -SIGNAL.r))
  }
  const choir: Vector3[] = []
  for (const i of CHOIR.tiers) {
    const n = Math.round((TY[i + 1] - TY[i]) / CHOIR.step)
    for (let j = 1; j < n; j += 2) for (const s of [-1, 1]) for (let k = 0; k < 16; k++) {
      choir.push(at(s * (CHOIR.x0 + 2 + k * 1.55 + ((j >> 1) & 1) * 0.7), -(RE[i] + n - j - 0.45)))
    }
  }
  return {
    dings: TOP.dings.map(([x, z]) => new Vector3(x, H + TOP.dingBase.rise + 4.15, z)),
    emperor: at(TOP.dais.x, TOP.dais.z - 1.1),
    neumann: at(-5.6, -14.6),
    newton: at(5.6, -14.6),
    drill: at(0, -23),
    telescope: new Vector3(TOP.telescope[0], H + 1.62, TOP.telescope[1] + 1.35),
    signals,
    choir,
    drums: TOP.drums.map(([x, z]) => at(x, z + 1.75)),
  }
}
