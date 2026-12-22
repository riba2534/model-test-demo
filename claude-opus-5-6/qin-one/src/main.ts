import './ui/style.css'
import { MathUtils } from 'three'
import { createSound } from './audio/index.ts'
import { loadFigures } from './figures/index.ts'
import { Game } from './game/game.ts'
import { SHOWS } from './game/show.ts'
import { World, type Tier } from './game/world.ts'
import { buildMonument } from './monument/index.ts'
import { createMachine, type Chip, type Rasterize } from './sim/index.ts'
import { titleFonts } from './ui/font.ts'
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
    // 人物、字体、门电路与着色器互不等待。进度只进不退：人物占四成，着色器占六成
    let got = 0, built = 0, bar = 0, label = '垒夯土高台'
    const show = () => load.set(bar = Math.max(bar, 0.04 + got * 0.4 + built * 0.56), label), pause = () => new Promise(r => requestAnimationFrame(() => setTimeout(r)))
    const figures = loadFigures(k => { got = k; show() }), fonts = titleFonts(load.ink)
    figures.men.catch(() => {}) // 出错时在下面等它的地方报
    const wiring = buildChipInWorker()
    wiring.catch(() => {})
    show(); await pause()
    const monument = buildMonument()
    label = '排布门电路'; show()
    const chip = await wiring
    const world = new World(canvas, chip, figures.lib, monument, guessTier()), machine = createMachine(chip), sound = createSound()
    label = '点燃四鼎'; show()
    await Promise.all([fonts, world.settle(k => { built = k * 0.6; show() })])
    const game = new Game(world, machine, ui, sound, rasterize)
    addEventListener('resize', () => world.stage.resize())
    document.addEventListener('visibilitychange', () => { if (document.hidden) sound.suspend(); else sound.resume() })
    canvas.addEventListener('webglcontextrestored', () => world.stage.resize())
    const q = new URLSearchParams(location.search), jump = q.get('chapter'), scene = q.get('show')
    if (jump) game.chapter(Number(jump) - 1)
    else if (scene) game.show(MathUtils.clamp(Math.floor(Number(scene)) || 1, 1, SHOWS.length) - 1, scene === 'all')
    else game.title()
    // 时间停住，先画一帧看看眼前这一幕还要用哪些着色器，等它们编好
    const still = () => { game.update(0); world.render(game.conductor.clock, 0) }
    await pause(); still(); await world.settle(k => { built = 0.6 + k * 0.4; show() })
    label = '大军入场'; built = 1; show()
    await figures.men
    // 网格上传、日影与量空地都在头几帧，多画几帧把停顿留在幕后
    for (let i = 0; i < 5; i++) { still(); await world.settle(); await pause() }
    label = '候旨'; load.set(1, label)
    game.listen()
    performance.mark('open')
    const dressed = figures.rest()
    let last = performance.now(), frames = 0
    world.stage.renderer.setAnimationLoop(now => {
      const ms = now - last, dt = Math.min(ms / 1000, 0.08)
      last = now
      game.update(dt)
      world.render(game.conductor.clock, dt)
      world.stage.programs.step()
      if (frames++ > 90 && ms < 400) world.adapt(ms)
      if (frames === 3) document.title = '秦一号 · QIN ONE'
    })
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
