import { Op, encode } from './isa.ts'
import { IO_DISK } from './types.ts'
import type { JobSegment } from './types.ts'

/**
 * 「令语」编译器：类 C 的整数语言，关键字用中文。
 *
 *   常 N = 10;            常量
 *   设 x;  设 a[100];      全局变量与数组（数组可由外部填初值）
 *   法 加倍(n) { 归 n * 2; }
 *   若 (…) {…} 否则 {…}   当 (…) {…}   循 (设 i = 0; i < N; i += 1) {…}   止;  续;
 *   录(x);  把 x 交给文吏     报错(3);  报错停机     收兵;  停机     内存[p]  直接按地址存取
 *
 * 不支持递归：每个局部变量固定占一个寄存器或一个内存字。
 */

type Tok = { k: 'num' | 'id' | 'op' | 'end'; v: string; line: number }

type Expr =
  | { t: 'num'; v: number }
  | { t: 'var'; n: string }
  | { t: 'idx'; n: string | null; i: Expr }
  | { t: 'bin'; op: string; a: Expr; b: Expr }
  | { t: 'call'; f: string; args: Expr[] }
  | { t: 'pick'; c: Expr; a: Expr; b: Expr }

type Stmt =
  | { t: 'let'; n: string; e: Expr | null }
  | { t: 'set'; to: Expr; e: Expr }
  | { t: 'if'; c: Expr; a: Stmt[]; b: Stmt[] }
  | { t: 'loop'; c: Expr; body: Stmt[]; step: Stmt | null }
  | { t: 'break' } | { t: 'continue' } | { t: 'halt' }
  | { t: 'trap'; v: number }
  | { t: 'ret'; e: Expr | null }
  | { t: 'expr'; e: Expr }

interface Func { name: string; params: string[]; body: Stmt[]; asm: string[] | null; uses: number[] }

const KEYWORDS: Record<string, string> = {
  常: 'const', 设: 'var', 法: 'func', 若: 'if', 否则: 'else', 当: 'while', 循: 'for', 止: 'break', 续: 'continue', 归: 'return', 收兵: 'halt', 报错: 'trap', 内存: 'mem', 录: 'emit',
}

function lex(src: string): Tok[] {
  const out: Tok[] = []
  const re = /\s+|\/\/[^\n]*|(0x[0-9a-fA-F]+|\d+)|([\p{L}_][\p{L}\p{N}_]*)|(>>>=|<<=|>>=|>>>|<<|>>|<=|>=|==|!=|&&|\|\||[-+*\/%&|^]=|[-+*\/%&|^~!<>=(){}\[\],;?:])/uy
  let line = 1
  while (re.lastIndex < src.length) {
    const at = re.lastIndex, m = re.exec(src)
    if (!m) throw new Error(`第 ${line} 行有不认得的字：${src.slice(at, at + 8)}`)
    if (m[1]) out.push({ k: 'num', v: m[1], line })
    else if (m[2]) out.push({ k: 'id', v: KEYWORDS[m[2]] ?? m[2], line })
    else if (m[3]) out.push({ k: 'op', v: m[3], line })
    for (const c of m[0]) if (c === '\n') line++
  }
  out.push({ k: 'end', v: '', line })
  return out
}

const PREC: Record<string, number> = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '>>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
}
const RUNTIME_OF: Record<string, string> = { '*': '乘', '/': '除', '%': '余' }

function fold(op: string, a: number, b: number): number | null {
  switch (op) {
    case '+': return (a + b) | 0
    case '-': return (a - b) | 0
    case '*': return Math.imul(a, b)
    case '/': return b === 0 ? null : (a / b) | 0
    case '%': return b === 0 ? null : a % b
    case '&': return a & b
    case '|': return a | b
    case '^': return a ^ b
    case '<<': return a << b
    case '>>': return a >> b
    case '>>>': return (a >>> b) | 0
  }
  return null
}

function bin(op: string, a: Expr, b: Expr): Expr {
  if (a.t === 'num' && b.t === 'num') {
    const v = fold(op, a.v, b.v)
    if (v !== null) return { t: 'num', v }
  }
  if (op === '*') {
    if (a.t === 'num') [a, b] = [b, a]
    if (b.t === 'num' && b.v > 0) {
      // 乘以常数拆成移位与加减
      const bits: number[] = []
      for (let i = 0; i < 31; i++) if ((b.v >>> i) & 1) bits.push(i)
      if (bits.length === 1) return bits[0] === 0 ? a : { t: 'bin', op: '<<', a, b: { t: 'num', v: bits[0] } }
      if (bits.length === 2 && a.t === 'var') {
        const sh = (n: number): Expr => (n === 0 ? a : { t: 'bin', op: '<<', a, b: { t: 'num', v: n } })
        return { t: 'bin', op: '+', a: sh(bits[1]), b: sh(bits[0]) }
      }
    }
  }
  if (op === '/' && b.t === 'num' && b.v === 1) return a
  if (op in RUNTIME_OF) return { t: 'call', f: RUNTIME_OF[op], args: [a, b] }
  return { t: 'bin', op, a, b }
}

class Parser {
  private readonly toks: Tok[]
  private p = 0
  readonly consts: Map<string, number>
  readonly globals = new Map<string, number>()
  readonly funcs = new Map<string, Func>()

  constructor(src: string, consts: Record<string, number>) {
    this.toks = lex(src)
    this.consts = new Map(Object.entries(consts))
  }

  private get cur(): Tok { return this.toks[this.p] }
  private fail(msg: string): never { throw new Error(`第 ${this.cur.line} 行：${msg}（见「${this.cur.v}」）`) }
  private is(v: string): boolean { return this.cur.k !== 'num' && this.cur.v === v }
  private eat(v: string): boolean { if (this.is(v)) { this.p++; return true } return false }
  private need(v: string): void { if (!this.eat(v)) this.fail(`此处应为 ${v}`) }
  private ident(): string { if (this.cur.k !== 'id') this.fail('此处应为名字'); return this.toks[this.p++].v }
  private constant(): number { const e = this.expr(); if (e.t !== 'num') this.fail('此处应为常数'); return (e as { v: number }).v }

  program(): void {
    while (this.cur.k !== 'end') {
      if (this.eat('const')) {
        do { const n = this.ident(); this.need('='); this.consts.set(n, this.constant()) } while (this.eat(','))
        this.need(';')
      } else if (this.eat('var')) {
        do {
          const n = this.ident()
          let size = 0
          if (this.eat('[')) { size = this.constant(); this.need(']') }
          this.globals.set(n, size)
        } while (this.eat(','))
        this.need(';')
      } else if (this.eat('func')) {
        const name = this.ident(), params: string[] = []
        this.need('(')
        if (!this.is(')')) do params.push(this.ident()); while (this.eat(','))
        this.need(')')
        this.funcs.set(name, { name, params, body: this.block(), asm: null, uses: [] })
      } else this.fail('此处应为 常、设 或 法')
    }
  }

  private block(): Stmt[] {
    const out: Stmt[] = []
    this.need('{')
    while (!this.eat('}')) out.push(...this.stmt())
    return out
  }

  private body(): Stmt[] { return this.is('{') ? this.block() : this.stmt() }

  private simple(): Stmt[] {
    if (this.eat('var')) {
      const out: Stmt[] = []
      do { const n = this.ident(); out.push({ t: 'let', n, e: this.eat('=') ? this.expr() : null }) } while (this.eat(','))
      return out
    }
    const to = this.expr()
    const op = this.cur.v
    if (this.cur.k === 'op' && (op === '=' || /^([-+*\/%&|^]|<<|>>>?)=$/.test(op)) && op !== '==') {
      this.p++
      if (to.t !== 'var' && to.t !== 'idx') this.fail('等号左边不能存放')
      const e = this.expr()
      return [{ t: 'set', to, e: op === '=' ? e : bin(op.slice(0, -1), to, e) }]
    }
    return [{ t: 'expr', e: to }]
  }

  private stmt(): Stmt[] {
    if (this.eat(';')) return []
    if (this.is('{')) return this.block()
    if (this.eat('if')) {
      this.need('('); const c = this.expr(); this.need(')')
      const a = this.body()
      return [{ t: 'if', c, a, b: this.eat('else') ? this.body() : [] }]
    }
    if (this.eat('while')) {
      this.need('('); const c = this.expr(); this.need(')')
      return [{ t: 'loop', c, body: this.body(), step: null }]
    }
    if (this.eat('for')) {
      this.need('('); const init = this.is(';') ? [] : this.simple(); this.need(';')
      const c: Expr = this.is(';') ? { t: 'num', v: 1 } : this.expr(); this.need(';')
      const step = this.is(')') ? null : this.simple()[0]; this.need(')')
      return [...init, { t: 'loop', c, body: this.body(), step }]
    }
    let s: Stmt[]
    if (this.eat('break')) s = [{ t: 'break' }]
    else if (this.eat('continue')) s = [{ t: 'continue' }]
    else if (this.eat('halt')) s = [{ t: 'halt' }]
    else if (this.eat('trap')) { this.need('('); s = [{ t: 'trap', v: this.constant() }]; this.need(')') }
    else if (this.eat('return')) s = [{ t: 'ret', e: this.is(';') ? null : this.expr() }]
    else if (this.eat('emit')) { this.need('('); const e = this.expr(); this.need(')'); s = [{ t: 'set', to: { t: 'idx', n: null, i: { t: 'num', v: IO_DISK } }, e }] }
    else s = this.simple()
    this.need(';')
    return s
  }

  private expr(min = 0): Expr {
    let a = this.unary()
    for (;;) {
      if (min === 0 && this.eat('?')) {
        const yes = this.expr(); this.need(':'); const no = this.expr()
        return a.t === 'num' ? (a.v !== 0 ? yes : no) : { t: 'pick', c: a, a: yes, b: no }
      }
      const op = this.cur.v, pr = this.cur.k === 'op' ? PREC[op] : undefined
      if (pr === undefined || pr < min) return a
      this.p++
      a = bin(op, a, this.expr(pr + 1))
    }
  }

  private unary(): Expr {
    if (this.eat('-')) return bin('-', { t: 'num', v: 0 }, this.unary())
    if (this.eat('~')) return bin('^', this.unary(), { t: 'num', v: -1 })
    if (this.eat('!')) return bin('==', this.unary(), { t: 'num', v: 0 })
    if (this.eat('(')) { const e = this.expr(); this.need(')'); return e }
    const tok = this.cur
    if (tok.k === 'num') { this.p++; return { t: 'num', v: Number(tok.v) | 0 } }
    if (tok.k !== 'id') this.fail('此处应为算式')
    this.p++
    const n = tok.v
    if (this.eat('(')) {
      const args: Expr[] = []
      if (!this.is(')')) do args.push(this.expr()); while (this.eat(','))
      this.need(')')
      return { t: 'call', f: n, args }
    }
    if (this.eat('[')) { const i = this.expr(); this.need(']'); return { t: 'idx', n: n === 'mem' ? null : n, i } }
    const c = this.consts.get(n)
    return c !== undefined ? { t: 'num', v: c } : { t: 'var', n }
  }
}

// ───────────── 机器码 ─────────────

type Imm = number | { sym: string; add: number }
interface Ins { op: Op; rd: number; ra: number; rb: number; imm: Imm | null }
type Line = Ins | { label: string }

const isLabel = (l: Line): l is { label: string } => 'label' in l
const small = (v: number) => v >= -32768 && v <= 32767
const TEMPS = [1, 2, 3]
const HOMES = [4, 5, 6, 7]
const BRANCH: Record<string, [Op, boolean]> = { '==': [Op.BEQ, false], '!=': [Op.BNE, false], '<': [Op.BLT, false], '>=': [Op.BGE, false], '>': [Op.BLT, true], '<=': [Op.BGE, true] }
const NEGATE: Record<string, string> = { '==': '!=', '!=': '==', '<': '>=', '>=': '<', '>': '<=', '<=': '>' }
const ALU: Record<string, Op> = { '+': Op.ADD, '-': Op.SUB, '&': Op.AND, '|': Op.OR, '^': Op.XOR, '<<': Op.SHL, '>>': Op.SAR, '>>>': Op.SHR }
const isCompare = (op: string) => op in BRANCH || op === '&&' || op === '||'

const hasCall = (e: Expr): boolean => e.t === 'call' || (e.t === 'pick' && (hasCall(e.c) || hasCall(e.a) || hasCall(e.b))) || (e.t === 'idx' && hasCall(e.i)) || (e.t === 'bin' && (hasCall(e.a) || hasCall(e.b)))
/** 求值要占几个临时寄存器 */
const demand = (e: Expr): number => {
  if (e.t === 'num' || e.t === 'var') return 1
  if (e.t === 'idx') return demand(e.i)
  if (e.t === 'call') return 3
  if (e.t === 'pick') return Math.max(demand(e.c), demand(e.a), demand(e.b))
  const a = demand(e.a), b = e.b.t === 'num' && small(e.b.v) ? 0 : demand(e.b)
  return a === b ? a + 1 : Math.max(a, b)
}

/** 一段令语函数译成机器码 */
class FuncGen {
  readonly out: Line[] = []
  private readonly live = new Set<number>()
  private readonly loops: { brk: string; cont: string }[] = []
  private static serial = 0
  readonly f: Func
  readonly home: Map<string, number>
  readonly globals: ReadonlyMap<string, number>
  readonly pool: Map<number, string>
  readonly funcs: ReadonlyMap<string, Func>
  private readonly epilogue: string

  constructor(f: Func, home: Map<string, number>, globals: ReadonlyMap<string, number>, funcs: ReadonlyMap<string, Func>, pool: Map<number, string>) {
    this.f = f
    this.home = home
    this.globals = globals
    this.funcs = funcs
    this.pool = pool
    this.epilogue = this.label()
  }

  private label(): string { return `L${FuncGen.serial++}` }
  private emit(op: Op, rd: number, ra: number, rb: number, imm: Imm | null = null): void { this.out.push({ op, rd, ra, rb, imm }) }
  private place(label: string): void { this.out.push({ label }) }
  private jump(label: string): void { this.emit(Op.JMP, 0, 0, 0, { sym: label, add: 0 }) }

  private alloc(): number {
    for (const t of TEMPS) if (!this.live.has(t)) { this.live.add(t); return t }
    throw new Error(`「${this.f.name}」里有算式太长，请拆成两步`)
  }
  private free(r: number): void { this.live.delete(r) }

  private slot(n: string): Imm {
    if (this.home.has(n)) return { sym: `v:${this.f.name}:${n}`, add: 0 }
    if (this.globals.has(n)) return { sym: `g:${n}`, add: 0 }
    throw new Error(`「${this.f.name}」里没有交代过「${n}」`)
  }
  private homeReg(n: string): number { return this.home.get(n) ?? 0 }

  private constant(d: number, v: number): void {
    if (small(v)) { this.emit(Op.ADD, d, 0, 0, v); return }
    let sym = this.pool.get(v)
    if (sym === undefined) this.pool.set(v, (sym = `k:${v}`))
    this.emit(Op.LD, d, 0, 0, { sym, add: 0 })
  }

  /** 求值，返回所在寄存器。变量若住在寄存器里就直接用它 */
  private value(e: Expr): number {
    if (e.t === 'num' && e.v === 0) return 0
    if (e.t === 'var') { const h = this.homeReg(e.n); if (h > 0) return h }
    const t = this.alloc()
    this.into(e, t)
    return t
  }

  /** 求值到寄存器 d。d 若是变量的家，写入只发生在最后一步 */
  private into(e: Expr, d: number): void {
    const temp = d <= 3
    switch (e.t) {
      case 'num': this.constant(d, e.v); return
      case 'var': {
        const h = this.homeReg(e.n)
        // 光写数组名就是它的首地址
        if (!this.home.has(e.n) && (this.globals.get(e.n) ?? 0) > 0) { this.emit(Op.ADD, d, 0, 0, this.slot(e.n)); return }
        if (h > 0) { if (h !== d) this.emit(Op.ADD, d, h, 0, 0) } else this.emit(Op.LD, d, 0, 0, this.slot(e.n))
        return
      }
      case 'idx': {
        const [base, off] = this.address(e, temp ? d : null)
        this.emit(Op.LD, d, base, 0, off)
        if (base !== d) this.free(base)
        return
      }
      case 'call': this.call(e, d); return
      case 'pick': {
        const no = this.label(), end = this.label(), held = temp && this.live.delete(d)
        this.cond(e.c, null, no)
        if (held) this.live.add(d)
        this.into(e.a, d)
        this.jump(end)
        this.place(no)
        this.into(e.b, d)
        this.place(end)
        return
      }
      case 'bin': {
        if (isCompare(e.op)) {
          const yes = this.label(), end = this.label()
          this.cond(e, yes, null)
          this.emit(Op.ADD, d, 0, 0, 0)
          this.jump(end)
          this.place(yes)
          this.emit(Op.ADD, d, 0, 0, 1)
          this.place(end)
          return
        }
        let { a, b } = e
        let op = ALU[e.op]
        if (a.t === 'num' && (op === Op.ADD || op === Op.AND || op === Op.OR || op === Op.XOR)) [a, b] = [b, a]
        if (b.t === 'num' && small(b.v) && small(-b.v)) {
          const r = this.operand(a, temp ? d : null)
          if (op === Op.SUB) { op = Op.ADD; b = { t: 'num', v: -b.v } }
          this.emit(op, d, r, 0, b.v)
          if (r !== d) this.free(r)
          return
        }
        const swap = demand(b) > demand(a) || (hasCall(b) && !hasCall(a))
        const first = this.operand(swap ? b : a, temp ? d : null)
        const second = this.value(swap ? a : b)
        this.emit(op, d, swap ? second : first, swap ? first : second)
        if (first !== d) this.free(first)
        if (second !== d) this.free(second)
      }
    }
  }

  /** 同 value，但临时值优先放进 d */
  private operand(e: Expr, d: number | null): number {
    if (e.t === 'num' && e.v === 0) return 0
    if (e.t === 'var' && this.homeReg(e.n) > 0) return this.homeReg(e.n)
    if (d === null) return this.value(e)
    this.into(e, d)
    return d
  }

  private address(e: { n: string | null; i: Expr }, d: number | null): [number, Imm] {
    let i = e.i, add = 0
    if (i.t === 'bin' && i.op === '+' && i.b.t === 'num') { add = i.b.v; i = i.a }
    else if (i.t === 'bin' && i.op === '-' && i.b.t === 'num') { add = -i.b.v; i = i.a }
    if (i.t === 'num') { add += i.v; i = { t: 'num', v: 0 } }
    if (e.n !== null && !this.globals.has(e.n)) throw new Error(`「${this.f.name}」里没有交代过数组「${e.n}」`)
    const off: Imm = e.n === null ? (add << 16) >> 16 : { sym: `g:${e.n}`, add }
    return [this.operand(i, d), off]
  }

  /** 第四个以后的参数放在固定的内存字里，求参数时若又绕进同一段程序就会被盖掉 */
  private leadsTo(e: Expr, target: string): boolean {
    const seen = new Set<string>(), queue = [...callsIn(e)]
    for (let n = queue.pop(); n !== undefined; n = queue.pop()) {
      if (n === target) return true
      const g = this.funcs.get(n)
      if (g && !seen.has(n)) { seen.add(n); queue.push(...callees(g)) }
    }
    return false
  }

  /** 调用。正被占用的临时寄存器先压栈，归来后取回 */
  private call(e: { f: string; args: Expr[] }, d: number): void {
    const f = this.funcs.get(e.f)
    if (!f) throw new Error(`「${this.f.name}」用到了没有写过的「${e.f}」`)
    if (f.params.length !== e.args.length) throw new Error(`「${e.f}」要 ${f.params.length} 个数，给了 ${e.args.length} 个`)
    if (f.params.length > 3 && e.args.some((a) => this.leadsTo(a, f.name))) throw new Error(`「${this.f.name}」里「${e.f}」的参数又用到「${e.f}」，请拆成两步`)
    const before = [...this.live], held = before.filter((t) => t !== d)
    for (const t of held) this.emit(Op.PUSH, 0, 0, t)
    this.live.clear()
    e.args.forEach((a, i) => {
      if (i < 3) return
      const r = this.value(a)
      this.emit(Op.ST, 0, 0, r, { sym: `v:${f.name}:${f.params[i]}`, add: 0 })
      this.free(r)
    })
    const order = e.args.slice(0, 3).map((a, i) => ({ a, i, need: demand(a) + (hasCall(a) ? 10 : 0) })).sort((p, q) => q.need - p.need || p.i - q.i)
    for (const { a, i } of order) {
      this.live.add(i + 1)
      this.into(a, i + 1)
    }
    this.emit(Op.CALL, 0, 0, 0, { sym: `f:${f.name}`, add: 0 })
    if (d !== 1) this.emit(Op.ADD, d, 1, 0, 0)
    for (const t of held.reverse()) this.emit(Op.POP, t, 0, 0)
    this.live.clear()
    for (const t of before) this.live.add(t)
  }

  /** 条件成立去 yes，不成立去 no；为 null 的一侧直接往下走 */
  private cond(e: Expr, yes: string | null, no: string | null): void {
    if (e.t === 'num') { if (e.v !== 0) { if (yes) this.jump(yes) } else if (no) this.jump(no); return }
    if (e.t === 'bin' && (e.op === '&&' || e.op === '||')) {
      const and = e.op === '&&', skip = this.label()
      if (and) this.cond(e.a, null, no ?? skip)
      else this.cond(e.a, yes ?? skip, null)
      this.cond(e.b, yes, no)
      this.place(skip)
      return
    }
    const cmp = e.t === 'bin' && e.op in BRANCH ? e : { op: '!=', a: e, b: { t: 'num', v: 0 } as Expr }
    if (cmp.op === '==' && cmp.b.t === 'num' && cmp.b.v === 0 && cmp.a.t === 'bin' && isCompare(cmp.a.op)) { this.cond(cmp.a, no, yes); return }
    const go = (op: string, to: string) => {
      const [code, flip] = BRANCH[op]
      const swap = demand(cmp.b) > demand(cmp.a) || (hasCall(cmp.b) && !hasCall(cmp.a))
      const p = this.value(swap ? cmp.b : cmp.a), q = this.value(swap ? cmp.a : cmp.b)
      const [a, b] = swap ? [q, p] : [p, q]
      this.emit(code, 0, flip ? b : a, flip ? a : b, { sym: to, add: 0 })
      this.free(p)
      this.free(q)
    }
    if (yes) { go(cmp.op, yes); if (no) this.jump(no) } else if (no) go(NEGATE[cmp.op], no)
  }

  private stmts(list: Stmt[]): void { for (const s of list) { this.stmt(s); this.live.clear() } }

  private stmt(s: Stmt): void {
    switch (s.t) {
      case 'let': if (s.e) this.assign({ t: 'var', n: s.n }, s.e); return
      case 'set': this.assign(s.to, s.e); return
      case 'expr': this.value(s.e); return
      case 'halt': this.emit(Op.HALT, 0, 0, 0); return
      case 'trap': this.emit(Op.TRAP, 0, 0, 0, s.v); return
      case 'break': this.jump(this.loops[this.loops.length - 1].brk); return
      case 'continue': this.jump(this.loops[this.loops.length - 1].cont); return
      case 'ret': if (s.e) { this.live.add(1); this.into(s.e, 1) } this.jump(this.epilogue); return
      case 'if': {
        const no = this.label(), end = this.label()
        this.cond(s.c, null, no)
        this.live.clear()
        this.stmts(s.a)
        if (s.b.length > 0) { this.jump(end); this.place(no); this.stmts(s.b); this.place(end) } else this.place(no)
        return
      }
      case 'loop': {
        const top = this.label(), cont = this.label(), brk = this.label(), test = this.label()
        if (!(s.c.t === 'num' && s.c.v !== 0)) this.jump(test)
        this.place(top)
        this.loops.push({ brk, cont })
        this.stmts(s.body)
        this.loops.pop()
        this.place(cont)
        if (s.step) { this.stmt(s.step); this.live.clear() }
        this.place(test)
        this.cond(s.c, top, null)
        this.place(brk)
      }
    }
  }

  private assign(to: Expr, e: Expr): void {
    if (to.t === 'var') {
      const h = this.homeReg(to.n)
      if (h > 0) { this.into(e, h); return }
      const slot = this.slot(to.n), r = this.value(e)
      this.emit(Op.ST, 0, 0, r, slot)
      return
    }
    if (to.t !== 'idx') return
    const early = demand(to.i) > demand(e) && !hasCall(e)
    if (early) {
      const [base, off] = this.address(to, null)
      const r = this.value(e)
      this.emit(Op.ST, 0, base, r, off)
    } else {
      const r = this.value(e)
      const [base, off] = this.address(to, null)
      this.emit(Op.ST, 0, base, r, off)
    }
  }

  compile(saves: number[]): Line[] {
    const { f } = this
    this.place(`f:${f.name}`)
    saves.forEach((r) => this.emit(Op.ST, 0, 0, r, { sym: `s:${f.name}:${r}`, add: 0 }))
    if (f.asm) this.out.push(...assemble(f.asm, f.name, this.epilogue))
    else {
      f.params.forEach((p, i) => {
        const h = this.homeReg(p)
        if (i < 3) { if (h > 0) this.emit(Op.ADD, h, i + 1, 0, 0); else this.emit(Op.ST, 0, 0, i + 1, this.slot(p)) }
        else if (h > 0) this.emit(Op.LD, h, 0, 0, this.slot(p))
      })
      this.stmts(f.body)
    }
    this.place(this.epilogue)
    saves.forEach((r) => this.emit(Op.LD, r, 0, 0, { sym: `s:${f.name}:${r}`, add: 0 }))
    this.emit(Op.RET, 0, 0, 0)
    return this.out
  }
}

/** 汇编：每行一条，标号以冒号结尾。寄存器 r0–r7，参数在 r1–r3，返回值在 r1 */
function assemble(lines: readonly string[], scope: string, exit: string): Line[] {
  const out: Line[] = []
  const reg = (t: string) => { if (!/^r[0-7]$/.test(t)) throw new Error(`${scope}：不是寄存器 ${t}`); return Number(t[1]) }
  const lab = (t: string): Imm => ({ sym: t === 'end' ? exit : `${scope}.${t}`, add: 0 })
  for (const raw of lines) {
    const text = raw.replace(/\/\/.*/, '').trim()
    if (text === '') continue
    if (text.endsWith(':')) { out.push({ label: `${scope}.${text.slice(0, -1)}` }); continue }
    const [name, ...a] = text.split(/[\s,\[\]+]+/).filter((t) => t !== '')
    const op = Op[name as keyof typeof Op]
    if (op === undefined) throw new Error(`${scope}：没有这种军令 ${text}`)
    const second = (t: string): [number, Imm | null] => (/^r[0-7]$/.test(t) ? [reg(t), null] : /^-?\d+$/.test(t) ? [0, Number(t)] : [0, { sym: `g:${t}`, add: 0 }])
    const ins: Ins = { op, rd: 0, ra: 0, rb: 0, imm: null }
    if (op >= Op.ADD && op <= Op.SAR) { ins.rd = reg(a[0]); ins.ra = reg(a[1]); [ins.rb, ins.imm] = second(a[2]) }
    else if (op === Op.LD) { ins.rd = reg(a[0]); ins.ra = reg(a[1]); [ins.rb, ins.imm] = second(a[2] ?? '0') }
    else if (op === Op.ST) { ins.ra = reg(a[0]); ins.imm = second(a[1])[1]; ins.rb = reg(a[2]) }
    else if (op === Op.PUSH) ins.rb = reg(a[0])
    else if (op === Op.POP) ins.rd = reg(a[0])
    else if (op === Op.JMP) ins.imm = lab(a[0])
    else if (op === Op.CALL) ins.imm = { sym: `f:${a[0]}`, add: 0 }
    else if (op >= Op.BEQ) { ins.ra = reg(a[0]); ins.rb = reg(a[1]); ins.imm = lab(a[2]) }
    else if (op === Op.TRAP) ins.imm = Number(a[0])
    out.push(ins)
  }
  return out
}

/** 运行时库里的一段汇编。uses 为用到的 r4–r7 */
export interface AsmFunc { params: string[]; uses: number[]; code: string }

export interface Program {
  entry: number
  segments: JobSegment[]
  codeWords: number
  symbols: Map<string, number>
}

function callsIn(e: Expr | null, out = new Set<string>()): Set<string> {
  if (!e) return out
  if (e.t === 'call') { out.add(e.f); e.args.forEach((a) => callsIn(a, out)) }
  else if (e.t === 'idx') callsIn(e.i, out)
  else if (e.t === 'bin' || e.t === 'pick') { callsIn(e.a, out); callsIn(e.b, out); if (e.t === 'pick') callsIn(e.c, out) }
  return out
}

const callees = (f: Func): Set<string> => {
  const out = new Set<string>()
  const ex = (e: Expr | null): void => { callsIn(e, out) }
  const st = (l: Stmt[]): void => l.forEach((s) => {
    if (s.t === 'let' || s.t === 'ret' || s.t === 'expr') ex(s.e)
    else if (s.t === 'set') { ex(s.to); ex(s.e) }
    else if (s.t === 'if') { ex(s.c); st(s.a); st(s.b) }
    else if (s.t === 'loop') { ex(s.c); st(s.body); if (s.step) st([s.step]) }
  })
  st(f.body)
  f.asm?.forEach((l) => { const m = /CALL\s+(\S+)/.exec(l); if (m) out.add(m[1]) })
  return out
}

/** 局部变量按「用得多、循环里用得更多」争四个长住寄存器 */
function weigh(f: Func): { names: string[]; weight: Map<string, number> } {
  const weight = new Map<string, number>()
  const names = [...f.params]
  const hit = (n: string, w: number) => weight.set(n, (weight.get(n) ?? 0) + w)
  const ex = (e: Expr | null, w: number): void => {
    if (!e) return
    if (e.t === 'var') hit(e.n, w)
    else if (e.t === 'idx') ex(e.i, w)
    else if (e.t === 'call') e.args.forEach((a) => ex(a, w))
    else if (e.t === 'bin') { ex(e.a, w); ex(e.b, w) }
    else if (e.t === 'pick') { ex(e.c, w); ex(e.a, w * 0.6); ex(e.b, w * 0.6) }
  }
  const st = (l: Stmt[], w: number): void => l.forEach((s) => {
    if (s.t === 'let') { if (!names.includes(s.n)) names.push(s.n); if (s.e) { hit(s.n, w); ex(s.e, w) } }
    else if (s.t === 'set') { ex(s.to, w); ex(s.e, w) }
    else if (s.t === 'ret' || s.t === 'expr') ex(s.e, w)
    else if (s.t === 'if') { ex(s.c, w); st(s.a, w * 0.6); st(s.b, w * 0.6) }
    else if (s.t === 'loop') { ex(s.c, w * 8); st(s.body, w * 8); if (s.step) st([s.step], w * 8) }
  })
  st(f.body, 1)
  return { names, weight }
}

export interface CompileOptions {
  library: Record<string, AsmFunc>
  prelude: string
  consts?: Record<string, number>
  /** 数组初值，数组须在源程序里声明过 */
  data?: Record<string, ArrayLike<number>>
}

export function compile(source: string, opt: CompileOptions): Program {
  const pre = new Parser(opt.prelude, opt.consts ?? {})
  pre.program()
  const main = new Parser(source, Object.fromEntries(pre.consts))
  main.program()
  const sizes = new Map([...pre.globals, ...main.globals])
  const funcs = new Map<string, Func>([...pre.funcs, ...main.funcs])
  for (const [name, a] of Object.entries(opt.library)) funcs.set(name, { name, params: a.params, body: [], asm: a.code.split('\n'), uses: a.uses })

  // 只收用得到的函数；调用者在前
  const order: Func[] = []
  const mark = new Map<string, 1 | 2>()
  const visit = (name: string): void => {
    if (mark.get(name) === 2) return
    if (mark.get(name) === 1) throw new Error(`「${name}」绕回来调用了自己，令语不许这样写`)
    const f = funcs.get(name)
    if (!f) throw new Error(`没有写过「${name}」`)
    mark.set(name, 1)
    for (const c of callees(f)) visit(c)
    mark.set(name, 2)
    order.unshift(f)
  }
  visit('主')

  const homes = new Map<string, Map<string, number>>()
  const above = new Map<string, Set<number>>(order.map((f) => [f.name, new Set<number>()]))
  const saves = new Map<string, number[]>()
  for (const f of order) {
    const busy = above.get(f.name)!
    const home = new Map<string, number>()
    let used = f.uses
    if (!f.asm) {
      const { names, weight } = weigh(f)
      const regs = [...HOMES].sort((p, q) => Number(busy.has(p)) - Number(busy.has(q)) || p - q)
      for (const n of names) home.set(n, 0)
      const hot = names.filter((n) => (weight.get(n) ?? 0) > 2).sort((p, q) => weight.get(q)! - weight.get(p)!).slice(0, 4)
      hot.forEach((n, i) => home.set(n, regs[i]))
      used = hot.map((_, i) => regs[i])
    }
    homes.set(f.name, home)
    saves.set(f.name, used.filter((r) => busy.has(r)))
    for (const c of callees(f)) for (const r of [...busy, ...used]) above.get(c)!.add(r)
  }

  const globals = new Map<string, number>()
  for (const [n, size] of sizes) globals.set(n, size)
  const pool = new Map<number, string>()
  const lines: Line[] = [
    { op: Op.CALL, rd: 0, ra: 0, rb: 0, imm: { sym: 'f:主', add: 0 } },
    { op: Op.HALT, rd: 0, ra: 0, rb: 0, imm: null },
  ]
  for (const f of order) lines.push(...new FuncGen(f, homes.get(f.name)!, globals, funcs, pool).compile(saves.get(f.name)!))

  // 去掉跳到下一行的 JMP
  const code: Line[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (!isLabel(l) && l.op === Op.JMP && l.imm !== null && typeof l.imm !== 'number') {
      let k = i + 1, useless = false
      for (; k < lines.length; k++) { const n = lines[k]; if (!isLabel(n)) break; if (n.label === l.imm.sym) useless = true }
      if (useless) continue
    }
    code.push(l)
  }

  const symbols = new Map<string, number>()
  let at = 0
  for (const l of code) if (isLabel(l)) symbols.set(l.label, at); else at++
  const codeWords = at
  for (const [v, sym] of pool) { symbols.set(sym, at++); void v }
  for (const f of order) {
    for (const [n, h] of homes.get(f.name)!) if (h === 0 || f.params.indexOf(n) >= 3) symbols.set(`v:${f.name}:${n}`, at++)
    for (const r of saves.get(f.name)!) symbols.set(`s:${f.name}:${r}`, at++)
  }
  for (const [n, size] of sizes) if (size === 0) symbols.set(`g:${n}`, at++)
  const head = at
  for (const [n, size] of sizes) if (size > 0) { symbols.set(`g:${n}`, at); at += size }
  if (at > 0xf000) throw new Error(`程序太大：要 ${at} 个字`)

  const words = new Uint32Array(head)
  let pc = 0
  for (const l of code) {
    if (isLabel(l)) continue
    let imm = 0
    if (l.imm !== null) {
      if (typeof l.imm === 'number') imm = l.imm
      else {
        const v = symbols.get(l.imm.sym)
        if (v === undefined) throw new Error(`找不到 ${l.imm.sym}`)
        imm = v + l.imm.add
      }
    }
    words[pc++] = encode(l.op, l.rd, l.ra, l.rb, imm, l.imm !== null && l.op < Op.CALL && l.op !== Op.TRAP)
  }
  for (const [v, sym] of pool) words[symbols.get(sym)!] = v
  const segments: JobSegment[] = [{ addr: 0, data: words }]
  for (const [n, d] of Object.entries(opt.data ?? {})) {
    const addr = symbols.get(`g:${n}`), size = sizes.get(n)
    if (addr === undefined || size === undefined) throw new Error(`没有交代过数组「${n}」`)
    if (d.length > Math.max(1, size)) throw new Error(`数组「${n}」放不下 ${d.length} 个字`)
    segments.push({ addr, data: Uint32Array.from(d) })
  }
  return { entry: 0, segments, codeWords, symbols }
}
