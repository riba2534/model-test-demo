import { Game, dist, routes, tokens, directions, mapPin } from './game'
import { X, Z, rng, type Point } from './world'
import { stations } from './garage'
import { gates, gridStart, offshore, ramps, moorings } from './bay'
const overview = 0.812
const jet = '#80fff5'

const gold = '#ffce31'
const path = (c: CanvasRenderingContext2D, x: number, z: number, r: number, fill: string, stroke?: string) => {
  c.beginPath()
  c.arc(x, z, r, 0, Math.PI * 2)
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = 2
    c.stroke()
  }
}
function line(c: CanvasRenderingContext2D, points: Point[], color: string, w: number) {
  c.strokeStyle = color
  c.lineWidth = w
  c.beginPath()
  for (const p of points) c.lineTo(p.x, p.z)
  c.stroke()
}
function drawCity() {
  const map = document.createElement('canvas')
  map.width = 2800
  map.height = 2400
  const c = map.getContext('2d')!
  c.scale(2, 2)
  c.translate(950, 600)
  c.fillStyle = '#206078'
  c.fillRect(-950, -600, 1400, 1200)
  const random = rng(233)
  for (const [end, col] of [
    [102, '#257489'],
    [56, '#2c8293'],
    [42, '#b6a581'],
    [15, '#39434f'],
  ] as const) {
    c.beginPath()
    c.moveTo(-950, -600)
    for (let z = -600; z <= 600; z += 2) c.lineTo(end + Math.sin(z * 0.054) * Math.max(0, end - 41) * 0.21, z)
    c.lineTo(-950, 600)
    c.fillStyle = col
    c.fill()
  }
  c.save()
  c.translate(96, -33)
  c.rotate(0.46)
  c.fillStyle = '#425563'
  c.fillRect(-58.5, -6, 93, 12)
  c.fillStyle = '#a9a798'
  c.fillRect(-58, -3, 92, 6)
  c.restore()
  line(
    c,
    [
      { x: 27, z: -463 },
      { x: 410, z: -421 },
    ],
    '#809393',
    10
  )
  for (const p of moorings) path(c, p.x, p.z, 3, '#a8d7e177')
  for (const p of ramps) {
    c.save()
    c.translate(p.x, p.z)
    c.rotate(-p.yaw)
    line(
      c,
      [
        { x: -5, z: 4 },
        { x: 0, z: -1 },
        { x: 5, z: 4 },
      ],
      '#b4fafa',
      2.5
    )
    c.restore()
  }
  c.fillStyle = '#2d3743'
  for (let x = -896; x <= 0; x += 112)
    for (let z = -560; z <= 448; z += 112) {
      for (const i of [12, 58])
        for (const j of [12, 58]) {
          c.fillStyle = random() > 0.92 ? '#47665d' : random() > 0.5 ? '#263341' : '#303946'
          c.fillRect(x - 112 + i, z + j, 42, 42)
          c.fillStyle = '#ffffff0a'
          c.fillRect(x - 112 + i + 4, z + j + 4, 20 + random() * 15, 17 + random() * 15)
        }
    }
  for (const [w, col] of [
    [20, '#192331'],
    [15, '#89949d'],
  ] as const) {
    for (const x of X)
      line(
        c,
        [
          { x, z: -457 },
          { x, z: 457 },
        ],
        col,
        w
      )
    for (const z of Z)
      line(
        c,
        [
          { x: -681, z },
          { x: 8, z },
        ],
        col,
        w
      )
  }
  for (const x of X)
    line(
      c,
      [
        { x, z: -457 },
        { x, z: 457 },
      ],
      '#6a7681',
      2
    )
  for (const z of Z)
    line(
      c,
      [
        { x: -681, z },
        { x: 8, z },
      ],
      '#6a7681',
      2
    )
  return map
}
export function mapper(g: Game, mini: HTMLCanvasElement, big: HTMLCanvasElement) {
  const texture = drawCity()
  const mid = { x: -177, z: 0 }
  function draw(large = false) {
    const c = (large ? big : mini).getContext('2d')!
    const p = g.player,
      origin = large ? mid : p
    const radius = c.canvas.width / 2,
      z = c.canvas.height / 2
    const heading = large ? 0 : p.yaw
    const s = g.sea
    const scale = large ? overview : s.riding ? 1.32 : g.driver ? 1.58 : 2.42
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#235b70'
    c.fillRect(0, 0, c.canvas.width, c.canvas.height)
    c.translate(radius, z)
    c.rotate(heading)
    c.scale(scale, scale)
    c.translate(-origin.x, -origin.z)
    c.drawImage(texture, -950, -600, 1400, 1200)
    c.lineJoin = c.lineCap = 'round'
    const goal = g.goal
    const r = routes[g.selected]
    if (s.racing || large) {
      if (!s.racing) c.setLineDash([7, 7])
      line(c, [gridStart, ...gates], s.racing ? '#abedf57f' : '#a9f3f566', s.racing ? 6 : 3)
      c.setLineDash([])
      if (s.racing) {
        line(c, gates.slice(s.step), jet, 3.5)
        for (const q of gates.slice(s.step + 1)) path(c, q.x, q.z, 4, '#fff', '#237793')
        for (const boat of s.rivals) path(c, boat.x, boat.z, 6, '#ff7359', '#352c28')
      }
    }
    if (!s.riding) {
      const boat = s.boat
      path(c, boat.x, boat.z, large ? 13 : 5, jet, '#102334')
      if (large) {
        c.textAlign = 'center'
        c.font = 'bold 15px sans-serif'
        c.fillStyle = '#172130'
        c.fillText('艇', boat.x, boat.z + 5)
      }
    }
    if (goal) {
      const points = [p, ...directions(p, goal), ...(r && !g.pin ? r.pts.slice(g.step + 1) : [])]
      line(c, points, '#251f1c88', large ? 11 : 10)
      line(c, points, gold, large ? 6 : 6.6)
      if (!g.pin && large) for (const q of points.slice(2)) path(c, q.x, q.z, 6, gold, '#3e3734')
    }
    if (large) {
      c.font = 'bold 21px sans-serif'
      c.textAlign = 'center'
      for (const [label, x, y] of [
        ['北湾金融区', -330, -270],
        ['棕榈街区', -115, 58],
        ['西岭大道', -554, -57],
        ['日落港', -340, 390],
        ['白沙滩', 49, 220],
        ['日落湾', 211, 146],
      ] as const) {
        c.fillStyle = '#102030df'
        c.fillText(label, x + 1, y + 2)
        c.fillStyle = '#f5fbff'
        c.fillText(label, x, y)
      }
    }
    for (let i = 0; i < tokens.length; i++) {
      if (g.data.found.includes(i)) continue
      const q = tokens[i]
      c.save()
      c.translate(q.x, q.z)
      c.rotate(-heading + Math.PI * 0.25)
      const a = large ? 6 : 4
      c.fillStyle = '#ffbd36'
      c.strokeStyle = '#523e2c'
      c.lineWidth = 1.6
      c.fillRect(-a, -a, a * 2, a * 2)
      c.strokeRect(-a, -a, a * 2, a * 2)
      c.restore()
    }
    if (!large && !g.driver) {
      for (const person of g.fight.crowd) {
        if (person.hp && dist(p, person) < 86)
          path(
            c,
            person.x,
            person.z,
            person === g.fight.opponent ? 3.9 : 1.92,
            person === g.fight.opponent ? '#ff715c' : '#57e2ce',
            '#182333'
          )
      }
    }
    for (const s of stations) {
      if (!large && dist(s, p) * scale > radius) continue
      const col = { garage: '#ffae42', food: '#63edaf', fuel: '#42c9ff' }[s.kind]
      path(c, s.x, s.z, (large ? 12 : 8) / scale, col, '#132437')
      if (large) {
        c.font = 'bold 15px sans-serif'
        c.textAlign = 'center'
        c.fillStyle = '#172130'
        c.fillText({ garage: '修', food: '食', fuel: '氮' }[s.kind], s.x, s.z + 5)
      }
    }
    for (const car of g.cars)
      if (!car.traffic && car !== g.driver) {
        if (large && car !== g.owned) continue
        path(c, car.x, car.z, large ? 7 : 2.6, car === g.owned ? '#ff7040' : '#deedff', '#253449')
      }
    for (const car of g.police)
      path(c, car.x, car.z, large ? 8 : 6, g.time % 1 > 0.5 ? '#ff3233' : '#1fa0ff', '#fff')
    if (goal) {
      let { x, z } = goal
      const s = dist(p, goal) * scale
      if (!large && s > radius - 44) {
        x = p.x + ((x - p.x) * (radius - 44)) / s
        z = p.z + ((z - p.z) * (radius - 44)) / s
      }
      c.save()
      c.translate(x, z)
      c.rotate(-heading)
      if (!large) c.scale(0.75, 0.75)
      path(c, 0, 0, 16, gold, '#fff1a6')
      c.fillStyle = '#13202a'
      c.fillRect(-6, -8, 2.5, 17)
      c.fillRect(-5, -8, 13, 10)
      c.fillStyle = gold
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) if ((i + j) % 2 === 0) c.fillRect(-4 + i * 3, -7 + j * 3, 3, 3)
      c.restore()
    }
    c.save()
    c.translate(p.x, p.z)
    c.rotate(-p.yaw)
    c.scale(22 / scale, 22 / scale)
    c.beginPath()
    c.moveTo(0, -1.2)
    c.lineTo(0.87, 0.96)
    c.lineTo(0, 0.57)
    c.lineTo(-0.87, 0.96)
    c.closePath()
    c.strokeStyle = '#133541'
    c.lineWidth = 0.36
    c.stroke()
    c.fillStyle = '#30edff'
    c.fill()
    c.strokeStyle = 'white'
    c.lineWidth = 0.12
    c.stroke()
    c.restore()
    c.setTransform(1, 0, 0, 1, radius, z)
    c.rotate(heading)
    c.translate(0, -z + 36)
    c.rotate(-heading)
    path(c, 0, 0, 22, '#14212cef', '#ffffffcc')
    c.fillStyle = 'white'
    c.font = 'bold 27px Arial'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('N', 0, 1)
  }
  function destination(e: MouseEvent) {
    const rect = big.getBoundingClientRect()
    const x = (((e.clientX - rect.left) / rect.width - 0.5) * big.width) / overview + mid.x
    const z = (((e.clientY - rect.top) / rect.height - 0.5) * big.height) / overview
    if (
      x < -688 ||
      x > offshore.maxX ||
      Math.abs(z) > 464 ||
      (x > 41 && (z < offshore.minZ || z > offshore.maxZ))
    )
      return false
    const station = stations.find((s) => dist(s, { x, z }) < 16)
    const pin = station ?? mapPin({ x, z })
    if (!station && x <= 41) g.grid.resolve(pin, 2.6)
    if (g.pin && dist(g.pin, pin) < 24) g.pin = null
    else {
      g.select(-1)
      g.pin = pin
      g.say('已设置导航')
    }
    return true
  }
  return { draw, destination }
}
