import type { FigureKind } from './types.ts'

/** 着色器宏 FIGURE_KIND 的取值，默认 0 */
export const FIGURE_KIND: Record<FigureKind, number> = { soldier: 0, scribe: 1, rider: 2, emperor: 3, neumann: 4, newton: 5, officer: 6, drummer: 7 }

type C = readonly [number, number, number]
export interface TintSet { robe: C; armor: C; cord: C; trouser: C; flagR: C; flagL: C; skin: number; wear: number }
const WHITE: C = [0.78, 0.74, 0.66], BLACK: C = [0.007, 0.0065, 0.008]
/** 各人物的推荐配色（线性空间），使用方可在此基础上逐人抖动。轻骑的 flagL 用作马的毛色 */
export const TINTS: Record<FigureKind, TintSet> = {
  soldier: { robe: [0.062, 0.024, 0.02], armor: [0.042, 0.03, 0.025], cord: [0.36, 0.045, 0.026], trouser: [0.075, 0.075, 0.06], flagR: WHITE, flagL: BLACK, skin: 0.5, wear: 0.5 },
  scribe: { robe: [0.06, 0.075, 0.085], armor: [0.05, 0.036, 0.03], cord: [0.26, 0.04, 0.03], trouser: [0.3, 0.26, 0.2], flagR: WHITE, flagL: BLACK, skin: 0.3, wear: 0.15 },
  rider: { robe: [0.075, 0.026, 0.021], armor: [0.05, 0.036, 0.03], cord: [0.4, 0.05, 0.028], trouser: [0.06, 0.07, 0.08], flagR: [0.42, 0.035, 0.02], flagL: [0.052, 0.022, 0.012], skin: 0.6, wear: 0.6 },
  emperor: { robe: [0.016, 0.014, 0.017], armor: [0.12, 0.03, 0.02], cord: [0.2, 0.026, 0.02], trouser: [0.115, 0.02, 0.016], flagR: WHITE, flagL: BLACK, skin: 0.25, wear: 0 },
  neumann: { robe: [0.05, 0.052, 0.06], armor: [0.05, 0.052, 0.06], cord: [0.09, 0.02, 0.024], trouser: [0.05, 0.052, 0.06], flagR: WHITE, flagL: BLACK, skin: 0, wear: 0 },
  newton: { robe: [0.11, 0.026, 0.02], armor: [0.05, 0.036, 0.03], cord: [0.42, 0.3, 0.12], trouser: [0.05, 0.04, 0.035], flagR: WHITE, flagL: BLACK, skin: 0, wear: 0 },
  officer: { robe: [0.028, 0.048, 0.07], armor: [0.05, 0.036, 0.032], cord: [0.36, 0.04, 0.022], trouser: [0.12, 0.022, 0.018], flagR: WHITE, flagL: BLACK, skin: 0.45, wear: 0.2 },
  drummer: { robe: [0.16, 0.075, 0.035], armor: [0.05, 0.036, 0.03], cord: [0.4, 0.05, 0.028], trouser: [0.09, 0.085, 0.07], flagR: WHITE, flagL: BLACK, skin: 0.7, wear: 0.4 },
}
