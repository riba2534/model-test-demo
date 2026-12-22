import assert from 'node:assert/strict'
import { test } from 'node:test'
import { OP_COST } from '../src/sim/calibration.ts'
import { Op, encode } from '../src/sim/isa.ts'
import { FB_ADDR, FB_WORDS, IO_DISK, Phase, buildChip, createMachine } from '../src/sim/index.ts'
import type { Machine } from '../src/sim/index.ts'
import { edict, finish, random, rawJob, word } from './sim-kit.ts'

const chip = buildChip()

/** 切回门级后，从信号上读出全部体系结构状态 */
const state = (m: Machine): number[] => {
  m.syncGates()
  const out = [word(m, 'pc'), word(m, 'sp')]
  for (let r = 1; r < 8; r++) out.push(word(m, `reg[${r}]`))
  for (let i = 0; i < 16; i++) out.push(word(m, `stack[${i}]`))
  return out
}

test('随机程序：快速执行与门级执行逐条一致，覆盖全部军令', () => {
  const rnd = random(777), ops = Object.values(Op) as Op[], seen = new Set<number>()
  const any = () => {
    let op = ops[rnd(ops.length)]
    if (op <= 3 && rnd(5)) op = (8 + rnd(8)) as Op
    const mem = op === Op.LD || op === Op.ST
    return encode(op, rnd(8), rnd(8), rnd(8), rnd(3) ? rnd(65536) : rnd(40), op >= 24 ? false : mem ? rnd(4) > 0 : rnd(2) === 1)
  }
  const fast = createMachine(chip), slow = createMachine(chip)
  let steps = 0
  for (let round = 0; round < 60; round++) {
    const ram = Uint32Array.from({ length: 65536 }, any)
    // 开头先把七个寄存器装上随机数
    for (let r = 1; r < 8; r++) ram[r - 1] = encode(Op.LD, r, 0, 0, 0x4000 + r, true)
    for (let r = 1; r < 8; r++) ram[0x4000 + r] = ((rnd(65536) << 16) | rnd(65536)) >>> 0
    const job = rawJob([{ addr: 0, data: ram }])
    fast.load(job); slow.load(job)
    for (let i = 0; i < 90 && !fast.halted; i++) {
      const info = fast.peek()
      seen.add(info.word >>> 26)
      fast.run(1)
      const beats = slow.stepGates()
      steps++
      assert.equal(beats.length, 6)
      if (fast.halted !== slow.halted || fast.fault !== slow.fault) assert.fail(`${info.text}：${fast.fault} / ${slow.fault}`)
      if (i % 9 === 8 || fast.halted) assert.deepEqual(state(slow), state(fast), info.text)
    }
    assert.deepEqual(slow.ram, fast.ram)
    assert.deepEqual(slow.output, fast.output)
  }
  for (const [name, op] of Object.entries(Op)) assert.ok(seen.has(op), `没有测到 ${name}`)
  assert.ok(steps > 1000)
})

test('真实诏令：随机穿插 run、stepGates、syncGates，结果不变', () => {
  const job = edict('算 (365-24)×12+2^10÷8'), whole = createMachine(chip), mixed = createMachine(chip), rnd = random(5)
  finish(whole, job)
  mixed.load(job)
  while (!mixed.halted) {
    const k = rnd(3)
    if (k === 0) mixed.run(1 + rnd(200))
    else if (k === 1) for (let i = rnd(12); i >= 0 && !mixed.halted; i--) mixed.stepGates()
    else mixed.syncGates()
  }
  assert.equal(job.readout(mixed.output), '(365 - 24) × 12 + 2^10 ÷ 8 = 4220')
  assert.deepEqual(mixed.output, whole.output)
  assert.deepEqual(mixed.ram, whole.ram)
  assert.equal(mixed.stats.instructions, whole.stats.instructions)
  assert.equal(mixed.stats.trips, whole.stats.trips)
  assert.ok(Math.abs(mixed.stats.meters - whole.stats.meters) < 1)
})

test('六个节拍：翻转按时间排序，与信号终值相符，总线传令正确', () => {
  const m = createMachine(chip), ram = new Uint32Array(8)
  ram[0] = encode(Op.LD, 1, 0, 0, 6, true)
  ram[1] = encode(Op.ST, 0, 0, 1, 7, true)
  ram[2] = encode(Op.ST, 0, 0, 1, IO_DISK, true)
  ram[3] = encode(Op.HALT, 0, 0, 0, 0, false)
  ram[6] = 0xdeadbeef
  m.load(rawJob([{ addr: 0, data: ram }]))
  const buses: string[] = []
  while (!m.halted) {
    const value = Uint8Array.from(m.syncGates())
    for (const b of m.stepGates()) {
      for (let i = 0; i < b.net.length; i++) {
        if (i > 0) assert.ok(b.t[i] >= b.t[i - 1])
        assert.notEqual(value[b.net[i]], b.value[i])
        value[b.net[i]] = b.value[i]
        assert.ok(b.t[i] <= b.settle)
      }
      if (b.bus) buses.push(`${b.phase}:${b.bus.kind}:${b.bus.addr.toString(16)}:${b.bus.data.toString(16)}`)
    }
    assert.deepEqual(value, Uint8Array.from(m.netValue))
  }
  assert.deepEqual(buses.filter((b) => !b.includes('fetch')), [`${Phase.MEMORY}:load:6:deadbeef`, `${Phase.MEMORY}:store:7:deadbeef`, `${Phase.MEMORY}:disk:ff00:deadbeef`])
  assert.equal(buses.filter((b) => b.startsWith(`${Phase.FETCH}:fetch`)).length, 4)
  assert.deepEqual(m.output, [0xdeadbeef])
  assert.equal(m.ram[7], 0xdeadbeef)
})

test('举错旗的士兵真能让机器出事，换下来又恢复正常', () => {
  const m = createMachine(chip), job = edict('自检')
  // 依次为：转移令、令址次位、堆栈层数末位（报错停机），令址末位、加法器末位（原地打转）
  const cases = [['ctl.taken', 0, 1, 40], ['pc', 1, 1, 400], ['sp', 0, 1, 600], ['pc', 0, 0, 60], ['alu.sum', 0, 0, 600]] as const
  cases.forEach(([bus, bit, value, within], i) => {
    m.setStuck(null)
    m.load(job)
    m.setStuck(chip.buses[bus][bit], value)
    const trail: number[] = []
    while (!m.halted && trail.length < within) { trail.push(m.peek().pc); m.run(1) }
    if (i < 3) assert.ok(m.fault, `${bus}：应当报错停机`)
    else assert.ok(!m.halted && new Set(trail.slice(-30)).size <= 4, `${bus}：应当原地打转`)
  })
  m.setStuck(null)
  finish(m, job)
  assert.equal(m.fault, null)
  assert.match(job.readout(m.output), /自检完成/)
})

test('一面错旗会改变算出的结果', () => {
  const m = createMachine(chip), ram = new Uint32Array([encode(Op.ADD, 1, 0, 0, 40, true), encode(Op.ADD, 2, 1, 0, 2, true), encode(Op.HALT, 0, 0, 0, 0, false)])
  const go = () => { while (!m.halted) m.run(10); m.syncGates(); return word(m, 'reg[2]') }
  m.load(rawJob([{ addr: 0, data: ram }]))
  assert.equal(go(), 42)
  m.load(rawJob([{ addr: 0, data: ram }]))
  m.setStuck(chip.buses['reg[1]'][2], 1)
  assert.equal(go(), 46)
})

test('脏地址去重，过多时报 all', () => {
  const m = createMachine(chip)
  assert.equal(m.takeDirty(), 'all')
  const loop = [encode(Op.ST, 0, 0, 1, 0x100, true), encode(Op.ADD, 1, 1, 0, 1, true), encode(Op.JMP, 0, 0, 0, 0, false)]
  m.load(rawJob([{ addr: 0, data: Uint32Array.from(loop) }]))
  assert.equal(m.takeDirty(), 'all')
  m.run(300)
  assert.deepEqual(m.takeDirty(), [0x100])
  assert.deepEqual(m.takeDirty(), [])
})

test('断点提前返回', () => {
  const m = createMachine(chip)
  m.load(rawJob([{ addr: 0, data: Uint32Array.from([encode(Op.ADD, 1, 0, 0, 1, true), encode(Op.BRK, 0, 0, 0, 0, false), encode(Op.HALT, 0, 0, 0, 0, false)]) }]))
  assert.equal(m.run(100), 2)
  assert.equal(m.halted, false)
  assert.equal(m.run(100), 1)
  assert.ok(m.halted)
})

test('快速执行推算的旗语、翻转与耗时，和门级实测相差不到一成', () => {
  const a = createMachine(chip), b = createMachine(chip), job = edict('推演三日'), rnd = random(31)
  a.load(job); b.load(job)
  const sum = { flips: [0, 0], flags: [0, 0], humanSeconds: [0, 0], meters: [0, 0] }
  for (let i = 0; i < 700; i++) {
    const skip = rnd(9000)
    a.run(skip); b.run(skip)
    const p = { ...a.stats }, q = { ...b.stats }
    a.run(1); b.stepGates()
    for (const k of Object.keys(sum) as (keyof typeof sum)[]) { sum[k][0] += a.stats[k] - p[k]; sum[k][1] += b.stats[k] - q[k] }
  }
  for (const [k, [x, y]] of Object.entries(sum)) assert.ok(Math.abs(x / y - 1) < (k === 'meters' ? 1e-9 : 0.1), `${k}：${x} 与 ${y}`)
  for (const op of Object.values(Op)) assert.ok(op in OP_COST)
})

test('速度：快速执行每秒五千万条以上，门级单条平均三毫秒以内', () => {
  const m = createMachine(chip), job = edict('曼德博')
  finish(m, job)
  m.load(job)
  let best = 0
  while (!m.halted) { const t = performance.now(), n = m.run(2_000_000); if (n === 2_000_000) best = Math.max(best, n / (performance.now() - t) / 1000) }
  assert.ok(best > 50, `每秒 ${best.toFixed(0)} 百万条`)
  m.load(job)
  for (let i = 0; i < 200; i++) m.stepGates()
  const t = performance.now()
  for (let i = 0; i < 400; i++) m.stepGates()
  assert.ok((performance.now() - t) / 400 < 3)
})

test('显存与外存的行程按真实路程计', () => {
  const m = createMachine(chip), metres = (addr: number) => {
    m.load(rawJob([{ addr: 0, data: Uint32Array.from([encode(Op.ST, 0, 0, 0, addr, true)]) }]))
    m.run(1)
    return m.stats.meters
  }
  const base = metres(0x4000), near = metres(FB_ADDR + FB_WORDS / 2 + 16), far = metres(0xe000)
  assert.ok(near < base && base < 2 * 6000 * 2 && far > near)
})
