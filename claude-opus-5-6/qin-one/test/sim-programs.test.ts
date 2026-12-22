import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildChip, createMachine } from '../src/sim/index.ts'
import { LIFE_GENERATIONS, lifeSeed } from '../src/sim/programs.ts'
import { boxes, edict, finish, pixel } from './sim-kit.ts'

const m = createMachine(buildChip())
const lit = (x0: number, y0: number, w: number, h: number, color: number) => { let n = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (pixel(m, x, y) === color) n++; return n }

test('圆周率二百位无误', () => {
  const j = edict('圆周率 200 位')
  finish(m, j)
  assert.ok(j.readout(m.output).includes('3.14159265358979323846264338327950288419716939937510582097494459230781640628620899862803482534211706798214808651328230664709384460955058223172535940812848111745028410270193852110555964462294895493038196'))
})

test('质数逐个相符，画面上质数与合数颜色分明', () => {
  for (const limit of [2, 64, 1000, 5000, 16384]) {
    finish(m, edict(`质数 ${limit}`))
    const want: number[] = []
    for (let k = 2; k <= limit; k++) if (want.every((p) => p * p > k || k % p !== 0)) want.push(k)
    assert.deepEqual(m.output.slice(0, -1), want)
    const cell = limit <= 64 ? 16 : limit <= 256 ? 8 : limit <= 1024 ? 4 : limit <= 4096 ? 2 : 1, columns = 256 / cell, set = new Set(want)
    for (let k = 2; k <= limit; k++) assert.equal(pixel(m, ((k - 1) % columns) * cell, Math.floor((k - 1) / columns) * cell) === 6, set.has(k), String(k))
  }
})

test('斐波那契四十七项', () => {
  finish(m, edict('斐波那契'))
  let a = 0, b = 1
  for (let i = 0; i < 47; i++) { assert.equal(m.output[i], b); [a, b] = [b, a + b] }
})

test('排序：从小到大与从大到小', () => {
  const list = [38, 5, 91, 12, -7, 3, 64, 20]
  finish(m, edict(`排序 ${list.join(' ')}`))
  assert.deepEqual(m.output.slice(2).map((v) => v | 0), [...list].sort((a, b) => a - b))
  finish(m, edict(`把 ${list.join('、')} 从大到小排序`))
  assert.deepEqual(m.output.slice(2).map((v) => v | 0), [...list].sort((a, b) => b - a))
  for (const [q, want] of [['排序 1万 3千', [3000, 10000]], ['把三百和两百排序', [200, 300]], ['排序 负五 3 -8', [-8, -5, 3]], ['给 7,2,9 排一次序', [2, 7, 9]]] as const) {
    finish(m, edict(q))
    assert.deepEqual(m.output.slice(2).map((v) => v | 0), want, q)
  }
  finish(m, edict('排序'))
  assert.deepEqual(m.output.slice(2), Array.from({ length: 64 }, (_, i) => i + 1))
  // 排好之后柱子一根比一根高
  const height = (i: number) => { let h = 0; while (h < 94 && pixel(m, i * 4, 93 - h) !== 0) h++; return h }
  for (let i = 1; i < 64; i++) assert.ok(height(i) >= height(i - 1))
})

test('生命游戏与逐格直接推演一致', () => {
  finish(m, edict('生命'))
  let now = new Uint8Array(128 * 48), old = now
  lifeSeed(1243).forEach((w, i) => { for (let b = 0; b < 32; b++) now[(i >> 2) * 128 + (i & 3) * 32 + b] = (w >>> b) & 1 })
  for (let g = 0; g < LIFE_GENERATIONS; g++) {
    const next = new Uint8Array(now.length)
    for (let y = 0; y < 48; y++) for (let x = 0; x < 128; x++) {
      let n = 0
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += now[((y + dy + 48) % 48) * 128 + ((x + dx + 128) % 128)]
      next[y * 128 + x] = n === 3 || (n === 2 && now[y * 128 + x]) ? 1 : 0
    }
    old = now; now = next
  }
  for (let y = 0; y < 48; y++) for (let x = 0; x < 128; x++) {
    const a = old[y * 128 + x], b = now[y * 128 + x], want = b ? (a ? 8 : 6) : a ? 12 : 0
    for (const [dx, dy] of [[0, 0], [1, 1]]) assert.equal(pixel(m, x * 2 + dx, y * 2 + dy), want, `${x},${y}`)
  }
  assert.equal(m.output[1], now.reduce((s, v) => s + v, 0))
})

test('曼德博集：集内集外与双精度计算大体相符', () => {
  finish(m, edict('曼德博'))
  let same = 0
  for (let r = 0; r < 96; r++) for (let c = 0; c < 128; c++) {
    const cx = (c * 104 - 9000) / 4096, cy = (r * 104 - 4940) / 4096
    let x = 0, y = 0, k = 0
    while (k < 47 && x * x + y * y <= 4) { [x, y] = [x * x - y * y + cx, 2 * x * y + cy]; k++ }
    if ((k === 47) === (pixel(m, c, r) === 2)) same++
  }
  assert.ok(same / (96 * 128) > 0.985, `相符 ${same}`)
})

test('书：阵列上的字与字模一致', () => {
  finish(m, edict('书 大秦万年'))
  const want = boxes('大秦万年', 256, 64)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 256; x++) assert.equal(pixel(m, x, y + 16), want[y * 256 + x] ? 6 : 4)
})

test('自检：绿条从左到右推进，走满为止', () => {
  const j = edict('自检')
  m.load(j)
  let last = 0
  while (!m.halted) {
    m.run(20_000)
    const n = lit(18, 80, 220, 1, 8)
    assert.ok(n >= last)
    last = n
  }
  assert.equal(last, 220)
  assert.equal(m.fault, null)
})

test('九九表四十五个积', () => {
  finish(m, edict('九九表'))
  const want: number[] = []
  for (let i = 1; i <= 9; i++) for (let k = 1; k <= i; k++) want.push(i * k)
  assert.deepEqual(m.output, want)
})
