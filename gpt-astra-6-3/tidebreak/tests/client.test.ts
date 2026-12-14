import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codeFor, Input } from '../src/controls.ts'
import { Sound } from '../src/audio.ts'
import { clock } from '../src/hud.ts'
import { defaultProfile, readProfile, record, saveProfile } from '../src/profile.ts'
import { createMatch } from '../src/sim.ts'

test('pointer lock and virtual keyboards can omit physical key codes', () => {
  assert.equal(codeFor({ code: '', key: 'w' }), 'KeyW')
  assert.equal(codeFor({ code: '', key: 'W' }), 'KeyW')
  assert.equal(codeFor({ code: 'KeyW', key: 'z' }), 'KeyW')
  assert.equal(codeFor({ code: '', key: '2' }), 'Digit2')
  assert.equal(codeFor({ code: '', key: ' ' }), 'Space')
  assert.equal(codeFor({ code: '', key: 'Tab' }), 'Tab')
})
test('clock rounds up without starting a new minute at the end', () => {
  assert.equal(clock(299.6), '05:00')
  assert.equal(clock(58.99), '00:59')
  assert.equal(clock(0.03), '00:01')
  assert.equal(clock(-0.01), '00:00')
})
test('only completed matches count and previous bests survive', () => {
  const m = createMatch(1),
    p = defaultProfile()
  m.player.kills = 13
  m.player.deaths = 6
  m.score = [40, 36]
  record(p, m, 5)
  assert.equal(p.matches, 0)
  m.over = true
  record(p, m, 5)
  m.player.kills = 6
  m.score = [32, 40]
  record(p, m, 2)
  assert.deepEqual([p.matches, p.wins, p.kills, p.deaths, p.best, p.streak], [2, 1, 19, 12, 13, 5])
})
test('input preferences survive reload, disabled storage and corrupt saves are safe', () => {
  let data = ''
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: () => data,
      setItem: (_: string, value: string) => {
        data = value
      },
    },
  })
  try {
    const p = defaultProfile()
    p.touch = true
    p.difficulty = 2
    p.sensitivity = 89
    assert.ok(saveProfile(p))
    assert.deepEqual(readProfile(false), p)
    data = '{"touch":1,"quality":99,"volume":-1,"wins":"bad","difficulty":9}'
    assert.deepEqual(readProfile(false), defaultProfile())
    data = 'broken'
    assert.deepEqual(readProfile(true), defaultProfile(true))
    Object.defineProperty(globalThis, 'localStorage', {
      get() {
        throw Error('restricted')
      },
    })
    assert.equal(saveProfile(p), false)
    assert.deepEqual(readProfile(true), defaultProfile(true))
  } finally {
    Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
test('respawning preserves held controls but discards stale view and single-frame actions', () => {
  const input = Object.assign(Object.create(Input.prototype), {
    keys: new Set(['KeyW']),
    stick: [0.5, 0],
    tap: true,
    data: { fire: true, aim: true, yaw: 3, pitch: 1, jump: true, reload: true, slot: 2 },
  })
  input.respawn()
  const frame = input.poll()
  assert.equal(frame.forward, 1)
  assert.equal(frame.right, 0.5)
  assert.ok(frame.fire && frame.aim)
  assert.equal(frame.yaw, 0)
  assert.equal(frame.pitch, 0)
  assert.ok(!frame.reload && !frame.jump && !input.tap && frame.slot === null)
})

test('muted or restricted sound devices do not block game start', () => {
  const p = defaultProfile()
  let calls = 0
  class Unavailable {
    constructor() {
      calls++
      throw new Error('no audio device')
    }
  }
  const view = { AudioContext: Unavailable }
  Object.defineProperty(globalThis, 'window', { value: view, configurable: true })
  Object.defineProperty(globalThis, 'AudioContext', { value: Unavailable, configurable: true })
  try {
    const audio = new Sound(p)
    p.muted = true
    audio.click()
    assert.equal(calls, 0)
    p.muted = false
    assert.doesNotThrow(() => audio.click())
    assert.equal(calls, 1)
    assert.doesNotThrow(() => audio.active(true))
  } finally {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'AudioContext')
  }
})
