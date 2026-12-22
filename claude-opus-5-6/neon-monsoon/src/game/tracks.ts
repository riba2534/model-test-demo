/** 赛道与主题数据。控制点是均匀三次 B 样条的控制多边形：[x, y, z, 路宽]，单位米。 */

export interface Theme {
  /** 三种主霓虹色（线性空间 0..1），招牌、灯带、灯光图都从这里取色 */
  neon: [string, string, string]
  accent: string
  fogLow: string
  fogHigh: string
  skyGlow: string
  windowWarm: number
  fogDensity: number
  rain: number
  puddle: number
  /** 全息巨物：0 鲸，1 蝠鲼，2 水母 */
  creature: 0 | 1 | 2
}

export interface MusicSpec {
  bpm: number
  /** 根音 MIDI 号 */
  root: number
  /** 每小节和弦：相对根音的半音与是否大三和弦 */
  chords: { off: number; major: boolean }[]
  lead: number[]
  drive: number
}

export interface TrackDef {
  id: string
  name: string
  en: string
  desc: string
  stars: number
  laps: number
  seed: number
  points: [number, number, number, number][]
  /** 以下位置都用圈长比例 0..1 表示 */
  tunnels: [number, number][]
  boosts: { u: number; t: number }[]
  gates: number[]
  /** 跃台：u 处为台沿，之前缓升 rise 米，之后路面迅速落回 */
  jumps?: { u: number; rise: number }[]
  theme: Theme
  music: MusicSpec
}

export const TRACKS: TrackDef[] = [
  {
    id: 'rainport',
    name: '雨港环线',
    en: 'RAINPORT LOOP',
    desc: '贴着夜市与码头仓库的宽阔环线，弯道舒缓，适合练习踩拍出弯。',
    stars: 1,
    laps: 3,
    seed: 20771,
    points: [
      [0, 2, 210, 19], [0, 2, 70, 19], [0, 2, -80, 19], [10, 2, -230, 19], [66, 3, -335, 20],
      [190, 5, -355, 20], [292, 7, -290, 20], [296, 7, -180, 19], [236, 5, -96, 18], [252, 4, 14, 18],
      [362, 7, 62, 19], [472, 11, 20, 19], [566, 13, 90, 20], [552, 11, 232, 20], [440, 6, 302, 19],
      [330, 4, 268, 18], [230, 4, 322, 18], [200, 4, 436, 19], [90, 3, 470, 20], [6, 2, 372, 19],
    ],
    tunnels: [[0.47, 0.55]],
    boosts: [{ u: 0.09, t: -3.5 }, { u: 0.335, t: 3.5 }, { u: 0.6, t: -3 }, { u: 0.9, t: 3 }],
    gates: [0.2, 0.7],
    theme: {
      neon: ['#ff2a78', '#18e0ff', '#ffa22e'], accent: '#ff2a78',
      fogLow: '#3a1238', fogHigh: '#0a1230', skyGlow: '#6a2358',
      windowWarm: 0.62, fogDensity: 0.0042, rain: 1, puddle: 1, creature: 0,
    },
    music: {
      bpm: 116, root: 45, drive: 0.4,
      chords: [{ off: 0, major: false }, { off: -4, major: true }, { off: 3, major: true }, { off: -2, major: true }],
      lead: [7, -1, 10, -1, 12, -1, 10, 7, 5, -1, 7, -1, 3, -1, -1, -1, 7, -1, 10, -1, 15, -1, 14, 10, 12, -1, -1, -1, 10, -1, -1, -1],
    },
  },
  {
    id: 'helix',
    name: '天穹螺旋',
    en: 'SKYLINE HELIX',
    desc: '沿螺旋匝道爬上三十米高架，从楼宇之间的跃台腾空，再俯冲回到地面。',
    stars: 2,
    laps: 3,
    seed: 48211,
    points: [
      [0, 5, 300, 19], [0, 5, 170, 19], [0, 5, 40, 19], [-14, 6, -80, 19], [52, 9, -178, 20], [168, 13, -150, 20],
      [196, 17, -34, 20], [96, 21, 40, 20], [-14, 25, -20, 20], [-8, 29, -140, 20], [92, 32, -216, 19],
      [230, 34, -214, 18], [360, 34, -170, 18], [462, 34, -86, 18], [486, 34, 40, 18], [430, 33, 150, 18],
      [452, 33, 262, 18], [506, 34, 356, 19], [488, 22, 480, 20], [390, 17, 560, 20], [272, 14, 520, 19],
      [196, 12, 590, 18], [90, 9, 640, 19], [6, 6, 552, 19], [0, 5, 430, 19],
    ],
    tunnels: [[0.86, 0.93]],
    boosts: [{ u: 0.05, t: 3.5 }, { u: 0.42, t: -3 }, { u: 0.655, t: 0 }, { u: 0.8, t: 3 }],
    gates: [0.15, 0.52, 0.76],
    jumps: [{ u: 0.67, rise: 2.4 }],
    theme: {
      neon: ['#22f0d2', '#4a74ff', '#ff5fd0'], accent: '#22f0d2',
      fogLow: '#0c2f3e', fogHigh: '#0b1034', skyGlow: '#1d4a6a',
      windowWarm: 0.32, fogDensity: 0.0036, rain: 0.8, puddle: 0.8, creature: 1,
    },
    music: {
      bpm: 128, root: 41, drive: 0.65,
      chords: [{ off: 0, major: false }, { off: 3, major: true }, { off: 10, major: true }, { off: 5, major: false }],
      lead: [12, -1, -1, 14, -1, 15, -1, -1, 14, -1, 10, -1, 7, -1, 10, -1, 12, -1, -1, 19, -1, 17, -1, 15, 14, -1, -1, -1, 10, -1, 7, -1],
    },
  },
  {
    id: 'core',
    name: '熔芯禁区',
    en: 'CORE ZERO',
    desc: '工业反应堆外围的连续发卡弯，路窄、积水深，全程都在漂移。',
    stars: 3,
    laps: 3,
    seed: 90417,
    points: [
      [-210, 3, 0, 17], [-70, 3, -6, 17], [80, 3, -6, 17], [220, 4, 0, 17], [326, 6, 40, 18],
      [340, 8, 142, 18], [246, 9, 196, 18], [130, 9, 186, 17], [66, 9, 262, 18], [120, 8, 356, 18],
      [240, 6, 344, 17], [350, 6, 330, 17], [462, 8, 366, 18], [488, 11, 482, 18], [390, 13, 566, 18],
      [276, 12, 520, 17], [176, 9, 470, 17], [66, 7, 520, 17], [-40, 6, 590, 18], [-160, 5, 556, 18],
      [-186, 4, 440, 18], [-92, 4, 356, 18], [-96, 4, 246, 17], [-216, 4, 208, 17], [-330, 3, 150, 18], [-326, 3, 34, 18],
    ],
    tunnels: [[0.4, 0.47]],
    boosts: [{ u: 0.03, t: 0 }, { u: 0.385, t: 2.5 }, { u: 0.63, t: -2.5 }, { u: 0.86, t: 2.5 }],
    gates: [0.11, 0.55, 0.9],
    theme: {
      neon: ['#ff5a1c', '#ffd23e', '#b04bff'], accent: '#ff6a24',
      fogLow: '#42180c', fogHigh: '#160c26', skyGlow: '#7a2c14',
      windowWarm: 0.8, fogDensity: 0.005, rain: 1.2, puddle: 1.35, creature: 2,
    },
    music: {
      bpm: 138, root: 40, drive: 0.95,
      chords: [{ off: 0, major: false }, { off: 0, major: false }, { off: 1, major: true }, { off: -2, major: false }],
      lead: [12, 12, -1, 13, -1, 12, -1, 10, 12, -1, 7, -1, 8, -1, 7, -1, 12, 12, -1, 15, -1, 13, -1, 12, 10, -1, 8, -1, 7, -1, -1, -1],
    },
  },
]
