import test from 'node:test'
import assert from 'node:assert/strict'
import { tourFrame, duration } from '../src/tour.ts'
import { compose } from '../src/score.ts'
test('seven camera moves stay finite throughout the score', () => {
  const shots = new Set()
  for (let i = 0; i < duration * 24; i++) {
    const f = tourFrame(i / 24)
    shots.add(f.shot)
    assert.ok(f.dusk >= 0 && f.dusk <= 1)
    assert.ok(
      [...Object.values(f.eye), ...Object.values(f.actor), ...Object.values(f.focus)].every(Number.isFinite),
    )
  }
  assert.equal(shots.size, 7)
})
test('soundtrack fits the tour and is free of clipping', () => {
  const a = compose()
  assert.equal(a.length, 24000 * duration)
  const peak = a.reduce((acc, x) => Math.max(acc, Math.abs(x)), 0)
  assert.ok(peak > 0.2 && peak < 1)
})
