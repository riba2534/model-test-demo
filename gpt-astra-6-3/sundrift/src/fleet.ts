import * as T from 'three'
import type { Game } from './game'
import { waterY } from './bay'
import { helmAngle, visibleRange } from './fleetRig'
import { Laminate, digits, segments } from './fleetMesh'
import { sculpt } from './fleetModel'

// A small bank of LED segments rather than a canvas texture. Upload colours
// only when the displayed speed or the charge bar changes.
function instruments(group: T.Group) {
  const panel = new Laminate()
  const led: { start: number; end: number; on: (speed: number, power: number) => number }[] = []
  const cyan = 0x64fff6,
    white = 0xfcffef,
    amber = 0xffab24,
    red = 0xff442a
  function diode(x: number, y: number, w: number, h: number, a: number, on: (typeof led)[number]['on']) {
    const start = panel.count
    panel.box(0x070d1c, [x, y, 0], [w, h, 0.002], 0, 0, a)
    led.push({ start, end: panel.count, on })
  }
  for (let n = 0; n < 3; n++) {
    const base = 10 ** (2 - n)
    segments.forEach(([u, v], i) => {
      diode(
        (n - 1) * 0.053 + 0.036 * u + v * 0.003,
        0.004 + v * 0.039,
        u ? 0.009 : 0.036,
        u ? 0.035 : 0.009,
        0,
        (speed) => {
          const value = Math.floor(speed / base)
          return (n === 2 || value) && digits[value % 10] & (1 << i) ? white : 0
        }
      )
    })
  }
  for (let i = 0; i < 22; i++) {
    const pct = i / 21
    const x = (pct - 0.5) * 0.36
    diode(x, 0.075 - 0.061 * Math.abs(pct * 2 - 1) ** 3, 0.012, 0.013 + 0.012 * pct, -0.256, (speed) =>
      speed >= pct * 131 ? (pct < 0.68 ? cyan : pct < 0.86 ? amber : red) : 0
    )
  }
  for (let i = 0; i < 12; i++)
    diode(0.111 + 0.008 * (i % 3), -0.039 + 0.014 * Math.floor(i / 3), 0.006, 0.011, 0, (_, power) =>
      i < power ? (power < 4 ? red : cyan) : 0
    )
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++)
      panel.box(
        i === 3 ? amber : cyan,
        [s * (0.143 + i * 0.009), -0.045 + i * 0.01, 0],
        [0.017, 0.004, 0.002],
        0,
        0,
        0.62 * s
      )
    for (const y of [-0.083, 0.083]) panel.pod(0x58687c, [0.192 * s, y, 0], [0.006, 0.006, 0.002])
  }
  const material = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const mesh = panel.mesh('Instruments', material)
  mesh.rotation.x = -0.671
  mesh.position.set(0, 1.024, -0.819)
  group.add(mesh)
  const attr = mesh.geometry.getAttribute('color')
  const color = new T.Color()
  let last = -1
  return (v: number, energy: number, night: boolean) => {
    const speed = Math.round(Math.abs(v) * 3.6),
      power = Math.round(12 * energy)
    const id = (speed * 20 + power) * 2 + Number(night)
    if (last === id) return
    last = id
    material.color.setScalar(night ? 0.68 : 1)
    for (const { start, end, on } of led) {
      color.setHex(on(speed, power) || 0x192c3b)
      for (let j = start; j < end; j++) attr.setXYZ(j, color.r, color.g, color.b)
    }
    attr.needsUpdate = true
  }
}

function makeCraft(scene: T.Scene, index: number) {
  const { group, wheel, lens } = sculpt(index)
  const display = index === 0 ? instruments(group) : null
  scene.add(group)
  return { group, wheel, lens, display }
}

export function makeFleet(scene: T.Scene) {
  const pool: ReturnType<typeof makeCraft>[] = []
  return (g: Game, night: boolean) => {
    const sea = g.sea,
      eye = sea.riding ? sea.boat : g.player
    for (let i = 0; i < 4; i++) {
      const b = i === 0 ? sea.boat : sea.rivals[i - 1]
      if (!b || Math.hypot(b.x - eye.x, b.z - eye.z) >= visibleRange) {
        if (pool[i]) pool[i].group.visible = false
        continue
      }
      const { group, wheel, lens, display } = (pool[i] ??= makeCraft(scene, i))
      group.visible = true
      group.position.set(b.x, waterY(b.x, b.z, g.time) + b.lift, b.z)
      group.rotation.set(b.pitch, b.yaw, b.bank, 'YXZ')
      wheel.rotation.y = helmAngle(b)
      lens.color.setScalar(night || b.boost ? 1.6 : 0.81)
      display?.(b.speed, sea.energy, night)
    }
  }
}
