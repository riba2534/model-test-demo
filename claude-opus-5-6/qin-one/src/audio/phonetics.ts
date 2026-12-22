/** 把拼音音节译成声道的运动：共振峰、浊音、送气与擦音随时间的走向 */
import { clamp } from './dsp.ts'

/** 每个关键帧的字段：时刻、三个共振峰、浊音强度、气声强度、擦音强度、擦音中心频率、鼻音程度、响度补偿 */
export const F = { T: 0, F1: 1, F2: 2, F3: 3, VOICE: 4, BREATH: 5, FRIC: 6, FREQ: 7, NASAL: 8, GAIN: 9, SIZE: 10 } as const

type Vowel = keyof typeof VOWELS
/** 男声用力喊唱时的共振峰。大写为变体：A 后 a，E 前半开 e，I/U 韵尾，J 为 ian 的主元音，Z 为 zi，R 为 zhi，Q 为 er，N 为 ng */
const VOWELS = {
  a: [840, 1300, 2620], A: [790, 1120, 2560], J: [640, 1760, 2580], o: [540, 880, 2500], e: [530, 1220, 2460], E: [610, 1960, 2680],
  i: [320, 2240, 3000], u: [370, 740, 2350], v: [320, 1930, 2280], I: [410, 1980, 2650], U: [450, 860, 2400],
  Z: [390, 1420, 2650], R: [400, 1660, 2260], Q: [560, 1330, 1780],
  n: [290, 1620, 2580], N: [310, 1320, 2260], m: [280, 1020, 2250],
} as const

/** 韵母：元音目标与所占比例 */
const FINALS: Record<string, [Vowel, number][]> = {
  a: [['a', 1]], o: [['u', 0.12], ['o', 0.88]], e: [['e', 1]], i: [['i', 1]], u: [['u', 1]], v: [['v', 1]],
  ai: [['a', 0.6], ['I', 0.4]], ei: [['E', 0.55], ['I', 0.45]], ui: [['u', 0.14], ['E', 0.46], ['I', 0.4]], ao: [['A', 0.6], ['U', 0.4]], ou: [['o', 0.55], ['U', 0.45]], iu: [['i', 0.14], ['o', 0.46], ['U', 0.4]],
  ie: [['i', 0.17], ['E', 0.83]], ve: [['v', 0.17], ['E', 0.83]], er: [['e', 0.2], ['Q', 0.8]],
  an: [['a', 0.6], ['n', 0.4]], en: [['e', 0.55], ['n', 0.45]], in: [['i', 0.55], ['n', 0.45]], un: [['u', 0.18], ['e', 0.4], ['n', 0.42]], vn: [['v', 0.55], ['n', 0.45]],
  ang: [['A', 0.6], ['N', 0.4]], eng: [['e', 0.54], ['N', 0.46]], ing: [['i', 0.42], ['e', 0.12], ['N', 0.46]], ong: [['U', 0.55], ['N', 0.45]],
  ia: [['i', 0.15], ['a', 0.85]], iao: [['i', 0.13], ['A', 0.5], ['U', 0.37]], ian: [['i', 0.15], ['J', 0.46], ['n', 0.39]], iang: [['i', 0.13], ['A', 0.49], ['N', 0.38]], iong: [['v', 0.13], ['U', 0.48], ['N', 0.39]],
  ua: [['u', 0.15], ['a', 0.85]], uo: [['u', 0.2], ['o', 0.8]], uai: [['u', 0.13], ['a', 0.5], ['I', 0.37]], uan: [['u', 0.16], ['a', 0.45], ['n', 0.39]], uang: [['u', 0.15], ['A', 0.47], ['N', 0.38]], van: [['v', 0.15], ['J', 0.46], ['n', 0.39]], ueng: [['u', 0.15], ['e', 0.4], ['N', 0.45]],
}

interface Consonant {
  /** 闭塞时长 */
  stop?: number
  /** 爆破或摩擦：时长、中心频率、强度 */
  fric?: [number, number, number]
  /** 送气时长 */
  breath?: number
  /** 浊辅音：时长、共振峰、强度、鼻音 */
  voiced?: [number, readonly number[], number, number]
  /** 过渡段起点的第二共振峰 */
  locus?: number
}

const INITIALS: Record<string, Consonant> = {
  b: { stop: 0.045, fric: [0.012, 900, 0.5], locus: 950 }, p: { stop: 0.045, fric: [0.016, 1100, 0.6], breath: 0.065, locus: 950 },
  d: { stop: 0.045, fric: [0.013, 3700, 0.6], locus: 1720 }, t: { stop: 0.045, fric: [0.022, 4100, 0.8], breath: 0.06, locus: 1720 },
  g: { stop: 0.045, fric: [0.022, 1900, 0.7] }, k: { stop: 0.05, fric: [0.034, 1900, 1], breath: 0.075 },
  z: { stop: 0.03, fric: [0.06, 6800, 0.7], locus: 1500 }, c: { stop: 0.03, fric: [0.11, 6800, 0.8], breath: 0.03, locus: 1500 }, s: { fric: [0.13, 7000, 0.75], locus: 1500 },
  zh: { stop: 0.03, fric: [0.05, 2600, 0.9], locus: 1750 }, ch: { stop: 0.035, fric: [0.105, 2600, 1.1], breath: 0.035, locus: 1750 }, sh: { fric: [0.13, 2550, 1], locus: 1750 },
  j: { stop: 0.03, fric: [0.058, 4300, 0.9], locus: 2050 }, q: { stop: 0.03, fric: [0.11, 4300, 1], breath: 0.03, locus: 2050 }, x: { fric: [0.13, 4500, 0.9], locus: 2050 },
  f: { fric: [0.1, 1700, 0.45], locus: 950 }, h: { fric: [0.03, 1300, 0.4], breath: 0.09 },
  l: { voiced: [0.065, [380, 1520, 2850], 0.5, 0], locus: 1650 }, r: { voiced: [0.08, [370, 1480, 1900], 0.42, 0.1], fric: [0.06, 2500, 0.18], locus: 1500 },
  y: { voiced: [0.07, VOWELS.i, 0.6, 0], locus: 2240 }, w: { voiced: [0.075, VOWELS.u, 0.65, 0], locus: 760 }, yu: { voiced: [0.07, VOWELS.v, 0.6, 0], locus: 1930 },
  n: { voiced: [0.08, VOWELS.n, 0.5, 1], locus: 1600 }, m: { voiced: [0.085, VOWELS.m, 0.5, 1], locus: 950 },
}

/** 零声母与 j/q/x 后的 ü 改写为韵母表里的写法 */
const WHOLE: Record<string, string> = {
  yi: 'i', ya: 'ia', yo: 'o', ye: 'ie', yao: 'iao', you: 'iu', yan: 'ian', yin: 'in', yang: 'iang', ying: 'ing', yong: 'iong', yu: 'v', yue: 've', yuan: 'van', yun: 'vn',
  wu: 'u', wa: 'ua', wo: 'uo', wai: 'uai', wei: 'ui', wan: 'uan', wen: 'un', wang: 'uang', weng: 'ueng', m: 'm', n: 'n', ng: 'N',
}

export interface Syllable { initial: string; path: [Vowel, number][]; tone: number }

/** 解析一个拼音音节，可带声调数字（cheng2）或调号；认不出的写法按出现的元音字母退化 */
export function parse(text: string): Syllable {
  let s = text.toLowerCase().replace(/ü|u:/g, 'v'), tone = 0
  const digit = /[1-5]/.exec(s)
  if (digit) tone = Number(digit[0])
  const marks = ['\u0304', '\u0301', '\u030c', '\u0300']
  s = s.normalize('NFD').replace(/u\u0308/g, 'v').replace(/[\u0300-\u036f]/g, c => { const i = marks.indexOf(c); if (i >= 0) tone = i + 1; return '' }).replace(/[^a-z]/g, '')
  const path = (key: string): [Vowel, number][] => {
    if (FINALS[key]) return FINALS[key]
    if (key === 'm' || key === 'n' || key === 'N') return [[key, 1]]
    const letters = [...key].filter((c): c is Vowel => 'aoeiuv'.includes(c))
    const tail: [Vowel, number][] = key.endsWith('ng') ? [['N', 0.4]] : /[nm]$/.test(key) ? [['n', 0.4]] : []
    const own = letters.length ? letters : ['e' as Vowel], room = 1 - (tail.length ? 0.4 : 0)
    return [...own.map((v): [Vowel, number] => [v, room / own.length]), ...tail]
  }
  if (WHOLE[s]) return { initial: s.startsWith('yu') && s !== 'yo' ? 'yu' : s[0] === 'y' || s[0] === 'w' ? s[0] : '', path: path(WHOLE[s]), tone }
  const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])?(.*)$/.exec(s)!, initial = m[1] ?? ''
  let final = m[2]
  if (final === 'i' && /^(zh|ch|sh|r)$/.test(initial)) return { initial, path: [['R', 1]], tone }
  if (final === 'i' && /^[zcs]$/.test(initial)) return { initial, path: [['Z', 1]], tone }
  if (/^[jqx]$/.test(initial)) final = final.replace(/^u/, 'v')
  if (final === 'ue') final = 've'
  if (final === 'uei') final = 'ui'; if (final === 'iou') final = 'iu'; if (final === 'uen') final = 'un'
  return { initial, path: path(final), tone }
}

/** 声道传递函数对典型声源的能量增益，用来拉平各元音的响度 */
const loudness = new Map<string, number>()
export function vowelGain(f: readonly number[], nasal = 0): number {
  const key = f.join(), hit = loudness.get(key)
  if (hit !== undefined && !nasal) return hit
  let e = 0
  for (let k = 1; k < 34; k++) {
    const w = 130 * k
    let a = 1 / k
    for (const [c, b] of [[f[0], 100], [f[1], 120], [f[2], 180], [3350, 260], [4100, 320]]) a *= (c * c) / Math.hypot(c * c - w * w, b * w)
    // 按听感加权：两千赫兹附近最敏感
    e += (a * (0.35 + Math.min(1, w / 900))) ** 2
  }
  // 只补偿一部分，保留 a 比 i 响的自然差别
  const g = (1 / Math.sqrt(e)) ** 0.8 * (nasal ? 0.62 : 1)
  if (!nasal) loudness.set(key, g)
  return g
}

export type Point = readonly [number, number]
export interface Chant {
  /** 关键帧，每帧 F.SIZE 个数 */
  frames: number[]
  /** 音高曲线：时刻与相对主音的半音数 */
  pitch: Point[]
  /** 首个元音开始之前的辅音时长 */
  lead: number
  /** 从开口到开始收声 */
  hold: number
  /** 含尾音的总时长 */
  duration: number
  onsets: number[]
}

/** 书中军令与常用口令的声调；未列出的按平调处理 */
const TONES: Record<string, string> = {
  'cheng ji suan ji dui lie': '244144', 'ji suan ji dui lie': '44144', 'cheng dui lie': '244', 'jie san': '34', 'jie chu dui lie': '3244', 'fang zhen': '14', 'ling': '4', 'zi jian': '43', 'xi tong zi jian': '4343',
  'qi dong': '34', 'yun xing': '42', 'kai shi': '13', 'kai shi yun xing': '1342', 'kai shi ji suan': '1344', 'chong qi': '23', 'ting': '2', 'jin': '4', 'nuo': '4', 'wan sui': '44', 'da feng': '41', 'feng': '1', 'da qin': '42', 'shuai qi': '14', 'ju qi': '32', 'huan zhen': '44', 'gui wei': '14', 'bing xing': '42', 'qin yi hao': '244',
}
/** 声调走向：起点、终点（半音） */
const CONTOUR: readonly Point[] = [[1.2, -0.3], [1.6, 1.3], [-2, 1.4], [-1.6, -2.1], [2.6, -2.6], [0, -0.6]]

/** 商调式各级相对主音的半音数 */
const STEPS = [0, 2, 5, 7, 10]
const step = (n: number): number => STEPS[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)

/** 把一句军令谱成齐唱：首尾落在主音，中间上扬，末字拖长 */
export function chant(syllables: readonly string[], seed = 1): Chant {
  const list = syllables.map(parse), n = list.length
  const known = TONES[syllables.map(s => s.toLowerCase().replace(/[^a-z]/g, '')).join(' ')]
  const slot = n > 9 ? 0.36 : 0.43, frames: number[] = [], pitch: Point[] = [], onsets: number[] = []
  const push = (t: number, f: readonly number[], voice: number, breath = 0, fric = 0, freq = 3000, nasal = 0): void => { frames.push(t, f[0], f[1], f[2], voice, breath, fric, freq, nasal, vowelGain(f, nasal)) }
  const span = (c: Consonant): number => (c.stop ?? 0) + (c.fric?.[0] ?? 0) + (c.breath ?? 0) + (c.voiced?.[0] ?? 0)
  const shape = [[0, 0, 1, 1, 2, 0], [0, 1, 0, 2, 1, 0], [0, 0, 2, 1, 1, 0]][seed % 3]
  if (!n) return { frames, pitch, lead: 0, hold: 0, duration: 0, onsets }

  const lead = Math.max(0.03, span(INITIALS[list[0].initial] ?? {}))
  let t = lead
  list.forEach((s, i) => {
    const c = INITIALS[s.initial] ?? {}, last = i === n - 1, dur = last ? 1.25 + Math.min(0.35, n * 0.05) : (i === n - 2 || i === 0 ? slot * 1.14 : slot)
    const first = VOWELS[s.path[0][0]], next = last ? {} : INITIALS[list[i + 1].initial] ?? {}
    const back = !s.initial || s.initial === 'g' || s.initial === 'k' || s.initial === 'h'
    const locus = [Math.min(first[0], 420), back ? first[1] : first[1] + ((c.locus ?? first[1]) - first[1]) * 0.7, first[2]]
    // 声母
    let q = t - span(c)
    if (c.stop) { push(q, locus, 0); q += c.stop; push(q, locus, 0) }
    if (c.voiced) {
      const [d, f, a, nasal] = c.voiced, fr = c.fric?.[2] ?? 0
      push(q + 0.012, f, a * 0.8, 0.02, fr, 2500, nasal); push(q + d - 0.012, f, a, 0.02, fr, 2500, nasal)
    } else if (c.fric) {
      const [d, freq, a] = c.fric, soft = d > 0.08 ? 0.03 : 0.004
      push(q + 0.001, locus, 0, 0, 0, freq); push(q + soft, locus, 0, 0.05, a, freq); push(q + d * 0.8, locus, 0, 0.08, a * 0.9, freq); q += d
      push(q, locus, 0, c.breath ? 1.3 : 0.15, a * 0.25, freq)
      if (c.breath) { q += c.breath; push(q - 0.012, [(locus[0] + first[0]) / 2, (locus[1] + first[1]) / 2, first[2]], 0.1, 1.1, 0.05, freq) }
    } else if (i === 0) push(t - 0.02, locus, 0)
    // 韵母：介音短促，主元音拖长，韵尾收束
    const end = t + dur - (last ? 0 : span(next)), room = end - t
    push(t + 0.006, locus, 0.62, 0.1); push(t + 0.032, first.map((x, k) => x + (locus[k] - x) * 0.3), 1, 0.08)
    let u = 0
    s.path.forEach(([v, w], k) => {
      let a = u, b = u + w
      if (last || room > 0.5) { // 长音里介音与韵尾不按比例拉伸
        const glide = s.path.length > 1 && k === 0 && w < 0.3 ? 0.085 / room : null, head = s.path.length > 1 && s.path[0][1] < 0.3 ? 0.085 / room : 0
        const coda = k === s.path.length - 1 && s.path.length > 1 && 'nNIU'.includes(v), hasCoda = s.path.length > 1 && 'nNIU'.includes(s.path[s.path.length - 1][0])
        const tail = hasCoda ? ('nN'.includes(s.path[s.path.length - 1][0]) ? 0.42 : 0.36) : 0
        if (glide !== null) { a = 0; b = glide } else if (coda) { a = 1 - tail; b = 1 } else { a = head; b = 1 - tail }
      }
      u += w
      const f = VOWELS[v], nasal = 'nNm'.includes(v) ? 1 : 0, level = (last ? 1 - 0.18 * a : 1 - 0.22 * a), edge = Math.min(0.05, room * (b - a) * 0.35)
      const from = Math.max(t + 0.055, t + room * a + edge)
      push(from, f, level, 0.05, 0, 3000, nasal); push(Math.max(from + 0.01, t + room * b - edge), f, level * 0.96, 0.05, 0, 3000, nasal)
    })
    const lastV = VOWELS[s.path[s.path.length - 1][0]], nasal = 'nNm'.includes(s.path[s.path.length - 1][0]) ? 1 : 0
    if (last) {
      // 收声由各声部自行完成，口形维持到底
      push(end + 0.9, lastV, 0.7, 0.12, 0, 3000, nasal)
    } else push(end, lastV, next.stop || next.fric ? 0 : 0.3, 0.05, 0, 3000, nasal)
    // 音高
    const tone = s.tone || Number(known?.[i] ?? 0), base = step(n === 1 ? 0 : last ? 0 : shape[Math.min(4, Math.floor(i * 5 / Math.max(1, n - 1)))])
    const [p0, p1] = CONTOUR[tone], reach = last ? Math.min(0.34, dur) : dur
    pitch.push([t - 0.03, base + p0 * 0.75 + 0.6], [t + 0.06, base + p0 * 0.75], [t + reach * 0.8, base + p1 * 0.7])
    if (last) pitch.push([t + 0.62, base + (tone === 4 ? -0.2 : 0)], [end, base], [end + 0.8, base - 1.2])
    onsets.push(t)
    t += dur
  })
  return { frames, pitch, lead, hold: t, duration: t + 0.75, onsets }
}

/** 单一元音或口形序列的长音，用于哼鸣 */
export function hold(vowels: string, seconds: number): number[] {
  const frames: number[] = [], list = [...vowels] as Vowel[]
  list.forEach((v, i) => {
    const f = VOWELS[v] ?? VOWELS.u, nasal = 'nNm'.includes(v) ? 1 : 0
    for (const at of list.length === 1 ? [0, 1] : [clamp((i + 0.1) / list.length), clamp((i + 0.9) / list.length)]) frames.push(at * seconds, f[0], f[1], f[2], 1, 0.03, 0, 3000, nasal, vowelGain(f, nasal))
  })
  return frames
}
