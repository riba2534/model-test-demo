import { maskOf } from './glyphs.ts'
import { makeJob } from './job.ts'
import type { Job, Rasterize } from './types.ts'

// ───────────── 算式 ─────────────

/** 十进制小数：v ÷ 10^scale */
export interface Dec { v: bigint; scale: number }

export type Ast =
  | { k: 'num'; d: Dec; text: string }
  | { k: 'neg'; a: Ast }
  | { k: 'sqrt'; a: Ast }
  | { k: 'fact'; a: Ast }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Ast; b: Ast }

const SIGN = { '+': '+', '-': '-', '*': '×', '/': '÷', '^': '^' } as const
const LEVEL = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 } as const
const level = (e: Ast): number => (e.k === 'bin' ? LEVEL[e.op] : e.k === 'neg' || (e.k === 'num' && e.d.v < 0n) ? 1.5 : e.k === 'num' ? 9 : 5)

/** 写成算式。gap 为加减乘除两边的留白 */
export function write(e: Ast, gap = ' '): string {
  const wrap = (x: Ast, min: number) => (level(x) < min ? `(${write(x, gap)})` : write(x, gap))
  switch (e.k) {
    case 'num': return e.text
    case 'neg': return `-${wrap(e.a, 2.5)}`
    case 'sqrt': return `√${wrap(e.a, 5)}`
    case 'fact': return `${wrap(e.a, 6)}!`
    case 'bin': {
      const p = LEVEL[e.op], g = e.op === '^' ? '' : gap
      return `${wrap(e.a, e.op === '^' ? 5 : p)}${g}${SIGN[e.op]}${g}${wrap(e.b, e.op === '+' || e.op === '*' ? p : p + 0.6)}`
    }
  }
}

/** 估个大概，用来拦下写错的指数与阶乘 */
export function approx(e: Ast): number {
  switch (e.k) {
    case 'num': return Number(e.d.v) / 10 ** e.d.scale
    case 'neg': return -approx(e.a)
    case 'sqrt': return Math.sqrt(approx(e.a))
    case 'fact': { let r = 1; for (let i = Math.min(200, approx(e.a)); i > 1; i--) r *= i; return r }
    case 'bin': {
      const a = approx(e.a), b = approx(e.b)
      return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : e.op === '/' ? a / b : a ** b
    }
  }
}

const DIGITS_INT = 48
const DIGITS_FRAC = 16

/** 机器照算也得不出结果的写法，提前说清楚 */
export function objection(e: Ast): string | null {
  switch (e.k) {
    case 'num': return e.d.scale > DIGITS_FRAC ? `小数最多 ${DIGITS_FRAC} 位` : String(e.d.v).length - e.d.scale > DIGITS_INT ? `整数最多 ${DIGITS_INT} 位` : null
    case 'neg': case 'sqrt': return objection(e.a)
    case 'fact': {
      const n = approx(e.a)
      return objection(e.a) ?? (Number.isInteger(n) && n >= 0 && n <= 999 ? null : '阶乘只能用于 0 到 999 的整数')
    }
    case 'bin': {
      const bad = objection(e.a) ?? objection(e.b)
      if (bad || e.op !== '^') return bad
      const n = approx(e.b)
      return Number.isInteger(n) && Math.abs(n) <= 999 ? null : '指数只能是 -999 到 999 的整数'
    }
  }
}

const LIMIT = 2n ** 31n

/** 每一步都是三十二位以内的整数时返回得数，否则返回 null。遇到除数为零就当作 0，机器自会在那一步停下 */
function integral(e: Ast): bigint | null {
  let r: bigint | null = null
  if (e.k === 'num') r = e.d.scale === 0 ? e.d.v : null
  else if (e.k === 'neg') { const a = integral(e.a); r = a === null ? null : -a }
  else if (e.k === 'fact') { const a = integral(e.a); if (a !== null && a >= 0n && a < 13n) { r = 1n; for (let i = 2n; i <= a; i++) r *= i } }
  else if (e.k === 'bin') {
    const a = integral(e.a), b = integral(e.b)
    if (a === null || b === null) return null
    if (e.op === '+') r = a + b
    else if (e.op === '-') r = a - b
    else if (e.op === '*') r = a * b
    else if (e.op === '/') r = b === 0n ? 0n : a % b === 0n ? a / b : null
    else if (b >= 0n && (b < 32n || (a <= 1n && a >= -1n))) r = a ** b
  }
  return r !== null && r < LIMIT && r > -LIMIT ? r : null
}

// ───────────── 画面 ─────────────

const CHARS = '0123456789-.+×÷()√^!π='
const STATUS = { exact: 0, zero: 1, huge: 2, rough: 3, root: 4 } as const

const SCREEN = `
// ———— 画面 ————
设 式[64];                       // 算式的字码
设 码[80], 码数;                  // 得数的字码：0–9，十为负号，十一为小数点

法 排(首, 数, 小号, 行, 旗) {
  设 每行 = 小号 ? 32 : 16;
  循 (设 i = 0; i < 数; i += 1) {
    设 本行 = 数 - (i & -每行);
    若 (本行 > 每行) 本行 = 每行;
    设 列 = 每行 - 本行, 纵 = 行;
    若 (小号) { 列 = (列 >> 1) + (i & 31); 纵 += (i >> 5) * 13; 小字(内存[首 + i], 列, 纵, 旗); }
    否则 { 列 += (i & 15) << 1; 纵 += (i >> 4) * 26; 中字(内存[首 + i], 列, 纵, 旗); }
  }
}

// 得数在十个字以内用大字，再多换中字、小字
法 出示(约) {
  设 黄 = 铺色(6);
  若 (码数 <= 10) 循 (设 i = 0; i < 码数; i += 1) 大字(码[i], (128 - 码数 * 12 >> 3) + i * 3, 45, 黄);
  否则 若 (码数 <= 32) 排(码, 码数, 0, 码数 <= 16 ? 54 : 41, 黄);
  否则 排(码, 码数, 1, 50, 黄);
  录(约);
  循 (i = 0; i < 码数; i += 1) 录(码[i]);
  录(255);
}
`

const fail = (name: string, words: string, status: number, trap: number) => `
设 题${name}[1152];
法 ${name}() { 抄字(题${name}, (42 << 5) + 4, 24, 48, 铺色(3)); 录(${status}); 报错(${trap}); }   // ${words}
`
const FAILS = {
  除零: fail('除零', '除数为零', STATUS.zero, 1),
  溢出: fail('溢出', '数目过大', STATUS.huge, 6),
  无根: fail('无根', '负数无根', STATUS.root, 7),
}
const FAIL_WORDS = { 除零: '除数为零', 溢出: '数目过大', 无根: '负数无根' } as const

// ───────────── 整算：每一步都是整数，直接用寄存器 ─────────────

const POWER = `
法 幂(底, 次) {
  设 积 = 1;
  当 (次 > 0) { 若 (次 & 1) 积 *= 底; 次 = 次 >>> 1; 若 (次 > 0) 底 *= 底; }
  归 积;
}
`
const FACTORIAL = `
法 阶乘(n) {
  设 积 = 1;
  当 (n > 1) { 积 *= n; n -= 1; }
  归 积;
}
`
const WRITE_INT = `
法 写数(值) {
  若 (值 < 0) { 码[0] = 10; 码数 = 1; 值 = -值; }
  拆数(值);
  当 (位数 > 0) { 位数 -= 1; 码[码数] = 数位[位数]; 码数 += 1; }
  出示(0);
}
`

interface Plan { main: string; extra: string; data: Record<string, number[]>; fails: (keyof typeof FAILS)[]; about: string; estimate: number }

function planInteger(e: Ast): Plan {
  const literals: number[] = [], lines: string[] = [], need = new Set<string>()
  let n = 0
  const go = (x: Ast): string => {
    if (x.k === 'num') return `数[${literals.push(Number(x.d.v)) - 1}]`
    let code: string
    if (x.k === 'bin') {
      const a = go(x.a), b = go(x.b)
      if (x.op === '/') { need.add('除零'); lines.push(`  若 (${b} == 0) 除零();`) }
      if (x.op === '^') need.add('幂')
      code = x.op === '^' ? `幂(${a}, ${b})` : `${a} ${x.op} ${b}`
    } else {
      const a = go(x.a)
      if (x.k === 'fact') need.add('阶乘')
      code = x.k === 'fact' ? `阶乘(${a})` : `-${a}`
    }
    const name = `得${++n}`
    lines.push(`  设 ${name} = ${code};   // ${write(x)}`)
    return name
  }
  const last = go(e)
  return {
    main: `设 数[${literals.length}];                       // 题目里的数：${literals.join('、')}\n\n法 主() {\n  排(式, 式长, 式小, 式行, 铺色(1));\n${lines.join('\n')}\n  写数(${last});\n}\n`,
    extra: (need.has('幂') ? POWER : '') + (need.has('阶乘') ? FACTORIAL : '') + WRITE_INT,
    data: { 数: literals.map((v) => v >>> 0) }, fails: need.has('除零') ? ['除零'] : [],
    about: n === 0 ? '把这个数从内存里取出来，拆成一位一位，画到阵列上。' : `把算式拆成 ${n} 步，先乘除后加减，一步一步交给演算军。机器只会加减与移位，乘法靠「移位、相加」凑，除法靠「试减」凑。`,
    estimate: 12_000,
  }
}

// ───────────── 筹算：一个字记一位十进制，像笔算那样逐位进退 ─────────────

const RODS = `
// ———— 筹算 ————
// 一个数占六十四个字，每字一位十进制，低位在前，前十六位是小数；正负另记。甲、乙、丙都是首位的下标
设 暂[160], 不尽;

法 顶(甲) { 设 i = 64; 当 (i > 0 && 筹[甲 + i - 1] == 0) i -= 1; 归 i; }
法 抄(丙, 甲) { 循 (设 i = 0; i < 64; i += 1) 筹[丙 + i] = 筹[甲 + i]; 负[丙 >>> 6] = 负[甲 >>> 6]; }
法 置(丙, 值) { 循 (设 i = 0; i < 64; i += 1) 筹[丙 + i] = 0; 筹[丙 + 16] = 值; 负[丙 >>> 6] = 0; }
法 化整(甲) { 归 筹[甲 + 16] + 筹[甲 + 17] * 10 + 筹[甲 + 18] * 100; }
`
const RODS_ADD = `
法 比(甲, 乙) {
  循 (设 i = 63; i >= 0; i -= 1) 若 (筹[甲 + i] != 筹[乙 + i]) 归 筹[甲 + i] - 筹[乙 + i];
  归 0;
}
法 并(丙, 甲, 乙) {
  设 进 = 0;
  循 (设 i = 0; i < 64; i += 1) {
    设 和 = 筹[甲 + i] + 筹[乙 + i] + 进;
    进 = 0;
    若 (和 > 9) { 和 -= 10; 进 = 1; }
    筹[丙 + i] = 和;
  }
  若 (进) 溢出();
}
法 差(丙, 甲, 乙) {
  设 借 = 0;
  循 (设 i = 0; i < 64; i += 1) {
    设 余 = 筹[甲 + i] - 筹[乙 + i] - 借;
    借 = 0;
    若 (余 < 0) { 余 += 10; 借 = 1; }
    筹[丙 + i] = 余;
  }
}
// 同号相并，异号相消：大的减小的，正负随大的
法 加减(丙, 甲, 乙, 反) {
  设 甲负 = 负[甲 >>> 6], 乙负 = 负[乙 >>> 6] ^ 反;
  若 (甲负 == 乙负) { 并(丙, 甲, 乙); 负[丙 >>> 6] = 甲负; 归; }
  若 (比(甲, 乙) >= 0) { 差(丙, 甲, 乙); 负[丙 >>> 6] = 甲负; }
  否则 { 差(丙, 乙, 甲); 负[丙 >>> 6] = 乙负; }
}
`
const RODS_MUL = `
法 相乘(丙, 甲, 乙) {
  循 (设 i = 0; i < 128; i += 1) 暂[i] = 0;
  设 长 = 顶(乙);
  循 (i = 0; i < 64; i += 1) {
    设 a = 筹[甲 + i];
    若 (a == 0) 续;
    循 (设 j = 0; j < 长; j += 1) 暂[i + j] = 暂[i + j] + a * 筹[乙 + j];
  }
  设 负号 = 负[甲 >>> 6] ^ 负[乙 >>> 6], 进 = 0;
  循 (i = 0; i < 128; i += 1) {
    进 = 无号除(暂[i] + 进, 10);
    设 位 = 余数;
    若 (i < 16) { 若 (位) 不尽 = 1; }
    否则 若 (i < 80) 筹[丙 + i - 16] = 位;
    否则 若 (位) 溢出();
  }
  负[丙 >>> 6] = 负号;
}
`
const RODS_TRY = `
// 暂存处从第「位」格起的一段，够不够减去乙；够便扣掉
法 够减(位, 乙, 长) {
  若 (暂[位 + 长]) 归 1;
  循 (设 k = 长 - 1; k >= 0; k -= 1) {
    设 x = 暂[位 + k], y = 筹[乙 + k];
    若 (x != y) 归 x > y;
  }
  归 1;
}
法 扣(位, 乙, 长) {
  设 借 = 0;
  循 (设 k = 0; k < 长; k += 1) {
    设 x = 暂[位 + k] - 筹[乙 + k] - 借;
    借 = 0;
    若 (x < 0) { x += 10; 借 = 1; }
    暂[位 + k] = x;
  }
  暂[位 + 长] = 暂[位 + 长] - 借;
}
法 摆开(甲) { 循 (设 i = 0; i < 160; i += 1) 暂[i] = i >= 16 && i < 80 ? 筹[甲 + i - 16] : 0; }
`
const RODS_DIV = `
法 相除(丙, 甲, 乙) {
  设 长 = 顶(乙);
  若 (长 == 0) 除零();
  摆开(甲);
  循 (设 i = 79; i >= 0; i -= 1) {
    设 商 = 0;
    当 (够减(i, 乙, 长)) { 扣(i, 乙, 长); 商 += 1; }
    若 (i < 64) 筹[丙 + i] = 商; 否则 若 (商) 溢出();
  }
  循 (i = 0; i < 长; i += 1) 若 (暂[i]) 不尽 = 1;
  负[丙 >>> 6] = 负[甲 >>> 6] ^ 负[乙 >>> 6];
}
`
const RODS_SQRT = `
// 开方：每次取两位，依次减去「二十倍已得之根」加一、加三、加五……减得几次，这一位根就是几
法 开方(丙, 甲) {
  若 (负[甲 >>> 6] && 顶(甲) > 0) 无根();
  摆开(甲);
  置(丙, 0); 置(器, 0);
  设 首 = 器 + 62, 长 = 2;
  筹[首] = 1;
  循 (设 i = 39; i >= 0; i -= 1) {
    设 根 = 0;
    当 (够减(i << 1, 首, 长)) {
      扣(i << 1, 首, 长);
      根 += 1;
      设 k = 首;
      筹[k] = 筹[k] + 2;
      当 (筹[k] > 9) { 筹[k] = 筹[k] - 10; k += 1; 筹[k] = 筹[k] + 1; }
    }
    筹[丙 + i] = 根;
    筹[首] = 筹[首] - 1;
    首 -= 1; 长 += 1;
    筹[首] = 1;
  }
  循 (i = 0; i < 80; i += 1) 若 (暂[i]) 不尽 = 1;
}
`
const RODS_POW = `
法 乘方(丙, 甲, 乙) {
  设 次 = 化整(乙), 倒 = 负[乙 >>> 6];
  抄(底, 甲);
  // 底数不足一时先取倒数再自乘，免得越乘越小，末了化为零
  若 (倒 && 顶(底) < 17) { 置(器, 1); 相除(丙, 器, 底); 抄(底, 丙); 倒 = 0; }
  置(丙, 1);
  当 (次 > 0) {
    若 (次 & 1) 相乘(丙, 丙, 底);
    次 = 次 >>> 1;
    若 (次 > 0) 相乘(底, 底, 底);
  }
  若 (倒) { 置(器, 1); 相除(底, 器, 丙); 抄(丙, 底); }
}
`
const RODS_FACT = `
法 连乘(丙, 甲) {
  设 n = 化整(甲);
  置(丙, 1);
  循 (设 k = 2; k <= n; k += 1) {
    设 进 = 0;
    循 (设 i = 16; i < 64; i += 1) { 进 = 无号除(进 + 筹[丙 + i] * k, 10); 筹[丙 + i] = 余数; }
    若 (进) 溢出();
  }
}
`
const RODS_SHOW = `
// 小数在十位以内照写；更长的四舍五入留四位（很小的数留八位）
法 写筹(甲) {
  设 末 = 0;
  当 (末 < 16 && 筹[甲 + 末] == 0) 末 += 1;
  若 (末 < 6) {
    不尽 = 1;
    末 = 顶(甲) <= 14 ? 8 : 12;
    设 进 = 筹[甲 + 末 - 1] >= 5;
    循 (设 i = 末; 进 && i < 64; i += 1) {
      若 (筹[甲 + i] == 9) 筹[甲 + i] = 0; 否则 { 筹[甲 + i] = 筹[甲 + i] + 1; 进 = 0; }
    }
    当 (末 < 16 && 筹[甲 + 末] == 0) 末 += 1;
    循 (i = 0; i < 末; i += 1) 筹[甲 + i] = 0;
  }
  设 高 = 顶(甲);
  若 (高 > 0 && 负[甲 >>> 6]) { 码[0] = 10; 码数 = 1; }
  若 (高 < 17) 高 = 17;
  当 (高 > 末) {
    若 (高 == 16) { 码[码数] = 11; 码数 += 1; }
    高 -= 1;
    码[码数] = 筹[甲 + 高]; 码数 += 1;
    若 (高 == 16 && 末 == 16) 止;
  }
  出示(不尽 ? 3 : 0);
}
`

function planRods(e: Ast): Plan {
  const literals: Dec[] = [], lines: string[] = [], need = new Set<string>()
  const count = (x: Ast): number => (x.k === 'num' ? 1 : x.k === 'bin' ? count(x.a) + count(x.b) : count(x.a))
  let slot = count(e), steps = 0
  const go = (x: Ast): number => {
    if (x.k === 'num') return literals.push(x.d) - 1
    const a = go(x.a), b = x.k === 'bin' ? go(x.b) : 0, to = slot++
    const at = (n: number) => String(n << 6)
    const [name, args] = x.k === 'sqrt' ? ['开方', [a]] : x.k === 'fact' ? ['连乘', [a]] : x.k === 'neg' ? ['变号', [a]]
      : x.op === '^' ? ['乘方', [a, b]] : x.op === '*' ? ['相乘', [a, b]] : x.op === '/' ? ['相除', [a, b]] : ['加减', [a, b]]
    need.add(name)
    const tail = x.k === 'bin' && (x.op === '+' || x.op === '-') ? `, ${x.op === '-' ? 1 : 0}` : ''
    lines.push(`  ${name}(${at(to)}, ${args.map(at).join(', ')}${tail});   // ${write(x)}`)
    steps++
    return to
  }
  const last = go(e), rods = new Array<number>(literals.length * 64).fill(0)
  literals.forEach(({ v, scale }, i) => [...String(v < 0n ? -v : v)].reverse().forEach((c, k) => { rods[i * 64 + 16 - scale + k] = Number(c) }))
  if (need.has('乘方')) { need.add('相乘'); need.add('相除') }
  const divide = need.has('相除'), root = need.has('开方')
  const extra = RODS + (need.has('加减') ? RODS_ADD : '') + (need.has('相乘') ? RODS_MUL : '') + (divide || root ? RODS_TRY : '') + (divide ? RODS_DIV : '') + (root ? RODS_SQRT : '')
    + (need.has('乘方') ? RODS_POW : '') + (need.has('连乘') ? RODS_FACT : '') + (need.has('变号') ? '\n法 变号(丙, 甲) { 抄(丙, 甲); 负[丙 >>> 6] = 负[甲 >>> 6] ^ 1; }\n' : '') + RODS_SHOW
  return {
    main: `常 器 = ${slot << 6}, 底 = ${(slot + 1) << 6};\n设 筹[${(slot + 2) << 6}], 负[${slot + 2}];          // 题目里的数已摆在最前面\n\n法 主() {\n  排(式, 式长, 式小, 式行, 铺色(1));\n${lines.join('\n')}\n  写筹(${last << 6});\n}\n`,
    extra, data: { 筹: rods, 负: literals.map((d) => (d.v < 0n ? 1 : 0)) },
    fails: [...(divide ? ['除零' as const] : []), '溢出' as const, ...(root ? ['无根' as const] : [])],
    about: `三十二面旗装不下这个数，或者有小数要算，于是改用筹算：一个字只记一位十进制数，${steps} 步都像笔算那样逐位进退${root ? '；开方是每次取两位，依次试减奇数' : ''}。`,
    estimate: 45_000,
  }
}

const pretty = (codes: readonly number[]) => codes.map((c) => CHARS[c]).join('')

function assemble(edict: string, shown: string, spoken: string, plan: Plan, rasterize: Rasterize): Job {
  const codes = [...shown].map((c) => CHARS.indexOf(c)), small = codes.length > 16
  const data: Record<string, ArrayLike<number>> = { ...plan.data, 式: codes }
  for (const f of plan.fails) data[`题${f}`] = maskOf(rasterize(FAIL_WORDS[f], 192, 48), 192, 48)
  return makeJob({
    kind: 'calc', title: '算', edict, about: plan.about,
    source: `// ${shown}\n${plan.main}${plan.extra}${SCREEN}${plan.fails.map((f) => FAILS[f]).join('')}`,
    fonts: { small: CHARS, medium: CHARS, large: true },
    consts: { 式长: codes.length, 式小: small ? 1 : 0, 式行: small ? (codes.length > 32 ? 8 : 16) : 10 },
    data, estimate: plan.estimate,
    readout: (o) => {
      if (o[0] === STATUS.zero) return `${spoken}：除数为零，此题无解。机器在相除之前先验除数，验出是零，便举赤旗停机`
      if (o[0] === STATUS.huge) return `${spoken}：得数超过 ${DIGITS_INT} 位，摆不下了`
      if (o[0] === STATUS.root) return `${spoken}：负数没有平方根`
      if (o[o.length - 1] !== 255) return '尚在推算'
      return `${spoken} ${o[0] === STATUS.rough ? '≈' : '='} ${pretty(o.slice(1, -1))}`
    },
  })
}

export const EXPRESSION_MAX = 64

export function calcJob(edict: string, e: Ast, rasterize: Rasterize): Job {
  return assemble(edict, write(e, ''), write(e), integral(e) !== null ? planInteger(e) : planRods(e), rasterize)
}

/** 从 a 一直加到 b */
export function sumJob(edict: string, from: number, to: number, rasterize: Rasterize): Job {
  return assemble(edict, `${from}+${from + 1}+...+${to}`, `${from} + ${from + 1} + … + ${to}`, {
    main: `法 主() {\n  排(式, 式长, 式小, 式行, 铺色(1));\n  设 和 = 0;\n  循 (设 n = ${from}; n <= ${to}; n += 1) 和 += n;\n  写数(和);\n}\n`,
    extra: WRITE_INT, data: {}, fails: [], about: `老老实实从 ${from} 加到 ${to}，一共加 ${to - from + 1} 次，不用任何巧算。`, estimate: 12_000 + (to - from) * 3,
  }, rasterize)
}
