import { Cell } from './layout.ts'
import { Gate } from './types.ts'

const { AND, OR, NAND, XOR, NOT, TRI, BUF } = Gate

/** 远侧（堆栈、演算）与近侧（寄存器、号令）每一位占的行数 */
export const FAR = 19
export const NEAR = 16
/** 近侧、远侧两条门带的高度：译码器与控制线驱动 */
export const NEAR_STRIP = 92
export const FAR_STRIP = 44

/** 远侧各信号在一位之内的行号，左右两侧共用一套，互不重叠 */
export const FR = { RA: 3, PC1: 5, Y: 7, RB: 9, IMM: 13, RES: 15, STK: 17 } as const
/** 近侧寄存器各信号的行号 */
export const NR = { RB: 0, D: 2, DN: 12, RA: 14 } as const

type At = [number, number]

/** 一位锁存器：开门时跟随 d，关门后两名「与非」互相盯着对方，把旗锁住 */
function latch(c: Cell, p: string, d: string, dn: string, en: string, q: string, s: At, r: At, a: At, b: At, dir: 'E' | 'W' | 'N' = 'E'): Cell {
  return c
    .gate(NAND, d, en, `${p}s`, ...s, dir)
    .gate(NAND, en, dn, `${p}r`, ...r, dir)
    .gate(NAND, `${p}s`, `${q}n`, q, ...a, dir)
    .gate(NAND, q, `${p}r`, `${q}n`, ...b, dir)
}

// ───────────── 堆栈 ─────────────

export const STACK_W = 23
export const STACK_PORT_W = 28

/** 堆栈的一格：四名与非锁住一位，一名三态把它送上读线 */
export function stackCell(): Cell {
  const c = new Cell(STACK_W, FAR)
    .hrail('d', 0).hrail('dn', 15).hrail('o', FR.STK).vrail('we', 1).vrail('re', 16)
  latch(c, '', 'd', 'dn', 'we', 'q', [3, 3], [3, 11], [9, 4], [9, 10])
  return c.gate(TRI, 'q', 're', 'o', 18, 5, 'E').finish(['q', 'qn'])
}

/** 堆栈每一位的入口：压栈取乙路，CALL 取归路地址（高十六位补白旗） */
export function stackPort(low: boolean): Cell {
  const c = new Cell(STACK_PORT_W, FAR)
    .hrail('rb', FR.RB, 18).hrail('o', FR.STK).hrail('d', 0, 0, 13).vrail('d', 13, 0, 10).hrail('d', 10, 13, 14).hrail('d', 4, 13, 14).seal(13, 1, 13, 10, 13, 0).hrail('dn', 15, 0, 6)
    .vrail('push', 20).vrail('call', 22)
  if (low) c.hrail('hi', FR.PC1, 18)
  else c.vrail('hi', 24)
  return c
    .gate(TRI, 'rb', 'push', 'd', 15, 9, 'W')
    .gate(TRI, 'hi', 'call', 'd', 15, 3, 'w')
    .gate(NOT, 'd', null, 'dn', 5, 5, 'N')
    .finish()
}

/** 门带里各控制线的行号：两组二转四译码线与写令 */
export const STACK_RAILS = ['a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'b2', 'b3', 'wr'] as const
export const stackRailRow = (i: number) => 3 + i * 2

/** 第 j 格的读写选通。读的是栈顶，也就是下一个空位的前一格 */
export function stackDecoder(j: number): Cell {
  const c = new Cell(STACK_W, FAR_STRIP)
  STACK_RAILS.forEach((n, i) => c.hrail(n, stackRailRow(i)))
  const up = (j + 1) & 15
  return c.port('re', 16, FAR_STRIP - 1).port('we', 1, FAR_STRIP - 1)
    .gate(AND, `a${up & 3}`, `b${up >> 2}`, 're', 15, 27, 'N')
    .gate(AND, `a${j & 3}`, `b${j >> 2}`, 'hit', 3, 24, 'N')
    .gate(AND, 'hit', 'wr', 'we', 4, 33, 'N')
    .finish()
}

// ───────────── 寄存器 ─────────────

export const REG_W = 47
export const REG_PORT_W = 20
const REG_WE = 1, REG_EA = 30, REG_EB = 32

/** 寄存器的一位：一个锁存器、两名三态，分别通往甲乙两路读线 */
export function registerCell(): Cell {
  const c = new Cell(REG_W, NEAR)
    .hrail('rb', NR.RB).hrail('d', NR.D).hrail('dn', NR.DN).hrail('ra', NR.RA)
    .vrail('we', REG_WE).vrail('ea', REG_EA).vrail('eb', REG_EB)
  latch(c, '', 'd', 'dn', 'we', 'q', [4, 3], [4, 9], [12, 4], [20, 8])
  return c.gate(TRI, 'q', 'ea', 'ra', 35, 8, 'E').gate(TRI, 'q', 'eb', 'rb', 35, 4, 'e').finish(['qn', 'q'])
}

/** 零号寄存器没有锁存器：被点到时举白旗 */
export function zeroCell(): Cell {
  return new Cell(REG_W, NEAR)
    .hrail('rb', NR.RB, 30).hrail('ra', NR.RA, 30)
    .vrail('ea', REG_EA).vrail('eb', REG_EB).vrail('na', REG_EA - 4).vrail('nb', REG_EB - 4)
    .gate(TRI, 'na', 'ea', 'ra', 35, 8, 'E').gate(TRI, 'nb', 'eb', 'rb', 35, 4, 'e').finish()
}

export function registerPort(): Cell {
  return new Cell(REG_PORT_W, NEAR)
    .hrail('rb', NR.RB).hrail('d', NR.D).hrail('ra', NR.RA).hrail('dn', NR.DN, 0, 9)
    .gate(NOT, 'd', null, 'dn', 8, 5, 'N').finish()
}

/** 三组选号（甲读、乙读、写）各三位，正反两根线并排，最上面是写令 */
export const REG_SELECT = ['ra0', 'ra1', 'ra2', 'rb0', 'rb1', 'rb2', 'rd0', 'rd1', 'rd2', 'wr'] as const
/** 选号线进入门带的行号 */
export const regSelectRow = (i: number) => 69 + i * 2
const regRailRow = (i: number) => 52 + i * 4

export function registerDecoder(j: number): Cell {
  const c = new Cell(REG_W, NEAR_STRIP)
  REG_SELECT.forEach((n, i) => {
    c.hrail(n, regRailRow(i))
    if (i < 9) c.hrail(`${n}n`, regRailRow(i) + 2)
  })
  const pick = (s: string, b: number) => `${s}${b}${(j >> b) & 1 ? '' : 'n'}`
  const top = NEAR_STRIP - 1
  c.port('ea', REG_EA, top).port('eb', REG_EB, top)
    .gate(AND, pick('ra', 0), pick('ra', 1), 'a1', 22, 38, 'S')
    .gate(AND, 'a1', pick('ra', 2), 'ea', 25, 26, 'S')
    .gate(AND, pick('rb', 0), pick('rb', 1), 'b1', 38, 38, 'S')
    .gate(AND, 'b1', pick('rb', 2), 'eb', 36, 26, 's')
  if (j > 0) {
    c.port('we', REG_WE, top)
      .gate(AND, pick('rd', 0), pick('rd', 1), 'w1', 4, 38, 'S')
      .gate(AND, pick('rd', 2), 'wr', 'w2', 13, 38, 'S')
      .gate(AND, 'w1', 'w2', 'we', 8, 14, 'S')
  } else {
    c.port('na', REG_EA - 4, top).port('nb', REG_EB - 4, top)
      .gate(NOT, 'ea', null, 'na', 14, 14, 'W')
      .gate(NOT, 'eb', null, 'nb', 14, 6, 'W')
  }
  return c.finish()
}

/** 选号线从总线进来，散开到各自的行，并生成反相线 */
export function registerSelectPort(): Cell {
  const c = new Cell(REG_PORT_W, NEAR_STRIP)
  REG_SELECT.forEach((n, i) => {
    c.port(n, REG_PORT_W - 1, regSelectRow(i)).hrail(n, regRailRow(i), 0, 6)
    if (i < 9) c.port(`${n}n`, 0, regRailRow(i) + 2).gate(NOT, n, null, `${n}n`, 2, regRailRow(i) + 1, 'W')
  })
  return c.finish()
}

// ───────────── 演算 ─────────────

export const OP_W = 70
/** 演算军各竖向控制线在操作数单元里的列号 */
export const OP_COL = { res: 8, selI: 10, selR: 12, en: 27 } as const

/** 操作数一位：甲路锁存、乙路二选一后锁存，并把演算结果送回总线 */
export function operandCell(): Cell {
  const c = new Cell(OP_W, FAR)
    .hrail('ra', FR.RA, 0, 20).hrail('y', FR.Y).hrail('rb', FR.RB, 0, 13).hrail('res', FR.RES, 0, 1).hrail('imm', FR.IMM, 0, 13)
    .vrail('oe', OP_COL.res).vrail('selI', OP_COL.selI).vrail('selR', OP_COL.selR).vrail('en', OP_COL.en)
    .vrail('m', 18, 10, 14).hrail('m', 10, 17, 18).hrail('m', 14, 17, 18).seal(18, 10, 18, 14, 18, 12)
  c.gate(TRI, 'y', 'oe', 'res', 2, 14, 'W')
    .gate(TRI, 'rb', 'selR', 'm', 14, 9, 'E')
    .gate(TRI, 'imm', 'selI', 'm', 14, 13, 'E')
    .gate(NOT, 'm', null, 'mn', 21, 15, 'E')
  latch(c, 'b', 'm', 'mn', 'en', 'b', [30, 11], [30, 15], [44, 10], [52, 14])
  c.gate(NOT, 'ra', null, 'ran', 21, 0, 'E')
  latch(c, 'a', 'ra', 'ran', 'en', 'a', [30, 3], [38, 0], [46, 3], [56, 0])
  return c.port('a', OP_W - 1, 3).port('b', OP_W - 1, 12).finish()
}

export const ADD_W = 56
export const ADD_COL = { sub: 4, carry: 36, nz: 52 } as const

/** 加法器一位：进位从下方的低位传来，再传给上方的高位 */
export function adderCell(top: boolean): Cell {
  const c = new Cell(ADD_W, FAR)
    .hrail('a', 3).hrail('b', 12).hrail('y', FR.Y).vrail('sub', ADD_COL.sub)
    .port('ci', ADD_COL.carry, 0).port('co', ADD_COL.carry, FAR - 1)
    .port('zo', ADD_COL.nz, 0).port('s', ADD_W - 1, 10)
    .gate(XOR, 'b', 'sub', 'x', 8, 14, 'E')
    .gate(XOR, 'a', 'x', 'p', 18, 4, 'E')
    .gate(NAND, 'a', 'x', 'g', 18, 0, 'e')
    .gate(XOR, 'p', 'ci', 's', 42, 8, 'E')
    .gate(NAND, 'p', 'ci', 't', 26, 8, 'E')
    .gate(NAND, 'g', 't', 'co', 28, 14, 'E')
  if (top) c.gate(BUF, 's', null, 'zo', 48, 14, 'E')
  else c.port('zi', ADD_COL.nz, FAR - 1).gate(OR, 's', 'zi', 'zo', 48, 14, 'e')
  return c.finish()
}

/** 移位器：直行、右移来线、左移来线的行号，以及移位结果返回的行号 */
export const SH = { S: 8, R: 13, L: 2, BACK: 18 } as const
export const MUX_W = 64
export const MUX_COL = { and: 14, or: 24, xor: 34, sum: 6, shift: 50, c32: 58, p31: 60, a31: 62 } as const

/** 结果一位：五名三态共用一条结果线，当前指令点到谁，谁说了算 */
export function resultCell(): Cell {
  const c = new Cell(MUX_W, FAR)
    .hrail('a', 3, 0, 57).vrail('a', 57, 3, SH.S).hrail('a', SH.S, 57).hrail('b', 12, 0, 44).hrail('y', FR.Y, 0, 53)
    .vrail('c32', MUX_COL.c32).vrail('p31', MUX_COL.p31).vrail('a31', MUX_COL.a31)
    .vrail('eS', MUX_COL.sum).vrail('eA', MUX_COL.and).vrail('eO', MUX_COL.or).vrail('eX', MUX_COL.xor).vrail('eH', MUX_COL.shift)
    .port('s', 0, 10).port('h', MUX_W - 1, 18)
  return c
    .gate(TRI, 's', 'eS', 'y', 1, 8, 'W')
    .gate(AND, 'a', 'b', 'and', 8, 14, 'E')
    .gate(TRI, 'and', 'eA', 'y', 17, 8, 'w')
    .gate(OR, 'a', 'b', 'or', 28, 14, 'E')
    .gate(TRI, 'or', 'eO', 'y', 27, 8, 'w')
    .gate(XOR, 'a', 'b', 'xor', 40, 14, 'E')
    .gate(TRI, 'xor', 'eX', 'y', 37, 8, 'w')
    .gate(TRI, 'h', 'eH', 'y', 54, 8, 'w')
    .finish()
}

export const SHIFT_CELL_W = 15
export const SHIFT_COL = { n: 1, r: 3, l: 5 } as const

/** 移位一级的三选一：不移、右移、左移 */
export function shiftCell(): Cell {
  return new Cell(SHIFT_CELL_W, FAR)
    .hrail('l', SH.L, 0, 6).hrail('i', SH.S, 0, 6).hrail('r', SH.R, 0, 6).hrail('back', SH.BACK)
    .vrail('eN', SHIFT_COL.n).vrail('eR', SHIFT_COL.r).vrail('eL', SHIFT_COL.l).vrail('o', 12, 3, 14).hrail('o', SH.S, 12)
    .gate(TRI, 'l', 'eL', 'o', 8, 2, 'E')
    .gate(TRI, 'i', 'eN', 'o', 8, 8, 'E')
    .gate(TRI, 'r', 'eR', 'o', 8, 13, 'E')
    .finish()
}

// ───────────── 总线与内存接口 ─────────────

export const SLICE_W = 14
export const PORT_H = 71
/** 总线上每一位的七条竖线 */
export const TRACK = { RES: 1, MDR: 3, RB: 5, STK: 7, EA: 9, RA: 11, PC: 13 } as const
/** 内存接口各控制线的行号 */
export const PORT_ROW = { inMem: 2, inStk: 4, open: 18, toRes: 39, store: 53, addrEa: 60, addrPc: 67 } as const
export const PORT_COL = { mdi: 1, dout: 11, addr: 13 } as const

/** 内存接口一位：来字先入「承令」锁存器，再上结果线；地址与去字从这里送出中军 */
export function portCell(low: boolean): Cell {
  const c = new Cell(SLICE_W, PORT_H)
  const top = PORT_H - 1
  for (const [n, y] of Object.entries(PORT_ROW)) c.hrail(n, y)
  c.port('mdi', PORT_COL.mdi, 0).port('dout', PORT_COL.dout, 0)
    .port('res', TRACK.RES, top).port('mdr', TRACK.MDR, top).port('rb', TRACK.RB, top).port('stk', TRACK.STK, top)
    .gate(TRI, 'mdi', 'inMem', 'm', 0, 6, 'N')
    .gate(TRI, 'stk', 'inStk', 'm', 5, 6, 'n')
    .hrail('m', 10, 1, 6).vrail('m', 1, 9, 10).vrail('m', 6, 9, 10).seal(1, 9, 6, 10, 3, 10)
    .gate(NOT, 'm', null, 'mn', 3, 13, 'N')
  latch(c, '', 'm', 'mn', 'open', 'mdr', [0, 21], [4, 21], [0, 28], [5, 33], 'N')
  c.gate(TRI, 'mdr', 'toRes', 'res', 0, 41, 'n').gate(TRI, 'rb', 'store', 'dout', 5, 49, 'S')
  if (low) {
    c.port('addr', PORT_COL.addr, 0).port('pc', TRACK.PC, top).port('ea', TRACK.EA, top)
      .gate(TRI, 'pc', 'addrPc', 'addr', 11, 63, 's')
      .gate(TRI, 'ea', 'addrEa', 'addr', 9, 56, 'S')
  }
  return c.finish()
}

// ───────────── 号令 ─────────────

/** 号令军每两位近侧行合为一组，组内行号比总线行号多 3 */
export const PAIR = NEAR * 2
export const PAIR_SHIFT = 3
/** 近侧右边各信号的总线行号（两位一组，0–31） */
export const CR = { MDR: 4, IMM: 6, PC: 8, MDR_HI: 20, IR_HI: 22, STK: 24, PC1: 28 } as const
/** 每组里留给控制线横穿的空行 */
export const CR_FREE = [10, 12, 26] as const

export const IR_W = 48
/** 指令寄存器两位：低位兼作立即数，高位去译码 */
export function instructionCell(): Cell {
  const s = PAIR_SHIFT
  const c = new Cell(IR_W, PAIR)
    .hrail('mdr', CR.MDR + s, 0, 20).hrail('lo', CR.IMM + s).hrail('pc', CR.PC + s)
    .hrail('mdrh', CR.MDR_HI + s, 0, 20).hrail('hi', CR.IR_HI + s, 40).hrail('stk', CR.STK + s).hrail('pc1', CR.PC1 + s)
    .vrail('en', 18)
    .vrail('selI', OP_COL.selI).vrail('selR', OP_COL.selR).vrail('exe', OP_COL.en)
    .gate(NOT, 'mdr', null, 'ln', 13, 0, 'E')
    .gate(NOT, 'mdrh', null, 'hn', 13, 17, 'E')
  latch(c, 'l', 'mdr', 'ln', 'en', 'lo', [21, 4], [21, 0], [31, 4], [39, 0])
  latch(c, 'h', 'mdrh', 'hn', 'en', 'hi', [21, 20], [21, 16], [31, 20], [39, 16])
  return c.finish()
}

export const PC_W = 84
export const PC_COL = { seq: 3, taken: 5, ret: 7, en4: 36, nrst: 78, en5: 62, carry: 26 } as const
/** 程序计数器一位：三选一得到下一行军令的地址，两级锁存，再加一 */
export function counterCell(first: boolean): Cell {
  const s = PAIR_SHIFT
  const c = new Cell(PC_W, PAIR)
    .hrail('imm', CR.IMM + s, 0, 12).hrail('pc', CR.PC + s, 0, 12).hrail('stk', CR.STK + s, 0, 8).hrail('pc1', CR.PC1 + s, 0, 18)
    .hrail('hi', CR.IR_HI + s)
    .vrail('seq', PC_COL.seq).vrail('taken', PC_COL.taken).vrail('ret', PC_COL.ret)
    .vrail('en4', PC_COL.en4).vrail('nrst', PC_COL.nrst).vrail('en5', PC_COL.en5)
    .gate(TRI, 'stk', 'ret', 'n', 10, 18, 'e')
    .gate(TRI, 'imm', 'taken', 'n', 19, 16, 'E')
    .gate(TRI, 'pc1', 'seq', 'n', 19, 20, 'e')
    .vrail('n', 24, 17, 21).hrail('n', 17, 22, 24).hrail('n', 21, 22, 24).hrail('n', 19, 13, 24).seal(24, 17, 24, 21, 24, 19)
    .gate(NOT, 'n', null, 'nn', 29, 16, 'E')
  latch(c, 'n', 'n', 'nn', 'en4', 'next', [39, 20], [39, 16], [49, 20], [57, 16])
  c.gate(AND, 'next', 'nrst', 'd', 73, 3, 'w').gate(NOT, 'd', null, 'dn', 66, 0, 'W')
  latch(c, 'p', 'd', 'dn', 'en5', 'pc', [57, 4], [57, 0], [47, 4], [39, 0], 'W')
  if (first) c.gate(NOT, 'pc', null, 'pc1', 14, 0, 'W').port('pc', PC_COL.carry, PAIR - 1)
  else {
    c.port('ci', PC_COL.carry, 0).port('co', PC_COL.carry, PAIR - 1)
      .gate(XOR, 'pc', 'ci', 'pc1', 14, 0, 'w')
      .gate(AND, 'pc', 'ci', 'co', 28, 4, 'e')
  }
  return c.finish()
}

export const ROW_H = 21
export const TERM_W = 54
const LINE = 10
/** 译码阵列的一行：六根线全对上，这一行才举黑旗。bits 为该军令的操作码 */
export function termCell(op: number): Cell {
  const c = new Cell(TERM_W, ROW_H)
  for (let b = 0; b < 6; b++) c.vrail(`o${b}`, 1 + b * 4).vrail(`o${b}n`, 3 + b * 4)
  const bit = (b: number) => `o${b}${(op >> b) & 1 ? '' : 'n'}`
  return c
    .gate(AND, bit(0), bit(1), 'a', 28, 1, 'E')
    .gate(AND, bit(2), bit(3), 'b', 28, 8, 'E')
    .gate(AND, bit(4), bit(5), 'c', 28, 15, 'E')
    .gate(AND, 'a', 'b', 'ab', 38, 5, 'E')
    .gate(AND, 'ab', 'c', 'is', 47, 9, 'E')
    .hrail('is', LINE, 52)
    .finish()
}

export const OR_W = 10
/** 汇令阵列的一格：chain 为已汇总的信号，点到本行时再「或」上一笔 */
export function orCell(kind: 'pass' | 'first' | 'or', up: boolean): Cell {
  const c = new Cell(OR_W, ROW_H).hrail('is', LINE)
  if (kind === 'pass') return c.vrail('chain', 2).finish()
  if (kind === 'first') return (up ? c.vrail('is', 2, LINE, ROW_H - 1) : c.vrail('is', 2, 0, LINE)).finish()
  if (up) return c.port('chain', 2, 0).port('sum', 2, ROW_H - 1).gate(OR, 'chain', 'is', 'sum', 2, 13, 'N').finish()
  return c.port('chain', 2, ROW_H - 1).port('sum', 2, 0).gate(OR, 'chain', 'is', 'sum', 2, 5, 'S').finish()
}

export const COND_W = 36
const FLAGS = [0, 1, 2, 3, 4, 5]
/** 转移条件：点到本行且标志相符，才算「该转」。flag 为 0–5，null 表示无条件 */
export function condCell(flag: number | null, first: boolean): Cell {
  const c = new Cell(COND_W, ROW_H).hrail('is', LINE)
  if (flag === null) return c.port('chain', 30, ROW_H - 1).port('sum', 30, 0).gate(OR, 'chain', 'is', 'sum', 30, 5, 'S').finish()
  for (const f of FLAGS) c.vrail(`f${f}`, 1 + f * 2)
  if (first) return c.gate(AND, 'is', `f${flag}`, 'sum', 18, 4, 'e').port('sum', 30, 0).finish()
  return c.port('chain', 30, ROW_H - 1).port('sum', 30, 0)
    .gate(AND, 'is', `f${flag}`, 'hit', 18, 4, 'e').gate(OR, 'chain', 'hit', 'sum', 30, 5, 'S').finish()
}

/** 标志锁存器，正反两根旗都往下送；上方让开后面的线 */
export function flagCell(bit: number): Cell {
  const c = new Cell(COND_W, ROW_H).hrail('is', LINE).vrail('en', 27)
  for (const f of FLAGS) {
    if (f >> 1 === bit) c.vrail(`f${f}`, 1 + f * 2, 0, f & 1 ? 16 : 5)
    else if (f >> 1 > bit) c.vrail(`f${f}`, 1 + f * 2)
  }
  for (let b = 0; b < bit; b++) c.vrail(`d${b}`, 35 - b * 2)
  const q = `f${bit * 2 + 1}`, qn = `f${bit * 2}`
  return c.port('d', 35 - bit * 2, ROW_H - 1)
    .gate(NOT, 'd', null, 'dn', 30, 1, 'W')
    .gate(NAND, 'd', 'en', 's', 22, 14, 'W')
    .gate(NAND, 'en', 'dn', 'r', 22, 4, 'W')
    .gate(NAND, 's', qn, q, 14, 14, 'w')
    .gate(NAND, q, 'r', qn, 14, 3, 'w').finish()
}

/** 两个标志之间的空行，只有线经过 */
export function flagGap(bit: number): Cell {
  const c = new Cell(COND_W, ROW_H).hrail('is', LINE).vrail('en', 27)
  for (const f of FLAGS) if (f >> 1 >= bit) c.vrail(`f${f}`, 1 + f * 2)
  for (let b = 0; b < bit; b++) c.vrail(`d${b}`, 35 - b * 2)
  return c.finish()
}

export const SP_W = 72
export const SP_H = 36
export const SP_COL = { down: 3, en4: 33, nrst: 66, en5: 47, carry: 24 } as const
/** 栈深计数器一位：压栈加一，出栈减一 */
export function depthCell(): Cell {
  const c = new Cell(SP_W, SP_H)
    .vrail('down', SP_COL.down).vrail('en4', SP_COL.en4).vrail('nrst', SP_COL.nrst).vrail('en5', SP_COL.en5)
    .port('ci', SP_COL.carry, 0).port('co', SP_COL.carry, SP_H - 1)
    .gate(XOR, 'q', 'ci', 'n', 16, 20, 'E')
    .gate(XOR, 'q', 'down', 'x', 10, 28, 'e')
    .gate(AND, 'x', 'ci', 'co', 18, 28, 'e')
    .gate(NOT, 'n', null, 'nn', 26, 18, 'E')
  latch(c, 'n', 'n', 'nn', 'en4', 'm', [36, 25], [36, 19], [50, 25], [58, 20])
  c.gate(AND, 'm', 'nrst', 'd', 61, 9, 'w').gate(NOT, 'd', null, 'dn', 53, 3, 'W')
  latch(c, 'p', 'd', 'dn', 'en5', 'q', [41, 9], [41, 3], [30, 9], [20, 4], 'W')
  return c.port('q', 0, 12).finish()
}

export const PRE_W = 36
export const PRE_H = 40
/** 二转四译码 */
export function predecodeCell(): Cell {
  const c = new Cell(PRE_W, PRE_H)
    .hrail('u', 9).hrail('un', 11, 6).hrail('v', 13).hrail('vn', 15, 6)
    .gate(NOT, 'u', null, 'un', 2, 1, 'E').gate(NOT, 'v', null, 'vn', 2, 17, 'E')
  for (let i = 0; i < 4; i++) {
    c.port(`p${i}`, 9 + i * 8, PRE_H - 1).gate(AND, i & 1 ? 'u' : 'un', i & 2 ? 'v' : 'vn', `p${i}`, 8 + i * 8, 24, 'N')
  }
  return c.finish()
}

export const SEL_W = 50
export const SEL_H = 12
export const SEL_EN = 14
/** 选号锁存器 */
export function selectCell(): Cell {
  const c = new Cell(SEL_W, SEL_H).vrail('en', SEL_EN).port('d', 0, 10).port('q', 0, 8).gate(NOT, 'd', null, 'dn', 7, 0, 'E')
  return latch(c, '', 'd', 'dn', 'en', 'q', [18, 5], [18, 0], [30, 4], [40, 1]).finish()
}

/** 停机与报错：一旦举起黑旗就锁死，直到复位 */
export function tripCell(): Cell {
  return new Cell(36, 12)
    .port('cond', 0, 2).port('mem', 0, 6).port('nrst', 0, 10).port('q', 35, 4)
    .gate(NAND, 'cond', 'mem', 's', 6, 2, 'E')
    .gate(NAND, 's', 'qn', 'q', 16, 3, 'E')
    .gate(NAND, 'q', 'nrst', 'qn', 25, 7, 'E').finish()
}
