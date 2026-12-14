import {
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'
import { rng } from './world'

type Paint = CanvasRenderingContext2D

function paint(w: number, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d', { willReadFrequently: true })!
}
function map(c: Paint) {
  const t = new CanvasTexture(c.canvas)
  t.colorSpace = SRGBColorSpace
  t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8
  return t
}

// Layer low-frequency stains, sand-size aggregate and glints on the same surface.
function noise(c: Paint, strength: number, seed: number) {
  const r = rng(seed),
    { width: w, height: h } = c.canvas
  c.save()
  for (const step of [128, 32, 8]) {
    const layer = paint(w / step, h / step),
      pixels = layer.createImageData(w / step, h / step)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const tone = r() * 255
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = tone
      pixels.data[i + 3] = 255
    }
    layer.putImageData(pixels, 0, 0)
    c.globalAlpha = 0.065 * strength
    c.drawImage(layer.canvas, 0, 0, w, h)
  }
  c.restore()
  const image = c.getImageData(0, 0, w, h),
    d = image.data
  for (let i = 0; i < d.length; i += 4) {
    const gravel = (r() - 0.5) * 40 + (r() - 0.5) * 32 + (r() > 0.975 ? 43 : 0)
    const value = strength * gravel - (d[i] > 155 && r() < 0.07 ? 48 * strength : 0)
    d[i] += value
    d[i + 1] += value
    d[i + 2] += value
  }
  c.putImageData(image, 0, 0)
}

function path(c: Paint, points: number[][], color: string, width = 0) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  if (width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}

// Fracture a line at several scales. Fine cracks follow a preferred direction
// but never repeat the same branch or strike angle from one slab to the next.
function fissure(
  c: Paint,
  r: () => number,
  x: number,
  y: number,
  angle: number,
  len: number,
  thickness: number,
  concrete = false
) {
  const points: number[][] = [[x, y]]
  const steps = 32
  let a = angle
  for (let i = 1; i <= steps; i++) {
    a += 0.55 * (angle - a) + (r() - 0.5) * 1.85
    x += (len / steps) * Math.cos(a)
    y += (len / steps) * Math.sin(a)
    points.push([x, y])
    if (i % 8 === 3 && thickness > 1.3 && r() > 0.35)
      fissure(c, r, x, y, a + (r() > 0.5 ? 1 : -1), len * 0.29, thickness * 0.43, concrete)
  }
  c.save()
  c.translate(0.55, 1.1)
  path(c, points, concrete ? '#fff1cc69' : '#b69c804b', thickness * 1.2)
  c.restore()
  path(c, points, concrete ? '#594d4382' : '#1d1c21dc', thickness)
}

function smudge(c: Paint, x: number, y: number, w: number, h: number, color: string, angle = 0) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(w, h)
  const fade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  fade.addColorStop(0, color)
  fade.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = fade
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function asphaltWear(c: Paint) {
  const r = rng(705)
  const { width: w, height: h } = c.canvas
  for (let i = 0; i < 86; i++)
    smudge(
      c,
      r() * w,
      r() * h,
      12 + r() * 44,
      9 + r() * 119,
      r() > 0.28 ? '#221f2363' : '#ad928233',
      r() * 0.21
    )
  // Shoes and tyres wear the paint away in patches as well as single flecks.
  for (let j = 0; j < 1250; j++) {
    const x = [0.465, 4, 7.86, 8.14, 12, 15.535][Math.floor(r() * 6)] * 64 + (r() - 0.5) * 10
    const y = 190 + r() * (h - 380)
    c.fillStyle = r() > 0.43 ? '#434045c0' : '#51494a88'
    for (let i = 0; i < 13; i++) {
      c.fillRect(x + (r() - 0.5) * 6, y + (r() - 0.5) * 11, 0.4 + r() * 1.4, 0.3 + r() * 3.2)
    }
  }
  for (let i = 0; i < 95; i++) {
    const t = r() > 0.5 ? 0 : h - 174,
      x = r() * w,
      y = t + r() * 174
    c.fillStyle = '#413d4294'
    for (let j = 0; j < 35; j++)
      c.fillRect(x + (r() - 0.5) * 29, y + (r() - 0.5) * 24, 0.5 + r() * 2, 1 + r() * 3.4)
  }
  for (let i = 0; i < 92; i++)
    fissure(c, r, r() * w, r() * h, r() * Math.PI * 2, 55 + r() * 285, 0.5 + r() * 1.9)
  // Tar seams and uneven resurfacing next to the stormwater channel.
  for (const side of [0, 1]) {
    c.save()
    if (side) {
      c.translate(w, h)
      c.rotate(Math.PI)
    }
    const line = []
    for (let y = 0; y < h; y += 5) line.push([21 + Math.sin(y / 59) * 0.84 + r() * 2, y])
    path(c, line, '#1f1d21b0', 2.7)
    for (let j = 0; j < 22; j++) {
      const y = r() * h
      smudge(c, 6, y, 38, 74, '#563528a0')
      fissure(c, r, 2, y, r() - 0.5, 28 + r() * 70, 1.8)
      for (let i = 0; i < 58; i++) {
        const x = r() ** 2 * 42
        c.fillStyle = ['#211d20', '#bfaa87', '#644b38', '#9b7c50'][i % 4]
        c.fillRect(x, y + r() * 60, 1 + r() * 2, 0.4 + r() * 2)
      }
    }
    for (let y = 74; y < h; y += 127)
      path(
        c,
        [
          [0, y],
          [19, y + 0.5],
        ],
        '#231f21a1',
        1.7
      )
    c.restore()
  }
  // A scar along the coast lane that catches the sun at walking height.
  fissure(c, r, 995, 2260, 3.48, 217, 2.65)
  fissure(c, r, 853, 2224, 4.1, 173, 1.6)
  for (let i = 0; i < 16; i++)
    smudge(c, 925 + r() * 46, 2150 + r() * 82, 13 + r() * 16, 17 + r() * 10, '#231f253c')
}

function asphaltTexture(crossing: boolean) {
  const c = paint(crossing ? 512 : 1024, crossing ? 512 : 4096),
    r = rng(657)
  const w = c.canvas.width,
    h = c.canvas.height
  c.fillStyle = '#414147'
  c.fillRect(0, 0, w, h)
  c.save()
  c.scale(w / 16, h / (crossing ? 16 : 96))
  if (!crossing) {
    for (const lane of [2, 6, 10, 14]) {
      for (const sign of [-1, 1]) {
        const x = lane + 0.8 * sign
        const tire = c.createLinearGradient(x - 0.7, 0, x + 0.7, 0)
        tire.addColorStop(0, 'rgba(10,13,22,0)')
        tire.addColorStop(0.5, 'rgba(10,13,22,0.25)')
        tire.addColorStop(1, 'rgba(10,13,22,0)')
        c.fillStyle = tire
        c.fillRect(x - 0.7, 0, 1.4, 96)
      }
    }
    // Seal coats with feathered kerbs and double yellow centre lines.
    for (const [x, y, w, h] of [
      [4.3, 37, 3.36, 3.8],
      [12.13, 46, 3.2, 2.9],
      [7, 81, 4.2, 1.4],
      [1.22, 53, 2.37, 6.31],
    ]) {
      const seam = [
        [x, y],
        [x + w, y + 0.08],
        [x + w - 0.14, y + h],
        [x - 0.025, y + h - 0.04],
        [x, y],
      ]
      path(c, seam, '#26263259')
      path(c, seam, '#19191f83', 0.038)
    }
    for (const side of [0, 1]) {
      c.save()
      if (side) {
        c.translate(16, 96)
        c.rotate(Math.PI)
      }
      const gutter = c.createLinearGradient(0, 0, 0.35, 0)
      gutter.addColorStop(0, '#171319')
      gutter.addColorStop(0.24, '#5f5856')
      gutter.addColorStop(0.9, '#8b8480')
      gutter.addColorStop(1, '#564f4d')
      c.fillStyle = gutter
      c.fillRect(0, 0, 0.35, 96)
      c.fillStyle = '#ffbf2f'
      c.fillRect(7.79, 4, 0.135, 88)
      for (let y = 7; y < 89; y += 5) {
        c.fillStyle = '#28272c'
        c.fillRect(7.94, y, 0.12, 0.18)
        c.fillStyle = '#ffe782'
        c.fillRect(7.94, y + 0.02, 0.12, 0.07)
      }
      c.fillStyle = '#f9f4e6'
      c.fillRect(0.4, 4, 0.13, 88)
      for (let y = 7; y < 89; y += 9) c.fillRect(3.93, y, 0.14, 3.35)
      for (let i = 0; i < 20; i++) c.fillRect(0.58 + i * 0.757, 0.48, 0.41, 2.15)
      c.fillRect(8.3, 3.7, 7.33, 0.32)
      // Turning pockets and straight-ahead arrows.
      for (const lane of [10, 14]) {
        c.fillRect(lane - 0.135, 12, 0.27, 3.25)
        path(
          c,
          [
            [lane - 0.72, 12.54],
            [lane, 10.75],
            [lane + 0.72, 12.54],
          ],
          '#fff8e8'
        )
      }
      path(
        c,
        [
          [10, 14.8],
          [9.33, 13.65],
          [9, 13.65],
        ],
        '#fff8e8',
        0.24
      )
      path(
        c,
        [
          [9.25, 13.09],
          [8.5, 13.65],
          [9.25, 14.2],
        ],
        '#fff8e8'
      )
      // Two brake trails, strongest before the stop bar.
      const marks = c.createLinearGradient(0, 4, 0, 28)
      marks.addColorStop(0, 'rgba(17,18,24,.22)')
      marks.addColorStop(1, 'rgba(17,18,24,0)')
      c.strokeStyle = marks
      for (const tire of [0, 1.59]) {
        for (let j = 0; j < 4; j++) {
          const x = 13 + tire + j * 0.069
          c.lineWidth = 0.051
          c.beginPath()
          c.moveTo(x, 4.6)
          c.bezierCurveTo(x + 1.4, 10, x - 0.27, 16, x + 0.8, 27)
          c.stroke()
        }
      }
      for (let j = 0; j < 1100; j++) {
        c.fillStyle = '#4949515c'
        c.fillRect(r() * 16, r() * 96, r() * 0.043, r() * 0.22)
      }
      c.restore()
    }
  } else {
    for (const off of [0, 1.62]) {
      c.lineWidth = 0.23
      c.strokeStyle = '#17162042'
      c.beginPath()
      c.arc(0, 16, 9 + off, -Math.PI / 2, 0)
      c.stroke()
    }
  }
  c.restore()
  if (!crossing) asphaltWear(c)
  else for (let i = 0; i < 9; i++) fissure(c, r, r() * 512, r() * 512, r() * 6, 47 + r() * 122, 1.3)
  noise(c, 0.91, 721)
  return map(c)
}

function concrete(coast: boolean) {
  const c = paint(1024, coast ? 2048 : 1024),
    r = rng(coast ? 817 : 452)
  const { width: w, height: h } = c.canvas
  c.fillStyle = '#796f68'
  c.fillRect(0, 0, w, h)
  const tones = ['#ccc2b1', '#c4beb3', '#c7bdac', '#d1c6b4', '#b7b4a9', '#d3cab9', '#c8c1b5']
  function slab(x: number, y: number, sw: number, sh: number) {
    const light = tones[Math.floor(r() * tones.length)]
    c.fillStyle = '#efe6d3'
    c.fillRect(x + 0.7, y + 0.7, sw - 2, sh - 2)
    c.fillStyle = light
    c.fillRect(x + 2.6, y + 2.6, sw - 4.4, sh - 4.4)
    // The edges are polished but chipped and darker where grime collects.
    for (let j = 0; j < 150; j++) {
      c.fillStyle = j % 3 ? '#6a544338' : '#f2e4c144'
      c.fillRect(x + (r() > 0.5 ? sw : 0) - 1.5 + r(), y + r() * sh, 2 + r() * 4, 1 + r() * 5)
      c.fillRect(x + r() * sw, y + (r() > 0.5 ? sh : 0) - 2, 1 + r() * 5, 2 + r() * 3)
    }
    for (let j = 0; j < 11; j++) {
      const dx = x + r() * sw,
        dy = y + r() * sh
      smudge(c, dx, dy, 12 + r() * 59, 8 + r() * 43, r() > 0.2 ? '#82694d2a' : '#fff7e96c')
      if (r() < 0.22) smudge(c, dx, dy, 7, 6, '#58483855')
    }
    if (r() > 0.56) {
      c.save()
      c.beginPath()
      c.rect(x, y, sw, sh)
      c.clip()
      fissure(c, r, x + sw * r(), y, 0.56 + r() * 2, sw * (0.58 + r()), 0.7 + r() * 2, true)
      c.restore()
    }
    // Fine broom marks in the poured finish.
    c.fillStyle = '#5a56501b'
    for (let i = 0; i < 152; i++) c.fillRect(x + 5, y + r() * sh, sw - 8, 0.45)
  }
  if (coast) {
    for (let y = 0; y < h; y += 256) {
      slab(0, y, 128, 256)
      for (let i = 0; i < 4; i++) slab(256 + 192 * i, y, 192, 256)
    }
    // Terracotta running bond framed by stone borders along the promenade.
    function pavers(x: number, width: number) {
      c.fillStyle = '#877460'
      c.fillRect(x, 0, width, h)
      const brick = ['#cb8260', '#ab6148', '#b86950', '#c07554', '#bd7658', '#d78c6e', '#c48063']
      c.save()
      c.beginPath()
      c.rect(x + 6, 0, width - 12, h)
      c.clip()
      for (let row = 0; row < 120; row++) {
        const y = (row * h) / 120,
          stagger = (row % 2) * 16
        for (let j = -1; j < width / 32; j++) {
          const x0 = x + stagger + 32 * j
          c.fillStyle = brick[Math.floor(r() * brick.length)]
          c.fillRect(x0 + 0.6, y + 0.6, 31, 16)
          c.fillStyle = '#f5c6a8ae'
          c.fillRect(x0 + 1, y + 1, 30, 0.85)
          c.fillStyle = '#6b3c309c'
          c.fillRect(x0 + 1, y + 15.2, 30, 1.4)
          c.fillStyle = '#f5c6a85f'
          c.fillRect(x0 + 1, y + 1, 1, 14)
        }
      }
      c.restore()
      for (const start of [x, x + width - 7]) {
        c.fillStyle = '#675d50'
        c.fillRect(start, 0, 7, h)
        c.fillStyle = '#e6d5ad'
        c.fillRect(start + 1, 0, 5, h)
        for (let y = 0; y < h; y += 64) {
          c.fillStyle = '#9c8a74'
          c.fillRect(start + 1, y, 5, 1.5)
        }
      }
    }
    pavers(128, 128)
    pavers(815, 77)
  } else {
    for (let y = 0; y < h; y += 128) for (let x = 0; x < w; x += 128) slab(x, y, 128, 128)
  }
  for (let j = 0; j < 1300; j++) {
    const x = r() * w,
      y = r() * h
    c.fillStyle = r() > 0.5 ? '#685e5040' : '#5e4a368e'
    c.beginPath()
    c.ellipse(x, y, 0.5 + r() * 2.6, 0.5 + r() * 2, r() * Math.PI, 0, Math.PI * 2)
    c.fill()
  }
  // Sun-bleached fallen leaf fragments and salt stains accumulate by the sea.
  for (let i = 0; i < 138; i++) {
    const x = coast && r() > 0.45 ? 44 + r() * 158 : r() * w,
      y = r() * h
    c.save()
    c.translate(x, y)
    c.rotate(r() * Math.PI * 2)
    const size = coast ? 2 + r() * 6 : 1 + r() * 3
    smudge(c, 0, 1, size * 1.5, size * 0.65, '#30201486')
    path(
      c,
      [
        [-size, -1],
        [1, -size * 0.4],
        [size, 0],
        [size * 0.1, 1.8],
      ],
      r() > 0.5 ? '#795538be' : '#a98843cb'
    )
    path(
      c,
      [
        [-size * 0.67, 0],
        [size * 0.8, -0.5],
      ],
      '#d6ae66ac',
      0.82
    )
    c.restore()
  }
  noise(c, 0.55, 809)
  return map(c)
}

function coping() {
  const c = paint(2048, 128),
    r = rng(386)
  const shade = c.createLinearGradient(0, 0, 0, 128)
  shade.addColorStop(0, '#574d47')
  shade.addColorStop(0.2, '#aca396')
  shade.addColorStop(0.27, '#b9b8a9')
  shade.addColorStop(0.34, '#f1e3ce')
  shade.addColorStop(0.45, '#c8bcad')
  shade.addColorStop(0.94, '#c1b8a7')
  shade.addColorStop(0.98, '#655d50')
  c.fillStyle = shade
  c.fillRect(0, 0, 2048, 128)
  for (let i = 0; i < 98; i++) smudge(c, r() * 2048, r() * 128, 6 + r() * 83, 5 + r() * 38, '#634a3287')
  for (let x = 0; x < 2048; x += 512) {
    const joint = [
      [x + 2, 0],
      [x + 3, 36],
      [x + 2, 45],
      [x + 2 + r() * 5, 128],
    ]
    path(c, joint, '#514d46', 4)
    c.fillStyle = '#60574cb3'
    for (let j = 0; j < 37; j++) c.fillRect(x + r() * 5, r() * 128, 1 + r() * 7, r() * 4)
    fissure(c, r, x + 33 + r() * 400, 128, -1.83, 50 + r() * 110, 1.8, true)
  }
  for (let j = 0; j < 1600; j++) {
    c.fillStyle = j % 3 ? '#50483976' : '#fff6d18d'
    c.fillRect(r() * 2048, 39 + (r() - 0.5) * 20, 1 + r() * 7, 0.6 + r() * 3.5)
  }
  noise(c, 0.83, 427)
  return map(c)
}

function beach() {
  const c = paint(1024),
    r = rng(21)
  c.fillStyle = '#ead19e'
  c.fillRect(0, 0, 1024, 1024)
  // Small ripples ridged on their sun-facing side and grainy in the trough.
  for (let j = 0; j < 90; j++) {
    const x = r() * 1024,
      y = r() * 1024
    smudge(c, x, y, 44 + r() * 65, 17 + r() * 67, r() > 0.4 ? '#ae763320' : '#fffde469')
    for (let i = 0; i < 9; i++) {
      const points = []
      for (let k = 0; k < 35; k++) {
        const t = k / 35
        points.push([x + i * 9 + 4 * Math.sin(t * 7) + r() * 1.2, y + t * 82])
      }
      path(c, points, '#9e63392b', 1 + r() * 2)
      c.save()
      c.translate(2.3, 0)
      path(c, points, '#fff3c953', 2.2)
      c.restore()
    }
  }
  for (let j = 0; j < 6700; j++) {
    const x = r() * 1024,
      y = r() * 1024,
      rad = 0.4 + r() ** 4 * 2.8
    c.fillStyle = '#87603885'
    c.beginPath()
    c.ellipse(x - 1, y + 1, rad, rad * 0.68, r() * 3, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = r() > 0.63 ? '#c18d59ac' : '#fff7cce7'
    c.beginPath()
    c.ellipse(x, y, rad, rad * 0.75, r() * 3, 0, Math.PI * 2)
    c.fill()
  }
  // Shallow footprints in sand, softened by wind.
  for (let i = 0; i < 10; i++) {
    c.save()
    c.translate(275 + i * 24 + (i % 2) * 17, 875 - i * 79)
    c.rotate(0.31 + (i % 2 ? 1 : -1) * 0.16)
    for (const [x, y, w, h] of [
      [0, 9, 6, 8],
      [2, -5, 8, 11],
    ]) {
      smudge(c, x + 2, y - 2, w + 4, h + 4, '#fff2cc96')
      smudge(c, x, y, w, h, '#8954279c')
    }
    c.restore()
  }
  noise(c, 0.64, 231)
  // Wrap the outer band across both axes to avoid hard seams on open sand.
  const src = c.getImageData(0, 0, 1024, 1024)
  const band = 76
  for (const stride of [1, 1024])
    for (let i = 0; i < 1024; i++)
      for (let j = 0; j < band; j++) {
        const left = ((i * 1024) / stride + j * stride) * 4,
          right = left + (1023 - 2 * j) * stride * 4
        const mix = 0.5 * (1 - j / band) ** 2
        for (let k = 0; k < 3; k++) {
          const delta = (src.data[right + k] - src.data[left + k]) * mix
          src.data[left + k] += delta
          src.data[right + k] -= delta
        }
      }
  c.putImageData(src, 0, 0)
  return map(c)
}

// A tiny, tileable normal map resolves millimetre-scale grit under direct
// sunlight. It mipmaps away in the distance without a screen-space shimmer.
function aggregate() {
  const r = rng(57),
    n = 512
  const height = Float32Array.from({ length: n * n }, () => r() * 0.63 + r() * 0.37)
  const at = (x: number, y: number) => height[(x & (n - 1)) + n * (y & (n - 1))]
  const pixels = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4
      pixels[i] = 128 + 118 * (at(x - 1, y) - at(x + 1, y))
      pixels[i + 1] = 128 + 118 * (at(x, y - 1) - at(x, y + 1))
      pixels[i + 2] = pixels[i + 3] = 255
    }
  const grain = new DataTexture(pixels, n, n)
  const shade = new DataTexture(
    Uint8Array.from(height, (h) => 255 - 198 * (1 - h) ** 2.7),
    n,
    n,
    RedFormat
  )
  for (const t of [grain, shade]) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.generateMipmaps = true
    t.magFilter = LinearFilter
    t.minFilter = LinearMipmapLinearFilter
    t.anisotropy = 4
    t.channel = 1
    t.needsUpdate = true
  }
  return { grain, shade }
}

// The palm atlas stores fronds horizontally. A curved mesh maps the leaf midrib
// to the centerline, so individual leaflets remain visible in the sun shadows.
function atlas() {
  const c = paint(1024),
    r = rng(445)
  c.fillStyle = '#ffffff'
  c.fillRect(0, 768, 1024, 256)
  const green = ['#8ab555', '#6b9838', '#8abb4b', '#baca6c', '#6a9340', '#84a94a', '#80ab50']
  for (const side of [-1, 1]) {
    for (let i = 0; i < 83; i++) {
      const t = i / 83,
        x = 52 + t * 802,
        y = 339
      const len = (35 + Math.pow(Math.sin(t * 3.14), 0.55) * 255) * (0.84 + r() * 0.21)
      const end = Math.min(994, x + 78 + 112 * t + r() * 76),
        tip = y + side * len
      const color = green[Math.floor(r() * green.length)]
      const k = x + (end - x) * 0.35,
        v = y + 0.61 * side * len
      path(
        c,
        [
          [x - 6, y],
          [x + 7, y],
          [k + 10, v],
          [end + 1, tip],
          [end - 2, tip],
          [k - 9, v],
        ],
        color
      )
      path(
        c,
        [
          [x, y],
          [k, v],
          [end, tip],
        ],
        '#3a582e80',
        2.8
      )
      path(
        c,
        [
          [x + 5, y],
          [k + 6, v],
          [end, tip],
        ],
        '#fff09077',
        1.7
      )
    }
  }
  path(
    c,
    [
      [7, 331],
      [942, 338],
      [1008, 340],
      [7, 349],
    ],
    '#acaa57'
  )
  // Label strip for overhead avenue signs.
  c.fillStyle = '#006857'
  c.fillRect(10, 670, 600, 95)
  c.strokeStyle = '#eff7d2'
  c.lineWidth = 3
  c.strokeRect(16, 675, 588, 84)
  c.fillStyle = '#faf9ec'
  c.font = 'bold 66px sans-serif'
  c.textAlign = 'center'
  c.fillText('Sunset Blvd', 310, 740, 550)
  c.clearRect(620, 660, 404, 364)
  // Cutout clusters for the broadleaf street trees.
  for (let i = 0; i < 1300; i++) {
    const a = r() * Math.PI * 2,
      rad = Math.sqrt(r())
    const x = 823 + 165 * Math.cos(a) * rad,
      y = 841 + 139 * Math.sin(a) * rad
    c.fillStyle = green[Math.floor(r() * green.length)]
    c.beginPath()
    c.ellipse(x, y, 7 + r() * 16, 5 + r() * 7, a, 0, Math.PI * 2)
    c.fill()
  }
  // Trunk detail for close palms. Fibres cross fine, asymmetric leaf scars.
  const bark = paint(512, 256)
  bark.fillStyle = '#987f69'
  bark.fillRect(0, 0, 512, 256)
  for (let i = 0; i < 70; i++) {
    smudge(bark, r() * 512, r() * 256, 8 + r() * 27, 10 + r() * 96, r() < 0.5 ? '#55362982' : '#d0b38777')
  }
  for (let i = 0; i < 290; i++) {
    const x = r() * 512,
      y = r() * 256
    path(
      bark,
      [
        [x, y],
        [x + r() * 4, y + 16],
        [x + 2 + r() * 5, y + 46],
      ],
      '#4a301d5e',
      0.55 + r() * 0.94
    )
  }
  for (let y = -5; y < 270; y += 29 + r() * 16) {
    for (let x = -10; x < 526; x++) {
      const line = y + 4 * Math.sin(x * 0.053 + y) + 1.4 * Math.cos(x * 0.17) + r() * 3
      bark.fillStyle = '#483527cf'
      bark.fillRect(x, line, 1, 1 + r() * 5)
      bark.fillStyle = '#dcc8a6ce'
      bark.fillRect(x, line - 2, 1, 1 + r() * 2)
    }
  }
  for (let i = 0; i < 1800; i++) {
    bark.fillStyle = r() < 0.5 ? '#e7be8b48' : '#41342851'
    bark.fillRect(r() * 512, r() * 256, 0.7 + r() * 2, 2 + r() * 19)
  }
  noise(bark, 0.87, 442)
  c.drawImage(bark.canvas, 0, 770, 512, 254)
  c.save()
  c.translate(596, 776)
  c.rotate(Math.PI / 2)
  c.fillStyle = '#fdf7dd'
  c.fillRect(0, 0, 180, 44)
  c.fillStyle = '#e93823'
  c.textAlign = 'center'
  c.font = 'bold 27px sans-serif'
  c.fillText('SURF RESCUE', 90, 32, 172)
  c.restore()
  const t = map(c)
  t.anisotropy = 8
  return t
}

export function coastTextures() {
  return {
    atlas: atlas(),
    road: asphaltTexture(false),
    junction: asphaltTexture(true),
    sidewalk: concrete(false),
    promenade: concrete(true),
    curb: coping(),
    sand: beach(),
    ...aggregate(),
  }
}
