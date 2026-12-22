import type { Group, Vector3 } from 'three'

/** 金字塔：东方式样的阶梯方台。塔顶平台中心在原点上方 */
export const PYRAMID = {
  /** 塔顶平台高度 */
  height: 300,
  /** 底边半宽 */
  base: 400,
  /** 塔顶平台半宽 */
  top: 36,
  /** 台阶级数（大台），每级之间是斜坡与人行台阶 */
  tiers: 9,
} as const

export interface Monument {
  group: Group
  /** 每帧推进火焰、旗帜、仪器。fire 0–1 为四鼎火势，torch 0–1 为塔上火把 */
  update(time: number, dt: number, state: { fire: number; torch: number; crack: number }): void
  /** 地形外的点返回 0；塔身返回该处的可站立高度 */
  heightAt(x: number, z: number): number
  anchors: {
    /** 四尊青铜大鼎的火口 */
    dings: Vector3[]
    emperor: Vector3
    neumann: Vector3
    newton: Vector3
    /** 三人成门演示处的地面中心（塔顶平台上，靠近方阵一侧留出 9 × 7 米空地） */
    drill: Vector3
    /** 望远镜目镜处 */
    telescope: Vector3
    /** 塔腰上一排旗手的站位，由左到右 */
    signals: Vector3[]
    /** 面向方阵的坡墙上合唱士兵的站位 */
    choir: Vector3[]
    /** 塔上的战鼓 */
    drums: Vector3[]
  }
}
