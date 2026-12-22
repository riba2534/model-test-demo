import { AddEquation, ConstantAlphaFactor, OneFactor, PerspectiveCamera, Scene, WebGLRenderer, type Material, type Mesh } from 'three'
import { Atmosphere } from './atmosphere.ts'
import { Pipeline, type PipelineQuality } from './pipeline.ts'
import { G } from './shared.ts'
import { Shadows } from './shadow.ts'

interface StageOptions { canvas: HTMLCanvasElement; shadowSize: number; softShadow: boolean; quality: PipelineQuality; pixelRatio: number }

/** 渲染器、相机、天空、日影与后期的组合 */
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
    this.pixelRatio = o.pixelRatio
    this.shadows = new Shadows(this.renderer, o.shadowSize, o.softShadow)
    this.pipeline = new Pipeline(this.renderer, o.quality)
    this.scene.add(this.sky.dome)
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

  /**
   * 火焰与火星不写深度，跨帧累积找不到它们的去向。让它们在主缓冲的透明度通道里留下大于一的记号，累积时多取当前帧。
   * `grow` 是每盖一层放大的倍数，越大越信当前帧。场景搭好后调用。
   */
  markFlames(names: readonly string[], grow: number): void {
    this.scene.traverse(o => {
      const m = (o as Mesh).material as Material | undefined
      if (!m || !names.includes(o.name)) return
      // 火焰按自身浓度记；火星只发光不遮挡，透明度恒为零，改为每盖一层放大一次
      m.blendEquationAlpha = AddEquation; m.blendSrcAlpha = OneFactor; m.blendDstAlpha = ConstantAlphaFactor; m.blendAlpha = grow
    })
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
    this.shadows.render(this.renderer, this.scene, this.camera, this.sky.state.suns[0]?.angular ?? 0)
    this.pipeline.render(this.scene, this.camera)
  }

  /** 立即完成曝光适应并丢弃画面历史，切镜头或天色突变时使用 */
  snapExposure(): void { this.meter = 0; this.pipeline.cut() }
}
