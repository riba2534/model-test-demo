import {
  AdditiveBlending,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three'
import { GEAR, type Slot } from '../contract.ts'
import { Parts, black, dark, slate, steel, orange, frost, cyan, type Point } from './mesh.ts'

const both = [-1, 1]

function tag(slot: Slot, side: boolean) {
  if (typeof document === 'undefined') return
  const c = document.createElement('canvas')
  c.width = 512
  c.height = side ? 124 : 192
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#141e29'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#fa6826'
  for (let i = 0; i < 3; i++) {
    ctx.beginPath()
    const x = 15 + i * 30,
      y = side ? 90 : 137
    ctx.moveTo(x, y)
    ctx.lineTo(x + 20, y)
    ctx.lineTo(x + 51, 22)
    ctx.lineTo(x + 31, 22)
    ctx.fill()
  }
  ctx.fillStyle = '#d6e5eb'
  ctx.font = side ? 'bold 69px Arial' : 'bold 90px Arial'
  ctx.fillText(GEAR[slot].name, 153, side ? 78 : 105, 332)
  ctx.fillStyle = '#849cab'
  ctx.font = 'bold 21px monospace'
  ctx.fillText('TB   /   MARINE   DIV.    0' + (slot + 1), 151, side ? 108 : 151)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const plate = new Mesh(
    new PlaneGeometry(side ? 0.156 : 0.076, side ? 0.038 : 0.028),
    new MeshBasicMaterial({ map }),
  )
  if (side) plate.rotation.y = -Math.PI / 2
  return plate
}

function chassis(p: Parts, s: Slot) {
  const light = s === 1 ? frost : slate
  const short = s === 2
  const back = short ? 0.111 : 0.221
  p.box([0, 0, 0], [0.102, 0.107, 0.219], dark, 0.018)
  p.box([0, 0.012, 0], [0.115, 0.079, 0.207], light, 0.012)
  p.box([0, -0.036, 0.028], [0.094, 0.044, 0.216], black, 0.008)
  p.box([0, -0.07, 0.083], [0.075, 0.05, 0.081], slate, 0.01, 0.18)
  if (!short) {
    p.box([0, -0.002, 0.154], [0.084, 0.089, 0.138], black, 0.012)
    p.box([0, 0.02, 0.16], [0.103, 0.063, 0.12], light, 0.012)
    p.box([0, -0.017, 0.17], [0.073, 0.04, 0.102], dark, 0.009)
    p.box([0, 0.021, 0.138], [0.104, 0.064, 0.012], orange, 0.004)
    p.box([0, 0.012, back], [0.1, 0.074, 0.022], dark, 0.009)
    p.box([0, 0.013, back + 0.011], [0.085, 0.036, 0.006], black, 0.002)
    p.box([0, 0.045, 0.161], [0.059, 0.023, 0.089], dark, 0.005)
    for (let i = 0; i < 6; i++) p.box([0, 0.058, 0.128 + i * 0.012], [0.061, 0.006, 0.006], i === 0 ? steel : slate)
  } else {
    p.box([0, 0.012, back], [0.103, 0.09, 0.03], black, 0.009)
    p.box([0, 0.009, back + 0.012], [0.083, 0.047, 0.01], dark, 0.005)
  }
  for (const k of both) {
    p.box([k * 0.055, 0.008, 0], [0.008, 0.045, 0.172], black, 0.002)
    p.box([k * 0.051, -0.024, 0.001], [0.007, 0.01, 0.209], steel, 0.003)
    p.box([k * 0.036, 0.046, 0.011], [0.026, 0.022, 0.218], s === 2 ? orange : dark, 0.006)
    p.box([k * 0.042, 0.058, 0.04], [0.008, 0.004, 0.088], cyan, 0, 0, 0, 0, 2.4)
    for (const i of [-1, 1]) {
      p.ring([k * 0.058, 0.005, i * 0.094], 0.007, 0.004, black, 'x', 6)
      p.ring([k * 0.061, 0.005, i * 0.094], 0.003, 0.003, steel, 'x', 6)
    }
    if (short) continue
    p.box([k * 0.051, 0.018, 0.17], [0.004, 0.041, 0.063], dark, 0.002)
    for (let i = 0; i < 3; i++)
      p.box([k * 0.054, 0.018, 0.155 + i * 0.017], [0.004, 0.022, 0.008], steel, 0.001, -0.37)
    p.box([k * 0.043, 0.049, 0.171], [0.011, 0.006, 0.065], black, 0.002)
    p.box([k * 0.043, 0.053, 0.171], [0.007, 0.002, 0.039], k === 1 ? steel : orange, 0.001)
    p.box([k * 0.035, -0.023, 0.204], [0.018, 0.03, 0.03], slate, 0.003)
    p.ring([k * 0.033, -0.024, 0.221], 0.006, 0.006, black, 'z', 6)
    p.ring([k * 0.033, -0.024, 0.225], 0.004, 0.003, steel, 'z', 6)
  }
  p.box([0, 0.052, 0], [0.058, 0.018, 0.21], black, 0.004)
  for (let i = 0; i < 6; i++)
    p.box([0, 0.062, -0.092 + i * 0.017], [0.051, 0.011, 0.009], i === 4 ? orange : slate, 0.001)
  // Stepped light meter on the rear bevel.
  for (let i = 0; i < 5; i++)
    p.box([-0.028 + i * 0.014, 0.036, back + 0.015], [0.009, 0.005, 0.006], i === 4 ? orange : cyan, 0, 0, 0, 0, 2.3)
}

function projector(p: Parts) {
  p.box([0, 0.003, -0.179], [0.087, 0.083, 0.177], dark, 0.016)
  p.box([0, 0.006, -0.174], [0.095, 0.075, 0.131], 0x8a9ba8, 0.013)
  p.box([0, 0.037, -0.194], [0.048, 0.027, 0.156], dark, 0.006)
  p.box([0, 0.025, -0.276], [0.081, 0.062, 0.046], orange, 0.009)
  for (const k of both) {
    p.box([k * 0.047, 0.009, -0.17], [0.008, 0.047, 0.115], black, 0.005)
    for (let i = 0; i < 5; i++)
      p.box([k * 0.051, 0.012, -0.13 - i * 0.019], [0.006, 0.032, 0.008], i === 0 ? orange : slate, 0.002, 0.32)
    p.box([k * 0.032, 0.041, -0.169], [0.009, 0.007, 0.105], orange, 0.001)
  }
  for (let i = 0; i < 6; i++) p.box([0, 0.05, -0.144 - i * 0.02], [0.055, 0.011, 0.012], slate)
  p.ring([0, 0, -0.353], 0.029, 0.166, cyan, 'z', 12, 0.029, 2)
  for (let i = 0; i < 5; i++) p.ring([0, 0, -0.308 - i * 0.017], 0.036, 0.011, black, 'z', 8)
  p.ring([0, 0, -0.407], 0.039, 0.05, slate, 'z', 8)
  p.ring([0, 0, -0.39], 0.04, 0.009, orange, 'z', 8)
  p.ring([0, 0, -0.435], 0.031, 0.015, black, 'z', 8)
  // Open, chamfered navigation halo.
  p.box([0, 0.068, 0.053], [0.103, 0.018, 0.071], slate, 0.005)
  for (const k of both) {
    p.box([k * 0.041, 0.095, 0.05], [0.013, 0.053, 0.039], black, 0.003)
    p.box([k * 0.042, 0.096, 0.064], [0.014, 0.039, 0.014], slate, 0.003)
    p.box([k * 0.04, 0.097, 0.072], [0.007, 0.014, 0.003], cyan, 0, 0, 0, 0, 3)
    p.box([k * 0.032, 0.129, 0.05], [0.014, 0.033, 0.038], dark, 0.003, 0, 0, k * 0.72)
    p.ring([k * 0.048, 0.084, 0.049], 0.016, 0.009, steel, 'x')
    p.ring([k * 0.053, 0.084, 0.049], 0.011, 0.006, dark, 'x', 8)
  }
  p.box([0, 0.139, 0.05], [0.053, 0.013, 0.038], slate, 0.004)
}

function lance(p: Parts) {
  p.ring([0, 0, -0.357], 0.032, 0.526, dark, 'z', 10)
  p.box([0, 0, -0.23], [0.09, 0.093, 0.28], 0x909ca5, 0.012)
  p.box([0, 0.007, -0.245], [0.095, 0.08, 0.2], frost, 0.009)
  p.box([0, 0.041, -0.251], [0.05, 0.022, 0.261], slate, 0.005)
  for (const k of both) {
    p.box([k * 0.049, 0.015, -0.247], [0.005, 0.035, 0.177], slate, 0.002)
    for (let i = 0; i < 7; i++)
      p.box([k * 0.052, 0.015, -0.171 - i * 0.025], [0.004, 0.023, 0.012], i < 3 ? cyan : black, 0, 0.3)
    p.box([k * 0.04, 0.046, -0.316], [0.009, 0.006, 0.045], orange)
  }
  p.ring([0, 0, -0.414], 0.045, 0.081, orange, 'z', 10)
  for (let i = 0; i < 4; i++) p.ring([0, 0, -0.45 - i * 0.026], 0.039, 0.013, steel, 'z', 10)
  p.ring([0, 0, -0.591], 0.048, 0.105, black, 'z', 10)
  p.ring([0, 0, -0.58], 0.05, 0.012, orange, 'z', 10)
  p.ring([0, 0, -0.626], 0.05, 0.012, steel, 'z', 10)
  p.box([0, 0.069, -0.015], [0.076, 0.042, 0.217], black, 0.007)
  p.ring([0, 0.12, -0.003], 0.05, 0.292, slate, 'z', 20)
  for (const i of both) {
    p.ring([0, 0.12, 0.114 * i], 0.062, 0.074, black, 'z', 24)
    p.ring([0, 0.12, 0.111 * i], 0.063, 0.031, steel, 'z', 24)
    p.ring([0, 0.12, 0.095 * i], 0.063, 0.009, orange, 'z', 24)
    p.ring([0, 0.12, 0.068 * i], 0.057, 0.019, black, 'z', 24)
  }
  p.ring([0, 0.12, 0.155], 0.067, 0.026, dark, 'z', 32)
  p.ring([0, 0.12, 0.169], 0.056, 0.005, black, 'z', 32)
  p.ring([0, 0.12, 0.172], 0.049, 0.004, 0x10304a, 'z', 32)
  p.orb([0, 0.12, 0.172], [0.045, 0.045, 0.006], 0x12566c)
  p.orb([0.018, 0.138, 0.177], [0.009, 0.004, 0.001], cyan)
  p.ring([0, 0.12, 0], 0.032, 0.158, black, 'x', 14)
  p.ring([-0.075, 0.12, 0], 0.035, 0.018, steel, 'x', 16)
  p.ring([-0.085, 0.12, 0], 0.03, 0.011, dark, 'x', 16)
  p.ring([-0.091, 0.12, 0], 0.018, 0.007, orange, 'x', 16)
}

function compact(p: Parts) {
  p.ring([0, 0, -0.158], 0.051, 0.119, black, 'z', 8)
  p.ring([0, 0, -0.151], 0.058, 0.085, orange, 'z', 8)
  p.ring([0, 0, -0.181], 0.059, 0.012, steel, 'z', 8)
  p.ring([0, 0, -0.218], 0.042, 0.022, dark, 'z', 8)
  p.box([0, 0.043, -0.131], [0.064, 0.029, 0.12], dark, 0.006)
  p.box([0, 0.065, -0.162], [0.015, 0.027, 0.02], orange, 0.002)
  p.box([0, 0.067, 0.071], [0.075, 0.019, 0.045], slate, 0.005)
  for (const k of both) {
    p.box([k * 0.048, 0.015, 0.101], [0.013, 0.057, 0.038], orange, 0.004)
    p.box([k * 0.041, -0.019, 0.117], [0.012, 0.009, 0.034], steel, 0.002)
    p.box([k * 0.025, 0.079, 0.071], [0.017, 0.022, 0.036], black, 0.004)
    p.ring([k * 0.025, 0.081, 0.091], 0.005, 0.005, cyan, 'z', 10, 0.005, 2)
  }
}

function glove(p: Parts, at: Point, left: boolean) {
  const [x, y, z] = at,
    s = left ? -1 : 1
  p.pad([x, y, z], [0.056, 0.063, 0.065], dark)
  p.box([x + s * 0.042, y, z + 0.003], [0.026, 0.085, 0.089], black, 0.011, 0.16)
  p.box([x + s * 0.055, y, z + 0.006], [0.013, 0.065, 0.054], slate, 0.006, 0.16)
  p.box([x + s * 0.06, y, z + 0.017], [0.008, 0.054, 0.009], orange, 0.003, 0.16)
  for (let i = 0; i < 4; i++) {
    const dy = y + 0.035 - i * 0.023
    p.box([x, dy, z - 0.045], [0.083, 0.022, 0.046], i === 3 ? black : dark, 0.009)
    p.box([x - s * 0.035, dy, z - 0.034], [0.029, 0.021, 0.055], slate, 0.009)
    p.box([x + s * 0.032, dy, z - 0.053], [0.023, 0.019, 0.029], slate, 0.005)
  }
  p.pad([x - s * 0.013, y + 0.039, z + 0.024], [0.027, 0.024, 0.053], slate, 0.46)
  p.box([x - s * 0.012, y + 0.053, z + 0.01], [0.03, 0.019, 0.032], dark, 0.007, 0.46)
}

// Articulated support arm follows the energy cell during the charge animation.
function support(p: Parts, slot: Slot) {
  const pistol = slot === 2
  const at: Point = pistol ? [-0.043, -0.085, 0.016] : [-0.044, -0.069, -0.183]
  const [x, y, z] = at
  const point = (t: number): Point => [x - 0.29 * t, y - 0.17 * t, z + 0.266 * t]
  glove(p, at, true)
  p.link(at, point(0.22), 0.045, 0.052, black)
  p.link(point(0.17), point(0.25), 0.055, 0.061, dark)
  p.link(point(0.25), point(1.26), 0.064, 0.094, slate)
  for (let i = 0; i < 6; i++) {
    const t = 0.51 + i * 0.09
    p.link(point(t), point(t + 0.045), 0.065 + t * 0.026, 0.068 + t * 0.028, i === 1 ? dark : 0x394657)
  }
  p.link(point(0.22), point(0.48), 0.063, 0.078, black)
  p.link(point(0.25), point(0.28), 0.065, 0.068, orange)
  p.link(point(0.34), point(0.43), 0.073, 0.076, dark)
  p.link(point(0.47), point(0.49), 0.079, 0.078, steel)
  p.box([x - 0.11, y - 0.009, z + 0.101], [0.099, 0.032, 0.079], dark, 0.009, 0.49, -0.64, 0.34)
  p.box([x - 0.112, y + 0.004, z + 0.105], [0.078, 0.023, 0.066], steel, 0.006, 0.49, -0.64, 0.34)
  p.box([x - 0.114, y + 0.011, z + 0.106], [0.069, 0.019, 0.056], black, 0.005, 0.49, -0.64, 0.34)
  for (let i = 0; i < 3; i++)
    p.box(
      [x - 0.125 + i * 0.014, y + 0.022 + i * 0.001, z + 0.104 + i * 0.01],
      [0.007, 0.006, 0.026],
      cyan,
      0,
      0.49,
      -0.64,
      0.34,
      2,
    )
}

export function flare(glow: Texture) {
  const blast = new Group()
  const p = new Parts()
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI * 2) / 9,
      r = 0.07 + 0.06 * (i % 3)
    p.link([0, 0, 0], [Math.sin(a) * r, Math.cos(a) * r, -r * 0.73], 0.013, 0.001, i % 2 ? 0xffedb3 : 0xff9614)
  }
  p.orb([0, 0, 0], [0.066, 0.066, 0.109], 0xfffdd7)
  blast.add(
    p.mesh(
      new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false }),
      'arc',
    ),
  )
  const glowSprite = new Sprite(
    new SpriteMaterial({ map: glow, color: 0xff871c, blending: AdditiveBlending, depthWrite: false }),
  )
  glowSprite.scale.set(0.8, 0.8, 1)
  blast.add(glowSprite)
  blast.visible = false
  return blast
}

export function loadout(s: Slot, surface: MeshPhongMaterial, glow: Texture) {
  const group = new Group(),
    p = new Parts(),
    hand = new Parts()
  group.name = GEAR[s].name
  chassis(p, s)
  const body = [projector, lance, compact][s]
  body(p)
  glove(p, [0.026, -0.115, 0.09], false)
  p.link([0.026, -0.121, 0.092], [0.128, -0.232, 0.34], 0.045, 0.085, dark)
  p.link([0.054, -0.15, 0.147], [0.091, -0.167, 0.2], 0.064, 0.073, black)
  p.link([0.073, -0.155, 0.169], [0.08, -0.16, 0.184], 0.073, 0.073, orange)
  if (s !== 2) {
    p.box([0, -0.095, -0.047], [0.061, 0.13, 0.07], black, 0.01, -0.2)
    p.box([0, -0.151, -0.058], [0.068, 0.033, 0.079], steel, 0.006, -0.2)
  }
  support(hand, s)
  const arm = hand.mesh(surface, 'glove')
  group.add(p.mesh(surface, 'shell'), arm)
  const side = tag(s, true),
    rear = tag(s, false)
  if (side && rear) {
    side.position.set(-0.0594, 0.008, 0)
    rear.position.set(0, 0.012, s === 2 ? 0.129 : 0.2355)
    group.add(side, rear)
  }
  const flash = flare(glow)
  flash.position.z = [-0.47, -0.67, -0.252][s]
  group.add(flash)
  return { group, arm, flash }
}
