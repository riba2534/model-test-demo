import { Color, MathUtils, Vector3, type Mesh, type ShaderMaterial } from 'three'
import { toGeometry, type FigureLibrary } from '../figures/index.ts'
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
interface TierSpec { lod: [number, number, number, number]; ratio: number; shadow: number; /** 半影随遮挡物远近变宽。与投影尺寸一样，开机时选定 */ soft: boolean; board: number; bake: number; pipe: PipelineQuality }
const TIERS: Record<Tier, TierSpec> = {
  low: { lod: [6, 20, 70, 190], ratio: 0.85, shadow: 1024, soft: false, board: 1024, bake: 4, pipe: { samples: 0, ao: false, rays: false, dof: false, taa: false } },
  medium: { lod: [9, 32, 120, 340], ratio: 1, shadow: 1024, soft: false, board: 2048, bake: 3, pipe: { samples: 4, ao: false, rays: true, dof: false, taa: true } },
  high: { lod: [12, 46, 180, 560], ratio: 1.25, shadow: 2048, soft: true, board: 2048, bake: 2, pipe: { samples: 4, ao: true, rays: true, dof: true, taa: true } },
  ultra: { lod: [15, 64, 240, 800], ratio: 2, shadow: 2048, soft: true, board: 2048, bake: 1, pipe: { samples: 4, ao: true, rays: true, dof: true, taa: true } },
}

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
    this.stage = new Stage({ canvas, shadowSize: q.shadow, softShadow: q.soft, quality: { ...q.pipe }, pixelRatio: Math.min(devicePixelRatio, q.ratio) })
    this.formation = new Formation(chip)
    const f = this.formation.uniforms
    this.crowd = new Crowd(this.stage.renderer, this.formation, { soldier: lib.soldier.lods.map(toGeometry), scribe: lib.scribe.lods.map(toGeometry), pose: FIGURE_POSE, surface: FIGURE_SURFACE })
    this.ground = new Ground(this.stage.renderer, this.formation, q.board)
    this.court = new Court(lib, monument, f)
    const riders = new Troupe('rider', lib.rider, { pose: FIGURE_POSE, surface: FIGURE_SURFACE }, 2600, [16, 70, 260, 3200], f)
    // 奔马的四肢一帧能移开好几个像素，按步态少用历史画面
    for (const m of riders.group.children as Mesh[]) (m.material as ShaderMaterial).defines.FLUX = 'min(iPose.w*.25,.7)'
    // 成阵与升空时近处的人都在走动，同样少用历史画面，脸才不糊；远处的仍完整累积
    for (const m of this.crowd.group.children as Mesh[]) { const mat = m.material as ShaderMaterial; if (mat.name === 'crowd0' || mat.name === 'crowd1') mat.defines.FLUX = '(fForm>0.&&fForm<1.)||fLift.y>0.?.6:0.' }
    this.cavalry = new Cavalry(riders, this.dust)
    this.stage.scene.add(this.ground.mesh, this.crowd.group, this.court.group, riders.group, this.dust.mesh, new Torches(f).group, monument.group)
    this.riders = riders
    this.stage.markFlames(['pagoda-pyre', 'pagoda-torch'], 1.35); this.stage.markFlames(['pagoda-spark'], 2)
    this.stage.shadows.onCascade = (c, cam) => this.crowd.cascade(c, cam)
    this.stage.shadows.onDone = () => this.crowd.endShadow()
    this.setTier(tier)
  }
  private readonly riders: Troupe
  private clock = 0

  setTier(t: Tier): void {
    this.tier = t
    const q = TIERS[t], p = this.stage.pipeline
    this.crowd.range.lod = [...q.lod]
    this.ground.interval = q.bake
    this.stage.pixelRatio = Math.min(devicePixelRatio, q.ratio)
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
    if (ms > 24) { this.slow += ms; this.good = 0 } else { this.slow = Math.max(0, this.slow - ms * 0.5); if (ms < 15) this.good += ms; else this.good = Math.max(0, this.good - ms) }
    const p = this.stage.pipeline
    if (this.slow > 900) {
      this.slow = 0
      if (this.scale > 0.62) this.scale = Math.max(0.6, this.scale * 0.85)
      else if (this.crowd.range.lod[3] > 150) this.crowd.range.lod = this.crowd.range.lod.map(d => d * 0.8) as typeof this.crowd.range.lod
      else return
      p.scale = this.scale; this.stage.resize()
    } else if (this.good > 9000 && this.scale < 1) { this.good = 0; this.scale = Math.min(1, this.scale * 1.12); p.scale = this.scale; this.stage.resize() }
  }

  /** 重建渲染目标之外的预热：把各材质都编译一遍 */
  async warm(): Promise<void> {
    const r = this.stage.renderer
    if (r.compileAsync) await Promise.race([r.compileAsync(this.stage.scene, this.stage.camera), new Promise(ok => setTimeout(ok, 12000))])
  }
}
const SUN_TINT = new Color(1, 1, 1)
