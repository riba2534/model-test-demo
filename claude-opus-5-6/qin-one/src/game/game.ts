import { Color, MathUtils, Raycaster, Vector2, Vector3 } from 'three'
import type { MusicState, Sound } from '../audio/types.ts'
import { G } from '../render/shared.ts'
import { compileEdict } from '../sim/index.ts'
import { FB_ADDR, FB_WORDS, type Beat, type InstrInfo, type Job, type Machine, type Rasterize } from '../sim/types.ts'
import type { UI, Handlers, Report } from '../ui/ui.ts'
import { CPU, DISPLAY, cellX, cellZ } from '../world/board.ts'
import type { Person } from '../world/people.ts'
import { Conductor, type Pace } from './conductor.ts'
import { Director, dolly, drift, shot, type Shot, type ShotFn, type View } from './director.ts'
import { Flow, type Scope } from './flow.ts'
import { SAMPLES } from './samples.ts'
import { chapterFormation, chapterGates, chapterSelftest, finale, ready } from './story.ts'
import { SKY, type Tier, type World } from './world.ts'

const E = 301.7
/** 塔上的固定机位 */
export const S = {
  emperor: shot(2.2, 302.1, -14.4, 0, 302.2, -8.5, 27),
  neumann: shot(-3.4, 301.75, -18.4, -5.5, 301.6, -14.6, 27),
  newton: shot(3.4, 301.75, -18.4, 5.5, 301.6, -14.6, 27),
  trio: shot(0, 302.25, -16.9, 0, 301.2, -24, 38),
  wide: shot(15, 308, 12, 0, 298, -40, 46),
  tower: shot(0, E + 0.6, -33.2, 0, 40, -900, 50),
}
const wide = (v: Vector3, x: number, y: number, z: number, lx: number, ly: number, lz: number, fov: number): Shot => shot(v.x + x, v.y + y, v.z + z, v.x + lx, v.y + ly, v.z + lz, fov)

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
  /** 已完成过的诏令数 */
  issued = 0
  /** 当前可否自由下诏 */
  open = false
  private readonly rasterize: Rasterize
  private tweens = new Set<{ t: number; dur: number; fn: (k: number) => void }>()
  private keys = new Set<string>()
  private autoCam = true
  private rollAt = 0
  private roll = 0
  private beatShot = 0
  private viewId = 0
  private startedAt = 0
  private running = false
  private job: Job | null = null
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
    ui.setSamples(SAMPLES)
    this.bindInput()
  }

  // ———— 章节 ————

  /** 运行一段脚本。换章时旧脚本自动作废 */
  run(body: (s: Scope) => Promise<void>): void {
    const s = this.flow.begin()
    this.ticker = null; this.tweens.clear(); this.open = false; this.onGateClick = null; this.timelapse = 0
    this.ui.clear(); this.conductor.stop(); this.running = false
    this.world.stage.pipeline.flash = 0; this.world.stage.pipeline.saturation = 1; this.world.stage.pipeline.scope = 0; this.director.shake = 0
    body(s).catch(e => { if (!s.dead) { console.error(e); this.ui.toast(`出了差错：${(e as Error).message}`, 8) } })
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
      for (let i = 0; ; i = (i + 1) % path.length) { void this.director.play(drift(path[i]![0], path[i]![1]), 15, i ? 0 : 0); await this.fadeIn(s, 0.9); await s.wait(12.6, false); await this.fadeOut(s, 0.9) }
    })
  }

  chapter(n: number): void {
    this.run(async s => {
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
    f.fForm.value = built ? 1 : 0; f.fLive.value = 1; f.fLift.value.set(0, 0); f.fMark.value.set(0, 0, 0, 0); f.fTrace.value = 0
    w.crack = 0; w.extra = []; w.ground.uniforms.gImprint.value = 0
    w.formation.setAllWords(new Uint32Array(65536), this.conductor.clock)
    w.court.rest()
    this.conductor.pace = 'auto'; this.conductor.rushSeconds = 16; this.ui.setPace('auto')
    this.director.manual = false; this.autoCam = true
  }

  // ———— 脚本工具 ————

  async tween(s: Scope, dur: number, fn: (k: number) => void, skippable = true): Promise<void> {
    const t = { t: 0, dur, fn }
    fn(0); this.tweens.add(t)
    try { await s.wait(dur, skippable) } finally { this.tweens.delete(t) }
    fn(1)
  }
  fadeOut(s: Scope, d = 0.6): Promise<void> { const p = this.world.stage.pipeline, a = p.fade; return this.tween(s, d, k => { p.fade = a + (1 - a) * k }, false) }
  fadeIn(s: Scope, d = 0.8): Promise<void> { const p = this.world.stage.pipeline; return this.tween(s, d, k => { p.fade = 1 - k }, false) }
  /** 说一句话并等玩家读完 */
  async line(s: Scope, who: string, text: string, cam?: ShotFn | Shot, blend = 0): Promise<void> {
    if (this.flow.fast) return
    this.ui.say(who, text)
    const secs = 1.5 + text.length * 0.165
    if (cam) this.shoot(cam, secs + 4, blend)
    await s.wait(secs)
  }
  shoot(cam: ShotFn | Shot, dur = 8, blend = 0): void {
    if (typeof cam === 'function') { void this.director.play(cam, dur, blend); return }
    // 定机位也带一点推进，画面不至于僵住
    const b: Shot = { pos: cam.pos.clone().lerp(cam.look, 0.035), look: cam.look.clone(), fov: cam.fov }
    void this.director.play(drift(cam, b), dur, blend)
  }
  music(m: MusicState): void { this.sound.music(m) }

  // ———— 下诏 ————

  compile(text: string): Job | null {
    const r = compileEdict(text, this.rasterize)
    if ('error' in r) { this.ui.reject(r.error, r.hint); return null }
    return r
  }

  async loadGlyphs(text: string): Promise<void> {
    try { await Promise.race([document.fonts.load('900 64px "Noto Serif SC"', text + '算得一二三四五六七八九十零'), new Promise(ok => setTimeout(ok, 2500))]) } catch { /* 字体取不到时用系统宋体 */ }
  }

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
    this.reset(true); this.world.weather(SKY.dusk); this.world.setFire(1, true)
    await s.of(this.loadGlyphs(text))
    const job = this.compile(text)
    if (!job) { await ready(this, s, true); return }
    this.world.stage.pipeline.fade = 0
    await this.execute(s, job); await this.aftermath(s, job)
  }

  /** 传令 → 执行 → 收工 */
  async execute(s: Scope, job: Job): Promise<void> {
    const w = this.world, c = w.court, a = w.monument.anchors, first = this.issued === 0
    this.job = job; this.machine.setStuck(null); this.director.manual = false; this.autoCam = true
    this.ui.setView(6); this.ui.views(true); this.ui.skippable(true); this.ui.clearEdict()
    this.music('command')
    // 信号官
    this.sound.scroll(); this.ui.say('诏', `「${job.edict}」`)
    c.signal(9); this.sound.horn('call')
    this.shoot(dolly(wide(new Vector3(c.officer.x, c.officer.y, c.officer.z), -2.6, 1.9, -4.6, 0, 1.75, 0, 38), wide(new Vector3(c.officer.x, c.officer.y, c.officer.z), -1.4, 2.1, -4.4, 0, 1.8, 0, 38)), 6)
    await s.wait(first ? 3 : 2)
    // 塔腰一排旗手
    const sg = a.signals[15]!
    this.shoot(dolly(wide(sg, 16, 5, -15, -14, 1, 3, 44), wide(sg, 2, 4, -15, -26, 1, 3, 44)), 5)
    if (first) this.ui.say('', '塔腰上二十四名旗手，把诏令译成旗语。')
    await s.wait(first ? 3.4 : 2)
    // 合唱
    const ch = a.choir[a.choir.length >> 1]!, words = ['feng', 'zhao']
    c.sing(6); const len = this.sound.chorus(words, { size: 1 })
    this.shoot(dolly(shot(Math.sign(ch.x || 1) * 12, ch.y + 6, ch.z - 24, Math.sign(ch.x || 1) * 34, ch.y - 1, ch.z, 46), shot(Math.sign(ch.x || 1) * 2, ch.y + 10, ch.z - 40, Math.sign(ch.x || 1) * 30, ch.y - 4, ch.z, 46)), 6)
    if (first) this.ui.say('', '合唱队齐声重复，声音一层层递下塔去。')
    await s.wait(first ? Math.max(3, len) : 2)
    // 三通鼓
    this.sound.horn('answer')
    this.shoot(dolly(shot(0, 318, 20, 0, 180, -500, 48), shot(0, 340, -60, 0, 0, -1500, 48)), 6)
    for (let i = 0; i < 3; i++) { this.sound.drum(0.6 + i * 0.2); c.strike(); await s.wait(0.55) }
    this.ui.hush(); this.ui.skippable(false); this.flow.fast = false
    this.music(job.kind === 'threebody' ? 'night' : 'run')
    this.begin(job)
    await s.until(() => !this.running)
    this.finishRun()
  }

  begin(job: Job): void {
    this.job = job; this.running = true; this.startedAt = this.flow.time; this.beatShot = 0; this.rollAt = 0
    this.conductor.rushSeconds = job.kind === 'threebody' ? 34 : MathUtils.clamp(6 + Math.log10(Math.max(10, job.estimate)) * 2, 8, 20)
    this.ui.setListing(job.title, job.listing)
    this.ui.running(true); this.ui.instruction(null)
    this.conductor.start(job)
    if (job.kind === 'threebody') { this.timelapse = 0.001; if (this.issued > 0) this.ui.setPace('auto') }
  }
  private finishRun(): void {
    this.ui.running(false); this.timelapse = 0
  }

  private async aftermath(s: Scope, job: Job): Promise<void> {
    if (this.conductor.state === 'fault') { this.sound.horn('alarm'); this.ui.toast(this.machine.fault ?? '系统锁死', 6); await ready(this, s, false); return }
    this.issued++
    const seconds = this.flow.time - this.startedAt, three = job.kind === 'threebody'
    if (three) this.world.weather(SKY.night, 2)
    else if (this.world.sky.torch > 0.3) this.world.weather(SKY.dusk, 3)
    this.sound.bell(0, 0.9); this.sound.bell(4, 0.7, 0.25); this.sound.bell(7, 0.8, 0.5)
    if (!this.director.manual) this.shoot(dolly(shot(0, 640, 60, 0, 0, -800, 48), shot(0, 780, -40, 0, 0, -830, 48)), 9, 2.4)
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
    this.ui.report(r, this.issued >= 1 ? { name: '推演三日', run: () => { this.open = true; this.issue('推演三日') } } : undefined)
    this.open = true
    await s.until(() => closed)
    this.ui.report(null)
    await ready(this, s, false)
  }

  // ———— 随军镜头 ————

  private camFree(): boolean { return this.autoCam && !this.director.manual && this.running }

  private instruction(i: InstrInfo, seconds: number): void {
    this.ui.instruction(i)
    if (seconds > 3 && seconds < 10 && this.camFree()) this.gateShot(this.beatShot++, seconds)
  }

  private phase(p: number, b: Beat, seconds: number): void {
    this.ui.phase(p); this.world.court.strike()
    const total = this.conductor.shown
    if (total > 1 && this.conductor.pace !== 'beat') return
    const i = this.conductor.instr!, hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0')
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

  /** 跟着传令骑兵 */
  private rideShot(seconds: number): void {
    const lead = this.world.cavalry.lead, p = new Vector3(0, 4, cellZ(CPU.v)), l = new Vector3()
    let init = false
    void this.director.play((t, _k, o) => {
      const side = Math.sin(t * 0.5 + 0.6)
      if (lead.active) {
        const tx = lead.x - lead.dx * 15 - lead.dz * side * 8, tz = lead.z - lead.dz * 15 + lead.dx * side * 8
        if (!init) { p.set(tx, 4, tz); init = true }
        p.x += (tx - p.x) * 0.14; p.z += (tz - p.z) * 0.14; p.y = 3.6 + 1.6 * Math.sin(t * 0.4)
        l.set(lead.x + lead.dx * 9, 1.6, lead.z + lead.dz * 9)
      }
      o.pos.copy(p); o.look.copy(l); o.fov = 48
    }, seconds + 2, 0)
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
  gateAt(g: number, who: 0 | 1 | 2 = 2, y = 0): Vector3 {
    const c = this.world.chip, x = who === 2 ? c.gateX[g]! : c.gateInX[g * 2 + who]!, v = who === 2 ? c.gateY[g]! : c.gateInY[g * 2 + who]!
    return new Vector3(cellX(CPU.u + x), y, cellZ(CPU.v + v))
  }

  /** 成批执行时的空镜轮换 */
  private bRoll(dt: number): void {
    if (!this.conductor.rushing || !this.camFree()) { this.rollAt = 0; return }
    this.rollAt -= dt
    if (this.rollAt > 0) return
    this.rollAt = 6.4
    const zc = cellZ(CPU.v + CPU.h / 2), zd = cellZ(DISPLAY.v + DISPLAY.h / 2), i = this.roll++
    const list: [Shot, Shot][] = [
      [shot(-420, 520, cellZ(CPU.v) + 420, 0, 0, zc, 44), shot(180, 620, cellZ(CPU.v) + 260, 0, 0, zc, 44)],
      [shot(0, 560, 60, 0, 0, zd, 48), shot(0, 700, -20, 0, 0, zd, 48)],
      [shot(30, 5, cellZ(CPU.v) + 90, -4, 8, cellZ(CPU.v) + 500, 46), shot(20, 26, cellZ(CPU.v) + 240, -4, 8, cellZ(CPU.v) + 700, 46)],
      [shot(1500, 420, zc + 700, 400, 0, zc - 200, 40), shot(1250, 300, zc + 400, 300, 0, zc - 300, 40)],
      [shot(240, 3.4, zc + 60, 60, 1, zc - 60, 42), shot(200, 14, zc + 20, 40, 0, zc - 90, 42)],
      [shot(6, E + 1, -30, 0, 60, -900, 50), shot(-6, E + 1.4, -31, 0, 60, -900, 46)],
    ]
    const [a, b] = list[i % list.length]!
    this.shoot(drift(a, b), 9, 0)
  }

  // ———— 视角与输入 ————

  view(id: number): void {
    this.viewId = id; this.ui.setView(id)
    if (id === 6) { this.autoCam = true; this.director.manual = false; this.rollAt = 0; if (!this.running) this.shoot(drift(S.tower, S.tower), 4, 1.6); return }
    this.autoCam = false
    const o = (x: number, z: number, yaw: number, pitch: number, dist: number, max = 5200, min = 3): View => ({ kind: 'orbit', anchor: new Vector3(x, 1.2, z), yaw, pitch, dist, fov: 45, min, max })
    const zc = cellZ(CPU.v + CPU.h / 2), zd = cellZ(DISPLAY.v + DISPLAY.h / 2)
    if (id === 0) this.director.go({ kind: 'look', anchor: S.tower.pos.clone(), yaw: 0, pitch: -0.2, dist: 0, fov: 50, min: 3, max: 4000 })
    else if (id === 1) this.director.go(o(0, zc + 900, 0.35, -0.72, 3300))
    else if (id === 2) this.director.go(o(0, zc, 0.12, -0.95, 1500))
    else if (id === 3) {
      this.director.go(o(6, cellZ(CPU.v) + 60, 0.2, -0.12, 26))
      const lead = this.world.cavalry.lead, p = new Vector3(), l = new Vector3(); let init = false
      this.director.follow = out => {
        if (!lead.active) { init = false; return false }
        const tx = lead.x - lead.dx * 17 - lead.dz * 7, tz = lead.z - lead.dz * 17 + lead.dx * 7
        if (!init) { p.set(tx, 5, tz); init = true }
        p.x += (tx - p.x) * 0.12; p.z += (tz - p.z) * 0.12; l.set(lead.x + lead.dx * 8, 1.5, lead.z + lead.dz * 8)
        out.pos.copy(p); out.look.copy(l); out.fov = 48; return true
      }
    } else if (id === 4) { const g = this.gateAt(Math.floor(this.world.chip.gateCount * 0.43)); this.director.go(o(g.x, g.z, 0.5, -0.2, 11)) }
    else if (id === 5) this.director.go(o(0, zd, 0, -0.86, 1150))
    this.director.manual = true
  }

  private handlers(): Handlers {
    const g = this
    return {
      start: k => { void this.sound.start(); this.ui.pushVolume(); if (k === 'story') this.chapter(0); else this.chapter(3) },
      chapter: n => { void this.sound.start(); g.root().querySelector('.title')?.remove(); this.chapter(n) },
      issue: t => this.issue(t),
      view: i => this.view(i),
      pace: (p: Pace) => { this.conductor.pace = p },
      pause: () => { const c = this.conductor; c.paused = !c.paused; this.ui.paused(c.paused) },
      abort: () => { this.conductor.stop(); this.sound.horn('answer'); this.run(async s => { this.ui.toast('鸣金收兵'); await ready(this, s, false) }) },
      skip: () => { this.flow.fast = true; this.flow.skip() },
      volume: (a, b) => this.sound.setVolume(a, b),
      tier: (t: Tier | 'auto') => { const w = this.world; w.adaptive = t === 'auto'; w.setTier(t === 'auto' ? w.tier : t) },
      close: () => {},
      tap: k => this.sound.ui(k),
    }
  }
  private root(): HTMLElement { return this.ui.root }

  private bindInput(): void {
    const el = this.world.stage.renderer.domElement, pts = new Map<number, { x: number; y: number }>()
    let moved = 0, pinch = 0, mid = { x: 0, y: 0 }
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (pts.size === 2) pinch = 0; (document.activeElement as HTMLElement | null)?.blur?.() })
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
    const up = (e: PointerEvent) => { if (pts.delete(e.pointerId) && e.type === 'pointerup' && moved < 6) this.click(e); pinch = 0 }
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('wheel', e => { e.preventDefault(); if (this.controllable()) this.director.zoom(Math.exp(MathUtils.clamp(e.deltaY, -120, 120) * 0.0014)) }, { passive: false })
    addEventListener('keydown', e => {
      const typing = document.activeElement instanceof HTMLInputElement
      if (typing) { if (e.key === 'Escape') (document.activeElement as HTMLElement).blur(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === ' ' && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); if (!this.flow.skip() && this.running) this.ui.on.pause() }
      else if (k === 'enter' && !(document.activeElement instanceof HTMLButtonElement) && this.open) { e.preventDefault(); this.ui.focusEdict() }
      else if (k >= '1' && k <= '7' && this.controllable()) this.view(Number(k) - 1)
      else if (k === 'h') this.ui.root.classList.toggle('is-hidden')
      else if (k === 'p' && this.running) this.ui.on.pause()
      else if (k === 'escape') this.ui.toggleMenu()
      else this.keys.add(k)
    })
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear())
  }
  private controllable(): boolean { return this.running || this.open }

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
    this.flow.update(dt)
    for (const t of this.tweens) { t.t += dt; t.fn(Math.min(1, t.t / t.dur)) }
    if (this.controllable()) {
      const x = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0), y = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0)
      if (x || y) this.director.pan(x * dt * 0.9, y * dt * 0.9)
      if (k.has('q')) this.director.zoom(Math.exp(dt)); if (k.has('e')) this.director.zoom(Math.exp(-dt))
    }
    c.update(dt)
    if (this.running) { this.ui.stats(this.machine.stats); if (c.rushing && c.instr === null && !this.wasRushing) this.ui.instruction(null); if (c.rushing) { this.ui.phase(Math.floor(this.flow.time * 9) % 6); if (!this.wasRushing) this.ui.hush() } }
    this.wasRushing = c.rushing
    this.bRoll(dt)
    if (this.timelapse && c.rushing) this.lapse(dt)
    this.ticker?.(dt)
    w.update(dt)
    this.director.update(dt)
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
    const px = this.rasterize(text, 256, 96), words = new Uint32Array(FB_WORDS)
    for (let i = 0; i < px.length; i++) if (px[i]) words[i >> 3] = (words[i >> 3]! | (color << ((i & 7) * 4))) >>> 0
    for (let a = 0; a < FB_WORDS; a++) this.world.formation.setWord(FB_ADDR + a, words[a]!, this.conductor.clock)
  }
  readonly amber = new Color('#ffb76a')
}
