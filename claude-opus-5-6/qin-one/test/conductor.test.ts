import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Conductor, OVERTURE } from '../src/game/conductor.ts'
import { buildChip, createMachine } from '../src/sim/index.ts'
import { edict } from './sim-kit.ts'

const machine = createMachine(buildChip())
const uniform = () => ({ value: { set() {} } as never })
/** 只留节拍逻辑：方阵、骑兵、声音都换成空壳 */
function conduct(overture: readonly number[]) {
  const f = { uniforms: { fStep: uniform(), fTraceStep: uniform(), fClock: uniform(), fDisk: uniform() }, setNets() {}, setNet() {}, setWord() {}, setAllWords() {}, setBus() {} }
  const c = new Conductor(machine, f as never, { flow: 0, clear() {}, dispatch() {} } as never, { beat() {} } as never)
  c.overture = overture; c.start(edict('算 365×24')); c.rushSeconds = 8
  let rushAt = 0
  for (let i = 0; i < 60 * 90 && c.state === 'running'; i++) { c.update(1 / 60); if (c.rushing && !rushAt) rushAt = c.clock }
  return { c, rushAt }
}

test('演示用的开场点了就算：一秒内进入成批执行', () => {
  const { c, rushAt } = conduct(OVERTURE.none)
  assert.equal(c.state, 'done'); assert.equal(c.shown, 0); assert.ok(rushAt < 1, `第 ${rushAt} 秒才开始`)
  assert.match(c.job!.readout(machine.output), /8760/)
})

test('短开场与细讲各按自己的节奏逐条演示，结果一致', () => {
  for (const [name, list] of Object.entries(OVERTURE)) {
    const { c, rushAt } = conduct(list), total = list.reduce((a, b) => a + b, 0)
    assert.equal(c.state, 'done', name); assert.equal(c.shown, list.length, name)
    assert.ok(Math.abs(rushAt - 0.9 - total) < 0.5, `${name} 第 ${rushAt} 秒进入成批执行，应在 ${total + 0.9} 秒前后`)
    assert.match(c.job!.readout(machine.output), /8760/, name)
  }
})
