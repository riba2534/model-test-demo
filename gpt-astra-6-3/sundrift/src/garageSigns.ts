import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Station } from './garage'

type Paint = CanvasRenderingContext2D
type Kind = Station['kind']
export const theme = { garage: '#ffae42', fuel: '#42c9ff', food: '#63edaf' }
const ink = '#142135'
const tau = Math.PI * 2
const paint = (size: number) => {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  return canvas.getContext('2d')!
}
function texture(c: Paint) {
  const t = new CanvasTexture(c.canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  return t
}

function emblem(c: Paint, kind: Kind, color: string) {
  c.save()
  c.fillStyle = c.strokeStyle = color
  c.lineWidth = 5
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  if (kind === 'fuel') {
    c.moveTo(3, -31)
    c.lineTo(-20, 3)
    c.lineTo(-4, 3)
    c.lineTo(-9, 30)
    c.lineTo(21, -6)
    c.lineTo(6, -6)
    c.lineTo(13, -31)
    c.fill()
  } else if (kind === 'food') {
    c.moveTo(-19, -12)
    c.lineTo(-14, 24)
    c.lineTo(14, 24)
    c.lineTo(19, -12)
    c.closePath()
    c.stroke()
    c.moveTo(-24, -12)
    c.lineTo(24, -12)
    c.moveTo(3, -12)
    c.lineTo(8, -27)
    c.lineTo(18, -30)
    c.moveTo(-15, 2)
    c.bezierCurveTo(-4, -7, 3, 8, 16, 0)
    c.stroke()
    c.beginPath()
    c.arc(0, 11, 4, 0, tau)
    c.fill()
  } else {
    c.rotate(Math.PI / 4)
    c.moveTo(-7, 2)
    c.lineTo(-7, 24)
    c.arc(0, 24, 7, Math.PI, 0, true)
    c.lineTo(7, 1)
    c.arc(0, -14, 17, 1.14, -1.14, true)
    c.lineTo(7, -11)
    c.lineTo(0, -6)
    c.lineTo(-7, -11)
    c.lineTo(-7, -29)
    c.arc(0, -14, 17, 4.29, 2, true)
    c.fill()
    c.fillStyle = ink
    c.beginPath()
    c.arc(0, 23, 3.3, 0, tau)
    c.fill()
  }
  c.restore()
}

export function badge(kind: Kind) {
  const c = paint(192)
  c.translate(96, 96)
  c.beginPath()
  c.arc(0, 0, 85, 0, tau)
  c.fillStyle = ink
  c.shadowColor = '#000b'
  c.shadowBlur = 13
  c.shadowOffsetY = 4
  c.fill()
  c.shadowBlur = c.shadowOffsetY = 0
  c.strokeStyle = theme[kind]
  c.lineWidth = 8
  c.stroke()
  c.scale(1.81, 1.81)
  emblem(c, kind, theme[kind])
  return texture(c)
}

export function signAtlas() {
  const c = paint(1024)
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const label = (text: string, x: number, y: number, font: string, color: string, max = 450) => {
    c.textAlign = 'center'
    c.font = font
    c.fillStyle = color
    c.fillText(text, x, y, max)
  }
  // Shapes use (565,990) as the white swatch.
  rect(0, 0, 1024, 1024, 'white')
  function header(kind: Kind, y: number, title: string, font: string) {
    const color = theme[kind]
    rect(0, y, 512, 112, ink)
    rect(6, y + 5, 500, 3, color)
    rect(6, y + 104, 500, 3, color)
    c.save()
    c.translate(62, y + 56)
    c.scale(1.12, 1.12)
    emblem(c, kind, color)
    c.restore()
    rect(115, y + 19, 2, 73, color)
    label(title, 311, y + 82, font, color, 358)
  }
  header('garage', 0, 'PIT LANE', 'italic 900 78px Arial')
  header('food', 128, 'FRUTA', 'italic bold 82px Georgia')
  header('fuel', 256, 'N I T R O', 'italic 900 76px Arial')

  // Tool wall with regular mounting holes, hanging spanners and electrical leads.
  rect(0, 384, 512, 256, '#43546a')
  for (let y = 392; y < 640; y += 12)
    for (let x = 8; x < 512; x += 12) {
      rect(x, y, 4, 4, '#243044')
      rect(x, y + 4, 4, 1, '#8393a3')
    }
  for (let i = 0; i < 8; i++) {
    const x = 20 + i * 35,
      h = 90 + i * 13
    rect(x, 421, 9, h, '#dce6e8')
    rect(x, 421, 2, h, '#96a3b3')
    c.lineWidth = 8
    c.strokeStyle = '#c0d0db'
    c.beginPath()
    c.arc(x + 5, 416, 11, -0.65, 3.7)
    c.stroke()
    c.beginPath()
    c.arc(x + 5, 421 + h, 9, 0, tau)
    c.stroke()
  }
  c.lineWidth = 8
  for (let i = 0; i < 5; i++) {
    c.strokeStyle = i % 2 ? '#101927' : '#1a2934'
    c.beginPath()
    c.ellipse(392 + i * 5, 493 + i * 4, 50 + i * 2, 77, -0.35, 0, tau)
    c.stroke()
  }
  rect(334, 419, 99, 13, '#ffc933')
  rect(345, 421, 75, 4, '#faf6e5')
  rect(0, 656, 512, 310, '#123b37')
  c.strokeStyle = '#dfbf79'
  c.lineWidth = 3
  c.strokeRect(10, 666, 492, 290)
  label('FRESH  •  LOCAL', 256, 715, 'italic bold 35px Georgia', '#ffe8ac')
  for (const [i, s] of ['PINEAPPLE', 'MANGO', 'LIME SODA', 'SUNRISE'].entries()) {
    label(s, 173, 763 + i * 50, 'bold 29px Arial', '#fcf8d9')
    rect(297, 754 + i * 50, 80, 2, '#80b6aa')
    label(['01', '02', '03', '04'][i], 436, 763 + i * 50, 'bold 29px monospace', '#ffac63')
  }
  // Digital dispenser readout.
  rect(512, 0, 256, 256, '#101e2c')
  rect(523, 10, 234, 233, '#28415c')
  rect(532, 21, 216, 112, '#072023')
  label('BOOST   LEVEL', 640, 51, 'bold 20px Arial', '#98bbc9')
  label('100%', 640, 114, 'bold 58px monospace', '#53ffaa')
  for (let x = 533; x < 742; x += 15) rect(x, 143, 11, 24, x < 707 ? '#43efef' : '#78ffaa')
  label('N₂O  //  RAPID', 640, 215, 'bold 22px monospace', '#fff')
  // Alternating safety striping and a diagnostic display.
  rect(768, 0, 256, 256, '#edb442')
  c.save()
  c.beginPath()
  c.rect(768, 0, 256, 256)
  c.clip()
  for (let i = -4; i < 6; i++) {
    c.fillStyle = '#252936'
    c.beginPath()
    c.moveTo(768 + 64 * i, 0)
    c.lineTo(800 + 64 * i, 0)
    c.lineTo(1056 + 64 * i, 256)
    c.lineTo(1024 + 64 * i, 256)
    c.fill()
  }
  c.restore()
  rect(512, 256, 256, 256, ink)
  label('DIAGNOSTICS', 640, 300, 'bold 20px Arial', '#82c5e9')
  for (let i = 0; i < 5; i++) {
    rect(531, 321 + i * 25, 210, 14, '#3a566d')
    rect(531, 321 + i * 25, 91 + ((i * 42) % 99), 14, i === 3 ? '#ffad59' : '#66f5db')
  }
  label('PIT  •  07', 640, 479, 'bold 20px monospace', '#fff')
  // Stacked wheels share a cast-alloy spoke face.
  c.save()
  c.translate(896, 384)
  c.fillStyle = '#171d25'
  c.beginPath()
  c.arc(0, 0, 127, 0, tau)
  c.fill()
  c.strokeStyle = '#7a7c83'
  c.lineWidth = 5
  c.beginPath()
  c.arc(0, 0, 118, 0, tau)
  c.stroke()
  c.strokeStyle = '#dce2df'
  c.lineWidth = 9
  c.beginPath()
  c.arc(0, 0, 85, 0, tau)
  c.stroke()
  for (let i = 0; i < 10; i++) {
    c.rotate(tau / 10)
    rect(-7, 0, 14, 84, '#969fa7')
    rect(-2, 0, 9, 84, '#e5e7db')
  }
  c.fillStyle = '#4d525e'
  c.beginPath()
  c.arc(0, 0, 25, 0, tau)
  c.fill()
  c.fillStyle = '#ffb12c'
  c.beginPath()
  c.arc(0, 0, 12, 0, tau)
  c.fill()
  c.restore()
  // Fridge inserts behind the real counter, shelf lips and cups.
  rect(512, 512, 512, 256, '#183639')
  for (let j = 0; j < 2; j++) {
    const y = 512 + j * 128
    rect(519, y + 113, 496, 11, '#cee3cf')
    for (let i = 0; i < 12; i++) {
      const x = 530 + i * 40
      rect(x, y + 50, 29, 62, ['#de5c39', '#f9cb38', '#87d598', '#da7196'][(Math.floor(i / 3) + j) % 4])
      rect(x + 8, y + 34, 13, 16, '#fdefbe')
      rect(x + 5, y + 32, 19, 6, '#dddfce')
      rect(x + 2, y + 60, 25, 33, '#fff2b8')
      rect(x + 5, y + 66, 19, 10, '#de7e2e')
      rect(x + 5, y + 81, 19, 3, ink)
    }
  }
  rect(768, 768, 256, 256, '#374450')
  for (let i = 0; i < 16; i++) {
    rect(775, 774 + i * 15, 242, 12, '#1c222b')
    rect(775, 783 + i * 15, 242, 3, '#7b868b')
  }
  return texture(c)
}
