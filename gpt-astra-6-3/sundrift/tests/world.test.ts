import { test } from 'node:test'
import assert from 'node:assert/strict'
import { X, Z, BLOCK, START, onRoad, closest, rng } from '../src/world'
test('coast road spawn and crossings', () => {
  assert(onRoad(START))
  assert(!onRoad({ x: -34, z: 39 }))
  for (const grid of [X, Z]) for (let i = 1; i < grid.length; i++) assert.equal(grid[i] - grid[i - 1], BLOCK)
  assert.equal(closest(Z, START.z), 224)
  assert(!onRoad({ x: 20, z: 0 }))
  assert(!onRoad({ x: 0, z: 460 }))
})
test('repeatable city', () => {
  const a = rng(7),
    b = rng(7)
  for (let i = 0; i < 30; i++) assert.equal(a(), b())
})
