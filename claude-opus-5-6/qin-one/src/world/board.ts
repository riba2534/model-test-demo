/**
 * 阵图：秦一号在地面上的坐标与分区。
 *
 * 世界坐标以米计，金字塔中心在原点，y 向上；方阵铺在金字塔的 -z 方向，士兵默认面朝 +z（面向金字塔）。
 * 方阵边长六公里，划成 6144 × 6144 个站位。u 向右（+x），v 由近及远（-z）。
 */
export const CELLS = 6144
export const BOARD_M = 6000
/** 相邻两名士兵的间距（米） */
export const S = BOARD_M / CELLS
/** 方阵近边的 z 坐标 */
export const BOARD_Z0 = -460

export const cellX = (u: number) => (u + 0.5 - CELLS / 2) * S
export const cellZ = (v: number) => BOARD_Z0 - (v + 0.5) * S
export const worldU = (x: number) => x / S + CELLS / 2
export const worldV = (z: number) => (BOARD_Z0 - z) / S

export interface Rect { u: number; v: number; w: number; h: number }

/** 显示阵列：256 × 96 个像素，每个像素由 6 × 6 名士兵举同色大旗 */
export const FB_W = 256
export const FB_H = 96
export const PIXEL_CELLS = 6
export const DISPLAY: Rect = { u: CELLS / 2 - (FB_W * PIXEL_CELLS) / 2, v: 128, w: FB_W * PIXEL_CELLS, h: FB_H * PIXEL_CELLS }

/** 中军（CPU）：每个站位都由门级网表布线得到 */
export const CPU_W = 1280
export const CPU_H = 1280
export const CPU: Rect = { u: CELLS / 2 - CPU_W / 2, v: CELLS / 2 - CPU_H / 2, w: CPU_W, h: CPU_H }

/** 内存：左右各四列、共八行营，每营 32 × 32 个字，每个字 16 × 16 人 */
export const RAM_WORDS = 65536
export const WORD_CELLS = 16
export const BANK_WORDS = 32
export const BANK_CELLS = BANK_WORDS * WORD_CELLS
export const BANK_PITCH = 544
export const RAM_U_LEFT = 112
export const RAM_U_RIGHT = 3856
export const RAM_V = 784
export const RAM_COLS = 4
export const RAM_ROWS = 8

/** 外存（文吏）：最远处 */
export const DISK: Rect = { u: 96, v: 5264, w: 5952, h: 784 }

/** 贯穿全阵的主驰道（系统总线），以及中军外的环道 */
export const SPINE: Rect = { u: CELLS / 2 - 64, v: 704, w: 128, h: 4560 }
export const RING = 96

/** 字地址 → 该字左上角站位 */
export function wordCell(addr: number): { u: number; v: number } {
  const bank = (addr >> 10) & 63
  const col = bank & 7
  const row = bank >> 3
  const u0 = col < 4 ? RAM_U_LEFT + col * BANK_PITCH : RAM_U_RIGHT + (col - 4) * BANK_PITCH
  const v0 = RAM_V + row * BANK_PITCH
  return { u: u0 + (addr & 31) * WORD_CELLS, v: v0 + ((addr >> 5) & 31) * WORD_CELLS }
}
