import { Collision, turn } from '../src/motion.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
test('actors cannot cross thin walls, can slide along them and fly above', () => {
  const map = new Collision(),
    p = { x: 0, z: 0 }
  map.add(1, 0, 0.05, 12, 3)
  map.move(p, 3, 1)
  assert.ok(p.x < 0.7 && Math.abs(p.z - 1) < 0.01)
  map.move(p, 3, 0, 4)
  assert.ok(p.x > 3)
})
test('landing finds walkable ground and preserves world bounds', () => {
  const map = new Collision()
  map.add(58, 0, 10, 10, 5)
  const p = map.nearest(58, 0)
  assert.ok(!map.hit(p.x, p.z))
  map.move(p, 20, 0, 9)
  assert.equal(p.x, 62.6)
})
test('shortest yaw when crossing 180 degrees', () => {
  assert.ok(Math.abs(turn(3, -3, 0.5) - Math.PI) < 0.001)
})
import { bearing, course, airCourse } from '../src/flight.ts'
import { Group, Vector3 } from 'three'
test('approaching a hoop is not enough to pass it', () => {
  const notices = []
  const play = airCourse(new Group(), (s) => notices.push(s))
  for (const z of [15, 10, 9, 8, 7.1]) play(0, new Vector3(0, 13.4, z), true, 0)
  assert.equal(notices.length, 0)
  play(0.5, new Vector3(0, 13.4, 6.9), true, 0)
  assert.equal(notices.length, 1)
})
test('ring directions are relative to the camera and stay inside the flight area', () => {
  assert.ok(course.every((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) <= 60))
  assert.equal(bearing({ x: 0, z: 24 }, course[0], 0), 0)
  assert.ok(Math.abs(bearing({ x: 0, z: 24 }, course[0], Math.PI / 2) + Math.PI / 2) < 0.001)
})
