import { PerspectiveCamera, Scene, WebGLRenderer, type Mesh, type Object3D } from 'three'
import { Atmosphere } from './atmosphere.ts'
import { Pipeline, type PipelineQuality } from './pipeline.ts'
import { Programs } from './programs.ts'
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
  readonly programs: Programs
  private meter = 0
  private canvas: HTMLCanvasElement
  pixelRatio: number

  constructor(o: StageOptions) {
    this.canvas = o.canvas
    this.renderer = new WebGLRenderer({ canvas: o.canvas, antialias: false, reversedDepthBuffer: true, powerPreference: 'high-performance', stencil: false })
    this.renderer.autoClear = false
    // 上线后不逐个查编译日志：每查一次都要停下来等显卡把手头的活做完
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV
    this.renderer.info.autoReset = false
    this.pixelRatio = o.pixelRatio
    this.shadows = new Shadows(this.renderer, o.shadowSize, o.softShadow)
    this.pipeline = new Pipeline(this.renderer, o.quality)
    this.programs = new Programs(this.renderer, this.scene, this.camera, this.shadows.target)
    this.shadows.usable = (m, d) => this.programs.want(m, d)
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
    // 没编译好的先不画，不为它卡住整个画面。隐藏父级会连带子级，因此只切换图层
    const held: [Mesh, number][] = []
    if (this.programs.busy) this.scene.traverseVisible(o => { const m = o as Mesh; if (m.material && !this.programs.want(m)) { held.push([m, m.layers.mask]); m.layers.mask = 0 } })
    this.pipeline.render(this.scene, this.camera)
    for (const [m, mask] of held) m.layers.mask = mask
  }

  /** 登记场景与后期的全部程序。must 为任何一幕都少不了的，连同天空与后期先编；在不在场景里都可以 */
  enlist(must: Object3D[]): void {
    const p = this.programs, { inner, last } = this.pipeline.passes
    p.add(last.mesh, true); p.want(last.mesh)
    for (const o of [this.sky.pass.mesh, ...inner.map(x => x.mesh), this.sky.dome, ...must]) { p.add(o); o.traverse(m => { if ((m as Mesh).material) p.want(m as Mesh) }) }
    p.add(this.scene)
  }

  /** 立即完成曝光适应并丢弃画面历史，切镜头或天色突变时使用 */
  snapExposure(): void { this.meter = 0; this.pipeline.cut() }
}
