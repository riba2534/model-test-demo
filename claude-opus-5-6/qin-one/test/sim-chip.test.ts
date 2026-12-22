import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLayout } from '../src/sim/chip.ts'
import { Block, Gate, Role, buildChip } from '../src/sim/index.ts'
import type { Chip } from '../src/sim/index.ts'
import { CPU_H, CPU_W } from '../src/world/board.ts'
import { random } from './sim-kit.ts'

const DX = [0, 1, 1, 1, 0, -1, -1, -1], DY = [1, 1, 0, -1, -1, -1, 0, 1]
const t0 = performance.now()
const chip = buildChip()
const buildMs = performance.now() - t0
const { map } = chip
const at = (x: number, y: number) => (y * CPU_W + x) * 4

test('布阵用时、规模与占用率', () => {
  assert.ok(buildMs < 2500, `buildChip 用了 ${buildMs.toFixed(0)} 毫秒`)
  assert.ok(chip.gateCount >= 5000 && chip.gateCount <= 9000, `门数 ${chip.gateCount}`)
  assert.ok(chip.netCount < 65535)
  let men = 0
  for (let o = 0; o < map.length; o += 4) if (map[o] !== 0) men++
  assert.equal(men, chip.soldiers)
  const share = men / (CPU_W * CPU_H)
  assert.ok(share > 0.35 && share < 0.65, `占用率 ${share.toFixed(3)}`)
})

test('同样的输入布出同样的阵', () => {
  const again = buildChip()
  for (const k of ['map', 'gateType', 'gateIn0', 'gateIn1', 'gateOut', 'gateX', 'gateY', 'gateInX', 'gateInY'] as const) assert.deepEqual(again[k], chip[k], k)
})

test('每道门的三名士兵各就其位，军团划分无误', () => {
  const count = new Array<number>(5).fill(0)
  for (let g = 0; g < chip.gateCount; g++) {
    const o = at(chip.gateX[g], chip.gateY[g]), block = chip.gateBlock[g]
    count[block]++
    assert.equal(map[o] - 1, chip.gateOut[g])
    assert.equal(map[o + 2] & 15, Role.OUT)
    assert.equal(map[o + 2] >> 8, block)
    assert.equal(map[o + 3] - 1, g)
    const two = chip.gateIn1[g] !== 0xffff
    assert.equal(two, chip.gateType[g] !== Gate.NOT && chip.gateType[g] !== Gate.BUF)
    for (let k = 0; k < (two ? 2 : 1); k++) {
      const i = at(chip.gateInX[g * 2 + k], chip.gateInY[g * 2 + k])
      assert.equal(map[i] - 1, k ? chip.gateIn1[g] : chip.gateIn0[g])
      assert.equal(map[i + 2] & 15, Role.IN)
      assert.equal(map[i + 3] - 1, g)
    }
    const b = chip.blocks[block]
    assert.ok(chip.gateX[g] >= b.x && chip.gateX[g] < b.x + b.w && chip.gateY[g] >= b.y && chip.gateY[g] < b.y + b.h)
  }
  assert.deepEqual(chip.blocks.map((b) => b.gates), count)
  assert.deepEqual(chip.blocks.map((b) => b.id), Object.values(Block))
  assert.equal(chip.blocks.reduce((a, b) => a + b.soldiers, 0), chip.soldiers)
})

/** 沿士兵面朝的方向逐个往回走，直到信号源头 */
function trace(c: Chip, sources: { has(n: number): boolean }, net: number, x: number, y: number): string | null {
  for (let guard = 0; guard < 5000; guard++) {
    const o = at(x, y), role = c.map[o + 2] & 15, f = (c.map[o + 2] >> 4) & 7, d = c.map[o + 1]
    if (c.map[o] !== net + 1) return `走到了别的信号 ${x},${y}`
    if (role === Role.OUT) return c.gateOut[c.map[o + 3] - 1] === net ? null : '源头的门不对'
    if (d === 0) return sources.has(net) ? null : `断在 ${x},${y}`
    let nx = x + DX[f], ny = y + DY[f]
    // 十字交叉处允许越过一人，看他身后的同袍
    if (c.map[at(nx, ny)] !== net + 1) { if (c.map[at(nx, ny)] === 0) return `空档 ${x},${y}`; nx += DX[f]; ny += DY[f] }
    if (c.map[at(nx, ny)] !== net + 1 || c.map[at(nx, ny) + 1] !== d - 1) return `接不上 ${x},${y}`
    x = nx; y = ny
  }
  return '绕圈'
}

test('随机抽门，沿队列走回源头，每步距离恰好减一', () => {
  const { L } = buildLayout(), rnd = random(20240)
  for (let i = 0; i < 4000; i++) {
    const g = rnd(chip.gateCount), k = chip.gateIn1[g] !== 0xffff ? rnd(2) : 0, net = k ? chip.gateIn1[g] : chip.gateIn0[g]
    assert.equal(trace(chip, L.sources, net, chip.gateInX[g * 2 + k], chip.gateInY[g * 2 + k]), null, `门 ${g} 入 ${k}`)
  }
})

test('没有悬空的输入，也没有两道普通门抢同一个信号', () => {
  const { L } = buildLayout(), driven = new Set<number>()
  for (let g = 0; g < chip.gateCount; g++) {
    if (chip.gateType[g] !== Gate.TRI) assert.ok(!driven.has(chip.gateOut[g]), `信号 ${chip.gateOut[g]} 有两个源头`)
    driven.add(chip.gateOut[g])
  }
  for (let g = 0; g < chip.gateCount; g++) for (const n of [chip.gateIn0[g], chip.gateIn1[g]]) if (n !== 0xffff) assert.ok(driven.has(n) || L.sources.has(n), `门 ${g} 的入没有来源`)
})

test('讲解用的信号组齐全', () => {
  for (const k of ['alu.a', 'alu.b', 'alu.sum', 'alu.out', 'ir', 'pc', 'mdr', 'res', ...Array.from({ length: 7 }, (_, i) => `reg[${i + 1}]`)]) assert.ok(chip.buses[k]?.length >= 16, k)
  assert.equal(chip.buses.flags.length, 3)
})

test('Worker 把结果连同缓冲一并移交', async () => {
  const scope = globalThis as unknown as { postMessage: unknown; onmessage: (() => void) | null }
  let got: Chip | null = null
  scope.postMessage = (m: Chip, transfer: ArrayBuffer[]) => { got = structuredClone(m, { transfer }) }
  await import('../src/sim/chip.worker.ts')
  scope.onmessage!()
  assert.deepEqual(got!.map, chip.map)
  assert.deepEqual(got!.buses, chip.buses)
  scope.onmessage = null
})
