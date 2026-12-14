import { CanvasTexture, DoubleSide, Mesh, MeshLambertMaterial, SRGBColorSpace } from 'three'
import { BLOCK, ROAD, X, Z, rng } from './world'
import { Shapes } from './coastShapes'

// Hardware is flush with the pavement. One cutout atlas keeps the recessed
// slots, cast lettering and bolt detail independent of asphalt texel density.
function castingAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')!
  const r = rng(36201)
  const tau = Math.PI * 2
  function plate(x: number, y: number, w: number, h: number, radius: number, color: string) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, radius)
    c.fill()
  }
  function disc(radius: number, color: string) {
    c.fillStyle = color
    c.beginPath()
    c.arc(0, 0, radius, 0, tau)
    c.fill()
  }
  function rim(radius: number, width: number, color: string) {
    c.beginPath()
    c.arc(0, 0, radius, 0, tau)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  function bolts(radius: number, count: number) {
    c.save()
    for (let i = 0; i < count; i++) {
      c.rotate(tau / count)
      c.translate(0, -radius)
      disc(7, '#312d29')
      disc(4.6, '#9a9482')
      c.fillStyle = '#2b2626'
      c.fillRect(-3, -0.9, 6, 1.8)
      c.translate(0, radius)
    }
    c.restore()
  }
  function patina() {
    c.save()
    c.globalCompositeOperation = 'source-atop'
    for (let i = 0; i < 7200; i++) {
      c.fillStyle = i % 3 ? '#1b17163b' : '#f7d2a742'
      c.fillRect(r() * 504 - 252, r() * 504 - 252, 0.6 + r() * 3, 0.6 + r() * 5)
    }
    for (let i = 0; i < 180; i++) {
      c.fillStyle = '#bc714424'
      c.beginPath()
      c.ellipse(r() * 474 - 237, r() * 474 - 237, r() * 18, r() * 9, r() * tau, 0, tau)
      c.fill()
    }
    c.restore()
  }
  // Circular cast-iron manhole with raised chequering and a compass emblem.
  c.save()
  c.translate(256, 256)
  disc(249, '#211f20')
  disc(241, '#857b70')
  disc(236, '#423b35')
  rim(225, 3, '#92826d')
  disc(220, '#19181b')
  disc(214, '#555150')
  bolts(203, 8)
  rim(193, 3, '#2e2728')
  c.save()
  c.rotate(Math.PI / 4)
  for (let i = -11; i <= 11; i++)
    for (let j = -11; j <= 11; j++) {
      const x = i * 16,
        y = j * 16,
        d = Math.hypot(x, y)
      if (d < 99 || d > 180) continue
      c.save()
      c.translate(x, y)
      if ((i + j) % 2) c.rotate(Math.PI / 2)
      plate(-4, -7, 9, 17, 3, '#302a28')
      plate(-4, -7, 8, 14, 3, '#857e70')
      c.restore()
    }
  c.restore()
  disc(92, '#302a27')
  disc(86, '#5f5950')
  rim(81, 2, '#c1ac8d')
  c.fillStyle = '#dfc395'
  c.textAlign = 'center'
  c.font = 'bold 21px sans-serif'
  c.fillText('SUNSET', 0, -32)
  c.font = 'bold 17px sans-serif'
  c.fillText('WATER', 0, 49)
  for (let i = 0; i < 3; i++) {
    c.strokeStyle = '#d0b48d'
    c.lineWidth = 4
    c.beginPath()
    for (let x = -63; x <= 63; x++) c.lineTo(x, Math.sin(x * 0.105) * 5 + (i - 1) * 13)
    c.stroke()
  }
  patina()
  c.restore()

  // Storm drain frame, deep slots and the bright worn edge of each bar.
  c.save()
  c.translate(768, 256)
  plate(-249, -249, 498, 498, 15, '#181a1c')
  plate(-242, -245, 484, 490, 12, '#6a6054')
  plate(-228, -238, 456, 476, 9, '#292522')
  plate(-219, -234, 438, 468, 8, '#665e54')
  for (let j = 0; j < 16; j++)
    for (const x of [-196, 14]) {
      const y = -219 + j * 28
      plate(x, y + 2, 181, 18, 8, '#a7987a')
      plate(x, y, 181, 18, 8, '#141414')
      plate(x + 7, y + 2, 167, 4, 3, '#393333')
    }
  for (const y of [-227, 0, 219]) plate(-5, y, 10, 6, 3, '#beac89')
  patina()
  c.restore()

  // Radiating grate around sidewalk tree pits. Sand-grown palms use no grate.
  c.save()
  c.translate(256, 768)
  disc(248, '#332d29')
  disc(241, '#7a7061')
  disc(236, '#272423')
  for (let i = 0; i < 88; i++) {
    c.rotate(tau / 88)
    c.fillStyle = '#615d53'
    c.fillRect(-3, 109, 6, 125)
    c.fillStyle = '#928976'
    c.fillRect(-3, 109, 1.35, 125)
  }
  for (const a of [111, 154, 196, 231]) {
    rim(a, 8, '#6c6658')
    rim(a - 3, 1.8, '#b0a189')
  }
  bolts(218, 8)
  c.globalCompositeOperation = 'destination-out'
  disc(106, 'black')
  c.globalCompositeOperation = 'source-over'
  patina()
  c.restore()

  // Recessed access hatch with twin hinges, runners and bolt seats.
  c.save()
  c.translate(768, 768)
  plate(-249, -249, 498, 498, 7, '#5c5347')
  plate(-240, -240, 480, 480, 6, '#a09783')
  plate(-231, -231, 462, 462, 4, '#312d29')
  plate(-222, -222, 444, 444, 4, '#807d71')
  for (let j = 0; j < 26; j++) {
    const y = -209 + 16 * j
    c.fillStyle = '#554e40'
    c.fillRect(-199, y, 398, 7)
    c.fillStyle = '#b8ad96'
    c.fillRect(-199, y, 398, 2.5)
  }
  for (const x of [-194, 194])
    for (const y of [-200, 200]) {
      c.save()
      c.translate(x, y)
      disc(13, '#484539')
      disc(7, '#a09c8b')
      c.restore()
    }
  for (const x of [-140, 140]) plate(x - 22, 211, 44, 18, 4, '#9d9380')
  plate(-127, -51, 254, 102, 5, '#857d71')
  plate(-122, -46, 244, 92, 4, '#655b51')
  c.font = 'bold 29px sans-serif'
  c.fillStyle = '#d1c6ad'
  c.textAlign = 'center'
  c.fillText('SB   •   04', 0, 11)
  patina()
  c.restore()
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

type TreeLocation = { x: number; y: number; z: number; scale: number; prop: string }
export function hardwareGeometry(layout: TreeLocation[]) {
  const g = new Shapes(),
    rand = rng(4356)
  function insert(cell: number, x: number, y: number, z: number, w: number, h: number, yaw = 0) {
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw)
    const vertex = (a: number, b: number): [number, number, number] => [
      x + a * w * cs - b * h * sn,
      y,
      z + a * w * sn + b * h * cs,
    ]
    const u = 512 * (cell % 2),
      v = 512 * Math.floor(cell / 2)
    g.quad(vertex(-0.5, -0.5), vertex(0.5, -0.5), vertex(0.5, 0.5), vertex(-0.5, 0.5), 0xffffff, [
      u,
      v,
      u + 512,
      v + 512,
    ])
  }
  // Two curb drains on each side of a block. Offsets vary by street.
  for (const x of X)
    for (const z of Z) {
      for (const s of [-1, 1]) {
        if (z < Z[Z.length - 1]) {
          for (const k of [22, 64]) insert(1, x + s * (ROAD - 0.194), 0.002, z + k + rand() * 5, 0.375, 0.9)
          if (x !== 0) insert(3, x + s * 11.4, 0.123, z + 34 + rand() * 30, 0.61, 0.87)
        }
        if (x < 0) {
          for (const k of [24, 69])
            insert(1, x + k + rand() * 7, 0.002, z + s * (ROAD - 0.194), 0.375, 0.9, Math.PI / 2)
          insert(3, x + 28 + rand() * 47, 0.123, z + s * 11.7, 0.61, 0.87, Math.PI / 2)
        }
      }
      if (z < Z[Z.length - 1]) {
        insert(0, x + 1.8, 0.002, z + 22 + rand() * 24, 0.86, 0.86, rand() - 0.5)
        insert(0, x - 5.75, 0.002, z + 72 + rand() * 16, 0.86, 0.86, rand() - 0.5)
      }
      if (x < 0) insert(0, x + BLOCK / 2 + rand() * 30, 0.002, z - 1.94, 0.86, 0.86, rand() - 0.5)
      if (x === 0 && z < Z[Z.length - 1]) {
        insert(0, 5.89, 0.002, z + 55.8, 0.89, 0.89, -0.23)
        insert(1, 7.806, 0.002, z + 60.5, 0.375, 0.89)
        insert(3, 10.79, 0.123, z + 60.2, 0.68, 0.98)
        insert(3, 12.76, 0.123, z + 24, 0.72, 0.7, 0.03)
      }
    }
  for (const p of layout) {
    if (p.x < 15 && p.prop === 'palm')
      insert(2, p.x, p.y + p.scale * 0.028, p.z, p.scale * 1.48, p.scale * 1.48)
  }
  return g.geometry()
}

export function hardware(layout: TreeLocation[]) {
  const mesh = new Mesh(
    hardwareGeometry(layout),
    new MeshLambertMaterial({
      map: castingAtlas(),
      side: DoubleSide,
      alphaTest: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  )
  mesh.receiveShadow = true
  return mesh
}
