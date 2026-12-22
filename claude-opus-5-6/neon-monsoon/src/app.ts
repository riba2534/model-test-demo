import * as THREE from 'three'
import { AudioEngine } from './audio/audio.ts'
import { BeatClock } from './game/beat.ts'
import { CARS, PAINTS } from './game/cars.ts'
import { clamp, damp, formatTime, lerp } from './game/math.ts'
import { COUNT_BEATS, Race, type Entrant } from './game/race.ts'
import { newFrame, Track } from './game/track.ts'
import { TRACKS } from './game/tracks.ts'
import { gateCharged, newControls, type Vehicle } from './game/vehicle.ts'
import { BOOST_KEY, Input } from './input.ts'
import { loadCars, type CarAssets } from './render/carmodel.ts'
import { CarView, LEVEL_COLORS } from './render/carview.ts'
import { Chase, VIEWS } from './render/chase.ts'
import { LAMP_GAP } from './render/city.ts'
import { Trail } from './render/fx.ts'
import { Pipeline, QUALITY, type Quality } from './render/pipeline.ts'
import { carUniforms, MAX_CARS } from './render/road.ts'
import { shared } from './render/shared.ts'
import { Sky } from './render/sky.ts'
import { bakeTextures, type Baked } from './render/textures.ts'
import { World } from './render/world.ts'
import { Ui, type Profile } from './ui/ui.ts'

const STORE = 'neon-monsoon/v1'
const GHOST = 'neon-monsoon/ghost/'
const GHOST_STEP = 1 / 15
/** 菜单里停车的位置：正好在一盏路灯下 */
const SHOW_S = LAMP_GAP + 1.5
type State = 'loading' | 'menu' | 'race' | 'paused' | 'result'

interface Actor { e: Entrant; view: CarView; trails: Trail[]; marks: Trail[]; mist: number; at: THREE.Vector3; vel: THREE.Vector3 }

const breathe = () => new Promise<void>((r) => setTimeout(r, 0))

export class App {
  private readonly canvas: HTMLCanvasElement
  private readonly uiRoot: HTMLElement
  private readonly profile: Profile
  private readonly audio = new AudioEngine()
  private readonly beat = new BeatClock(() => performance.now() / 1000)
  private readonly input = new Input()
  private readonly chase = new Chase()
  private readonly sky = new Sky()
  private renderer!: THREE.WebGLRenderer
  private pipe!: Pipeline
  private tex!: Baked
  private cars!: CarAssets[]
  private tracks!: Track[]
  private ui!: Ui
  private world!: World
  private state: State = 'loading'
  private race: Race | null = null
  private actors: Actor[] = []
  private showcase: CarView | null = null
  private time = 0
  private last = 0
  private onAudioClock = false
  private busy = false
  private ghostView: CarView | null = null
  private ghostData: number[] | null = null
  private ghostRec: number[] = []
  private doneAt = 0
  private menuSpin = 0.5
  private frames: number[] = []
  private ceiling = 1
  private calm = 0
  /** 正在验证降分辨率有没有用：开始前的系数、帧时间与已降次数 */
  private trial: { scale: number; mid: number; steps: number } | null = null
  /** 帧率被系统锁住时的帧时间；没有明显变慢就不再降 */
  private locked = 0
  /** 比赛中改了画质，场景要在下次进菜单或开赛时重建 */
  private stale = false
  private tipStage = 0
  private readonly f = newFrame()
  private readonly probeAt = new THREE.Vector3()

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas
    this.uiRoot = uiRoot
    this.profile = loadProfile()
  }

  // —— 启动 ——
  async boot() {
    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false })
    if (!gl) throw new Error('WebGL2 不可用，请换用新版 Chrome、Edge、Safari 或 Firefox。')
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, context: gl })
    this.renderer.autoClear = false
    this.renderer.setClearColor(0x000000, 1)
    this.profile.quality ??= guessQuality(gl, this.input.isTouch)
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.state = 'loading'
      this.input.capture = false
      this.ui?.show('load')
      this.ui?.loading(1, '显卡重置了画面，正在重新载入')
      setTimeout(() => location.reload(), 1200)
    })

    this.tracks = TRACKS.map((d) => new Track(d))
    this.ui = new Ui(this.uiRoot, this.profile, this.tracks, {
      start: () => void this.startRace(), resume: () => void this.resume(), restart: () => void this.startRace(), quit: () => this.toMenu(),
      pause: () => this.pause(), change: (k) => this.changed(k),
      sound: (k) => { if (this.audio.running) k === 'click' ? this.audio.click() : this.audio.hover() },
    })
    document.body.classList.toggle('is-touch', this.input.isTouch)
    this.input.bindTouch(this.uiRoot.querySelector('#touch')!)
    this.input.onExitFullscreen = () => this.pause()
    this.applyVolume()
    this.chase.allowShake = this.profile.shake && !matchMedia('(prefers-reduced-motion: reduce)').matches

    this.pipe = new Pipeline(this.renderer, QUALITY[this.profile.quality])
    this.resize()
    addEventListener('resize', () => this.resize())
    this.ui.loading(0.1, '正在铺设湿沥青')
    await breathe()
    this.tex = bakeTextures(this.renderer)
    let done = 0
    const cars = loadCars(() => this.ui.loading(0.2 + ++done * 0.12, '正在喷涂车身'))
    const glyphs = '深夜面馆义体诊所不眠书店旧梦录像鲸落酒吧蜂巢胶囊雨具出租电子祈福铁皮修车折叠旅社银鱼罐头零点茶档霓虹裁缝潜水浴场云梯网络第九码头港鳞蓝典当蜃楼影业季风航运百味合成食回声台逆光照相将至趁热换一只手今别眨保质期年'
    await Promise.all([
      document.fonts.load('48px "ZCOOL QingKe HuangYou"', glyphs).catch(() => []),
      document.fonts.load('600 48px "Chakra Petch"', 'ABC0123').catch(() => []),
      cars.then((c) => (this.cars = c)),
    ])
    this.ui.loading(0.75, '正在给城市通电')
    await breathe()
    this.buildWorld()
    this.ui.loading(0.9, '正在等一场雨')
    await breathe()
    this.sky.onThunder = (d, s) => { if (this.audio.running && !this.sheltered()) this.audio.thunder(d, s) }
    this.toMenu()
    this.warm()

    addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.state === 'race') this.pause(); this.audio.suspend() } else if (this.state !== 'paused') void this.audio.resume().catch(() => {})
    })
    // 浏览器只允许在手势里启动声音；第一次点按或按键时接上菜单音乐
    const wake = () => { void this.audio.unlock().then(() => { if (this.state === 'menu') this.menuMusic() }).catch(() => {}) }
    addEventListener('pointerdown', wake, { once: true })
    addEventListener('keydown', wake, { once: true })
    addEventListener('keydown', (e) => this.key(e))
    this.last = performance.now()
    this.renderer.setAnimationLoop((t) => this.frame(t))
    document.title = '霓虹季风 · NEON MONSOON'
    if (!this.profile.seenHelp) { this.profile.seenHelp = true; this.save(); this.ui.open('help') }
  }

  private buildWorld() {
    this.stale = false
    this.world?.dispose()
    this.world = new World(this.tracks[this.profile.track], this.tex, this.pipe.quality, this.sky)
  }

  /** 把首帧才会编译的着色器（尾焰、光轨、粒子）提前跑一遍 */
  private warm() {
    const at = this.showcase!.group.position
    this.showcase!.warm(true)
    this.world.fx.sparks.emit(at.x, at.y + 1, at.z, 0, 0, 0, 0.01, 0, 0, 0, 0.01)
    const lines = [new Trail(), new Trail(true)]
    for (const t of lines) { t.push(at, 0.01, new THREE.Color(), 0); this.world.scene.add(t.mesh) }
    this.world.road.update(this.chase.camera)
    this.probeAt.set(at.x, at.y + 1.2, at.z)
    this.pipe.updateProbe(this.world.scene, this.probeAt, true)
    this.pipe.updateProbe(this.world.scene, this.probeAt, true)
    this.pipe.render(this.world.scene, this.chase.camera)
    for (const t of lines) { this.world.scene.remove(t.mesh); t.dispose() }
    this.showcase!.warm(false)
  }

  private resize() {
    const w = innerWidth, h = innerHeight
    this.chase.camera.aspect = w / h
    this.chase.camera.updateProjectionMatrix()
    this.pipe.resize(w, h)
  }

  private changed(k: 'spec' | 'paint' | 'track' | 'mode' | 'difficulty' | 'quality' | 'volume' | 'shake') {
    const p = this.profile
    if (k === 'volume') this.applyVolume()
    if (k === 'shake') this.chase.allowShake = p.shake
    if (k === 'spec' || k === 'paint') this.placeShowcase()
    if (k === 'track') { this.buildWorld(); this.placeShowcase(); this.refreshProbe(); this.menuMusic() }
    if (k === 'quality') {
      this.pipe.scale = this.ceiling = 1
      this.trial = null; this.locked = 0
      this.pipe.setQuality(QUALITY[p.quality!])
      // 画质决定景物密度与贴图尺寸；比赛中只切管线，不重建场景
      if (this.state === 'menu') { this.buildWorld(); this.placeShowcase() } else { this.world.road.setSsr(this.pipe.quality.ssr); this.stale = true }
      this.refreshProbe()
    }
    this.save()
  }

  private refreshProbe() {
    this.pipe.updateProbe(this.world.scene, this.probeAt, true)
    this.pipe.updateProbe(this.world.scene, this.probeAt, true)
  }

  private applyVolume() { this.audio.levels = { music: this.profile.music, sfx: this.profile.sfx }; this.audio.applyLevels() }
  private save() { try { localStorage.setItem(STORE, JSON.stringify(this.profile)) } catch { /* 隐私模式下存不了就算了 */ } }

  // —— 菜单 ——
  private toMenu() {
    this.clearRace()
    this.state = 'menu'
    this.input.capture = false
    if (this.stale) this.buildWorld()
    this.placeShowcase()
    this.refreshProbe()
    this.ui.show('menu')
    // 从暂停返回时音频上下文还挂起着，等它恢复再放菜单音乐
    void this.audio.resume().then(() => { if (this.state === 'menu') this.menuMusic() }).catch(() => {})
  }

  private menuMusic() {
    if (!this.audio.running) return
    const song = TRACKS[this.profile.track].music
    const at = this.audio.audioTime + 0.1
    this.audio.playSong(song, at, 0)
    this.useClock(true)
    this.beat.bpm = song.bpm; this.beat.origin = at
  }

  private placeShowcase() {
    if (this.showcase) { this.world.scene.remove(this.showcase.group); this.showcase.dispose() }
    const v = (this.showcase = new CarView(this.cars, this.profile.spec, this.profile.paint))
    const f = this.world.track.frame(SHOW_S, this.f)
    v.pose(f.x, f.y, f.z, Math.atan2(f.tx, f.tz))
    v.lane(this.world.track, SHOW_S, 0, 1.5)
    this.world.scene.add(v.group)
    this.probeAt.set(f.x, f.y + 1.2, f.z)
    carUniforms.uCarCount.value = 1
    carUniforms.uCarVel.value[0].set(0, 0, 0)
    carUniforms.uCarPos.value[0].set(f.x, f.y, f.z, 0.75)
    carUniforms.uCarDir.value[0].set(f.tx, f.tz, 0, 0)
    carUniforms.uCarGlow.value[0].copy(v.glow)
  }

  // —— 比赛流程 ——
  private useClock(audio: boolean) {
    this.onAudioClock = audio
    this.beat.setSource(audio ? () => this.audio.now() : () => performance.now() / 1000)
  }

  private async startRace() {
    if (this.busy) return
    this.busy = true
    try {
      // 声音起不来也要能玩：最多等 0.4 秒，之后用系统时钟当节拍源
      await Promise.race([this.audio.unlock().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
      this.clearRace()
      if (this.showcase) { this.world.scene.remove(this.showcase.group); this.showcase.dispose(); this.showcase = null }
      if (this.stale) this.buildWorld()
      const p = this.profile
      this.race = new Race(this.world.track, this.beat, { mode: p.mode, difficulty: p.difficulty, spec: p.spec, paint: p.paint })
      for (const e of this.race.entrants) {
        const view = new CarView(this.cars, e.spec, e.paint)
        const trails = [new Trail(), new Trail()]
        const marks = [new Trail(true), new Trail(true)]
        this.world.scene.add(view.group, ...trails.map((t) => t.mesh), ...marks.map((t) => t.mesh))
        this.actors.push({ e, view, trails, marks, mist: 0, at: new THREE.Vector3(e.car.x, e.car.y, e.car.z), vel: new THREE.Vector3() })
      }
      if (p.mode === 'trial') {
        this.ghostData = loadGhost(this.world.track.def.id)
        if (this.ghostData) { this.ghostView = new CarView(this.cars, this.ghostData[0], this.ghostData[1], true); this.world.scene.add(this.ghostView.group) }
      }
      this.ghostRec = [p.spec, p.paint]
      this.chase.snap(this.race.player.car)
      for (const a of this.actors) a.view.sync(a.e.car, 0, this.chase.camera.position)
      this.syncCarUniforms()
      const c = this.race.player.car
      this.probeAt.set(c.x, c.y + 1.2, c.z)
      this.refreshProbe()

      const song = this.world.track.def.music
      const lead = 0.55
      if (this.audio.running) {
        const at = this.audio.audioTime + lead
        this.audio.playSong(song, at, 1)
        this.useClock(true)
        this.beat.bpm = song.bpm; this.beat.origin = at
      } else { this.useClock(false); this.beat.start(song.bpm, lead) }

      this.ui.setupRace(this.race, p.track)
      this.ui.show('hud')
      this.ui.closeSheets()
      // 焦点留在按钮上的话，空格会再次触发它
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      this.input.reset(); this.input.capture = true
      this.state = 'race'
      this.doneAt = 0
      this.tipStage = 0
      this.ui.tip(this.input.isTouch ? '数到 1 再按住漂移键，起步更快' : '数到 1 再踩油门，起步更快　<kbd>↑</kbd>')
      this.last = performance.now()
    } finally { this.busy = false }
  }

  private clearRace() {
    for (const a of this.actors) { const lines = [...a.trails, ...a.marks]; this.world.scene.remove(a.view.group, ...lines.map((t) => t.mesh)); a.view.dispose(); for (const t of lines) t.dispose() }
    this.actors = []
    if (this.ghostView) { this.world.scene.remove(this.ghostView.group); this.ghostView.dispose(); this.ghostView = null }
    this.ghostData = null
    this.pipe.ghost.pos.w = 0
    this.race = null
    this.audio.stopSong()
    this.pipe.rush = 0; this.pipe.dim = 0
    this.silence()
  }

  private silence() { this.audio.drive({ active: false, speed: 0, top: 60, throttle: 0, boost: 0, slip: 0, drifting: false, puddle: 0, airborne: false, tunnel: false, rain: 1 }) }

  private pausedAt = 0
  private pause() {
    if (this.state !== 'race' || this.doneAt) return
    this.state = 'paused'
    this.pausedAt = performance.now() / 1000
    // 挂起音频上下文，音频时钟随之停住，节拍不会跑掉
    this.audio.suspend()
    this.input.capture = false
    this.ui.show('hud', 'pause')
  }

  private async resume() {
    if (this.state !== 'paused' || this.busy) return
    this.busy = true
    // 等音频时钟真正走起来再继续，鼓点和判定才不会错开；最多等 0.4 秒
    await Promise.race([this.audio.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
    this.busy = false
    if (this.state !== 'paused') return
    if (!this.onAudioClock) this.beat.origin += performance.now() / 1000 - this.pausedAt
    this.state = 'race'
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    this.input.reset(); this.input.capture = true
    this.ui.closeSheets()
    this.ui.show('hud')
    this.last = performance.now()
  }

  private finish() {
    const race = this.race!
    const id = this.world.track.def.id
    const lap = Math.min(...race.player.lapTimes), total = race.player.finish!
    const b = (this.profile.best[id] ??= {})
    const records = { lap: !b.lap || lap < b.lap, total: race.opts.mode === 'trial' && (!b.total || total < b.total) }
    if (records.lap) b.lap = lap
    if (records.total) { b.total = total; saveGhost(id, this.ghostRec) }
    this.save()
    this.audio.finish(race.player.rank === 1 || race.opts.mode === 'trial')
    this.ui.result(race, records)
  }

  private key(e: KeyboardEvent) {
    if (e.repeat) return
    if (e.code === 'F7') { e.preventDefault(); void this.input.toggleFullscreen().catch(() => {}); return }
    const onButton = document.activeElement instanceof HTMLButtonElement
    if (e.code === 'Escape' && this.ui.sheetOpen) { this.ui.closeSheets(); this.input.take('pause'); return }
    if (this.state === 'menu' && !this.ui.sheetOpen) {
      if (e.code === 'Enter' && !onButton) void this.startRace()
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.uiRoot.querySelector<HTMLElement>('#prev')!.click()
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.uiRoot.querySelector<HTMLElement>('#next')!.click()
    } else if (this.state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) { this.input.take('pause'); void this.resume() }
  }

  // —— 主循环 ——
  private frame(now: number) {
    const raw = (now - this.last) / 1000
    this.last = now
    if (this.state === 'loading') return
    const dt = clamp(raw, 0, 0.1)
    this.adapt(raw)
    if (this.state !== 'race' && !this.ui.sheetOpen && this.input.padStart()) {
      if (this.state === 'paused') void this.resume()
      else void this.startRace()
    }
    if (this.state !== 'paused') this.step(dt)
    this.draw(dt)
  }

  private step(dt: number) {
    this.time += dt
    const { race, chase, input, audio } = this
    // 音频时钟失效（系统打断、切设备）时无缝换到系统时钟
    if (this.onAudioClock && !audio.running) this.useClock(false)
    // 音频迟到或恢复了：按当前拍位接上配乐，再切回音频时钟
    else if (!this.onAudioClock && audio.running && race && this.state === 'race' && !this.doneAt) {
      this.useClock(true)
      audio.playSong(this.world.track.def.music, this.beat.origin, race.lapOf(race.player) === race.laps ? 2 : 1)
    }

    if (!race) {
      this.menuSpin += dt * 0.09
      const c = this.showcase!.group.position
      const portrait = chase.camera.aspect < 1
      // 机位只在车头斜前方摆动，背景始终是招牌街的纵深
      chase.orbit(c.x, c.y, c.z, this.showcase!.group.rotation.y + 0.46 + Math.sin(this.menuSpin) * 0.26, 0.11 + Math.sin(this.menuSpin * 0.7) * 0.04, portrait ? 13 : 7.4, portrait ? 0 : 0.25, 40, dt)
      this.showcase!.idle(dt)
      this.pipe.rush = 0
      this.world.fx.update(dt, this.time, chase.camera.position, chase.velocity, false)
      return
    }

    const car = race.player.car
    if (input.take('pause')) { this.pause(); return }
    if (input.take('camera')) { chase.view = VIEWS[(VIEWS.indexOf(chase.view) + 1) % VIEWS.length]; chase.snap(car) }
    if (input.take('reset') && race.phase === 'running') { car.rescue(); chase.snap(car) }
    input.autoGas = race.phase !== 'grid'
    const c = this.state === 'race' ? input.read(dt) : newControls()
    if (this.state === 'race' || this.state === 'result') race.update(dt, c)

    this.raceEvents(race)
    for (const a of this.actors) {
      this.carEvents(a)
      a.view.sync(a.e.car, dt, chase.camera.position)
      this.carEffects(a, dt)
    }
    this.syncCarUniforms()
    this.ghost(race)

    const sheltered = this.sheltered()
    if (this.doneAt) {
      const t = this.time - this.doneAt
      chase.orbit(car.x, car.y, car.z, car.yaw + 2.5 + t * 0.16, 0.16, 7, 0, 50, dt)
      chase.velocity.set(Math.sin(car.course) * car.speed, 0, Math.cos(car.course) * car.speed)
      this.pipe.dim = lerp(this.pipe.dim, this.state === 'result' ? 0.6 : 0, damp(2, dt))
      if (this.state === 'race' && t > 2.6) { this.state = 'result'; input.capture = false; this.finish(); this.ui.show('result') }
    } else {
      chase.follow(car, dt, this.time, input.is('rear'))
      // 倒计时里绕车半圈，发车前约一拍回到追尾机位，不影响起步判定
      const k = race.phase === 'grid' ? (this.beat.position() + 1) / (COUNT_BEATS + 0.1) : 1
      if (k < 1 && chase.allowShake && chase.view !== 'hood') chase.sweep(car, Math.max(0, k))
    }

    const boost = car.boostTime > 0 ? Math.min(1, car.boostPower) : 0
    this.pipe.rush = this.doneAt ? 0 : lerp(this.pipe.rush, clamp((car.speed - 40) / 50, 0, 0.55) + boost * 0.5, damp(6, dt))
    this.pipe.wetLens = lerp(this.pipe.wetLens, sheltered || chase.view === 'far' ? 0.25 : 1, damp(2, dt)) * (sheltered ? 0.9 : 1)
    this.world.fx.gateUniform.uOn.value = gateCharged(this.beat.position()) ? 1 : 0.04
    this.world.fx.update(dt, this.time, chase.camera.position, chase.velocity, sheltered)
    audio.drive({
      active: this.state === 'race', speed: car.speed, top: 62, throttle: car.throttle, boost, slip: car.slip, drifting: car.drifting,
      puddle: car.puddle, airborne: car.airborne, tunnel: sheltered, rain: this.world.track.def.theme.rain,
    })
    if (this.state === 'race' && !this.doneAt) {
      this.ui.update(race, car, this.beat.offset(), this.beat.period, this.time)
      this.coach(race, car)
    }
  }

  private sheltered() {
    const c = this.race?.player.car
    return c ? this.world.track.inTunnel(c.s) : false
  }

  private draw(dt: number) {
    const { chase, world, pipe } = this
    shared.uTime.value = this.time
    shared.uBeat.value = this.beat.pulse()
    if (this.state !== 'paused') shared.uFlash.value = this.sky.update(dt)
    const c = this.race?.player.car, { pos, dir } = pipe.head
    if (c) {
      this.probeAt.set(c.x, c.y + 1.2, c.z)
      dir.set(Math.sin(c.yaw), 0, Math.cos(c.yaw))
      pos.set(c.x + dir.x * 2, c.y + 0.55, c.z + dir.z * 2, 1)
    } else {
      const g = this.showcase!.group
      dir.set(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y))
      pos.set(g.position.x + dir.x * 2, g.position.y + 0.55, g.position.z + dir.z * 2, 0.9)
    }
    const showing = !c || !!this.doneAt
    pipe.focus = chase.camera.position.distanceTo(c ? this.probeAt : this.showcase!.group.position)
    pipe.aperture = lerp(pipe.aperture, showing ? 0.016 : 0, damp(5, dt))
    pipe.dt = dt
    pipe.frozen = this.state === 'paused'
    world.road.update(chase.camera)
    world.landmark.update(this.time, chase.camera.position)
    pipe.updateProbe(world.scene, this.probeAt)
    pipe.render(world.scene, chase.camera)
  }

  /** 帧时间持续偏高就降分辨率；降过的档位记成上限，避免来回抖动 */
  private adapt(raw: number) {
    if (raw > 0.25 || document.hidden) { this.frames.length = 0; return }
    this.frames.push(raw)
    if (this.frames.length < 50) return
    const mid = [...this.frames].sort((a, b) => a - b)[25]
    this.frames.length = 0
    const t = this.trial
    if (t && mid < t.mid * 0.92) this.trial = null
    else if (t && t.steps >= 2) {
      // 降了两档帧时间也没变，说明是系统锁帧（省电模式、低刷新率屏），把清晰度还回去
      this.trial = null
      this.locked = mid
      this.pipe.scale = this.ceiling = t.scale
      this.resize()
      return
    }
    if (mid > Math.max(1 / 48, this.locked * 1.2) && this.pipe.scale > 0.5) {
      this.trial ??= { scale: this.pipe.scale, mid, steps: 0 }
      this.trial.steps++
      this.ceiling = this.pipe.scale * 0.95
      this.pipe.scale = Math.max(0.5, this.pipe.scale * 0.86)
      this.calm = 0
      this.resize()
    } else if (mid < 1 / 57 && this.pipe.scale < this.ceiling - 0.01 && ++this.calm > 10) {
      this.calm = 0
      this.pipe.scale = Math.min(this.ceiling, this.pipe.scale * 1.08)
      this.resize()
    }
  }

  private syncCarUniforms() {
    const u = carUniforms
    // 近的优先，超出上限的远车不参与路面光照
    const cam = this.chase.camera.position
    for (const a of this.actors) { const c = a.e.car; a.vel.set(c.x, c.y, c.z).sub(a.at); a.at.set(c.x, c.y, c.z) }
    const near = [...this.actors].sort((a, b) => a.view.group.position.distanceToSquared(cam) - b.view.group.position.distanceToSquared(cam)).slice(0, MAX_CARS)
    u.uCarCount.value = near.length
    near.forEach((a, i) => {
      const c = a.e.car
      u.uCarVel.value[i].copy(a.vel)
      u.uCarPos.value[i].set(c.x, c.y, c.z, a.e.isPlayer ? 1 : 0.55)
      u.uCarDir.value[i].set(Math.sin(c.yaw), Math.cos(c.yaw), c.braking ? 1 : 0, c.boostTime > 0 ? c.boostPower : 0)
      if (c.level) u.uCarGlow.value[i].copy(LEVEL_COLORS[c.level]).multiplyScalar(1.7)
      else u.uCarGlow.value[i].copy(a.view.glow)
    })
  }

  // —— 事件 ——
  private raceEvents(race: Race) {
    const { ui, audio } = this
    for (const ev of race.events) {
      if (ev.type === 'count') { ui.count(ev.n); audio.count(ev.n) }
      else if (ev.type === 'go') {
        audio.go()
        ui.message('出发', ev.perfect ? '完美起步' : '', ev.perfect ? '#ffc93a' : '', 3)
        if (ev.perfect) this.chase.punch()
        ui.tip(null)
      } else if (ev.type === 'lap') {
        if (ev.lap < race.laps) { audio.lap(); ui.message(formatTime(ev.time), ev.best && ev.lap > 1 ? '本场最快圈' : `第 ${ev.lap} 圈完成`, '', 3) }
      } else if (ev.type === 'finalLap') { audio.intensity = 2; ui.message('最后一圈', formatTime(race.player.lapTimes.at(-1)!), '#ffc93a', 4) }
      else if (ev.type === 'rank') { if (ev.to < ev.from) ui.message(`第 ${ev.to} 名`, '', '#18e0ff', 0) }
      else if (ev.type === 'finish') {
        ui.message(race.opts.mode === 'trial' ? '完成' : ev.rank === 1 ? '夺冠' : `第 ${ev.rank} 名`, formatTime(ev.time), '#ffc93a', 9)
        this.doneAt = this.time
        ui.tip(null)
      }
    }
    race.events.length = 0
  }

  private carEvents(a: Actor) {
    const { ui, audio, chase } = this
    const me = a.e.isPlayer && !this.doneAt, v = a.e.car
    for (const ev of v.events) {
      switch (ev.type) {
        case 'wall': this.wallSparks(v, ev.side, ev.force); if (me) { audio.hit(ev.force); chase.bump(ev.force / 24) } break
        case 'bump': if (me) { audio.hit(ev.force * 1.4); chase.bump(ev.force / 30) } break
        case 'land': a.view.land(ev.force); if (me) { audio.land(ev.force); chase.bump(ev.force / 40) } break
        case 'level': if (me) audio.level(ev.level); break
        case 'pulse':
          if (me) {
            audio.pulse(ev.level, ev.sync); chase.punch()
            if (ev.sync) ui.message(ev.combo > 1 ? `同步 ×${ev.combo}` : '同步', '踩拍出弯', ['', '#38e1ff', '#ff3fa4', '#ffc93a'][ev.level], 2)
          }
          break
        case 'overclock': if (me) { audio.overclock(); chase.punch(); chase.bump(0.25) } break
        case 'noEnergy': if (me) { audio.denied(); ui.message('电量不足', '漂移来充能', '#8a8696', 0) } break
        case 'pad': if (me) { audio.pad(); chase.punch() } break
        case 'gate': if (me) { audio.gate(ev.charged); if (ev.charged) ui.message('导雷', '充能一格', '#ffc93a', 2) } break
        case 'draft': if (me) ui.message('尾流', '', '#18e0ff', 0); break
        default:
      }
    }
    v.events.length = 0
  }

  private wallSparks(v: Vehicle, side: number, force: number) {
    const f = v.track.frame(v.s, this.f), n = Math.min(26, 5 + force * 1.2)
    const vx = Math.sin(v.course) * v.speed, vz = Math.cos(v.course) * v.speed
    for (let i = 0; i < n; i++) {
      const k = 0.35 + Math.random() * 0.5
      this.world.fx.sparks.emit(
        v.x + f.rx * side * 1.05 + (Math.random() - 0.5), v.y + 0.3 + Math.random() * 0.5, v.z + f.rz * side * 1.05 + (Math.random() - 0.5),
        vx * k - f.rx * side * Math.random() * 7, 1 + Math.random() * 6, vz * k - f.rz * side * Math.random() * 7,
        0.25 + Math.random() * 0.45, 1, 0.55, 0.18, 0.02)
    }
  }

  private carEffects(a: Actor, dt: number) {
    const v = a.e.car, { fx } = this.world
    const glow = v.level ? LEVEL_COLORS[v.level] : a.view.glow
    const lit = v.boostTime > 0 ? 1 : v.drifting && v.level ? 0.75 : v.braking ? 0.18 : a.e.isPlayer ? 0 : 0.05
    a.trails.forEach((t, i) => t.push(a.view.tails[i], lit * Math.min(1, v.speed / 40), v.boostTime > 0 || v.level ? glow : RED, dt))
    // 漂移时后轮在地上烙出光痕，颜色跟随蓄电档位
    const burn = v.drifting && !v.airborne ? 0.35 + v.level * 0.2 : 0
    a.marks.forEach((t, i) => t.push(a.view.contacts[i], burn, v.level ? glow : ASH, dt))
    if (a.view.group.position.distanceToSquared(this.chase.camera.position) > 70 * 70 || v.airborne || v.speed < 12) return
    const wet = v.track.inTunnel(v.s) ? 0.12 : 1
    a.mist += dt * (v.speed * 0.42 + (v.drifting ? 26 : 0) + v.puddle * 40) * wet
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), vx = Math.sin(v.course) * v.speed, vz = Math.cos(v.course) * v.speed
    while (a.mist > 1) {
      a.mist--
      const side = Math.random() < 0.5 ? -0.85 : 0.85
      const x = v.x - s * 1.5 + c * side, z = v.z - c * 1.5 - s * side
      const k = v.drifting ? (v.level ? 0.1 : 0.05) : 0.018
      fx.mist.emit(x, v.y + 0.15, z, vx * 0.42 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2.2, vz * 0.42 + (Math.random() - 0.5) * 3,
        (v.drifting ? 0.8 : 0.45) + Math.random() * 0.5, glow.r * k, glow.g * k, glow.b * k, 0.8 + v.puddle * 0.8 + (v.drifting ? 0.45 : 0) + Math.random() * 0.6)
      if (v.drifting && v.level && Math.random() < 0.55) {
        fx.sparks.emit(x, v.y + 0.08, z, vx * 0.5 + (Math.random() - 0.5) * 7, 1.5 + Math.random() * 3.5, vz * 0.5 + (Math.random() - 0.5) * 7, 0.2 + Math.random() * 0.3, glow.r, glow.g, glow.b, 0.022)
      }
    }
  }

  /** 新手提示：按第一场比赛的进展给一次 */
  private coach(race: Race, car: Vehicle) {
    if (this.input.isTouch || race.phase !== 'running' || Object.keys(this.profile.best).length > 0) return
    const u = car.progress
    if (this.tipStage === 0 && u > 60) { this.ui.tip('过弯时按住 <kbd>Shift</kbd> 并打方向，开始漂移'); this.tipStage = 1 }
    if (this.tipStage === 1 && car.level > 0) { this.ui.tip('白环缩到圆圈上时松开 <kbd>Shift</kbd>'); this.tipStage = 2 }
    if (this.tipStage === 2 && !car.drifting && car.level === 0 && car.energy >= 1) { this.ui.tip(`电量满一格，按 <kbd>${BOOST_KEY}</kbd> 超频`); this.tipStage = 3 }
    if (this.tipStage === 3 && car.overclocked) { this.ui.tip(null); this.tipStage = 4 }
  }

  private ghost(race: Race) {
    if (race.opts.mode !== 'trial') return
    const c = race.player.car
    if (race.phase === 'running') while ((this.ghostRec.length - 2) / 4 <= race.time / GHOST_STEP) {
      this.ghostRec.push(...[c.x, c.y, c.z, c.yaw].map((q) => Math.round(q * 100) / 100))
    }
    const g = this.ghostData, view = this.ghostView
    if (!g || !view) return
    const at = view.group.position.clone()
    const n = (g.length - 2) / 4, k = race.time / GHOST_STEP, i = Math.min(n - 2, Math.floor(k)), t = clamp(k - i, 0, 1), o = 2 + i * 4
    let dy = g[o + 7] - g[o + 3]
    if (dy > Math.PI) dy -= Math.PI * 2
    if (dy < -Math.PI) dy += Math.PI * 2
    view.pose(lerp(g[o], g[o + 4], t), lerp(g[o + 1], g[o + 5], t), lerp(g[o + 2], g[o + 6], t), g[o + 3] + dy * t)
    view.group.visible = view.group.position.distanceToSquared(c as unknown as THREE.Vector3) > 16
    const { pos, vel } = this.pipe.ghost
    vel.subVectors(view.group.position, at)
    pos.set(view.group.position.x, view.group.position.y, view.group.position.z, view.group.visible ? 1 : 0)
  }

  /** 供自动化测试读取与驱动，不影响正常游玩 */
  get debug() {
    return {
      state: this.state, race: this.race, pipe: this.pipe, renderer: this.renderer, chase: this.chase, world: this.world, audio: this.audio, beat: this.beat, profile: this.profile,
      start: () => this.startRace(), pause: () => this.pause(), quit: () => this.toMenu(), specs: CARS.length, paints: PAINTS.length,
    }
  }
}

const RED = new THREE.Color(1, 0.05, 0.04)
const ASH = new THREE.Color(0.2, 0.22, 0.28)

function loadProfile(): Profile {
  const base: Profile = { spec: 0, paint: 1, track: 0, mode: 'race', difficulty: 'normal', quality: null, music: 0.7, sfx: 0.8, shake: true, best: {}, seenHelp: false }
  try {
    const p = { ...base, ...(JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Profile>) }
    p.spec = CARS[p.spec] ? p.spec : 0
    p.paint = PAINTS[p.paint] ? p.paint : 0
    p.track = TRACKS[p.track] ? p.track : 0
    if (p.quality && !QUALITY[p.quality]) p.quality = null
    return p
  } catch { return base }
}

function loadGhost(id: string): number[] | null {
  try {
    const g = JSON.parse(localStorage.getItem(GHOST + id) ?? 'null') as unknown
    return Array.isArray(g) && g.length > 14 && g.every(Number.isFinite) && CARS[g[0]] && PAINTS[g[1]] ? (g as number[]) : null
  } catch { return null }
}
function saveGhost(id: string, g: number[]) { try { localStorage.setItem(GHOST + id, JSON.stringify(g)) } catch { /* 空间不足时放弃残影 */ } }

function guessQuality(gl: WebGL2RenderingContext, touch: boolean): Quality['id'] {
  const e = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
  if (/swiftshader|llvmpipe|software/i.test(name)) return 'low'
  if (touch) return /Apple|Adreno \(TM\) [78]|Immortalis|Mali-G7[1-9]/i.test(name) ? 'medium' : 'low'
  if (/RTX|RX [6-9]\d{3}|Apple M\d+ (Pro|Max|Ultra)/i.test(name)) return 'high'
  return 'medium'
}
