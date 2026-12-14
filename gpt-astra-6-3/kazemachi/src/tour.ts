import { ease, lerp, clamp } from './motion.ts'
export const duration = 36
const sequence = [
  [0, 'shops', '环游哆啦A梦'],
  [4.5, 'home', '大雄家门前'],
  [9, 'bedroom', '大雄的房间'],
  [13.5, 'lot', '空地上的约定'],
  [18, 'ride', '穿越时光隧道'],
  [24, 'flight', '竹蜻蜓起飞'],
  [30, 'river', '夕阳下的归途'],
] as const
export const shots = sequence.map((s) => s[2])
export function landmarkView(playerX: number, aspect: number) {
  if (playerX > 0) return { eye: [45.3, 1.63, 55.55] as const, focus: [45, 2.82, 38.5] as const }
  const follow = clamp((0.93 - aspect) * 2.3, 0, 1)
  return {
    eye: [lerp(-9.1, playerX, follow * 0.92), 1.48, -25.56] as const,
    focus: [lerp(-9.14, playerX, follow * 0.82), 2.58, -36.1] as const,
  }
}
export function tourLens(ratio: number) {
  const aspect = Math.max(0.76, ratio)
  return { aspect, fov: Math.max(53, (Math.atan(0.58 / aspect) * 360) / Math.PI) }
}
export function tourFrame(t: number, aspect = 16 / 9) {
  const i = sequence.findIndex(([at]) => at > t + 0.000001)
  const shot = i < 0 ? sequence.length - 1 : Math.max(0, i - 1)
  const [at, kind] = sequence[shot]
  const local = Math.max(0, t - at)
  const u = clamp(local / ((sequence[shot + 1]?.[0] ?? duration) - at), 0, 1)
  const l = (a: number, b: number) => lerp(a, b, u)
  const dusk = kind === 'river' ? 1 : kind === 'flight' ? ease(u) : 0
  const p = (x: number, y: number, z: number) => ({ x, y, z })
  let actor = p(0, 0, l(11.4, 23.1)),
    angle = 0,
    speed = 2.6
  let eye = p(l(1.12, -0.66), 1.28 + 1.55 * (1 - u) ** 3, actor.z + l(5.07, 2.79))
  let focus = p(0, l(1.33, 0.91), actor.z - 0.12)
  const lead = kind === 'bedroom' ? 1 : 0
  const companions: { id: number; x: number; y: number; z: number; angle: number; speed: number }[] = []
  function include(id: number, x: number, z: number, angle: number, v = 0, y = 0) {
    companions.push({ id, x, y, z, angle, speed: v })
  }
  switch (kind) {
    case 'shops':
      include(1, -1.11, actor.z - 0.7, 0.04, speed)
      include(2, 1.13, actor.z - 0.82, -0.04, speed)
      break
    case 'home':
      actor = p(-9.71, 0, -31.75)
      angle = l(0.38, -0.25)
      speed = 0
      eye = p(l(-10.49, -8.45), l(2.32, 1.54), l(-25.93, -26.56))
      focus = p(-9.14, l(2.99, 2.46), -36.1)
      include(1, -8.4, -31.93, -0.32)
      break
    case 'bedroom':
      actor = p(0.62, 0, 0.01)
      angle = l(-1.1, 0.06)
      speed = 0
      eye = p(l(-1.09, 0.98), l(1.64, 1.25), l(4.55, 2.68))
      focus = p(l(-0.16, 0.04), 1.02, -0.31)
      include(0, -0.84, -0.11, 0.42)
      break
    case 'lot': {
      actor = p(45, 0, 42.91)
      angle = l(-0.32, 0.61)
      speed = 0
      const a = l(-0.12, 0.72),
        r = l(8.25, 5.25)
      eye = p(45 + Math.sin(a) * r, l(1.95, 1.48), 42.91 + Math.cos(a) * r)
      focus = p(45, l(2.25, 1.15), 42.34)
      include(3, 43.7, 42, 0.42)
      include(4, 42.63, 42.38, 0.43)
      include(2, 46.25, 42.31, -0.29)
      include(1, 47.22, 42.53, -0.5)
      break
    }
    case 'ride':
      actor = p(0, 0, 0)
      eye = p(0, 1.96, 4.17)
      focus = p(0, 1.025, 0)
      speed = 0
      break
    case 'flight': {
      actor = p(l(19, -29), l(13.95, 16), l(-27, 9))
      speed = 10
      angle = Math.atan2(-48, 36)
      const a = angle + l(-0.66, 0.76)
      eye = p(actor.x + Math.sin(a) * 4.41, actor.y + l(0.98, 3.17), actor.z + Math.cos(a) * 4.41)
      focus = p(actor.x, actor.y + 0.63, actor.z)
      include(1, actor.x + 1.98, actor.z + 0.23, angle, 10, actor.y + 0.21)
      include(5, actor.x - 0.23, actor.z - 2.1, angle, 10, actor.y + 0.08)
      break
    }
    case 'river':
      actor = p(-60, 0, l(41, 27))
      angle = Math.PI
      speed = 14 / 6
      eye = p(-59 + 7 * u ** 5, 1.3 + u * u * 17, actor.z + l(2.8, 9))
      focus = p(-60 - (aspect < 0.9 ? 0.26 : 0.83) * (1 + u * 8), l(1.17, 2.4), actor.z)
      include(1, -61.14, actor.z + 0.15, Math.PI, speed)
      break
  }
  return {
    actor,
    angle,
    speed,
    flying: kind === 'flight',
    eye,
    focus,
    dusk,
    shot,
    lead,
    companions,
    kind,
    local,
  }
}
