import { REACTION_S, RIDER_MPS } from './machine.ts'
import { REG_COUNT, STACK_DEPTH } from './isa.ts'
import { RAM_WORDS } from '../world/board.ts'

/** 供介绍文字引用的硬件参数。门数与人数以 Chip 里的实际数字为准 */
export const CHIP_FACTS = {
  wordBits: 32,
  registers: REG_COUNT - 1,
  stackDepth: STACK_DEPTH,
  ramWords: RAM_WORDS,
  beats: 6,
  reactionSeconds: REACTION_S,
  riderMetresPerSecond: RIDER_MPS,
} as const
