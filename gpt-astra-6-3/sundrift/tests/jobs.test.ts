import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MeshLambertMaterial, Scene } from 'three'
import { buildArchitecture } from '../src/city'
import { coastLayout } from '../src/coast'
import { Game, angle, clamp, dist, idle } from '../src/game'
import { Jobs, jobs, makeJobProps } from '../src/jobs'
import { BOUNDS, X, Z, onRoad, type Point } from '../src/world'

const obstacles = [
  ...coastLayout().obstacles,
  ...buildArchitecture(new Scene(), new MeshLambertMaterial()).obstacles,
]

test('jobs preserve the player, map and race selection and do not pay on cancellation or timeout', () => {
  const g = new Game(),
    j = new Jobs()
  let saves = 0
  g.save = () => saves++
  g.startOnFoot()
  const initial = { ...g.player }
  g.pin = { x: 5, z: 88 }
  for (const [i, job] of jobs.entries()) {
    j.start(g, i)
    assert.deepEqual(g.player, initial)
    assert.equal(g.selected, 0)
    assert.deepEqual(g.pin, { x: 5, z: 88 })
    assert(j.title.startsWith(job.name))
    assert(j.goal && dist(g.player, j.goal) > 4)
    j.cancel()
    assert.equal(j.goal, undefined)
    assert.equal(j.title, '')
    assert.equal(j.objective, '')
  }
  j.start(g, 1)
  Object.assign(g.walker, j.goal)
  j.tick(g, 0.1)
  j.tick(g, 71)
  assert.match(g.message, /超时/)
  assert.equal(j.id, -1)
  assert.equal(saves, 0)
  assert.equal(g.data.jobs, undefined)
})

test('taxi pickup skips occupied curb spaces and attaches the lamp to the passenger car', () => {
  const g = new Game(),
    j = new Jobs(),
    scene = new Scene()
  const update = makeJobProps(scene)
  Object.assign(g.owned, { x: -5.3, z: 122, yaw: Math.PI })
  j.start(g, 0)
  assert(g.cars.every((c) => c.traffic || dist(c, j.goal!) >= 5))
  Object.assign(g.owned, j.goal)
  j.tick(g, 0.6)
  g.switchCar()
  j.tick(g, 0.1)
  update(g, j)
  const lamp = scene.getObjectByName('Cab light')!
  assert(lamp.visible)
  assert.equal(lamp.position.z, g.owned.z)
  j.cancel()
  update(g, j)
  assert(!lamp.visible)
})

test('passenger boards and leaves only after a continuous stop in the same car', () => {
  const g = new Game(),
    j = new Jobs()
  j.start(g, 0)
  const pickup = j.goal!
  Object.assign(g.owned, pickup)
  j.tick(g, 0.44)
  g.owned.speed = -8
  j.tick(g, 1)
  g.owned.speed = 0
  j.tick(g, 0.3)
  assert.equal(j.goal, pickup)
  j.tick(g, 0.35)
  const drop = j.goal!
  assert.notDeepEqual(drop, pickup)
  g.switchCar()
  j.tick(g, 0.1)
  assert.equal(j.goal, g.owned)
  g.driver = g.cars[1]
  Object.assign(g.driver, drop, { speed: 0 })
  j.tick(g, 1)
  assert.equal(j.id, 0)
  g.driver = g.owned
  Object.assign(g.driver, drop)
  j.tick(g, 0.7)
  assert.equal(j.id, -1)
  assert.equal(g.data.jobs?.[0], 1)
})

test('parkour requires jump and crouch at the right gates and cannot be driven', () => {
  const g = new Game(),
    j = new Jobs()
  const scene = new Scene(),
    update = makeJobProps(scene)
  const prop = scene.getObjectByName('Job landmark')!
  j.start(g, 3)
  const start = j.goal!
  Object.assign(g.owned, start)
  j.tick(g, 0.5)
  assert.equal(j.goal, start)
  g.driver = null
  for (const action of ['run', 'jump', 'duck', 'jump', 'finish']) {
    assert.equal(j.current?.action, action)
    const at: Point = j.goal!
    Object.assign(g.walker, at)
    update(g, j)
    assert(prop.visible)
    assert.equal(prop.position.x, at.x)
    const pose = g.fight.hero
    pose.lift = pose.crouch = 0
    if (action === 'jump' || action === 'duck') {
      j.tick(g, 0.1)
      assert.equal(j.goal, at)
      if (action === 'jump') pose.lift = 0.65
      else pose.crouch = 1
    }
    j.tick(g, 0.1)
  }
  update(g, j)
  assert(!prop.visible)
  assert.equal(g.data.jobs?.[3], 1)
})

test('an escape cannot finish while the chase is active', () => {
  const g = new Game(),
    j = new Jobs()
  j.start(g, 2)
  assert.equal(g.level, 0)
  for (let i = 0; i < 3; i++) {
    Object.assign(g.owned, j.goal)
    j.tick(g, 0.1)
  }
  assert(g.level > 0 && g.police.length > 0)
  assert.equal(j.id, 2)
  assert.match(j.objective, /追捕/)
  g.heat = 0
  j.tick(g, 0.1)
  assert.equal(j.id, -1)
})

test('first and repeat jobs have reachable stops at all intersections and map edges', () => {
  const g = new Game(undefined, obstacles),
    j = new Jobs()
  g.cars = [g.owned]
  const poses = [...X, BOUNDS.minX, BOUNDS.maxX].flatMap((x) =>
    [...Z, BOUNDS.minZ, BOUNDS.maxZ].map((z) => ({ x, z }))
  )
  for (const p of poses)
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
      for (const id of jobs.keys())
        for (const count of [0, 1]) {
          const foot = id === 1 || id === 3
          g.data.jobs = jobs.map(() => count)
          g.driver = foot ? null : g.owned
          Object.assign(g.player, p, { yaw })
          j.start(g, id)
          let steps = 0
          while (j.id >= 0) {
            assert(++steps <= 5)
            const goal = j.goal!
            assert(Number.isFinite(goal.x) && Number.isFinite(goal.z))
            assert.equal(onRoad(goal), !foot)
            assert(!g.grid.resolve({ ...goal }, foot ? 0.58 : 1.1))
            Object.assign(g.player, goal)
            g.fight.hero.lift = j.current?.action === 'jump' ? 0.7 : 0
            g.fight.hero.crouch = j.current?.action === 'duck' ? 1 : 0
            g.heat = 0
            g.police.length = 0
            j.tick(g, 1)
          }
          assert.equal(g.data.jobs[id], count + 1)
        }
})

for (const id of [0, 2])
  test('drive ' + jobs[id].name + ' through live traffic from the coast', () => {
    const g = new Game(undefined, obstacles),
      j = new Jobs()
    g.selected = -1
    const initial = g.data.cash
    let saves = 0
    g.save = () => saves++
    j.start(g, id)
    let corner = true
    for (let frame = 0; frame < 60 * 70 && j.id !== -1; frame++) {
      const goal = j.goal!,
        p = g.owned
      const bend = { x: 5.3, z: goal.z }
      const final = j.current?.action === 'drop' || j.current?.action === 'escape'
      if (final && dist(p, bend) < 14) corner = false
      const to = final && corner ? bend : goal
      const steer = angle(Math.atan2(p.x - to.x, p.z - to.z) - p.yaw)
      const desired = id === 0 ? clamp((dist(p, goal) - 1.6) * 0.86, 0, 16) : 17
      g.tick(1 / 60, {
        ...idle,
        throttle: p.speed < desired ? 1 : 0,
        brake: p.speed > desired + 0.38,
        turn: clamp(steer * 3.5, -1, 1),
      })
      j.tick(g, 1 / 60)
    }
    assert.equal(j.id, -1, j.objective + ' ' + JSON.stringify(g.player))
    assert.equal(g.data.cash, initial + jobs[id].cash)
    assert.equal(g.data.jobs?.[id], 1)
    assert.equal(saves, 1)
  })

test('courier can run both deliveries from the starting sidewalk and replay without duplicate rewards', () => {
  const g = new Game(undefined, obstacles),
    j = new Jobs()
  g.startOnFoot()
  g.selected = -1
  const initial = g.data.cash
  for (let round = 1; round <= 2; round++) {
    j.start(g, 1)
    for (let frame = 0; frame < 60 * 65 && j.id !== -1; frame++) {
      const goal = j.goal!,
        p = g.walker
      p.yaw = Math.atan2(p.x - goal.x, p.z - goal.z)
      g.tick(1 / 60, { ...idle, throttle: 1 })
      j.tick(g, 1 / 60)
    }
    j.tick(g, 1)
    assert.equal(j.id, -1, j.objective + ' ' + JSON.stringify(g.walker))
    assert.equal(g.data.jobs?.[1], round)
    assert.equal(g.data.cash, initial + jobs[1].cash * round)
  }
})
