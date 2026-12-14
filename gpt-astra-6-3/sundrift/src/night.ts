import * as T from 'three'
import type { Game } from './game'
import { coastLayout } from './coast'

export function nightLights(scene: T.Scene, sun: T.DirectionalLight, sky: T.HemisphereLight) {
  const glow = new T.Group()
  scene.add(glow)
  const lamps = coastLayout().placements.filter((p) => p.prop === 'lamp')
  const disc = document.createElement('canvas')
  disc.width = disc.height = 128
  const ctx = disc.getContext('2d')!,
    ramp = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  ramp.addColorStop(0, '#fff')
  ramp.addColorStop(0.24, '#ffffffa1')
  ramp.addColorStop(1, '#ffffff00')
  ctx.fillStyle = ramp
  ctx.fillRect(0, 0, 128, 128)
  const lightMap = new T.CanvasTexture(disc)
  const material = new T.MeshBasicMaterial({
    map: lightMap,
    transparent: true,
    color: 0xffb46c,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0.32,
  })
  const pool = new T.InstancedMesh(new T.PlaneGeometry(15, 18), material, lamps.length)
  const pointMat = new T.PointsMaterial({
    size: 3.9,
    map: lightMap,
    color: 0xffd0a0,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const points: T.Vector3[] = []
  const bulbs = new T.InstancedMesh(
    new T.SphereGeometry(1, 8, 6),
    new T.MeshBasicMaterial({ color: 0xfff0d1 }),
    lamps.length
  )
  const dummy = new T.Object3D()
  lamps.forEach((p, i) => {
    const x = p.x - 3.2 * Math.cos(p.yaw),
      z = p.z + 3.2 * Math.sin(p.yaw)
    points.push(new T.Vector3(x, 7.73, z))
    dummy.position.set(x, 0.024, z)
    dummy.rotation.set(-Math.PI / 2, 0, p.yaw)
    dummy.scale.set(1, 1, 1)
    dummy.updateMatrix()
    pool.setMatrixAt(i, dummy.matrix)
    dummy.position.set(x, 7.78, z)
    dummy.rotation.set(0, p.yaw, 0)
    dummy.scale.set(0.57, 0.086, 0.19)
    dummy.updateMatrix()
    bulbs.setMatrixAt(i, dummy.matrix)
  })
  glow.add(new T.Points(new T.BufferGeometry().setFromPoints(points), pointMat), bulbs, pool)
  const front = new T.SpotLight(0xfff2de, 0, 50, 0.49, 0.62, 1.36)
  scene.add(front, front.target)
  const fill = new T.PointLight(0xffbf85, 0, 11, 1.7)
  scene.add(fill)
  const fog = scene.fog as T.FogExp2
  const windows = scene.getObjectByName('Block 0,0') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  let prev: boolean | undefined
  return (night: boolean, g: Game) => {
    if (night !== prev) {
      prev = night
      glow.visible = night
      sky.intensity = night ? 0.7 : 1.54
      sky.color.setHex(night ? 0x788cfc : 0xfffaf4)
      sky.groundColor.setHex(night ? 0xb28fab : 0xc5cbea)
      sun.color.setHex(night ? 0x78bcff : 0xffe3c6)
      sun.intensity = night ? 0.72 : 2.96
      scene.environmentIntensity = night ? 0.26 : 1.13
      fog.color.setHex(night ? 0x492d57 : 0xffd5be)
      fog.density = night ? 0.0021 : 0.00164
      windows.material.userData.night.value = night ? 1 : 0
    }
    const p = g.player
    const x = -Math.sin(p.yaw),
      z = -Math.cos(p.yaw)
    front.position.set(p.x + x * 2.25, 1.08, p.z + z * 2.25)
    front.target.position.set(p.x + x * 16, -2.2, p.z + z * 16)
    front.intensity = g.headlights && g.driver ? (night ? 208 : 23) : 0
    fill.position.set(p.x + 2.2, 4.7, p.z + 1.45)
    fill.intensity = night ? (g.driver ? 9 : 21) : 0
  }
}
