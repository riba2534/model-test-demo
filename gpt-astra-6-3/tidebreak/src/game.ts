import {
  DirectionalLight,
  Mesh,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Texture,
  WebGLRenderer,
} from 'three'
import type { Sound } from './audio.ts'
import { GEAR, eye, type Arena, type Match, type Models } from './contract.ts'
import type { Input } from './controls.ts'
import { Sparks } from './effects.ts'
import { Hud } from './hud.ts'
import { el } from './icons.ts'
import { createModels } from './models.ts'
import type { Profile } from './profile.ts'
import { createArena } from './scenery.ts'
import { createMatch } from './sim.ts'

export class Game {
  private canvas = el('world') as HTMLCanvasElement
  private renderer: WebGLRenderer
  private camera = new PerspectiveCamera(70, 1, 0.048, 300)
  private scene = new Scene()
  private models: Models
  private arena!: Arena
  private hud = new Hud(el('hud') as HTMLCanvasElement)
  private effects: Sparks
  private input: Input
  private sound: Sound
  private profile: Profile
  private quality = -1
  private last = 0
  private aim = 0
  private clock = 0
  private frameId = 0
  private height = 1.58
  private done: (m: Match, streak: number) => void
  private best = 0
  match!: Match
  constructor(profile: Profile, input: Input, sound: Sound, done: (m: Match, streak: number) => void) {
    this.input = input
    this.sound = sound
    this.profile = profile
    this.done = done
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    })
    this.renderer.autoClear = false
    this.renderer.shadowMap.type = PCFSoftShadowMap
    this.loadArena()
    this.models = createModels(this.scene)
    this.effects = new Sparks(this.scene)
    window.addEventListener('resize', () => this.resize())
  }
  private statics = new Set<Scene['children'][number]>()
  private loadArena() {
    if (this.quality === this.profile.quality) return
    this.quality = this.profile.quality
    for (const obj of this.statics) {
      obj.traverse((node) => {
        if (node instanceof DirectionalLight) node.shadow.dispose()
        if (!(node instanceof Mesh)) return
        node.geometry.dispose()
        const mat = node.material
        mat.map?.dispose()
        if (mat instanceof ShaderMaterial)
          for (const u of Object.values(mat.uniforms)) {
            if (u.value instanceof Texture) u.value.dispose()
          }
        mat.dispose()
      })
      obj.removeFromParent()
    }
    this.statics.clear()
    const moving = new Set(this.scene.children)
    this.renderer.shadowMap.enabled = !!this.quality
    this.arena = createArena(this.scene, !!this.quality)
    for (const obj of this.scene.children) if (!moving.has(obj)) this.statics.add(obj)
  }
  private resize() {
    const w = Math.max(1, innerWidth),
      h = Math.max(1, innerHeight)
    this.renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio,
        this.quality ? 1.55 : 1,
        Math.sqrt((this.quality ? 3100000 : 1280000) / (w * h)),
      ),
    )
    this.renderer.setSize(w, h, false)
    this.camera.aspect = this.models.fpCamera.aspect = w / h
    this.models.fpCamera.fov = 65 + Math.max(0, 1.18 - w / h) * 34
    this.models.fpCamera.updateProjectionMatrix()
    this.hud.resize(w, h)
  }
  start() {
    this.match = createMatch(this.profile.difficulty)
    this.aim = this.best = this.clock = 0
    this.height = 1.58
    this.input.reset()
    this.input.slot = 0
    this.effects.reset()
    this.hud.reset()
    this.resume()
  }
  resume() {
    this.loadArena()
    this.resize()
    this.last = 0
    this.sound.active(true)
    this.input.enter()
    this.frameId = requestAnimationFrame(this.animate)
  }
  stop() {
    cancelAnimationFrame(this.frameId)
    this.sound.active(false)
    this.input.leave()
  }
  private animate = (ts: number) => {
    if (!this.input.active) return
    if (this.last && ts - this.last < 7) {
      this.frameId = requestAnimationFrame(this.animate)
      return
    }
    const dt = this.last ? Math.min(0.12, (ts - this.last) / 1000) : 1 / 60
    this.last = ts
    const m = this.match,
      p = m.player
    const steps = Math.ceil(dt * 60)
    for (let i = 0; i < steps && !m.over; i++) {
      const before = m.reload
      const events = m.step(dt / steps, this.input.poll())
      this.input.consumed()
      this.input.slot = p.slot
      if (before > 0 && !m.reload && p.hp && !events.some((e) => !e.id && e.type === 'switch')) this.sound.ready()
      for (const e of events) {
        this.sound.event(e, p)
        this.hud.event(e, m)
        if (e.type === 'shot') this.effects.shot(e, this.camera, this.aim)
        if (e.id) continue
        if (e.type === 'respawn') {
          this.input.respawn()
          this.height = 1.58
        }
        if (e.type === 'kill') this.best = Math.max(this.best, e.streak)
        if (e.type === 'switch') this.aim = 0
      }
    }
    this.clock += dt
    this.sound.walk(p, dt)
    this.aim += ((this.input.data.aim && p.hp && !m.reload ? 1 : 0) - this.aim) * (1 - Math.exp(-21 * dt))
    this.height = p.hp ? eye(p) - p.y : this.height + (0.65 - this.height) * (1 - Math.exp(-dt * 16))
    const c = this.camera
    const view = 68 + Math.max(0, 1.3 - c.aspect) * 21
    c.fov = view + ([47, 19, 52][p.slot] - view) * this.aim
    c.position.set(p.x, p.y + this.height, p.z)
    c.rotation.set(p.pitch, p.yaw, p.hp ? 0 : -0.14, 'YXZ')
    c.updateProjectionMatrix()
    this.canvas.classList.toggle('out', !p.hp)
    this.arena.update(dt, this.clock)
    this.models.update(m.actors, dt, this.aim, m.reload ? 1 - m.reload / GEAR[p.slot].reload : -1, this.clock)
    this.effects.update(dt)
    this.renderer.clear()
    this.renderer.render(this.scene, c)
    if (p.hp) {
      this.renderer.clearDepth()
      this.renderer.render(this.models.fpScene, this.models.fpCamera)
    }
    this.hud.draw(m, c, dt, this.aim, this.input.board, this.input.touch)
    if (m.over) {
      this.stop()
      this.done(m, this.best)
    } else this.frameId = requestAnimationFrame(this.animate)
  }
}
