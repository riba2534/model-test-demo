import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tracks } from '../src/track.ts'
for (const t of tracks)
  test(t.theme + ' is a smooth closed road in metres', () => {
    assert(t.at(0).point.distanceTo(t.at(t.length).point) < 0.001)
    assert(t.at(-1).point.distanceTo(t.at(t.length - 1).point) < 0.001)
    for (let d = 0; d < t.length; d += 3) {
      const { point, forward, right, up, curvature } = t.at(d)
      assert(Math.abs(point.distanceTo(t.at(d + 3).point) - 3) < 0.02)
      assert(Math.abs(curvature) < 0.045)
      assert(up.y > 0.96 && Math.abs(forward.dot(right)) < 1e-6)
      assert(point.y > 5)
    }
  })
