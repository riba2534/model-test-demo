import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Regatta, resolveSeaPoint } from '../src/regatta'
import { gates, gridStart, gateRadius, ramps, moorings, offshore, type CourseResult } from '../src/bay'
import { idle, dist, angle } from '../src/game'

const gas = { ...idle, throttle: 1 }
const boost = { ...gas, boost: true }

test('mount, countdown and cancellation preserve the player craft identity', () => {
  const sea = new Regatta(),
    b = sea.boat
  sea.start()
  assert.equal(sea.rivals.length, 3)
  assert.equal(sea.countdown, 3)
  for (let i = 0; i < 180; i++) sea.tick(1 / 60, { ...boost, turn: 1 })
  assert.equal(sea.countdown, 0)
  assert.equal(sea.elapsed, 0)
  assert.equal(sea.energy, 1)
  assert.equal(b.speed, 0)
  assert.equal(dist(b, gridStart), 0)
  assert.equal(b.yaw, 0)
  assert(sea.rivals.every((a) => a.speed === 0))
  sea.tick(0.4, gas)
  assert(b.speed > 0)
  const snapshot = { ...b }
  sea.cancel()
  assert.deepEqual(b, snapshot)
  assert.equal(sea.rivals.length, 0)
  assert.equal(sea.goal, undefined)
  sea.mount(208, 300, 0.8)
  assert.equal(sea.boat, b)
  assert.equal(b.yaw, 0.8)
  assert.equal(b.speed, 0)
})

test('free ride supports banked steering, reverse, braking and a rechargeable finite boost', () => {
  const a = new Regatta(),
    b = new Regatta()
  for (const sea of [a, b]) sea.mount(72, 331, 0)
  a.tick(2, gas)
  b.tick(2, boost)
  assert(b.boat.boost)
  assert(b.boat.speed > a.boat.speed + 4)
  assert(Math.abs(b.energy - 0.5) < 1e-6)
  b.tick(2.15, boost)
  assert.equal(b.energy, 0)
  assert(!b.boat.boost)
  b.tick(2, { ...boost, brake: true })
  assert.equal(b.boat.speed, 0)
  assert(b.energy > 0 && b.energy < 1)
  const start = b.boat.z
  b.tick(1, { ...idle, throttle: -1 })
  assert(b.boat.z > start && b.boat.speed < 0)
  b.tick(9, idle)
  assert.equal(b.energy, 1)
  a.tick(0.4, { ...gas, turn: 1 })
  assert(a.boat.yaw > 0 && a.boat.bank > 0.15 && a.boat.x < 72)
  a.tick(0.8, { ...gas, turn: -1 })
  assert(a.boat.yaw < 0 && a.boat.bank < -0.15)
})

test('straight from the grid crosses the first gate and jumps the first ramp', () => {
  const sea = new Regatta()
  sea.start()
  sea.tick(3, gas)
  let peak = 0
  for (let i = 0; i < 6 * 60; i++) {
    sea.tick(1 / 60, gas)
    if (sea.boat.lift > 0) assert(sea.step >= 1)
    peak = Math.max(peak, sea.boat.lift)
    if (sea.boat.splash > 0) break
  }
  assert(peak > 3 && sea.boat.splash > 0.94)
  assert.equal(sea.step, 2)
  const elapsed = sea.elapsed
  sea.reset()
  assert.equal(sea.elapsed, elapsed)
  assert.equal(sea.goal, gates[2])
  assert.equal(dist(sea.boat, gates[1]), 0)
  assert.equal(sea.boat.lift, 0)
  assert.equal(sea.boat.splash, 0)
  assert.equal(sea.boat.speed, 0)
})

test('every oriented ramp has an 11 metre climb, a 2.2 metre lip and a single landing', () => {
  for (const r of ramps) {
    const s = new Regatta()
    s.mount(r.x + Math.sin(r.yaw) * 37, r.z + Math.cos(r.yaw) * 37, r.yaw)
    let peak = 0,
      splashes = 0,
      lip = 0
    for (let frame = 0; frame < 120 * 5; frame++) {
      const prev = s.boat.splash
      s.tick(1 / 120, gas)
      const b = s.boat
      const travel = -(b.x - r.x) * Math.sin(r.yaw) - (b.z - r.z) * Math.cos(r.yaw)
      if (travel >= -5.5 && travel < 5.5) assert(Math.abs(b.lift - (travel + 5.5) * 0.2) < 1e-6)
      if (travel >= 5.5 && !lip) lip = b.lift
      peak = Math.max(peak, b.lift)
      if (b.splash > prev) splashes++
    }
    assert.equal(lip, 2.2)
    assert(peak > 2.8)
    assert.equal(splashes, 1)
    assert.equal(s.boat.lift, 0)
  }
})

test('swimmers and riders avoid the rotated pier and moored hulls; only riding enforces bounds', () => {
  const shore = { x: 41.4, z: 175 }
  resolveSeaPoint(shore, 0.32)
  assert.equal(shore.x, 41.4)
  for (const q of moorings) {
    const p = { ...q }
    resolveSeaPoint(p, 0.32)
    assert(dist(p, q) > 2)
  }
  const x = 96 + 26 * Math.cos(-0.46),
    z = -33 - 26 * Math.sin(-0.46)
  const p = { x, z }
  resolveSeaPoint(p, 0.3)
  assert(Math.abs(dist(p, { x, z }) - 6.3) < 1e-6)
  const sea = new Regatta()
  sea.mount(96, 13, 0)
  sea.tick(3, boost)
  assert(sea.boat.z > -32)
  sea.mount(120, 155, 0)
  for (let i = 0; i < 240; i++) {
    sea.tick(1 / 60, boost)
    const p = { x: sea.boat.x, z: sea.boat.z }
    resolveSeaPoint(p, 1.35)
    assert(dist(p, sea.boat) < 1e-6)
  }
  for (const [x, z, yaw] of [
    [44, 200, Math.PI / 2],
    [329, 11, -Math.PI / 2],
    [73, 430, Math.PI],
    [70, -358, 0],
  ]) {
    sea.mount(x, z, yaw)
    sea.tick(1, boost)
    const b = sea.boat
    assert(b.x >= offshore.minX && b.x <= offshore.maxX)
    assert(b.z >= offshore.minZ && b.z <= offshore.maxZ)
    assert(Math.abs(b.speed) < 2)
  }
})

// Keyboard-like full left/right pulses at 15 Hz. No position or heading edits.
function drive(sea: Regatta, fast: boolean) {
  let finish: CourseResult | undefined
  let passed = 0
  for (let i = 0; i < 15 * 90 && !finish; i++) {
    const b = sea.boat,
      g = sea.goal!
    const error = angle(Math.atan2(b.x - g.x, b.z - g.z) - b.yaw)
    const turn = Math.abs(error) > 0.14 ? Math.sign(error) : 0
    finish = sea.tick(1 / 15, { ...gas, turn, boost: fast && turn === 0 && dist(b, g) > 45 })
    if (sea.step !== passed) {
      assert.equal(sea.step, passed + 1)
      assert(dist(g, b) < gateRadius + 3)
      passed++
    }
  }
  assert(finish, 'missed gate ' + passed + ' ' + JSON.stringify(sea.boat))
  assert.equal(passed, gates.length)
  return finish
}

test('the player can win on keyboard and keep riding after a single result', () => {
  const sea = new Regatta()
  sea.start()
  const result = drive(sea, true)
  assert.equal(result.place, 1)
  assert(result.seconds > 30 && result.seconds < 75)
  assert(!sea.racing)
  assert.equal(sea.goal, undefined)
  assert.equal(sea.rivals.length, 0)
  const z = sea.boat.z
  assert.equal(sea.tick(0.5, gas), undefined)
  assert(sea.boat.z < z)
  sea.start()
  assert.equal(sea.step, 0)
  assert.equal(sea.place, 1)
  assert.equal(sea.elapsed, 0)
})

test('out-of-order gates do not count and a delayed player can overtake from last', () => {
  const sea = new Regatta()
  sea.start()
  sea.tick(3, idle)
  Object.assign(sea.boat, gates[6])
  sea.tick(0.5, idle)
  assert.equal(sea.step, 0)
  sea.reset()
  assert.equal(dist(sea.boat, gridStart), 0)
  sea.tick(4, idle)
  assert.equal(sea.place, 4)
  assert.equal(drive(sea, true).place, 1)
})

test('irregular frames and countdown overshoot do not skip gates or the first jump', () => {
  const a = new Regatta(),
    b = new Regatta()
  a.start()
  b.start()
  a.tick(3.25, gas)
  assert(Math.abs(a.elapsed - 0.25) < 1e-7)
  a.tick(3.9, gas)
  for (let i = 0; i < 429; i++) b.tick(1 / 60, gas)
  assert.equal(a.step, b.step)
  assert(a.boat.lift > 2.2)
  assert(Math.abs(a.boat.lift - b.boat.lift) < 1e-6)
  assert(dist(a.boat, b.boat) < 1e-6)
})

test('all three pilots physically visit every gate before a late player', () => {
  const sea = new Regatta()
  sea.start()
  const steps = sea.rivals.map(() => 0)
  for (let i = 0; i < 120 * 110; i++) {
    sea.tick(1 / 120, idle)
    sea.rivals.forEach((b, k) => {
      const gate = gates[steps[k]]
      if (gate && dist(b, gate) <= gateRadius) steps[k]++
    })
  }
  assert.deepEqual(
    steps,
    sea.rivals.map(() => gates.length),
    JSON.stringify({ steps, rivals: sea.rivals })
  )
  assert.equal(sea.place, 4)
  assert.equal(drive(sea, false).place, 4)
})
