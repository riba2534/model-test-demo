import { Op } from './isa.ts'

/** 每类指令门级执行一次的均值：[信号翻转次数, 旗语人次, 等待安定的人次] */
export const OP_COST: Record<number, readonly [number, number, number]> = {
  [Op.ADD]: [1000, 100000, 10000],
}
