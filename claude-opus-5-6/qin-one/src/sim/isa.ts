import type { InstrInfo } from './types.ts'

/**
 * 秦一号指令集：三十二位定长，操作码 6 位、写号 3 位、甲号 3 位、乙号 3 位、立即数标志 1 位、立即数 16 位。
 * 第二操作数统一为「立即数标志 ? 符号扩展的立即数 : 乙号寄存器」。零号寄存器恒为 0。
 */
export const Op = {
  HALT: 1, BRK: 2, TRAP: 3,
  ADD: 8, SUB: 9, AND: 10, OR: 11, XOR: 12, SHL: 13, SHR: 14, SAR: 15,
  LD: 16, ST: 17, PUSH: 18, POP: 19, CALL: 20, RET: 21,
  JMP: 24, BEQ: 25, BNE: 26, BLT: 27, BGE: 28, BLTU: 29, BGEU: 30,
} as const
export type Op = (typeof Op)[keyof typeof Op]
export type OpName = keyof typeof Op

export const OP_NAMES: (OpName | undefined)[] = []
for (const [k, v] of Object.entries(Op)) OP_NAMES[v] = k as OpName

export const REG_COUNT = 8
export const STACK_DEPTH = 16

/** useImm 为真时第二操作数取立即数；转移类指令的 imm 是去处，第二操作数仍取乙号 */
export function encode(op: Op, rd: number, ra: number, rb: number, imm: number, useImm: boolean): number {
  return ((op << 26) | (rd << 23) | (ra << 20) | (rb << 17) | (useImm ? 0x10000 : 0) | (imm & 0xffff)) >>> 0
}

/** TRAP 的事由 */
export const TRAPS: Record<number, string> = {
  1: '除数为零',
  2: '自检不符：寄存器读回的旗与写入的不同',
  3: '自检不符：演算军算错了',
  4: '自检不符：堆栈取出的次序不对',
  5: '自检不符：内存读回的旗与写入的不同',
  6: '数目过大，摆不下',
  7: '负数没有平方根',
}

export function faultText(word: number): string {
  const op = word >>> 26
  if (op === Op.TRAP) return TRAPS[word & 0xffff] ?? `军令自陈有误（第 ${word & 0xffff} 号）`
  if (op === Op.PUSH || op === Op.CALL) return '堆栈已满，仍要压栈'
  if (op === Op.POP || op === Op.RET) return '堆栈已空，仍要出栈'
  return `军令不明：${hex(word, 8)}`
}

export const hex = (v: number, n = 4) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0')

const ALU_GLOSS: Record<number, (a: string, b: string, d: string) => string> = {
  [Op.ADD]: (a, b, d) => `把 ${a} 与 ${b} 相加，记入 ${d}`,
  [Op.SUB]: (a, b, d) => `从 ${a} 减去 ${b}，记入 ${d}`,
  [Op.AND]: (a, b, d) => `${a} 与 ${b} 逐位相与，记入 ${d}`,
  [Op.OR]: (a, b, d) => `${a} 与 ${b} 逐位相或，记入 ${d}`,
  [Op.XOR]: (a, b, d) => `${a} 与 ${b} 逐位相异或，记入 ${d}`,
  [Op.SHL]: (a, b, d) => `${a} 整队左移 ${b} 位，记入 ${d}`,
  [Op.SHR]: (a, b, d) => `${a} 整队右移 ${b} 位，高位补白旗，记入 ${d}`,
  [Op.SAR]: (a, b, d) => `${a} 整队右移 ${b} 位，高位照抄正负号，记入 ${d}`,
}
const BRANCH_GLOSS: Record<number, string> = {
  [Op.BEQ]: '相等', [Op.BNE]: '不相等', [Op.BLT]: '前者较小', [Op.BGE]: '前者不小于后者',
  [Op.BLTU]: '前者较小（不论正负号）', [Op.BGEU]: '前者不小于后者（不论正负号）',
}

export function describe(pc: number, word: number): InstrInfo {
  const op = word >>> 26, name = OP_NAMES[op]
  const imm = (word & 0xffff), simm = (word << 16) >> 16
  const useImm = (word >>> 16) & 1
  const rd = `r${(word >>> 23) & 7}`, ra = `r${(word >>> 20) & 7}`, rb = `r${(word >>> 17) & 7}`
  const b = useImm ? `${simm}` : rb
  const info = (text: string, gloss: string): InstrInfo => ({ pc, word, text, gloss })
  if (name === undefined) return info(`?? ${hex(word, 8)}`, '无人认得这道军令')
  const where = ra === 'r0' && useImm ? `[${hex(imm)}]` : `[${ra} + ${b}]`
  const place = ra === 'r0' && useImm ? `内存 ${hex(imm)} 号营` : `${ra} 加 ${b} 所指的内存`
  const to = hex(imm)
  switch (op) {
    case Op.HALT: return info('HALT', '收兵：全军停机')
    case Op.BRK: return info('BRK', '暂歇：在此处停一停，供人检视')
    case Op.TRAP: return info(`TRAP ${imm}`, `报错停机：${TRAPS[imm] ?? `第 ${imm} 号事由`}`)
    case Op.LD: return info(`LD ${rd}, ${where}`, `派轻骑到${place}取一个字，记入 ${rd}`)
    case Op.ST: return info(`ST ${where}, ${rb}`, `派轻骑把 ${rb} 送到${place}`)
    case Op.PUSH: return info(`PUSH ${rb}`, `把 ${rb} 压入堆栈`)
    case Op.POP: return info(`POP ${rd}`, `从堆栈顶取出一个字，记入 ${rd}`)
    case Op.CALL: return info(`CALL ${to}`, `记下归路，转去执行 ${to} 处的一段军令`)
    case Op.RET: return info('RET', '从堆栈取出归路，回到原处继续')
    case Op.JMP: return info(`JMP ${to}`, `转去执行 ${to} 处的军令`)
  }
  if (op >= Op.BEQ) return info(`${name} ${ra}, ${rb}, ${to}`, `比较 ${ra} 与 ${rb}，若${BRANCH_GLOSS[op]}，转去 ${to} 处`)
  if (op === Op.ADD && ra === 'r0') return info(`ADD ${rd}, r0, ${b}`, useImm ? `把 ${simm} 记入 ${rd}` : `把 ${rb} 抄入 ${rd}`)
  return info(`${name} ${rd}, ${ra}, ${b}`, ALU_GLOSS[op](ra, b, rd))
}
