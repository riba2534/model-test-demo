import { CatmullRomCurve3, MathUtils, Quaternion, Vector3, type PerspectiveCamera } from 'three'

export interface Shot { pos: Vector3; look: Vector3; fov: number }
/** 镜头脚本：t 为已播放秒数，k 为 0–1 进度 */
export type ShotFn = (t: number, k: number, out: Shot) => void

export interface View {
  kind: 'look' | 'orbit'
  /** orbit 为注视点，look 为站立处 */
  anchor: Vector3
  yaw: number; pitch: number; dist: number; fov: number
  /** orbit 距离范围 */
  min: number; max: number
}

const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10)

/** 镜头：脚本运镜与玩家操控之间平滑切换 */
export class Director {
  readonly camera: PerspectiveCamera
  /** 玩家正在掌控镜头 */
  manual = false
  /** 当前视角 */
  view: View = { kind: 'look', anchor: new Vector3(0, 302, -20), yaw: 0, pitch: -0.18, dist: 0, fov: 45, min: 3, max: 4000 }
  /** 地形高度，镜头不低于其上 1.2 米 */
  floor: (x: number, z: number) => number = () => 0
  /** 手持晃动幅度 */
  shake = 0
  private shot: { fn: ShotFn; t: number; dur: number; done?: () => void } | null = null
  private from: { pos: Vector3; q: Quaternion; fov: number } = { pos: new Vector3(), q: new Quaternion(), fov: 45 }
  private blend = 1
  private blendDur = 1
  private readonly now: Shot = { pos: new Vector3(), look: new Vector3(), fov: 45 }
  private readonly cur: View
  private t = 0
  private readonly tmp = new Vector3()
  private readonly q = new Quaternion()
  /** 跟随目标：返回 false 表示暂无 */
  follow: ((out: Shot) => boolean) | null = null

  constructor(camera: PerspectiveCamera) { this.camera = camera; this.cur = { ...this.view, anchor: this.view.anchor.clone() } }

  private capture(blend: number): void {
    this.from.pos.copy(this.camera.position); this.from.q.copy(this.camera.quaternion); this.from.fov = this.camera.fov
    this.blend = blend > 0 ? 0 : 1; this.blendDur = Math.max(blend, 0.001)
  }

  /** 播放一段脚本运镜，结束后停在末帧 */
  play(fn: ShotFn, dur: number, blend: number): Promise<void> {
    this.capture(blend); this.manual = false; this.follow = null
    this.shot?.done?.()
    return new Promise(done => { this.shot = { fn, t: 0, dur, done } })
  }

  /** 切到某个可操控视角 */
  go(view: View, blend = 1.8): void {
    this.capture(blend)
    this.shot?.done?.(); this.shot = null; this.follow = null
    this.view = { ...view, anchor: view.anchor.clone() }
    Object.assign(this.cur, { ...this.view, anchor: this.view.anchor.clone() })
  }

  /** 从脚本镜头接过控制：以当前画面为起点反推视角 */
  take(): void {
    if (!this.shot && !this.follow) { this.manual = true; return }
    const p = this.camera.position, d = this.camera.getWorldDirection(this.tmp)
    const yaw = Math.atan2(d.x, -d.z), pitch = Math.asin(d.y)
    const onTower = Math.abs(p.x) < 60 && Math.abs(p.z) < 60 && p.y > 290 && p.y < 330
    let v: View
    if (onTower) v = { kind: 'look', anchor: p.clone(), yaw, pitch, dist: 0, fov: this.camera.fov, min: 3, max: 4000 }
    else {
      const dist = d.y < -0.02 ? MathUtils.clamp((p.y - 1.2) / -d.y, 3, 5000) : 60
      v = { kind: 'orbit', anchor: p.clone().addScaledVector(d, dist), yaw, pitch, dist, fov: this.camera.fov, min: 3, max: 5200 }
    }
    this.shot?.done?.(); this.shot = null; this.follow = null
    this.view = v; Object.assign(this.cur, { ...v, anchor: v.anchor.clone() }); this.blend = 1; this.manual = true
  }

  rotate(dx: number, dy: number): void {
    this.take()
    const v = this.view, k = v.kind === 'look' ? this.camera.fov / 45 : 1
    v.yaw += dx * 0.0032 * k * (v.kind === 'look' ? -1 : 1)
    v.pitch = MathUtils.clamp(v.pitch - dy * 0.0026 * k * (v.kind === 'look' ? -1 : 1), v.kind === 'look' ? -1.2 : -1.52, v.kind === 'look' ? 0.9 : 0.35)
  }

  zoom(f: number): void {
    this.take()
    const v = this.view
    if (v.kind === 'look') v.fov = MathUtils.clamp(v.fov * f, 1.6, 62)
    else v.dist = MathUtils.clamp(v.dist * f, v.min, v.max)
  }

  /** 平移，x 右 y 前，以屏幕高度为单位 */
  pan(x: number, y: number): void {
    const v = this.view
    if (v.kind === 'look' && !this.shot) return
    this.take()
    const w = this.view, s = Math.max(w.dist, 6)
    w.anchor.x += (Math.cos(w.yaw) * x + Math.sin(w.yaw) * y) * s
    w.anchor.z += (Math.sin(w.yaw) * x - Math.cos(w.yaw) * y) * s
    w.anchor.x = MathUtils.clamp(w.anchor.x, -4200, 4200); w.anchor.z = MathUtils.clamp(w.anchor.z, -7600, 1200)
    w.anchor.y = this.floor(w.anchor.x, w.anchor.z) + 1.2
  }

  update(dt: number): void {
    this.t += dt
    const o = this.now
    if (this.shot) {
      const s = this.shot
      s.t += dt
      s.fn(s.t, Math.min(1, s.t / s.dur), o)
      if (s.t >= s.dur && s.done) { const d = s.done; s.done = undefined; d() }
    } else if (!(this.follow && this.follow(o))) {
      const a = this.cur, b = this.view, k = 1 - Math.exp(-dt * 9)
      a.kind = b.kind; a.yaw += (b.yaw - a.yaw) * k; a.pitch += (b.pitch - a.pitch) * k; a.dist *= Math.pow(b.dist / Math.max(a.dist, 1e-3), a.kind === 'orbit' ? k : 1) || 1; a.fov += (b.fov - a.fov) * k; a.anchor.lerp(b.anchor, k)
      const c = Math.cos(a.pitch), dir = this.tmp.set(Math.sin(a.yaw) * c, Math.sin(a.pitch), -Math.cos(a.yaw) * c)
      if (a.kind === 'look') { o.pos.copy(a.anchor); o.look.copy(a.anchor).addScaledVector(dir, 100) } else { o.pos.copy(a.anchor).addScaledVector(dir, -a.dist); o.look.copy(a.anchor) }
      o.fov = a.fov
    }
    const cam = this.camera
    const h = this.floor(o.pos.x, o.pos.z) + 0.9
    if (o.pos.y < h) o.pos.y = h
    cam.position.copy(o.pos); cam.up.set(0, 1, 0); cam.lookAt(o.look)
    let fov = o.fov
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDur)
      const k = smooth(this.blend)
      this.q.copy(cam.quaternion)
      // 远距离转场时抬高弧线，避免贴地穿过人群
      const far = this.from.pos.distanceTo(cam.position), arc = Math.min(far * 0.12, 260) * Math.sin(Math.PI * k)
      cam.position.lerpVectors(this.from.pos, cam.position, k); cam.position.y += far > 120 ? arc : 0
      cam.quaternion.slerpQuaternions(this.from.q, this.q, k)
      fov = this.from.fov + (fov - this.from.fov) * k
    }
    if (this.shake > 0) {
      const s = this.shake, t = this.t
      cam.rotateX((Math.sin(t * 13.1) + Math.sin(t * 23.7) * 0.6) * 0.004 * s); cam.rotateY((Math.sin(t * 11.3 + 1) + Math.sin(t * 27.1) * 0.5) * 0.004 * s); cam.rotateZ(Math.sin(t * 9.7) * 0.003 * s)
    }
    cam.fov = fov
    cam.near = MathUtils.clamp((cam.position.y - this.floor(cam.position.x, cam.position.z)) * 0.02, 0.08, 1.5)
    cam.updateProjectionMatrix()
  }
}

/** 两点之间的缓动镜头 */
export function dolly(a: Shot, b: Shot, ease: (k: number) => number = k => k * k * (3 - 2 * k)): ShotFn {
  return (_t, k, o) => { const e = ease(k); o.pos.lerpVectors(a.pos, b.pos, e); o.look.lerpVectors(a.look, b.look, e); o.fov = a.fov + (b.fov - a.fov) * e }
}
export const shot = (px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov = 45): Shot => ({ pos: new Vector3(px, py, pz), look: new Vector3(lx, ly, lz), fov })
type P3 = readonly [number, number, number]
/** 沿曲线飞行：p 为经过的机位，l 为对应的注视点，首尾略有缓动 */
export function fly(p: readonly P3[], l: readonly P3[], fov: number, fov2 = fov): ShotFn {
  const curve = (v: readonly P3[]) => new CatmullRomCurve3(v.map(q => new Vector3(...q)), false, 'centripetal'), a = curve(p), b = curve(l)
  return (_t, k, o) => { const e = k + (k * k * (3 - 2 * k) - k) * 0.45; a.getPoint(e, o.pos); b.getPoint(e, o.look); o.fov = fov + (fov2 - fov) * e }
}
/** 匀速缓飘 */
export const drift = (a: Shot, b: Shot): ShotFn => dolly(a, b, k => k)
