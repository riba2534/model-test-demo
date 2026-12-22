import type { FigureKind } from './types.ts'

/** 着色器宏 FIGURE_KIND 的取值，默认 0 */
export const FIGURE_KIND: Record<FigureKind, number> = { soldier: 0, scribe: 1, rider: 2, emperor: 3, neumann: 4, newton: 5, officer: 6, drummer: 7 }

type C = readonly [number, number, number]
export interface TintSet { robe: C; armor: C; cord: C; trouser: C; flagR: C; flagL: C; skin: number; wear: number }
/** 阵旗两色：靛蓝为 0、杏黄为 1，供方阵着色器引用（线性空间） */
export const FLAG_INDIGO: C = [0.014, 0.036, 0.118], FLAG_APRICOT: C = [0.72, 0.4, 0.115]
/** 沧国服色：靛青漆甲、赭色下裳、铜扣 */
const LACQUER: C = [0.015, 0.032, 0.062], OCHRE: C = [0.21, 0.092, 0.034]
/** 各人物的推荐配色（线性空间），使用方可在此基础上逐人抖动。轻骑的 flagL 用作马的毛色 */
export const TINTS: Record<FigureKind, TintSet> = {
  soldier: { robe: OCHRE, armor: LACQUER, cord: [0.44, 0.22, 0.055], trouser: [0.13, 0.115, 0.085], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.5, wear: 0.5 },
  scribe: { robe: [0.24, 0.205, 0.15], armor: LACQUER, cord: [0.03, 0.062, 0.125], trouser: [0.3, 0.26, 0.2], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.3, wear: 0.15 },
  rider: { robe: [0.17, 0.075, 0.03], armor: [0.018, 0.036, 0.068], cord: [0.44, 0.22, 0.055], trouser: [0.07, 0.08, 0.09], flagR: FLAG_APRICOT, flagL: [0.052, 0.022, 0.012], skin: 0.6, wear: 0.6 },
  // 水正陆衡：armor 为蓑草色
  emperor: { robe: [0.04, 0.066, 0.076], armor: [0.27, 0.18, 0.08], cord: [0.36, 0.17, 0.045], trouser: [0.09, 0.085, 0.07], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.62, wear: 0.35 },
  // 算师阿筹
  neumann: { robe: [0.34, 0.28, 0.19], armor: LACQUER, cord: [0.036, 0.075, 0.15], trouser: [0.07, 0.088, 0.105], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.18, wear: 0.15 },
  // 沧君
  newton: { robe: [0.4, 0.375, 0.32], armor: LACQUER, cord: [0.15, 0.12, 0.08], trouser: [0.32, 0.295, 0.25], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.28, wear: 0 },
  officer: { robe: [0.1, 0.112, 0.115], armor: LACQUER, cord: [0.46, 0.24, 0.06], trouser: [0.27, 0.12, 0.035], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.45, wear: 0.2 },
  drummer: { robe: [0.045, 0.072, 0.105], armor: LACQUER, cord: [0.44, 0.2, 0.05], trouser: [0.13, 0.115, 0.085], flagR: FLAG_APRICOT, flagL: FLAG_INDIGO, skin: 0.7, wear: 0.4 },
}
