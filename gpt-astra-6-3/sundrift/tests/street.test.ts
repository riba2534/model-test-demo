import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Street } from '../src/street'
import { Game, idle, dist, type Keys } from '../src/game'
import { coastLayout } from '../src/coast'
import type { Obstacle } from '../src/world'
function setup(extra: Obstacle[] = []) {
  const g = new Game(undefined, [...coastLayout().obstacles, ...extra])
  g.startOnFoot()
  const events: string[] = []
  g.onEvent = (e) => events.push(e)
  function advance(t: number, keys: Partial<Keys> = {}) {
    const input = { ...idle, ...keys }
    for (let i = 0; i < Math.round(90 * t); i++) g.tick(1 / 90, input)
  }
  return { g, f: g.fight, events, advance }
}
test('pedestrians have stable identity and independent motion state', () => {
  const scene = new Street()
  const a = scene.crowd[0]
  const phase = a.phase
  scene.updatePaths(1)
  assert.equal(scene.crowd[a.id], a)
  assert.notEqual(phase, a.phase)
  assert.notEqual(scene.hero, a)
})

test('a tap approaches one pedestrian; there is no damage before contact or repeated damage on the same swing', () => {
  const { g, f, advance, events } = setup()
  const a = f.nearest(g)!
  assert(a && dist(g.walker, a) > 3)
  assert.equal(g.nearby, g.owned)
  assert(!g.goal)
  f.input('light')
  advance(0.35)
  assert.equal(f.opponent, a)
  assert.equal(a.hp, 100)
  assert(f.crowd.some((b) => b.action === 'flee'))
  advance(0.63)
  assert.equal(a.hp, 85)
  assert.equal(events.filter((e) => e === 'punch').length, 1)
  assert(dist(a, g.walker) < 1.5)
  advance(0.65)
  assert(f.hp < 100)
})

test('the opponent blocks the third light hit but a heavy breaks the guard', () => {
  for (const useHeavy of [false, true]) {
    const { g, f, advance, events } = setup()
    const a = f.nearest(g)!
    advance(1.41, { light: true })
    advance(0.17)
    assert.equal(a.hp, 67)
    assert.equal(a.action, 'guard')
    f.input(useHeavy ? 'heavy' : 'light')
    advance(0.45)
    assert.equal(a.hp, useHeavy ? 34 : 67)
    assert(events.includes(useHeavy ? 'slam' : 'block'))
  }
})

test('player can block or sidestep a counter, paying stamina', () => {
  for (const dodge of [false, true]) {
    const { f, advance, events } = setup()
    f.input('light')
    advance(1.09)
    if (dodge) f.input('dodge')
    advance(0.36, { brake: !dodge })
    assert.equal(f.hp, 100)
    assert(f.stamina < 100)
    assert.equal(events.includes('block'), !dodge)
  }
})

test('held combo knocks a bystander down once; they recover and leave independently', () => {
  const { g, f, advance } = setup()
  const a = f.nearest(g)!
  advance(5.45, { light: true })
  assert.equal(f.wins, 1)
  assert.equal(a.hp, 0)
  assert.equal(a.action, 'down')
  assert(!f.opponent)
  assert.notEqual(f.nearest(g), a)
  advance(3.26)
  assert.equal(String(a.action), 'rise')
  advance(1.1)
  assert.equal(a.hp, 100)
  assert.equal(String(a.action), 'flee')
})

test('without defense, the player falls and must get up before getting back in', () => {
  const { g, f, advance } = setup()
  f.input('light')
  advance(9.1)
  assert.equal(f.hp, 0)
  assert.equal(f.hero.action, 'down')
  g.select(-1)
  assert.equal(f.hero.action, 'down')
  g.switchCar()
  assert(!g.driver)
  advance(4.3)
  assert.equal(String(f.hero.action), 'idle')
  assert(f.hp > 0)
  g.switchCar()
  assert.equal(g.driver, g.owned)
})

test('entering a car, retreating, resetting and changing races release the target', () => {
  for (const action of ['car', 'run', 'reset', 'race', 'free']) {
    const { g, f, advance } = setup()
    f.input('light')
    advance(0.91)
    const a = f.opponent!
    assert(a)
    if (action === 'car') g.switchCar()
    if (action === 'run') advance(0.4, { boost: true, throttle: -1 })
    if (action === 'reset') g.reset()
    if (action === 'race') g.select(1)
    if (action === 'free') g.select(-1)
    assert(!f.opponent)
    assert(!a.fighting)
    if (action === 'car' || action === 'race') assert(g.driver && g.goal)
    advance(2)
    assert.equal(f.hp, 100)
    assert.equal(f.hero.action, 'idle')
  }
})

test('pedestrians anywhere in the city can trade blows, even after leaving the original block', () => {
  const { g, f, advance } = setup()
  for (const id of [4, 132, 301, 483]) {
    const a = f.crowd[id]
    Object.assign(g.walker, { x: a.x + Math.sin(a.yaw), z: a.z + Math.cos(a.yaw), yaw: a.yaw, speed: 0 })
    f.input('heavy')
    advance(0.53)
    assert.equal(f.opponent?.id, id)
    assert.equal(a.hp, 67)
    f.stop()
  }
})

test('walls and car bodies prevent reaching through to a nearby person', () => {
  const { g, f, advance } = setup([{ x: 9.3, z: 172.5, hx: 0.15, hz: 4 }])
  assert(!f.nearest(g))
  f.input('heavy')
  advance(1)
  assert(!f.opponent)
  assert(f.crowd.every((a) => a.hp === 100))
  const second = setup()
  Object.assign(second.g.owned, { x: 9.3, z: 172.5 })
  assert(!second.f.nearest(second.g))
})

test('reopening the seaside encounter leaves saved progress intact', () => {
  const { g, advance } = setup()
  g.data.found = [3]
  g.data.best = [45]
  g.data.cash = 1234
  g.data.paint = 0x122312
  const save = structuredClone(g.data)
  advance(1, { light: true })
  g.returnToCoast()
  assert.deepEqual(g.data, save)
  assert.equal(g.driver, null)
  assert.equal(g.fight.hp, 100)
  assert(g.fight.nearest(g))
  assert.equal(g.nearby, g.owned)
})
