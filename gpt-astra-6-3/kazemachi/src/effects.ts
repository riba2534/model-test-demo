import * as T from 'three'
import { sites } from './world.ts'
import { mod } from './motion.ts'

function glow(color: number, opacity: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!,
    gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 64)
  gradient.addColorStop(0, '#fff')
  gradient.addColorStop(0.45, '#ffffff8c')
  gradient.addColorStop(1, '#ffffff00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  return new T.MeshBasicMaterial({
    map: new T.CanvasTexture(canvas),
    transparent: true,
    color,
    opacity,
    depthWrite: false,
  })
}

export function shadow(root: T.Group) {
  const m = new T.Mesh(new T.PlaneGeometry(1.25, 0.9), glow(0x372346, 0.55))
  m.rotation.x = -Math.PI / 2
  root.add(m)
  return m
}
export function makeEffects(root: T.Group) {
  const coin = new T.Group()
  const sphere = new T.SphereGeometry(1, 36, 20)
  for (const [y, r, h, color] of [
    [0, 0.37, 0.094, 0x6f3028],
    [0.072, 0.401, 0.082, 0xffcd75],
    [-0.072, 0.401, 0.082, 0xffcd75],
    [0.102, 0.395, 0.104, 0xe88a31],
    [-0.102, 0.395, 0.104, 0xe88a31],
    [0.137, 0.328, 0.073, 0xae4e1e],
    [-0.137, 0.328, 0.073, 0xae4e1e],
  ]) {
    const pancake = new T.Mesh(sphere, new T.MeshStandardMaterial({ color, roughness: 0.83 }))
    pancake.position.y = y
    pancake.scale.set(r, h, r)
    coin.add(pancake)
  }
  coin.rotation.x = 0.49
  const ring = new T.Mesh(
    new T.TorusGeometry(0.71, 0.021, 6, 48),
    new T.MeshBasicMaterial({ color: 0xffed88 }),
  )
  const shine = new T.Mesh(new T.PlaneGeometry(2.1, 2.1), glow(0xffbd24, 0.42))
  const dust = new T.Mesh(new T.OctahedronGeometry(0.054), new T.MeshBasicMaterial({ color: 0xfffcd6 }))
  const markers = sites.map(({ x, z }) => {
    const marker = new T.Group()
    const sprite = coin.clone(),
      halo = shine.clone(),
      circle = ring.clone()
    const sparks = Array.from({ length: 8 }, () => dust.clone())
    circle.rotation.x = -Math.PI / 2
    circle.position.y = 0.065
    marker.position.set(x, 0, z)
    marker.add(sprite, halo, circle, ...sparks)
    root.add(marker)
    return { marker, sprite, halo, circle, sparks }
  })
  const petals = new T.InstancedMesh(
    new T.CircleGeometry(1, 6),
    new T.MeshBasicMaterial({ side: T.DoubleSide, color: 0xffcade }),
    220,
  )
  petals.frustumCulled = false
  root.add(petals)
  const dummy = new T.Object3D()
  return (t: number, cam: T.Camera, center: T.Vector3, hidden: boolean, seen: Set<number>) => {
    markers.forEach(({ marker, sprite, halo, circle, sparks }, i) => {
      marker.visible = !hidden && !seen.has(i)
      if (!marker.visible) return
      halo.position.y = sprite.position.y = 1.89 + Math.sin(t * 2 + i) * 0.105
      halo.quaternion.copy(cam.quaternion)
      sprite.rotation.y =
        Math.atan2(cam.position.x - marker.position.x, cam.position.z - marker.position.z) +
        Math.sin(t * 1.7) * 0.64
      sprite.rotation.z = 0.19 * Math.sin(t * 1.8)
      circle.scale.setScalar(1 + 0.085 * Math.sin(t * 3))
      sparks.forEach((spark, j) => {
        const a = t + j * 2.4
        spark.position.set(0.58 * Math.sin(a), mod(1.71 * j + t * 0.5, 1.93) + 0.24, 0.58 * Math.cos(a))
        spark.scale.set(0.64, 1.35, 0.64).multiplyScalar(0.55 + 0.45 * Math.sin(3 * t + j * 4))
      })
    })
    for (let j = 0; j < petals.count; j++) {
      dummy.position.set(
        center.x + mod(j * 73.39 + t * 0.78 - center.x, 31) - 15.5 + Math.sin(j + t),
        mod(j * 4.21 - t * 0.64, 10),
        center.z + mod(j * 23.23 - center.z + t * 0.25, 33) - 16.5 + Math.sin(j * 0.7 + t * 0.8),
      )
      dummy.rotation.set(j + t * 2, j * 0.56 + t, 2 * j + t * 2.9)
      dummy.scale.set(0.022, 0.046, 0.027)
      dummy.updateMatrix()
      petals.setMatrixAt(j, dummy.matrix)
    }
    petals.instanceMatrix.needsUpdate = true
  }
}
