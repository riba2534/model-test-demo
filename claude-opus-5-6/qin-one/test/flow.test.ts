import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Flow } from '../src/game/flow.ts'
import { wordCell, RAM_WORDS, WORD_CELLS, CPU } from '../src/world/board.ts'

test('内存各字的站位互不重叠，也不压到中军', () => {
  const seen = new Set<number>()
  for (let a = 0; a < RAM_WORDS; a++) {
    const { u, v } = wordCell(a)
    assert.ok(u + WORD_CELLS <= CPU.u || u >= CPU.u + CPU.w || v + WORD_CELLS <= CPU.v || v >= CPU.v + CPU.h)
    seen.add(u * 8192 + v)
  }
  assert.equal(seen.size, RAM_WORDS)
})

test('换章后旧脚本不再继续执行', async () => {
  const flow = new Flow(), old = flow.begin()
  let ran = false
  const p = old.wait(1).then(() => { ran = true }, () => {})
  flow.begin()
  for (let i = 0; i < 30; i++) flow.update(0.1)
  await p
  assert.equal(ran, false); assert.equal(old.dead, true)
})
