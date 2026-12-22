import * as THREE from 'three'
import { PAINTS } from '../game/cars.ts'
import { damp, lerp } from '../game/math.ts'
import { newFrame, type Track } from '../game/track.ts'
import type { Vehicle } from '../game/vehicle.ts'
import { carMaterial, type CarAssets } from './carmodel.ts'
import { SHAPES } from './carshape.ts'
import { LAMP_GAP } from './city.ts'
import { LAYER, material } from './shared.ts'

export const LEVEL_COLORS = ['#ffffff', '#38e1ff', '#ff3fa4', '#ffc93a'].map((c) => new THREE.Color(c))

const flameGeo = new THREE.CylinderGeometry(0.012, 0.075, 1, 18, 10, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5)

/** 喷口外的光斑：一张始终朝向镜头的圆片 */
const flareGeo = new THREE.PlaneGeometry(1, 1)
flareGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2)

/** 一台车的显示：车身、四轮、尾焰与姿态 */
export class CarView {
  readonly group = new THREE.Group()
  /** 车身单独一层，侧倾俯仰不带动车轮 */
  private readonly chassis = new THREE.Group()
  private readonly wheels: { hub: THREE.Group; spin: THREE.Mesh; front: boolean }[] = []
  private readonly mat: THREE.ShaderMaterial
  private readonly flames: THREE.Mesh[] = []
  private readonly flameMat: THREE.ShaderMaterial
  /** 外焰与光斑，和内焰共用 uniform */
  private readonly plumeMat: THREE.ShaderMaterial
  private readonly flareMat: THREE.ShaderMaterial
  private readonly lod: THREE.Mesh[]
  readonly glow = new THREE.Color()
  readonly shapeIndex: number
  private roll = 0
  private pitch = 0
  private heave = 0
  private lastSpeed = 0
  private angle = 0
  private up = new THREE.Vector3(0, 1, 0)
  private readonly f = newFrame()
  /** 尾灯在世界中的位置，供光轨取用 */
  readonly tails = [new THREE.Vector3(), new THREE.Vector3()]
  /** 后轮接地点，供地面光痕取用 */
  readonly contacts = [new THREE.Vector3(), new THREE.Vector3()]

  constructor(assets: CarAssets[], spec: number, paint: number, ghost = false) {
    const a = assets[spec], c = SHAPES[spec]
    this.shapeIndex = spec
    this.mat = carMaterial(a, ghost)
    if (ghost) this.mat.uniforms.uAlpha.value = 0.34
    this.setPaint(paint)
    const layer = ghost ? LAYER.fx : LAYER.car
    const mesh = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, this.mat); m.layers.set(layer); return m }
    this.lod = a.body.map(mesh)
    this.lod[1].visible = false
    this.chassis.add(...this.lod, mesh(a.extra))
    this.group.add(this.chassis)
    for (const [z, front] of [[c.front, true], [c.rear, false]] as const) for (const s of [-1, 1]) {
      const hub = new THREE.Group()
      hub.position.set(s * c.trackW, c.wheelR, z)
      const turn = new THREE.Group()
      if (s < 0) turn.rotation.y = Math.PI
      const spin = mesh(a.wheel)
      turn.add(spin); hub.add(turn); this.group.add(hub)
      this.wheels.push({ hub, spin, front })
    }
    this.flameMat = material({
      additive: true, side: THREE.DoubleSide, uniforms: { uPower: { value: 0 }, uTint: { value: new THREE.Color() } },
      vertex: `varying vec3 vP; varying vec3 vN2, vV2; uniform float uPower; void main() { vP = position; vec3 p = position; p.xy *= 1.0 + sin(p.z * 26.0 + uTime * 90.0) * .1 * -p.z; p.z *= uPower * (1.0 + .12 * sin(uTime * 77.0)); vec4 m = modelViewMatrix * vec4(p, 1.0); vN2 = normalMatrix * normal; vV2 = -m.xyz; gl_Position = projectionMatrix * m; }`,
      fragment: `varying vec3 vP, vN2, vV2; uniform float uPower; uniform vec3 uTint; void main() { float t = -vP.z; float rim = abs(dot(normalize(vN2), normalize(vV2))); float core = pow(rim, 1.6); float dia = .7 + .3 * sin(t * 30.0 - uTime * 60.0); vec3 c = mix(vec3(1.0), uTint, smoothstep(0.0, .35, t)) * (1.0 - t) * (1.0 - t) * core * dia * 7.0; gl_FragColor = vec4(c * smoothstep(.02, .2, uPower), 1.0); }`,
    })
    this.plumeMat = material({
      additive: true, side: THREE.DoubleSide, uniforms: this.flameMat.uniforms,
      vertex: `varying vec3 vP, vN2, vV2; uniform float uPower; void main() { vP = position; vec3 p = position; float t = -p.z; p.xy *= 1.5 + t * 3.4 + .35 * sin(t * 9.0 - uTime * 50.0 + p.x * 60.0) * t; p.z *= uPower * 1.75; vec4 m = modelViewMatrix * vec4(p, 1.0); vN2 = normalMatrix * vec3(normal.xy, 0.0); vV2 = -m.xyz; gl_Position = projectionMatrix * m; }`,
      fragment: `varying vec3 vP, vN2, vV2; uniform float uPower; uniform vec3 uTint; void main() { float t = -vP.z, r = abs(dot(normalize(vN2), normalize(vV2))); float n = texture2D(uNoise, vec2(atan(vP.x, vP.y) * .16, t * .7 - uTime * 2.6)).r; gl_FragColor = vec4(uTint * pow(r, 2.2) * pow(sat(1.0 - t), 1.6) * smoothstep(.0, .12, t) * smoothstep(.25, .75, n) * 1.5 * smoothstep(.1, .6, uPower), 1.0); }`,
    })
    this.flareMat = material({
      additive: true, uniforms: this.flameMat.uniforms,
      vertex: `varying vec2 vQ; uniform float uPower; void main() { vQ = position.xy * 2.0; vec4 m = modelViewMatrix * vec4(0.0, 0.0, -.06, 1.0); m.xy += position.xy * (.45 + uPower * .75); m.z += .12; gl_Position = projectionMatrix * m; }`,
      fragment: `varying vec2 vQ; uniform float uPower; uniform vec3 uTint; void main() { float r = length(vQ), g = pow(sat(1.0 - r), 3.0), s = sat(1.0 - abs(vQ.y) * 26.0) * pow(sat(1.0 - abs(vQ.x)), 3.0); gl_FragColor = vec4((uTint * g * 1.5 + mix(uTint, vec3(1.0), .6) * (pow(g, 4.0) * 3.0 + s * .8)) * uPower * (.85 + .15 * sin(uTime * 63.0)), 1.0); }`,
    })
    const tail = c.side.reduce((m, p) => Math.min(m, p[0]), 9)
    for (const [x, y] of c.exhaust) for (const s of x ? [-1, 1] : [1]) {
      for (const [g, mt] of [[flameGeo, this.flameMat], [flameGeo, this.plumeMat], [flareGeo, this.flareMat]] as const) {
        const m = new THREE.Mesh(g, mt)
        m.position.set(x * s, y, tail + 0.05)
        m.layers.set(LAYER.fx)
        m.visible = false
        m.renderOrder = 11
        this.chassis.add(m)
        this.flames.push(m)
      }
    }
  }

  setPaint(paint: number) {
    const p = PAINTS[paint], u = this.mat.uniforms
    u.uBase.value.set(p.base); u.uFlake.value.set(p.flake); u.uGlow.value.set(p.glow)
    this.glow.set(p.glow)
  }

  /** 告诉车漆自己在路上的位置，用来算路灯倒影 */
  lane(track: Track, s: number, t: number, lit: number) {
    const f = track.frame(s, this.f), h = Math.hypot(f.tx, f.tz), u = this.mat.uniforms
    u.uLane.value.set(s, t, f.half, lit)
    u.uTan.value.set(f.tx / h, f.tz / h, track.length / Math.round(track.length / LAMP_GAP))
  }

  /** 静态摆放（菜单展示） */
  pose(x: number, y: number, z: number, yaw: number) {
    this.group.position.set(x, y, z)
    this.group.rotation.set(0, yaw, 0)
  }

  sync(v: Vehicle, dt: number, camera: THREE.Vector3) {
    const f = v.track.frame(v.s, this.f)
    const target = v.airborne ? this.up.clone().lerp(new THREE.Vector3(0, 1, 0), 0.02) : new THREE.Vector3(f.ux, f.uy, f.uz)
    this.up.lerp(target, damp(12, dt)).normalize()
    const fwd = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw))
    const right = new THREE.Vector3().crossVectors(this.up, fwd).normalize()
    fwd.crossVectors(right, this.up)
    this.group.matrixAutoUpdate = true
    this.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, this.up, fwd))
    this.group.position.set(v.x, v.y, v.z)

    const accel = dt > 0 ? (v.speed - this.lastSpeed) / dt : 0
    this.lastSpeed = v.speed
    const lean = v.yawRate * Math.min(1, v.speed / 40)
    this.roll = lerp(this.roll, lean * 0.05 + (v.drifting ? v.driftDir * 0.035 : 0), damp(7, dt))
    this.pitch = lerp(this.pitch, Math.max(-0.035, Math.min(0.03, -accel * 0.0011)) + (v.airborne ? -v.vy * 0.004 : 0), damp(6, dt))
    this.heave = lerp(this.heave, 0, damp(9, dt))
    this.chassis.rotation.set(this.pitch, 0, this.roll)
    this.chassis.position.y = this.heave + Math.sin(performance.now() * 0.05) * 0.0016 * Math.min(1, v.speed / 30)

    this.angle = (this.angle + (v.speed * dt) / SHAPES[this.shapeIndex].wheelR) % (Math.PI * 2)
    for (const w of this.wheels) {
      const flip = w.hub.position.x < 0 ? -1 : 1
      w.spin.rotation.x = this.angle * flip
      if (w.front) w.hub.rotation.y = -v.steerVis * 0.36 - (v.drifting ? v.slip * 0.75 : 0)
      w.hub.position.y = SHAPES[this.shapeIndex].wheelR - (v.airborne ? 0.07 : 0)
    }

    const u = this.mat.uniforms
    u.uBrake.value = v.braking ? 1 : 0
    const boost = v.boostTime > 0 ? Math.min(1.4, v.boostPower) : 0
    u.uBoost.value = lerp(u.uBoost.value, boost, damp(10, dt))
    u.uCharge.value = lerp(u.uCharge.value, v.level > 0 ? 1 : 0, damp(14, dt))
    if (v.level > 0) u.uChargeColor.value.copy(LEVEL_COLORS[v.level])
    const p = lerp(this.flameMat.uniforms.uPower.value, boost > 0 ? 0.55 + boost * 0.95 : 0, damp(boost > 0 ? 18 : 9, dt))
    this.flameMat.uniforms.uPower.value = p
    this.flameMat.uniforms.uTint.value.copy(this.glow)
    for (const m of this.flames) m.visible = p > 0.03
    const far = this.group.position.distanceToSquared(camera) > 22 * 22
    this.lane(v.track, v.s, v.t, v.track.inTunnel(v.s) ? 0 : 1)
    this.lod[0].visible = !far
    this.lod[1].visible = far
    u.uWet.value = far ? 0 : 1
    const c = SHAPES[this.shapeIndex]
    this.group.updateMatrixWorld()
    const tz = c.side.reduce((m, q) => Math.min(m, q[0]), 9)
    this.tails[0].set(-0.72, 0.72, tz).applyMatrix4(this.group.matrixWorld)
    this.tails[1].set(0.72, 0.72, tz).applyMatrix4(this.group.matrixWorld)
    for (const i of [0, 1]) this.contacts[i].set((i ? 1 : -1) * c.trackW, 0.035, c.rear).applyMatrix4(this.group.matrixWorld)
  }

  /** 菜单里原地待机：轻微怠速抖动 */
  idle(dt: number) {
    this.chassis.position.y = Math.sin(performance.now() * 0.045) * 0.0012
    this.mat.uniforms.uBrake.value = lerp(this.mat.uniforms.uBrake.value, 0.12, damp(3, dt))
  }

  /** 预编译时强制显示尾焰 */
  warm(on: boolean) { for (const f of this.flames) f.visible = on }

  land(force: number) { this.heave = -Math.min(0.09, force * 0.008) }

  dispose() { for (const m of [this.mat, this.flameMat, this.plumeMat, this.flareMat]) m.dispose() }
}
