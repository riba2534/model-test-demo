export interface CarSpec {
  id: string
  name: string
  en: string
  desc: string
  /** 0..1 的展示数值，同时直接驱动物理 */
  speed: number
  accel: number
  drift: number
  boost: number
}

export const CARS: CarSpec[] = [
  { id: 'nightjar', name: '夜鹭', en: 'NIGHTJAR', desc: '楔形双门，四项均衡，上手最稳。', speed: 0.7, accel: 0.7, drift: 0.7, boost: 0.7 },
  { id: 'mistral', name: '长风', en: 'MISTRAL', desc: '长尾低阻车身，极速最高，转向偏钝。', speed: 0.95, accel: 0.5, drift: 0.5, boost: 0.8 },
  { id: 'anvil', name: '铁砧', en: 'ANVIL', desc: '宽体肌肉车，超频推力最猛，车身也重。', speed: 0.75, accel: 0.6, drift: 0.5, boost: 0.98 },
  { id: 'glimmer', name: '流萤', en: 'GLIMMER', desc: '短轴距小钢炮，起步和蓄电都快。', speed: 0.5, accel: 0.95, drift: 0.95, boost: 0.55 },
]

export const PAINTS: { name: string; base: string; flake: string; glow: string }[] = [
  { name: '品红漆', base: '#c4114f', flake: '#ff7a3c', glow: '#ff2a78' },
  { name: '冰青漆', base: '#0a7f9c', flake: '#7df5ff', glow: '#18e0ff' },
  { name: '钠灯黄', base: '#d98a0b', flake: '#fff0a0', glow: '#ffb52e' },
  { name: '极光紫', base: '#4420a8', flake: '#26e8d0', glow: '#9a5cff' },
  { name: '湿沥青', base: '#0c0e14', flake: '#5a6fa8', glow: '#4a74ff' },
  { name: '珠光白', base: '#c9ced8', flake: '#ffb6ea', glow: '#d8f4ff' },
  { name: '酸液绿', base: '#5fae0c', flake: '#eaff5a', glow: '#a6ff2a' },
  { name: '熔岩橙', base: '#d23c08', flake: '#ffc04a', glow: '#ff5a1c' },
]
