import { DepthTexture, FloatType, GreaterEqualCompare, LessEqualCompare, LinearFilter, Matrix4, Mesh, OrthographicCamera, PerspectiveCamera, Vector3, WebGLRenderTarget, type Material, type Object3D, type Scene, type WebGLRenderer } from 'three'
import { G } from './shared.ts'

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
const BIAS_REV = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1)

/** 三级级联日影。对象的 castShadow 为真且材质带 depth 变体时参与投影 */
export class Shadows {
  /** 各级联覆盖的最远视距（米） */
  splits: [number, number, number] = [26, 130, 800]
  /** 每次渲染某一级联前调用，用来切换该级联的实例范围 */
  onCascade: ((cascade: number, camera: OrthographicCamera) => void) | null = null
  /** 投影全部画完后调用，用来收起只供投影的网格 */
  onDone: (() => void) | null = null
  readonly target: WebGLRenderTarget
  readonly cameras = [new OrthographicCamera(), new OrthographicCamera(), new OrthographicCamera()]
  /** 各级联每隔几帧更新一次。镜头跳切时全部立即更新 */
  every: [number, number, number] = [1, 2, 4]
  private readonly size: number
  private ready = false
  private frame = 0
  private lit = false
  private readonly lastPos = new Vector3(1e9, 0, 0)
  private readonly lastDir = new Vector3()
  private readonly lastSun = new Vector3()

  constructor(renderer: WebGLRenderer, size: number) {
    this.size = size
    const reversed = renderer.capabilities.reversedDepthBuffer
    const depth = new DepthTexture(size * 3, size, FloatType)
    depth.compareFunction = reversed ? GreaterEqualCompare : LessEqualCompare
    depth.minFilter = depth.magFilter = LinearFilter
    this.target = new WebGLRenderTarget(size * 3, size, { depthTexture: depth, depthBuffer: true })
    G.uShadowMap.value = depth
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const sun = G.uSunDir.value[0]!, col = G.uSunCol.value[0]!
    const on = sun.y > 0.01 && col.r + col.g + col.b > 0.01
    G.uShadowOn.value = on ? 1 : 0
    const prevTarget = renderer.getRenderTarget(), prevAuto = renderer.autoClear
    if (!on) {
      this.lit = false
      // 深度比较纹理须先建立，否则夜间首帧采样不完整
      if (!this.ready) { renderer.setRenderTarget(this.target); renderer.clear(true, true, false); renderer.setRenderTarget(prevTarget); this.ready = true }
      return
    }
    const first = !this.ready || !this.lit
    this.ready = true
    const dir = camera.getWorldDirection(new Vector3()), f = this.frame++
    const all = first || this.lastPos.distanceToSquared(camera.position) > 64 || this.lastDir.dot(dir) < 0.995 || this.lastSun.dot(sun) < 0.99999
    this.lastPos.copy(camera.position); this.lastDir.copy(dir); this.lastSun.copy(sun); this.lit = true
    const swapped: [Mesh, Material | Material[]][] = [], hidden: Object3D[] = []
    scene.traverseVisible(o => {
      const m = o as Mesh
      if (!m.isMesh) { if ((o as unknown as { isPoints?: boolean; isLine?: boolean }).isPoints || (o as unknown as { isLine?: boolean }).isLine) hidden.push(o); return }
      const d = (m.material as unknown as { depth?: Material }).depth
      if (m.castShadow && d) { swapped.push([m, m.material]); m.material = d } else hidden.push(m)
    })
    // 隐藏父级会连带子级，因此只切换图层
    const masks = hidden.map(o => o.layers.mask)
    for (const o of hidden) o.layers.mask = 0
    renderer.setRenderTarget(this.target)
    renderer.autoClear = false
    this.target.scissorTest = true
    const bias = renderer.capabilities.reversedDepthBuffer ? BIAS_REV : BIAS
    let near = camera.near
    for (let c = 0; c < 3; c++) {
      const far = this.splits[c]!
      const cam = this.cameras[c]!, from = near
      near = far * 0.9
      if (!all && f % this.every[c]! !== c % this.every[c]!) continue
      this.fit(cam, camera, from, far, sun, c)
      this.target.viewport.set(c * this.size, 0, this.size, this.size); this.target.scissor.copy(this.target.viewport)
      renderer.setRenderTarget(this.target)
      renderer.clear(true, true, false)
      this.onCascade?.(c, cam)
      renderer.render(scene, cam)
      G.uShadowMat.value[c]!.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)
      G.uShadowTexel.value.setComponent(c, (cam.right - cam.left) / this.size)
    }
    this.onDone?.()
    hidden.forEach((o, i) => { o.layers.mask = masks[i]! })
    for (const [m, mat] of swapped) m.material = mat as Material
    renderer.autoClear = prevAuto
    renderer.setRenderTarget(prevTarget)
  }

  private fit(cam: OrthographicCamera, view: PerspectiveCamera, near: number, far: number, sun: Vector3, cascade: number): void {
    // 视锥分段的外接球，半径取整以避免抖动
    const t = Math.tan((view.fov * Math.PI) / 360) / view.zoom, k = Math.sqrt(1 + view.aspect * view.aspect) * t, k2 = k * k
    let center: number, radius: number
    if (k2 >= (far - near) / (far + near)) { center = far; radius = far * k } else {
      center = 0.5 * (far + near) * (1 + k2)
      radius = 0.5 * Math.sqrt((far - near) ** 2 + 2 * (far * far + near * near) * k2 + (far + near) ** 2 * k2 * k2)
    }
    // 留出余量，容许远处级联隔帧更新
    radius = Math.ceil(radius * (cascade ? 1.05 : 1) * 4) / 4
    const p = new Vector3(0, 0, -center).applyMatrix4(view.matrixWorld)
    const up = Math.abs(sun.y) > 0.98 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)
    const back = [60, 200, 1400][cascade]! + radius
    cam.up.copy(up)
    cam.position.copy(p).addScaledVector(sun, back)
    cam.lookAt(p)
    cam.updateMatrixWorld(true)
    // 以纹素为单位吸附
    const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
    const texel = (2 * radius) / this.size
    const q = p.clone().applyMatrix4(inv)
    const o = new Vector3(0, 0, 0).applyMatrix4(inv)
    const sx = ((q.x - o.x) % texel), sy = ((q.y - o.y) % texel)
    cam.left = -radius - sx; cam.right = radius - sx; cam.top = radius - sy; cam.bottom = -radius - sy
    cam.near = 0.5; cam.far = back + radius + 60
    cam.updateProjectionMatrix()
  }
}
