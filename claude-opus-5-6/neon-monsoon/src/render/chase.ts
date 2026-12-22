import * as THREE from 'three'
import { clamp, damp, lerp, wrapAngle } from '../game/math.ts'
import { newFrame } from '../game/track.ts'
import { CARS } from '../game/cars.ts'
import type { Vehicle } from '../game/vehicle.ts'
import { SHAPES } from './carshape.ts'

export type View = 'far' | 'near' | 'hood'
export const VIEWS: View[] = ['far', 'near', 'hood']

/** 车头视角的机位高度：各车座舱高矮不同，取机位处车身表面再抬高一点 */
const HOOD_Z = 0.35
const HOOD_Y = SHAPES.map(({ cabinSide: c }) => {
  const k = c.findIndex((p, i) => i > 0 && p[0] <= HOOD_Z), [z0, y0] = c[k - 1], [z1, y1] = c[k]
  return lerp(y0, y1, (HOOD_Z - z0) / (z1 - z0)) + 0.16
})

/** 追尾镜头：朝向介于车头与行进方向之间，漂移时能看到车侧 */
export class Chase {
  readonly camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.25, 2600)
  readonly velocity = new THREE.Vector3()
  view: View = 'far'
  shake = 0
  allowShake = true
  private yaw = 0
  private y = 0
  private back = 0
  private fov = 66
  private roll = 0
  private kick = 0
  private readonly f = newFrame()
  private readonly look = new THREE.Vector3()

  snap(v: Vehicle) { this.yaw = v.course; this.y = v.y; this.back = 0; this.kick = 0; this.shake = 0; this.follow(v, 1, 0, false) }
  bump(a: number) { this.shake = Math.min(1, this.shake + a) }
  punch() { this.kick = 1 }

  follow(v: Vehicle, dt: number, time: number, rear: boolean) {
    const cam = this.camera
    const hood = this.view === 'hood'
    const speed = clamp(v.speed / 62, 0, 1.5)
    const want = v.course + wrapAngle(v.yaw - v.course) * (hood ? 1 : 0.3)
    this.yaw += wrapAngle(want - this.yaw) * damp(hood ? 16 : v.drifting ? 5.5 : 8.5, dt)
    this.y = lerp(this.y, v.y, damp(v.airborne ? 6 : 16, dt))
    const boost = v.boostTime > 0 ? 1 : 0
    this.back = lerp(this.back, boost * 0.95 + speed * 0.35, damp(4, dt))
    this.kick *= Math.exp(-dt * 4)
    this.shake *= Math.exp(-dt * 5.5)
    const dist = (this.view === 'near' ? 4.5 : 5.9) + this.back
    const height = this.view === 'near' ? 1.65 : 2.15
    const yaw = rear ? this.yaw + Math.PI : this.yaw
    const sx = Math.sin(yaw), cz = Math.cos(yaw)
    const f = v.track.frame(v.s, this.f)
    const slope = (f.ty / Math.hypot(f.tx, f.tz)) * (rear ? -1 : 1)
    if (hood) {
      cam.position.set(v.x + sx * HOOD_Z, this.y + HOOD_Y[CARS.indexOf(v.spec)], v.z + cz * HOOD_Z)
      this.look.set(v.x + sx * 14, this.y + 0.75 + slope * 13, v.z + cz * 14)
    } else {
      cam.position.set(v.x - sx * dist, this.y + height - slope * dist * 0.75, v.z - cz * dist)
      this.look.set(v.x + sx * 7, this.y + 1.0 + slope * 7, v.z + cz * 7)
    }
    if (this.allowShake) {
      const a = this.shake * 0.22 + (boost ? 0.011 : 0) + Math.max(0, speed - 0.75) * 0.009
      cam.position.x += Math.sin(time * 71) * a; cam.position.y += Math.sin(time * 83 + 1) * a * 0.8; cam.position.z += Math.sin(time * 67 + 2) * a
    }
    this.roll = lerp(this.roll, -v.yawRate * 0.028 * Math.min(1, speed), damp(5, dt))
    cam.up.set(Math.sin(this.roll) * Math.cos(yaw), Math.cos(this.roll), -Math.sin(this.roll) * Math.sin(yaw))
    cam.lookAt(this.look)
    this.fov = lerp(this.fov, (hood ? 72 : 62) + speed * 9 + boost * 9 + this.kick * 5, damp(6, dt))
    // 竖屏时放宽视野，保证能看到弯道两侧
    const portrait = cam.aspect < 1 ? 16 * (1 - cam.aspect) : 0
    if (Math.abs(cam.fov - this.fov - portrait) > 0.01) { cam.fov = this.fov + portrait; cam.updateProjectionMatrix() }
    this.velocity.set(Math.sin(v.course) * v.speed, v.vy, Math.cos(v.course) * v.speed)
    cam.updateMatrixWorld()
  }

  /** 发车运镜：k 从 0 到 1，由车头斜前方贴地绕到车尾，末端与追尾机位重合。在 follow 之后调用 */
  sweep(v: Vehicle, k: number) {
    const e = k * k * (3 - 2 * k), cam = this.camera, end = cam.position.clone(), look = this.look.clone(), fov = cam.fov
    const az = v.yaw + lerp(0.75, Math.PI, e), d = lerp(5.2, Math.hypot(end.x - v.x, end.z - v.z), e)
    const swing = new THREE.Vector3(v.x + Math.sin(az) * d, v.y + lerp(0.55, end.y - v.y, e), v.z + Math.cos(az) * d)
    const blend = e ** 4
    cam.position.copy(swing.lerp(end, blend))
    cam.up.set(0, 1, 0)
    cam.lookAt(new THREE.Vector3(v.x, v.y + 0.6, v.z).lerp(look, blend))
    cam.fov = lerp(44, fov, e)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }

  /** 环绕展示：菜单与完赛 */
  orbit(x: number, y: number, z: number, az: number, el: number, dist: number, shiftX: number, fov: number, dt: number) {
    const cam = this.camera
    cam.up.set(0, 1, 0)
    cam.position.set(x + Math.sin(az) * Math.cos(el) * dist, y + 0.55 + Math.sin(el) * dist, z + Math.cos(az) * Math.cos(el) * dist)
    // 横向平移画面，给两侧面板留位置
    this.look.set(x - Math.cos(az) * shiftX, y + 0.62, z + Math.sin(az) * shiftX)
    cam.lookAt(this.look)
    this.fov = lerp(this.fov, fov, damp(5, dt))
    cam.fov = this.fov
    cam.updateProjectionMatrix()
    this.velocity.set(0, 0, 0)
    cam.updateMatrixWorld()
  }
}
