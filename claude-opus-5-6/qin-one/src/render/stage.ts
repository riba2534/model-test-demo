import { PerspectiveCamera, Scene, Vector3, WebGLRenderer, Color } from 'three'
import { Atmosphere } from './atmosphere.ts'
import { Pipeline, type PipelineQuality } from './pipeline.ts'
import { G } from './shared.ts'
import { Shadows } from './shadow.ts'

export interface StageOptions { canvas: HTMLCanvasElement; shadowSize?: number; quality?: PipelineQuality; pixelRatio?: number }

/** 渲染器、相机、天空、日影与后期的组合。实验页与正式游戏共用 */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 60000)
  readonly sky = new Atmosphere()
  readonly shadows: Shadows
  readonly pipeline: Pipeline
  private meter = 0
  private canvas: HTMLCanvasElement
  pixelRatio: number

  constructor(o: StageOptions) {
    this.canvas = o.canvas
    this.renderer = new WebGLRenderer({ canvas: o.canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance', stencil: false })
    this.renderer.autoClear = false
    this.renderer.info.autoReset = false
    this.pixelRatio = o.pixelRatio ?? Math.min(devicePixelRatio, 2)
    this.shadows = new Shadows(this.renderer, o.shadowSize ?? 2048)
    this.pipeline = new Pipeline(this.renderer, o.quality ?? { samples: 4, ao: true, rays: true, dof: true })
    this.scene.add(this.sky.dome)
    this.setSun(0.12, 1.15)
  }

  /** 单日天空：仰角与方位角（弧度，0 朝 -z，正向为 +x） */
  setSun(elevation: number, azimuth: number, power = 1): void {
    const d = new Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation))
    this.sky.state.suns = [{ dir: d, power, angular: 0.012, tint: new Color(1, 1, 1) }]
  }

  resize(): void {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(w, h, false)
    // 竖屏时放宽视野，横向至少看得到横屏的大半
    this.camera.aspect = w / h; this.camera.zoom = Math.min(1, Math.max(0.52, w / h / 1.2))
    this.camera.updateProjectionMatrix()
    this.pipeline.resize(Math.round(w * this.pixelRatio), Math.round(h * this.pixelRatio))
  }

  render(time: number, dt: number): void {
    this.renderer.info.reset()
    G.uTime.value = time
    this.camera.updateMatrixWorld()
    G.uCam.value.copy(this.camera.position)
    this.sky.update(this.renderer)
    const target = 0.42 / (this.sky.luminance * 0.62 + 0.05 + G.uTorch.value * 0.25)
    this.meter = this.meter ? this.meter + (target - this.meter) * (1 - Math.exp(-dt * 1.6)) : target
    this.pipeline.exposure = this.meter
    this.shadows.render(this.renderer, this.scene, this.camera)
    this.pipeline.render(this.scene, this.camera)
  }

  /** 立即完成曝光适应，切镜头时使用 */
  snapExposure(): void { this.meter = 0 }
}
