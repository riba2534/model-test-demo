import {
  BufferGeometry,
  BufferAttribute,
  MeshBasicMaterial,
  Mesh,
  DoubleSide,
  Vector3,
  Scene,
  CanvasTexture,
  Sprite,
  SpriteMaterial,
  Group,
} from 'three'
import type { Driver } from './types'

// Keep the most recent skid segments in a ring. A single draw call covers both tyres.
export function tyreTrails(scene: Scene) {
  const capacity = 280
  const points = new Float32Array(capacity * 18)
  const geometry = new BufferGeometry()
  const attr = new BufferAttribute(points, 3)
  geometry.setAttribute('position', attr)
  const rubber = new Mesh(
    geometry,
    new MeshBasicMaterial({
      transparent: true,
      opacity: 0.5,
      color: 0x111325,
      side: DoubleSide,
      depthWrite: false,
    }),
  )
  rubber.frustumCulled = false
  rubber.renderOrder = 1
  scene.add(rubber)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const c = canvas.getContext('2d')!
  const gradient = c.createRadialGradient(32, 32, 3, 32, 32, 32)
  gradient.addColorStop(0, '#effaff')
  gradient.addColorStop(0.44, '#def3ffc0')
  gradient.addColorStop(1, '#cef5ff00')
  c.fillStyle = gradient
  c.fillRect(0, 0, 64, 64)
  const cloud = new CanvasTexture(canvas)
  const particles = Array.from({ length: 30 }, () => {
    const sprite = new Sprite(new SpriteMaterial({ map: cloud, depthWrite: false, transparent: true }))
    sprite.visible = false
    scene.add(sprite)
    return { sprite, life: 0 }
  })
  let head = 0,
    smoke = 0
  const last = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
  let active = false
  return (root: Group, d: Driver, dt: number) => {
    const sliding = Math.abs(d.drift) > 0.35
    for (const p of particles) {
      if (p.life <= 0) continue
      p.life -= dt
      p.sprite.visible = p.life > 0
      p.sprite.scale.setScalar(2.4 - 3 * p.life)
      p.sprite.material.opacity = Math.max(0, p.life * 0.82)
      p.sprite.position.y += dt * 1.4
    }
    if (!sliding) {
      active = false
      return
    }
    root.updateMatrixWorld()
    for (let i = 0; i < 2; i++) {
      const w = (i ? 1 : -1) * 0.927
      const a = new Vector3(w - 0.12, 0.049, 1.41).applyMatrix4(root.matrixWorld)
      const b = new Vector3(w + 0.12, 0.049, 1.41).applyMatrix4(root.matrixWorld)
      const prevA = last[i * 2],
        prevB = last[i * 2 + 1]
      if (active && a.distanceToSquared(prevA) < 100) {
        const base = (head++ % capacity) * 18
        ;[prevA, prevB, a, prevB, b, a].forEach((v, j) => v.toArray(points, base + 3 * j))
        attr.needsUpdate = true
      }
      prevA.copy(a)
      prevB.copy(b)
      const p = particles[smoke++ % particles.length]
      p.life = 0.43
      p.sprite.position.copy(a)
      p.sprite.position.x += Math.random() * 0.34 - 0.17
    }
    active = true
  }
}
