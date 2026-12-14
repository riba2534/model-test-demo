import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capture, replay } from '../src/replay.ts'
test('time trial replay interpolates metre positions and yaw across render frames', () => {
  const samples = []
  for (let i = 0; i <= 120; i++)
    capture(samples, { s: (50 * i) / 120, x: (2 * i) / 120, yaw: (-0.5 * i) / 120 }, i / 120)
  assert.equal(samples.length, 33)
  assert.deepEqual(replay(samples, 0.55), { s: 27.5, x: 1.1, yaw: -0.275 })
  assert.equal(replay(samples, 1.01), undefined)
  assert.equal(replay([], 0), undefined)
})
