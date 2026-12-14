import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Color, InstancedMesh, Matrix4, Scene } from 'three'
import { Game, type Ride } from '../src/game'
import { coastLayout, signalLights } from '../src/coast'
import { advanceTraffic, lightAt, trafficActive } from '../src/traffic'
import { onRoad } from '../src/world'

const npc = (x: number, z: number, yaw = 0): Ride => ({
  x,
  z,
  yaw,
  speed: 13,
  cruise: 13,
  type: 'sedan',
  hero: false,
  traffic: true,
  color: 0,
})
const away = { x: -300, z: -330 }
function run(cars: Ride[], t: number, seconds: number, player = away) {
  for (let i = 0; i < seconds * 30; i++) advanceTraffic(cars, player, t + i / 30, 1 / 30)
}

test('the actual signal lens follows the approaching traffic phase', () => {
  const scene = new Scene()
  const lamps = coastLayout().placements.filter(
    (p) => p.prop === 'avenue' && p.yaw === 0 && Math.abs(p.z - 112) < 10
  )
  assert.equal(lamps.length, 1)
  const update = signalLights(scene, lamps)
  const mesh = scene.children[0] as InstancedMesh
  assert.equal(mesh.count, 2)
  const matrix = new Matrix4(),
    color = new Color()
  for (const [time, tint, row] of [
    [1, 0x08ff95, 2],
    [11, 0xffb800, 1],
    [12.5, 0xff310a, 0],
    [26, 0x08ff95, 2],
  ]) {
    update(time)
    for (let i = 0; i < 2; i++) {
      mesh.getMatrixAt(i, matrix)
      mesh.getColorAt(i, color)
      assert.equal(color.getHex(), tint)
      assert(Math.abs(matrix.elements[13] - (0.12 + 6.24 - row * 0.34)) < 0.001)
    }
    assert.equal(trafficActive(0, 112, time), row === 2)
  }
  for (let t = 0; t < 26; t += 0.1) {
    assert(!(trafficActive(0, 112, t) && lightAt(0, 112, t, false) === 'green'))
  }
})

test('cars queue before the zebra crossing, clear it on green and keep a gap', () => {
  const front = npc(2, 147),
    back = npc(2, 160)
  run([front, back], 13, 10)
  assert(Math.abs(front.z - 126.45) < 0.01)
  assert.equal(front.speed, 0)
  assert.equal(back.speed, 0)
  assert(back.z - front.z >= 5.7)
  run([front, back], 23, 8)
  assert(front.z < 104)
  assert(back.z - front.z >= 5.7)
})

test('a car yields to the player and to a parked vehicle without moving either', () => {
  const player = { x: 2, z: 165 }
  const car = npc(2, 190)
  const parked = { ...npc(2, 150), speed: 0, traffic: false }
  run([parked, car], 0, 7, player)
  assert(car.z >= 170.34 && car.z < 171)
  assert.equal(player.z, 165)
  run([parked, car], 7, 7)
  assert(car.z >= 155.34 && car.z < 156)
  assert.equal(parked.z, 150)
})

test('a captured NPC stops following its previous route', () => {
  const car = npc(-2, 64, Math.PI)
  run([car], 0, 2)
  car.traffic = false
  const state = { ...car }
  run([car], 2, 8, car)
  assert.deepEqual(car, state)
})

// Separating-axis test for two 4.6 × 2 metre vehicle footprints.
function overlap(a: Ride, b: Ride) {
  const dx = a.x - b.x,
    dz = a.z - b.z
  const c = Math.abs(Math.cos(a.yaw - b.yaw)),
    s = Math.abs(Math.sin(a.yaw - b.yaw))
  for (const p of [a, b]) {
    const sn = Math.sin(p.yaw),
      cs = Math.cos(p.yaw)
    if (Math.abs(dx * sn + dz * cs) > 2.3 * (1 + c) + s) return false
    if (Math.abs(dx * cs - dz * sn) > 1 + c + 2.3 * s) return false
  }
  return true
}

test('city traffic turns continuously, stays on the road, and never interpenetrates', () => {
  const game = new Game(),
    cars = game.cars.filter((c) => c.traffic)
  const distances = new Float64Array(cars.length)
  const dt = 0.1
  for (let step = 1; step <= 1800; step++) {
    const previous = cars.map((c) => [c.x, c.z])
    advanceTraffic(game.cars, game.player, step * dt, dt)
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i]
      assert(onRoad(car))
      const travel = Math.hypot(car.x - previous[i][0], car.z - previous[i][1])
      assert(travel <= car.cruise * dt + 0.001)
      distances[i] += travel
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j]
        if (Math.abs(car.x - b.x) < 6 && Math.abs(car.z - b.z) < 6) assert(!overlap(car, b))
      }
    }
  }
  assert(Math.min(...distances) > 700)
})
