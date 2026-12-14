import * as T from 'three'
import { rng } from './world'

// UVs start at the left seam. In the flat pattern, the back of a garment is
// centred at 256, the front at 768. Patterns are generated once at load time.
type Piece =
  | 'windbreaker'
  | 'torso'
  | 'sleeve'
  | 'thigh'
  | 'calf'
  | 'cap'
  | 'hair'
  | 'face'
  | 'shoe'
  | 'hood'
  | 'racingSleeve'
export function fabric(key: Piece) {
  if (typeof document === 'undefined') return null
  const random = rng(324)
  const canvas = document.createElement('canvas')
  const size = key === 'windbreaker' || key === 'thigh' ? 1024 : 512
  canvas.width = size
  canvas.height = size / 2
  const g = canvas.getContext('2d')!
  g.scale(size / 1024, size / 1024)
  const rect = (x: number, y: number, w: number, h: number, c: string) => {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  const disk = (x: number, y: number, r: number, c: string) => {
    g.fillStyle = c
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  function line(x: number, y: number, xx: number, yy: number, w: number, c: string) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(xx, yy)
    g.strokeStyle = c
    g.lineWidth = w
    g.stroke()
  }
  function seam(x: number, y: number, xx: number, yy: number, color = '#39263177') {
    line(x, y, xx, yy, 9, '#33232a40')
    line(x, y, xx, yy, 4, color)
    g.setLineDash([4, 4])
    line(x + 3, y + 2, xx + 3, yy + 2, 1.7, '#fff8e099')
    g.setLineDash([])
  }
  function grad(x: number, y: number, w: number, h: number, ...colors: string[]) {
    const f = g.createLinearGradient(x, y, x, y + h)
    colors.forEach((color, i) => f.addColorStop(i / (colors.length - 1), color))
    g.fillStyle = f
    g.fillRect(x, y, w, h)
  }
  function shade(x: number, y: number, rx: number, ry: number, c: string, angle = 0) {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.scale(rx, ry)
    const t = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    t.addColorStop(0, c)
    t.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = t
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }
  function type(text: string, x: number, y: number, font: string, color: string, max = 400) {
    g.font = font
    g.textAlign = 'center'
    g.fillStyle = color
    g.fillText(text, x, y, max)
  }
  function fold(x: number, y: number, angle: number, length: number) {
    shade(x, y, length, 13, '#24112069', angle)
    shade(x, y - 10, length * 0.82, 9, '#ffffec49', angle)
  }
  function patch(x: number, y: number, k: number) {
    g.save()
    g.translate(x, y)
    g.scale(k, k)
    g.beginPath()
    g.arc(0, 0, 109, 0, 2 * Math.PI)
    g.clip()
    grad(-112, -112, 224, 224, '#fff3b7', '#ffcc49', '#ff5a21', '#912238')
    for (let i = 0; i < 9; i++) rect(-120, 5 + i * 14, 240, 3 + i * 0.65, '#b03328')
    for (const [u, v, size] of [
      [-30, -24, 1],
      [58, 7, 0.72],
    ]) {
      g.save()
      g.translate(u, v)
      g.scale(size, size)
      g.fillStyle = '#1a1d2b'
      g.beginPath()
      g.moveTo(-35, 161)
      g.quadraticCurveTo(-21, 57, 0, 0)
      g.quadraticCurveTo(-13, 86, -12, 161)
      g.fill()
      for (let j = 0; j < 10; j++) {
        g.save()
        g.rotate(j * 0.571 + 0.123)
        const len = 52 + 19 * random()
        g.beginPath()
        g.moveTo(0, 0)
        g.quadraticCurveTo(len * 0.7, -28, len, 14)
        for (let p = 1; p < 7; p++) {
          g.lineTo(len * (1 - p / 7), 10 - 12 * Math.sin(p * 0.54))
          g.lineTo(len * (1 - p / 7), -6)
        }
        g.lineTo(0, 0)
        g.fill()
        g.restore()
      }
      g.restore()
    }
    g.restore()
  }
  const cream = '#fff4cc',
    dark = '#191d2c',
    red = '#fc511b'
  rect(0, 0, 1024, 512, '#fcf8f1')
  if (key === 'windbreaker' || key === 'torso') {
    const hero = key === 'windbreaker'
    if (hero) {
      grad(0, 0, 1024, 512, '#be3421', '#fc4616', '#ff5c20', '#ea3c18')
      for (const x of [0, 512, 1024]) {
        rect(x - 70, 0, 140, 512, '#bb3019')
        for (const s of [-1, 1]) {
          const u = x + 72 * s
          rect(u - 5, 0, 10, 512, cream)
          seam(u + 13 * s, 0, u + 13 * s, 512)
        }
      }
      // Original back print with a pair of palms cut into a striped sun.
      disk(256, 277, 120, dark)
      disk(256, 277, 116, cream)
      disk(256, 277, 111, dark)
      patch(256, 277, 0.962)
      g.save()
      g.translate(256, 0)
      g.transform(1, -0.1, -0.19, 1, 55, 0)
      const word = 'Sundrift'
      g.font = '900 italic 84px Georgia, serif'
      g.lineJoin = 'round'
      g.textAlign = 'center'
      g.strokeStyle = '#24202a'
      g.lineWidth = 14
      g.strokeText(word, 0, 349, 322)
      type(word, 0, 349, g.font, cream, 322)
      g.restore()
      type('M O T O R   C L U B', 256, 419, '900 italic 18px Arial', cream)
      for (const x of [738, 798]) seam(x, 0, x, 516)
      rect(759, 0, 18, 512, dark)
      for (let j = 0; j < 512; j += 6) rect(j % 12 ? 765 : 769, j, 4, 3, '#cec0b3')
      for (const s of [-1, 1]) {
        const u = 768 + s * 142
        line(u + s * 32, 309, u, 430, 19, '#942c20')
        line(u + s * 32, 309, u, 430, 7, '#352330')
        seam(u + s * 32 - 9, 309, u - 9, 433)
      }
    } else {
      type('O C E A N', 858, 159, 'bold italic 22px Arial', '#242334ce')
      rect(805, 167, 106, 3, '#242334bb')
      for (const x of [14, 498, 1008]) seam(x, 71, x, 512)
    }
    for (const x of [0, 512, 1024]) {
      shade(x, 191, 114, 239, '#210f1f80')
      for (const s of [-1, 1]) {
        for (let j = 0; j < 4; j++)
          fold(x + s * (49 + random() * 72), 310 + j * 37, -s * (0.08 + random() * 0.5), 65 + random() * 87)
        shade(x + s * 103, 311, 20, 210, '#21121a33', s * 0.14)
      }
    }
    for (const y of [465, 481]) seam(0, y, 1024, y)
    shade(251, 46, 184, 230, '#24162694')
    grad(0, 0, 1024, 91, '#2d18278a', '#2d182700')
  } else if (key === 'racingSleeve') {
    grad(0, 0, 1024, 512, '#b4341d', '#ff5d21', red, '#d73d18')
    for (const x of [0, 512, 1024]) {
      rect(x - 79, 0, 158, 512, dark)
      rect(x - 50, 0, 100, 512, cream)
      for (const s of [-1, 1]) seam(x + 98 * s, 0, x + 98 * s, 512)
    }
    for (const x of [256, 768]) {
      fold(x, 157, 0.21, 176)
      fold(x, 283, -0.28, 212)
      fold(x, 418, 0.19, 167)
    }
    seam(0, 418, 1024, 418)
    rect(0, 470, 1024, 27, dark)
    rect(0, 469, 1024, 8, cream)
  } else if (key === 'thigh' || key === 'calf') {
    grad(0, 0, 1024, 512, '#b6bbc3', '#edeeef', '#fff', '#cfd0d4')
    for (const x of [12, 492, 1013]) {
      seam(x, 0, x, 512)
      seam(x + 9, 0, x + 9, 512, '#e9c496a8')
    }
    if (key === 'thigh') {
      for (const s of [-1, 1]) {
        seam(256 + s * 100, 89, 256 + s * 93, 193)
        seam(256 + s * 93, 193, 256, 218)
        disk(256 + s * 92, 109, 4, '#f2ae65')
        line(256 + s * 81, 122, 256, 161, 3, '#ffe3b897')
      }
      seam(154, 87, 357, 87)
      seam(153, 96, 359, 96)
      shade(264, 139, 119, 74, '#1020374f')
      shade(766, 81, 198, 103, '#1424388a')
      for (let i = 0; i < 6; i++) fold(i % 2 ? 666 : 898, 34 + i * 17, i % 2 ? 0.19 : -0.18, 135)
    }
    for (let i = 0; i < 10; i++) {
      const y = key === 'thigh' ? 378 + random() * 121 : i < 4 ? random() * 113 : 391 + random() * 112
      fold(random() * 1024, y, random() * 0.6 - 0.3, 80 + random() * 142)
    }
    if (key === 'calf') seam(0, 469, 1024, 469)
    for (let i = 0; i < 1600; i++) line(i, 0, i - 576, 512, 0.5, '#1f293512')
  } else if (key === 'cap') {
    for (const x of [0, 171, 342, 512, 683, 854, 1024]) seam(x, 0, x, 512, '#160f1ccb')
    seam(0, 449, 1024, 449)
    seam(0, 462, 1024, 462)
    shade(515, 364, 95, 286, '#1a161095')
  } else if (key === 'shoe') {
    rect(0, 0, 1024, 57, '#303341')
    grad(0, 57, 1024, 318, '#b9ac9e', '#fffaed', '#fae7d8')
    for (const x of [0, 512, 1024]) {
      for (const s of [-1, 1]) {
        line(x, 316, x + s * 112, 174, 29, dark)
        seam(x, 338, x + s * 120, 179)
      }
    }
    rect(211, 0, 89, 280, dark)
    seam(0, 369, 1024, 369)
    for (let j = 0; j < 48; j++) {
      const x = 677 + random() * 175,
        y = 185 + random() * 124
      disk(x, y, 3, '#8f7d67')
    }
  } else if (key === 'face') {
    grad(0, 0, 1024, 512, '#8e7473', '#fff3e7', '#fff0e6', '#fcd6be')
    for (const s of [-1, 1]) {
      shade(768 + s * 71, 258, 64, 38, '#3014208e', s * 0.13)
      shade(768 + s * 109, 327, 48, 83, '#8f000031', -s * 0.38)
      shade(768 + s * 28, 348, 15, 23, '#30121d75')
      shade(768 + s * 142, 453, 99, 71, '#381b225c')
    }
    shade(768, 425, 76, 18, '#28111559')
    shade(768, 468, 74, 49, '#301b1d38')
  } else if (key === 'hair') {
    grad(0, 0, 1024, 512, '#a59f9b', '#fff7e6', '#9d8f88', '#402d2c')
    for (let i = 0; i < 1250; i++) {
      const u = random() * 1024
      line(u, 0, u - 72 - random() * 9, 512, random() * 3, '#17131e54')
    }
  } else {
    for (const x of [244, 728]) {
      for (let j = 0; j < 5; j++) fold(x + random() * 144, 92 * j + 0.41, j % 2 ? 0.15 : -0.28, 134)
    }
    seam(0, 465, 1024, 465)
  }
  // Dither the albedo, keeping the weave attached to the garment under motion.
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height)
  const amount = key === 'face' ? 7 : key === 'hair' ? 41 : 21
  for (let i = 0; i < pixels.data.length; i += 4) {
    const delta = random() * amount - amount * 0.48
    for (let k = 0; k < 3; k++) pixels.data[i + k] += delta
  }
  g.putImageData(pixels, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 2
  return map
}
