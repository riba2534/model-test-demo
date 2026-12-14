import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tracks } from '../src/track.ts'
import { createRace } from '../src/race.ts'

for (const track of tracks) {
  for (const rivals of [0, 5])
    test(track.theme + ' completes two laps with ' + rivals + ' rivals', () => {
      const sim = createRace(track, 2, rivals, 1)
      const car = sim.drivers[0]
      const keys = { throttle: true, steer: 0, brake: false, nitro: false, drift: false, reset: false }
      let last = 0,
        lap = 1
      for (let tick = 0; tick < 120 * 160 && !car.finish; tick++) {
        if (tick % 6 === 0) {
          const k = track.at(car.s + 9).curvature
          keys.steer = Math.abs(k) > 0.009 ? Math.sign(k) : 0
          keys.drift = keys.steer !== 0
          keys.nitro = tick % 720 === 0
        }
        sim.step(1 / 120, keys)
        assert(car.s >= last && Math.abs(car.x) < track.halfWidth)
        assert(sim.place > 0 && sim.place <= rivals + 1)
        assert(sim.lap >= lap && sim.lap <= 2)
        last = car.s
        lap = sim.lap
      }
      assert(car.finish > 0)
      assert.equal(car.s, 2 * track.length)
      assert.equal(lap, 2)
      const finish = sim.time
      sim.step(1 / 120, keys)
      assert.equal(sim.time, finish)
    })
}
