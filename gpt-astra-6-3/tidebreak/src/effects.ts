import {
  BufferGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineSegments,
  Scene,
  Vector3,
  type PerspectiveCamera,
} from 'three'
import type { Event } from './contract.ts'

type Trail = { pos: Vector3; vel: Vector3; age: number; life: number; hit: boolean; beam: boolean }
export class Sparks {
  private trails: Trail[] = []
  private lines: LineSegments
  private vertices: Float32BufferAttribute
  private colors: Float32BufferAttribute
  constructor(scene: Scene) {
    const geo = new BufferGeometry()
    this.vertices = new Float32BufferAttribute(new Float32Array(6 * 192), 3)
    this.colors = new Float32BufferAttribute(new Float32Array(6 * 192), 3)
    geo.setAttribute('position', this.vertices)
    geo.setAttribute('color', this.colors)
    geo.setDrawRange(0, 0)
    this.lines = new LineSegments(
      geo,
      new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.93, depthWrite: false }),
    )
    this.lines.frustumCulled = false
    scene.add(this.lines)
  }
  reset() {
    this.trails.length = 0
  }
  shot(e: Extract<Event, { type: 'shot' }>, cam: PerspectiveCamera, aim: number) {
    const end = new Vector3().copy(e.to)
    const start = new Vector3().copy(e.from)
    if (e.id === 0) {
      start.set(0.14 * (1 - aim), -0.2 + 0.15 * aim, 0.5).unproject(cam)
      start.sub(cam.position).normalize().multiplyScalar(0.78).add(cam.position)
    } else start.y -= 0.23
    if (this.trails.length > 180) this.trails.splice(0, 16)
    if (e.id || aim < 0.85)
      this.trails.push({ pos: start, vel: end.clone().sub(start), age: 0, life: 0.078, hit: false, beam: true })
    if (end.distanceToSquared(start) > 65 * 65) return
    const pos = end.lerp(start, 0.002)
    for (let i = 0; i < 8; i++) {
      const v = new Vector3(Math.random() - 0.5, Math.random() - 0.12, Math.random() - 0.5).multiplyScalar(
        3 + Math.random() * 4,
      )
      this.trails.push({ pos, vel: v, age: 0, life: 0.1 + Math.random() * 0.17, hit: e.hit !== null, beam: false })
    }
  }
  update(dt: number) {
    let n = 0
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i],
        v = t.vel,
        p = t.pos
      if (t.age >= t.life) {
        this.trails.splice(i, 1)
        continue
      }
      const a = t.age / t.life,
        b = t.beam ? Math.min(1, 0.03 + a) : t.age
      const end = t.beam ? Math.min(1, a + 0.82) : t.age + 0.025
      const light = 1 - a
      this.vertices.setXYZ(n, p.x + v.x * b, p.y + v.y * b - (t.beam ? 0 : 7 * b * b), p.z + v.z * b)
      this.vertices.setXYZ(n + 1, p.x + v.x * end, p.y + v.y * end - (t.beam ? 0 : 7 * end * end), p.z + v.z * end)
      this.colors.setXYZ(n, light, (t.hit ? 0.1 : 0.55) * light, 0.05)
      this.colors.setXYZ(n + 1, light * 2, (t.hit ? 0.32 : 1) * light, 0.42)
      n += 2
      t.age += dt
    }
    this.lines.geometry.setDrawRange(0, n)
    this.lines.visible = !!n
    if (n) this.vertices.needsUpdate = this.colors.needsUpdate = true
  }
}
