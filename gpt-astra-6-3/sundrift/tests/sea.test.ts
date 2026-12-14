import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, idle, angle, dist, restore, type Keys } from '../src/game'
import { coastLayout } from '../src/coast'
import { gates, offshore } from '../src/bay'

function run(g: Game, seconds: number, keys: Partial<Keys> = {}) {
  for (let i = 0; i < Math.round(seconds * 90); i++) g.tick(1 / 90, { ...idle, ...keys })
}
function onFoot() {
  const g = new Game(undefined, coastLayout().obstacles)
  g.startOnFoot()
  return g
}
test('the starting promenade bench and posts block walking but a jump clears both, unlike a palm', () => {
  const g = onFoot(),
    key = { turn: -1 }
  run(g, 2, key)
  assert(g.walker.x > 12 && g.walker.x < 13)
  run(g, 0.92, { ...key, jump: true })
  assert(g.walker.x > 16)
  const pole = coastLayout().placements.find((p) => p.prop === 'palm' && p.x > 9 && p.x < 10 && p.z > 170)!
  Object.assign(g.walker, { x: pole.x - 1.2, z: pole.z })
  run(g, 1, { ...key, jump: true })
  assert(g.walker.x < pole.x)
})
test('run in, swim across, tread water and walk out with a stable view', () => {
  const g = onFoot()
  Object.assign(g.walker, { x: 33, z: 183, yaw: -Math.PI / 2 })
  g.firstPerson = true
  g.paintMode = true
  run(g, 3, { throttle: 1, boost: true })
  assert(g.sea.swimming && g.walker.x > 48 && g.walker.speed > 4)
  assert(!g.paintMode && g.firstPerson && !g.driving)
  run(g, 1)
  assert(g.walker.speed < 0.02)
  g.fight.jump(g)
  assert.equal(g.fight.hero.air, undefined)
  run(g, 4, { throttle: -1, boost: true })
  assert(!g.sea.active && g.walker.x < 40 && g.firstPerson)
})
test('mount, ride, brake, swim and return without borrowing car upgrades or cash', () => {
  const g = onFoot()
  Object.assign(g.walker, { x: 36, z: 174.36, yaw: -Math.PI / 2 })
  g.switchCar()
  assert(g.sea.riding && g.driving && !g.driver && g.player === g.sea.boat)
  const cash = g.data.cash
  run(g, 1.3, { throttle: 1, boost: true })
  assert(g.player.speed > 5 && g.sea.energy < 1)
  g.switchCar()
  assert(g.sea.riding)
  run(g, 2, { brake: true })
  g.switchCar()
  assert(g.sea.swimming && !g.sea.riding)
  g.switchCar()
  assert(g.sea.riding)
  g.reset()
  assert(!g.sea.active && g.player.x < 41 && g.data.cash === cash)
  assert.equal(g.nitro, 1)
})
test('a race clears the previous route, cannot be skipped or pay on cancel', () => {
  const g = onFoot()
  g.startJob(0)
  g.alert()
  const cash = g.data.cash
  g.startBay(true)
  assert.equal(g.jobs.id, -1)
  assert.equal(g.level, 0)
  assert.equal(g.goal, gates[0])
  run(g, 5.8, { throttle: 1 })
  assert(g.sea.step > 0)
  const t = g.sea.elapsed
  g.reset()
  assert(g.sea.racing && g.sea.elapsed >= t)
  g.select(-1)
  assert(!g.sea.racing && g.sea.riding && !g.goal)
  g.startJob(3)
  assert(!g.sea.active && !g.driver && g.player.x < 40)
  assert.equal(g.jobs.id, 3)
  g.startBay(true)
  g.select(1)
  assert(!g.sea.active && g.driver === g.owned && !g.sea.racing)
  assert.equal(g.data.cash, cash)
})
test('a whole regatta via simulated keys pays once, updates personal record and survives loading', () => {
  const g = onFoot()
  let saves = 0
  g.save = () => saves++
  g.startBay(true)
  const cash = g.data.cash
  let jump = false
  for (let frame = 0; frame < 1250 && g.sea.racing; frame++) {
    const a = g.player,
      b = g.goal!
    const off = angle(Math.atan2(a.x - b.x, a.z - b.z) - a.yaw)
    const turn = Math.abs(off) > 0.14 ? Math.sign(off) : 0
    run(g, 1 / 15, { turn, throttle: 1, boost: turn === 0 && dist(a, b) > 45 })
    jump ||= g.sea.boat.lift > 2.21
  }
  const result = g.sea.finish
  assert(jump && result && result.record && result.place === 1)
  assert.equal(g.data.cash, cash + 3600)
  assert.equal(g.data.bay?.wins, 1)
  assert.equal(g.data.bay?.splits?.length, gates.length)
  assert.equal(g.data.bay?.splits?.at(-1), result.seconds)
  assert.deepEqual(restore(JSON.parse(JSON.stringify(g.data))).bay, g.data.bay)
  assert.equal(restore({ ...g.data, bay: { best: 'bad' } }).bay, undefined)
  run(g, 2)
  assert.equal(saves, 1)
  assert(!g.sea.racing && g.sea.riding)
  g.startBay(true)
  assert(!g.sea.finish && g.sea.racing && g.sea.countdown === 3)
  run(g, 4.89)
  run(g, 2.55, { throttle: 1 })
  assert.match(g.message, /比个人最佳慢/)
  assert.equal(saves, 1)
})
test('a repeated split within display precision is a tie, never slower by zero', () => {
  const g = onFoot()
  g.startBay(true)
  for (let i = 0; i < 540 && g.sea.step === 0; i++) g.tick(1 / 90, { ...idle, throttle: 1 })
  assert.equal(g.sea.step, 1)
  const first = g.sea.elapsed
  for (const [delta, expected] of [
    [0, '与个人最佳持平'],
    [-0.003, '与个人最佳持平'],
    [0.002, '与个人最佳持平'],
    [0.1, '比个人最佳快 0.10 秒'],
    [-0.1, '比个人最佳慢 0.10 秒'],
  ] as const) {
    g.data.bay = { wins: 0, best: 55, splits: [first + delta] }
    g.startBay(true)
    run(g, 5.6, { throttle: 1 })
    assert.equal(g.message, expected)
  }
})
test('a moving paint ball cannot score or trigger saving on the grid', () => {
  const g = onFoot()
  g.paintMode = true
  g.splash.launch(g, { x: 0, y: 0, z: -1 })
  run(g, 0.05)
  assert(g.splash.balls.length > 0)
  const cash = g.data.cash
  let saves = 0
  g.save = () => saves++
  g.startBay(true)
  run(g, 1)
  assert.equal(g.data.cash, cash)
  assert.equal(g.toss, 0)
  assert.equal(saves, 0)
})
test('a swimmer stays clear of the ramp, and mounting there cannot jump to the other side', () => {
  const g = onFoot()
  g.startBay(false)
  g.switchCar()
  g.walker.yaw = 0
  run(g, 14.5, { throttle: 1, boost: true })
  assert(g.sea.swimming)
  assert(g.walker.z >= 118.5 && g.walker.z < 120)
  const stop = { ...g.walker }
  g.switchCar()
  run(g, 0.06)
  assert(g.sea.riding)
  assert(dist(stop, g.player) < 1.1)
  assert(g.player.z >= 118.5)
})
test('a swimmer never exits past either end of the playable bay', () => {
  const g = onFoot()
  Object.assign(g.walker, { x: 40, z: offshore.maxZ - 1, yaw: -Math.PI / 2 })
  run(g, 1, { throttle: 1 })
  run(g, 3, { turn: -1, boost: true })
  assert(g.sea.swimming && g.walker.z <= offshore.maxZ)
})
