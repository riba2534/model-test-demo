import type { Game } from './game'
import type { Point, Obstacle } from './world'
import type { Scene } from 'three'
import { stationRenderer } from './garageView'

type Kind = 'garage' | 'food' | 'fuel'
export type Station = Point & { name: string; kind: Kind; kioskX: number }
const prices: Record<Kind, number> = { garage: 320, food: 80, fuel: 120 }

// The map pin is the stopping point, not the solid kiosk. Each kiosk faces
// its customer, leaving the through lane and pedestrian paths unobstructed.
function stop(name: string, kind: Kind, x: number, z: number, kioskX: number) {
  return { name, kind, x, z, kioskX }
}
export const stations = [
  stop('白沙果汁吧', 'food', 11.85, 158, 13.52),
  stop('海滨车房', 'garage', -6.38, 143, -9.16),
  stop('日落大道氮气站', 'fuel', 6.38, 73, 9.16),
  stop('北湾车房', 'garage', -217.62, -150, -214.84),
  stop('港口车房', 'garage', -553.62, 296, -550.84),
  stop('西岭车房', 'garage', -553.62, -262, -550.84),
  stop('中央果汁吧', 'food', -325.38, 136, -326.84),
  stop('北湾果汁吧', 'food', -213.38, -267, -214.84),
  stop('西岭果汁吧', 'food', -661.38, -149, -662.84),
  stop('码头果汁吧', 'food', -101.38, 296, -102.84),
  stop('中央氮气站', 'fuel', -342.38, -45, -345.16),
  stop('南港氮气站', 'fuel', -217.62, 301, -214.84),
  stop('西岭氮气站', 'fuel', -566.38, 39, -569.16),
  stop('北岸氮气站', 'fuel', 6.38, -262, 9.16),
]

export const stationObstacles: Obstacle[] = stations.map((s) => ({
  x: s.kioskX,
  z: s.z,
  hx: s.kind === 'food' ? 0.61 : 0.66,
  hz: s.kind === 'food' ? 1.48 : s.kind === 'garage' ? 2.08 : 1.8,
}))

export const upgrades = [
  { name: '引擎强化', detail: '所有车辆加速与常规极速提升 18%', cash: 5000 },
  { name: '防撞加固', detail: '所有车辆碰撞损伤减半', cash: 3500 },
  { name: '氮气增效', detail: '所有车辆氮气消耗降低 40%', cash: 3000 },
]

export function nearbyStation(g: Game): Station | undefined {
  const p = g.player
  const radius = g.driver ? 5.9 : 4.2
  return stations.find((s) => (p.x - s.x) ** 2 + (p.z - s.z) ** 2 <= radius * radius)
}

export function cost(g: Game) {
  const s = nearbyStation(g)
  return s ? prices[s.kind] : 0
}

export function service(g: Game, index: number) {
  const s = nearbyStation(g)
  if (!s) return g.say('请靠近服务点')
  if (g.fight.hp <= 0 || g.fight.hero.action === 'down' || g.fight.hero.action === 'rise')
    return g.say('请先起身')
  if (g.driver && Math.abs(g.driver.speed) > 2) return g.say('请先刹车停稳')
  if (!Number.isInteger(index) || index < -1 || index >= upgrades.length) return g.say('没有这项服务')
  const upgrade = index >= 0 ? upgrades[index] : undefined
  if (upgrade) {
    if (s.kind !== 'garage') return g.say('请前往车房升级')
    if (g.data.upgrades?.includes(index)) return g.say('已安装 · ' + upgrade.name)
  } else if (s.kind === 'food') {
    if (g.fight.hp >= 100 && g.fight.stamina >= 100) return g.say('生命与体力已满')
  } else {
    if (!g.driver) return g.say('请驾车进入服务区')
    if (s.kind === 'garage' && (g.driver.condition ?? 100) >= 100) return g.say('车辆完好，无需修复')
    if (s.kind === 'fuel' && g.nitro >= 1) return g.say('氮气已满')
  }
  const price = upgrade?.cash ?? prices[s.kind]
  if (!Number.isFinite(g.data.cash) || g.data.cash < price) return g.say('余额不足 · 需要 $' + price)
  let message: string
  if (upgrade) {
    g.data.upgrades = [...(g.data.upgrades ?? []), index]
    message = upgrade.name + '已安装'
  } else if (s.kind === 'food') {
    g.fight.hp = 100
    g.fight.stamina = 100
    message = '生命与体力已恢复'
  } else if (s.kind === 'garage') {
    g.driver!.condition = 100
    message = '车辆已修复'
  } else {
    g.nitro = 1
    message = '氮气已充满'
  }
  g.data.cash -= price
  g.save()
  g.onEvent('coin')
  g.say(message + ' · −$' + price)
}

export function makeStations(scene: Scene) {
  return stationRenderer(scene, stations)
}
