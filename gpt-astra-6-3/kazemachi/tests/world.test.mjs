import { lot, sites, roads, centers } from '../src/world.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
test('landmarks fit within town and have distinct locations', () => {
  assert.equal(new Set(sites.map((p) => p.x + ',' + p.z)).size, 7)
  assert.ok(sites.every((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) < 63))
})
test('blocks line up with street grid', () => {
  assert.deepEqual(
    centers,
    roads.slice(1).map((x) => x - 15),
  )
  assert.equal(centers.flatMap((x) => centers.map((z) => lot(x, z))).filter((l) => l === 'homes').length, 13)
})
