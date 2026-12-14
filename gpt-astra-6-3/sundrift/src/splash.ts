import * as T from 'three'
import { ground, dist, type Game } from './game'
import { rng, X, Z } from './world'
const colors = [0x0af6e3, 0xff5472, 0xffb700, 0x9293ff]
type Dot = { x: number; y: number; z: number }
type Ball = Dot & { vx: number; vy: number; vz: number; t: number; color: number }
type Burst = Dot & { at: number; color: number }
type Disc = Dot & { color: number; ready: number }
export function discs() {
  const result: Disc[] = []
  for (const x of X)
    for (const z of Z.slice(0, -1)) {
      for (const offset of [22, 49, 79]) {
        const i = result.length
        result.push({
          x: x + (offset === 49 ? 7.48 : offset === 22 ? -6 : 6.3),
          z: z + offset,
          y: offset === 49 ? 1.65 : 2.25 + (i % 3) * 0.41,
          color: colors[i % 4],
          ready: 0,
        })
      }
    }
  return result
}
export class Splash {
  discs = discs()
  balls: Ball[] = []
  bursts: Burst[] = []
  last = -10
  total = 0
  streak = 0
  scored = -10
  launch(g: Game, dir: Dot) {
    if (g.driver || !g.paintMode || g.fight.hp <= 0 || g.time - this.last < 0.38) return
    this.last = g.time
    g.toss = 1
    const h = g.fight.hero,
      p = g.walker
    const speed = 32
    this.balls.push({
      x: p.x + dir.x * 0.32,
      y: ground(p.x, p.z) + 1.61 + (h.lift ?? 0) - 0.55 * (h.crouch ?? 0) + dir.y * 0.32,
      z: p.z + dir.z * 0.32,
      vx: dir.x * speed,
      vy: dir.y * speed + 1.79,
      vz: dir.z * speed,
      t: 0,
      color: colors[this.total++ % 4],
    })
    g.onEvent('swing')
  }
  private step(g: Game, b: Ball, dt: number) {
    b.t += dt
    b.x += b.vx * dt
    b.z += b.vz * dt
    b.vy -= 8.6 * dt
    b.y += b.vy * dt
    if (b.y < ground(b.x, b.z) + 0.06 || b.t > 2.2 || g.grid.resolve(b, 0.075)) return true
    if (b.y < 4) {
      for (const disc of this.discs) {
        if (disc.ready > g.time || Math.abs(disc.x - b.x) > 0.76 || Math.abs(disc.z - b.z) > 0.76) continue
        if (Math.hypot(disc.x - b.x, disc.y - b.y, disc.z - b.z) < 0.76) {
          disc.ready = g.time + 45
          this.streak = g.time - this.scored < 7 ? this.streak + 1 : 1
          this.scored = g.time
          const reward = 150 + 50 * Math.min(5, this.streak - 1)
          g.data.cash += reward
          g.save()
          g.onEvent('coin')
          g.say('彩球挑战  ·  ' + this.streak + ' 连中   +$' + reward, 1.5)
          return true
        }
      }
    }
    if (b.y < 1.95) {
      for (const c of g.cars) {
        if (Math.abs(c.x - b.x) > 2.6 || Math.abs(c.z - b.z) > 2.6 || b.y > (c.type === 'suv' ? 1.82 : 1.32))
          continue
        const x = b.x - c.x,
          z = b.z - c.z,
          cs = Math.cos(c.yaw),
          sn = Math.sin(c.yaw)
        if (Math.abs(x * cs - z * sn) < 1 && Math.abs(x * sn + z * cs) < 2.33) return true
      }
      for (const p of g.fight.crowd) {
        if (Math.abs(p.x - b.x) < 0.35 && dist(p, b) < 0.35 && p.hp > 0 && b.y < ground(p.x, p.z) + 1.81) {
          g.fight.startle(p)
          return true
        }
      }
    }
    return false
  }
  tick(g: Game, dt: number) {
    g.toss = Math.max(0, g.toss - dt / 0.37)
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i]
      if (!this.step(g, b, dt)) continue
      this.bursts.push({ x: b.x, y: b.y, z: b.z, color: b.color, at: g.time })
      this.balls.splice(i, 1)
      g.onEvent('splash')
    }
    while (this.bursts.length && g.time - this.bursts[0].at > 1.8) this.bursts.shift()
  }
}
export function makeSplash(scene: T.Scene) {
  const targets = new T.InstancedMesh(new T.TorusGeometry(0.585, 0.076, 8, 40), new T.MeshBasicMaterial(), 64)
  const centers = new T.InstancedMesh(new T.OctahedronGeometry(0.29), new T.MeshBasicMaterial(), 64)
  const beads = new T.InstancedMesh(
    new T.SphereGeometry(1, 9, 6),
    new T.MeshStandardMaterial({ roughness: 0.38 }),
    600
  )
  const meshes = [targets, centers, beads]
  for (const mesh of meshes) mesh.frustumCulled = false
  scene.add(...meshes)
  const marker = new T.Object3D(),
    c = new T.Color()
  function add(mesh: T.InstancedMesh, color: number) {
    if (mesh.count >= mesh.instanceMatrix.count) return
    marker.updateMatrix()
    mesh.setMatrixAt(mesh.count, marker.matrix)
    mesh.setColorAt(mesh.count++, c.setHex(color))
  }
  const random = rng(4096)
  const drops = Array.from({ length: 30 }, () =>
    new T.Vector3(random() - 0.5, random() - 0.3, random() - 0.5).normalize().multiplyScalar(1 + random() * 4)
  )
  return (g: Game, cam: T.Camera) => {
    const s = g.splash
    for (const mesh of meshes) mesh.count = 0
    marker.scale.setScalar(1)
    if (g.paintMode)
      for (const disc of s.discs) {
        if (disc.ready > g.time || dist(g.player, disc) > 87) continue
        marker.position.copy(disc)
        marker.quaternion.copy(cam.quaternion)
        add(targets, disc.color)
        marker.rotation.set(0.23, g.time * 1.5, 0.46)
        add(centers, disc.color)
      }
    marker.rotation.set(0, 0, 0)
    for (const b of s.balls) {
      for (let i = 0; i < 7; i++) {
        marker.position.set(b.x - b.vx * 0.006 * i, b.y - b.vy * 0.006 * i, b.z - b.vz * 0.006 * i)
        marker.scale.setScalar(0.086 - i * 0.011)
        add(beads, i === 1 ? 0xffffff : b.color)
      }
    }
    for (const b of s.bursts) {
      const t = g.time - b.at
      for (const d of drops) {
        const x = b.x + d.x * t,
          z = b.z + d.z * t
        const height = ground(x, z) + 0.025
        const y = b.y + d.y * t - 7.9 * t * t
        if (y < height) {
          const settled = (d.y + Math.sqrt(Math.max(0, d.y * d.y + 31.6 * (b.y - height)))) / 15.8
          const sx = b.x + d.x * settled,
            sz = b.z + d.z * settled
          marker.position.set(sx, ground(sx, sz) + 0.018, sz)
          marker.scale.set(0.087, 0.019, 0.13).multiplyScalar(Math.min(1, 1.8 - t))
        } else {
          marker.position.set(x, y, z)
          marker.scale.setScalar(0.045)
        }
        add(beads, b.color)
      }
    }
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}
