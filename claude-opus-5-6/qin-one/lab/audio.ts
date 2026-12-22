/**
 * 声音实验页。直接打开为试听台；带 ?render=<名字>&sec=<秒> 时离线渲染并画出波形与频谱，
 * 可选参数 fmax（频谱上限，赫兹）、from（统计响度的起点，秒）。数据留在 window.report 与 window.samples
 */
import { LAYERS, type Layer } from '../src/audio/ambience.ts'
import { recipes } from '../src/audio/bank.ts'
import { Engine } from '../src/audio/engine.ts'
import { createSound } from '../src/audio/index.ts'
import type { MusicState } from '../src/audio/types.ts'

const STATES: Record<Exclude<MusicState, 'silent'>, string> = { dawn: '黎明', gate: '门部件', command: '统帅', run: '运行', night: '夜', result: '结果', syzygy: '三日连珠', end: '终' }
const NAMES: Record<Layer, string> = { wind: '风', flags: '万旗', hoof: '马蹄', fire: '火', rumble: '地鸣', crowd: '人海' }
const LINE = 'cheng ji suan ji dui lie'

/* ------------------------------------------------------------ 离线渲染 */

type Step = [time: number, run: (e: Engine) => void]
const every = (n: number, gap: number, run: (e: Engine, i: number) => void, from = 0.1): Step[] => Array.from({ length: n }, (_, i) => [from + i * gap, e => run(e, i)])
const bed = (levels: Partial<Record<Layer, number>>): ((e: Engine) => void) => e => e.levels({ wind: 0, flags: 0, hoof: 0, fire: 0, rumble: 0, crowd: 0, ...levels })
const sing = (text: string, size = 1, distance = 0, delay = 0) => (e: Engine): void => e.chorus(text.split(' '), size, distance, delay)

const SCENES: Record<string, Step[]> = {
  silence: [],
  drum: every(4, 1.6, (e, i) => e.drum([0.25, 0.55, 0.8, 1][i])),
  drums: every(12, 0.5, e => e.drum(1)),
  beat: every(12, 0.5, (e, i) => e.beat(i % 6, 1)),
  beatfast: every(90, 0.066, (e, i) => e.beat(i % 6, 1)),
  bell: every(9, 0.6, (e, i) => e.bell(i - 1, 0.8)),
  chorus: [[0.1, sing(LINE)]], solo: [[0.1, sing(LINE, 0)]], mid: [[0.1, sing(LINE, 1, 0.45)]], far: [[0.1, sing(LINE, 1, 0.9)]],
  relay: [[0.1, sing(LINE)], [2.4, sing(LINE, 0.8, 0.4)], [4.6, sing(LINE, 0.7, 0.7)], [6.8, sing(LINE, 0.6, 0.95)]],
  zhao: [[0.1, sing('feng zhao')]], jian: [[0.1, sing('zi jian')]], cheer: [[0.1, e => e.cheer(1)]], cheerlow: [[0.1, e => e.cheer(0.3)]],
  call: [[0.1, e => e.horn('call')]], answer: [[0.1, e => e.horn('answer')]], alarm: [[0.1, e => e.horn('alarm')]],
  sword: [[0.1, e => e.sword()]], flag: every(4, 1, (e, i) => e.flag(i / 2 - 0.75)), scroll: [[0.1, e => e.scroll()]],
  ui: (['hover', 'click', 'confirm', 'error', 'type', 'type', 'type', 'type'] as const).map((k, i): Step => [0.1 + i * 0.5, e => e.ui(k)]),
  ...Object.fromEntries(LAYERS.flatMap(k => [[k, [[0, bed({ [k]: 1 })]]], [`${k}low`, [[0, bed({ [k]: 0.35 })]]]])),
  ...Object.fromEntries(Object.keys(STATES).map(k => [`music.${k}`, [[0, (e: Engine) => e.setMusic(k as MusicState)]]])),
  // 状态逐个切换，检查小节线上的衔接
  journey: Object.keys(STATES).map((k, i): Step => [i * 12, e => e.setMusic(k as MusicState)]),
  // 所有声音同时达到最大
  all: [[0, e => { bed({ wind: 1, flags: 1, hoof: 1, fire: 1, rumble: 1, crowd: 1 })(e); e.setMusic('syzygy') }], ...every(40, 0.25, (e, i) => { e.beat(i % 6, 1); if (i % 4 === 0) { e.drum(1); e.bell(i / 4, 1); e.flag(0) } }),
    ...every(4, 1.3, sing(LINE)), ...every(2, 3, e => { e.cheer(1); e.horn('alarm'); e.sword() }, 1)],
  // 终章走一遍：日出，三日连珠，引力上托，塔崩，尾声
  finale: [[0, e => { e.setMusic('result'); bed({ wind: 0.3, crowd: 0.3, flags: 0.3 })(e) }], [9, e => { e.setMusic('syzygy'); bed({ wind: 0.35, crowd: 0.45, rumble: 0.12 })(e) }], [18, e => e.horn('alarm')], [22, bed({ wind: 0.5, crowd: 0.6, rumble: 0.3 })],
    [32, bed({ wind: 0.8, crowd: 0.4, rumble: 0.55, flags: 0.5 })], [44, bed({ wind: 1, rumble: 0.75, flags: 0.7 })], [54, bed({ wind: 0.9, rumble: 1 })], [54.2, e => e.drum(1)], [66, e => { e.setMusic('end'); bed({ wind: 0.25, rumble: 0.1 })(e) }], [74, bed({ wind: 0.18 })]],
  // 接近实际演出的一段：黎明里传令，鼓声落下，万旗翻动
  scene: [[0, e => { bed({ wind: 0.4, crowd: 0.4, fire: 0.3 })(e); e.setMusic('command') }], [2, e => e.horn('call')], [6.5, e => e.drum(1)], [7.2, sing(LINE)], [9.2, sing(LINE, 0.8, 0.5)], [11.4, sing(LINE, 0.7, 0.85)],
    ...every(12, 0.7, (e, i) => { e.beat(i % 6, 0.9); bed({ wind: 0.4, crowd: 0.2, fire: 0.3, flags: i % 2 ? 0.25 : 0.9 })(e) }, 13)],
}

async function offline(name: string, sec: number): Promise<AudioBuffer> {
  const sr = 48000, ctx = new OfflineAudioContext(2, Math.round(sec * sr), sr), engine = await Engine.create(ctx)
  for (const { name: clip, make } of recipes()) engine.load(clip, make())
  engine.setVolume(1, 0.8, 0.001)
  // 名字后缀 /notes 或 /pads 只保留配乐的一半，用来核对两者的平衡
  const [base, part] = name.split('/')
  if (part === 'notes') engine.tone = () => {}
  if (part === 'pads') engine.note = engine.hit = () => {}
  const steps = [...(SCENES[base] ?? [])].sort((a, b) => a[0] - b[0]), GRID = 128 / sr
  const tick = async (t: number): Promise<void> => {
    while (steps.length && steps[0][0] <= t + 1e-6) steps.shift()![1](engine)
    engine.advance(t); await engine.settle()
  }
  const times = new Set<number>()
  for (let t = 0.25; t < sec; t += 0.25) times.add(Math.round(t / GRID))
  for (const s of steps) if (s[0] > 0 && s[0] < sec) times.add(Math.ceil(s[0] / GRID))
  for (const k of [...times].sort((a, b) => a - b)) void ctx.suspend(k * GRID).then(async () => { await tick(k * GRID); void ctx.resume() })
  await tick(0)
  return ctx.startRendering()
}

/** 峰值、响度（BS.1770 K 计权，含门限）、直流与最大相邻样本差 */
function measure(b: AudioBuffer, from: number): Record<string, number> {
  const sr = b.sampleRate, start = Math.round(from * sr), hop = Math.round(sr * 0.1), blocks: number[] = []
  let peak = 0, bad = 0, dc = 0, sum = 0, jump = 0
  const power = new Float64Array(Math.ceil((b.length - start) / hop))
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c)
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, mean = 0
    for (let i = start; i < x.length; i++) {
      const v = x[i]
      if (!Number.isFinite(v)) { bad++; continue }
      peak = Math.max(peak, Math.abs(v)); mean += v; sum += v * v; if (i > start) jump = Math.max(jump, Math.abs(v - x[i - 1]))
      const s = 1.53512485958697 * v - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2
      a2 = a1; a1 = v; const k = s - 2 * b1 + b2 + 1.99004745483398 * c1 - 0.99007225036621 * c2
      b2 = b1; b1 = s; c2 = c1; c1 = k
      power[Math.floor((i - start) / hop)] += k * k / hop
    }
    dc = Math.max(dc, Math.abs(mean / (x.length - start)))
  }
  for (let i = 0; i + 4 <= power.length; i++) blocks.push((power[i] + power[i + 1] + power[i + 2] + power[i + 3]) / 4)
  const lk = (p: number): number => -0.691 + 10 * Math.log10(p + 1e-12), avg = (l: number[]): number => l.reduce((a, v) => a + v, 0) / Math.max(1, l.length)
  const loud = blocks.filter(p => lk(p) > -70), gated = loud.filter(p => lk(p) > lk(avg(loud)) - 10), round = (v: number): number => Math.round(v * 100) / 100
  return { peak: round(20 * Math.log10(peak + 1e-9)), lufs: round(lk(avg(gated))), short: round(lk(Math.max(0, ...blocks))), rms: round(10 * Math.log10(sum / 2 / (b.length - start) + 1e-12)), dc, jump: round(jump), bad }
}

function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) { let k = n >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] } }
  for (let s = 2; s <= n; s <<= 1) for (let k = 0, h = s >> 1; k < h; k++) {
    const c = Math.cos(-2 * Math.PI * k / s), d = Math.sin(-2 * Math.PI * k / s)
    for (let i = k; i < n; i += s) { const a = re[i + h] * c - im[i + h] * d, b = re[i + h] * d + im[i + h] * c; re[i + h] = re[i] - a; im[i + h] = im[i] - b; re[i] += a; im[i] += b }
  }
}

function draw(b: AudioBuffer, fmax: number): void {
  const W = Math.min(1500, innerWidth - 56), H = 140, S = 520, N = 2048, c = document.createElement('canvas'), g = c.getContext('2d')!, l = b.getChannelData(0), r = b.getChannelData(1)
  c.width = W; c.height = H + S + 24; document.body.append(c)
  g.fillStyle = '#0c0b09'; g.fillRect(0, 0, W, c.height)
  g.fillStyle = '#b98b4a'
  for (let x = 0; x < W; x++) {
    let lo = 0, hi = 0
    for (let i = Math.floor(x / W * l.length), e = Math.floor((x + 1) / W * l.length); i < e; i++) { lo = Math.min(lo, l[i], r[i]); hi = Math.max(hi, l[i], r[i]) }
    g.fillRect(x, H / 2 - hi * H / 2, 1, Math.max(1, (hi - lo) * H / 2))
  }
  const img = g.createImageData(W, S), re = new Float32Array(N), im = new Float32Array(N), mag = new Float32Array(W * S)
  let top = -200
  for (let x = 0; x < W; x++) {
    const o = Math.floor((x + 0.5) / W * l.length) - N / 2
    for (let i = 0; i < N; i++) { const k = o + i; re[i] = k >= 0 && k < l.length ? (l[k] + r[k]) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)) : 0; im[i] = 0 }
    fft(re, im)
    for (let y = 0; y < S; y++) { const k = Math.max(1, Math.round((S - y) / S * fmax / b.sampleRate * N)), v = 10 * Math.log10(re[k] ** 2 + im[k] ** 2 + 1e-9); mag[y * W + x] = v; top = Math.max(top, v) }
  }
  for (let i = 0; i < mag.length; i++) { const u = Math.max(0, 1 + (mag[i] - top) / 78); img.data.set([255 * Math.min(1, u * 1.5), 255 * u ** 2.2, 255 * (0.25 * Math.sin(u * 3.1) + u ** 6 * 0.7), 255], i * 4) }
  g.putImageData(img, 0, H)
  g.fillStyle = '#8d8371'; g.font = '11px monospace'
  for (let f = 1000; f < fmax; f += fmax > 6000 ? 2000 : 1000) { const y = H + S - f / fmax * S; g.fillRect(0, y, 6, 1); g.fillText(`${f}`, 9, y + 4) }
  for (let t = 0, d = b.duration > 30 ? 5 : 1; t < b.duration; t += d) g.fillText(`${t}s`, t / b.duration * W, H + S + 16)
}

declare global { interface Window { report: unknown; samples: (ch: number) => string; renderScene: (name: string, sec: number, from?: number) => Promise<Record<string, number>> } }

async function renderScene(name: string, sec: number, from = 0): Promise<Record<string, number>> {
  const t0 = performance.now(), b = await offline(name, sec), ms = performance.now() - t0
  // 导出原始样本，便于在页面之外分析
  window.samples = ch => { const bytes = new Uint8Array(b.getChannelData(ch).buffer); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s) }
  rendered = b
  return { ...measure(b, from), ms: Math.round(ms) }
}
let rendered: AudioBuffer | null = null

/* ------------------------------------------------------------ 试听台 */

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }

function bench(): void {
  const sound = createSound(), button = (text: string, run: () => void): HTMLButtonElement => el('button', { textContent: text, onclick: () => { void sound.start().then(run) } })
  const slider = (text: string, value: number, run: (v: number) => void, max = 1): HTMLElement => {
    const out = el('output', { textContent: value.toFixed(2) })
    return el('label', {}, text, el('input', { type: 'range', min: '0', max: `${max}`, step: '0.01', value: `${value}`, oninput: e => { const v = Number((e.target as HTMLInputElement).value); out.textContent = v.toFixed(2); run(v) } }), out)
  }
  const section = (title: string, cls: string, ...kids: Node[]): void => { document.body.append(el('h2', { textContent: title }), el('div', { className: cls }, ...kids)) }
  let power = 0.8, size = 1, distance = 0, phase = 0, master = 1, music = 0.8
  document.body.append(el('h1', { textContent: '声音实验页' }), el('p', { textContent: '全部由 Web Audio 实时合成。点击任意按钮即启动；加 ?render=chorus&sec=8 可离线渲染并画出频谱。' }))
  section('总控', 'grid', slider('总音量', 1, v => { master = v; sound.setVolume(master, music) }), slider('配乐', 0.8, v => { music = v; sound.setVolume(master, music) }), slider('力度', 0.8, v => { power = v }), slider('规模', 1, v => { size = v }), slider('远近', 0, v => { distance = v }))
  const text = el('input', { type: 'text', value: LINE }), say = (s: string): void => { sound.chorus(s.split(/\s+/), { size, distance }) }
  section('传令', 'row', text, button('齐声传令', () => say(text.value)), ...['feng zhao', 'zi jian', 'kai shi yun xing', 'wan sui'].map(s => button(s, () => say(s))),
    button('逐阵传远', () => { for (let i = 0; i < 4; i++) sound.chorus(text.value.split(/\s+/), { size: 1 - i * 0.12, distance: i * 0.31, delay: i * 2.1 }) }), button('欢呼', () => sound.cheer(power)))
  section('鼓', 'row', button('大鼓', () => sound.drum(power)), ...['大鼓', '边击', '小鼓', '双槌', '铜钲', '重鼓'].map((n, i) => button(`${i + 1} ${n}`, () => sound.beat(i, power))), button('下一拍', () => sound.beat(phase++ % 6, power)))
  section('器物', 'row', ...Array.from({ length: 8 }, (_, i) => button(`钟 ${i}`, () => sound.bell(i, power))), button('号角·令', () => sound.horn('call')), button('号角·应', () => sound.horn('answer')), button('号角·警', () => sound.horn('alarm')), button('剑', () => sound.sword()), button('旗', () => sound.flag(Math.random() * 2 - 1)), button('竹简', () => sound.scroll()))
  section('界面', 'row', ...(['hover', 'click', 'confirm', 'error', 'type'] as const).map(k => button(k, () => sound.ui(k))))
  section('持续声', 'grid', ...LAYERS.map(k => slider(NAMES[k], 0, v => { void sound.start(); sound[k](v) })))
  const states = [el('button', { textContent: '静', onclick: () => pick('silent') }), ...Object.entries(STATES).map(([k, n]) => el('button', { textContent: n, onclick: () => pick(k as MusicState) }))]
  const pick = (s: MusicState): void => { void sound.start(); sound.music(s); states.forEach((b, i) => b.classList.toggle('on', ['silent', ...Object.keys(STATES)][i] === s)) }
  section('配乐', 'row', ...states)
  const cost = el('pre'); document.body.append(cost)
  let last = performance.now(), total = 0, worst = 0, frames = 0
  const loop = (now: number): void => {
    const t = performance.now(); sound.update((now - last) / 1000); last = now
    const d = performance.now() - t; total += d; worst = Math.max(worst, d); frames++
    if (frames === 120) { cost.textContent = `主线程每帧 ${(total / frames).toFixed(3)} 毫秒，最长 ${worst.toFixed(2)} 毫秒`; total = worst = frames = 0 }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  Object.assign(window, { sound })
  document.title = 'ready'
}

const q = new URLSearchParams(location.search), scene = q.get('render')
window.renderScene = renderScene
if (scene) {
  const report = await renderScene(scene, Number(q.get('sec') ?? 6), Number(q.get('from') ?? 0))
  window.report = report
  document.body.append(el('h1', { textContent: scene }), el('pre', { textContent: JSON.stringify(report) }))
  draw(rendered!, Number(q.get('fmax') ?? 8000))
  document.title = 'ready'
} else if (q.has('batch')) document.title = 'ready'
else bench()
