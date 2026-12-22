import { CPU_W, CPU_H } from '../world/board.ts'
import * as C from './cells.ts'
import { FAR, NEAR, FR, NR, CR, TRACK, PORT_COL, PORT_ROW, OP_COL, MUX_COL, PC_COL, SH } from './cells.ts'
import { Op } from './isa.ts'
import { Layout, extract } from './layout.ts'
import type { Cell } from './layout.ts'
import type { Dir } from './fabric.ts'
import { Block, Gate } from './types.ts'
import type { BlockInfo, Chip } from './types.ts'

const { AND, OR, XOR, NOT, NOR } = Gate
const { CONTROL, REGISTERS, ALU, STACK, BUS } = Block

// 版图坐标：左列寄存器在近、堆栈在远；中间一条总线河道；右列号令在近、演算在远
const SIDE_W = 396
const XL = 4, XB = 416, BUS_W = 448, XR = 880
const NEAR_Y = 4, NEAR_ROWS = NEAR_Y + C.NEAR_STRIP
const FAR_Y = 624, FAR_ROWS = FAR_Y + C.FAR_STRIP
const LAST_L = XL + SIDE_W - 1, LAST_B = XB + BUS_W - 1

const REGIONS: Omit<BlockInfo, 'gates' | 'soldiers'>[] = [
  { id: CONTROL, name: '旌节军', part: '控制器：程序计数器、指令寄存器与译码阵列', x: XR, y: NEAR_Y, w: SIDE_W, h: 604 },
  { id: REGISTERS, name: '虎贲军', part: '寄存器：八个三十二位字', x: XL, y: NEAR_Y, w: SIDE_W, h: 604 },
  { id: ALU, name: '筹算军', part: '加法器、逻辑单元与移位器', x: XR, y: FAR_Y, w: SIDE_W, h: 652 },
  { id: STACK, name: '辎重军', part: '堆栈存贮器：十六层', x: XL, y: FAR_Y, w: SIDE_W, h: 652 },
  { id: BUS, name: '轻车军', part: '系统总线与内存接口', x: XB, y: NEAR_Y, w: BUS_W, h: 1272 },
]

/** 译码阵列自下而上的次序：近处是停机与存取，远处是演算 */
const TERMS = ['HALT', 'BRK', 'TRAP', 'LD', 'ST', 'PUSH', 'POP', 'CALL', 'RET', 'JMP', 'BEQ', 'BNE', 'BLT', 'BGE', 'BLTU', 'BGEU',
  'ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR', 'SAR'] as const
const FLAG_OF: Partial<Record<(typeof TERMS)[number], number>> = { BEQ: 0, BNE: 1, BLT: 3, BGE: 2, BLTU: 4, BGEU: 5 }

export function buildLayout(): { L: Layout; buses: Record<string, number[]> } {
  const L = new Layout(CPU_W, CPU_H)
  const buses: Record<string, number[]> = {}
  const word = (name: string, n: number) => (buses[name] = L.nets(name, n))
  const wire = (name: string) => (buses[name] = [L.net(name)])[0]
  const track = (sig: keyof typeof TRACK, i: number) => XB + (31 - i) * C.SLICE_W + TRACK[sig]
  const near = (i: number) => NEAR_ROWS + i * NEAR
  const far = (i: number) => FAR_ROWS + i * FAR
  const pair = (k: number) => NEAR_ROWS + k * C.PAIR

  const phase = word('ext.phase', 6)
  const reset = wire('ext.reset')
  const mdi = word('ext.mdi', 32)
  const ra = word('ra', 32), rb = word('rb', 32), res = word('res', 32), stk = word('stack.top', 32)
  const mdr = word('mdr', 32), ir = word('ir', 32), pc = word('pc', 16), pc1 = word('pc.plus1', 16)
  const next = word('pc.next', 16)
  const y = word('alu.out', 32), a = word('alu.a', 32), b = word('alu.b', 32), sum = word('alu.sum', 32)
  const carry = word('alu.carry', 33)
  const addr = word('addr', 16), dout = word('dout', 32)

  /** 译码阵列的每一行：当前军令是不是它 */
  const isa = Object.fromEntries(TERMS.map((n) => [n, L.net(`is.${n}`)])) as Record<(typeof TERMS)[number], number>
  buses['ctl.is'] = TERMS.map((n) => isa[n])

  // ───── 总线河道 ─────
  const portTop = NEAR_Y + C.PORT_H
  const signRow = pair(15) + 26
  L.hline(ir[15], signRow, track('MDR', 31), track('MDR', 15))
  for (let i = 0; i < 32; i++) {
    const yn = near(i), yf = far(i)
    const left = (net: number, row: number, sig: keyof typeof TRACK) => L.hline(net, row, LAST_L + 1, track(sig, i))
    const right = (net: number, row: number, sig: keyof typeof TRACK) => L.hline(net, row, track(sig, i), XR - 1)
    left(ra[i], yn + NR.RA, 'RA'); L.vline(ra[i], track('RA', i), yn + NR.RA, yf + FR.RA); right(ra[i], yf + FR.RA, 'RA')
    left(rb[i], yn + NR.RB, 'RB'); L.vline(rb[i], track('RB', i), portTop, yf + FR.RB); L.hline(rb[i], yf + FR.RB, LAST_L + 1, XR - 1)
    left(res[i], yn + NR.D, 'RES'); L.vline(res[i], track('RES', i), portTop, yf + FR.RES); right(res[i], yf + FR.RES, 'RES')
    left(stk[i], yf + FR.STK, 'STK'); L.vline(stk[i], track('STK', i), portTop, yf + FR.STK)
    const k = i & 15, mrow = pair(k) + (i < 16 ? CR.MDR : CR.MDR_HI)
    L.vline(mdr[i], track('MDR', i), portTop, mrow); right(mdr[i], mrow, 'MDR')
    if (i >= 16) {
      // 立即数只有十六位：高位各列都照抄符号位那面旗
      L.vline(ir[15], track('MDR', i), signRow, yf + FR.IMM); right(ir[15], yf + FR.IMM, 'MDR')
      continue
    }
    right(stk[i], pair(i) + CR.STK, 'STK')
    L.vline(y[i], track('EA', i), portTop, yf + FR.Y); right(y[i], yf + FR.Y, 'EA')
    right(ir[i], pair(i) + CR.IMM, 'MDR'); L.vline(ir[i], track('MDR', i), pair(i) + CR.IMM, yf + FR.IMM); right(ir[i], yf + FR.IMM, 'MDR')
    right(pc[i], pair(i) + CR.PC, 'PC'); L.vline(pc[i], track('PC', i), portTop, pair(i) + CR.PC)
    right(pc1[i], pair(i) + CR.PC1, 'PC'); L.vline(pc1[i], track('PC', i), pair(i) + CR.PC1, yf + FR.PC1); left(pc1[i], yf + FR.PC1, 'PC')
  }

  // ───── 内存接口 ─────
  const mc = { inMem: wire('ctl.inMem'), inStk: wire('ctl.inStack'), open: wire('ctl.mdrOpen'), toRes: wire('ctl.mdrToRes'), store: wire('ctl.store'), addrEa: wire('ctl.addrEa'), addrPc: phase[0] }
  const portLow = C.portCell(true), portHigh = C.portCell(false)
  for (let i = 0; i < 32; i++) {
    const x = XB + (31 - i) * C.SLICE_W
    L.stamp(i < 16 ? portLow : portHigh, x, NEAR_Y, BUS,
      { ...mc, mdi: mdi[i], dout: dout[i], res: res[i], mdr: mdr[i], rb: rb[i], stk: stk[i], ...(i < 16 ? { addr: addr[i], pc: pc[i], ea: y[i] } : {}) }, `port${i}`)
    L.source(mdi[i], x + PORT_COL.mdi, 0); L.vline(mdi[i], x + PORT_COL.mdi, 0, NEAR_Y)
    L.sink(dout[i], x + PORT_COL.dout, 0); L.vline(dout[i], x + PORT_COL.dout, 0, NEAR_Y)
    if (i < 16) { L.sink(addr[i], x + PORT_COL.addr, 0); L.vline(addr[i], x + PORT_COL.addr, 0, NEAR_Y) }
  }

  // ───── 寄存器 ─────
  const sel = word('ctl.select', 7)
  const wr = wire('ctl.regWrite')
  const selectNets = [sel[4], sel[5], sel[6], sel[1], sel[2], sel[3], ir[23], ir[24], ir[25], wr]
  const selectN = L.nets('ctl.selectN', 9)
  const selectBind: Record<string, number> = {}
  C.REG_SELECT.forEach((n, i) => {
    selectBind[n] = selectNets[i]
    if (i < 9) selectBind[`${n}n`] = selectN[i]
  })
  const dn = L.nets('res.not', 32)
  const portX = XL + C.REG_W * 8
  const regCell = C.registerCell(), zero = C.zeroCell(), regPort = C.registerPort()
  for (let j = 0; j < 8; j++) {
    const q = word(`reg[${j}]`, j === 0 ? 0 : 32)
    const x = XL + j * C.REG_W
    const col = { we: L.net(`reg${j}.we`), ea: L.net(`reg${j}.ea`), eb: L.net(`reg${j}.eb`), na: L.net(`reg${j}.na`), nb: L.net(`reg${j}.nb`) }
    L.stamp(C.registerDecoder(j), x, NEAR_Y, REGISTERS, { ...selectBind, ...col }, `rdec${j}`)
    for (let i = 0; i < 32; i++) {
      L.stamp(j === 0 ? zero : regCell, x, near(i), REGISTERS, { ...col, d: res[i], dn: dn[i], ra: ra[i], rb: rb[i], q: q[i] }, `reg${j}.${i}`)
    }
  }
  for (let i = 0; i < 32; i++) L.stamp(regPort, portX, near(i), REGISTERS, { d: res[i], dn: dn[i], ra: ra[i], rb: rb[i] }, `regport${i}`)
  L.stamp(C.registerSelectPort(), portX, NEAR_Y, REGISTERS, selectBind, 'regsel')
  selectNets.forEach((n, i) => L.hline(n, NEAR_Y + C.regSelectRow(i), LAST_L + 1, XR - 1))

  // ───── 堆栈 ─────
  const pre = word('stack.select', 8)
  const stackWrite = wire('ctl.stackWrite'), push = wire('ctl.push'), call = wire('ctl.call')
  const strips = [...pre, stackWrite]
  const stripBind = Object.fromEntries(C.STACK_RAILS.map((n, i) => [n, strips[i]]))
  const sd = L.nets('stack.in', 32), sdn = L.nets('stack.in.not', 32)
  const noCall = L.net('ctl.call.not')
  const stackX = XL + C.STACK_W * 16
  const stCell = C.stackCell()
  for (let j = 0; j < 16; j++) {
    const q = word(`stack[${j}]`, 32)
    const x = XL + (15 - j) * C.STACK_W
    const col = { we: L.net(`stack${j}.we`), re: L.net(`stack${j}.re`) }
    L.stamp(C.stackDecoder(j), x, FAR_Y, STACK, { ...stripBind, ...col }, `sdec${j}`)
    for (let i = 0; i < 32; i++) L.stamp(stCell, x, far(i), STACK, { ...col, d: sd[i], dn: sdn[i], o: stk[i], q: q[i] }, `stack${j}.${i}`)
  }
  const stPortLow = C.stackPort(true), stPortHigh = C.stackPort(false)
  for (let i = 0; i < 32; i++) {
    L.stamp(i < 16 ? stPortLow : stPortHigh, stackX, far(i), STACK, { rb: rb[i], o: stk[i], d: sd[i], dn: sdn[i], push, call, hi: i < 16 ? pc1[i] : noCall }, `stport${i}`)
  }
  // 十一条控制线从旌节军上方横贯全阵，直到堆栈的门带
  const BELT = [...strips, push, call]
  const beltRow = (i: number) => FAR_Y + C.stackRailRow(i)
  BELT.forEach((n, i) => L.hline(n, beltRow(i), i < 9 ? stackX : stackX + (i === 9 ? 20 : 22), XR + SIDE_W - C.SP_W - 2))
  L.vline(push, stackX + 20, beltRow(9), FAR_ROWS - 1)
  L.vline(call, stackX + 22, beltRow(10), FAR_ROWS - 1)
  L.hline(call, FAR_Y + 30, stackX + 22, stackX + 24)
  L.vline(call, stackX + 24, FAR_Y + 30, FAR_Y + 31)
  L.gate(NOT, call, null, noCall, stackX + 23, FAR_Y + 32, 'N', STACK)
  L.vline(noCall, stackX + 24, FAR_Y + 35, far(16))

  // ───── 演算 ─────
  const xOp = XR, xAdd = xOp + C.OP_W, xMux = xAdd + C.ADD_W, xShift = xMux + C.MUX_W
  const alu = {
    oe: wire('ctl.aluToRes'), selI: sel[0], selR: L.net('ctl.useReg'), exe: phase[3], sub: wire('ctl.sub'),
    eS: wire('ctl.sum'), eA: isa.AND, eO: isa.OR, eX: isa.XOR, eH: wire('ctl.shift'), left: isa.SHL, sar: isa.SAR, nz: L.nets('alu.nz', 32), p31: -1,
  }
  const shifted = Array.from({ length: 6 }, (_, s) => (s === 0 ? a : word(`alu.shift${s}`, 32)))
  const opCell = C.operandCell()
  const addCell = C.adderCell(false), addTop = C.adderCell(true), muxCell = C.resultCell()
  const parity = L.nets('alu.p', 32)
  alu.p31 = parity[31]
  for (let i = 0; i < 32; i++) {
    const yf = far(i)
    L.stamp(opCell, xOp, yf, ALU, { ra: ra[i], rb: rb[i], res: res[i], y: y[i], imm: ir[Math.min(i, 15)], a: a[i], b: b[i], oe: alu.oe, selI: alu.selI, selR: alu.selR, en: alu.exe }, `op${i}`)
    L.stamp(i < 31 ? addCell : addTop, xAdd, yf, ALU, { a: a[i], b: b[i], y: y[i], sub: alu.sub, ci: i === 0 ? alu.sub : carry[i], co: carry[i + 1], s: sum[i], p: parity[i], zo: alu.nz[i], ...(i < 31 ? { zi: alu.nz[i + 1] } : {}) }, `add${i}`)
    L.stamp(muxCell, xMux, yf, ALU, { a: a[i], b: b[i], y: y[i], s: sum[i], h: shifted[5][i], eS: alu.eS, eA: alu.eA, eO: alu.eO, eX: alu.eX, eH: alu.eH, c32: carry[32], p31: alu.p31, a31: a[31] }, `mux${i}`)
  }
  buses['alu.carry'] = carry.slice(1)
  const fill = wire('ctl.fill'), right = L.net('ctl.right')
  const shiftCell = C.shiftCell()
  const stageX: number[] = []
  const stageCtl: { eN: number; eR: number; eL: number }[] = []
  for (let s = 0, x0 = xShift; s < 5; s++) {
    const n = 1 << s, from = shifted[s], to = shifted[s + 1]
    const fx = x0 + 4 * n, cx = fx + 1
    const ctl = { eN: L.net(`shift${s}.keep`), eR: L.net(`shift${s}.right`), eL: L.net(`shift${s}.left`) }
    stageX.push(cx)
    stageCtl.push(ctl)
    L.vline(fill, fx, FAR_ROWS - 2, far(31) + SH.R)
    for (let i = 0; i < 32; i++) {
      const yf = far(i), t = i % n
      L.hline(from[i], yf + SH.S, x0, cx - 1)
      L.hline(shifted[5][i], yf + SH.BACK, x0, cx - 1)
      const rightFrom = i + n < 32 ? from[i + n] : fill, leftFrom = i >= n ? from[i - n] : fill
      if (i + n < 32) { const x = x0 + 2 * t; L.vline(rightFrom, x, yf + SH.R, yf + n * FAR + SH.S); L.hline(rightFrom, yf + SH.R, x, cx - 1) }
      else L.hline(fill, yf + SH.R, fx, cx - 1)
      if (i >= n) { const x = x0 + 2 * n + 2 * t; L.vline(leftFrom, x, yf - n * FAR + SH.S, yf + SH.L); L.hline(leftFrom, yf + SH.L, x, cx - 1) }
      else L.hline(fill, yf + SH.L, fx, cx - 1)
      L.stamp(shiftCell, cx, yf, ALU, { ...ctl, l: leftFrom, i: from[i], r: rightFrom, o: to[i], back: shifted[5][i] }, `sh${s}.${i}`)
    }
    x0 = cx + C.SHIFT_CELL_W
  }

  // ───── 旌节军：指令寄存器与程序计数器 ─────
  const xIr = XR, xPc = xIr + C.IR_W, xFall = xPc + C.PC_W
  const taken = wire('ctl.taken'), seq = wire('ctl.sequential'), nrst = L.net('ctl.resetN')
  const irCell = C.instructionCell(), pcFirst = C.counterCell(true), pcCell = C.counterCell(false)
  const pcCarry = L.nets('pc.carry', 17)
  for (let k = 0; k < 16; k++) {
    const y0 = pair(k) - C.PAIR_SHIFT
    L.stamp(irCell, xIr, y0, CONTROL, { mdr: mdr[k], mdrh: mdr[16 + k], lo: ir[k], hi: ir[16 + k], pc: pc[k], stk: stk[k], pc1: pc1[k], en: phase[1], selI: alu.selI, selR: alu.selR, exe: phase[3] }, `ir${k}`)
    L.stamp(k === 0 ? pcFirst : pcCell, xPc, y0, CONTROL, { imm: ir[k], pc: pc[k], stk: stk[k], pc1: pc1[k], hi: ir[16 + k], next: next[k], seq, taken, ret: isa.RET, en4: phase[4], nrst, en5: phase[5], ci: k === 1 ? pc[0] : pcCarry[k], co: pcCarry[k + 1] }, `pc${k}`)
  }

  // ───── 旌节军：译码阵列 ─────
  const xAnd = xFall + 22, xCond = xAnd + C.TERM_W, xOr = xCond + C.COND_W, xR = XR + SIDE_W - C.SP_W
  const yPla = NEAR_ROWS + 4, plaTop = yPla + 24 * C.ROW_H
  const row = (r: number) => yPla + r * C.ROW_H
  const opn = L.nets('ir.not', 6)
  const termBind: Record<string, number> = {}
  for (let bit = 0; bit < 6; bit++) {
    termBind[`o${bit}`] = ir[26 + bit]
    termBind[`o${bit}n`] = opn[bit]
    const x = xAnd + 1 + bit * 4, yRow = pair(10 + bit) + CR.IR_HI
    // 阵列里这几行没有抽头，横线从那里进来
    let yIn = yRow
    while (![6, 12, 19].includes((yIn - yPla) % C.ROW_H)) yIn++
    const jog = xFall + 4 + bit * 2
    L.hline(ir[26 + bit], yRow, xFall, jog); L.vline(ir[26 + bit], jog, yRow, yIn); L.hline(ir[26 + bit], yIn, jog, x)
    L.gate(NOT, ir[26 + bit], null, opn[bit], x - 1, yPla - 5, 'S', CONTROL)
    L.vline(opn[bit], x, yPla - 7, yPla - 6); L.hline(opn[bit], yPla - 7, x, x + 2); L.vline(opn[bit], x + 2, yPla - 7, yPla)
    L.vline(ir[26 + bit], x, yPla - 2, yPla)
  }
  TERMS.forEach((name, r) => L.stamp(C.termCell(Op[name]), xAnd, row(r), CONTROL, { ...termBind, is: isa[name] }, `term.${name}`))

  const flags = L.nets('flag', 6)
  buses.flags = [flags[0], flags[3], flags[4]]
  const lt = L.net('alu.less')
  const flagBind: Record<string, number> = { en: phase[4], d0: alu.nz[0], d1: lt, d2: carry[32] }
  flags.forEach((n, i) => (flagBind[`f${i}`] = n))
  const flagRows: Record<number, number> = { 17: 0, 20: 1, 23: 2 }
  for (let r = 23, bit = 2; r >= 16; r--) {
    const here = flagRows[r]
    if (here !== undefined) { L.stamp(C.flagCell(here), xCond, row(r), CONTROL, { ...flagBind, d: flagBind[`d${here}`], is: isa[TERMS[r]] }, `flag${here}`); bit = here }
    else L.stamp(C.flagGap(bit), xCond, row(r), CONTROL, { ...flagBind, is: isa[TERMS[r]] }, `flaggap${r}`)
  }
  let chain = -1
  for (let r = 15; r >= 7; r--) {
    if (r === 8) { L.vline(chain, xCond + 30, row(r), row(r) + C.ROW_H - 1); continue }
    const name = TERMS[r], flag = FLAG_OF[name] ?? null
    const out = r === 7 ? taken : L.net(`taken.${name}`)
    L.stamp(C.condCell(flag, r === 15), xCond, row(r), CONTROL, { ...flagBind, is: isa[name], chain, sum: out }, `cond.${name}`)
    chain = out
  }
  L.vline(taken, xCond + 30, yPla, row(7) - 1)

  const orCells = new Map<string, Cell>()
  const orCell = (kind: 'pass' | 'first' | 'or', up: boolean) => {
    const key = `${kind}${up}`
    let c = orCells.get(key)
    if (!c) orCells.set(key, (c = C.orCell(kind, up)))
    return c
  }
  /** 汇令阵列的一列：把点到的各行「或」成一个控制信号，向上或向下送出 */
  const plane = (x: number, out: number, names: readonly (typeof TERMS)[number][], up: boolean) => {
    const rows = names.map((n) => TERMS.indexOf(n)).sort((p, q) => (up ? p - q : q - p))
    const end = up ? 23 : 0, step = up ? 1 : -1
    let cur = -1
    for (let r = rows[0]; r !== end + step; r += step) {
      const is = isa[TERMS[r]], at = rows.indexOf(r)
      if (at < 0) L.stamp(orCell('pass', up), x, row(r), CONTROL, { is, chain: cur }, 'or')
      else if (at === 0) { L.stamp(orCell('first', up), x, row(r), CONTROL, { is }, 'or'); cur = is }
      else {
        const sum = at === rows.length - 1 ? out : L.net(`or.${L.names[out]}.${r}`)
        L.stamp(orCell('or', up), x, row(r), CONTROL, { is, chain: cur, sum }, 'or')
        cur = sum
      }
    }
  }
  const drop = (x: number, name: (typeof TERMS)[number], up: boolean) => {
    const r = TERMS.indexOf(name), ly = row(r) + 10
    L.hline(isa[name], ly, xCond, x)
    L.vline(isa[name], x, ly, up ? plaTop - 1 : yPla)
  }
  const aluOps = ['ADD', 'SUB', 'AND', 'OR', 'XOR', 'SHL', 'SHR', 'SAR'] as const
  const writes = L.net('ctl.writes'), valid = L.net('ctl.valid'), memop = L.net('ctl.memop'), memWb = L.net('ctl.memWriteback')
  const special = L.net('ctl.special'), aluOp = L.net('ctl.aluOp')
  plane(xOr, writes, [...aluOps, 'LD', 'POP'], false)
  plane(xOr + 10, valid, TERMS, false)
  const xU = xOr + 20
  plane(xU, alu.sub, ['BEQ', 'BNE', 'BLT', 'BGE', 'BLTU', 'BGEU', 'SUB'], true)
  plane(xU + 10, aluOp, aluOps, true)
  plane(xU + 20, special, ['AND', 'OR', 'XOR', 'SHL', 'SHR', 'SAR'], true)
  plane(xU + 30, alu.eH, ['SHL', 'SHR', 'SAR'], true)
  plane(xU, memop, ['LD', 'ST'], false)
  plane(xU + 10, memWb, ['LD', 'POP'], false)
  ;(['AND', 'OR', 'XOR', 'SHL', 'SAR'] as const).forEach((name, i) => drop(xU + 40 + i * 4, name, true))
  ;(['LD', 'ST', 'POP', 'RET'] as const).forEach((name, i) => drop(xU + 22 + i * 4, name, false))
  for (const name of ['HALT', 'TRAP', 'PUSH', 'POP', 'CALL', 'RET'] as const) L.hline(isa[name], row(TERMS.indexOf(name)) + 10, xCond, xR - 1)
  L.hline(isa.JMP, row(9) + 10, xCond, xOr - 1)

  // ───── 旌节军：选号锁存与近侧门带 ─────
  const xSel = 1040
  phase.forEach((n, i) => {
    const x = [884, xIr + 18, xSel + C.SEL_EN, xIr + OP_COL.en, xPc + PC_COL.en4, xPc + PC_COL.en5][i]
    L.source(n, x, 0)
    L.vline(n, x, 0, i === 0 ? NEAR_Y + PORT_ROW.addrPc : i === 2 ? NEAR_Y - 1 : NEAR_ROWS - 4)
  })
  L.hline(phase[0], NEAR_Y + PORT_ROW.addrPc, LAST_B, 884)
  L.source(reset, xPc + PC_COL.nrst, 0)
  L.gate(NOT, reset, null, nrst, xPc + PC_COL.nrst - 1, 30, 'N', CONTROL)
  const fallX = (k: number) => xFall + 1 + k * 2
  const fallY = (k: number) => pair(k) + CR.IR_HI
  const SEL_ORDER = [0, 1, 2, 3, 4, 5, 6]
  const selCell = C.selectCell()
  SEL_ORDER.forEach((k, slot) => {
    const y0 = NEAR_Y + slot * C.SEL_H
    L.stamp(selCell, xSel, y0, CONTROL, { en: phase[2], d: ir[16 + k], q: sel[k] }, `sel${k}`)
    L.vline(ir[16 + k], fallX(k), y0 + 10, fallY(k))
    L.hline(ir[16 + k], y0 + 10, fallX(k), xSel)
    L.hline(ir[16 + k], fallY(k), xFall, fallX(k))
  })
  for (let k = 7; k < 10; k++) {
    const y0 = NEAR_Y + C.regSelectRow(k - 1)
    L.vline(ir[16 + k], fallX(k), y0, fallY(k))
    L.hline(ir[16 + k], fallY(k), xFall, fallX(k))
    L.hline(ir[16 + k], y0, XR, fallX(k))
  }
  selectNets.forEach((n, i) => { if (i < 6 || i === 9) L.hline(n, NEAR_Y + C.regSelectRow(i), XR, i < 6 ? xFall - 3 : 984) })
  const g = (type: Gate, p: number, q: number | null, name: string | number, x: number, yy: number, dir: Dir, block: Block = CONTROL): number => {
    const out = typeof name === 'number' ? name : L.net(name)
    L.gate(type, p, q, out, x, yy, dir, block)
    return out
  }
  const loads = g(AND, phase[4], isa.LD, 'ctl.load', 922, 11, 'W')
  g(OR, phase[0], loads, mc.inMem, 911, 8, 'W')
  g(AND, phase[4], isa.POP, mc.inStk, 911, 15, 'W')
  g(OR, mc.inMem, mc.inStk, mc.open, 911, 24, 'W')
  g(AND, phase[5], memWb, mc.toRes, 911, 42, 'W')
  g(AND, phase[4], isa.ST, mc.store, 911, 53, 'W')
  g(AND, phase[4], memop, mc.addrEa, 911, 62, 'W')
  g(NOT, alu.selI, null, alu.selR, 918, 68, 'W')
  g(NOR, taken, isa.RET, seq, 940, 60, 'N')
  g(AND, phase[5], writes, wr, 994, 68, 'W')

  // ───── 旌节军：栈深计数、停机与报错 ─────
  const illegal = g(NOT, valid, null, 'ctl.illegal', xR + 6, 104, 'E')
  const pushing = g(OR, isa.PUSH, isa.CALL, 'ctl.pushing', xR + 8, 226, 'E')
  const popping = g(OR, isa.POP, isa.RET, 'ctl.popping', xR + 8, 256, 'E')
  const moving = g(OR, pushing, popping, 'ctl.moving', xR + 24, 268, 'N')
  const sp = word('sp', 5)
  const depth = C.depthCell()
  const ySp = 290
  let spCarry = moving
  for (let k = 0; k < 5; k++) {
    const co = L.net(`sp.carry${k}`)
    L.stamp(depth, xR, ySp + k * C.SP_H, CONTROL, { q: sp[k], down: popping, en4: phase[4], en5: phase[5], nrst, ci: spCarry, co }, `sp${k}`)
    spCarry = co
  }
  const ySp2 = ySp + 5 * C.SP_H
  const s01 = g(OR, sp[0], sp[1], 'sp.any01', xR + 6, ySp2 + 14, 'E')
  const s23 = g(OR, sp[2], sp[3], 'sp.any23', xR + 6, ySp2 + 24, 'E')
  const s03 = g(OR, s01, s23, 'sp.any', xR + 18, ySp2 + 18, 'E')
  const empty = g(NOR, s03, sp[4], 'sp.empty', xR + 28, ySp2 + 14, 'E')
  const under = g(AND, empty, popping, 'ctl.underflow', xR + 40, ySp2 + 12, 'E')
  const over = g(AND, sp[4], pushing, 'ctl.overflow', xR + 40, ySp2 + 24, 'E')
  const badStack = g(OR, under, over, 'ctl.stackFault', xR + 54, ySp2 + 18, 'E')
  const bad = g(OR, illegal, isa.TRAP, 'ctl.bad', xR + 18, 126, 'E')
  const faulty = g(OR, bad, badStack, 'ctl.faulty', xR + 30, 134, 'E')
  const stop = g(OR, faulty, isa.HALT, 'ctl.stop', xR + 18, 112, 'E')
  const trip = C.tripCell()
  L.stamp(trip, xR + 34, 106, CONTROL, { cond: stop, mem: phase[4], nrst, q: wire('halt') }, 'halt')
  L.stamp(trip, xR + 34, 150, CONTROL, { cond: faulty, mem: phase[4], nrst, q: wire('fault') }, 'fault')
  g(AND, phase[4], pushing, stackWrite, xR + 8, ySp2 + 46, 'N')
  g(AND, phase[4], isa.PUSH, push, xR + 26, ySp2 + 46, 'N')
  g(AND, phase[4], isa.CALL, call, xR + 46, ySp2 + 46, 'N')
  const preCell = C.predecodeCell()
  L.stamp(preCell, xR, plaTop - C.PRE_H, CONTROL, { u: sp[0], v: sp[1], p0: pre[0], p1: pre[1], p2: pre[2], p3: pre[3] }, 'pre0')
  L.stamp(preCell, xR + C.PRE_W, plaTop - C.PRE_H, CONTROL, { u: sp[2], v: sp[3], p0: pre[4], p1: pre[5], p2: pre[6], p3: pre[7] }, 'pre1')

  // ───── 筹算军的门带：移位译码与结果选通 ─────
  const yGate = FAR_ROWS - 14
  for (const [n, x] of [[alu.selI, OP_COL.selI], [alu.selR, OP_COL.selR], [phase[3], OP_COL.en]] as const) L.vline(n, XR + x, pair(15) + 29, FAR_ROWS - 1)
  g(AND, phase[5], aluOp, alu.oe, 894, yGate, 'W', ALU)
  g(NOT, special, null, alu.eS, xMux + MUX_COL.sum - 1, yGate, 'N', ALU)
  g(XOR, carry[32], alu.p31, lt, xMux + MUX_COL.c32, yGate + 1, 'S', ALU)
  g(AND, a[31], alu.sar, fill, xMux + MUX_COL.a31, yGate - 3, 'S', ALU)
  g(NOT, alu.left, null, right, 1196, yGate - 3, 'W', ALU)
  stageCtl.forEach((ctl, k) => {
    const cx = stageX[k]
    g(NOT, b[k], null, ctl.eN, cx - 5, yGate + 2, 'N', ALU)
    g(AND, b[k], right, ctl.eR, cx + 1, yGate + 2, 'N', ALU)
    g(AND, b[k], alu.left, ctl.eL, cx + 7, yGate + 2, 'N', ALU)
  })
  L.route(L.names.map((_, i) => i), { x0: LAST_B, y0: 0, x1: CPU_W - 1, y1: CPU_H - 1 })
  return { L, buses }
}

const regionAt = (x: number, y: number): number => {
  for (const r of REGIONS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r.id
  return -1
}

/** 造出整座中军：网表、站位、队列 */
export function buildChip(): Chip {
  const { L, buses } = buildLayout()
  const at = (x: number, y: number) => {
    const r = regionAt(x, y)
    if (r >= 0) return r
    // 巷道里的人算到较近的军团名下
    return x > LAST_L && x < XR ? BUS : x <= LAST_L ? (y < FAR_Y ? REGISTERS : STACK) : y < FAR_Y ? CONTROL : ALU
  }
  const e = extract(L, at)
  const blocks: BlockInfo[] = REGIONS.map((r) => ({ ...r, gates: 0, soldiers: 0 }))
  for (const b of L.gateBlock) blocks[b].gates++
  for (let c = 0; c < e.map.length; c += 4) if (e.map[c] !== 0) blocks[(e.map[c + 2] >> 8) & 7].soldiers++
  return {
    netCount: L.names.length, gateCount: L.type.length,
    gateType: Uint8Array.from(L.type), gateIn0: Uint16Array.from(L.in0), gateIn1: Uint16Array.from(L.in1),
    gateOut: Uint16Array.from(L.out), gateBlock: Uint8Array.from(L.gateBlock),
    gateX: e.gateX, gateY: e.gateY, gateInX: e.gateInX, gateInY: e.gateInY,
    map: e.map, blocks, soldiers: e.soldiers,
    buses: Object.fromEntries(Object.entries(buses).map(([k, v]) => [k, Uint16Array.from(v)])),
  }
}
