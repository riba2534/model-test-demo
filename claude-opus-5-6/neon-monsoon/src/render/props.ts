import * as THREE from 'three'
import { GLOW, Kit } from './kit.ts'

export interface PropKind {
  geometry: THREE.BufferGeometry
  /** 抽中概率的累计上限 */
  upTo: number
  /** 离路边的距离范围（米） */
  off: [number, number]
  size: number
  turn: number
  sway: number
  /** 投到灯光图上的强度，0 表示不发光 */
  light: number
  group?: boolean
}

const dark = { color: '#15161b', rough: 0.45 }
const steel = { color: '#3a3d45', rough: 0.3, metal: 0.8 }

/** 打伞的行人。伞沿一圈灯，伞面吃实例颜色 */
function walker(open: boolean) {
  const k = new Kit()
  const coat = { color: open ? '#23242e' : '#2c2530', rough: 0.35 }
  for (const s of [-1, 1]) { k.cyl(0.07, 0.085, 0.82, 7, dark, s * 0.1, 0.41, s * 0.05); k.box(0.11, 0.08, 0.27, dark, s * 0.1, 0.04, s * 0.05 + 0.04) }
  k.add(new THREE.LatheGeometry([[0.25, 0], [0.22, 0.3], [0.17, 0.52], [0.21, 0.72], [0.09, 0.84]].map(([a, b]) => new THREE.Vector2(a, b)), 10), coat, 0, 0.66, 0, 0, 0, 0, [1, 1, 0.74])
  k.add(new THREE.SphereGeometry(0.105, 10, 8), { color: '#8a6a58', rough: 0.6 }, 0, 1.61, 0.01)
  k.add(new THREE.SphereGeometry(0.118, 10, 6, 0, Math.PI * 2, 0, 1.7), dark, 0, 1.63, -0.02)
  k.box(0.17, 0.03, 0.02, { color: '#000', glow: '#ffffff', power: 2.2, tint: true }, 0, 1.63, 0.1)
  k.beam([0.22, 1.42, 0.02], [0.24, 1.08, 0.2], 0.09, coat).beam([-0.22, 1.42, 0.02], [-0.25, 0.96, 0.05], 0.09, coat)
  if (open) {
    k.beam([0.22, 1.05, 0.22], [0.12, 2.05, 0.1], 0.025, steel)
    k.add(new THREE.ConeGeometry(0.66, 0.26, 10, 1, true), { color: '#d8d8e4', glow: '#ffffff', power: 0.16, rough: 0.2, tint: true }, 0.12, 2.02, 0.1)
    k.add(new THREE.TorusGeometry(0.655, 0.013, 4, 20), { color: '#000', glow: '#ffffff', power: 3.2, tint: true }, 0.12, 1.895, 0.1, Math.PI / 2)
  } else k.box(0.3, 0.42, 0.16, { color: '#1b1c22', glow: '#ffffff', power: 0.05, tint: true }, 0, 1.2, -0.2)
  return k.build()
}

function vending() {
  const k = new Kit()
  k.box(1.05, 1.95, 0.72, { color: '#d9dbe4', rough: 0.3, tint: true }, 0, 0.98, 0)
  k.box(0.78, 1.18, 0.02, { color: '#0a0a0e', glow: '#cfe6ff', power: 0.55 }, -0.09, 1.22, 0.365)
  const tins = ['#ff4d6d', '#ffd23e', '#4be3a0', '#5aa9ff', '#ffffff', '#ff8a3c']
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) k.box(0.085, 0.2, 0.05, { color: tins[(r * 5 + c) % 6], glow: tins[(r * 5 + c) % 6], power: 0.8 }, -0.4 + c * 0.125, 0.78 + r * 0.28, 0.39)
  k.box(0.13, 0.36, 0.03, { color: '#101116', glow: '#ffffff', power: 1.4, mode: GLOW.beat, tint: true }, 0.42, 1.25, 0.37)
  k.box(0.76, 0.2, 0.03, dark, -0.09, 0.33, 0.365)
  k.box(1.05, 0.15, 0.05, { color: '#000', glow: '#ffffff', power: 3.4, tint: true }, 0, 1.9, 0.36)
  return k.build()
}

/** 街边小吃摊：顶棚、灯笼、炉台和两张凳子 */
function stall() {
  const k = new Kit(), wood = { color: '#4a2a16', rough: 0.6 }
  k.box(2.5, 0.92, 0.95, wood, 0, 0.5, 0).box(2.66, 0.07, 1.15, { color: '#6d4a2c', rough: 0.35 }, 0, 1, 0)
  for (const x of [-1.2, 1.2]) for (const z of [-0.42, 0.42]) k.box(0.07, 2.3, 0.07, wood, x, 1.15, z)
  for (let i = 0; i < 8; i++) k.box(0.36, 0.05, 1.75, { color: i % 2 ? '#d8d2c4' : '#ffffff', rough: 0.5, tint: i % 2 === 0, glow: '#ffffff', power: 0.05 }, -1.27 + i * 0.363, 2.36, 0.1, 0.18)
  for (const x of [-1.05, -0.35, 0.35, 1.05]) k.add(new THREE.SphereGeometry(0.17, 10, 8), { color: '#40100a', glow: '#ff6a2c', power: 2.6 }, x, 2.02, 0.82, 0, 0, 0, [1, 1.18, 1])
  k.box(2.3, 0.05, 0.05, { color: '#000', glow: '#ffd9a0', power: 5 }, 0, 2.22, 0)
  for (const x of [-0.7, 0, 0.7]) k.cyl(0.2, 0.22, 0.26, 12, steel, x, 1.16, -0.15)
  for (const x of [-0.75, 0.75]) { k.cyl(0.17, 0.17, 0.05, 12, { color: '#ffffff', tint: true, rough: 0.4 }, x, 0.55, 1.05); k.cyl(0.03, 0.03, 0.55, 6, steel, x, 0.27, 1.05) }
  k.box(1.5, 0.42, 0.04, { color: '#120a0a', glow: '#ffffff', power: 0.9, mode: GLOW.screen, tint: true }, 0, 0.55, 0.49)
  return k.build()
}

/** 停在路边的悬浮摩托 */
function bike() {
  const k = new Kit(), body = { color: '#ffffff', rough: 0.18, metal: 0.5, tint: true }
  k.add(new THREE.CapsuleGeometry(0.17, 1.15, 5, 10), body, 0, 0.72, 0.05, 1.5, 0, 0, [1, 1, 1.25])
  k.add(new THREE.ConeGeometry(0.2, 0.75, 8), body, 0, 0.82, 0.86, 1.9)
  k.box(0.24, 0.1, 0.72, dark, 0, 0.98, -0.42, -0.1)
  for (const z of [0.82, -0.78]) {
    k.add(new THREE.TorusGeometry(0.32, 0.085, 8, 22), dark, 0, 0.42, z, 0, Math.PI / 2)
    k.add(new THREE.TorusGeometry(0.235, 0.018, 5, 22), { color: '#000', glow: '#ffffff', power: 4.4, tint: true }, 0, 0.42, z, 0, Math.PI / 2)
  }
  k.beam([-0.36, 1.13, 0.6], [0.36, 1.13, 0.6], 0.045, steel).beam([0, 1.13, 0.6], [0, 0.45, 0.84], 0.07, steel)
  k.box(0.2, 0.06, 0.04, { color: '#000', glow: '#dfeeff', power: 8 }, 0, 0.86, 1.18).box(0.18, 0.05, 0.04, { color: '#000', glow: '#ff1a14', power: 7 }, 0, 0.98, -0.8)
  k.beam([0.1, 0.4, -0.1], [0.36, 0.02, -0.16], 0.035, steel)
  return k.build()
}

/** 光纤树：金属盆里的枝条末端发光 */
function tree() {
  const k = new Kit(), bark = { color: '#1c1a22', rough: 0.5 }
  k.cyl(0.62, 0.72, 0.62, 8, { color: '#2a2c33', rough: 0.4, metal: 0.5 }, 0, 0.31, 0)
  k.add(new THREE.TorusGeometry(0.715, 0.02, 4, 24), { color: '#000', glow: '#ffffff', power: 3, tint: true, mode: GLOW.beat }, 0, 0.62, 0, Math.PI / 2)
  k.beam([0, 0.5, 0], [0.1, 2.2, 0.05], 0.17, bark)
  let q = 7
  const rnd = () => ((q = (q * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, y = 1.6 + rnd() * 0.7, l = 0.7 + rnd() * 0.9
    const tip: [number, number, number] = [Math.cos(a) * l, y + 0.9 + rnd() * 0.9, Math.sin(a) * l]
    k.beam([0.07, y, 0.03], tip, 0.055, bark)
    for (let j = 0; j < 9; j++) k.add(new THREE.OctahedronGeometry(0.055 + rnd() * 0.07), { color: '#401030', glow: '#ffffff', power: 1.4 + rnd() * 2.4, tint: true }, tip[0] + (rnd() - 0.5) * 1.1, tip[1] + (rnd() - 0.5) * 0.8, tip[2] + (rnd() - 0.5) * 1.1)
  }
  return k.build()
}

/** 立式信息屏 */
function kiosk() {
  const k = new Kit()
  k.box(0.98, 2.5, 0.16, { color: '#14151a', rough: 0.25, metal: 0.5 }, 0, 1.3, 0)
  for (const z of [0.09, -0.09]) k.box(0.82, 1.9, 0.01, { color: '#050508', glow: '#ffffff', power: 1.5, mode: GLOW.screen, tint: true }, 0, 1.44, z)
  k.box(1.02, 0.04, 0.2, { color: '#000', glow: '#ffffff', power: 4, tint: true }, 0, 2.57, 0).box(1.2, 0.1, 0.5, steel, 0, 0.05, 0)
  return k.build()
}

export const propKinds = (): PropKind[] => [
  { geometry: walker(true), upTo: 0.36, off: [2, 6], size: 1, turn: 6.2, sway: 0.004, light: 0, group: true },
  { geometry: walker(false), upTo: 0.5, off: [2, 6], size: 1, turn: 6.2, sway: 0.004, light: 0, group: true },
  { geometry: vending(), upTo: 0.63, off: [5.9, 6.3], size: 1.05, turn: 0, sway: 0, light: 0.22 },
  { geometry: stall(), upTo: 0.74, off: [3.6, 4.6], size: 1.08, turn: 0.2, sway: 0, light: 0.3 },
  { geometry: bike(), upTo: 0.86, off: [1.9, 2.7], size: 1.05, turn: 0.8, sway: 0, light: 0.06 },
  { geometry: tree(), upTo: 0.94, off: [1.9, 2.3], size: 1.25, turn: 6.2, sway: 0.0025, light: 0.24 },
  { geometry: kiosk(), upTo: 1.01, off: [2, 3], size: 1.1, turn: 3.1, sway: 0, light: 0.2 },
]
