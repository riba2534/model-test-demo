import { Mesh, MeshLambertMaterial, type Scene } from 'three'
import { Shapes } from './coastShapes'
import { dist, ground, type Game } from './game'
import type { Jobs, Waypoint } from './jobs'

const black = 0x1c2330,
  steel = 0xa5b6bc,
  white = 0xfff9e8
const amber = 0xffb21c,
  aqua = 0x12cdc0,
  orange = 0xf35323

function taxiLight() {
  const s = new Shapes()
  s.box(0, 0.044, 0, 0.65, 0.054, 0.26, black)
  s.box(0, 0.156, 0, 0.59, 0.18, 0.22, amber)
  s.box(0, 0.247, 0, 0.55, 0.015, 0.19, 0xffdb6f)
  const lettering = ['1110111010101', '0100101010101', '0100111001001', '0100101010101', '0100101010101']
  for (const f of [-1, 1])
    lettering.forEach((row, i) => {
      for (let j = 0; j < row.length; j++)
        if (row[j] === '1')
          s.box(f * (j - 6) * 0.033, 0.16 + 0.025 * (2 - i), f * 0.111, 0.034, 0.026, 0.004, black)
    })
  return s.geometry()
}

function luggage() {
  const s = new Shapes()
  s.box(0, 0.41, 0, 0.46, 0.65, 0.31, 0x184967)
  for (const side of [-1, 1]) {
    for (let i = -3; i <= 3; i++) s.box(0.052 * i, 0.42, side * 0.157, 0.027, 0.56, 0.016, 0x287294)
    s.box(0, 0.41, side * 0.17, 0.46, 0.073, 0.017, amber)
    s.pole(side * 0.095, 0.72, -0.074, 0.36, 0.014, steel)
    for (const face of [-1, 1]) s.box(0.168 * side, 0.047, 0.11 * face, 0.059, 0.09, 0.05, black)
  }
  s.box(0, 1.076, -0.074, 0.222, 0.047, 0.037, black)
  s.box(0.11, 0.943, -0.051, 0.086, 0.14, 0.012, white)
  s.box(0.11, 0.906, -0.043, 0.083, 0.024, 0.007, orange)
  return s.geometry()
}

function parcels() {
  const s = new Shapes()
  for (const [x, y, width, h] of [
    [0, 0.17, 0.65, 0.34],
    [-0.08, 0.46, 0.39, 0.24],
  ]) {
    s.box(x, y, 0, width, h, width * 0.78, 0xc78f56)
    s.box(x, y, 0, 0.073, h + 0.006, width * 0.78 + 0.006, 0xffdc88)
    s.box(x, y, 0, width + 0.006, h + 0.006, 0.068, 0xffdc88)
    const z = width * 0.39 + 0.003
    s.box(x - width * 0.235, y, z, width * 0.26, 0.114, 0.006, white)
    for (let i = 0; i < 7; i++)
      s.box(x - width * (0.32 - i * 0.026), y + 0.013, z + 0.005, i % 2 ? 0.005 : 0.009, 0.042, 0.005, black)
    for (const f of [0.16, 0.28]) {
      const cx = x + f * width
      s.box(cx, y, z, 0.012, 0.07, 0.006, black)
      s.tri(
        [cx - 0.019, y + 0.021, z + 0.005],
        [cx + 0.019, y + 0.021, z + 0.005],
        [cx, y + 0.06, z + 0.005],
        black
      )
    }
  }
  return s.geometry()
}

function locker() {
  const s = new Shapes()
  s.box(0, 0.07, 0, 0.76, 0.14, 0.52, black)
  s.box(0, 0.67, 0, 0.72, 1.09, 0.48, 0x1c5064)
  s.box(0, 1.22, 0, 0.77, 0.06, 0.54, aqua)
  s.box(0, 0.53, 0.243, 0.62, 0.67, 0.012, black)
  for (const y of [0.375, 0.694]) {
    s.box(0, y, 0.255, 0.585, 0.3, 0.024, 0x538391)
    s.box(0.21, y, 0.282, 0.063, 0.125, 0.034, black)
    s.box(0.21, y + 0.042, 0.302, 0.036, 0.014, 0.008, aqua)
  }
  s.box(0, 1.03, 0.252, 0.6, 0.234, 0.024, black)
  s.box(-0.12, 1.026, 0.27, 0.297, 0.126, 0.013, aqua)
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) s.box(0.105 + i * 0.055, 0.973 + j * 0.053, 0.27, 0.041, 0.032, 0.012, white)
  return s.geometry()
}

// Flat timing mats do not add invisible obstacles to public sidewalks.
function mat(s: Shapes) {
  s.box(0, 0.012, 0, 1.94, 0.024, 0.55, black)
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 3; j++)
      if ((i + j) % 2 === 0) s.box((i - 5.5) * 0.156, 0.025, (j - 1) * 0.155, 0.156, 0.004, 0.155, white)
  for (const f of [-1, 1]) s.box(0, 0.026, f * 0.252, 1.94, 0.014, 0.038, amber)
}

function hurdle(s: Shapes, duck: boolean) {
  const tone = duck ? aqua : orange,
    h = duck ? 1.38 : 0.45
  for (const f of [-1, 1]) {
    const x = 0.86 * f
    s.box(x, 0.037, 0, 0.16, 0.074, 0.54, black)
    s.box(x, h * 0.5, 0, 0.065, h, 0.066, steel)
    s.box(x, h - 0.13, 0, 0.09, 0.31, 0.09, tone)
    s.box(x, 0.14, 0, 0.083, 0.175, 0.083, tone)
  }
  s.box(0, h, 0, 1.82, 0.105, 0.076, tone)
  for (let i = -4; i <= 4; i++) s.box(i * 0.19, h, 0, 0.09, 0.108, 0.079, white)
  const y = h + 0.066,
    sign = duck ? -1 : 1
  s.box(0, y, 0, 0.22, 0.22, 0.093, black)
  for (const f of [-1, 1])
    s.tri(
      [-0.084 * f * sign, y - 0.043 * sign, 0.051 * f],
      [0.084 * f * sign, y - 0.043 * sign, 0.051 * f],
      [0, y + 0.071 * sign, 0.051 * f],
      tone
    )
}

// Combine the whole course so players can read the next obstacle before
// reaching it. The z scale adapts to the spacing on the repeat route.
function track() {
  const s = new Shapes()
  for (let i = 0; i < 5; i++) {
    const first = s.pos.length
    if (i === 0 || i === 4) mat(s)
    else hurdle(s, i === 2)
    for (let j = first + 2; j < s.pos.length; j += 3) s.pos[j] -= 11 * i
  }
  return s.geometry()
}

export function makeJobProps(scene: Scene) {
  const plastic = new MeshLambertMaterial({ vertexColors: true, emissive: 0x141519 })
  const cargo = parcels(),
    course = track()
  const models = {
    pickup: luggage(),
    collect: cargo,
    deliver: locker(),
    run: course,
  }
  const prop = new Mesh(cargo, plastic),
    light = new Mesh(taxiLight(), plastic)
  prop.name = 'Job landmark'
  light.name = 'Cab light'
  for (const m of [prop, light]) {
    m.visible = false
    m.castShadow = m.receiveShadow = true
    scene.add(m)
  }
  const hasProp = (action: Waypoint['action']): action is keyof typeof models => action in models
  return (g: Game, jobs: Jobs) => {
    const car = jobs.taxi ?? g.driver
    light.visible = !!car && jobs.id === 0 && car.type !== 'taxi' && car.type !== 'police'
    if (light.visible && car) {
      const y = car.type === 'sport' ? 1.235 : car.type === 'suv' ? 1.74 : 1.465
      light.position.set(car.x, ground(car.x, car.z) + y + 0.011, car.z)
      light.rotation.y = car.yaw
    }
    const route = jobs.course
    const stage = route?.[0] ?? jobs.current
    prop.visible = false
    if (!stage || !hasProp(stage.action) || dist(g.player, stage.at) > 90) return
    prop.visible = true
    prop.geometry = models[stage.action]
    prop.scale.z = route ? dist(route[0].at, route[1].at) / 11 : 1
    const offset = stage.action === 'pickup' ? 6.2 : 0
    const x = stage.at.x + offset * Math.cos(stage.yaw)
    const z = stage.at.z - offset * Math.sin(stage.yaw)
    prop.position.set(x, ground(x, z) + 0.004, z)
    prop.rotation.y = stage.yaw
  }
}
