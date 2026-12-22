import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sluiceOrder } from '../src/game/story.ts'
import { Flow } from '../src/game/flow.ts'
import { BOARD_M, wordCell, RAM_WORDS, WORD_CELLS, CPU } from '../src/world/board.ts'
import { HALF, riverX, SLUICE_Z } from '../src/world/river.ts'

test('开闸次序取输出的最后五个数，并换算成从零起的闸号', () => {
  assert.deepEqual(sluiceOrder([812, 640, 3, 1, 4, 2, 5]), [2, 0, 3, 1, 4])
})

test('次序残缺、重复或越界时报错，不拿错误的次序往下走', () => {
  for (const bad of [[], [1, 2, 3, 4], [1, 2, 3, 4, 4], [0, 1, 2, 3, 4], [2, 3, 4, 5, 6]]) assert.throws(() => sluiceOrder(bad))
})

test('河道与泄洪方向都避开方阵', () => {
  for (let z = 500; z >= -6500; z -= 50) assert.ok(riverX(z) + HALF + 52 < -BOARD_M / 2, `z=${z} 处河堤压到方阵`)
  assert.equal(SLUICE_Z.length, 5)
})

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
