import { MathUtils, Raycaster, Vector2, Vector3 } from 'three'
import type { MusicState, Sound } from '../audio/types.ts'
import { G } from '../render/shared.ts'
import { compileEdict } from '../sim/index.ts'
import { hex } from '../sim/isa.ts'
import { FB_ADDR, FB_WORDS, type Beat, type InstrInfo, type Job, type Machine, type Rasterize } from '../sim/types.ts'
import { fontReady } from '../ui/font.ts'
import type { UI, Handlers, Report } from '../ui/ui.ts'
import { CPU, DISPLAY, FB_H, FB_W, cellX, cellZ } from '../world/board.ts'
import type { Person } from '../world/people.ts'
import { Conductor, OVERTURE, type Pace } from './conductor.ts'
import { Director, dolly, drift, fly, shot, type Shot, type ShotFn, type View } from './director.ts'
import { Flow, type Scope } from './flow.ts'
import { SAMPLES } from './samples.ts'
import { SHOWS, crown, orbit } from './show.ts'
import { chapterFormation, chapterGates, chapterSelftest, finale, ready } from './story.ts'
import { SKY, type Tier, type World } from './world.ts'

const E = 301.7
/** 塔上的固定机位 */
export const S = {
  emperor: shot(2.2, 302.1, -14.4, 0, 302.2, -8.5, 27),
  neumann: shot(-3.4, 301.75, -18.4, -5.5, 301.6, -14.6, 27),
  newton: shot(3.4, 301.75, -18.4, 5.5, 301.6, -14.6, 27),
  trio: shot(0, 302.2, -16.3, 0, 301.45, -24, 40),
  wide: shot(15, 308, 12, 0, 298, -40, 46),
  tower: shot(0, E + 0.6, -33.2, 0, 40, -900, 50),
}
const wide = (v: Vector3, x: number, y: number, z: number, lx: number, ly: number, lz: number, fov: number): Shot => shot(v.x + x, v.y + y, v.z + z, v.x + lx, v.y + ly, v.z + lz, fov)

/** 全速执行时轮换的镜头 */
const ROLL: readonly ShotFn[] = [
  fly([[330, 7, -3560], [350, 16, -3520], [390, 42, -3420]], [[270, 1, -3620], [240, 0, -3640], [150, 0, -3660]], 48),
  fly([[-520, 60, -470], [-300, 150, -420], [-80, 270, -300]], [[-160, 0, -820], [-80, 0, -850], [0, 0, -860]], 50),
  fly([[-60, 13, -4060], [-40, 17, -3760], [-10, 15, -3420]], [[-30, 5, -3900], [0, 6, -3560], [0, 12, -3150]], 54),
  fly([[330, 40, -700], [180, 30, -860], [20, 40, -1010]], [[180, 0, -840], [20, 0, -1000], [-160, 0, -1120]], 48),
  fly([[-560, 7, -2900], [-470, 9, -2990], [-380, 24, -3100]], [[-420, 1, -3020], [-330, 1, -3110], [-200, 0, -3260]], 48),
  fly([[0, 5.2, -700], [0, 6, -760], [0, 9, -840]], [[0, 60, 0], [0, 74, 0], [0, 86, 0]], 58, 54),
]

export class Game {
  readonly world: World
  readonly machine: Machine
  readonly conductor: Conductor
  readonly director: Director
  readonly ui: UI
  readonly sound: Sound
  readonly flow = new Flow()
  /** 每帧附加逻辑，换章时清空 */
  ticker: ((dt: number) => void) | null = null
  /** 跟着剧情走到下诏这一步时，第一道诏令细细讲一遍 */
  lesson = false
  /** 正在演第几个场面，未在演为 -1 */
  private showing = -1
  /** 正在连演 */
  private touring = false
  /** 场面里当前该放的镜头。玩家自己转动镜头时先记着，松手一会儿后接回去 */
  private reel: { fn: ShotFn; dur: number; at: number } | null = null
  private touched = 0
  /** 正按着画面，哪怕没有移动 */
  private held = false
  /** 当前可否自由下诏 */
  open = false
  private readonly rasterize: Rasterize
  private tweens = new Set<{ t: number; dur: number; fn: (k: number) => void }>()
  private keys = new Set<string>()
  private autoCam = true
  private rollAt = 0
  private beatShot = 0
  private startedAt = 0
  private running = false
  private timelapse = 0
  /** 信号编号 → 驱动它的门 */
  readonly driver: Int32Array
  onGateClick: ((i: 0 | 1 | 2) => void) | null = null

  constructor(world: World, machine: Machine, ui: UI, sound: Sound, rasterize: Rasterize) {
    this.world = world; this.machine = machine; this.ui = ui; this.sound = sound; this.rasterize = rasterize
    this.conductor = new Conductor(machine, world.formation, world.cavalry, sound)
    this.director = new Director(world.stage.camera)
    this.director.floor = (x, z) => world.monument.heightAt(x, z)
    const chip = world.chip
    this.driver = new Int32Array(chip.netCount).fill(-1)
    for (let g = 0; g < chip.gateCount; g++) this.driver[chip.gateOut[g]!] = g
    const c = this.conductor
    c.onInstr = (i, s) => this.instruction(i, s)
    c.onPhase = (p, b, s) => this.phase(p, b, s)
    c.onDone = () => { this.running = false }
    c.onFault = () => { this.running = false }
    ui.on = this.handlers()
    ui.setSamples(SAMPLES); ui.pushVolume()
  }
  /** 开始接受键鼠。载入画面撤下时才调用，免得幕后的按键先生了效 */
  listen(): void {
    // 浏览器要等玩家动过手才许出声，不论是从标题进来还是由地址直接入章
    for (const t of ['click', 'keydown']) addEventListener(t, () => { void this.sound.start() }, true)
    this.bindInput()
  }

  // ———— 章节 ————

  /** 运行一段脚本。换章时旧脚本自动作废 */
  run(body: (s: Scope) => Promise<void>): void {
    const s = this.flow.begin()
    this.ticker = null; this.tweens.clear(); this.open = false; this.onGateClick = null; this.timelapse = 0
    this.ui.clear(); this.conductor.stop(); this.running = false
    this.showing = -1; this.reel = null; this.conductor.overture = OVERTURE.lesson; this.calm()
    body(s).catch(e => { if (!s.dead) { console.error(e); this.ui.toast(`出了差错：${(e as Error).message}`, 8) } })
  }

  private calm(): void {
    const p = this.world.stage.pipeline
    p.flash = 0; p.saturation = 1; p.scope = 0; this.ticker = null; this.director.shake = 0; this.sound.rumble(0)
  }

  /** 演第 i 个场面，点了就开始。tour 为真时一场接一场循环 */
  show(i: number, tour = false): void {
    const lit = this.world.stage.pipeline.fade < 0.5
    this.run(async s => {
      if (lit) await this.fadeOut(s, 0.2)
      for (let n = i; ; n = (n + 1) % SHOWS.length) {
        const it = SHOWS[n]!
        this.showing = n; this.touring = tour; this.calm(); this.ui.stage(n, it)
        void this.fadeIn(s, 0.5).catch(() => {})
        const result = await it.play(this, s)
        this.finishRun()
        if (!tour) { this.ui.curtain(n, result); orbit(this); await s.until(() => false) }
        this.ui.say('', result); await s.wait(5, false)
        await this.fadeOut(s, 0.7); this.ui.hush()
      }
    })
  }
  /** 放一个镜头。场面进行中若玩家正自己看，就不抢 */
  film(fn: ShotFn, dur: number, blend = 0): void {
    this.reel = { fn, dur, at: this.flow.time }
    if (this.showing < 0 || !this.director.manual) void this.director.play(fn, dur, blend)
  }

  title(): void {
    this.run(async s => {
      this.reset(true)
      this.world.weather(SKY.morning); this.world.setFire(0.7, true)
      const job = this.compile('生命')
      if (job) { this.conductor.pace = 'rush'; this.conductor.rushSeconds = 90; this.conductor.start(job) }
      this.ui.title(); this.sound.music('dawn')
      const path = [
        [shot(150, 372, 130, -60, 120, -900, 44), shot(-190, 390, 90, 60, 120, -900, 44)],
        [shot(-620, 210, -760, 140, 0, -1500, 42), shot(-180, 260, -900, 240, 0, -1700, 42)],
        [shot(40, 3.2, -1180, -20, 30, -600, 40), shot(-60, 9, -1150, 0, 60, -600, 40)],
        [shot(900, 1050, -2300, 0, 0, -3400, 40), shot(300, 900, -2300, -80, 0, -3500, 40)],
      ] as const
      for (let i = 0; ; i = (i + 1) % path.length) { void this.director.play(drift(path[i]![0], path[i]![1]), 15, 0); await this.fadeIn(s, 0.9); await s.wait(12.6, false); await this.fadeOut(s, 0.9) }
    })
  }

  chapter(n: number): void {
    this.run(async s => {
      this.lesson = n < 3
      await this.fadeOut(s, 0.5)
      if (n === 0) await chapterGates(this, s)
      if (n <= 1) await chapterFormation(this, s, n === 1)
      if (n <= 2) await chapterSelftest(this, s, n === 2)
      if (n <= 3) await ready(this, s, n === 3)
      if (n === 4) await this.freeEdict(s, '推演三日')
    })
  }

  /** 场景复位。built 为真时方阵已成机器 */
  reset(built: boolean): void {
    const w = this.world, f = w.formation.uniforms
    this.conductor.stop(); this.machine.setStuck(null)
    f.fForm.value = built ? 1 : 0; f.fLive.value = 1; f.fLift.value.set(0, 0)
    w.crack = 0; w.extra = []; w.sunSize = 0.012; w.ground.uniforms.gImprint.value = 0
    w.formation.setAllWords(new Uint32Array(65536), this.conductor.clock)
    w.court.rest()
    this.pace('auto'); this.conductor.rushSeconds = 16
    this.director.manual = false; this.autoCam = true
  }

  pace(p: Pace): void { this.conductor.pace = p; this.ui.setPace(p) }

  // ———— 脚本工具 ————

  async tween(s: Scope, dur: number, fn: (k: number) => void, skippable = true): Promise<void> {
    const t = { t: 0, dur, fn }
    fn(0); this.tweens.add(t)
    try { await s.wait(dur, skippable) } finally { this.tweens.delete(t) }
    fn(1)
  }
  /** 已是黑场就不必再等 */
  fadeOut(s: Scope, d = 0.6): Promise<void> { const p = this.world.stage.pipeline, a = p.fade; return a >= 1 ? Promise.resolve() : this.tween(s, d, k => { p.fade = a + (1 - a) * k }, false) }
  fadeIn(s: Scope, d = 0.8): Promise<void> { const p = this.world.stage.pipeline; return this.tween(s, d, k => { p.fade = 1 - k }, false) }
  /** 说一句话并等玩家读完 */
  async line(s: Scope, who: string, text: string, cam?: ShotFn | Shot): Promise<void> {
    if (this.flow.fast) return
    this.ui.say(who, text)
    const secs = 1.5 + text.length * 0.165
    if (cam) this.shoot(cam, secs + 4)
    await s.wait(secs)
  }
  shoot(cam: ShotFn | Shot, dur = 8, blend = 0): void {
    if (typeof cam === 'function') { this.film(cam, dur, blend); return }
    // 定机位也带一点推进，画面不至于僵住
    const b: Shot = { pos: cam.pos.clone().lerp(cam.look, 0.035), look: cam.look.clone(), fov: cam.fov }
    this.film(drift(cam, b), dur, blend)
  }
  music(m: MusicState): void { this.sound.music(m) }

  // ———— 下诏 ————

  compile(text: string): Job | null {
    const r = compileEdict(text, this.rasterize)
    if ('error' in r) { this.ui.reject(r.error, r.hint); return null }
    return r
  }

  loadGlyphs(text: string): Promise<void> { return fontReady('900 64px "Noto Serif SC"', text + '算得一二三四五六七八九十零') }

  /** 玩家颁诏：编译失败留在原处，成功则进入传令 */
  issue(text: string): void {
    if (!this.open || this.running) return
    void this.loadGlyphs(text).then(() => {
      if (!this.open || this.running) return
      const job = this.compile(text)
      if (job) this.run(async s => { await this.execute(s, job); await this.aftermath(s, job) })
    })
  }
  private async freeEdict(s: Scope, text: string): Promise<void> {
    this.reset(true); this.world.weather(SKY.dusk); this.world.setFire(1, true); this.ui.chapter(4)
    await s.of(this.loadGlyphs(text))
    const job = this.compile(text)
    if (!job) { await ready(this, s, true); return }
    await this.execute(s, job); await this.aftermath(s, job)
  }

  /** 传令 → 执行 → 收工。细讲时逐级传令，平时一声号角就开算 */
  async execute(s: Scope, job: Job): Promise<void> {
    const w = this.world, c = w.court, first = this.lesson
    this.lesson = false; this.conductor.overture = first ? OVERTURE.lesson : OVERTURE.brisk
    const pipe = w.stage.pipeline, dark = pipe.fade
    if (dark > 0) void this.tween(s, 0.4, k => { pipe.fade = dark * (1 - k) }, false).catch(() => {}) // 淡入途中就下了诏
    this.machine.setStuck(null); this.director.manual = false; this.autoCam = true
    this.ui.setView(6); this.ui.views(true); this.ui.skippable(true); this.ui.accepted()
    this.music('command')
    // 信号官
    this.sound.scroll(); this.ui.say('诏', `「${job.edict}」`)
    c.signal(9); this.sound.horn('call')
    this.shoot(dolly(wide(new Vector3(c.officer.x, c.officer.y, c.officer.z), -2.6, 1.9, -4.6, 0, 1.75, 0, 38), wide(new Vector3(c.officer.x, c.officer.y, c.officer.z), -1.4, 2.1, -4.4, 0, 1.8, 0, 38)), 6)
    await s.wait(first ? 3 : 1.7)
    if (first) await this.relay(s)
    this.sound.horn('answer'); this.sound.drum(0.8); c.strike()
    this.ui.hush(); this.ui.skippable(false); this.flow.fast = false
    this.music(job.kind === 'threebody' ? 'night' : 'run')
    this.begin(job)
    await s.until(() => !this.running)
    this.finishRun()
  }

  /** 诏令逐级下达：旗手、合唱队、三通鼓 */
  private async relay(s: Scope): Promise<void> {
    const c = this.world.court, a = this.world.monument.anchors, sg = a.signals[15]!
    this.shoot(dolly(wide(sg, 16, 5, -15, -14, 1, 3, 44), wide(sg, 2, 4, -15, -26, 1, 3, 44)), 5)
    this.ui.say('', '塔腰上二十四名旗手，把诏令译成旗语。')
    await s.wait(3.4)
    // 合唱
    const ch = a.choir[a.choir.length >> 1]!, words = ['feng', 'zhao']
    c.sing(6); const len = this.sound.chorus(words, { size: 1 })
    this.shoot(dolly(shot(Math.sign(ch.x || 1) * 12, ch.y + 6, ch.z - 24, Math.sign(ch.x || 1) * 34, ch.y - 1, ch.z, 46), shot(Math.sign(ch.x || 1) * 2, ch.y + 10, ch.z - 40, Math.sign(ch.x || 1) * 30, ch.y - 4, ch.z, 46)), 6)
    this.ui.say('', '合唱队齐声重复，声音一层层递下塔去。')
    await s.wait(Math.max(3, len))
    // 三通鼓
    this.sound.horn('answer')
    this.shoot(dolly(shot(0, 318, 20, 0, 180, -500, 48), shot(0, 340, -60, 0, 0, -1500, 48)), 6)
    for (let i = 0; i < 3; i++) { this.sound.drum(0.6 + i * 0.2); c.strike(); await s.wait(0.55) }
  }

  begin(job: Job): void {
    this.running = true; this.startedAt = this.flow.time; this.beatShot = 0; this.rollAt = 0
    this.conductor.rushSeconds = job.kind === 'threebody' ? 34 : MathUtils.clamp(6 + Math.log10(Math.max(10, job.estimate)) * 2, 8, 20)
    this.ui.setListing(job)
    this.ui.running(true); this.ui.instruction('ready')
    this.conductor.start(job)
    if (job.kind === 'threebody') { this.timelapse = 0.001; this.pace('auto') }
  }
  private finishRun(): void {
    this.ui.running(false); this.timelapse = 0
  }

  private async aftermath(s: Scope, job: Job): Promise<void> {
    if (this.conductor.state === 'fault') { this.sound.horn('alarm'); this.ui.toast(this.machine.fault ? job.readout(this.machine.output) : '系统锁死', 9); await ready(this, s, false); return }
    const seconds = this.flow.time - this.startedAt, three = job.kind === 'threebody'
    if (three) this.world.weather(SKY.night, 2)
    else if (this.world.sky.torch > 0.3) this.world.weather(SKY.dusk, 3)
    this.sound.bell(0, 0.9); this.sound.bell(4, 0.7, 0.25); this.sound.bell(7, 0.8, 0.5)
    // 捷报占着画面右侧，旗阵往左让一让
    const dx = innerWidth > innerHeight ? 285 : 0
    if (!this.director.manual) this.shoot(dolly(shot(dx, 1040, 110, dx, 0, -830, 48), shot(dx, 1140, 90, dx, 0, -850, 48)), 12, 2.4)
    this.music('result'); this.sound.cheer(three ? 0.4 : 0.7)
    await s.wait(1.6)
    const r: Report = { title: job.title, edict: job.edict, answer: job.readout(this.machine.output), about: job.about, stats: this.machine.stats, seconds }
    this.sound.scroll()
    if (three) {
      let go = false
      this.ui.on.close = () => { go = true }
      this.ui.report(r)
      await s.until(() => go)
      this.ui.report(null); await finale(this, s); return
    }
    let closed = false
    this.ui.on.close = () => { closed = true }
    this.ui.views(true)
    this.ui.report(r, { name: '推演三日', run: () => { this.open = true; this.issue('推演三日') } })
    this.open = true
    await s.until(() => closed)
    this.ui.report(null)
    await ready(this, s, false)
  }

  // ———— 随军镜头 ————

  private camFree(): boolean { return this.autoCam && !this.director.manual && this.running && this.showing < 0 }

  private instruction(i: InstrInfo, seconds: number): void {
    this.ui.instruction(i)
    if (seconds > 3 && seconds < 10 && this.camFree()) this.gateShot(this.beatShot++, seconds)
  }

  private phase(p: number, b: Beat, seconds: number): void {
    this.ui.phase(p); this.world.court.strike()
    const total = this.conductor.shown
    if (this.showing >= 0 || (this.conductor.pace !== 'beat' && (total > 1 || this.conductor.overture !== OVERTURE.lesson))) return
    const i = this.conductor.instr!
    const text = [
      `程序计数器指着 ${hex(i.pc)}。轻骑沿驰道奔向内存，取回这一条军令。`,
      `控制军把旗号译开：「${i.text}」，${i.gloss}。`,
      '寄存器军团举旗，报出要用的数。',
      `演算军接力传旗：${b.net.length} 处信号依次翻转，最长的一路要传过 ${Math.round(b.settle)} 人。`,
      b.bus ? (b.bus.kind === 'load' ? `轻骑去内存第 ${hex(b.bus.addr)} 号取数。` : b.bus.kind === 'disk' ? '轻骑把结果送往外存，文吏落笔记下。' : `轻骑把结果送往第 ${hex(b.bus.addr)} 号，举旗存下。`) : '这一条军令不碰内存，驰道无事。',
      '结果归档，程序计数器指向下一条。',
    ][p]!
    if (seconds > 1) this.ui.say(`第${'一二三四五六'[p]}鼓 · ${['取令', '译令', '取数', '演算', '访存', '归档'][p]}`, text)
    if (!this.camFree()) return
    if (b.bus) this.rideShot(seconds)
    else this.netShot(b, seconds)
  }

  /** 跟着传令骑兵。镜头与马队同速，快进时贴地掠过 */
  private rideShot(seconds: number): void {
    const lead = this.world.cavalry.lead, p = new Vector3(0, 4, cellZ(CPU.v)), l = new Vector3(), d = new Vector3(0, 0, -1)
    let init = false
    void this.director.play((t, _k, o) => {
      if (lead.active) this.chase(p, l, d, t, !init)
      init ||= lead.active
      o.pos.copy(p); o.look.copy(l); o.fov = 48 + Math.min(12, lead.speed * 0.02)
    }, seconds + 2, 0)
  }
  private chase(p: Vector3, l: Vector3, d: Vector3, t: number, snap: boolean): void {
    const q = this.world.cavalry.lead, k = snap ? 1 : 0.09
    d.x += (q.dx - d.x) * k; d.z += (q.dz - d.z) * k
    const side = 8.5 * Math.cos(t * 0.35 + 0.5), back = 9 + 3 * Math.sin(t * 0.3)
    p.set(q.x - d.x * back - d.z * side, 3 + 1.1 * Math.sin(t * 0.45 + 1), q.z - d.z * back + d.x * side)
    l.set(q.x - d.x * 1.5, 1.5, q.z - d.z * 1.5)
  }

  /** 找到这一拍里正在翻旗的地方，低空掠过 */
  private netShot(b: Beat, seconds: number): void {
    const chip = this.world.chip
    let g = -1
    for (let i = 0; i < 24 && g < 0; i++) { const n = b.net[Math.floor(((i * 0.618 + 0.4) % 1) * b.net.length)]; if (n !== undefined && this.driver[n]! >= 0) g = this.driver[n]! }
    if (g < 0) g = Math.floor(chip.gateCount * 0.4)
    this.lowPass(g, seconds)
  }
  private gateShot(i: number, seconds: number): void {
    const chip = this.world.chip
    if (i % 3 === 1) { void this.director.play(drift(shot(260, 330, cellZ(CPU.v) + 160, 0, 0, cellZ(CPU.v + 500), 44), shot(-120, 300, cellZ(CPU.v) + 40, 0, 0, cellZ(CPU.v + 640), 44)), seconds + 2, 0); return }
    this.lowPass(Math.floor(((i * 0.3819 + 0.21) % 1) * chip.gateCount), seconds)
  }
  private lowPass(g: number, seconds: number): void {
    const at = this.gateAt(g), a = (g * 2.4) % 6.28, r = 15
    const from = shot(at.x + Math.cos(a) * r, 7.5, at.z + Math.sin(a) * r, at.x, 1, at.z, 46), to = shot(at.x + Math.cos(a + 0.7) * r * 0.62, 4.2, at.z + Math.sin(a + 0.7) * r * 0.62, at.x, 1.4, at.z, 46)
    void this.director.play(drift(from, to), seconds + 1.5, 0)
  }
  gateAt(g: number, who: 0 | 1 | 2 = 2): Vector3 {
    const c = this.world.chip, x = who === 2 ? c.gateX[g]! : c.gateInX[g * 2 + who]!, v = who === 2 ? c.gateY[g]! : c.gateInY[g * 2 + who]!
    return new Vector3(cellX(CPU.u + x), 0, cellZ(CPU.v + v))
  }

  /** 成批执行时的空镜轮换：旗阵与各处低空掠影交替，快算完时守在旗阵上空 */
  private bRoll(dt: number): void {
    if (!this.conductor.rushing || !this.camFree()) { this.rollAt = this.roll = 0; return }
    this.rollAt -= dt
    const last = this.conductor.progress > 0.8
    if (this.rollAt > 0 && !(last && this.roll < 100)) return
    if (last) { this.roll = 100; this.rollAt = 60; this.shoot(crown, 14); return }
    this.shoot(ROLL[this.roll++ % ROLL.length]!, 7); this.rollAt = 5.6
  }
  private roll = 0

  // ———— 视角与输入 ————

  view(id: number): void {
    this.ui.setView(id)
    if (id === 6) { this.autoCam = true; this.director.manual = false; this.rollAt = 0; if (!this.running) this.shoot(drift(S.tower, S.tower), 4, 1.6); return }
    this.autoCam = false
    const o = (x: number, z: number, yaw: number, pitch: number, dist: number, max = 5200, min = 3): View => ({ kind: 'orbit', anchor: new Vector3(x, 1.2, z), yaw, pitch, dist, fov: 45, min, max })
    const zc = cellZ(CPU.v + CPU.h / 2), zd = cellZ(DISPLAY.v + DISPLAY.h / 2)
    if (id === 0) this.director.go({ kind: 'look', anchor: S.tower.pos.clone(), yaw: 0, pitch: -0.2, dist: 0, fov: 50, min: 3, max: 4000 })
    else if (id === 1) this.director.go(o(0, zc + 900, 0.35, -0.72, 3300))
    else if (id === 2) this.director.go(o(0, zc, 0.12, -0.95, 1500))
    else if (id === 3) {
      this.director.go(o(6, cellZ(CPU.v) + 60, 0.2, -0.12, 26))
      const lead = this.world.cavalry.lead, p = new Vector3(), l = new Vector3(), d = new Vector3(0, 0, -1); let init = false
      this.director.follow = out => {
        if (!lead.active) { init = false; return false }
        this.chase(p, l, d, this.flow.time, !init); init = true
        out.pos.copy(p); out.look.copy(l); out.fov = 48; return true
      }
    } else if (id === 4) { const g = this.gateAt(Math.floor(this.world.chip.gateCount * 0.43)); this.director.go(o(g.x, g.z, 0.5, -0.2, 11)) }
    else if (id === 5) this.director.go(o(0, zd, 0, -0.86, 1150))
    this.director.manual = true
  }

  private handlers(): Handlers {
    return {
      show: (i, tour) => this.show(i, tour),
      home: () => this.title(),
      chapter: n => this.chapter(n),
      issue: t => this.issue(t),
      view: i => this.view(i),
      pace: (p: Pace) => this.conductor.setPace(p),
      pause: () => { const c = this.conductor; c.paused = !c.paused; this.ui.paused(c.paused) },
      abort: () => {
        if (this.timelapse) this.world.weather(SKY.dusk, 2)
        this.sound.horn('answer'); this.run(async s => { this.ui.toast('鸣金收兵'); await ready(this, s, false) })
      },
      skip: () => { this.flow.fast = true; this.flow.skip() },
      volume: (a, b) => this.sound.setVolume(a, b),
      tier: (t: Tier | 'auto') => { const w = this.world; w.adaptive = t === 'auto'; w.setTier(t === 'auto' ? w.preset : t) },
      close: () => {},
      tap: k => this.sound.ui(k),
    }
  }

  private bindInput(): void {
    const el = this.world.stage.renderer.domElement, pts = new Map<number, { x: number; y: number }>()
    let moved = 0, pinch = 0, mid = { x: 0, y: 0 }
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.held = true; moved = 0; if (pts.size === 2) pinch = 0; (document.activeElement as HTMLElement | null)?.blur?.() })
    el.addEventListener('pointermove', e => {
      const p = pts.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy)
      if (moved < 5 || !this.controllable()) return
      if (pts.size === 2) {
        const [a, b] = [...pts.values()] as [{ x: number; y: number }, { x: number; y: number }], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        if (pinch) { this.director.zoom(pinch / d); this.director.pan(-(m.x - mid.x) / innerHeight, (m.y - mid.y) / innerHeight) }
        pinch = d; mid = m
      } else if (e.buttons & 6 || e.shiftKey) this.director.pan(-dx / innerHeight, dy / innerHeight)
      else this.director.rotate(dx, dy)
    })
    const up = (e: PointerEvent) => { if (pts.delete(e.pointerId) && e.type === 'pointerup' && moved < 6) this.click(e); pinch = 0; this.held = pts.size > 0 }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('wheel', e => { e.preventDefault(); if (!this.controllable()) return; this.touched = this.flow.time; this.director.zoom(Math.exp(MathUtils.clamp(e.deltaY, -120, 120) * 0.0014)) }, { passive: false })
    addEventListener('keydown', e => {
      const typing = document.activeElement instanceof HTMLInputElement
      if (typing) { if (e.key === 'Escape') (document.activeElement as HTMLElement).blur(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === ' ' && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); if (this.showing >= 0 || (!this.flow.skip() && this.running)) this.ui.on.pause() }
      else if (this.showing >= 0 && k >= '1' && k <= '9') { if (SHOWS[Number(k) - 1]) this.show(Number(k) - 1) }
      else if (this.showing >= 0 && (k === 'arrowright' || k === 'arrowleft')) this.show((this.showing + (k === 'arrowright' ? 1 : SHOWS.length - 1)) % SHOWS.length, this.touring)
      else if (k === 'enter' && !(document.activeElement instanceof HTMLButtonElement) && this.open) { e.preventDefault(); this.ui.focusEdict() }
      else if (k >= '1' && k <= '7' && this.controllable()) this.view(Number(k) - 1)
      else if (k === 'h') this.ui.root.classList.toggle('is-hidden')
      else if (k === 'p' && (this.running || this.showing >= 0)) this.ui.on.pause()
      else if (k === 'escape') this.ui.toggleMenu()
      else this.keys.add(k)
    })
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear())
  }
  private controllable(): boolean { return this.running || this.open || this.showing >= 0 }

  private ray = new Raycaster()
  /** 点选塔上三名士兵 */
  private click(e: PointerEvent): void {
    if (!this.onGateClick) { if (!this.controllable()) this.flow.skip(); return }
    this.ray.setFromCamera(new Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), this.world.stage.camera)
    let best = -1, score = 0.75
    this.world.court.trio.forEach((p: Person, i) => { const d = Math.min(...[0.6, 1.2, 1.8, 2.4].map(y => this.ray.ray.distanceToPoint(new Vector3(p.x, p.y + y, p.z)))); if (d < score) { score = d; best = i } })
    if (best >= 0) this.onGateClick(best as 0 | 1 | 2)
  }

  // ———— 每帧 ————

  update(dt: number): void {
    const w = this.world, c = this.conductor, k = this.keys
    // 场面暂停时，编排与镜头一并停住，风与旗照旧
    const go = this.showing >= 0 && c.paused ? 0 : dt
    this.flow.update(go)
    for (const t of this.tweens) { t.t += go; t.fn(Math.min(1, t.t / t.dur)) }
    if (this.controllable()) {
      const x = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0), y = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0)
      if (x || y) this.director.pan(x * dt * 0.9, y * dt * 0.9)
      const q = (k.has('q') ? 1 : 0) - (k.has('e') ? 1 : 0)
      if (q) this.director.zoom(Math.exp(q * dt))
      if (x || y || q || this.held) this.touched = this.flow.time
    }
    c.update(dt)
    if (this.running) { this.ui.stats(this.machine.stats); if (c.rushing && c.instr === null && !this.wasRushing) this.ui.instruction('rush'); if (c.rushing) { this.ui.phase(Math.floor(this.flow.time * 9) % 6); if (!this.wasRushing && this.showing < 0) this.ui.hush() } }
    this.wasRushing = c.rushing
    this.bRoll(dt)
    if (this.timelapse && c.rushing) this.lapse(dt)
    this.ticker?.(go)
    w.update(dt)
    const r = this.reel
    if (this.showing >= 0 && this.director.manual && r && this.flow.time - this.touched > 7) {
      const late = this.flow.time - r.at
      void this.director.play((t, _k, o) => r.fn(t + late, Math.min(1, (t + late) / r.dur), o), Math.max(1, r.dur - late), 1.6)
    }
    this.director.update(this.director.manual ? dt : go)
    this.soundscape(dt)
    this.ui.project(w.stage.camera)
  }
  private wasRushing = false

  /** 一年零四个月：昼夜、风雪、火炬快速流转 */
  private lapse(dt: number): void {
    if (this.conductor.paused) return
    this.timelapse += dt
    const t = this.timelapse, s = this.world.sky, a = t * 1.25, chaos = Math.sin(t * 0.37 + 1)
    s.el = Math.sin(a) * (0.42 + 0.2 * chaos) - 0.04; s.az = Math.cos(a) * 1.5 * (chaos > 0 ? 1 : 0.7); s.power = 1 + 0.4 * chaos
    s.torch = MathUtils.smoothstep(0.1 - s.el, 0, 0.16); s.stars = MathUtils.smoothstep(-s.el, 0.02, 0.2)
    s.snow = MathUtils.smoothstep(Math.sin(t * 0.3 - 1.2), 0.15, 0.6); s.clouds = 0.4 + 0.35 * Math.sin(t * 0.9); s.wind = 1.2
  }

  private soundscape(dt: number): void {
    const p = this.world.stage.camera.position, s = this.sound, inBoard = p.z < -470, near = MathUtils.clamp(1 - (p.y - (inBoard ? 0 : 300)) / 260, 0, 1), lead = this.world.cavalry.lead
    const horse = lead.active ? Math.max(0, 1 - Math.hypot(p.x - lead.x, p.y, p.z - lead.z) / 90) : 0, f = this.world.formation.uniforms
    s.wind(0.25 + MathUtils.clamp(p.y / 900, 0, 0.6) + G.uWind.value.length() * 0.12)
    s.flags(this.conductor.activity * (inBoard ? 0.35 + 0.65 * near : 0.3) * f.fLive.value)
    s.hoof(Math.max(horse, this.world.cavalry.flow * (0.25 + 0.5 * near)))
    s.fire(this.world.fire * (p.y > 280 && p.y < 330 && Math.abs(p.z) < 50 ? 0.7 : 0.1))
    s.crowd(inBoard ? 0.2 + 0.5 * near : 0.22)
    s.update(dt)
  }

  /** 显存内容直接写入，供剧情在显示阵列上出字 */
  banner(text: string, color: number): void {
    const px = this.rasterize(text, FB_W, FB_H), words = new Uint32Array(FB_WORDS)
    for (let i = 0; i < px.length; i++) if (px[i]) words[i >> 3] = (words[i >> 3]! | (color << ((i & 7) * 4))) >>> 0
    for (let a = 0; a < FB_WORDS; a++) this.world.formation.setWord(FB_ADDR + a, words[a]!, this.conductor.clock)
  }
}
