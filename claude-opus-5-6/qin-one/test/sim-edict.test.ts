import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EDICT_SAMPLES, buildChip, compileEdict, createMachine } from '../src/sim/index.ts'
import { boxes, edict, finish } from './sim-kit.ts'

const m = createMachine(buildChip())
const answer = (text: string) => { const j = edict(text); finish(m, j); return j.readout(m.output) }

test('算式的各种写法', () => {
  const table: Record<string, string> = {
    '12×7+5': '12 × 7 + 5 = 89',
    '(1024-24)/8': '(1024 - 24) ÷ 8 = 125',
    '2^20': '2^20 = 1048576',
    '365乘以24': '365 × 24 = 8760',
    '三百六十五乘二十四': '365 × 24 = 8760',
    '算 365×24': '365 × 24 = 8760',
    '１２　＋　３４＝？': '12 + 34 = 46',
    '请帮我算一下 88 除以 11 等于多少？': '88 ÷ 11 = 8',
    '√2025': '√2025 = 45',
    '2025的平方根': '√2025 = 45',
    '根号二': '√2 ≈ 1.4142',
    '(9+16)的平方根': '√(9 + 16) = 5',
    '三加四乘五': '3 + 4 × 5 = 23',
    '三加四再乘五': '(3 + 4) × 5 = 35',
    '7²+24²': '7^2 + 24^2 = 625',
    '五的三次方': '5^3 = 125',
    '负五的平方': '(-5)^2 = 25',
    '-5^2': '-5^2 = -25',
    '2^3^2': '2^(3^2) = 512',
    '10!': '10! = 3628800',
    '25的阶乘': '25! = 15511210043330985984000000',
    '一百五加二十': '150 + 20 = 170',
    '两万零三减一': '20003 - 1 = 20002',
    '1.5万+3亿': '15000 + 300000000 = 300015000',
    '1,024×1,024': '1024 × 1024 = 1048576',
    '三点一四乘二': '3.14 × 2 = 6.28',
    '0.1+0.2': '0.1 + 0.2 = 0.3',
    '1-(2-3)': '1 - (2 - 3) = 2',
    '8/(4/2)': '8 ÷ (4 ÷ 2) = 4',
    '3-10': '3 - 10 = -7',
    '1÷3': '1 ÷ 3 ≈ 0.3333',
    '2÷3': '2 ÷ 3 ≈ 0.6667',
    '三分之二': '2 ÷ 3 ≈ 0.6667',
    '百分之十五乘以两百': '15 ÷ 100 × 200 = 30',
    '100000×100000': '100000 × 100000 = 10000000000',
    '2^100': '2^100 = 1267650600228229401496703205376',
    '2^-10': '2^(-10) = 0.0009765625',
    '3与5的积': '3 × 5 = 15',
    '2(3+4)': '2 × (3 + 4) = 14',
    '2π': '2 × π ≈ 6.2832',
    '99.99995+0.00001÷3': '99.99995 + 0.00001 ÷ 3 ≈ 100',
    '((1+2)×3': '(1 + 2) × 3 = 9',
    '从1加到100': '1 + 2 + … + 100 = 5050',
    '一到一百的和': '1 + 2 + … + 100 = 5050',
    '从 1 加到 100': '1 + 2 + … + 100 = 5050',
    '从 1 一直加到 100 的和': '1 + 2 + … + 100 = 5050',
    '2 的 10 次方': '2^10 = 1024',
    '2点5乘4': '2.5 × 4 = 10',
    '3点5加1': '3.5 + 1 = 4.5',
    '0.1^-20': '0.1^(-20) = 100000000000000000000',
    '0.5^-60': '0.5^(-60) = 1152921504606846976',
    '0.5^-50': '0.5^(-50) = 1125899906842624',
    '(-0.5)^-3': '(-0.5)^(-3) = -8',
    '4^-1': '4^(-1) = 0.25',
  }
  for (const [q, a] of Object.entries(table)) assert.equal(answer(q), a, q)
})

test('大数随机核对', () => {
  let s = 88172645463325252n
  const next = (digits: number) => { s ^= (s << 13n) & 0xffffffffffffffffn; s ^= s >> 7n; s ^= (s << 17n) & 0xffffffffffffffffn; return s % 10n ** BigInt(digits) }
  for (let i = 0; i < 25; i++) {
    const a = next(18) + 5n, b = next(3 + (i % 15)) + 1n
    assert.equal(answer(`${a}×${b}`).split('= ')[1], String(a * b))
    assert.equal(answer(`${a}-${b}`).split('= ')[1], String(a - b))
    assert.equal(answer(`${a * b}÷${b}`).split('= ')[1], String(a))
    assert.equal(answer(`√(${a}×${a})`).split('= ')[1], String(a))
  }
})

test('除以零由机器查出，举赤旗停机', () => {
  for (const q of ['5÷0', '7÷(3-3)', '1.5÷(2-2)', '(3-3)^-2']) {
    assert.match(answer(q), /除数为零/)
    assert.equal(m.fault, '除数为零')
  }
  assert.match(answer('√(2-6)'), /负数没有平方根/)
  assert.match(answer('60!'), /摆不下/)
  assert.match(answer('9^99'), /摆不下/)
})

test('各类诏令认得准', () => {
  const kinds: Record<string, string> = {
    圆周率: 'pi', '求圆周率 100 位': 'pi', 圆周率小数点后二十位: 'pi', 'pi 30': 'pi', π: 'pi', '2π': 'calc',
    质数: 'primes', 列素数: 'primes', '质数 200': 'primes', '一百以内的质数': 'primes', '前100个质数': 'primes',
    斐波那契: 'fib', 斐波那契数列: 'fib', 九九表: 'table', 乘法口诀表: 'table', 生命: 'life', 生命游戏: 'life',
    曼德勃罗: 'mandel', 曼德博: 'mandel', 分形: 'mandel', 排序: 'sort', '排序 3 1 2': 'sort', '把 5，3，9 从大到小排列': 'sort', '排序 三 一 二': 'sort',
    自检: 'selftest', 开机自检: 'selftest', '题字 奉天承运': 'text', '书 大秦万年': 'text', 写天下: 'text', '书「自检」': 'text',
    推演三日: 'threebody', 三体: 'threebody', 推演三体两年的运行: 'threebody',
  }
  for (const [q, k] of Object.entries(kinds)) assert.equal(edict(q).kind, k, q)
})

test('认不出或超出限度的，给出理由', () => {
  const bad: Record<string, RegExp> = {
    '': /空/, 天气如何: /听不懂/, 求: /写明/, '12+': /没有写完/, '12 34': /缺了运算符/, '3)+4': /括号/, '5+×3': /位置不对/,
    圆周率300位: /1 到 200 位/, '质数 99999999': /最多排得下/, '质数 1': /没有质数/, '排序 5': /只有一个数/, '排序 1.5 2': /整数/, 书: /写什么/, 书一二三四五六七八九: /最多写 8 个字/,
    '2^0.5': /指数/, '1000!': /阶乘/, '1.5!': /阶乘/, 从100加到1: /大些/,
  }
  for (const [q, re] of Object.entries(bad)) {
    const r = compileEdict(q, boxes)
    assert.ok('error' in r, `「${q}」不该通过`)
    assert.match(r.error, re, q)
    assert.ok(r.hint, q)
  }
})

test('示例诏令都能编译，字段齐全，估计的条数与实际相差不过一倍', () => {
  assert.ok(EDICT_SAMPLES.length >= 8)
  for (const s of EDICT_SAMPLES) {
    const j = edict(s.edict), n = finish(m, j)
    assert.ok(m.halted && !m.fault, s.edict)
    assert.ok(j.estimate > n / 2 && j.estimate < n * 2, `${s.edict}：估 ${j.estimate}，实 ${n}`)
    assert.ok(j.title && j.about.length > 10 && j.listing.includes('法 主()'))
    assert.ok(j.code.length > 0 && j.code.every((c, pc) => c.pc === pc && c.word === j.segments[0]!.data[pc] && !c.text.startsWith('??')))
    assert.ok(!/尚在/.test(j.readout(m.output)))
    assert.ok(j.readout([]).length > 0)
  }
})
