import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile } from '../src/sim/compiler.ts'
import { buildChip, createMachine } from '../src/sim/index.ts'
import { LIBRARY, PRELUDE } from '../src/sim/runtime.ts'
import { finish, pixel, random, rawJob } from './sim-kit.ts'

const m = createMachine(buildChip())
const build = (source: string, data?: Record<string, number[]>) => compile(source, { library: LIBRARY, prelude: PRELUDE, data })
const run = (source: string, data?: Record<string, number[]>) => { finish(m, rawJob(build(source, data).segments), 5e7); assert.equal(m.fault, null); return m.output.map((v) => v | 0) }

test('算式的优先级与三十二位回绕', () => {
  assert.deepEqual(run(`法 主() {
    设 a = 7, b = -3;
    录(a + b * 2); 录((a + b) * 2); 录(a - b - 1); 录(a << 2 | 1); 录(a & 3 ^ 5); 录(-a >> 1); 录(-a >>> 28);
    录(~a); 录(!a); 录(!0); 录(a > b); 录(a <= b); 录(a > 0 && b > 0); 录(a > 0 || b > 0); 录(a > b ? 11 : 22); 录(a < b ? 1 : a == 7 ? 2 : 3);
    录(2000000000 + 2000000000); 录(65536 * 65537);
  }`), [1, 8, 9, 29, 6, -4, 15, -8, 0, 1, 1, 0, 0, 1, 11, 2, 4000000000 | 0, 65536])
})

test('乘除与取余随机核对', () => {
  const rnd = random(9), a: number[] = [], b: number[] = []
  for (let i = 0; i < 120; i++) { a.push(((rnd(65536) << 16) | rnd(65536)) >> rnd(30)); b.push((((rnd(65536) << 16) | rnd(65536)) >> rnd(30)) || 1) }
  const out = run(`设 a[120], b[120]; 法 主() { 循 (设 i = 0; i < 120; i += 1) { 录(a[i] * b[i]); 录(a[i] / b[i]); 录(a[i] % b[i]); } }`, { a: a.map((v) => v >>> 0), b: b.map((v) => v >>> 0) })
  a.forEach((x, i) => assert.deepEqual(out.slice(i * 3, i * 3 + 3), [Math.imul(x, b[i]), (x / b[i]) | 0, (x % b[i]) | 0], `${x} 与 ${b[i]}`))
})

test('定点乘、除、开方与精确值相差不过末位', () => {
  const rnd = random(4), F = 2 ** 24, x: number[] = [], y: number[] = []
  for (let i = 0; i < 60; i++) { x.push(rnd(2 ** 24) * 2 + 1000); y.push(rnd(2 ** 24) * 3 + 90000) }
  const out = run(`设 x[60], y[60]; 法 主() { 循 (设 i = 0; i < 60; i += 1) { 录(定乘(x[i], -y[i])); 录(定除(x[i], y[i])); 录(定开方(x[i])); } }`, { x, y })
  x.forEach((a, i) => {
    assert.equal(out[i * 3], -Number((BigInt(a) * BigInt(y[i])) >> 24n))
    assert.equal(out[i * 3 + 1], Number((BigInt(a) << 24n) / BigInt(y[i])))
    assert.equal(out[i * 3 + 2], Math.floor(Math.sqrt(a * F)))
  })
})

test('循环、止、续、函数与多个参数', () => {
  assert.deepEqual(run(`设 总;
    法 五数(a, b, c, d, e) { 归 a + b * 10 + c * 100 + d * 1000 + e * 10000; }
    法 加(n) { 总 += n; }
    法 加倍(n) { 归 n * 2; }
    法 主() {
      循 (设 i = 0; i < 10; i += 1) { 若 (i == 3) 续; 若 (i == 6) 止; 加(i); }
      录(总); 录(五数(1, 2, 3, 4, 加倍(2) + 1)); 设 n = 5; 当 (n > 0) n -= 2; 录(n);
    }`), [12, 54321, -1])
})

test('局部变量遮住同名的全局数组', () => {
  assert.deepEqual(run(`设 高[4]; 法 块积(宽, 高) { 高 += 1; 归 宽 * 高; } 法 主() { 高[2] = 9; 录(块积(3, 4)); 录(高[2]); }`), [15, 9])
})

test('画矩形、画点与抄字模', () => {
  run(`设 模[2]; 法 主() { 块(5, 2, 30, 3, 6); 点(7, 3, 9); 抄字(模, (10 << 5) + 1, 1, 2, 铺色(4)); }`, { 模: [0x0000000f, 0xf0000000] })
  for (let y = 0; y < 8; y++) for (let x = 0; x < 48; x++) assert.equal(pixel(m, x, y), x === 7 && y === 3 ? 9 : x >= 5 && x < 35 && y >= 2 && y < 5 ? 6 : 0, `${x},${y}`)
  assert.equal(pixel(m, 8, 10), 4)
  assert.equal(pixel(m, 15, 11), 4)
  assert.equal(pixel(m, 9, 10), 0)
})

test('写错的程序说得出错在哪', () => {
  assert.throws(() => build('法 主() { 录(甲); }'), /没有交代过「甲」/)
  assert.throws(() => build('法 主() { 归 1 }'), /第 1 行/)
  assert.throws(() => build('法 甲() { 乙(); } 法 乙() { 甲(); } 法 主() { 甲(); }'), /绕回来/)
  assert.throws(() => build('法 主() { 无此(1); }'), /没有写过/)
  assert.throws(() => build('法 四(a, b, c, d) { 归 a + d; } 法 主() { 录(四(1, 2, 3, 四(1, 2, 3, 4))); }'), /拆成两步/)
})
