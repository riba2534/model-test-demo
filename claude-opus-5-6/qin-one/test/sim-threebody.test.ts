import assert from 'node:assert/strict'
import { test } from 'node:test'
import { THREEBODY_POINTS, THREEBODY_RECORD, buildChip, createMachine } from '../src/sim/index.ts'
import { THREE_SUNS, sunTables } from '../src/sim/threebody.ts'
import { edict, finish, pixel } from './sim-kit.ts'

const PAIRS = [[0, 1], [1, 2], [2, 0]]
const ONE = 1 << 24

const mul = (a: number, b: number) => { const p = Number((BigInt(Math.abs(a)) * BigInt(Math.abs(b))) >> 24n); return a < 0 !== b < 0 ? -p : p }
const div = (a: number, b: number) => Math.floor((a * ONE) / b)
const root = (a: number) => {
  const n = BigInt(a) << 24n
  let s = BigInt(Math.floor(Math.sqrt(Number(n))))
  while (s * s > n) s--
  while ((s + 1n) * (s + 1n) <= n) s++
  return Number(s)
}

/** 与机器上同一个模型，用整数直接写一遍 */
function direct(): number[] {
  const t = sunTables(), { 横: x, 纵: y, 横速: vx, 纵速: vy } = t, out: number[] = []
  let planet = t.行星, zenith = t.天顶
  const rotate = ([a, b]: number[], [c, s]: number[]) => [mul(a, c) - mul(b, s), mul(a, s) + mul(b, c)]
  const kick = (shift: number) => {
    for (const [i, j] of PAIRS) {
      const dx = x[j] - x[i], dy = y[j] - y[i], near = div(ONE, root(mul(dx, dx) + mul(dy, dy))), pull = mul(near, near >> 3)
      const ax = mul(mul(dx, near), pull) >> shift, ay = mul(mul(dy, near), pull) >> shift
      vx[i] += ax; vy[i] += ay; vx[j] -= ax; vy[j] -= ay
    }
  }
  kick(THREE_SUNS.stepShift - 2)
  for (let n = 0; n < THREEBODY_POINTS; n++) {
    out.push(n * 120)
    let seen = 0
    for (let i = 0; i < 3; i++) {
      out.push((x[i] >> 8) >>> 0, (y[i] >> 8) >>> 0)
      if (mul(x[i] - planet[0], zenith[0]) + mul(y[i] - planet[1], zenith[1]) > 0) seen |= 1 << i
    }
    out.push(seen)
    planet = rotate(planet, t.行星转); zenith = rotate(zenith, t.天顶转)
    for (let k = 0; k < THREE_SUNS.steps; k++) {
      for (let i = 0; i < 3; i++) { x[i] += vx[i] >> THREE_SUNS.stepShift; y[i] += vy[i] >> THREE_SUNS.stepShift }
      kick(THREE_SUNS.stepShift - 3)
    }
  }
  return out
}

/** 双精度积分。sub 为每个定点步再细分的份数 */
function precise(sub: number, nudge = 0): number[][] {
  const p = THREE_SUNS.position.map((v) => v / 4096), v = THREE_SUNS.velocity.map((w) => w / 4096), out: number[][] = [], h = 2 ** -THREE_SUNS.stepShift / sub
  p[0] += nudge
  const kick = (dt: number) => {
    for (const [i, j] of PAIRS) {
      const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1], k = dt / Math.hypot(dx, dy) ** 3
      v[i * 2] += dx * k; v[i * 2 + 1] += dy * k; v[j * 2] -= dx * k; v[j * 2 + 1] -= dy * k
    }
  }
  kick(h / 2)
  for (let n = 0; n < THREEBODY_POINTS; n++) {
    out.push(p.slice())
    for (let k = 0; k < THREE_SUNS.steps * sub; k++) { for (let i = 0; i < 6; i++) p[i] += v[i] * h; kick(h) }
  }
  return out
}

const m = createMachine(buildChip()), job = edict('推演三日'), count = finish(m, job)
const records = Array.from({ length: THREEBODY_POINTS }, (_, i) => m.output.slice(i * THREEBODY_RECORD, (i + 1) * THREEBODY_RECORD))
const places = records.map((r) => r.slice(1, 7).map((v) => (v | 0) / 65536))
const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))

test('记录条数、格式与指令总数', () => {
  assert.equal(m.fault, null)
  assert.equal(m.output.length, THREEBODY_POINTS * THREEBODY_RECORD)
  records.forEach((r, i) => { assert.equal(r[0], i * 120); assert.ok(r[7] >= 0 && r[7] < 8) })
  assert.ok(count > 2e7 && count < 2e8, `共 ${count} 条`)
})

test('与同一模型的直接实现逐点相同', () => {
  assert.deepEqual(m.output, direct())
})

test('前六十条记录与双精度结果相差不到千分之五', () => {
  const exact = precise(1)
  for (let i = 0; i < 60; i++) assert.ok(apart(places[i], exact[i]) < 0.005, `第 ${i} 条差 ${apart(places[i], exact[i])}`)
})

test('三日不散开，不相撞，质心不动', () => {
  for (const p of places) {
    assert.ok(Math.max(...p.map(Math.abs)) < 2.4)
    assert.ok(Math.abs(p[0] + p[2] + p[4]) < 0.01 && Math.abs(p[1] + p[3] + p[5]) < 0.01)
  }
})

test('初值差百万分之一，两年后面目全非', () => {
  const a = precise(1), b = precise(1, 1e-6), last = THREEBODY_POINTS - 1
  assert.ok(apart(a[last], b[last]) > 0.01, `只差 ${apart(a[last], b[last])}`)
})

test('地平线：既有三日凌空也有长夜，末一条恰是三日凌空', () => {
  const sky = records.map((r) => r[7])
  assert.ok(sky.filter((f) => f === 7).length >= 3 && sky.filter((f) => f === 0).length >= 3)
  assert.equal(sky[THREEBODY_POINTS - 1], 7)
  assert.match(job.readout(m.output), /三日凌空 \d+ 次/)
})

test('阵列上画着三种颜色的轨迹与三颗太阳', () => {
  const n = new Array<number>(16).fill(0)
  for (let y = 0; y < 96; y++) for (let x = 64; x < 256; x++) n[pixel(m, x, y)]++
  for (const c of [3, 6, 10]) assert.ok(n[c] > 60, `颜色 ${c} 只有 ${n[c]} 点`)
  assert.ok(n[1] >= 9 && n[1] <= 27)
})
