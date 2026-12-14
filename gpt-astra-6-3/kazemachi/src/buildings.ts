import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { centers, lot, type WorldPart } from './world.ts'
import { nobiResidence } from './nobi.ts'

const pi = Math.PI
const paper = '#fff2d5',
  white = '#f9f8f1',
  ink = '#3f4751',
  wood = '#875039'
type Paint = string | CanvasTexture
type Ctx = CanvasRenderingContext2D

function painted(w: number, h: number, art: (c: Ctx) => void) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  art(el.getContext('2d')!)
  const texture = new CanvasTexture(el)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function label(c: Ctx, s: string, x: number, y: number, h: number, color: string, serif = false) {
  c.font =
    '900 ' +
    h +
    'px ' +
    (serif ? '"YuMincho","Noto Serif JP",serif' : '"Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif')
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.fillText(s, x, y)
}

function circle(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.arc(x, y, r, 0, 2 * pi)
  c.fill()
}

function roofPattern() {
  return painted(1024, 512, (c) => {
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 32; x++) {
        const l = 60 + Math.sin(x * 17 + y * 3) * 3
        const g = c.createLinearGradient(x * 32, 0, x * 32 + 32, 0)
        g.addColorStop(0, '#525252')
        g.addColorStop(0.22, '#f0f0f0')
        g.addColorStop(0.45, '#cfcfcf')
        g.addColorStop(1, 'hsl(0,0%,' + l + '%)')
        c.fillStyle = g
        c.fillRect(x * 32, y * 32, 32, 32)
      }
      c.fillStyle = '#2225'
      c.fillRect(0, y * 32, 1024, 4)
      c.fillStyle = '#fff4'
      c.fillRect(0, y * 32 + 30, 1024, 2)
    }
  })
}

function windowPattern(style: number) {
  return painted(512, 384, (c) => {
    const g = c.createLinearGradient(128, 0, 200, 384)
    g.addColorStop(0, style === 1 ? '#354560' : '#354856')
    g.addColorStop(1, style === 1 ? '#b9d7db' : '#83b2c4')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 384)
    for (let i = 0; i < 10; i++) {
      c.fillStyle = '#18324240'
      c.fillRect(i * 60, 290 + Math.sin(i * 5) * 34, 60, 140)
    }
    if (style === 2) {
      for (let i = 0; i < 14; i++) {
        c.fillStyle = '#f5eac898'
        c.fillRect(0, i * 25 + 5, 512, 21)
      }
    } else {
      for (const side of [0, 1]) {
        c.save()
        if (side) {
          c.translate(512, 0)
          c.scale(-1, 1)
        }
        const w = style === 0 ? 115 : side ? 206 : 43
        for (let i = 0; i < w; i += 5) {
          c.fillStyle = 'rgba(255,251,226,' + (0.52 + 0.22 * Math.cos(i * 0.24)) + ')'
          c.beginPath()
          c.moveTo(i, 0)
          c.lineTo(i + 5, 0)
          c.quadraticCurveTo((i + 5) * 0.5, 235, i + 4, 384)
          c.lineTo(i - 1, 384)
          c.quadraticCurveTo(i * 0.5, 235, i, 0)
          c.fill()
        }
        c.restore()
      }
    }
    c.transform(1, 0, -0.55, 1, 0, 0)
    c.fillStyle = '#fff2'
    c.fillRect(254, 0, 64, 384)
    c.fillRect(329, 0, 16, 384)
    c.fillRect(528, 0, 102, 384)
    c.resetTransform()
    c.strokeStyle = '#463931'
    c.lineWidth = 22
    c.strokeRect(0, 0, 512, 384)
    c.fillStyle = '#5d5552'
    c.fillRect(250, 0, 14, 384)
    c.fillStyle = '#ffeacc'
    c.fillRect(251, 0, 3, 384)
    c.fillRect(258, 196, 8, 23)
    c.fillStyle = '#1125394d'
    c.fillRect(10, 10, 492, 22)
  })
}

function shopArt(index: number) {
  const [name, sub, bg, fg, item, badge] = [
    ['花屋  こはる', 'K O H A R U   •   F L O R I S T', '#216857', '#fff3d0', '季節の花', '花'],
    ['喫茶  青い雲', 'C R E A M   S O D A    &    I C E', '#b93432', '#fff4d0', 'クリームソーダ', '氷'],
    ['どら焼き  朝日堂', 'A S A H I D O   •   和 菓 子', '#8e3923', '#ffe1a6', '小倉どら焼き', 'どら'],
    ['風見  書店', 'K A Z A M I   •   B O O K S', '#244567', '#fff4e4', '文庫と絵本', '本'],
  ][index]
  const sign = painted(1024, 192, (c) => {
    c.fillStyle = bg
    c.fillRect(0, 0, 1024, 192)
    c.strokeStyle = fg
    c.lineWidth = 5
    c.strokeRect(10, 10, 1004, 172)
    label(c, name, 512, 79, 103, fg, true)
    label(c, sub, 512, 150, 23, fg)
    for (const x of [78, 946]) {
      for (let i = 0; i < 6; i++)
        circle(c, x + 23 * Math.cos((i * pi) / 3), 96 + 23 * Math.sin((i * pi) / 3), 14, fg)
      circle(c, x, 96, 17, bg)
      circle(c, x, 96, 10, fg)
    }
  })
  const banner = painted(256, 512, (c) => {
    c.fillStyle = bg
    c.fillRect(0, 0, 256, 512)
    c.fillStyle = fg
    c.fillRect(7, 7, 242, 498)
    circle(c, 128, 115, 87, bg)
    label(c, badge, 128, 118, badge.length > 1 ? 70 : 120, fg, true)
    const lines =
      index === 1
        ? ['クリーム', 'ソーダ']
        : index === 2
          ? ['毎朝', '焼きたて']
          : [name.slice(0, 2), name.slice(2).trim()]
    lines.forEach((s, i) => label(c, s, 128, 257 + i * 66, s.length >= 4 ? 49 : 60, bg, true))
    if (index === 1) {
      for (let row = 0; row < 3; row++) {
        c.beginPath()
        for (let x = 7; x <= 249; x++) c.lineTo(x, 405 + row * 32 + Math.sin(x * 0.08) * 10)
        c.strokeStyle = '#3291c6'
        c.lineWidth = 18
        c.stroke()
      }
    } else {
      c.fillStyle = bg
      c.fillRect(37, 380, 182, 5)
      label(c, '風 見 町', 128, 439, 38, bg)
    }
  })
  const menu = painted(256, 320, (c) => {
    c.fillStyle = '#1e423c'
    c.fillRect(0, 0, 256, 320)
    label(c, '—  OPEN  —', 128, 35, 32, white)
    label(c, item, 128, 90, item.length > 5 ? 30 : 40, '#ffdc8d')
    if (index === 0) {
      for (let i = 0; i < 16; i++) {
        const x = 53 + Math.sin(i * 12.1) * 49 + 75,
          y = 156 + Math.cos(i * 15) * 29
        c.strokeStyle = '#abc973'
        c.lineWidth = 4
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(128, 250)
        c.stroke()
        circle(c, x, y, 14, i % 2 ? white : '#ff908b')
        circle(c, x, y, 5, '#ffa334')
      }
    } else if (index === 1) {
      c.fillStyle = '#94e3c3'
      c.fillRect(84, 162, 88, 80)
      circle(c, 128, 155, 39, white)
      circle(c, 154, 131, 14, '#ff5d4d')
      for (let i = 0; i < 8; i++) circle(c, 103 + 48 * Math.sin(i) ** 2, 183 + 7 * i, 3, white)
    } else if (index === 2) {
      for (let i = 0; i < 3; i++) {
        c.fillStyle = ['#ffbe59', '#90432b', '#f29c37'][i]
        c.beginPath()
        c.ellipse(128, 218 - 21 * i, 77, 30, -0.12, 0, pi * 2)
        c.fill()
      }
      label(c, '朝日', 128, 175, 28, '#983610', true)
      for (let i = 0; i < 3; i++) circle(c, 202 + i * 10, 136 + (i % 2) * 8, 4, '#f59090')
    } else label(c, badge, 128, 190, 86, paper, true)
    label(c, index > 1 ? 'いらっしゃいませ' : '¥  3 5 0', 128, 285, 25, white)
  })
  const display = painted(512, 384, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 384)
    grad.addColorStop(0, '#28343a')
    grad.addColorStop(1, '#99633f')
    c.fillStyle = grad
    c.fillRect(0, 0, 512, 384)
    for (let i = 0; i < 3; i++) {
      const x = 87 + 169 * i
      c.fillStyle = '#27282c'
      c.fillRect(x - 3, 0, 6, 59)
      for (let r = 76; r > 12; r -= 4) circle(c, x, 68, r, '#ffd67609')
      circle(c, x, 66, 19, '#ffe986')
      circle(c, x, 61, 14, '#fffedd')
    }
    for (let y = 0; y < 2; y++) {
      const base = 211 + 134 * y
      c.fillStyle = '#d09359'
      c.fillRect(0, base, 512, 12)
      c.fillStyle = '#432a1c'
      c.fillRect(0, base + 12, 512, 9)
      const colors = ['#e99974', '#f5e297', '#ce706e', '#7baa83', '#859fcc', '#ffffe5']
      if (index === 0) {
        for (let i = 0; i < 7; i++) {
          const x = 40 + i * 72
          c.fillStyle = '#98ad63'
          c.fillRect(x - 17, base - 65, 34, 55)
          c.fillStyle = paper
          c.fillRect(x - 25, base - 36, 50, 36)
          for (let j = 0; j < 6; j++)
            circle(c, x + 22 * Math.sin(j * 5), base - 67 + 20 * Math.cos(j), 11, colors[(i + j + y) % 6])
        }
      } else if (index === 1) {
        for (let i = 0; i < 12; i++) {
          const x = 25 + i * 42
          c.fillStyle = colors[(i + y) % 6]
          c.fillRect(x - 14, base - 62, 28, 62)
          c.fillRect(x - 6, base - 84, 12, 27)
          c.fillStyle = white
          c.fillRect(x - 14, base - 46, 28, 18)
          c.fillRect(x - 7, base - 88, 14, 8)
        }
      } else if (index === 2) {
        for (let i = 0; i < 6; i++) {
          for (let j = 0; j < 2 + ((i + y) % 2); j++) {
            const x = 45 + i * 84 + 3 * Math.sin(i + j)
            for (let n = 0; n < 3; n++) {
              c.fillStyle = ['#ffc56d', '#812f1c', '#e48b36'][n]
              c.beginPath()
              c.ellipse(x, base - 7 - 29 * j - 9 * n, 38, 10, 0.034 * Math.sin(i), 0, pi * 2)
              c.fill()
            }
          }
        }
      } else {
        for (let i = 0; i < 22; i++) {
          const x = 4 + i * 23
          c.fillStyle = colors[(13 * i + y) % 6]
          c.fillRect(x, base, 20, -76 - 14 * Math.sin(i * 3.52))
          c.fillStyle = paper
          c.fillRect(x + 2, base - 23, 16, 8)
        }
      }
      for (let i = 0; i < 3; i++) {
        c.fillStyle = paper
        c.fillRect(63 + i * 172, base - 22, 48, 25)
        label(c, '¥ ' + (2 + i) + '50', 87 + i * 172, base - 9, 14, ink)
      }
    }
    c.fillStyle = '#6eb4dc51'
    c.fillRect(0, 0, 512, 384)
    c.transform(1, 0, -0.5, 1, 0, 0)
    c.fillStyle = '#fffcde40'
    c.fillRect(179, 0, 85, 384)
    c.fillRect(278, 0, 21, 384)
    c.fillRect(506, 0, 65, 384)
  })
  const legend = ['季節の花', '純喫茶店', 'どら焼き', '風見書店'][index]
  const pennant = [...legend].map((character) =>
    painted(180, 228, (c) => {
      c.fillStyle = bg
      c.fillRect(0, 0, 180, 228)
      c.fillStyle = fg
      c.fillRect(0, 202, 180, 5)
      c.fillRect(0, 215, 180, 2)
      c.lineWidth = 5
      c.strokeStyle = fg
      c.beginPath()
      c.arc(90, 103, 66, 0, 2 * pi)
      c.stroke()
      label(c, character, 90, 107, 91, fg, true)
      for (let y = 0; y < 228; y += 4) {
        c.fillStyle = '#37231915'
        c.fillRect(0, y, 180, 1)
      }
      const shade = c.createLinearGradient(0, 0, 180, 0)
      for (let i = 0; i <= 12; i++) {
        shade.addColorStop(i / 12, i % 4 === 2 ? '#fff2' : i % 3 === 0 ? '#210d1044' : '#210d1000')
      }
      c.fillStyle = shade
      c.fillRect(0, 0, 180, 228)
    }),
  )
  return { sign, banner, menu, bg, fg, display, pennant }
}

export const buildTown: WorldPart = (root, block) => {
  let seed = 27893
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)]
  const box = new BoxGeometry(),
    plane = new PlaneGeometry()
  const ball = new IcosahedronGeometry(0.5, 0),
    pot = new CylinderGeometry(0.5, 0.34, 1, 10)
  const round = new CylinderGeometry(0.5, 0.5, 1, 12),
    tire = new TorusGeometry(0.311, 0.023, 5, 24)
  const bun = new IcosahedronGeometry(0.5, 1)
  const cedar = painted(224, 512, (c) => {
    c.fillStyle = '#e2d8d2'
    c.fillRect(0, 0, 224, 512)
    for (let i = 0; i < 137; i++) {
      c.strokeStyle = i % 3 ? '#50332225' : '#fff8ee83'
      c.lineWidth = 0.6 + (i % 5) * 0.29
      c.beginPath()
      for (let j = 0; j <= 32; j++) {
        const x = i * 1.7 + 3.5 * Math.sin(j * 0.2 + i * 0.12) + Math.cos(j * 0.45 + i * 3.74)
        c.lineTo(x, j * 16)
      }
      c.stroke()
    }
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#54362128'
      c.beginPath()
      c.ellipse(50 + i * 44, 58 + ((i * 287) % 375), 4 + i, 23, 0.08, 0, pi * 2)
      c.fill()
    }
  })
  const gable = new BufferGeometry()
  gable.setAttribute('position', new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0], 3))
  gable.computeVertexNormals()
  const hip = new BufferGeometry()
  hip.setAttribute(
    'position',
    new Float32BufferAttribute(
      [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.285, 1, -0.5, -0.5, 0, 0.5, 0.285, 1, -0.5, -0.285, 1, -0.5],
      3,
    ),
  )
  hip.computeVertexNormals()
  const roofMap = roofPattern(),
    windows = [0, 1, 2].map(windowPattern)
  const fan = painted(128, 128, (c) => {
    c.fillStyle = white
    c.fillRect(0, 0, 128, 128)
    circle(c, 64, 64, 61, '#515e63')
    for (let i = 0; i < 5; i++) {
      c.translate(64, 64)
      c.rotate((i * 2 * pi) / 5)
      circle(c, 0, 34, 17, '#798689')
      c.resetTransform()
    }
    for (let i = 0; i < 16; i++) {
      c.fillStyle = '#c4c6bd'
      c.fillRect(0, i * 8, 128, 2)
      c.fillRect(i * 8, 0, 2, 128)
    }
    circle(c, 64, 64, 10, '#dfe1d8')
  })
  const masonry = painted(1024, 128, (c) => {
    c.fillStyle = '#aeafaa'
    c.fillRect(0, 0, 1024, 128)
    for (let y = 0; y < 5; y++)
      for (let x = 0; x < 20; x++) {
        c.fillStyle = y === 0 ? '#c6c1b6' : '#d5d0c7'
        c.fillRect(x * 51.2 + 1, 25.6 * y + 1, 49, 23.5)
        if (y === 1 && x % 4 === 1) {
          c.fillStyle = '#626468'
          c.fillRect(x * 51.2 + 8, 32, 34, 12)
        }
      }
  })
  const frame = new Object3D(),
    detail = new Object3D()
  const batches = new Map<
    string,
    { geo: BufferGeometry; tex: CanvasTexture | null; ms: Matrix4[]; colors: Color[] }
  >()
  function at(x: number, z: number, yaw = 0) {
    frame.position.set(x, 0, z)
    frame.rotation.y = yaw
    frame.updateMatrix()
  }
  function solid(
    geo: BufferGeometry,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: Paint,
    rx = 0,
    ry = 0,
    rz = 0,
    tint = '#ffffff',
  ) {
    const tex = typeof paint === 'string' ? null : paint
    const key = geo.id + '-' + (tex?.id || 0)
    let b = batches.get(key)
    if (!b) {
      b = { geo, tex, ms: [], colors: [] }
      batches.set(key, b)
    }
    detail.position.set(x, y, z)
    detail.scale.set(w, h, d)
    detail.rotation.set(rx, ry, rz, 'YXZ')
    detail.updateMatrix()
    b.ms.push(new Matrix4().multiplyMatrices(frame.matrix, detail.matrix))
    b.colors.push(new Color(typeof paint === 'string' ? paint : tint))
  }
  function cube(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    p: Paint,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    solid(box, x, y, z, w, h, d, p, rx, ry, rz)
  }
  function card(x: number, y: number, z: number, w: number, h: number, p: Paint, yaw = 0, tilt = 0) {
    solid(plane, x, y, z, w, h, 1, p, tilt, yaw)
  }
  function obstruct(x: number, z: number, w: number, d: number, h: number) {
    const m = frame.matrix.elements
    const flip = Math.abs(m[0]) < 0.5
    block(m[12] + x * m[0] + z * m[8], m[14] + x * m[2] + z * m[10], flip ? d : w, flip ? w : d, h)
  }
  function flowers(x: number, z: number, y: number, size: number, full: boolean) {
    const shade = pick(['#de7962', '#b85d40', '#e1ac6a', '#7599ac', paper])
    solid(pot, x, y + size * 0.45, z, size, size * 0.9, size, shade)
    solid(round, x, y + size * 0.86, z, size * 1.1, size * 0.14, size * 1.1, shade)
    for (let i = 0; i < (full ? 7 : 3); i++) {
      const a = 2.4 * i,
        dx = x + Math.cos(a) * size * 0.32,
        dz = z + Math.sin(a) * size * 0.32
      const top = y + size * (1.16 + random() * 0.56)
      solid(
        ball,
        dx,
        top,
        dz,
        size * 0.66,
        size * 0.98,
        size * 0.69,
        pick(['#608737', '#78a647', '#9abe41']),
        0.4 * Math.sin(a),
        0,
        -0.4 * Math.cos(a),
      )
      solid(
        ball,
        dx,
        top + 0.41 * size,
        dz,
        size * 0.4,
        size * 0.4,
        size * 0.4,
        pick(['#ff7c80', '#ffdee4', '#ffd441', '#ff9370', white]),
      )
    }
  }
  function balcony(w: number, z: number, h: number, detailed: boolean) {
    cube(0, h, z + 0.45, w, 0.19, 1.07, white)
    cube(0, h - 0.075, z + 0.45, w + 0.04, 0.07, 1.12, ink)
    const rail = pick(['#585358', '#7c6456', '#526065'])
    if (detailed) {
      for (let i = 0; i <= 22; i++)
        cube((i / 22 - 0.5) * (w - 0.06), h + 0.56, z + 0.95, 0.033, 1, 0.035, rail)
      cube(0, h + 0.23, z + 0.95, w, 0.04, 0.05, rail)
      cube(0, h + 0.74, z + 0.95, w, 0.035, 0.045, rail)
    } else {
      cube(0, h + 0.53, z + 0.94, w, 0.94, 0.12, pick([paper, '#ddad7b', '#afbfc8']))
    }
    cube(0, h + 1.06, z + 0.95, w + 0.08, 0.075, 0.08, rail)
    for (const side of [-1, 1]) {
      cube(side * (w / 2 - 0.05), h + 0.54, z + 0.48, 0.1, 1, 0.94, white)
      cube(side * (w / 2 - 0.05), h + 1.06, z + 0.48, 0.12, 0.08, 1, rail)
    }
    if (random() < 0.42) {
      const quilt = pick(['#eb9780', '#97c7ca', '#93bce9', '#fff1d7'])
      cube(0.73, h + 0.68, z + 0.99, 1.31, 0.89, 0.17, quilt)
      cube(0.73, h + 0.31, z + 1.08, 1.32, 0.09, 0.03, white)
      cube(0.73, h + 0.47, z + 1.08, 1.32, 0.025, 0.03, white)
    } else if (detailed) {
      flowers(w * 0.33, z + 0.51, h + 0.11, 0.58, false)
      flowers(w * 0.22, z + 0.52, h + 0.11, 0.41, false)
    }
  }
  function glazed(x: number, y: number, z: number, w: number, h: number, side = 0) {
    const a = (side * pi) / 2
    const dx = Math.sin(a),
      dz = Math.cos(a)
    cube(x, y, z, w + 0.13, h + 0.12, 0.13, wood, 0, a)
    card(x + dx * 0.073, y, z + dz * 0.073, w, h, pick(windows), a)
    cube(x + dx * 0.045, y - h * 0.5 - 0.048, z + dz * 0.045, w + 0.24, 0.082, 0.26, '#baa99a', 0, a)
  }
  function gableRoof(w: number, d: number, h: number, rise: number, color: string) {
    const r = d / 2 + 0.52,
      slope = Math.atan2(rise, r),
      length = Math.hypot(rise, r)
    for (const s of [-1, 1]) {
      const tilt = s * slope
      solid(gable, (s * w) / 2, h, 0, d, rise, 1, color, 0, (s * pi) / 2)
      cube(0, h + rise / 2 - 0.09, (s * r) / 2, w + 0.79, 0.13, length, ink, tilt)
      solid(box, 0, h + rise / 2, (s * r) / 2, w + 0.93, 0.13, length + 0.03, roofMap, tilt, 0, 0, color)
      cube(0, h, s * r, w + 0.96, 0.17, 0.17, color)
      cube(0, h - 0.14, s * (r - 0.025), w + 0.91, 0.11, 0.12, ink)
      for (const edge of [-1, 1])
        cube(edge * (w / 2 + 0.44), h + rise / 2, (s * r) / 2, 0.13, 0.24, length + 0.1, color, tilt)
    }
    cube(0, h + rise + 0.033, 0, w + 1.08, 0.23, 0.26, color)
    cube(0, h + rise + 0.137, 0, w + 1.1, 0.055, 0.16, '#8b8583')
  }
  function antenna(x: number, y: number, z: number) {
    cube(x, y + 0.71, z, 0.038, 1.51, 0.038, ink)
    cube(x, y + 1.45, z, 1.22, 0.043, 0.038, ink)
    for (let i = 0; i < 6; i++) cube(x - 0.51 + i * 0.2, y + 1.48, z, 0.025, 0.026, 0.65 + i * 0.052, ink)
  }
  // A low hipped roof with a seam folded over each corner. The horizontal runs
  // shrink together, so the eave can double as the canopy below an inset storey.
  function hipRoof(w: number, d: number, y: number, rise: number, col: string) {
    const t = 0.215
    for (let face = 0; face < 4; face++) {
      const angle = (face * pi) / 2
      const span = face % 2 ? d : w
      const run = (face % 2 ? w : d) * t
      const x = Math.sin(angle),
        z = Math.cos(angle)
      const r = run * (0.5 / t - 0.5)
      solid(hip, x * r, y, z * r, span, rise, run, col, 0, angle)
      cube(x * (r + run / 2), y - 0.06, z * (r + run / 2), span + 0.075, 0.149, 0.109, col, 0, angle)
      cube(x * (r + run / 2 - 0.035), y - 0.167, z * (r + run / 2 - 0.035), span, 0.081, 0.084, ink, 0, angle)
      const count = Math.round(span / 0.526)
      for (let i = 0; i <= count; i++) {
        const edge = span * (i / count - 0.5)
        const dx = edge * 2 * t
        const slope = Math.hypot(dx, run)
        cube(
          x * r + z * (edge - dx / 2),
          y + 0.018 + rise / 2,
          z * r - x * (edge - dx / 2),
          i % count ? 0.037 : 0.088,
          0.055,
          Math.hypot(slope, rise) + 0.044,
          i % count ? '#968ba4' : '#665874',
          Math.atan2(rise, slope),
          angle + Math.atan2(dx, run),
        )
      }
    }
    cube(0, y + rise, 0, w * (1 - 2 * t), 0.126, d * (1 - 2 * t), col)
  }
  // Distinct silhouettes seen from the vacant lot. The western neighbour has
  // matching white bargeboards on both storeys, the eastern one has metal hips.
  function acrossTheLot(x: number, z: number) {
    const west = x < 45
    const w = west ? 7.56 : 8.62,
      d = 7.247
    const roof = west ? '#6789a4' : '#81758e'
    at(x, z)
    cube(0, 0.184, 0, w + 0.118, 0.368, d + 0.118, '#aaa69b')
    cube(0, 1.608, 0, w, 2.511, d, west ? '#f9f4e6' : '#fff1d9')
    obstruct(0, 0, w, d, 7.56)
    for (let floor = 0; floor < 2; floor++) {
      const width = w - floor * 1.697,
        depth = d - floor * 1.153
      const y = 2.918 + floor * 3.024
      if (floor === 1) cube(0, 4.381, 0, width, 3.04, depth, west ? '#fff6e2' : '#fcead4')
      if (west) {
        at(x, z, pi / 2)
        gableRoof(depth, width, y, 1.565, roof)
        at(x, z)
        solid(gable, 0, y, depth / 2 + 0.013, width, 1.515, 1, white)
        for (const s of [-1, 1]) {
          const span = width / 2 + 0.52
          cube(
            (s * span) / 2,
            y + 0.636,
            depth / 2 + 0.456,
            Math.hypot(span, 1.565),
            0.166,
            0.127,
            white,
            0,
            0,
            -s * Math.atan2(1.565, span),
          )
        }
      } else hipRoof(width + 0.982, depth + 1.06, y, 0.93, roof)
      const gy = y - (west ? 1.213 : 1.39)
      const front = depth / 2
      const center = west ? 0 : -0.864
      const ww = west ? 2.09 : 2.277
      glazed(center, gy, front, ww, 1.499)
      cube(center, gy + 0.866, front + 0.211, ww + 0.478, 0.086, 0.549, roof, 0.135)
      if (west) {
        cube(center, gy, front + 0.099, ww, 0.052, 0.078, '#ad9575')
        for (const s of [-1, 1]) {
          cube(s * (ww / 2 + 0.677), gy, front + 0.059, 1.077, 1.589, 0.104, '#e9d5bc')
          for (let i = -4; i <= 4; i++)
            cube(s * (ww / 2 + 0.677) + i * 0.117, gy, front + 0.121, 0.029, 1.539, 0.029, '#fff1df')
        }
      } else {
        cube(0.925, gy, front + 0.074, 1.213, 1.644, 0.13, '#b89b6b')
        cube(0.925, gy, front + 0.147, 1.109, 1.541, 0.056, '#ffe6a5')
      }
      for (const s of [-1, 1]) {
        glazed((s * width) / 2, gy, 0.984, 1.543, 1.248, s)
        glazed((s * width) / 2, gy, -1.208, 1.195, 1.13, s)
        glazed(s * width * 0.219, gy, -front, 1.79, 1.296, 2)
      }
    }
    streetWall(w, 5.32, true)
    flowers(-w * 0.323, 4.21, 0, 0.624, true)
  }
  function shop(kind: number, w: number, z: number) {
    const { sign, banner, menu, bg, fg, display, pennant } = shopArt(kind)
    const bamboo = '#c69763'
    cube(0, 0.13, z + 0.1, w + 0.1, 0.26, 0.35, wood)
    cube(0, 1.39, z + 0.07, w - 0.36, 2.44, 0.17, '#47332a')
    cube(0, 0.44, z + 0.19, w - 0.3, 0.64, 0.09, bamboo)
    for (const s of [-1, 1]) {
      const paneWidth = w / 2 - 1.32
      const px = s * (1.01 + paneWidth / 2)
      card(px, 1.56, z + 0.167, paneWidth, 1.66, display)
      for (let i = 0; i <= 3; i++) {
        cube(px + paneWidth * (i / 3 - 0.5), 1.59, z + 0.19, 0.064, 1.76, 0.082, wood)
      }
      cube(px, 2.16, z + 0.2, paneWidth, 0.05, 0.075, wood)
      cube(px, 0.77, z + 0.25, paneWidth + 0.2, 0.09, 0.32, wood)
      cube(s * 0.49, 1.22, z + 0.175, 0.94, 2.26, 0.075, bg)
      card(s * 0.49, 1.41, z + 0.22, 0.8, 1.76, windows[0])
      cube(s * 0.1, 1.11, z + 0.252, 0.044, 0.43, 0.07, '#ffdd92')
      solid(box, s * (w / 2 - 0.19), 1.4, z + 0.115, 0.26, 2.81, 0.29, cedar, 0, 0, 0, '#c27945')
      for (let i = 0; i < 7; i++)
        cube(px + ((i - 3) * paneWidth) / 7, 0.43, z + 0.249, 0.039, 0.56, 0.04, wood)
      // A shaded strip below the shop window grounds the display.
      cube(px, 0.685, z + 0.244, paneWidth, 0.053, 0.043, '#644332')
    }
    cube(0, 0.065, z + 0.48, 2.14, 0.13, 0.63, '#d5cabc')
    cube(0, 3.23, z + 0.095, w + 0.05, 0.97, 0.23, wood)
    card(0, 3.23, z + 0.222, 4.86, 0.91, sign)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        cube(s * (2.58 + i * 0.32), 3.23, z + 0.23, 0.11, 0.84, 0.06, bamboo)
      }
    }
    // Projecting fabric banner is legible along the street from both ends.
    const bx = kind % 2 ? w / 2 - 0.37 : -w / 2 + 0.37
    cube(bx, 4, z + 0.69, 0.055, 0.05, 1.42, ink)
    cube(bx, 3.6, z + 0.12, 0.06, 1, 0.12, ink)
    cube(bx, 3.18, z + 0.95, 0.05, 1.58, 0.813, bg)
    for (const s of [-1, 1]) card(bx + s * 0.032, 3.18, z + 0.95, 0.8, 1.57, banner, (s * pi) / 2)
    const awning = kind === 0 ? '#459478' : kind === 1 ? '#ed5953' : kind === 2 ? '#df8336' : '#336692'
    for (let i = 0; i < 27; i++) {
      const stripe = i % 2 === 0 ? awning : fg
      const xx = ((i - 13) * w) / 27
      cube(xx, 2.555, z + 0.71, w / 27, 0.058, 1.175, stripe, 0.33)
      cube(xx, 2.295, z + 1.26, w / 27, 0.188, 0.048, stripe)
      solid(round, xx, 2.21, z + 1.26, w / 27, 0.048, 0.175, stripe, pi / 2)
    }
    for (const s of [-1, 1]) {
      cube(s * (w / 2 - 0.23), 2.15, z + 0.7, 0.035, 0.043, 1.23, ink, -0.37)
      cube(s * (w / 2 - 0.23), 2.36, z + 0.69, 0.036, 0.038, 1.2, ink)
      const edge = s * (w / 2 - 0.23)
      cube(edge, 1.612, z + 0.364, 0.041, 0.931, 0.038, ink)
      solid(round, edge, 1.747, z + 0.364, 0.21, 0.277, 0.21, '#ffdfa2')
      for (const y of [1.604, 1.896]) solid(round, edge, y, z + 0.364, 0.224, 0.045, 0.224, ink)
      solid(pot, edge, 1.948, z + 0.364, 0.104, 0.093, 0.269, ink)
    }
    // Noren panels hang individually, clear of a standing visitor.
    cube(0, 2.315, z + 0.484, 2.427, 0.046, 0.046, wood)
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.525
      const tilt = 0.064 + 0.042 * Math.sin(i * 1.7)
      cube(x, 1.975, z + 0.496, 0.508, 0.663, 0.014, bg, -tilt)
      card(x, 1.975, z + 0.505, 0.508, 0.661, pennant[i], 0, -tilt)
      for (const s of [-1, 1]) cube(x + s * 0.18, 2.304, z + 0.479, 0.055, 0.089, 0.064, bg)
    }
    // Hinged chalkboard, facing passing pedestrians.
    const mx = -Math.sign(bx) * 2.65
    cube(mx, 0.54, z + 1.28, 0.075, 1.07, 0.83, wood, 0, 0, -0.19)
    cube(mx + 0.21, 0.54, z + 1.28, 0.075, 1.07, 0.83, wood, 0, 0, 0.19)
    for (const s of [-1, 1]) {
      solid(plane, mx + 0.105 + s * 0.165, 0.566, z + 1.28, 0.71, 0.89, 1, menu, -0.19, (pi / 2) * s)
    }
    obstruct(mx + 0.1, z + 1.28, 0.51, 0.84, 1.05)
    if (kind === 0) {
      // Tiered flower buckets and stepped wooden crates.
      for (const s of [-1, 1]) {
        const width = 2.62
        for (let k = 0; k < (s === -1 ? 2 : 1); k++) {
          const center = z + 0.56 + k * 0.63
          const top = 0.43 - k * 0.28
          cube(s * 2.5, top / 2, center, width, top, 0.58, bamboo)
          cube(s * 2.5, top * 0.7, center + 0.3, width, 0.042, 0.026, wood)
          for (let i = 0; i < 5; i++)
            flowers(s * 2.5 + (i - 2) * 0.52, center, top, 0.42 + random() * 0.08, true)
        }
        obstruct(s * 2.5, z + (s === -1 ? 0.84 : 0.54), width, s === -1 ? 1.35 : 0.7, 1.4)
      }
      for (let i = 0; i < 3; i++) {
        cube(1.64 + i * 0.88, 2.07, z + 0.52, 0.016, 0.95, 0.016, wood)
        flowers(1.64 + i * 0.88, z + 0.52, 1.49, 0.32, true)
      }
    } else if (kind === 1) {
      // A string of paper lanterns below the striped awning.
      for (let i = 0; i < 5; i++) {
        const x = -3.36 + i * 1.68
        if (i === 2) continue
        cube(x, 2.22, z + 0.72, 0.017, 0.59, 0.017, ink)
        solid(round, x, 1.976, z + 0.72, 0.255, 0.36, 0.255, i % 2 === 0 ? '#ee4b31' : paper)
        for (const s of [-1, 1]) solid(round, x, 1.976 + s * 0.183, z + 0.72, 0.185, 0.047, 0.185, ink)
        solid(round, x, 1.976, z + 0.72, 0.26, 0.036, 0.26, '#ffce75')
      }
      // Bistro seats in the window and a mint green soda float on the table.
      solid(round, 2.52, 0.73, z + 0.97, 0.87, 0.076, 0.87, bamboo)
      solid(round, 2.52, 0.36, z + 0.97, 0.074, 0.72, 0.074, ink)
      solid(round, 2.52, 0.823, z + 0.97, 0.175, 0.16, 0.175, '#65ddbc')
      solid(ball, 2.52, 0.957, z + 0.97, 0.174, 0.17, 0.174, paper)
      solid(ball, 2.568, 1.027, z + 0.97, 0.069, 0.065, 0.069, '#eb3727')
      cube(2.434, 0.967, z + 0.97, 0.012, 0.216, 0.012, '#ee6555', 0, 0, 0.25)
      for (const x of [1.8, 3.24]) {
        solid(round, x, 0.47, z + 0.98, 0.45, 0.078, 0.45, bg)
        solid(round, x, 0.23, z + 0.98, 0.066, 0.46, 0.066, ink)
        solid(round, x, 0.041, z + 0.98, 0.29, 0.082, 0.29, ink)
      }
      obstruct(2.52, z + 0.97, 1.85, 0.89, 0.8)
      flowers(-1.52, z + 0.65, 0, 0.6, true)
      flowers(-3.45, z + 0.72, 0, 0.54, true)
      obstruct(-2.49, z + 0.48, 2.5, 0.77, 1.28)
    } else {
      for (const s of [-1, 1]) {
        const center = s * 2.57
        cube(center, 0.42, z + 0.536, 2.31, 0.84, 0.68, bamboo)
        for (const y of [0.12, 0.36, 0.6, 0.84]) {
          cube(center, y, z + 0.885, 2.31, 0.036, 0.052, wood)
          for (const side of [-1, 1]) cube(center + side * 1.158, y, z + 0.536, 0.043, 0.036, 0.72, wood)
        }
        for (const side of [-1, 1]) {
          cube(center + side * 1.12, 0.44, z + 0.895, 0.08, 0.85, 0.07, wood)
          for (const y of [0.14, 0.73]) cube(center + side * 1.12, y, z + 0.935, 0.039, 0.036, 0.018, paper)
        }
        for (let i = 0; i < 8; i++) {
          const x = center + (i - 3.5) * 0.265
          if (kind === 2) {
            for (const y of [0.87, 0.998, ...((i + s) % 3 === 0 ? [1.126] : [])]) {
              const dx = x + 0.018 * Math.cos(i * 6.53 + y * 22)
              const dz = z + 0.578 + 0.036 * Math.cos(i * 7 + y * 25)
              solid(bun, dx, y, dz, 0.264, 0.066, 0.251, '#ffbf59')
              solid(round, dx, y + 0.037, dz, 0.223, 0.04, 0.223, '#753120')
              solid(bun, dx, y + 0.068, dz, 0.252, 0.08, 0.25, pick(['#c26d2c', '#df842c', '#d3803a']))
            }
          } else {
            const cover = pick(['#6394bc', '#efbd4f', '#b84e3d', '#59826c', '#eb9585'])
            const depth = z + 0.575 + 0.041 * Math.sin(i * 3.21)
            cube(x, 1.018, depth, 0.249, 0.355, 0.081, cover, 0.21)
            cube(x, 1.072, depth + 0.043, 0.195, 0.073, 0.008, paper, 0.21)
            cube(x, 1.074, depth + 0.049, 0.142, 0.013, 0.008, cover, 0.21)
            cube(x, 0.922, depth + 0.028, 0.151, 0.073, 0.008, '#ffceb2', 0.21)
            for (let j = 0; j < 3; j++)
              cube(x, 0.897 + j * 0.086, depth - 0.154, 0.238, 0.077, 0.206, j === 1 ? paper : cover)
          }
        }
        const tag = painted(240, 92, (c) => {
          c.fillStyle = '#fff8d6'
          c.fillRect(0, 0, 240, 92)
          label(
            c,
            kind === 2 ? (s < 0 ? 'つぶあん' : 'こしあん') : s < 0 ? '新刊' : 'まんが',
            120,
            49,
            50,
            bg,
            true,
          )
        })
        cube(center, 0.625, z + 0.936, 0.751, 0.293, 0.034, bg)
        card(center, 0.624, z + 0.958, 0.702, 0.262, tag)
        obstruct(center, z + 0.56, 2.34, 0.71, 1.15)
      }
    }
  }

  function entrance(w: number, z: number, h: number, detailed: boolean) {
    const door = -w * 0.29,
      wx = w * 0.148
    cube(door, 1.21, z + 0.05, 1.39, 2.36, 0.11, ink)
    cube(door, 1.22, z + 0.12, 1.25, 2.21, 0.068, wood)
    cube(door - 0.37, 1.33, z + 0.16, 0.34, 1.82, 0.035, '#75929a')
    for (let i = 0; i < 4; i++) cube(door - 0.37, 0.68 + 0.42 * i, z + 0.188, 0.34, 0.036, 0.043, '#a6704e')
    cube(door + 0.43, 1.07, z + 0.21, 0.054, 0.51, 0.07, '#f5cd83')
    cube(door, 0.096, z + 0.43, 1.85, 0.192, 0.86, '#cebcab')
    cube(door, 2.486, z + 0.41, 2.1, 0.14, 1.035, ink, 0.073)
    cube(door, 2.393, z + 0.34, 1.97, 0.064, 0.94, white, 0.073)
    cube(door + 0.84, 1.995, z + 0.113, 0.17, 0.272, 0.18, '#ffdf96')
    glazed(wx, 1.54, z, 3.23, 1.49)
    cube(wx, 2.46, z + 0.192, 3.68, 0.11, 0.59, ink, 0.145)
    if (detailed) {
      for (const s of [-1, 1])
        for (let i = 0; i < 4; i++) {
          cube(wx + s * (1.74 + 0.105 * i), 1.54, z + 0.066, 0.099, 1.57, 0.086, '#826e5d')
        }
      cube(w * 0.5 - 0.16, h * 0.5, z + 0.091, 0.077, h, 0.084, '#998e80')
      cube(w * 0.5 - 0.16, h - 0.12, z + 0.317, 0.075, 0.068, 0.51, '#998e80', 0.32)
      // Outdoor air conditioner with fan cage, cover and drain.
      cube(w * 0.365, 0.422, z + 0.261, 0.97, 0.68, 0.41, '#e5e4db')
      card(w * 0.365 - 0.126, 0.422, z + 0.475, 0.582, 0.582, fan)
      cube(w * 0.365 + 0.272, 0.515, z + 0.47, 0.153, 0.059, 0.029, '#5d91b7')
      cube(w * 0.365, 0.077, z + 0.26, 1.07, 0.14, 0.49, '#bcb5a6')
      obstruct(w * 0.365, z + 0.25, 1.05, 0.5, 0.81)
    }
    obstruct(door, z + 0.35, 1.8, 0.77, 0.19)
  }

  function streetWall(w: number, z: number, detail: boolean, timber = false) {
    const x = 0.134 * w,
      width = w * 0.67
    const h = timber ? 1.59 : 0.94 + random() * 0.4
    cube(x, h * 0.5, z, width, h, 0.173, '#c3baae')
    // Vertical cedar boards framed by railings, modelled after the timber fences in
    // the supplied neighbourhood stills. The rail and cap stand proud of each board.
    if (timber) {
      const n = Math.ceil(width / 0.208)
      for (let i = 0; i < n; i++) {
        const pos = x + width * ((i + 0.5) / n - 0.5)
        solid(
          box,
          pos,
          0.822,
          z,
          width / n - 0.005,
          1.466,
          0.212,
          cedar,
          0,
          0,
          0,
          ['#d29b66', '#bc8557', '#c48352', '#dfa371', '#c08955'][i % 5],
        )
      }
      for (const y of [0.184, 1.073, 1.485]) cube(x, y, z + 0.126, width, 0.091, 0.064, '#815238')
      for (let i = 0; i < 7; i++) {
        const pos = x + (width - 0.145) * (i / 6 - 0.5)
        solid(box, pos, 0.86, z + 0.174, 0.122, 1.43, 0.068, cedar, 0, 0, 0, '#a0663f')
        for (const y of [0.184, 1.485]) cube(pos, y, z + 0.215, 0.031, 0.032, 0.014, '#5a4038')
      }
      cube(x, h, z + 0.072, width + 0.039, 0.071, 0.324, '#845537')
      cube(x, 0.092, z + 0.075, width, 0.117, 0.303, '#604238')
    } else card(x, h * 0.5, z + 0.092, width, h, masonry)
    cube(x, h + 0.023, z, width + 0.077, 0.093, 0.218, '#8f8e8b')
    const post = x - width * 0.5 - 0.163
    cube(post, 0.712, z, 0.36, 1.424, 0.333, '#c1b3a6')
    cube(post, 1.45, z, 0.412, 0.072, 0.381, '#75716d')
    cube(post, 1.04, z + 0.19, 0.37, 0.29, 0.135, '#b9422d')
    cube(post, 1.12, z + 0.265, 0.26, 0.042, 0.026, '#462b26')
    cube(post, 1.282, z + 0.171, 0.242, 0.094, 0.028, ink)
    obstruct(x - 0.17, z, width + 0.39, 0.4, timber ? 1.695 : 1.46)
    if (detail) {
      flowers(-w * 0.442, z - 0.23, 0, 0.48, true)
      obstruct(-w * 0.442, z - 0.23, 0.57, 0.57, 0.87)
    }
    if (random() < 0.7) {
      const n = detail ? 12 : 7
      cube(x, h * 0.75, z - 0.47, width - 0.19, h * 0.79, 0.7, '#658235')
      for (let i = 0; i < n; i++) {
        const s = 1 + random() * 0.52
        solid(
          ball,
          x + (i / (n - 1) - 0.5) * (width - 0.6),
          h * 0.98,
          z - 0.5,
          s,
          s * 1.03,
          0.96,
          pick(['#719237', '#8fac3b', '#94ac44', '#71a841']),
          0,
          random(),
          random(),
        )
      }
      obstruct(x, z - 0.47, width, 1, 1.5)
    }
  }

  function bicycle(x: number, z: number, color: string) {
    const rim = '#9da7a8',
      rubber = '#333941'
    for (const side of [-1, 1]) {
      const axis = z + side * 0.523
      solid(tire, x, 0.389, axis, 1, 1, 1, rubber, 0, pi / 2)
      solid(round, x, 0.389, axis, 0.063, 0.121, 0.063, rim, 0, 0, pi / 2)
      for (let i = 0; i < 8; i++) cube(x, 0.389, axis, 0.009, 0.604, 0.009, rim, (i * pi) / 8)
    }
    const bar = (y1: number, z1: number, y2: number, z2: number, paint: string) => {
      const dy = y2 - y1,
        dz = z2 - z1
      cube(x, (y1 + y2) / 2, z + (z1 + z2) / 2, 0.038, Math.hypot(dy, dz), 0.038, paint, Math.atan2(dz, dy))
    }
    bar(0.39, -0.523, 0.323, -0.032, rim)
    bar(0.39, -0.523, 0.83, -0.179, color)
    bar(0.323, -0.032, 0.92, -0.198, color)
    bar(0.323, -0.032, 0.8, 0.378, color)
    bar(0.746, -0.155, 0.8, 0.378, color)
    bar(0.39, 0.523, 1.11, 0.289, color)
    bar(1.11, 0.289, 1.11, 0.164, rim)
    cube(x, 1.11, z + 0.164, 0.54, 0.037, 0.038, rim)
    for (const side of [-1, 1]) cube(x + side * 0.224, 1.11, z + 0.116, 0.047, 0.044, 0.16, rubber)
    cube(x, 0.928, z - 0.193, 0.178, 0.064, 0.247, wood)
    cube(x, 0.766, z - 0.491, 0.201, 0.036, 0.361, rim)
    solid(round, x, 0.323, z - 0.032, 0.211, 0.056, 0.211, ink, 0, 0, pi / 2)
    for (const side of [-1, 1])
      cube(x + side * 0.083, 0.323 + side * 0.08, z - 0.032, 0.14, 0.034, 0.068, rubber)
    // Woven basket above the front wheel.
    solid(pot, x, 0.905, z + 0.551, 0.325, 0.24, 0.325, '#b48452')
    for (let i = 0; i < 3; i++) {
      solid(round, x, 0.807 + i * 0.104, z + 0.551, 0.247 + i * 0.046, 0.023, 0.247 + i * 0.046, '#e0bc84')
    }
    obstruct(x, z, 0.54, 1.71, 1.16)
  }

  function clothesline(x: number, h: number, side: number) {
    for (const s of [-1, 1]) {
      cube(x + side * 0.31, h + 2.32, 1.35 + s * 1.44, 0.67, 0.043, 0.043, ink)
      cube(x + side * 0.228, h + 2.13, 1.35 + s * 1.44, 0.612, 0.042, 0.041, ink, 0, 0, side * 0.65)
    }
    cube(x + side * 0.566, h + 2.35, 1.35, 0.043, 0.041, 3.21, '#b4b7bc')
    for (let i = 0; i < 4; i++) {
      const z = 1.35 + (i - 1.5) * 0.68
      const color = [white, '#f9ab8c', '#7fa8c4', paper][i]
      cube(x + side * 0.566, h + 1.986, z, 0.041, 0.702, 0.439, color)
      if (i % 2 === 1) {
        cube(x + side * 0.566, h + 2.245, z, 0.049, 0.197, 0.643, color)
      } else {
        cube(x + side * 0.566, h + 1.721, z, 0.045, 0.036, 0.442, '#87b5c4')
      }
      for (const s of [-1, 1])
        cube(x + side * 0.566, h + 2.334, z + s * 0.169, 0.071, 0.083, 0.035, '#a08654')
    }
  }

  function house(x: number, z: number, yaw: number, shopType: number) {
    if (x > 37 && Math.abs(z - 20.86) < 0.01) return acrossTheLot(x, z)
    const nobi = Math.abs(x + 9.14) < 0.01 && Math.abs(z + 39.14) < 0.01
    at(x, z, nobi ? 0 : yaw)
    if (nobi)
      return nobiResidence({ cube, card, solid, gable, obstruct, painted, label, flowers, glazed, antenna })
    const isShop = shopType >= 0
    const near = Math.abs(x) < 23 && Math.abs(z) < 28
    const w = isShop ? 8.29 : 7.54 + random() * 1.12
    const d = isShop ? 7.23 : 6.27 + random() * 1.35
    const front = d / 2
    const low = isShop ? 3.91 : 2.77 + random() * 0.38
    const upper = 2.63 + random() * 0.37
    const floors = isShop ? 2 : random() < 0.18 ? 1 : random() < 0.12 ? 3 : 2
    const h = low + upper * (floors - 1)
    const facade = pick([
      '#f8e5c2',
      '#f8efe0',
      '#efdfbd',
      '#f0d4ab',
      '#dce7ea',
      '#ebd5bf',
      '#c0d6d3',
      '#f1c09d',
    ])
    const upstairs = pick([paper, facade, facade, '#eeeadd', '#f7e9c9'])
    const roof = pick(['#42708a', '#ad5850', '#596f81', '#477b78', '#405877', '#616272', '#b75d43'])
    const gabled = random() < 0.76 || isShop
    const rise = gabled ? 1.14 + random() * 0.8 : 0
    const model = Math.abs(Math.round(x * 12 + z * 7)) % 12
    cube(0, 0.205, 0, w + 0.12, 0.41, d + 0.12, '#a6a4a3')
    cube(0, (low + 0.39) / 2, 0, w, low - 0.39, d, facade)
    cube(0, 0.451, 0, w + 0.055, 0.14, d + 0.055, '#b4a291')
    if (floors > 1) {
      cube(0, (h + low) / 2, 0, w, h - low, d, upstairs)
      cube(0, low, 0, w + 0.16, 0.158, d + 0.16, pick([ink, '#b08771', '#96999e']))
      if (!isShop) {
        cube(0, low - 0.024, front + 0.27, w + 0.37, 0.14, 0.68, roof, 0.108)
      }
    }
    obstruct(0, 0, w, d, h + rise + 0.18)
    if (gabled) {
      if (!isShop && model % 3 === 0) {
        at(x, z, yaw + pi / 2)
        gableRoof(d, w, h, rise, roof)
        at(x, z, yaw)
      } else gableRoof(w, d, h, rise, roof)
      if (model === 2 || model === 7) {
        // Exhaust vent and cap on the rear pitch.
        const cy = h + rise * 0.84
        cube(-2, cy, -1, 0.56, 1.16, 0.56, '#b47c63')
        cube(-2, cy + 0.635, -1, 0.43, 0.147, 0.43, ink)
        cube(-2, cy + 0.74, -1, 0.672, 0.09, 0.672, '#7a6a62')
      }
    } else {
      cube(0, h + 0.034, 0, w + 0.31, 0.23, d + 0.31, '#b7b6ad')
      for (const s of [-1, 1]) {
        cube(0, h + 0.33, s * front, w + 0.21, 0.43, 0.2, facade)
        cube((s * w) / 2, h + 0.33, 0, 0.2, 0.43, d + 0.21, facade)
      }
      cube(0.8, h + 0.67, -1, 1.84, 1.08, 1.33, '#e2ddd6')
      card(0.8, h + 0.697, -0.329, 0.92, 0.92, fan)
      if (model < 7) {
        for (const s of [-1, 1]) cube(-1.58 + s * 0.46, h + 0.49, -1.07, 0.106, 0.78, 0.94, ink)
        solid(round, -1.58, h + 1.514, -1.07, 1.63, 1.34, 1.63, '#a6b7ba')
        for (let i = 0; i < 4; i++)
          solid(round, -1.58, h + 0.928 + i * 0.39, -1.07, 1.69, 0.082, 1.69, '#e4e6de')
        solid(round, -1.58, h + 2.21, -1.07, 0.68, 0.141, 0.68, ink)
      }
    }
    if (random() < 0.63) antenna(w * 0.33, h + rise + 0.12, 0)
    if (isShop) shop(shopType, w, front)
    else entrance(w, front, low, near)
    for (let level = 0; level < floors; level++) {
      const base = level === 0 ? 0 : low + (level - 1) * upper
      if (level > 0) {
        const hasBalcony = level === 1 && (isShop || random() < 0.74)
        for (const s of [-1, 1]) {
          glazed(
            s * w * 0.218,
            base + (hasBalcony ? 1.17 : 1.45),
            front,
            w * 0.314,
            hasBalcony ? 2.085 : 1.46,
          )
        }
        if (hasBalcony) balcony(w * 0.858, front, base, near || isShop)
      }
      for (const s of [-1, 1]) {
        glazed((s * w) / 2, base + 1.53, d * 0.19, 1.81, 1.31, s)
        glazed((s * w) / 2, base + 1.67, -d * 0.235, 1.06, 0.83, s)
        cube(s * w * 0.236, base + 1.53, -front - 0.053, 2.46, 1.31, 0.108, wood)
        card(s * w * 0.236, base + 1.53, -front - 0.115, 2.33, 1.19, pick(windows), pi)
      }
    }
    if (!isShop) {
      streetWall(w, 5.32, near, model === 8 || model === 2)
      const gate = -w * 0.29
      for (let i = 0; i < 3; i++) cube(gate, 0.069, front + 1 + i * 0.36, 1.26, 0.029, 0.311, '#b9aca4')
      if (model < 4) bicycle(w * 0.5 + 0.563, 2.176, ['#9c4744', '#498979', '#436489', '#cc863c'][model])
    }
    if (floors >= 2 && model > 7) clothesline(-w / 2, low, -1)
  }

  function school(x: number, z: number) {
    at(x, z)
    const stone = '#eadfc8',
      blue = '#46748c'
    const name = painted(1024, 160, (c) => {
      c.fillStyle = '#405565'
      c.fillRect(0, 0, 1024, 160)
      c.lineWidth = 5
      c.strokeStyle = '#ffda89'
      c.strokeRect(9, 9, 1006, 142)
      label(c, '風見町立 晴空小学校', 512, 84, 84, '#ffeaad', true)
    })
    const clock = painted(256, 256, (c) => {
      c.fillStyle = stone
      c.fillRect(0, 0, 256, 256)
      circle(c, 128, 128, 125, ink)
      circle(c, 128, 128, 113, white)
      for (let i = 0; i < 12; i++) {
        c.save()
        c.translate(128, 128)
        c.rotate((pi * i) / 6)
        c.fillStyle = ink
        c.fillRect(-4, 86, 8, 20)
        c.restore()
      }
      c.lineCap = 'round'
      c.lineWidth = 10
      c.strokeStyle = ink
      c.beginPath()
      c.moveTo(98, 82)
      c.lineTo(128, 128)
      c.lineTo(194, 93)
      c.stroke()
      circle(c, 128, 128, 9, '#ce4f32')
    })
    cube(0, 0.033, 0, 22.99, 0.066, 22.99, '#e4c99e')
    cube(0, 4.68, -5.89, 18.52, 9.36, 8.64, stone)
    cube(0, 0.31, -5.89, 18.68, 0.62, 8.74, '#b9aca3')
    obstruct(0, -5.89, 18.63, 8.77, 9.7)
    for (let i = 0; i < 3; i++) {
      const h = i * 3.12
      cube(0, h + 3.012, -5.89, 19.1, 0.235, 9.32, white)
      cube(0, h + 2.895, -5.89, 18.76, 0.124, 8.98, blue)
      for (const s of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const wx = s * (2.62 + j * 1.816)
          glazed(wx, h + 1.68, -1.565, 1.726, 1.89)
          cube(wx, h + 2.071, -1.46, 1.74, 0.055, 0.055, blue)
          card(wx, h + 1.68, -10.218, 1.72, 1.89, windows[0], pi)
        }
        for (let j = 0; j < 3; j++) glazed(s * 9.26, h + 1.68, -3.39 - j * 2.38, 1.797, 1.81, s)
      }
    }
    for (let i = -2; i <= 2; i++) cube(i * 3.62, 4.67, -1.274, 0.2, 9.19, 0.328, white)
    cube(0, 5.54, -2.02, 3.86, 11.08, 4.02, stone)
    cube(0, 11.02, -2.02, 4.13, 0.224, 4.34, blue)
    card(0, 9.52, 0.013, 2.23, 2.23, clock)
    obstruct(0, -2.02, 3.86, 4.02, 11.16)
    for (let i = 0; i < 3; i++) glazed(i * 0.99 - 0.99, 5.56, 0, 0.71, 4.47)
    cube(0, 2.926, 0.72, 5.12, 0.24, 1.97, blue)
    card(0, 2.505, 0.085, 3.37, 0.523, name)
    cube(0, 0.21, 0.76, 5.14, 0.29, 2.32, '#ccc7bf')
    cube(0, 0.12, 2.05, 5.6, 0.23, 0.48, '#b2aea8')
    cube(0, 0.066, 6.745, 4.01, 0.015, 9.46, '#d1c3ac')
    for (const s of [-1, 1]) {
      glazed(s * 0.715, 1.28, 0.016, 1.26, 1.788)
      cube(s * 2.19, 1.511, 1.43, 0.255, 2.88, 0.255, stone)
      obstruct(s * 2.19, 1.43, 0.26, 0.26, 2.92)
      cube(s * 6.75, 9.57, -5.89, 5, 0.58, 8.72, stone)
      cube(s * 6.75, 9.88, -5.89, 5.08, 0.079, 8.76, blue)
      cube(s * 7, 0.48, 11.26, 8.84, 0.96, 0.28, stone)
      cube(s * 7, 0.973, 11.26, 8.94, 0.072, 0.33, ink)
      cube(s * 2.56, 1.04, 11.26, 0.56, 2.08, 0.47, stone)
      cube(s * 2.56, 2.08, 11.26, 0.65, 0.142, 0.56, ink)
      cube(s * 7, 1.58, 11.26, 8.41, 0.068, 0.061, blue)
      for (let i = 0; i < 40; i++) {
        cube(s * (2.91 + i * 0.21), 1.28, 11.26, 0.029, 0.65, 0.027, blue)
      }
      obstruct(s * 6.82, 11.26, 9.08, 0.47, 2.16)
      cube(s * 11.26, 0.48, 0, 0.25, 0.96, 22.44, stone)
      cube(s * 11.26, 0.973, 0, 0.31, 0.07, 22.44, ink)
      obstruct(s * 11.26, 0, 0.31, 22.44, 1.07)
      for (let i = 0; i < 7; i++) flowers(s * 3.19, 2 + i * 1.21, 0.066, 0.527, true)
      obstruct(s * 3.19, 5.66, 0.58, 7.86, 0.98)
      cube(s * 6.88, 0.077, 5.93, 4.86, 0.01, 0.073, white)
      for (let i = 0; i < 3; i++) {
        cube(s * 6.88, 0.079, 3.43 + i * 1.25, 4.86, 0.014, 0.073, white)
        cube(s * (4.45 + i * 2.43), 0.08, 4.68, 0.077, 0.017, 2.53, white)
      }
    }
    cube(0, 0.46, -11.26, 22.58, 0.92, 0.265, stone)
    obstruct(0, -11.26, 22.58, 0.27, 0.92)
    for (const x of [-8.5, -5.48]) {
      solid(round, x, 1.082, 8.54, 0.086, 2.04, 0.086, '#e85640')
      obstruct(x, 8.54, 0.112, 0.112, 2.15)
    }
    cube(-6.99, 2.081, 8.54, 3.14, 0.065, 0.071, blue)
    cube(-6.99, 0.307, 8.54, 3.17, 0.1, 0.105, blue)
    obstruct(-6.99, 8.54, 3.11, 0.115, 2.16)
  }

  for (const x of centers)
    for (const z of centers) {
      const kind = lot(x, z)
      if (kind === 'school') school(x, z)
      if (kind !== 'homes') continue
      at(x, z)
      cube(0, 0.028, 0, 22.99, 0.056, 22.99, pick(['#c6c3b4', '#ded6c9', '#d6cec3']))
      cube(0, 0.058, 0, 20.73, 0.01, 2.45, '#aec06d')
      cube(0, 0.059, 0, 2.58, 0.02, 22.99, '#b8b5ab')
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          const dx = x + 5.86 * sx,
            dz = z + 5.86 * sz
          const shopFront = z === 15 && Math.abs(x) === 15 && x * sx < 0
          const yaw = shopFront || random() < 0.52 ? (sx * pi) / 2 : sz > 0 ? 0 : pi
          const store = (x < 0 ? 0 : 1) + (sz < 0 ? 0 : 2)
          house(dx, dz, yaw, shopFront ? store : -1)
        }
    }
  // Batches share local geometry across the whole neighborhood. All poses are static.
  const lights: MeshLambertMaterial[] = []
  for (const b of batches.values()) {
    const material = new MeshLambertMaterial({ map: b.tex })
    if (b.tex && (b.tex.name === 'nobi-curtains' || windows.slice(1).includes(b.tex))) {
      material.emissive.set(0xffb658)
      material.emissiveMap = b.tex
      material.emissiveIntensity = 0
      lights.push(material)
    }
    if (b.geo === box) {
      // Recessed eaves and the foot of a facade get less sky light.
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying float vLocalY;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n vLocalY=position.y;',
          )
        shader.fragmentShader =
          'varying float vLocalY;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n diffuseColor.rgb *= 1.-0.21*smoothstep(.24,.51,abs(vLocalY));',
          )
      }
    }
    if (b.geo === gable) material.side = DoubleSide
    const mesh = new InstancedMesh(b.geo, material, b.ms.length)
    for (let i = 0; i < b.ms.length; i++) {
      mesh.setMatrixAt(i, b.ms[i])
      mesh.setColorAt(i, b.colors[i])
    }
    mesh.castShadow = b.geo !== plane
    mesh.receiveShadow = true
    mesh.name = 'Kazemachi • ' + b.geo.type
    root.add(mesh)
  }
  return (_time, _dt, dusk = 0) => {
    for (const m of lights) {
      m.emissiveIntensity = Math.max(0, dusk - 0.43) * (m.map?.name === 'nobi-curtains' ? 6 : 3.6)
    }
  }
}
