import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, Grid, idle } from '../src/game'
import { cost, nearbyStation, service, stations, stationObstacles, upgrades } from '../src/garage'
import { buildStand } from '../src/garageModels'
import { coastLayout } from '../src/coast'
import { walks } from '../src/walks'
import { closest, EDGE, ROAD, X, Z, type Point } from '../src/world'

function move(g: Game, p: Point) {
  g.player.x = p.x
  g.player.z = p.z
  g.player.speed = 0
}

test('station navigation stays active until the prompt can actually be used', () => {
  for (const foot of [true, false]) {
    const g = new Game()
    if (foot) g.startOnFoot()
    const s = stations.find((s) => s.kind === 'food')!
    g.select(-1)
    g.pin = s
    move(g, { x: s.x, z: s.z + 7.5 })
    g.tick(0.01, idle)
    assert.equal(g.pin, s)
    assert.equal(nearbyStation(g), undefined)
    move(g, { x: s.x, z: s.z + (foot ? 4 : 5.5) })
    g.tick(0.01, idle)
    assert.equal(nearbyStation(g), s)
    assert.equal(g.pin, null)
    g.pin = { x: s.x, z: s.z - 2 }
    g.tick(0.01, idle)
    assert.equal(g.pin, null)
  }
})
function visit(kind: 'garage' | 'food' | 'fuel') {
  const g = new Game()
  const s = stations.find((s) => s.kind === kind)!
  move(g, s)
  assert.equal(nearbyStation(g), s)
  let saves = 0
  g.save = () => {
    saves++
  }
  return { g, s, price: cost(g), saves: () => saves }
}

test('a full meal restores both meters, charging and saving once', () => {
  const { g, s, price, saves } = visit('food')
  g.startOnFoot()
  move(g, s)
  const before = g.data.cash
  assert(price > 0)
  service(g, -1)
  assert.equal(saves(), 0)
  g.fight.hp = 21
  g.fight.stamina = 4
  service(g, -1)
  assert.equal(g.fight.hp, 100)
  assert.equal(g.fight.stamina, 100)
  assert.equal(g.data.cash, before - price)
  service(g, -1)
  assert.equal(g.data.cash, before - price)
  assert.equal(saves(), 1)
})

test('repair and refill apply only to their own meter and a stopped car', () => {
  const { g, saves, price } = visit('garage')
  const cash = g.data.cash
  service(g, -1)
  assert.equal(saves(), 0)
  g.driver!.condition = 47
  g.nitro = 0.15
  g.driver!.speed = -6
  service(g, -1)
  assert.equal(g.driver!.condition, 47)
  assert.equal(g.data.cash, cash)
  g.driver!.speed = 0
  service(g, -1)
  assert.equal(g.driver!.condition, 100)
  assert.equal(g.nitro, 0.15)
  assert.equal(g.data.cash, cash - price)
  move(
    g,
    stations.find((s) => s.kind === 'fuel')!
  )
  const refill = cost(g)
  g.driver!.condition = 64
  service(g, -1)
  assert.equal(g.nitro, 1)
  assert.equal(g.driver!.condition, 64)
  service(g, -1)
  assert.equal(saves(), 2)
  assert.equal(g.data.cash, cash - price - refill)
  g.startOnFoot()
  move(
    g,
    stations.find((s) => s.kind === 'fuel')!
  )
  g.nitro = 0.22
  service(g, -1)
  assert.equal(g.nitro, 0.22)
  assert.equal(saves(), 2)
})

test('each upgrade persists once, without mutating money on a refused purchase', () => {
  const { g, saves, s } = visit('garage')
  g.startOnFoot()
  move(g, s)
  assert.equal(upgrades.length, 3)
  for (const [index, u] of upgrades.entries()) {
    assert(u.cash > 0)
    g.data.cash = u.cash - 1
    service(g, index)
    assert.equal(g.data.cash, u.cash - 1)
    assert.equal(saves(), index)
    g.data.cash = u.cash
    service(g, index)
    assert.equal(g.data.cash, 0)
    g.data.cash = u.cash
    service(g, index)
    assert.equal(g.data.cash, u.cash)
    assert.equal(saves(), index + 1)
  }
  assert.deepEqual(g.data.upgrades, [0, 1, 2])
  const restored = new Game(JSON.parse(JSON.stringify(g.data)))
  move(restored, s)
  const cash = restored.data.cash
  service(restored, 2)
  assert.equal(restored.data.cash, cash)
  assert.deepEqual(restored.data.upgrades, [0, 1, 2])
})

test('distance, station type, balance, input and player state are checked at payment', () => {
  const { g, saves, price } = visit('food')
  const cash = g.data.cash
  for (const index of [0, 1, 2, -2, 3, 0.5, NaN, Infinity]) service(g, index)
  assert.equal(g.data.cash, cash)
  g.fight.hp = 0
  service(g, -1)
  assert.equal(g.fight.hp, 0)
  g.fight.hp = 50
  g.data.cash = price - 1
  service(g, -1)
  assert.equal(g.fight.hp, 50)
  g.data.cash = cash
  move(g, { x: -400, z: 0 })
  assert.equal(nearbyStation(g), undefined)
  assert.equal(cost(g), 0)
  service(g, -1)
  assert.equal(g.data.cash, cash)
  assert.equal(saves(), 0)
})

test('all 3D stands fit inside the physical footprint without blocking roads, walks or existing street furniture', () => {
  const { obstacles } = coastLayout()
  const grid = new Grid([...obstacles, ...stationObstacles])
  const g = new Game()
  const paths = walks()
  assert.equal(stations.length, stationObstacles.length)
  for (const [i, s] of stations.entries()) {
    const o = stationObstacles[i]
    const lateral = Math.abs(o.x - closest(X, o.x))
    assert(lateral - o.hx > ROAD && Math.abs(o.z - closest(Z, o.z)) - o.hz > ROAD)
    assert(lateral + o.hx < EDGE || o.x > EDGE)
    for (const p of obstacles) {
      assert(Math.abs(o.x - p.x) > o.hx + p.hx || Math.abs(o.z - p.z) > o.hz + p.hz, s.name)
    }
    for (const p of paths) {
      const hx = p.horiz ? p.length / 2 : 0,
        hz = p.horiz ? 0 : p.length / 2
      assert(Math.abs(o.x - p.x - hx) > o.hx + hx + 0.5 || Math.abs(o.z - p.z - hz) > o.hz + hz + 0.5, s.name)
    }
    const { body, signs } = buildStand(s.kind)
    body.computeBoundingBox()
    const box = body.boundingBox!
    assert(Math.max(box.max.x, -box.min.x) <= o.hz)
    assert(Math.max(box.max.z, -box.min.z) <= o.hx)
    for (const mesh of [body, signs]) {
      assert(mesh.index!.count / 3 < 1500)
      assert(mesh.attributes.uv.array.every((x) => x >= 0 && x <= 1))
      assert(mesh.attributes.position.array.every(Number.isFinite))
    }
    const anchor = { x: s.x, z: s.z }
    assert(!grid.resolve(anchor, s.kind === 'food' ? 0.34 : 1), s.name)
    move(g, s)
    assert.equal(nearbyStation(g), s)
    // The center of an outer driving lane is in range even for the beach cart.
    const road = closest(X, s.x)
    const car = { x: road + Math.sign(s.x - road) * 6.3, z: s.z }
    assert(!grid.resolve(car, 1), s.name)
    move(g, car)
    assert.equal(nearbyStation(g), s)
  }
})
