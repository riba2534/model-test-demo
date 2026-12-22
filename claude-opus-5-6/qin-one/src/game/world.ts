import { Color, MathUtils, Vector3 } from 'three'
import type { FigureLibrary } from '../figures/library.ts'
import { FIGURE_POSE, FIGURE_SURFACE } from '../figures/glsl.ts'
import type { Monument } from '../monument/types.ts'
import type { PipelineQuality } from '../render/pipeline.ts'
import { G } from '../render/shared.ts'
import { Stage } from '../render/stage.ts'
import type { Chip } from '../sim/types.ts'
import { Cavalry } from '../world/cavalry.ts'
import { Crowd } from '../world/crowd.ts'
import { Dust } from '../world/dust.ts'
import { Formation } from '../world/formation.ts'
import { Ground } from '../world/ground.ts'
import { Troupe } from '../world/people.ts'
import { Torches } from '../world/torches.ts'
import { Court } from './court.ts'

export type Tier = 'low' | 'medium' | 'high' | 'ultra'
interface TierSpec { lod: [number, number, number, number]; ratio: number; /** 起始时最多渲染多少像素。小屏像素少，因此能用更高的倍率 */ pixels: number; shadow: number; /** 半影随遮挡物远近变宽。与投影尺寸一样，开机时选定 */ soft: boolean; board: number; bake: number; pipe: PipelineQuality }
const TIERS: Record<Tier, TierSpec> = {
  low: { lod: [6, 20, 70, 190], ratio: 1.5, pixels: 1.5e6, shadow: 1024, soft: false, board: 1024, bake: 4, pipe: { samples: 0, ao: false, rays: false, dof: false, taa: false } },
  medium: { lod: [9, 32, 120, 340], ratio: 1, pixels: Infinity, shadow: 1024, soft: false, board: 2048, bake: 3, pipe: { samples: 4, ao: false, rays: true, dof: false, taa: true } },
  high: { lod: [12, 46, 180, 560], ratio: 1.25, pixels: Infinity, shadow: 2048, soft: true, board: 2048, bake: 2, pipe: { samples: 4, ao: true, rays: true, dof: true, taa: true } },
  ultra: { lod: [15, 64, 240, 800], ratio: 2, pixels: Infinity, shadow: 2048, soft: true, board: 2048, bake: 1, pipe: { samples: 4, ao: true, rays: true, dof: true, taa: true } },
}

const ratioOf = (q: TierSpec) => Math.min(devicePixelRatio, q.ratio, Math.sqrt(q.pixels / (innerWidth * innerHeight)))

/** 天色。角度为弧度，方位 0 朝 -z、正向为 +x */
interface Weather { el: number; az: number; haze: number; clouds: number; stars: number; torch: number; snow: number; wind: number; power: number }
export const SKY = {
  /** 长夜将尽 */
  dawn: { el: 0.012, az: 1.02, haze: 1.5, clouds: 0.5, stars: 0.35, torch: 1, snow: 0, wind: 0.6, power: 1 },
  morning: { el: 0.2, az: 1.12, haze: 1.15, clouds: 0.42, stars: 0, torch: 0, snow: 0, wind: 0.9, power: 1 },
  day: { el: 0.5, az: 0.9, haze: 1, clouds: 0.35, stars: 0, torch: 0, snow: 0, wind: 1, power: 1 },
  dusk: { el: 0.055, az: -1.25, haze: 1.6, clouds: 0.55, stars: 0.05, torch: 0.65, snow: 0, wind: 0.8, power: 1 },
  night: { el: -0.4, az: -1.7, haze: 1, clouds: 0.3, stars: 1, torch: 1, snow: 0, wind: 0.5, power: 1 },
} satisfies Record<string, Weather>

/** 场景全体：渲染、方阵、塔、人物与天色 */
export class World {
  readonly stage: Stage
  readonly formation: Formation
  readonly crowd: Crowd
  readonly ground: Ground
  readonly court: Court
  readonly cavalry: Cavalry
  readonly dust = new Dust()
  readonly monument: Monument
  readonly chip: Chip
  readonly sky: Weather = { ...SKY.dawn }
  /** 四鼎火势 */
  fire = 0.15
  crack = 0
  /** 主日视半径（弧度） */
  sunSize = 0.012
  /** 另外两颗太阳：相对 0 号日的角偏移与视半径 */
  extra: { dx: number; dy: number; angular: number; power: number; tint: Color }[] = []
  tier: Tier
  private goal: Weather | null = null
  private from: Weather = { ...SKY.dawn }
  private goalT = 0
  private goalDur = 1
  private fireGoal = 0.15
  private slow = 0
  /** 连着几帧偏慢 */
  private streak = 0
  /** 开演前等着色器等到什么时候为止 */
  private until = 0
  private good = 0
  /** 动态分辨率倍率 */
  scale = 1
  adaptive = true
  /** 开机时按显卡选定的画质，菜单里的「自动」回到它 */
  readonly preset: Tier
  time = 0

  constructor(canvas: HTMLCanvasElement, chip: Chip, lib: FigureLibrary, monument: Monument, tier: Tier) {
    this.chip = chip; this.tier = this.preset = tier; this.monument = monument
    const q = TIERS[tier]
    this.stage = new Stage({ canvas, shadowSize: q.shadow, softShadow: q.soft, quality: { ...q.pipe }, pixelRatio: ratioOf(q) })
    this.formation = new Formation(chip)
    const f = this.formation.uniforms
    this.crowd = new Crowd(this.stage.renderer, this.stage.programs, this.formation, lib, { pose: FIGURE_POSE, surface: FIGURE_SURFACE })
    this.ground = new Ground(this.stage.renderer, this.formation, q.board)
    this.court = new Court(lib, this.stage.programs, monument, f)
    const riders = new Troupe('rider', lib, this.stage.programs, { pose: FIGURE_POSE, surface: FIGURE_SURFACE }, 2600, [16, 70, 260, 3200], f)
    this.cavalry = new Cavalry(riders, this.dust)
    const torches = new Torches(f)
    this.stage.scene.add(this.ground.mesh, this.crowd.group, this.court.group, riders.group, this.dust.mesh, torches.group, monument.group)
    this.riders = riders
    this.stage.shadows.onCascade = (c, cam) => this.crowd.cascade(c, cam)
    this.stage.shadows.onDone = () => this.crowd.endShadow()
    this.setTier(tier)
    this.stage.enlist([this.ground.baker, ...this.crowd.tools, this.ground.mesh, monument.group, torches.group, this.dust.mesh, ...this.crowd.coarse, ...this.court.coarse, riders.coarse])
  }
  private readonly riders: Troupe
  private clock = 0

  setTier(t: Tier): void {
    this.tier = t
    const q = TIERS[t], p = this.stage.pipeline
    this.crowd.range.lod = [...q.lod]
    this.ground.interval = q.bake
    this.stage.pixelRatio = ratioOf(q)
    p.quality = { ...q.pipe }
    this.scale = 1; p.scale = 1
    this.riders.ranges = [q.lod[0], q.lod[1], q.lod[2], 3200]
    this.stage.resize()
  }

  /** 天色过渡 */
  weather(to: Weather, seconds = 0): void {
    if (seconds <= 0) { Object.assign(this.sky, to); this.goal = null; this.stage.snapExposure(); return }
    this.from = { ...this.sky }; this.goal = { ...to }; this.goalT = 0; this.goalDur = seconds
  }
  setFire(v: number, now = false): void { this.fireGoal = v; if (now) this.fire = v }

  private applySky(): void {
    const s = this.sky, st = this.stage.sky.state
    const dir = (el: number, az: number) => new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el))
    st.suns = [{ dir: dir(s.el, s.az), power: s.power, angular: this.sunSize, tint: SUN_TINT }]
    for (const e of this.extra) st.suns.push({ dir: dir(s.el + e.dy, s.az + e.dx), power: e.power, angular: e.angular, tint: e.tint })
    st.haze = s.haze; st.clouds = s.clouds; st.stars = s.stars; st.snow = s.snow
    G.uTorch.value = s.torch
    // 从高处俯瞰时减薄近地尘霾，让阵列的明暗分得开
    G.uAir.value.x = 1e-4 * MathUtils.lerp(1, 0.32, MathUtils.smoothstep(this.stage.camera.position.y, 200, 1400))
    this.formation.uniforms.fSnow.value = s.snow
    const gust = 0.75 + 0.25 * Math.sin(this.time * 0.21) + 0.2 * Math.sin(this.time * 0.077 + 2)
    G.uWind.value.set(0.95 * s.wind * gust, 0.32 * s.wind * gust)
  }

  update(dt: number): void {
    this.time += dt
    if (this.goal) {
      this.goalT += dt
      const k = Math.min(1, this.goalT / this.goalDur), e = k * k * (3 - 2 * k)
      for (const key of Object.keys(this.goal) as (keyof Weather)[]) this.sky[key] = this.from[key] + (this.goal[key] - this.from[key]) * e
      if (k >= 1) this.goal = null
    }
    this.fire += (this.fireGoal - this.fire) * (1 - Math.exp(-dt * 1.4))
    this.applySky()
    // 天光不足时，塔顶人物由近旁的灯架补光
    const dim = MathUtils.clamp(1 - this.sky.el / 0.22, 0, 1), flick = 0.93 + 0.07 * Math.sin(this.time * 9) * Math.sin(this.time * 5.3)
    G.uLight.value[8]!.set(-3.2, 304.4, -18.6, 16); G.uLightCol.value[8]!.setRGB(1, 0.62, 0.34).multiplyScalar(13 * dim * flick)
    G.uLight.value[9]!.set(4.6, 304.2, -17.2, 14); G.uLightCol.value[9]!.setRGB(1, 0.55, 0.28).multiplyScalar(8 * dim * flick)
    this.monument.update(this.time, dt, { fire: this.fire, torch: this.sky.torch, crack: this.crack })
  }

  /** 镜头就位后调用 */
  render(clock: number, dt: number): void {
    const s = this.stage, cam = s.camera
    cam.updateMatrixWorld()
    // 演示时钟停住即为暂停，马队随之止步
    this.cavalry.update(this.time, clock, clock === this.clock ? 0 : dt); this.clock = clock
    this.riders.update(cam)
    this.court.update(dt, cam)
    this.ground.update(s.renderer)
    this.crowd.update(cam)
    this.ground.uniforms.gFade.value = this.crowd.reach
    s.render(this.time, dt)
  }

  /** 按帧时长调节分辨率：连续偏慢时降，长时间有余量时升 */
  adapt(ms: number): void {
    if (!this.adaptive) return
    // 后台编译着色器会带来零星的停顿，那不是画质的账；连着慢才是
    this.streak = ms > 24 ? this.streak + 1 : 0
    if (this.streak && this.streak < 12 && this.stage.programs.busy) return
    if (ms > 24) { this.slow += ms; this.good = 0 } else { this.slow = Math.max(0, this.slow - ms * 0.5); if (ms < 15) this.good += ms; else this.good = Math.max(0, this.good - ms) }
    const p = this.stage.pipeline
    if (this.slow > 900) {
      this.slow = 0
      // 省电档起点高、余地大，一步降得多些，最低仍有半倍
      const [step, least] = this.tier === 'low' ? [0.75, 0.5 / this.stage.pixelRatio] : [0.85, 0.6]
      if (this.scale > least + 0.02) this.scale = Math.max(least, this.scale * step)
      else if (this.crowd.range.lod[3] > 150) this.crowd.range.lod = this.crowd.range.lod.map(d => d * 0.8) as typeof this.crowd.range.lod
      else return
      p.scale = this.scale; this.stage.resize()
    } else if (this.good > 9000 && this.scale < 1) { this.good = 0; this.scale = Math.min(1, this.scale * 1.12); p.scale = this.scale; this.stage.resize() }
  }

  /** 等用得着的着色器都编好。开演前会调用几次，合计最多等 PATIENCE。onProgress 收到 0–1 */
  async settle(onProgress: (k: number) => void = () => {}): Promise<void> {
    const p = this.stage.programs
    this.until ||= performance.now() + PATIENCE
    for (let most = p.missing; p.missing && performance.now() < this.until; most = Math.max(most, p.missing)) { p.step(true); onProgress(1 - p.missing / most); await new Promise(ok => setTimeout(ok, 12)) }
  }
}
/** 开演前最多为着色器等多久（毫秒），从头一回等的时候算起。到时仍没好的，开演后陆续出现 */
const PATIENCE = 20000
const SUN_TINT = new Color(1, 1, 1)
