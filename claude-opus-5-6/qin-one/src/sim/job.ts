import { compile } from './compiler.ts'
import type { AsmFunc } from './compiler.ts'
import { SIZES, font } from './glyphs.ts'
import type { Size } from './glyphs.ts'
import { describe } from './isa.ts'
import { LIBRARY, PRELUDE } from './runtime.ts'
import type { Job } from './types.ts'

const FONT_NAMES: Record<Size, string> = { tiny: '微字', small: '小字', medium: '中字', large: '大字' }

interface Recipe {
  kind: string
  title: string
  edict: string
  about: string
  source: string
  /** 用到的字号；字符表缺省为数字、减号与小数点 */
  fonts?: Partial<Record<Size, string | true>>
  consts?: Record<string, number>
  /** 只有这个程序用到的汇编段落 */
  asm?: Record<string, AsmFunc>
  data?: Record<string, ArrayLike<number>>
  estimate: number
  readout(output: readonly number[]): string
}

/** 每种字号带一段「在第几字列、第几行写一个字」的小程序 */
function fontKit(size: Size, chars: string): string {
  const { words, rows, span } = SIZES[size], n = FONT_NAMES[size]
  return `
设 ${n}模[${chars.length * span}];
法 ${n}(码, 列, 行, 旗) { 抄字(${n}模 + (码 << ${Math.log2(span)}), (行 << 5) + 列, ${words}, ${rows}, 旗); }
法 ${n}数(值, 列, 行, 旗) {
  拆数(值);
  当 (位数 > 0) { 位数 -= 1; ${n}(数位[位数], 列, 行, 旗); 列 += ${words}; }
  归 列;
}
法 ${n}数右(值, 列, 行, 旗) {
  拆数(值);
  设 k = 0;
  当 (k < 位数) { 列 -= ${words}; ${n}(数位[k], 列, 行, 旗); k += 1; }
}
`
}

export function makeJob(r: Recipe): Job {
  let kit = ''
  const data: Record<string, ArrayLike<number>> = { ...r.data }
  for (const [size, chars] of Object.entries(r.fonts ?? {}) as [Size, string | true][]) {
    const set = chars === true ? (size === 'tiny' ? '0123456789' : '0123456789-.') : chars
    kit += fontKit(size, set)
    data[`${FONT_NAMES[size]}模`] = font(size, set)
  }
  const source = r.source.trim()
  const { entry, codeWords, segments } = compile(source + kit, { library: { ...LIBRARY, ...r.asm }, prelude: PRELUDE, consts: r.consts, data })
  return { kind: r.kind, title: r.title, edict: r.edict, about: r.about, entry, segments, readout: r.readout, estimate: Math.round(r.estimate), listing: source, code: Array.from(segments[0]!.data.subarray(0, codeWords), (word, pc) => describe(pc, word)) }
}
