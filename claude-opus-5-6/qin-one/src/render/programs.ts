import type { Camera, Material, Mesh, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three'

/** 开演后同时在后台编译的程序数。有的驱动编译时会占住画面，少交几个，停顿就短而分散 */
const LANES = 2

interface Program { isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown }
interface Job { mesh: Mesh; material: Material; screen: boolean; program?: Program | undefined }

/**
 * 着色器程序的预编译。新机器上没有缓存，几十个程序要编译几秒到几十秒；谁先用到没编译好的程序，谁就把整个页面卡住。
 * 因此都在这里排队：画面上用得着的先编，没编好的先不画，人物则由粗一级的顶替。
 * three 的程序随画到哪里而变，画到屏幕的与画到中间缓冲的不是同一个，编译时要先设好目标。
 */
export class Programs {
  private readonly renderer: WebGLRenderer
  private readonly scene: Scene
  private readonly camera: Camera
  private readonly target: WebGLRenderTarget
  /** 浏览器能不能边编译边做别的，并告知何时编好 */
  private readonly parallel: boolean
  private readonly waiting = new Map<number, Job>()
  private readonly running = new Map<number, Job>()
  private readonly wanted = new Set<number>()

  /** target 为任一中间缓冲 */
  constructor(renderer: WebGLRenderer, scene: Scene, camera: Camera, target: WebGLRenderTarget) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.target = target
    this.parallel = renderer.extensions.has('KHR_parallel_shader_compile')
  }

  /** 登记一批网格的材质，连同投影用的那一份。screen 为直接画到屏幕 */
  add(root: Object3D, screen = false): void {
    root.traverse(o => {
      const mesh = o as Mesh, own = mesh.material as Material & { depth?: Material }
      if (!own) return
      for (const material of mesh.castShadow && own.depth ? [own, own.depth] : [own]) {
        const k = key(mesh, material)
        if (!this.waiting.has(k)) this.waiting.set(k, { mesh, material, screen })
      }
    })
  }

  /** 还有没编好的 */
  get busy(): boolean { return this.waiting.size + this.running.size > 0 }
  /** 用得着却还没编好的个数。不能并行编译时全都算在内，免得开演后一再卡住 */
  get missing(): number { return this.parallel ? this.wanted.size : this.waiting.size }

  /** 这个网格能不能画了 */
  has(mesh: Mesh, material = mesh.material as Material): boolean { const k = key(mesh, material); return !this.waiting.has(k) && !this.running.has(k) }
  /** 同上，还没好就排到前面 */
  want(mesh: Mesh, material = mesh.material as Material): boolean {
    if (!this.busy) return true
    // 要画的多半也要投影，一并催上
    const depth = mesh.castShadow && (material as { depth?: Material }).depth
    for (const m of depth ? [material, depth] : [material]) if (!this.has(mesh, m)) this.wanted.add(key(mesh, m))
    return this.has(mesh, material)
  }

  /** 收下编好的，再交出几个。每帧或每隔一小会儿调用一次。only 为开演前所用：只编用得着的，一次全交出去 */
  step(only = false): void {
    for (const [k, job] of this.running) if (job.program!.isReady()) this.finish(k, job)
    while (this.waiting.size && this.running.size < (only ? Infinity : LANES)) {
      const k = this.next(only && this.parallel)
      if (k === undefined) break
      const job = this.waiting.get(k)!
      this.waiting.delete(k)
      job.program = this.compile(job)
      if (this.parallel && job.program) this.running.set(k, job)
      else { this.finish(k, job); break }
    }
  }

  private next(only: boolean): number | undefined { for (const k of this.wanted) if (this.waiting.has(k)) return k; return only ? undefined : this.waiting.keys().next().value }
  private finish(k: number, job: Job): void { this.running.delete(k); this.wanted.delete(k); job.program?.getUniforms(); job.program?.getAttributes(); if (!this.busy) performance.mark('warm') }

  private compile({ mesh, material, screen }: Job): Program | undefined {
    const r = this.renderer, to = r.getRenderTarget(), own = mesh.material
    r.setRenderTarget(screen ? null : this.target); mesh.material = material
    try { r.compile(mesh, this.camera, this.scene) } finally { mesh.material = own; r.setRenderTarget(to) }
    return (r.properties.get(material) as { currentProgram?: Program }).currentProgram
  }
}

/** 同一材质用在实例化与普通网格上是两个程序 */
const key = (mesh: Mesh, m: Material): number => m.id * 2 + ((mesh as { isInstancedMesh?: boolean }).isInstancedMesh ? 1 : 0)
