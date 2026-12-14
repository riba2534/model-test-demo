import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MeshLambertMaterial, Scene } from 'three'
import { buildArchitecture } from '../src/city'
import { coastLayout } from '../src/coast'
import { Game, angle, clamp, contact, directions, dist, routes, tokens, mapPin, idle } from '../src/game'

const obstacles = [
  ...coastLayout().obstacles,
  ...buildArchitecture(new Scene(), new MeshLambertMaterial()).obstacles,
]
const lanes = [
  [
    [5, -229],
    [-341, -229],
    [-341, 5],
    [0, 5],
  ],
  [
    [-107, -5],
    [-453, -5],
    [-453, 229],
    [-555, 229],
    [-555, -219],
    [-530, -217],
    [-109, -218],
  ],
  [
    [5, -453],
    [-677, -453],
    [-677, 453],
    [5, 453],
    [5, 220],
  ],
]
for (const [i, route] of routes.entries())
  test('drive through ' + route.name + ' with traffic, collisions and the race clock running', () => {
    const game = new Game(undefined, obstacles)
    game.select(i)
    const pts = lanes[i].map(([x, z]) => ({ x, z }))
    const limit = [37, 30, 29][i],
      turn = i === 2 ? 12 : 10
    const car = game.player
    let corner = 0,
      hits = 0
    game.onEvent = (kind) => {
      if (kind === 'impact') hits++
    }
    for (let frame = 0; frame < 60 * (route.limit + 5) && game.selected === i; frame++) {
      if (corner < pts.length - 1 && dist(car, pts[corner]) < turn) corner++
      const to = pts[corner],
        dd = dist(car, to)
      const a = angle(Math.atan2(car.x - to.x, car.z - to.z) - car.yaw)
      const desired = Math.min(limit, Math.max(10, Math.sqrt(Math.max(0, dd - 12) * 23)))
      game.tick(1 / 60, {
        throttle: car.speed < desired ? 1 : 0,
        brake: car.speed > desired + 1,
        turn: clamp(a * 3.8, -1, 1),
        boost: false,
      })
    }
    assert.equal(hits, 0)
    assert(game.data.best[i] < route.limit)
    assert.equal(game.data.cash, 12500 + route.cash)
  })
test('every race spawn and every collectible is accessible', () => {
  const game = new Game(undefined, obstacles)
  for (const [id] of routes.entries()) {
    game.select(id)
    assert(!game.cars.some((c) => c !== game.owned && contact(c, game.owned)))
  }
  for (const p of tokens) assert(!game.grid.resolve({ ...p }, 0.5))
})
test('directions connect parallel streets at a real crossing', () => {
  const legs = directions({ x: 4, z: 60 }, { x: -220, z: 141 })
  assert.equal(legs.length, 3)
  assert.equal(legs[0].z, 112)
  assert.equal(legs[1].z, 112)
})
test('downtown pins route to the street without crossing any buildings', () => {
  const g = new Game(undefined, obstacles)
  const pin = mapPin({ x: -301, z: -284 })
  assert.equal(pin.x, -336)
  let a = { x: g.player.x, z: g.player.z }
  for (const b of directions(a, pin)) {
    const total = Math.ceil(dist(a, b))
    for (let j = 1; j <= total; j++)
      assert(
        !g.grid.resolve({ x: a.x + ((b.x - a.x) * j) / total, z: a.z + ((b.z - a.z) * j) / total }, 0.4, true)
      )
    a = b
  }
  const beach = { x: 32, z: 72 }
  assert.deepEqual(mapPin(beach), beach)
  assert(directions(beach, pin).length >= 3)
})
test('patrol stops clear of a stationary coupe until interception', () => {
  const g = new Game()
  const officer = { ...g.owned, type: 'police' as const, z: g.owned.z + 21 }
  g.heat = 12
  g.police.push(officer)
  for (let i = 0; i < 3 * 60; i++) {
    g.tick(1 / 60, idle)
    assert(!contact(officer, g.owned))
  }
  assert(g.custody > 0)
  for (let i = 0; i < 4 * 60; i++) g.tick(1 / 60, idle)
  assert.equal(g.data.cash, 12000)
  assert.equal(g.level, 0)
})
test('car body contact handles broadside hits and adjacent lanes', () => {
  const a = new Game().owned
  const b = { ...a, x: a.x + 2.46 }
  assert.equal(contact(a, b), null)
  b.yaw = Math.PI / 2
  assert(contact(a, b))
})
test('selecting a race clears an occupied spawn and leaves the previous vehicle parked', () => {
  const game = new Game(undefined, obstacles)
  const other = game.cars[1]
  Object.assign(other, { x: -106.84, z: 283.9, yaw: 0, speed: 4, traffic: false })
  game.driver = other
  game.select(1)
  assert.equal(other.speed, 0)
  assert.equal(game.driver, game.owned)
  assert(!contact(other, game.owned))
})
