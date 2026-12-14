import { test } from 'node:test'
import assert from 'node:assert/strict'
test('another tab cannot reset scores by changing settings or finishing slower', async () => {
  const values = new Map()
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.window = new EventTarget()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key) => values.get(key),
      setItem: (key, value) => values.set(key, value),
    },
    configurable: true,
  })
  const a = await import('../src/data.ts?a')
  const b = await import('../src/data.ts?b')
  assert(a.finishRace(58.03, true).record)
  b.prefs.muted = true
  b.save()
  assert.equal(b.finishRace(59, false).record, false)
  const c = await import('../src/data.ts?c')
  assert.equal(c.prefs.runs, 2)
  assert.equal(c.prefs.wins, 1)
  assert.equal(c.prefs.records['0-0'], 58.03)
  assert(c.prefs.muted)
})
