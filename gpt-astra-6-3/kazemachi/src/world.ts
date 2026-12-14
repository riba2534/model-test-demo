import type { Group } from 'three'
export const roads = [-60, -30, 0, 30, 60]
export const centers = [-45, -15, 15, 45]
export const sites = [
  { name: '风见商店街', x: -1.18, z: 14, icon: 'store' },
  { name: '樱花公园', x: -15, z: -15, icon: 'flower' },
  { name: '晴空小学', x: 15, z: -30, icon: 'school' },
  { name: '海风车站', x: 30, z: -58, icon: 'train' },
  { name: '水管空地', x: 45, z: 45, icon: 'ball' },
  { name: '夕照河堤', x: -60, z: 30, icon: 'waves' },
  { name: '大雄家', x: -7.03, z: -30.52, icon: 'home' },
] as const
export const home = sites[6]
export function approach(site: (typeof sites)[number]) {
  return site.icon === 'home' ? { x: -10.09, z: -30.52 } : { x: site.x, z: site.z + 5.4 }
}
export function lot(x: number, z: number) {
  if (x === -15 && z === -15) return 'park'
  if (x === 45 && z === 45) return 'baseball'
  if (x === 15 && z === -45) return 'school'
  return 'homes'
}
export type Block = (x: number, z: number, width: number, depth: number, height: number) => void
export type WorldPart = (
  root: Group,
  block: Block,
) => void | ((time: number, dt: number, dusk?: number) => void)
export type Hero = {
  root: Group
  update: (t: number, dt: number, speed: number, flying: boolean) => void
}
export type HeroFactory = (index: number) => Hero
