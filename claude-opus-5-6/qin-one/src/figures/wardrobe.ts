/** 步卒的穿戴：每人由几件造型拼成。衣着与头各由一个 0–1 的随机数决定，近处与远处、处理器与着色器共用同一套规则 */
import type { CastId } from './catalog.ts'

export const PIECES = ['limbs', 'tunicA', 'tunicB', 'robeA', 'robeB', 'cuirass', 'pauldrons', 'head0', 'head1', 'head2', 'head3', 'head4', 'head5', 'head6', 'head7'] as const satisfies readonly CastId[]
const HEADS = 8
/** 披甲带披膊的比例，与披甲的总比例；其余只穿战袍 */
const FULL = 0.45, ARMED = 0.66
/** 着色器里的衣着：0 披甲带披膊，1 披甲，2 只穿战袍 */
export const DRESS_GLSL = `int dressOf(float h){ return h<${FULL}?0:h<${ARMED}?1:2; }`

const at = (id: typeof PIECES[number]) => PIECES.indexOf(id)
const DRESS = [['tunicA', 'cuirass', 'pauldrons'], ['tunicB', 'cuirass', 'pauldrons'], ['tunicA', 'cuirass'], ['tunicB', 'cuirass'], ['robeA'], ['robeB']] as const
/** 全部搭配，各为一组件号 */
const OUTFITS: number[][] = DRESS.flatMap(d => Array.from({ length: HEADS }, (_, k) => [at('limbs'), ...d.map(at), at(`head${k}` as 'head0')]))
/** 衣着随机数与头的随机数 → 搭配 */
export function outfit(dress: number, head: number): readonly number[] {
  const kind = dress < FULL ? 0 : dress < ARMED ? 1 : 2, alt = Math.floor(dress * 1024) & 1
  return OUTFITS[(kind * 2 + alt) * HEADS + Math.min(HEADS - 1, Math.floor(head * HEADS))]!
}
