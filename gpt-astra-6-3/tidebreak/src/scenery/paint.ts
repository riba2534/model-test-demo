import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { boxes } from '../layout.ts'
import { HALF_X, HALF_Z } from '../contract.ts'
import { seeded, type Tile } from './mesh.ts'

type Ctx = CanvasRenderingContext2D
const gold = '#ffb734',
  chalk = '#f5f5e0',
  ink = '#192129'

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}

function map(c: Ctx, high: boolean) {
  const result = new CanvasTexture(c.canvas)
  result.colorSpace = SRGBColorSpace
  result.anisotropy = high ? 8 : 2
  return result
}

function text(c: Ctx, str: string, x: number, y: number, size: number, fill = chalk, w?: number) {
  c.font = '900 ' + size + 'px Arial, sans-serif'
  c.fillStyle = fill
  c.fillText(str, x, y, w ?? 1000)
}

function rect(c: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  c.fillStyle = fill
  c.fillRect(x, y, w, h)
}

function stripes(c: Ctx, x: number, y: number, w: number, h: number) {
  c.save()
  rect(c, x, y, w, h, gold)
  c.beginPath()
  c.rect(x, y, w, h)
  c.clip()
  c.translate(x, y)
  c.transform(1, 0, -0.65, 1, 0, 0)
  for (let i = 0; i < w + h; i += 42) rect(c, i, 0, 22, h, ink)
  c.restore()
}

/** Reusable noise with grit at three scales for close-up surfaces. */
function weather(c: Ctx, r: () => number, scratches: number) {
  const grain = canvas(256, 256)
  const tex = grain.createImageData(256, 256)
  for (let i = 0; i < tex.data.length; i += 4) {
    const v = r() * 255
    tex.data[i] = tex.data[i + 1] = tex.data[i + 2] = v
    tex.data[i + 3] = 255
  }
  grain.putImageData(tex, 0, 0)
  const w = c.canvas.width,
    h = c.canvas.height
  c.save()
  c.globalCompositeOperation = 'overlay'
  c.fillStyle = c.createPattern(grain.canvas, 'repeat')!
  for (const n of [1, 4, 18]) {
    c.setTransform(n, 0, 0, n, 0, 0)
    c.globalAlpha = n === 1 ? 0.23 : 0.1
    c.fillRect(0, 0, w / n, h / n)
  }
  c.restore()
  for (let i = 0; i < scratches; i++) {
    const x = r() * w,
      y = r() * h
    const color = r() < 0.5 ? 'rgba(213,202,178,.24)' : 'rgba(52,26,10,.33)'
    for (let j = 0; j < 5; j++) rect(c, x + r() * 12, y + r() * 3, r() * 5, 0.6 + r() * 2, color)
  }
}

function door(c: Ctx, color: string, idx: number) {
  rect(c, 0, 0, 512, 512, ink)
  for (let i = 0; i < 2; i++) {
    const x = i * 256 + 5
    rect(c, x, 5, 246, 502, color)
    for (let j = 0; j < 5; j++) {
      rect(c, x + 8, 34 + j * 96, 230, 62, '#ffffff1c')
      rect(c, x + 8, 28 + j * 96, 230, 65, '#00000045')
      rect(c, x + 8, 34 + j * 96, 230, 56, '#ffffff0e')
    }
  }
  text(c, 'HNLU 7290' + (55 + idx), 316, 62, 22)
  text(c, '45G1', 316, 92, 21)
  for (const [j, word] of ['MAX.GROSS', 'TARE', 'NET', 'CUBIC'].entries()) {
    text(c, word, 316, 178 + j * 22, 10)
    text(c, ['30,480 KG', ' 2,240 KG', '28,240 KG', '33.2 CU.M'][j], 390, 178 + j * 22, 10)
  }
  rect(c, 49, 289, 68, 45, '#d3d0b9')
  text(c, 'TIR', 59, 322, 29, ink)
  rect(c, 328, 360, 106, 53, gold)
  text(c, 'CAUTION', 333, 384, 20, ink)
  text(c, '2.8 M HEIGHT', 334, 400, 12, ink)
  for (let i = 0; i < 100; i++) rect(c, 46 + Math.floor(i / 13) * 10, 380 + (i % 13) * 5, 8, 2, '#cccbbb')
}

function hull(c: Ctx, r: () => number, color: string, idx: number) {
  rect(c, 0, 0, 1024, 512, color)
  for (let j = 0; j < 20; j++) {
    const x = j * 51.2
    rect(c, x, 0, 22, 512, '#00000024')
    rect(c, x + 21, 0, 2, 512, '#ffffff38')
    rect(c, x + 47, 0, 4, 512, '#00000028')
    for (let i = 0; i < 14; i++) {
      rect(c, x + r() * 51, 0, 0.5 + r() * 4, r() ** 3 * 233, '#3a1a0630')
      rect(c, x + r() * 51, 512, 0.5 + r() * 7, -(r() ** 3) * 119, '#71371339')
    }
  }
  c.save()
  c.globalAlpha = 0.94
  c.transform(1, 0, -0.19, 1, 0, 0)
  const accent = idx === 1 ? ink : gold
  for (let j = 0; j < 3; j++) rect(c, 191 + j * 15, 184 + j * 37, 121 - j * 19, 26, accent)
  text(c, ['HALCYON', 'KAIROS', 'NORDWAVE'][idx], 339, 284, 138, chalk, 595)
  text(
    c,
    ['O C E A N   /   T R A N S I T', 'F R E I G H T    C O M P A N Y', 'P A C I F I C    L I N E'][idx],
    346,
    333,
    26,
  )
  c.restore()
  text(c, 'HNLU  72' + idx + '095  6', 27, 53, 18)
  text(c, '22G1', 27, 75, 16)
  rect(c, 918, 66, 71, 34, gold)
  text(c, '2.8 m', 927, 91, 22, ink)
  for (const i of [0, 1, 2, 3]) rect(c, 25 + i * 25, 452, 15, 3 + i * 5, chalk)
  for (const j of [0, 1]) {
    const y = j * 512
    const g = c.createLinearGradient(0, y, 0, y + (1 - 2 * j) * 106)
    g.addColorStop(0, 'rgba(14,7,8,.5)')
    g.addColorStop(1, 'transparent')
    c.fillStyle = g
    c.fillRect(0, 0, 1024, 512)
  }
}

function wood(c: Ctx, r: () => number) {
  rect(c, 0, 0, 512, 512, '#462c1e')
  for (let i = 0; i < 8; i++) {
    rect(c, i * 64, 0, 61, 512, ['#aa7848', '#985f30', '#ae7743'][i % 3])
    rect(c, i * 64, 0, 2, 512, '#d5aa73')
  }
  for (let i = 0; i < 2900; i++) {
    const x = r() * 512,
      y = r() * 512
    rect(c, x, y, r() * 2, r() * 112, r() < 0.55 ? '#3e1b0b1f' : '#ffebc21a')
  }
  rect(c, 56, 57, 128, 49, '#e9d8ae')
  text(c, 'FRAGILE', 65, 90, 26, ink)
  text(c, '↑↑', 67, 156, 52, ink)
  text(c, 'HM 3807', 316, 429, 28, ink)
  for (let i = 0; i < 50; i++) rect(c, 317 + i * 2.4, 354, r() * 2, 44, ink)
}

export const tile = {
  side: (j: number): Tile => [2, 512 * j + 2, 1020, 508],
  door: (j: number): Tile => [1026, 512 * j + 2, 508, 508],
  crate: [1538, 2, 508, 508],
  barrier: [1538, 514, 508, 508],
  crane: [1538, 1026, 508, 252],
  capacity: [1538, 1282, 508, 252],
  sign: (j: number): Tile => [1024 * j + 2, 1538, 1020, 508],
} as const

export function atlas(high: boolean) {
  const c = canvas(2048, 2048),
    r = seeded(133)
  const patch = (x: number, y: number, w: number, action: () => void) => {
    c.save()
    c.translate(x, y)
    c.beginPath()
    c.rect(0, 0, w, 512)
    c.clip()
    action()
    c.restore()
  }
  for (const [j, color] of ['#237185', '#c34822', '#364c65'].entries()) {
    patch(0, j * 512, 1024, () => hull(c, r, color, j))
    patch(1024, j * 512, 512, () => door(c, color, j))
  }
  patch(1536, 0, 512, () => wood(c, r))
  patch(1536, 512, 512, () => {
    rect(c, 0, 0, 512, 512, '#c0b9a3')
    stripes(c, 0, 84, 512, 118)
    text(c, 'KEEP CLEAR', 113, 340, 58, ink)
    rect(c, 0, 442, 512, 70, '#30281d66')
  })
  patch(1536, 1024, 512, () => {
    rect(c, 0, 0, 512, 512, '#ddb654')
    stripes(c, 0, 0, 512, 54)
    stripes(c, 0, 202, 512, 54)
    text(c, 'HL / 07', 66, 178, 137, ink)
    rect(c, 0, 256, 512, 256, ink)
    text(c, 'SWL  25 T', 35, 395, 93, gold)
    text(c, 'S E R V I C E    C R A N E', 40, 469, 33, chalk)
  })
  for (const j of [0, 1])
    patch(j * 1024, 1536, 1024, () => {
      rect(c, 0, 0, 1024, 512, j ? '#ac3d1b' : '#0a5b79')
      rect(c, 44, 62, 12, 365, chalk)
      text(c, j ? '02' : '01', 98, 400, 396)
      text(c, j ? 'BRAVO' : 'ALPHA', 560, 257, 96)
      text(c, 'D E C K    /    0 7', 565, 324, 32)
    })
  weather(c, r, 11700)
  return map(c, high)
}

/** World-aligned salt streaks, chipped paint and subtle tooling on bare hardware. */
export function steelMap(high: boolean) {
  const c = canvas(512, 512),
    r = seeded(719)
  rect(c, 0, 0, 512, 512, '#f1f1f1')
  for (let j = 0; j < 380; j++) {
    const x = r() * 512,
      y = r() * 512,
      h = r() ** 2 * 128
    rect(c, x, y, 1 + r() * 5, h, '#62462410')
    rect(c, x + 1, y, 1, h * 0.47, '#5233201c')
    if (j % 5 === 0) {
      rect(c, x - 1, y, 8, 3, '#47352461')
      rect(c, x + 2, y + 3, 3, h, '#884b1626')
    }
  }
  weather(c, r, 1280)
  const tex = map(c, high)
  tex.wrapS = tex.wrapT = RepeatWrapping
  return tex
}

/** Draw in world-space X/Z. Deck shadows for low graphics are baked once. */
export function deckMap(high: boolean) {
  const scale = high ? 54 : 32
  const c = canvas(scale * HALF_X * 2, scale * HALF_Z * 2)
  const r = seeded(159)
  c.translate(c.canvas.width / 2, c.canvas.height / 2)
  c.scale(scale, scale)
  for (let x = -15; x < 15; x += 3)
    for (let z = -27; z < 27; z += 4.5) {
      rect(c, x, z, 3, 4.5, '#414747')
      const shade = Math.floor(112 + r() * 15)
      rect(c, x + 0.018, z + 0.018, 2.98, 4.48, 'rgb(' + shade + ',' + (shade + 8) + ',' + (shade + 9) + ')')
      rect(c, x + 0.018, z + 0.018, 2.98, 0.02, '#c0c1ad66')
      for (let i = 0; i < 9; i++)
        for (const u of [0.07, 2.91]) {
          rect(c, x + u, z + 0.22 + i * 0.5, 0.045, 0.045, '#43474a')
          rect(c, x + u, z + 0.21 + i * 0.5, 0.045, 0.012, '#ccd1d6')
        }
    }
  for (const s of [-1, 1]) {
    c.save()
    c.scale(s, s)
    rect(c, -14.1, -27, 0.14, 54, gold)
    rect(c, -14.3, -27, 0.06, 54, gold)
    rect(c, -8.84, -27, 0.12, 54, chalk)
    rect(c, -2.61, -22, 0.12, 44, gold)
    for (let i = -26; i < 27; i += 1.5) rect(c, -0.055, i, 0.11, 0.73, chalk)
    for (let i = -26; i < 27; i += 0.83) {
      c.save()
      c.translate(-14.6, i)
      c.transform(1, -0.58, 0, 1, 0, 0)
      rect(c, -0.4, 0, 0.67, 0.38, gold)
      c.restore()
    }
    for (const z of [23, 14, 5]) {
      c.beginPath()
      c.moveTo(1.32, z - 0.44)
      c.lineTo(2.06, z + 0.21)
      c.lineTo(2.06, z + 0.54)
      c.lineTo(1.32, z - 0.09)
      c.lineTo(0.58, z + 0.54)
      c.lineTo(0.58, z + 0.21)
      c.closePath()
      c.fillStyle = chalk
      c.fill()
    }
    rect(c, -14.1, 22, 28.2, 0.14, gold)
    rect(c, -14.1, 24.95, 28.2, 0.08, chalk)
    text(c, s > 0 ? '01' : '02', -6.3, 24.54, 2.51)
    text(c, 'KEEP CLEAR', 4.4, 23.91, 0.8)
    for (let i = 0; i < 6; i++) rect(c, 10.4 + i * 0.35, 23, 0.15, 1, chalk)
    c.restore()
  }
  for (let j = 0; j < 6100; j++) {
    c.save()
    c.translate(r() * 30 - 15, r() * 54 - 27)
    c.rotate(r() * Math.PI)
    for (let i = 0; i < 5; i++)
      rect(c, r() * 0.42, i * 0.038, 0.1 + r() ** 4 * 2, 0.01 + r() * 0.026, r() < 0.4 ? '#ddd5bf28' : '#24160022')
    c.restore()
  }
  for (const { x, y, z, w, d, h } of boxes) {
    if (!high) {
      const dx = h * 0.66,
        dz = -h * 0.44
      c.beginPath()
      for (const [u, v] of [
        [-w / 2, d / 2],
        [w / 2, d / 2],
        [w / 2 + dx, d / 2 + dz],
        [w / 2 + dx, -d / 2 + dz],
        [-w / 2 + dx, -d / 2 + dz],
        [-w / 2, -d / 2],
      ])
        c.lineTo(x + u, z + v)
      c.fillStyle = '#0b213942'
      c.fill()
    }
    if (y > 0) continue
    c.shadowColor = '#101521db'
    c.shadowBlur = 0.91 * scale
    rect(c, x - w / 2, z - d / 2, w, d, '#221910')
    c.shadowColor = '#0f0c07'
    c.shadowBlur = 0.23 * scale
    rect(c, x - w / 2, z - d / 2, w, d, '#221910')
    c.shadowBlur = 0
  }
  c.resetTransform()
  weather(c, r, 17260)
  return map(c, high)
}
