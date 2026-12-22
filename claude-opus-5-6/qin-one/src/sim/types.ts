/**
 * 秦一号的模拟核心：真实的门级网表、其上的指令集，以及把诏令编译成机器码的工具。
 * 本目录不依赖浏览器与 Three.js，可以在 Node 与 Web Worker 里运行。
 */

/** 门部件。前八种与原著中的演示一致；TRI 为三态门（in1 为使能） */
export const Gate = { AND: 0, OR: 1, NAND: 2, NOR: 3, XOR: 4, XNOR: 5, NOT: 6, TRI: 7, BUF: 8 } as const
export type Gate = (typeof Gate)[keyof typeof Gate]

/** 站位上士兵的职责 */
export const Role = { NONE: 0, RELAY: 1, IN: 2, OUT: 3 } as const
export type Role = (typeof Role)[keyof typeof Role]

/** 中军由五个军团构成 */
export const Block = { CONTROL: 0, REGISTERS: 1, ALU: 2, STACK: 3, BUS: 4 } as const
export type Block = (typeof Block)[keyof typeof Block]

export interface BlockInfo {
  id: Block
  /** 军团名，例如「演算军」 */
  name: string
  /** 对应的计算机部件，例如「加法器与逻辑单元」 */
  part: string
  /** 在中军站位图里的范围 */
  x: number; y: number; w: number; h: number
  gates: number
  soldiers: number
}

/** 可结构化克隆，在 Worker 里生成后传给主线程 */
export interface Chip {
  netCount: number
  gateCount: number
  /** 以下均按门编号索引。没有第二输入时 in1 = 0xffff */
  gateType: Uint8Array
  gateIn0: Uint16Array
  gateIn1: Uint16Array
  gateOut: Uint16Array
  gateBlock: Uint8Array
  /** 出的站位（中军站位图坐标） */
  gateX: Uint16Array
  gateY: Uint16Array
  /** 两名入的站位，没有第二输入时重复入 1 */
  gateInX: Uint16Array // 长度 2 * gateCount
  gateInY: Uint16Array
  /**
   * 站位图，CPU_W * CPU_H * 4，行主序，y 与 v 同向（由近及远）：
   *   [0] 信号编号 + 1（0 表示无人）
   *   [1] 该士兵距信号源头经过的传令兵人数
   *   [2] role | facing << 4 | block << 8。facing 为 0–7，表示士兵面朝哪里，
   *       0 = +v（远离金字塔），1 = +u+v，2 = +u，3 = +u-v，4 = -v（面向金字塔），5 = -u-v，6 = -u，7 = -u+v。
   *       传令兵面朝他的上一人，出面朝两名入，入面朝把信号递给他的人
   *   [3] 所属门编号 + 1（传令兵为 0）
   */
  map: Uint16Array
  blocks: BlockInfo[]
  soldiers: number
  /** 供讲解用的信号组，例如 alu.a、alu.b、alu.sum、reg[3]、ir、pc、flags，低位在前 */
  buses: Record<string, Uint16Array>
}

/** 六通鼓：一条指令的六个节拍 */
export const Phase = { FETCH: 0, DECODE: 1, READ: 2, EXECUTE: 3, MEMORY: 4, WRITEBACK: 5 } as const
export type Phase = (typeof Phase)[keyof typeof Phase]

/** 总线上的一次传令：由驰道上的轻骑兵携带 */
export interface BusTransfer {
  kind: 'fetch' | 'load' | 'store' | 'disk'
  addr: number
  data: number
}

/** 一个节拍里真实发生的信号翻转。t 以「人次」计：一名士兵看清上一人并举旗算 1 */
export interface Beat {
  phase: Phase
  /** 本节拍内按时间排序的信号翻转，三个数组等长 */
  net: Uint16Array
  value: Uint8Array
  t: Float32Array
  /** 信号全部稳定所需的人次（已计入传令队列的长度） */
  settle: number
  bus?: BusTransfer
}

export interface InstrInfo {
  pc: number
  word: number
  /** 反汇编，例如「ADD r1, r2, r3」 */
  text: string
  /** 白话，例如「把 r2 与 r3 相加，记入 r1」 */
  gloss: string
}

export interface Stats {
  instructions: number
  /** 旗语次数：所有门与传令兵改举旗的总人次。快速执行时按门级采样推算 */
  flags: number
  /** 门的翻转次数，同上 */
  flips: number
  /** 驰道传令次数 */
  trips: number
  /** 传令骑兵的总行程（米），按真实阵图距离计算 */
  meters: number
  /** 按真人执行估算的总秒数（反应 0.25 秒一人次，轻骑 12 米每秒） */
  humanSeconds: number
}

export interface Machine {
  readonly chip: Chip
  /** 64K 字内存，直接可读。FB_ADDR 起为显存 */
  readonly ram: Uint32Array
  readonly netValue: Uint8Array
  readonly halted: boolean
  readonly fault: string | null
  readonly stats: Stats
  /** 写往外存的字，按顺序追加（文吏的记录） */
  readonly output: number[]
  /** 自上次 takeDirty 以来写过的地址；数量过多时返回 'all' */
  takeDirty(): number[] | 'all'
  load(job: Job): void
  /** 即将执行的指令 */
  peek(): InstrInfo
  /** 快速执行，最多 n 条，返回实际条数。停机或执行到断点指令 BRK 时提前返回 */
  run(n: number): number
  /** 以门级网表真实执行一条指令，返回六个节拍。执行后体系结构状态与 run(1) 逐位一致 */
  stepGates(): Beat[]
  /** 令网表的锁存器与信号同步到当前体系结构状态（run 之后切回门级演示时调用），返回同步后的 netValue */
  syncGates(): Uint8Array
  /** 强制某个信号恒为 value，模拟出错的士兵；传 null 解除 */
  setStuck(net: number | null, value?: 0 | 1): void
}

export interface JobSegment { addr: number; data: Uint32Array }

export interface Job {
  /** 命令类型，例如 calc、pi、primes、fib、life、mandel、sort、text、threebody、selftest、table */
  kind: string
  /** 诏书标题，例如「算」「推演三日」 */
  title: string
  /** 归一化后的诏令原文 */
  edict: string
  /** 一句话说明机器将怎么算，给玩家看 */
  about: string
  entry: number
  segments: JobSegment[]
  /** 把外存输出翻译成给玩家看的结果 */
  readout(output: readonly number[]): string
  /** 预计指令条数，用来决定演示节奏；允许粗估 */
  estimate: number
  /** 源程序，供界面展示 */
  listing: string
}

export interface EdictError { error: string; hint?: string }

/** 把一段文字光栅化为单色位图：返回 width*height 字节，非零为笔画 */
export type Rasterize = (text: string, width: number, height: number) => Uint8Array

/** 显存：每像素 4 位，每字 8 像素，低半字节在左；第 0 行离金字塔最远（画面顶端） */
export const FB_ADDR = 0xf000
export const FB_WORDS = 3072
/** 写此地址即把一个字交给外存（文吏）记录 */
export const IO_DISK = 0xff00

/** 旗色表，显存像素值与内存半字节共用。0 为不举旗 */
export const PALETTE_NAMES = ['偃', '素', '玄', '赤', '绛', '橙', '黄', '缃', '绿', '青', '碧', '蓝', '靛', '紫', '赭', '灰'] as const

/** 三体推演写往外存的格式：每条记录 8 个字，依次为 t、x1、y1、x2、y2、x3、y3、标志位（位 0–2 表示各日是否在地平线上），坐标为 Q16.16 */
export const THREEBODY_RECORD = 8
/** 两年、每 120 小时一个点 */
export const THREEBODY_POINTS = 146
