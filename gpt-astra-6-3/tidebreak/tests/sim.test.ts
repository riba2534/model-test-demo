import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/sim.ts'
import { boxes } from '../src/layout.ts'
import { GEAR, eye, DURATION, LIMIT, RESPAWN, HALF_X, HALF_Z } from '../src/contract.ts'
import type { Controls, Match } from '../src/contract.ts'

const idle: Controls = {
  forward: 0,
  right: 0,
  yaw: 0,
  pitch: 0,
  fire: false,
  aim: false,
  jump: false,
  crouch: false,
  reload: false,
  slot: null,
}
function frames(m: Match, n: number, c: Partial<Controls> = {}) {
  return Array.from({ length: n }, () => m.step(1 / 60, { ...idle, ...c })).flat()
}
function isolated() {
  const m = createMatch(1)
  for (const a of m.actors.slice(1)) {
    a.hp = 0
    a.respawn = 1000
  }
  return m
}

test('forward, strafe and jump obey deck limits and allow low cover', () => {
  const m = isolated(),
    a = m.player
  assert.equal(a.id, 0)
  assert.equal(m.time, DURATION)
  frames(m, 170, { forward: 1 })
  assert.ok(Math.abs(a.z - 10.845) < 0.001)
  frames(m, 21, { jump: true, forward: 1 })
  assert.ok(a.y > 1.14 && a.z < 10.8)
  frames(m, 50)
  assert.equal(a.y, 1.14)
  frames(m, 220, { forward: -1 })
  assert.equal(a.y, 0)
  assert.equal(a.z, HALF_Z - 0.32)
  frames(m, 200, { right: 1 })
  assert.equal(a.x, HALF_X - 0.32)
  frames(m, 1, { crouch: true })
  assert.equal(a.crouch, true)
})

test('solid container blocks movement and shots, even on parallel axes', () => {
  const m = isolated()
  m.player.x = -3
  Object.assign(m.actors[4], { hp: 100, x: -3, z: 14, shield: 0 })
  const [e] = frames(m, 1, { fire: true })
  assert.ok(e.type === 'shot' && e.hit === null && Math.abs(e.to.z - 19.15) < 0.001)
  frames(m, 120, { forward: 1, jump: true })
  assert.ok(Math.abs(m.player.z - 19.47) < 0.001)
})

test('unprotected nearest opponent receives the shot, death and respawn happen once', () => {
  const m = isolated()
  const enemy = m.actors[4]
  for (const i of [1, 4, 5]) {
    Object.assign(m.actors[i], { hp: 100, x: m.player.x, z: 21 - i, shield: 0 })
  }
  const events = frames(m, 1, { fire: true })
  const [shot, kill] = events
  assert.ok(shot.type === 'shot' && shot.hit === 4 && shot.head && shot.damage === 100)
  assert.ok(kill.type === 'kill' && kill.victim === 4)
  assert.equal(m.player.shield, 0)
  assert.equal(m.player.kills, 1)
  assert.equal(m.player.streak, 1)
  assert.equal(enemy.hp, 0)
  assert.equal(enemy.deaths, 1)
  assert.deepEqual(m.score, [1, 0])
  m.actors[5].hp = 0
  m.actors[5].respawn = 500
  const log = frames(m, RESPAWN * 60 + 2)
  assert.equal(log.filter((e) => e.type === 'respawn' && e.id === 4).length, 1)
  assert.ok(enemy.hp > 0 && enemy.shield > 0 && enemy.streak === 0)
})

test('shield and center-mass damage', () => {
  const m = isolated()
  const enemy = m.actors[4]
  Object.assign(enemy, { hp: 100, x: m.player.x, z: 20, shield: 1 })
  frames(m, 1, { fire: true })
  assert.equal(enemy.hp, 100)
  const n = isolated()
  Object.assign(n.actors[4], { hp: 100, x: n.player.x, z: 20, shield: 0 })
  const [e] = frames(n, 1, { fire: true, pitch: -0.13 })
  assert.ok(e.type === 'shot' && !e.head && e.damage === 30)
  assert.equal(n.actors[4].hp, 70)
})

test('reload transfer, interruption, switching and automatic reload', () => {
  const m = isolated()
  frames(m, 30, { fire: true })
  assert.equal(m.ammo[0], 25)
  frames(m, 1, { reload: true })
  assert.ok(m.reload > 1)
  frames(m, 1, { slot: 1 })
  assert.equal(m.reload, 0)
  assert.equal(m.player.slot, 1)
  assert.equal(m.ammo[0], 25)
  frames(m, 35, { fire: true })
  assert.equal(m.ammo[1], 5)
  frames(m, 1, { slot: 0, reload: true })
  frames(m, 110)
  assert.equal(m.ammo[0], GEAR[0].mag)
  assert.equal(m.reserve[0], GEAR[0].reserve - 5)
  frames(m, 1, { slot: 2 })
  frames(m, 150, { fire: true })
  assert.equal(m.ammo[2], 0)
  assert.ok(m.reload > 0)
  frames(m, 80)
  assert.equal(m.ammo[2], GEAR[2].mag)
})

test('time and score each end the game and freeze subsequent input', () => {
  const m = isolated()
  m.time = 0.01
  frames(m, 1)
  assert.equal(m.over, true)
  assert.equal(m.time, 0)
  const n = isolated()
  n.score[0] = LIMIT - 1
  Object.assign(n.actors[4], { hp: 100, x: n.player.x, z: 20, shield: 0 })
  frames(n, 1, { fire: true })
  assert.equal(n.over, true)
  const now = n.time
  assert.deepEqual(frames(n, 100, { fire: true }), [])
  assert.equal(n.time, now)
})

test('all bot difficulties finish a seeded match with fair scoring and collision bounds', (t) => {
  let seed = 31415
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  for (const d of [0, 1, 2] as const) {
    const m = createMatch(d)
    const player = m.player
    let kills = 0
    for (let i = 0; !m.over && i < 60 * DURATION + 1; i++) {
      const log = m.step(1 / 60, idle)
      for (const e of log) {
        if (e.type === 'kill') {
          kills++
          assert.notEqual(m.actors[e.id].team, m.actors[e.victim].team)
        }
      }
      if (i % 30 !== 0) continue
      for (const a of m.actors) {
        assert.ok(Math.abs(a.x) < HALF_X && Math.abs(a.z) < HALF_Z)
        assert.ok(
          !boxes.some(
            (b) =>
              a.y < b.y + b.h && Math.abs(a.x - b.x) < b.w / 2 + 0.31999 && Math.abs(a.z - b.z) < b.d / 2 + 0.31999,
          ),
        )
      }
    }
    assert.equal(m.player, player)
    assert.ok(m.over && m.time > 0)
    assert.equal(Math.max(...m.score), LIMIT)
    assert.ok(Math.min(...m.score) > 5)
    assert.equal(m.score[0] + m.score[1], kills)
    assert.equal(
      m.actors.reduce((s, a) => s + a.deaths, 0),
      kills,
    )
    assert.equal(
      m.actors.reduce((s, a) => s + a.kills, 0),
      kills,
    )
    t.diagnostic(`difficulty ${d}, score ${m.score.join('-')}, ${Math.round(DURATION - m.time)} s`)
  }
})
test('same-step trades preserve the streak at the moment of elimination', () => {
  const random = Math.random
  try {
    Math.random = () => 0.5
    const m = isolated()
    Object.assign(m.player, { hp: 1, shield: 0, streak: 4 })
    Object.assign(m.actors[5], { hp: 100, x: 1.3, z: 20, shield: 0 })
    frames(m, 25)
    Object.assign(m.actors[4], { hp: 100, x: 1.3, z: 18, shield: 0 })
    const log = frames(m, 1, { fire: true }).filter((e) => e.type === 'kill')
    assert.deepEqual(
      log.map((e) => e.victim),
      [4, 0],
    )
    assert.equal(m.player.streak, 0)
    assert.equal(log[0].streak, 5)
  } finally {
    Math.random = random
  }
})

test('crouch transitions keep the shot origin at the interpolated eye position', () => {
  const m = isolated()
  const [shot] = frames(m, 1, { fire: true, crouch: true })
  assert.ok(shot.type === 'shot' && shot.from.y > 1.04 && shot.from.y < 1.58)
  assert.equal(eye(m.player), shot.from.y)
  frames(m, 60, { crouch: true })
  assert.ok(Math.abs(eye(m.player) - 1.04) < 0.001)
})
