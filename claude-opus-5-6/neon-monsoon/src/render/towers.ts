import * as THREE from 'three'

export type TowerShape = 'box' | 'chamfer' | 'round' | 'hex' | 'twist' | 'sail' | 'cross' | 'wedge'

interface Spec {
  /** 逆时针的单位底面轮廓，范围 ±0.5 */
  ring: [number, number][]
  /** 竖向分段数 */
  seg: number
  /** 返回该高度（0..1）处的缩放与扭转 */
  at?: (v: number) => { k: number; a: number }
  /** 屋顶按 z 方向倾斜的比例 */
  slant?: number
  /** 哪些面的竖边带灯线 */
  lit: (face: number) => boolean
}

const circle = (n: number, rx = 0.5, rz = 0.5): [number, number][] =>
  Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * rx, -Math.sin((i / n) * Math.PI * 2) * rz])
const square: [number, number][] = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]
const C = 0.3, X = 0.2

const SPECS: Record<TowerShape, Spec> = {
  box: { ring: square, seg: 1, lit: () => true },
  chamfer: { ring: [[-C, 0.5], [C, 0.5], [0.5, C], [0.5, -C], [C, -0.5], [-C, -0.5], [-0.5, -C], [-0.5, C]], seg: 1, lit: (i) => i % 2 === 1 },
  round: { ring: circle(20), seg: 1, lit: (i) => i % 5 === 0 },
  hex: { ring: circle(6), seg: 5, at: (v) => ({ k: 1 - 0.34 * v ** 1.6, a: 0 }), lit: () => true },
  twist: { ring: [[-0.42, 0.5], [0.42, 0.5], [0.5, 0.42], [0.5, -0.42], [0.42, -0.5], [-0.42, -0.5], [-0.5, -0.42], [-0.5, 0.42]], seg: 22, at: (v) => ({ k: 1 - 0.28 * v, a: v * 1.5 }), lit: (i) => i % 2 === 1 },
  sail: { ring: circle(18, 0.5, 0.34), seg: 12, at: (v) => ({ k: 0.72 + 0.34 * Math.sin(v * 2.4 + 0.35), a: v * 0.25 }), lit: (i) => i === 0 || i === 9 },
  cross: { ring: [[-X, 0.5], [X, 0.5], [X, X], [0.5, X], [0.5, -X], [X, -X], [X, -0.5], [-X, -0.5], [-X, -X], [-0.5, -X], [-0.5, X], [-X, X]], seg: 1, lit: (i) => i % 3 === 0 },
  wedge: { ring: square, seg: 1, slant: 0.24, lit: () => true },
}

/**
 * 单位塔身。每个面自带切线与面内坐标，楼面着色器据此铺窗格和算室内视差，
 * 因此任何轮廓、收分、扭转都能共用一套材质。
 * aFace：xy 切线（单位空间的 xz，长度即面宽），z 面序号（屋顶为 -1），w 竖边灯线开关
 */
export function towerGeometry(shape: TowerShape) {
  const { ring, seg, at, slant = 0, lit } = SPECS[shape]
  const n = ring.length
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], face: number[] = [], idx: number[] = []
  const point = (i: number, v: number): [number, number, number] => {
    const [x, z] = ring[i % n], { k, a } = at?.(v) ?? { k: 1, a: 0 }
    const c = Math.cos(a) * k, s = Math.sin(a) * k
    return [x * c + z * s, v - 0.5 - (v === 1 ? slant * (0.5 - z) : 0), z * c - x * s]
  }
  for (let i = 0; i < n; i++) {
    const w0 = Math.hypot(ring[(i + 1) % n][0] - ring[i][0], ring[(i + 1) % n][1] - ring[i][1])
    for (let j = 0; j <= seg; j++) {
      const v = j / seg, p = point(i, v), q = point(i + 1, v)
      let tx = q[0] - p[0], tz = q[2] - p[2]
      const l = Math.hypot(tx, tz)
      const nx = -tz / l, nz = tx / l
      // 面宽按底边计，收分时窗格跟着变窄而不是增减
      tx *= w0 / l; tz *= w0 / l
      for (const [e, u] of [[p, 0], [q, 1]] as const) { pos.push(...e); nor.push(nx, 0, nz); uv.push(u, e[1] + 0.5); face.push(tx, tz, i, lit(i) ? 1 : 0) }
      if (j < seg) { const o = pos.length / 3 - 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
    }
  }
  const c0 = pos.length / 3
  pos.push(0, 0.5 - slant * 0.5, 0); nor.push(0, 1, 0); uv.push(0.5, 1); face.push(1, 0, -1, 0)
  for (let i = 0; i <= n; i++) { pos.push(...point(i, 1)); nor.push(0, 1, 0); uv.push(0, 1); face.push(1, 0, -1, 0); if (i) idx.push(c0, c0 + i, c0 + i + 1) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 4))
  g.setIndex(idx)
  return g
}

export const TOWER_SHAPES = Object.keys(SPECS) as TowerShape[]
/** 屋顶轮廓与底面一致、可以直接盖檐口的形状 */
export const FLAT_TOP = new Set<TowerShape>(['box', 'chamfer', 'round', 'cross'])
