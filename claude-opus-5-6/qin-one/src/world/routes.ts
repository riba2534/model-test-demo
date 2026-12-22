import { BANK_CELLS, BANK_PITCH, CELLS, CPU, DISK, DISPLAY, RAM_V, SPINE, cellX, cellZ, wordCell } from './board.ts'
import { FB_ADDR, FB_WORDS, IO_DISK } from '../sim/types.ts'

/** 驰道上的一条路线：折线顶点（世界坐标）与累计里程 */
export interface Route { x: number[]; z: number[]; at: number[]; length: number }

const MID = CELLS / 2

function build(points: [number, number][]): Route {
  const x: number[] = [], z: number[] = [], at: number[] = []
  let sum = 0
  points.forEach(([u, v], i) => {
    const px = cellX(u), pz = cellZ(v)
    if (i) sum += Math.hypot(px - x[i - 1]!, pz - z[i - 1]!)
    x.push(px); z.push(pz); at.push(sum)
  })
  return { x, z, at, length: sum }
}

/** 从中军出发，到存放某地址的士兵近旁的街口。全程只走驰道与横街 */
export function routeTo(addr: number): Route {
  if (addr >= IO_DISK) { const u = DISK.u + 300 + ((addr * 977 + performanceSalt++) % (DISK.w - 600)); return build([[MID, CPU.v + CPU.h], [MID, DISK.v - 24], [u, DISK.v - 24], [u, DISK.v + 40]]) }
  if (addr >= FB_ADDR && addr < FB_ADDR + FB_WORDS) {
    const i = addr - FB_ADDR, u = DISPLAY.u + ((i & 31) + 0.5) * 48
    return build([[MID, CPU.v], [MID, DISPLAY.v + DISPLAY.h + 30], [u, DISPLAY.v + DISPLAY.h + 30], [u, DISPLAY.v + DISPLAY.h + 6]])
  }
  const w = wordCell(addr)
  const row = Math.floor((w.v - RAM_V) / BANK_PITCH), street = RAM_V + row * BANK_PITCH + BANK_CELLS + 16, left = w.u < MID
  const inside = street > CPU.v && street < CPU.v + CPU.h
  if (inside) return build([[left ? CPU.u : CPU.u + CPU.w, MID], [left ? CPU.u - 60 : CPU.u + CPU.w + 60, MID], [left ? CPU.u - 60 : CPU.u + CPU.w + 60, street], [w.u + 8, street]])
  const near = street <= CPU.v
  return build([[MID, near ? CPU.v : CPU.v + CPU.h], [MID, street], [w.u + 8, street]])
}
let performanceSalt = 0

/** 里程 s 处的位置与方向 */
export function sample(r: Route, s: number, out: { x: number; z: number; dx: number; dz: number }): void {
  const n = r.at.length
  s = Math.max(0, Math.min(r.length, s))
  let i = 1
  while (i < n - 1 && r.at[i]! < s) i++
  const a = r.at[i - 1]!, b = r.at[i]!, t = b > a ? (s - a) / (b - a) : 0
  const dx = r.x[i]! - r.x[i - 1]!, dz = r.z[i]! - r.z[i - 1]!, l = Math.hypot(dx, dz) || 1
  out.x = r.x[i - 1]! + dx * t; out.z = r.z[i - 1]! + dz * t; out.dx = dx / l; out.dz = dz / l
}

export const SPINE_HALF_M = (SPINE.w / 2) * (6000 / CELLS)
