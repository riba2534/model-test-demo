/**
 * 人物网格契约。所有人物在构建时由距离场雕刻后网格化（scripts/bake.ts），几何为静止姿态：
 * 站立、面朝 +z、脚底 y = 0、身高约 1.78 米（含发髻约 1.86 米）、双臂自然下垂略微外张，各手握一面小旗（旗杆贴身竖直向上）。
 */
export type FigureKind =
  | 'soldier'   // 秦军步卒：札甲、右髻、绑腿、方口履，双手各一面小旗
  | 'scribe'    // 文吏：跪坐、深衣、小冠，左手竹简右手笔
  | 'rider'     // 轻骑兵与马合为一个网格，背负令旗
  | 'emperor'   // 秦始皇：冕旒、玄衣纁裳、长剑拖地
  | 'neumann'   // 冯·诺伊曼：二十世纪西装、雪茄
  | 'newton'    // 牛顿：银白假发、十七世纪长外套
  | 'officer'   // 信号官：鹖冠、鱼鳞甲、披风，双手大旗
  | 'drummer'   // 鼓手：赤帻、短褐，双手鼓槌

export interface FigureMesh {
  position: Float32Array   // xyz，静止姿态
  normal: Int16Array       // xyzw 归一化，w 未用
  /** 骨骼：[主骨骼, 次骨骼, 次骨骼权重 0–255, 材质编号] */
  rig: Uint8Array
  /** [环境光遮蔽 0–255, 旗面 u 0–255, 旗面 v 0–255, 自由通道] */
  paint: Uint8Array
  index: Uint32Array
  radius: number
}

/** 一个造型的全部精度：fine 为数米内的特写级，lods 由近到远。late 列出稍后才载入的级（-1 为特写级），到货前 lods 里对应的位置空着 */
export interface Sculpt { fine: FigureMesh | null; lods: FigureMesh[]; late?: readonly number[] }

export const Bone = {
  ROOT: 0, TORSO: 1, HEAD: 2,
  ARM_R: 3, FORE_R: 4, ARM_L: 5, FORE_L: 6,
  THIGH_R: 7, SHIN_R: 8, THIGH_L: 9, SHIN_L: 10,
  /** 旗与杆，随手腕运动并可独立转动 */
  FLAG_R: 11, FLAG_L: 12,
  /** 坐骑 */
  HORSE: 13, NECK: 14, FL_UP: 15, FL_LO: 16, FR_UP: 17, FR_LO: 18, HL_UP: 19, HL_LO: 20, HR_UP: 21, HR_LO: 22, TAIL: 23,
} as const

export const Mat = {
  SKIN: 0, HAIR: 1, ROBE: 2, ARMOR: 3, CORD: 4, LEATHER: 5, BRONZE: 6, WOOD: 7,
  FLAG_R: 8, FLAG_L: 9, TROUSER: 10, BAMBOO: 11, HORSE: 12, MANE: 13, SILK: 14, WOOL: 15, WIG: 16, JADE: 17, EYE: 18, STEEL: 19,
  /** 逐片雕出的甲片，附加通道为片内坐标与片种 */ PLATE: 20,
} as const
