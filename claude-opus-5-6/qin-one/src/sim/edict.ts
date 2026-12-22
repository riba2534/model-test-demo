import { EXPRESSION_MAX, approx, calcJob, objection, sumJob, write } from './calc.ts'
import type { Ast, Dec } from './calc.ts'
import { PI_DEFAULT, PI_MAX, PRIMES_MAX, SORT_MAX, TEXT_MAX, fibonacciJob, lifeJob, mandelbrotJob, piJob, primesJob, selftestJob, sortJob, tableJob, textJob } from './programs.ts'
import { threeBodyJob } from './threebody.ts'
import type { EdictError, Job, Rasterize } from './types.ts'

/** 示例诏令。label 供按钮用，note 是一句说明 */
export const EDICT_SAMPLES: { edict: string; label: string; note: string }[] = [
  { edict: '自检', label: '自检', note: '寄存器、演算、堆栈、内存逐项过一遍' },
  { edict: '算 365×24', label: '算术', note: '加减乘除、乘方、开方、阶乘、括号都行' },
  { edict: '求圆周率', label: '圆周率', note: `默认 ${PI_DEFAULT} 位，最多 ${PI_MAX} 位` },
  { edict: '列质数', label: '质数', note: '筛出一千以内的质数' },
  { edict: '斐波那契', label: '斐波那契', note: '数列与它拼出的螺线' },
  { edict: '排序 38 5 91 12 77 3 64 20', label: '排序', note: '给几个数，看它们换位站队' },
  { edict: '生命', label: '生命', note: '六千格子的生灭' },
  { edict: '曼德博', label: '分形', note: '曼德博集与朱利亚集' },
  { edict: '九九表', label: '九九表', note: '四十五句乘法口诀' },
  { edict: '书 大秦万年', label: '书写', note: `任写 ${TEXT_MAX} 个字` },
  { edict: '推演三日', label: '三体', note: '三颗太阳两年的运行，没有公式，只能一步步推' },
]

const HINT = '可以写：算 365×24、求圆周率、列质数、斐波那契、排序 5 3 8、生命、曼德博、九九表、书 大秦万年、推演三日、自检'

// ───────────── 数目 ─────────────

const DIGIT: Record<string, number> = {
  零: 0, '〇': 0, 一: 1, 壹: 1, 二: 2, 贰: 2, 两: 2, 三: 3, 叁: 3, 四: 4, 肆: 4, 五: 5, 伍: 5, 六: 6, 陆: 6, 七: 7, 柒: 7, 八: 8, 捌: 8, 九: 9, 玖: 9,
}
const UNIT: Record<string, number> = { 十: 1, 拾: 1, 百: 2, 佰: 2, 千: 3, 仟: 3, 万: 4, 亿: 8 }

const ZERO: Dec = { v: 0n, scale: 0 }
const trim = (d: Dec): Dec => { let { v, scale } = d; while (scale > 0 && v % 10n === 0n) { v /= 10n; scale-- } return { v, scale } }
const add = (a: Dec, b: Dec): Dec => { const scale = Math.max(a.scale, b.scale); return { v: a.v * 10n ** BigInt(scale - a.scale) + b.v * 10n ** BigInt(scale - b.scale), scale } }
const shift = (d: Dec, n: number): Dec => trim({ v: d.v * 10n ** BigInt(n), scale: d.scale })
const show = (d: Dec): string => {
  const neg = d.v < 0n, s = String(neg ? -d.v : d.v).padStart(d.scale + 1, '0')
  return (neg ? '-' : '') + (d.scale ? `${s.slice(0, -d.scale)}.${s.slice(-d.scale)}` : s)
}

const NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+|[零〇一二两三四五六七八九十百千壹贰叁肆伍陆柒捌玖拾佰仟])(?:\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千万亿点壹贰叁肆伍陆柒捌玖拾佰仟])*/

/** 读一个数：365、1.5万、三百六十五、二〇二五、三点一四、一百五 */
function readNumber(s: string): { d: Dec; length: number } | null {
  const m = NUMBER.exec(s)
  if (!m) return null
  const text = m[0].replace(/点$/, '')
  let total = ZERO, wan = ZERO, section = ZERO, cur: Dec | null = null, unit = 0, zero = false
  for (let i = 0; i < text.length;) {
    const ascii = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(text.slice(i))
    if (ascii) {
      const [a, b = ''] = ascii[0].split('.')
      cur = trim({ v: BigInt(a + b || '0'), scale: b.length })
      i += ascii[0].length
      continue
    }
    const c = text[i++]
    if (c === '点') {
      let frac = ''
      for (; i < text.length && (text[i] in DIGIT || /\d/.test(text[i])); i++) frac += DIGIT[text[i]] ?? text[i]
      cur = add(cur ?? ZERO, trim({ v: BigInt(frac || '0'), scale: frac.length }))
      zero = true
    } else if (c in DIGIT) {
      if (DIGIT[c] === 0) zero = true
      cur = cur === null ? { v: BigInt(DIGIT[c]), scale: 0 } : { v: cur.v * 10n + BigInt(DIGIT[c]), scale: cur.scale }
    } else {
      const u = UNIT[c]
      if (u < 4) section = add(section, shift(cur ?? { v: 1n, scale: 0 }, u))
      else {
        const part = add(section, cur ?? ZERO)
        if (u === 4) wan = add(wan, shift(part.v === 0n ? { v: 1n, scale: 0 } : part, 4))
        else { total = add(total, shift(add(wan, part), 8)); wan = ZERO }
        section = ZERO
      }
      cur = null; unit = u; zero = false
    }
  }
  // 「一百五」是一百五十，「两万三」是两万三千
  if (cur && !zero && unit >= 2 && cur.scale === 0 && cur.v < 10n && cur.v > 0n) cur = shift(cur, unit - 1)
  return { d: trim(add(add(add(total, wan), section), cur ?? ZERO)), length: text.length }
}

/** 把一句话里的整数都挑出来 */
function numbersIn(s: string): number[] {
  const out: number[] = []
  for (let i = 0; i < s.length;) {
    const m = readNumber(s.slice(i))
    if (m) { if (m.d.scale === 0) out.push(Number(m.d.v)); i += m.length } else i++
  }
  return out
}

/** 依次读出一句话里的每个数，带正负号 */
function signedNumbersIn(s: string): number[] {
  const out: number[] = []
  for (let i = 0; i < s.length;) {
    const m = readNumber(s.slice(i))
    if (m) { out.push(Number(show(m.d)) * (/[-负]/.test(s[i - 1] ?? '') ? -1 : 1)); i += m.length } else i++
  }
  return out
}

// ───────────── 算式 ─────────────

type Tok = { t: 'num'; d: Dec; text: string } | { t: '+' | '-' | '*' | '/' | '^' | '(' | ')' | '√' | '!' | '%' | '分之' | '百分之' | '再' } | { t: 'pow'; n: number }

const WORDS: [RegExp, Tok['t'] | 'skip' | 'neg' | 'sqrt' | 'π' | 'square' | 'cube'][] = [
  [/^百分之/, '百分之'], [/^分之/, '分之'],
  [/^(?:的)?(?:算术)?平方根|^(?:的)?开平方|^开方|^开根号?/, 'sqrt'],
  [/^(?:的)?平方/, 'square'], [/^(?:的)?立方/, 'cube'], [/^(?:的)?阶乘|^!/, '!'],
  [/^(?:加上|加|\+|﹢)/, '+'], [/^(?:减去|减掉|减|-)/, '-'], [/^(?:\*\*|\^)/, '^'],
  [/^(?:乘以|乘上|乘|\*|×|✕|✖|x|X|·|•)/, '*'], [/^(?:除以|除|÷|\/|∕|:)/, '/'],
  [/^(?:根号|√)/, '√'], [/^(?:圆周率|π|pi)/i, 'π'], [/^%/, '%'],
  [/^[(\[{【〔]/, '('], [/^[)\]}】〕]/, ')'], [/^负/, 'neg'],
  [/^(?:再|然后|之后|接着|,|，|、|;)/, '再'], [/^(?:的|个|是|把|将|用|先|\s)/, 'skip'],
]

const PI_TEXT: Dec = { v: 31415926535897932n, scale: 16 }

function lexExpression(src: string): Tok[] | string {
  const out: Tok[] = []
  let s = src
  while (s !== '') {
    // 「的 N 次方」
    const pow = /^(?:的)?(负)?(.{1,8}?)次(?:方|幂)/.exec(s)
    if (pow && out.length > 0) {
      const times = pow[2].trim(), n = readNumber(times)
      if (n && n.length === times.length && n.d.scale === 0) { out.push({ t: 'pow', n: Number(n.d.v) * (pow[1] ? -1 : 1) }); s = s.slice(pow[0].length); continue }
    }
    const w = WORDS.find(([re]) => re.test(s))
    if (w) {
      const len = w[0].exec(s)![0].length, prev = out[out.length - 1]?.t
      if (w[1] === 'square') out.push({ t: 'pow', n: 2 })
      else if (w[1] === 'cube') out.push({ t: 'pow', n: 3 })
      else if (w[1] === 'π') out.push({ t: 'num', d: PI_TEXT, text: 'π' })
      else if (w[1] === 'sqrt') {
        // 「2025 的平方根」：根号提到前一个数或括号之前
        let at = out.length - 1, depth = 0
        for (; at >= 0; at--) { const t = out[at].t; if (t === ')') depth++; if (t === '(') depth--; if (depth === 0) break }
        if (at < 0) return '开方要写明开谁的方'
        out.splice(at, 0, { t: '√' })
      } else if (w[1] === 'neg') {
        const n = readNumber(s.slice(len))
        if (n) { const d = { v: -n.d.v, scale: n.d.scale }; out.push({ t: 'num', d, text: show(d) }); s = s.slice(len + n.length); continue }
        out.push({ t: '-' })
      } else if (w[1] !== 'skip' && !(w[1] === '再' && prev === undefined)) out.push({ t: w[1] } as Tok)
      s = s.slice(len)
      continue
    }
    const n = readNumber(s)
    if (!n) return `「${s.slice(0, 6)}」这里看不明白`
    out.push({ t: 'num', d: n.d, text: show(n.d) })
    s = s.slice(n.length)
  }
  return out
}

const num = (v: number): Ast => ({ k: 'num', d: { v: BigInt(v), scale: 0 }, text: String(v) })

function parseExpression(toks: Tok[]): Ast {
  let p = 0
  const peek = () => toks[p]?.t
  const PREC: Partial<Record<Tok['t'], number>> = { '+': 1, '-': 1, '*': 2, '/': 2, 分之: 3, '^': 4 }
  const postfix = (): Ast => {
    let e = atom()
    for (;;) {
      const t = toks[p]
      if (t?.t === 'pow') { e = { k: 'bin', op: '^', a: e, b: num(t.n) }; p++ }
      else if (t?.t === '!') { e = { k: 'fact', a: e }; p++ }
      else if (t?.t === '%') { e = { k: 'bin', op: '/', a: e, b: num(100) }; p++ }
      else return e
    }
  }
  const atom = (): Ast => {
    const t = toks[p++]
    if (!t) throw new Error('算式没有写完')
    if (t.t === 'num') return { k: 'num', d: t.d, text: t.text }
    if (t.t === '(') { const e = expr(0); if (peek() === ')') p++; return e }
    if (t.t === '√') return { k: 'sqrt', a: atom() }
    if (t.t === '百分之') return { k: 'bin', op: '/', a: atom(), b: num(100) }
    if (t.t === '-') { const a = expr(3); return a.k === 'num' && a.d.v > 0n && a.text !== 'π' ? { k: 'num', d: { v: -a.d.v, scale: a.d.scale }, text: `-${a.text}` } : { k: 'neg', a } }
    if (t.t === '+') return atom()
    throw new Error('算式里运算符的位置不对')
  }
  const expr = (min: number): Ast => {
    let a = postfix()
    for (;;) {
      const t = peek()
      if (t === undefined || t === ')') return a
      // 「三加四再乘五」：前面的先算完
      if (t === '再') { if (min > 0) return a; p++; continue }
      const op = t in PREC ? t : t === '(' || t === '√' || t === 'num' || t === '百分之' ? '*' : undefined
      if (op === undefined) throw new Error('算式里运算符的位置不对')
      if (t === 'num' && toks[p - 1]?.t === 'num' && (toks[p] as { text: string }).text !== 'π') throw new Error('两个数之间缺了运算符')
      const pr = PREC[op as Tok['t']]!
      if (pr < min || (min === 0 && pr === 0)) return a
      if (op === t) p++
      const b = expr(op === '^' ? pr : pr + 1)
      a = op === '分之' ? { k: 'bin', op: '/', a: b, b: a } : { k: 'bin', op: op as '+', a, b }
    }
  }
  const e = expr(0)
  if (p < toks.length) throw new Error('括号没有配对')
  return e
}

/** 「A 与 B 的和」之类 */
const RELATION = /^(.+?)(?:与|和|跟|同)(.+?)(?:的|之)(和|差|乘积|积|商)$/
const RELATION_OP: Record<string, string> = { 和: '+', 差: '-', 乘积: '*', 积: '*', 商: '/' }

function calculate(edict: string, body: string, rasterize: Rasterize): Job | EdictError {
  const range = /^从?\s*(.+?)\s*(?:一直)?(?:加到|累加到|到)\s*(.+?)\s*(?:的(?:和|总和|累加)|求和|之和|相加)?$/.exec(body)
  if (range && /加到|和|相加|累加/.test(body)) {
    const a = readNumber(range[1]), b = readNumber(range[2])
    if (a && b && a.length === range[1].length && b.length === range[2].length && a.d.scale === 0 && b.d.scale === 0) {
      const from = Number(a.d.v), to = Number(b.d.v)
      if (to <= from + 1) return { error: '后一个数要比前一个大些', hint: '例如：从 1 加到 100' }
      if ((from + to) * (to - from + 1) / 2 >= 2 ** 31 || to > 32767 * 2) return { error: '加到这么远，三十二面旗装不下了', hint: '例如：从 1 加到 60000' }
      return sumJob(edict, from, to, rasterize)
    }
  }
  const rel = RELATION.exec(body)
  const toks = lexExpression(rel ? `(${rel[1]})${RELATION_OP[rel[3]]}(${rel[2]})` : body)
  if (typeof toks === 'string') return { error: toks, hint: HINT }
  let e: Ast
  try { e = parseExpression(toks) } catch (err) { return { error: (err as Error).message, hint: '例如：算 12×(7+5)、√2025、2^20、10 的阶乘' } }
  const bad = objection(e)
  if (bad) return { error: bad, hint: '例如：算 2^100、20 的阶乘、1÷7' }
  if (Number.isNaN(approx(e)) && !/√/.test(write(e)) && !/÷/.test(write(e))) return { error: '这道算式没有意义', hint: HINT }
  if (write(e, '').length > EXPRESSION_MAX) return { error: `算式太长，最多 ${EXPRESSION_MAX} 个字`, hint: '分几次来算' }
  return calcJob(edict, e, rasterize)
}

// ───────────── 诏令 ─────────────

const SUPERSCRIPT: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' }

function normalize(text: string): string {
  return text
    .replace(/[⁻⁰¹²³⁴-⁹]+/g, (m) => `^${m.includes('⁻') ? '(' : ''}${[...m].map((c) => SUPERSCRIPT[c]).join('')}${m.includes('⁻') ? ')' : ''}`)
    .replace(/½/g, '(1/2)').replace(/¼/g, '(1/4)').replace(/¾/g, '(3/4)')
    .normalize('NFKC').replace(/[−–—﹣]/g, '-').replace(/\s+/g, ' ').trim()
}

const LEAD = /^(?:请|劳驾|麻烦|烦请|帮我|替我|给我|为我|我想|我要|让他们|让大军|命你|传令|下令|令|诏|来|一下|一个|看看|看|试试|试)(?=.)/
const TAIL = /(?:等于多少|等于几|等于啥|等于|是多少|是几|得多少|得几|多少|的结果|的值|一下|看看|吧|呢|啊|呀|吗|嘛|谢谢|[。.,，;；:：?？=~～…]|(?<![\d)零一二三四五六七八九十百千万]\s*)!)$/

function strip(s: string): string {
  let t = s
  for (;;) { const n = t.replace(LEAD, '').trim(); if (n === t || n === '') break; t = n }
  for (;;) { const n = t.replace(TAIL, '').trim(); if (n === t || n === '') break; t = n }
  return t
}

const QUOTES = /^[\s:：,，"'“”‘’「」『』《》]+|[\s"'“”‘’「」『』《》]+$/g

function write8(edict: string, rest: string, rasterize: Rasterize): Job | EdictError {
  const text = rest.replace(QUOTES, '').replace(/\s+/g, '')
  if (text === '') return { error: '要写什么字？', hint: '例如：书 大秦万年' }
  if ([...text].length > TEXT_MAX) return { error: `最多写 ${TEXT_MAX} 个字`, hint: `这里有 ${[...text].length} 个字` }
  return textJob(edict, text, rasterize)
}

/** 前 n 个质数里最大的那个 */
function nthPrime(n: number): number {
  const p: number[] = []
  for (let k = 2; p.length < n; k++) if (p.every((q) => q * q > k || k % q !== 0)) p.push(k)
  return p[n - 1]
}

export function compileEdict(text: string, rasterize: Rasterize): Job | EdictError {
  const edict = normalize(text)
  if (edict === '') return { error: '诏令是空的', hint: HINT }
  const s = strip(edict)

  // 书写放在最前，免得要写的字被当成别的命令
  const words = /^(?:书写|书|题字|题词|题|写字|写上|写下|写个|写)(.*)$/.exec(s)
  if (words && !/^(?:法|包)/.test(words[1])) return write8(edict, /^(?:书写|书|题字|题词|题|写字|写上|写下|写个|写)(.*)$/.exec(edict.replace(LEAD, '').trim())?.[1] ?? words[1], rasterize)

  if (/自检|自测|体检|检查|检验|self-?\s?test/i.test(s)) return selftestJob(edict, rasterize)
  if (/三日|三体|三颗?太阳|three-?\s?body/i.test(s) || s === '推演') return threeBodyJob(edict, rasterize)
  if (/斐波|费波|兔子|黄金螺[线旋]|fib/i.test(s)) return fibonacciJob(edict)
  if (/九九|乘法(?:口诀)?表|乘法口诀|口诀/.test(s)) return tableJob(edict, rasterize)
  if (/曼德|分形|朱利亚|茱莉亚|mandel|julia|fractal/i.test(s)) return mandelbrotJob(edict)
  if (/^(?:推演|演)?(?:一?场)?(?:生命|康威|生灭)|生命游戏|game of life|^life$/i.test(s)) return lifeJob(edict)

  if (/质数|素数|prime/i.test(s)) {
    const n = numbersIn(s.replace(/一下|一些|一列|一遍/g, '')), first = /前(.+?)个/.exec(s)
    let limit = n.length > 0 ? Math.max(...n) : 1000
    if (first && n.length > 0) {
      if (n[0] < 1 || n[0] > 1900) return { error: '最多列前 1900 个质数', hint: '例如：列出前 100 个质数' }
      limit = nthPrime(n[0])
    }
    if (limit < 2 || limit > PRIMES_MAX) return { error: limit < 2 ? '2 以下没有质数' : `一格一数，最多排得下 ${PRIMES_MAX} 个数`, hint: '例如：列质数 1000' }
    return primesJob(edict, limit, rasterize)
  }

  if (/排序|排一[次下]序|排队|排列|从小到大|从大到小|升序|降序|冒泡|\bsort\b/i.test(s)) {
    const all = signedNumbersIn(s.replace(/一下|一列|一排|一遍|一次|一些/g, ' '))
    if (all.length === 1) return { error: '只有一个数，不用排', hint: '例如：排序 38 5 91 12 77 3 64 20' }
    if (all.length > SORT_MAX) return { error: `最多排 ${SORT_MAX} 个数`, hint: `这里有 ${all.length} 个` }
    if (all.some((v) => !Number.isInteger(v) || Math.abs(v) > 9_999_999)) return { error: '排序只收七位以内的整数', hint: '例如：排序 38 5 91 12 77 3 64 20' }
    return sortJob(edict, all.length > 0 ? all : null, /从大到小|降序|倒序/.test(s))
  }

  const body = s.replace(/^(?:算一算|算一下|算算|算出|算|计算一下|计算|求一下|求出|求|列出|列)\s*/, '').replace(/^(?:一下|出)\s*/, '')
  if (/圆周率|π|派|^pi/i.test(body)) {
    const rest = /^.*[\d一二三四五六七八九十百].*(?:圆周率|π|派|pi)$/i.test(body) && !/位/.test(body) ? '×' : body.replace(/圆周率|π|派|pi/gi, ' ').replace(/小数点?后?|精确到|计算到|算到|求到|前|到|第|的|值|取|位数?|数字/g, ' ').trim()
    const n = rest === '' ? null : readNumber(rest)
    if (rest === '' || (n && n.length === rest.length && !/[+\-*/^×÷]/.test(rest))) {
      const digits = n ? Number(show(n.d)) : PI_DEFAULT
      if (!Number.isInteger(digits) || digits < 1 || digits > PI_MAX) return { error: `圆周率可求 1 到 ${PI_MAX} 位`, hint: '例如：求圆周率 100 位' }
      return piJob(edict, digits)
    }
  }
  if (!/[\d零〇一二两三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟π]/.test(body)) {
    return { error: /^(?:列|求|算|计算)/.test(s) ? '后面要写明算什么' : '听不懂这道诏令', hint: HINT }
  }
  return calculate(edict, body.replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').replace(/\s+/g, ' '), rasterize)
}
