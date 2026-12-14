import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { createRace } from '../src/race.ts'

const acceleration = { throttle: true, brake: false, drift: false, steer: 0, nitro: false, reset: false }
const circuit = (curvature = 0, pads = []) => ({
  length: 1650,
  halfWidth: 10,
  pads,
  at: () => ({ curvature }),
})
const solo = (track = circuit()) => createRace(track, 2, 0, 1)
function drive(race, seconds, controls = {}, hz = 120) {
  const input = { ...acceleration, ...controls }
  for (let i = 0; i < Math.round(seconds * hz); i++) race.step(1 / hz, input)
  return race.drivers[0]
}

test('grid aligns with the six starting boxes and a parked player stays put', () => {
  const race = createRace(circuit(), 1, 5, 0)
  assert.deepEqual(
    race.drivers.map(({ s, x }) => [s, x]),
    [
      [0, 0],
      [7, -3.5],
      [7, 3.5],
      [14, -3.5],
      [14, 3.5],
      [21, 0],
    ],
  )
  assert.equal(race.place, 6)
  assert.equal(drive(race, 1, { throttle: false }).s, 0)
  assert.ok(race.drivers.slice(1).every((car) => car.speed > 0))
})

test('throttle reaches cruising speed, coasting and braking never reverse', () => {
  const race = solo()
  const car = drive(race, 5)
  assert.ok(car.speed * 3.6 > 200 && car.speed * 3.6 < 230)
  drive(race, 1, { throttle: false })
  assert.ok(car.speed > 50 && car.speed < 55)
  drive(race, 2, { brake: true })
  assert.equal(car.speed, 0)
  const atRest = car.s
  drive(race, 1, { brake: true })
  assert.equal(car.s, atRest)
})

test('left and right steering mirror each other and braking cancels an unfinished drift', () => {
  const left = solo()
  const right = solo()
  for (const race of [left, right]) drive(race, 2)
  const a = drive(left, 0.36, { steer: -1, drift: true })
  const b = drive(right, 0.36, { steer: 1, drift: true })
  assert.ok(a.x < 0 && a.yaw < 0 && a.drift < -0.8)
  assert.equal(a.x, -b.x)
  assert.equal(a.yaw, -b.yaw)
  drive(right, 0.2, { brake: true })
  assert.equal(b.boost, 0)
})

test('short taps do not trigger a jet, sustained drifts charge and release a boost', () => {
  const race = solo(circuit(0.015))
  drive(race, 1, { steer: 0.64 })
  const car = drive(race, 0.15, { drift: true, steer: 0.64 })
  drive(race, 0.1, { steer: 0.64 })
  assert.equal(car.boost, 0)
  drive(race, 0.7, { drift: true, steer: 0.64 })
  assert.ok(car.drift > 0.9 && car.yaw > 0.4)
  assert.ok(race.charge > 0 && race.charge < 1)
  drive(race, 1.7, { drift: true, steer: 0.64 })
  assert.equal(race.bottles, 2)
  const before = car.speed
  drive(race, 0.4, { steer: 0.64 })
  assert.ok(car.speed > before && car.boost > 0.5)
  assert.match(race.flash, /小喷/)
  drive(race, 0.3, { nitro: true, steer: 0.64 })
  assert.equal(race.bottles, 1)
  assert.match(race.flash, /叠喷/)
})

test('nitro spends one bottle per press, ends on braking, and cannot go negative', () => {
  const race = solo()
  race.bottles = 2
  drive(race, 3)
  const car = drive(race, 3, { nitro: true })
  assert.ok(car.speed > 65)
  assert.equal(race.bottles, 1)
  drive(race, 0.1)
  drive(race, 0.3, { nitro: true })
  assert.equal(race.bottles, 0)
  assert.ok(car.boost > 0.9)
  drive(race, 0.3, { brake: true })
  assert.ok(car.boost < 0.01)
  drive(race, 0.4, { nitro: true })
  assert.equal(race.bottles, 0)
})

test('pads check the lane, fire once per pass and work again next lap', () => {
  const race = solo(
    circuit(0, [
      { s: 20, x: 0 },
      { s: 200, x: 5 },
    ]),
  )
  const car = race.drivers[0]
  car.speed = 30
  car.s = 17
  drive(race, 0.05)
  assert.equal(race.flash, '加速带')
  drive(race, 1.4)
  assert.ok(car.boost < 0.01 && race.flash === '')
  car.s = 198
  drive(race, 0.07)
  assert.equal(race.flash, '')
  car.s = 1650 + 17
  drive(race, 0.05)
  assert.equal(race.lap, 2)
  assert.equal(race.flash, '加速带')
})

test('barriers interrupt drifts, limit speed, and reset returns to the road without advancing', () => {
  const race = solo()
  const car = drive(race, 4)
  let impacts = 0
  for (let i = 0; i < 240; i++) {
    const hit = race.hit
    drive(race, 1 / 120, { drift: true, steer: 1 })
    if (race.hit > hit) impacts++
    assert.ok(Math.abs(car.x) + 1.9 * Math.abs(Math.sin(car.yaw)) < 9)
  }
  assert.equal(impacts, 1)
  assert.ok(car.speed < 45)
  assert.ok(Math.abs(car.drift) < 0.01)
  const distance = car.s
  drive(race, 1 / 120, { reset: true })
  assert.ok(Math.abs(car.x) < 0.01 && car.speed < 20)
  assert.ok(car.s >= distance && car.s < distance + 0.2)
  assert.equal(car.boost, 0)
})

test('an overtake near a barrier leaves both cars inside the track and gives contact feedback', () => {
  const race = createRace(circuit(), 1, 1, 0)
  const [a, b] = race.drivers
  Object.assign(a, { x: 8.8, s: 120, speed: 60 })
  Object.assign(b, { x: 8.5, s: 123, speed: 30 })
  drive(race, 0.1)
  assert.ok(race.hit > 0 && a.speed < 58)
  assert.ok(a.x <= 8.82 && b.x <= 8.82 && Math.abs(a.x - b.x) >= 2.14)
  assert.equal(race.place, 2)
  drive(race, 0.2)
  assert.equal(race.place, 1)
})

test('AI finish times distinguish difficulty, and standings hold after crossing', () => {
  const finishTimes = []
  for (const difficulty of [0, 1, 2]) {
    const race = createRace(circuit(), 1, 5, difficulty)
    const player = drive(race, 50, { throttle: false })
    const times = race.drivers.slice(1).map((c) => c.finish)
    assert.ok(times.every((t) => t > 0 && t < 50))
    finishTimes.push(Math.min(...times))
    drive(race, 40)
    assert.equal(player.finish, race.time)
    assert.equal(race.place, 6)
    assert.deepEqual(
      race.drivers.slice(1).map((c) => c.finish),
      times,
    )
  }
  assert.ok(finishTimes[0] > finishTimes[1] && finishTimes[1] > finishTimes[2])
})

test('finish is interpolated within the last frame, then the clock freezes', () => {
  const race = solo()
  const car = race.drivers[0]
  car.s = 3299.9
  car.speed = 61.5
  drive(race, 1)
  assert.ok(Math.abs(car.finish - 0.1 / 61.5) < 1e-8)
  assert.equal(race.time, car.finish)
  assert.equal(car.s, 3300)
  assert.equal(race.lap, 2)
  assert.equal(race.place, 1)
})

test('a photo finish uses crossing times rather than the final positions', () => {
  const race = createRace(circuit(), 1, 1, 0)
  const [player, rival] = race.drivers
  Object.assign(player, { s: 1649.75, speed: 60 })
  Object.assign(rival, { s: 1649.85, speed: 25 })
  drive(race, 1 / 120)
  assert.ok(player.finish > 0 && rival.finish > player.finish)
  assert.equal(race.place, 1)
})

test('unassisted and steered races both finish, steering wins time, frame rates converge', () => {
  const track = circuit(0.011)
  const passive = solo(track)
  const active = solo(track)
  const lowHz = solo(track)
  drive(passive, 120)
  drive(active, 120, { steer: 0.63 })
  drive(lowHz, 120, { steer: 0.63 }, 60)
  assert.ok(passive.drivers[0].finish && active.drivers[0].finish)
  assert.ok(active.time < passive.time - 5)
  assert.ok(Math.abs(active.time - lowHz.time) < 0.05)
})
