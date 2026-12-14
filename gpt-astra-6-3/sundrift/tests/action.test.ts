import { test } from 'node:test'
import { coastLayout } from '../src/coast'
import { stationObstacles } from '../src/garage'
import assert from 'node:assert/strict'
import { Game, idle, dist, newSave, restore, type Keys } from '../src/game'

test('incomplete storage recovers and old sparse race records keep their indices', () => {
  for (const bad of [null, {}, 42, { cash: 53, best: [], paint: 12 }]) assert.deepEqual(restore(bad), newSave())
  const old = { ...newSave(), cash: 4300, found: [3], best: [null, 82.7] }
  const result = restore(old)
  assert.deepEqual(result, { ...old, best: [0, 82.7], upgrades: [], jobs: [], driftBest: 0 })
  const updated = { ...result, jobs: [1, 2, 0, 1], upgrades: [2], driftBest: 14 }
  assert.deepEqual(restore(updated), updated)
  assert.deepEqual(restore({ ...old, best: ['bad'], jobs: [{}, 1], found: [2, 2, -1], upgrades: {} }), {
    ...result,
    best: [0],
    jobs: [0, 1],
    found: [2],
  })
})
function player() {
  const g = new Game()
  g.startOnFoot()
  Object.assign(g.walker, { x: 31, z: 100 })
  return g
}
function run(g: Game, t: number, k: Partial<Keys> = {}) {
  for (let i = 0; i < Math.round(90 * t); i++) g.tick(1 / 90, { ...idle, ...k })
}
test('WASD uses the look direction, strafes without turning and clamps diagonals', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI * 1.25]) {
    const speeds: number[] = []
    for (const [f, s] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
    ]) {
      const g = player()
      g.walker.yaw = yaw
      const before = { ...g.walker }
      run(g, 1, { throttle: f, turn: -s })
      const dx = g.player.x - before.x,
        dz = g.player.z - before.z
      const d = dist(g.walker, before),
        mag = Math.hypot(f, s)
      assert.equal(g.walker.yaw, yaw)
      assert(d > 4.15)
      assert(Math.abs(dx / d - (-f * Math.sin(yaw) + s * Math.cos(yaw)) / mag) < 0.001)
      assert(Math.abs(dz / d - (-f * Math.cos(yaw) - s * Math.sin(yaw)) / mag) < 0.001)
      speeds.push(d)
    }
    assert(Math.max(...speeds) - Math.min(...speeds) < 0.01)
  }
})
test('a tap or hold makes one jump, carries lateral momentum, lands and allows a second press', () => {
  const g = player(),
    events: string[] = []
  g.onEvent = (kind) => events.push(kind)
  run(g, 0.34, { jump: true, turn: -1 })
  assert((g.fight.hero.lift ?? 0) > 0.97)
  assert(g.player.x > 31.9)
  run(g, 1.2, { jump: true })
  assert.equal(g.fight.hero.lift, 0)
  assert.equal(g.fight.hero.air, undefined)
  assert.deepEqual(events, ['jump', 'land'])
  run(g, 0.1)
  run(g, 0.15, { jump: true })
  assert((g.fight.hero.lift ?? 0) > 0.5)
})
test('crouch lowers stance, jump stands up, Space cannot board a moving vehicle midair', () => {
  const g = new Game()
  g.startOnFoot()
  run(g, 0.4, { crouch: true })
  assert(g.fight.hero.crouch! > 0.94)
  g.fight.jump(g)
  run(g, 0.13)
  assert.equal(g.fight.hero.crouch, 0)
  g.switchCar()
  assert(!g.driver)
  run(g, 0.7)
  g.switchCar()
  assert(g.driver)
  g.fight.jump(g)
  assert.equal(g.fight.hero.air, undefined)
})
test('colour challenge travels through space and pays once for a ring, never through a wall', () => {
  for (const wall of [false, true]) {
    const g = new Game(undefined, wall ? [{ x: 7.5, z: 166, hx: 0.3, hz: 0.1 }] : [])
    g.startOnFoot()
    g.paintMode = true
    const cash = g.data.cash
    g.splash.launch(g, { x: 0, y: 0, z: -1 })
    g.splash.launch(g, { x: 0, y: 0, z: -1 })
    assert.equal(g.splash.balls.length, 1)
    run(g, 0.11)
    assert.equal(g.data.cash, cash)
    run(g, 0.48)
    assert.equal(g.data.cash, cash + (wall ? 0 : 150))
    assert.equal(g.splash.balls.length, 0)
    assert.equal(g.splash.streak, wall ? 0 : 1)
  }
})
test('garage upgrades affect acceleration, collision damage and boost consumption', () => {
  const factory = (upgrade: boolean, wall = false) => {
    const g = new Game(undefined, wall ? [{ x: 5, z: 148, hx: 14, hz: 1 }] : [])
    if (upgrade) g.data.upgrades = [0, 1, 2]
    return g
  }
  const a = factory(false),
    b = factory(true)
  for (const g of [a, b]) run(g, 0.8, { throttle: 1, boost: true })
  assert(a.player.speed < b.player.speed && a.nitro < b.nitro)
  const c = factory(false, true),
    d = factory(true, true)
  for (const g of [c, d]) run(g, 2.4, { throttle: 1 })
  assert(c.owned.condition! < d.owned.condition! && d.owned.condition! < 100)
})
test('drift cash is banked once after straightening, never during a job', () => {
  for (const onDuty of [false, true]) {
    const g = new Game()
    g.select(-1)
    g.cars.splice(1)
    g.owned.speed = 31
    if (onDuty) g.startJob(0)
    const cash = g.data.cash
    run(g, 0.5, { turn: 1, brake: true })
    assert.equal(cash, g.data.cash)
    run(g, 2)
    assert.equal(g.data.cash > cash, !onDuty)
    const after = g.data.cash
    run(g, 3)
    assert.equal(g.data.cash, after)
  }
})
test('parkour can be completed by plain controller inputs in the occupied street', () => {
  const g = new Game(undefined, [...coastLayout().obstacles, ...stationObstacles])
  g.startOnFoot()
  g.startJob(3)
  const cash = g.data.cash
  const seen = new Set<string>()
  run(g, 68 / 90, { turn: -1 })
  for (let i = 0; i < 1500 && g.jobs.id === 3; i++) {
    const a = g.jobs.current!
    const close = g.walker.z < a.at.z + 2
    seen.add(g.jobs.title)
    g.tick(1 / 90, {
      ...idle,
      throttle: 1,
      jump: a.action === 'jump' && close,
      crouch: a.action === 'duck' && close,
    })
  }
  assert.equal(seen.size, 5)
  assert.equal(g.jobs.id, -1)
  assert.equal(g.data.cash, cash + 1100)
  assert.equal(g.data.jobs?.[3], 1)
})
test('an interception cancels escape; a new race clears job navigation', () => {
  const g = new Game()
  g.startJob(2)
  Object.assign(g.driver!, g.goal)
  run(g, 0.1)
  assert(g.level)
  g.custody = 3.999
  Object.assign(g.police[0], g.player)
  run(g, 1 / 90)
  assert.equal(g.jobs.id, -1)
  assert.equal(g.level, 0)
  assert(!g.goal)
  g.startJob(1)
  g.select(0)
  assert.equal(g.jobs.id, -1)
  assert(g.goal)
})
