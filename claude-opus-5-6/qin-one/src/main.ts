import '@fontsource/ma-shan-zheng/index.css'
import '@fontsource/noto-serif-sc/400.css'
import '@fontsource/noto-serif-sc/700.css'
import '@fontsource/noto-serif-sc/900.css'
import './ui/style.css'
import { MathUtils } from 'three'
import { createSound } from './audio/index.ts'
import { loadFigures, loadRest } from './figures/index.ts'
import { Game } from './game/game.ts'
import { SHOWS } from './game/show.ts'
import { World, type Tier } from './game/world.ts'
import { buildMonument } from './monument/index.ts'
import { createMachine, type Chip, type Rasterize } from './sim/index.ts'
import { fontReady } from './ui/font.ts'
import { UI } from './ui/ui.ts'

/** 按显卡与屏幕给出起始画质，之后由动态分辨率微调 */
function guessTier(): Tier {
  const forced = new URLSearchParams(location.search).get('q')
  if (forced === 'low' || forced === 'medium' || forced === 'high' || forced === 'ultra') return forced
  const gl = document.createElement('canvas').getContext('webgl2'), ext = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = String(ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '').toLowerCase()
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  if (matchMedia('(pointer: coarse)').matches) return 'low'
  if (/swiftshader|llvmpipe|basic render/.test(name)) return 'low'
  if (/rtx [345]0[789]0|rx [79]\d00|m[1-9] (max|ultra)/.test(name)) return 'ultra'
  if (/rtx|rx [67]\d00|m[1-9] pro|arc/.test(name)) return 'high'
  if (/apple m|gtx/.test(name)) return 'medium'
  return /intel|uhd|iris|mali|adreno/.test(name) ? 'low' : 'medium'
}

/** 文字转旗阵位图：单行撑满，过长时折成两行 */
const rasterize: Rasterize = (text, width, height) => {
  const c = document.createElement('canvas'); c.width = width; c.height = height
  const g = c.getContext('2d', { willReadFrequently: true })!, chars = [...text]
  const wide = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) < 256 ? 0.56 : 1), 0)
  const rows = wide > 5.2 && height >= 40 ? 2 : 1, lines = rows === 1 ? [text] : [chars.slice(0, Math.ceil(chars.length / 2)).join(''), chars.slice(Math.ceil(chars.length / 2)).join('')]
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = Math.floor((height / rows) * 0.92)
  const font = () => { g.font = `900 ${size}px "Noto Serif SC", "Songti SC", serif` }
  font()
  while (size > 8 && Math.max(...lines.map(l => g.measureText(l).width)) > width * 0.97) { size--; font() }
  lines.forEach((l, i) => g.fillText(l, width / 2, (height / rows) * (i + 0.54)))
  const px = g.getImageData(0, 0, width, height).data, out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 3]! > 118 ? 1 : 0
  return out
}

const buildChipInWorker = () => new Promise<Chip>((ok, no) => {
  const w = new Worker(new URL('./sim/chip.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (e: MessageEvent<Chip>) => { w.terminate(); ok(e.data) }
  w.onerror = e => { w.terminate(); no(new Error(e.message)) }
  w.postMessage(null)
})

async function boot(): Promise<void> {
  const ui = new UI(document.querySelector<HTMLElement>('#ui')!, SHOWS), load = ui.loading(), canvas = document.querySelector<HTMLCanvasElement>('#view')!
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('这台设备的浏览器不支持 WebGL2，无法列阵。请换用较新的 Chrome、Edge、Safari 或 Firefox。')
    let men = 0, chipDone = 0
    const show = () => load.set(0.06 + men * 0.5 + chipDone * 0.16, men < 1 ? '点选兵卒' : '排布门电路')
    show()
    const [chip, lib] = await Promise.all([buildChipInWorker().then(c => { chipDone = 1; show(); return c }), loadFigures(k => { men = k; show() }), fontReady('400 40px "Ma Shan Zheng"', '秦一号'), fontReady('900 64px "Noto Serif SC"', '秦一号推演三日')])
    const dress = loadRest(), pause = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)))
    load.set(0.76, '垒夯土高台'); await pause()
    const monument = buildMonument()
    load.set(0.84, '大军入场'); await pause()
    const world = new World(canvas, chip, lib, monument, guessTier()), machine = createMachine(chip), sound = createSound()
    load.set(0.9, '点燃四鼎'); await pause()
    await world.warm()
    const dressed = dress((id, lod, mesh) => world.refine(id, lod, mesh))
    const game = new Game(world, machine, ui, sound, rasterize)
    load.set(1, '候旨')
    addEventListener('resize', () => world.stage.resize())
    document.addEventListener('visibilitychange', () => { if (document.hidden) sound.suspend(); else sound.resume() })
    canvas.addEventListener('webglcontextrestored', () => world.stage.resize())
    let last = performance.now(), frames = 0
    world.stage.renderer.setAnimationLoop(now => {
      const ms = now - last, dt = Math.min(ms / 1000, 0.08)
      last = now
      game.update(dt)
      world.render(game.conductor.clock, dt)
      if (frames++ > 90 && ms < 400) world.adapt(ms)
      if (frames === 3) document.title = '秦一号 · QIN ONE'
    })
    const q = new URLSearchParams(location.search), jump = q.get('chapter'), scene = q.get('show')
    if (jump) game.chapter(Number(jump) - 1)
    else if (scene) game.show(MathUtils.clamp(Math.floor(Number(scene)) || 1, 1, SHOWS.length) - 1, scene === 'all')
    else game.title()
    ;(window as unknown as { qin: Game }).qin = game
    await pause(); await pause()
    await load.done()
    await dressed
    performance.mark('detail')
  } catch (e) {
    console.error(e)
    load.fail((e as Error).message || '列阵失败，请刷新重试。')
  }
}
void boot()
