import { FB_ADDR, compileEdict } from '../src/sim/index.ts'
import type { Job, JobSegment, Machine, Rasterize } from '../src/sim/index.ts'

/** 测试用的假字：每个字画成一个方框，内有一道随字而变的横线 */
export const boxes: Rasterize = (text, w, h) => {
  const out = new Uint8Array(w * h), chars = [...text], cw = Math.floor(w / chars.length)
  chars.forEach((c, i) => {
    const bar = 2 + (c.codePointAt(0)! % Math.max(1, h - 4))
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < cw - 1; x++) if (y === 1 || y === h - 2 || x === 1 || x === cw - 2 || y === bar) out[y * w + i * cw + x] = 1
  })
  return out
}

export function edict(text: string): Job {
  const j = compileEdict(text, boxes)
  if ('error' in j) throw new Error(`${text}：${j.error}`)
  return j
}

export const rawJob = (segments: JobSegment[], entry = 0): Job => ({ kind: 'test', title: '', edict: '', about: '', entry, segments, readout: () => '', estimate: 0, listing: '', code: [] })

export function finish(m: Machine, job: Job, limit = 2e8): number {
  m.load(job)
  let n = 0
  while (!m.halted && n < limit) n += m.run(1_000_000)
  return n
}

export const pixel = (m: Machine, x: number, y: number) => (m.ram[FB_ADDR + y * 32 + (x >> 3)] >>> ((x & 7) * 4)) & 15

export function random(seed: number): (n: number) => number {
  let s = seed >>> 0
  return (n) => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n }
}

/** 从信号值拼出一个字 */
export function word(m: Machine, bus: string): number {
  const nets = m.chip.buses[bus]
  let v = 0
  for (let i = 0; i < nets.length; i++) v |= m.netValue[nets[i]] << i
  return v
}
