import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, Grid, idle, routes, tokens, newSave, dist } from '../src/game'
const key = { ...idle, throttle: 1 }
function run(g: Game, sec: number, k = idle) {
  for (let i = 0; i < sec * 90; i++) g.tick(1 / 90, k)
}
test('straight throttle crosses first gate without steering', () => {
  const g = new Game()
  run(g, 3.5, key)
  assert.equal(g.step, 1)
  assert(g.player.speed > 32)
  assert.equal(g.level, 0)
})
test('boarding requires stopping; walking and entering a nearby parked ride', () => {
  const g = new Game()
  run(g, 1, key)
  g.switchCar()
  assert(g.driver)
  run(g, 2, { ...idle, brake: true })
  g.switchCar()
  assert.equal(g.driver, null)
  g.switchCar()
  assert.equal(g.driver, g.owned)
})
test('boost drains and recovers, reverse is bounded', () => {
  const g = new Game()
  run(g, 1, { ...key, boost: true })
  assert(g.nitro < 0.75 && g.player.speed > 25)
  run(g, 5, idle)
  assert.equal(g.nitro, 1)
  run(g, 4, { ...key, throttle: -1 })
  assert.equal(g.player.speed, -13)
})
test('all races pay once and best times persist', () => {
  const g = new Game()
  let cash = newSave().cash
  for (const [i, r] of routes.entries()) {
    g.select(i)
    for (const p of r.pts) {
      Object.assign(g.player, p)
      g.tick(0.01, idle)
    }
    cash += r.cash
    assert.equal(g.data.cash, cash)
    assert(g.data.best[i] > 0)
    assert.equal(g.step, 0)
  }
})
test('timeout, free drive, destination, one-time bonus', () => {
  const g = new Game()
  g.step = 1
  g.elapsed = 100
  g.tick(0.01, idle)
  assert.equal(g.step, 0)
  g.select(-1)
  assert(!g.goal)
  g.pin = tokens[0]
  Object.assign(g.player, tokens[0])
  run(g, 1)
  assert(!g.goal)
  assert.equal(g.data.cash, newSave().cash + 500)
})
test('street pickup and evasion', () => {
  const g = new Game()
  g.select(-1)
  g.switchCar()
  const c = g.cars.find((c) => c.traffic)!
  Object.assign(g.walker, { x: c.x, z: c.z })
  g.switchCar()
  assert.equal(g.driver, c)
  assert.equal(g.level, 1)
  Object.assign(c, { x: -218, z: 200, speed: 0 })
  for (let i = 0; i < 13; i++) {
    g.police[0].x = g.player.x - 90
    run(g, 1)
  }
  assert.equal(g.level, 0)
})
test('collision spans spatial bins and keeps the car outside', () => {
  const grid = new Grid([{ x: -4, z: 0, hx: 35, hz: 14 }])
  const p = { x: -39.1, z: -12 }
  assert(grid.resolve(p, 1))
  assert.equal(p.x, -40)
  const g = new Game(undefined, [{ x: 5, z: 150, hx: 14, hz: 1 }])
  run(g, 3, key)
  assert(g.player.z > 152)
  assert(dist(g.player, g.cars[1]) > 0)
})
