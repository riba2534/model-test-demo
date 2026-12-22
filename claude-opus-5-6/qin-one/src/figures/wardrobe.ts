/** 步卒与文吏的穿戴：每人由几件造型拼成。衣着与头各由一个 0–1 的随机数决定，近处与远处、处理器与着色器共用同一套规则 */
import type { CastId } from './catalog.ts'
import { Mat, type FigureKind } from './types.ts'

const PIECES = ['limbs', 'tunicA', 'tunicB', 'robeA', 'robeB', 'cuirass', 'pauldrons', 'head0', 'head1', 'head2', 'head3', 'head4', 'head5', 'head6', 'head7'] as const satisfies readonly CastId[]
const HEADS = 8
/** 披甲带披膊的比例，与披甲的总比例；其余只穿战袍 */
const FULL = 0.45, ARMED = 0.66
/** 着色器：dressOf 给出衣着（0 披甲带披膊，1 披甲，2 只穿战袍）；整人简模一律披甲，worn 按衣着把甲（arm 标出披膊）换成袍 */
export const DRESS_GLSL = `int dressOf(float h){ return h<${FULL}?0:h<${ARMED}?1:2; }
int worn(int mat, float arm, int dress){ return mat==${Mat.ARMOR}&&(dress==2||(dress==1&&arm>.5))?${Mat.ROBE}:mat; }`

const at = (id: typeof PIECES[number]) => PIECES.indexOf(id)
const DRESS = [['tunicA', 'cuirass', 'pauldrons'], ['tunicB', 'cuirass', 'pauldrons'], ['tunicA', 'cuirass'], ['tunicB', 'cuirass'], ['robeA'], ['robeB']] as const
/** 全部搭配，各为一组件号 */
const OUTFITS: number[][] = DRESS.flatMap(d => Array.from({ length: HEADS }, (_, k) => [at('limbs'), ...d.map(at), at(`head${k}` as 'head0')]))
/** 衣着随机数与头的随机数 → 搭配 */
function outfit(dress: number, head: number): readonly number[] {
  const kind = dress < FULL ? 0 : dress < ARMED ? 1 : 2, alt = Math.floor(dress * 1024) & 1
  return OUTFITS[(kind * 2 + alt) * HEADS + Math.min(HEADS - 1, Math.floor(head * HEADS))]!
}

/** 文吏：手与宽袖人人相同，衣身两种，头四种 */
const CLERK_PIECES = ['scroll', 'gownA', 'gownB', 'sage0', 'sage1', 'sage2', 'sage3'] as const satisfies readonly CastId[]
const CLERKS: number[][] = [1, 2].flatMap(g => [3, 4, 5, 6].map(h => [0, g, h]))
const clerk = (dress: number, head: number): readonly number[] => CLERKS[(dress < 0.5 ? 0 : 4) + Math.min(3, Math.floor(head * 4))]!

/** 近处拼成一个人的各件，与按两个随机数取件的函数。pieces 为空即始终是整个人；拼装的人在第 2 级起也换成整人简模 */
export interface Costume { pieces: readonly CastId[]; pick: (dress: number, head: number) => readonly number[] }
const WHOLE: Costume = { pieces: [], pick: () => [0] }
const COSTUMES: Partial<Record<FigureKind, Costume>> = { soldier: { pieces: PIECES, pick: outfit }, scribe: { pieces: CLERK_PIECES, pick: clerk } }
export const costume = (kind: FigureKind): Costume => COSTUMES[kind] ?? WHOLE
