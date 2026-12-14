import * as T from 'three'
import type { Game } from './game'
import type { Station } from './garage'
import { buildStand } from './garageModels'
import { badge, signAtlas, theme } from './garageSigns'

function shadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const c = canvas.getContext('2d')!
  const fade = c.createRadialGradient(48, 48, 0, 48, 48, 48)
  fade.addColorStop(0, '#fff')
  fade.addColorStop(0.52, '#ffffffaa')
  fade.addColorStop(1, '#ffffff00')
  c.fillStyle = fade
  c.fillRect(0, 0, 96, 96)
  return new T.CanvasTexture(canvas)
}

export function stationRenderer(scene: T.Scene, stations: Station[]) {
  const atlas = signAtlas()
  const body = new T.MeshLambertMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide })
  const signs = new T.MeshBasicMaterial({ map: atlas, vertexColors: true, side: T.DoubleSide })
  const shadow = new T.MeshBasicMaterial({
    map: shadowTexture(),
    transparent: true,
    opacity: 0.5,
    color: 0x261714,
    depthWrite: false,
  })
  const plane = new T.PlaneGeometry(1, 1)
  function assets(kind: Station['kind']) {
    return {
      ...buildStand(kind),
      badge: new T.SpriteMaterial({ map: badge(kind), transparent: true, depthWrite: false }),
      pool: new T.MeshBasicMaterial({
        map: shadow.map,
        color: theme[kind],
        opacity: 0.27,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    }
  }
  const styles = { food: assets('food'), fuel: assets('fuel'), garage: assets('garage') }
  const items = stations.map((s) => {
    const group = new T.Group(),
      style = styles[s.kind]
    group.name = s.name
    group.position.set(s.kioskX, 0.12, s.z)
    group.rotation.y = (Math.sign(s.x - s.kioskX) * Math.PI) / 2
    const frame = new T.Mesh(style.body, body)
    frame.castShadow = frame.receiveShadow = true
    const label = new T.Mesh(style.signs, signs)
    const icon = new T.Sprite(style.badge)
    const height = s.kind === 'fuel' ? 4.06 : 3.77
    const base = new T.Mesh(plane, shadow)
    base.rotation.x = -Math.PI / 2
    base.position.y = 0.006
    base.scale.set(s.kind === 'food' ? 3.82 : 5, 2.21, 1)
    // Pools are projected onto the curb or the road, matching the real elevation.
    const pool = new T.Mesh(plane, style.pool)
    pool.rotation.x = -Math.PI / 2
    if (s.kind === 'food') {
      pool.position.set(0, 0.012, 1.37)
      pool.scale.set(5, 3.48, 1)
    } else {
      pool.position.set(0, -0.103, 2.95)
      pool.scale.set(6, 3.5, 1)
    }
    group.add(base, frame, label, icon, pool)
    group.visible = false
    scene.add(group)
    return { group, icon, pool, s, height }
  })
  let lastNight: boolean | undefined
  return (g: Game, night: boolean) => {
    if (lastNight !== night) {
      lastNight = night
      body.emissive.setHex(night ? 0x131b28 : 0x000000)
      signs.color.setScalar(night ? 1.23 : 1)
    }
    const p = g.player
    for (const { group, icon, pool, s, height } of items) {
      const d2 = (s.x - p.x) ** 2 + (s.z - p.z) ** 2
      group.visible = d2 < 168 * 168
      if (!group.visible) continue
      const d = Math.sqrt(d2)
      pool.visible = night && d < 64
      icon.visible = d < 83
      const size = Math.min(1.6, 0.42 + d * 0.017)
      icon.scale.setScalar(size)
      icon.position.set(0, height + size * 0.39 + Math.sin(g.time * 2.3 + s.z) * 0.055, 0)
    }
  }
}
