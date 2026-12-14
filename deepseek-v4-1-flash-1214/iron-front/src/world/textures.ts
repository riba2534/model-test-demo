import * as THREE from 'three'
import { MAP_HALF, WATER_LEVEL, clamp, lerp, mulberry32 } from '../config.ts'
import { FIELDS, RIVER, ROADS, terrainHeightAt } from './heightfield.ts'
import { hash2i, tileFbm2 } from './noise.ts'

/* ------------------------------------------------------------------ *
 * Small helpers
 * ------------------------------------------------------------------ */

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function toTexture(
  canvas: HTMLCanvasElement,
  opts: { srgb?: boolean; repeat?: [number, number]; wrap?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = opts.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  const wrap = opts.wrap !== false
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1])
  tex.anisotropy = opts.anisotropy ?? 4
  tex.needsUpdate = true
  return tex
}

function rgb255(r: number, g: number, b: number): string {
  return `rgb(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))})`
}

/** linear interpolation of two rgb triples in 0..255 space */
function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}

/* ------------------------------------------------------------------ *
 * Ground textures (albedo + normal), tileable
 * ------------------------------------------------------------------ */

export interface GroundTexSet {
  map: THREE.CanvasTexture
  normalMap: THREE.CanvasTexture
}

const GROUND_TEX_SIZE = 384

function writeNormalMap(
  height: Float32Array,
  size: number,
  strength: number,
  name: string,
): THREE.CanvasTexture {
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    const y0 = (y - 1 + size) % size
    const y1 = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const x0 = (x - 1 + size) % size
      const x1 = (x + 1) % size
      const dhx = (height[y * size + x1] - height[y * size + x0]) * strength
      const dhy = (height[y1 * size + x] - height[y0 * size + x]) * strength
      let nx = -dhx
      let ny = -dhy
      let nz = 1
      const len = Math.hypot(nx, ny, nz) || 1
      nx /= len
      ny /= len
      nz /= len
      const k = (y * size + x) * 4
      d[k] = Math.round((nx * 0.5 + 0.5) * 255)
      d[k + 1] = Math.round((ny * 0.5 + 0.5) * 255)
      d[k + 2] = Math.round((nz * 0.5 + 0.5) * 255)
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const tex = toTexture(c, { srgb: false })
  tex.name = name
  return tex
}

interface VoronoiSample {
  d1: number
  d2: number
  cell: number
  cxp: number
  cyp: number
}

/** Tileable jittered-grid voronoi in normalized uv, cells per axis. */
function voronoiTile(u: number, v: number, cells: number, seed: number): VoronoiSample {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  let d1 = 1e9
  let d2 = 1e9
  let cell = 0
  let cxp = 0
  let cyp = 0
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox
      const cy = iy + oy
      const wx = ((cx % cells) + cells) % cells
      const wy = ((cy % cells) + cells) % cells
      const h = hash2i(wx, wy, seed)
      const h2 = hash2i(wx + 17, wy + 31, seed + 5)
      const px = cx + 0.5 + (h - 0.5) * 0.72
      const py = cy + 0.5 + (h2 - 0.5) * 0.72
      const dx = x - px
      const dy = y - py
      const dist = Math.hypot(dx, dy)
      if (dist < d1) {
        d2 = d1
        d1 = dist
        cell = h
        cxp = px
        cyp = py
      } else if (dist < d2) {
        d2 = dist
      }
    }
  }
  return { d1, d2, cell, cxp, cyp }
}

function generateGroundTexture(kind: 'grass' | 'dirt' | 'cobble' | 'sand' | 'rock'): GroundTexSet {
  const size = GROUND_TEX_SIZE
  const height = new Float32Array(size * size)
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const seedBase = { grass: 11, dirt: 23, cobble: 37, sand: 53, rock: 71 }[kind]

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const n1 = tileFbm2(u, v, 4, 5, seedBase)
      const n2 = tileFbm2(u, v, 16, 3, seedBase + 101)
      const speck = hash2i(x, y, seedBase + 9)
      const speck2 = hash2i(x, y, seedBase + 19)
      let r = 0.5
      let g = 0.5
      let b = 0.4
      let h = 0.5

      if (kind === 'grass') {
        const patch = tileFbm2(u, v, 6, 4, seedBase + 7)
        const blade = tileFbm2(u, v, 48, 2, seedBase + 33)
        const dryT = clamp(patch * 1.35 - 0.2, 0, 1)
        const dark: [number, number, number] = [62, 70, 38]
        const mid: [number, number, number] = [104, 110, 64]
        const dry: [number, number, number] = [154, 140, 90]
        let col = mixRgb(dark, mid, clamp(n2 * 0.8 + blade * 0.45, 0, 1))
        col = mixRgb(col, dry, clamp(dryT * 0.55 + (speck - 0.5) * 0.12, 0, 0.72))
        const shade = 0.8 + blade * 0.3 + (speck2 - 0.5) * 0.12
        r = col[0] * shade
        g = col[1] * shade
        b = col[2] * shade
        h = 0.45 * n2 + 0.35 * blade + 0.2 * speck
      } else if (kind === 'dirt') {
        const rut = Math.sin((v * 3 + n1 * 0.35) * Math.PI * 2)
        const pebble = hash2i(Math.floor(x / 2), Math.floor(y / 2), seedBase + 41)
        const dark: [number, number, number] = [84, 64, 42]
        const mid: [number, number, number] = [132, 105, 74]
        const light: [number, number, number] = [166, 140, 102]
        let col = mixRgb(dark, mid, clamp(n1 * 0.75 + n2 * 0.3, 0, 1))
        col = mixRgb(col, light, clamp((speck - 0.52) * 0.9 + n2 * 0.28, 0, 0.68))
        if (pebble > 0.92) col = [124, 116, 102]
        const shade = 0.86 + rut * 0.05 + (speck2 - 0.5) * 0.16
        r = col[0] * shade
        g = col[1] * shade
        b = col[2] * shade
        h = 0.45 * n1 + 0.3 * n2 + 0.12 * rut + (pebble > 0.94 ? 0.35 : 0) + speck * 0.08
      } else if (kind === 'cobble') {
        const voro = voronoiTile(u, v, 7, seedBase)
        const edge = voro.d2 - voro.d1
        const gap = 0.1 + n2 * 0.05
        const stoneMask = clamp((edge - gap) / 0.16, 0, 1)
        const dome = Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, voro.d1 / 0.78), 2)))
        const tint = voro.cell
        const warm: [number, number, number] = [138, 128, 112]
        const cool: [number, number, number] = [118, 118, 116]
        const stone = mixRgb(cool, warm, tint)
        const grain = 0.8 + tileFbm2(u, v, 40, 2, seedBase + 3) * 0.35 + (speck - 0.5) * 0.12
        const sr = stone[0] * grain
        const sg = stone[1] * grain
        const sb = stone[2] * grain
        const mortar: [number, number, number] = [54, 49, 41]
        r = lerp(mortar[0], sr, stoneMask)
        g = lerp(mortar[1], sg, stoneMask)
        b = lerp(mortar[2], sb, stoneMask)
        h = stoneMask * (0.45 + dome * 0.5) + (1 - stoneMask) * 0.1 + speck * 0.04
      } else if (kind === 'sand') {
        const ripple = Math.sin((v * 5 + u * 1.5 + n1 * 1.1) * Math.PI * 2)
        const dark: [number, number, number] = [122, 106, 78]
        const mid: [number, number, number] = [162, 146, 112]
        const light: [number, number, number] = [188, 172, 138]
        let col = mixRgb(dark, mid, clamp(n1 * 0.7 + n2 * 0.4, 0, 1))
        col = mixRgb(col, light, clamp(ripple * 0.16 + 0.35 + (speck - 0.5) * 0.2, 0, 1) * 0.6)
        if (speck2 > 0.975) col = [110, 104, 94]
        const shade = 0.92 + ripple * 0.04 + (speck - 0.5) * 0.1
        r = col[0] * shade
        g = col[1] * shade
        b = col[2] * shade
        h = 0.35 * ripple + 0.3 * n2 + speck * 0.1 + (speck2 > 0.975 ? 0.25 : 0)
      } else {
        // rock: ridged noise with cracks
        const ridge = 1 - Math.abs(tileFbm2(u, v, 5, 4, seedBase) * 2 - 1)
        const crackV = voronoiTile(u, v, 5, seedBase + 3)
        const crack = clamp((crackV.d2 - crackV.d1) / 0.08, 0, 1)
        const dark: [number, number, number] = [70, 67, 62]
        const mid: [number, number, number] = [116, 111, 102]
        const light: [number, number, number] = [152, 145, 132]
        let col = mixRgb(dark, mid, clamp(ridge * 0.8 + n2 * 0.4, 0, 1))
        col = mixRgb(col, light, clamp(ridge * n2 * 1.4 + (speck - 0.5) * 0.18, 0, 0.75))
        const mossT = clamp((tileFbm2(u, v, 7, 3, seedBase + 77) - 0.55) * 2.6, 0, 1)
        col = mixRgb(col, [72, 84, 46], mossT * 0.55)
        const shade = (0.55 + 0.45 * crack) * (0.9 + (speck2 - 0.5) * 0.14)
        r = col[0] * shade
        g = col[1] * shade
        b = col[2] * shade
        h = ridge * 0.45 + n2 * 0.25 + crack * 0.3 + speck * 0.06
      }

      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(r, 0, 255))
      d[k + 1] = Math.round(clamp(g, 0, 255))
      d[k + 2] = Math.round(clamp(b, 0, 255))
      d[k + 3] = 255
      height[y * size + x] = h
    }
  }
  ctx.putImageData(img, 0, 0)
  const map = toTexture(c, { srgb: true })
  map.name = `ground-${kind}`
  const strength = kind === 'cobble' ? 5.5 : kind === 'rock' ? 6 : kind === 'grass' ? 2.2 : 3
  const normalMap = writeNormalMap(height, size, strength, `ground-${kind}-normal`)
  return { map, normalMap }
}

/* ------------------------------------------------------------------ *
 * Splat map, ground mask and water depth textures (data textures)
 * ------------------------------------------------------------------ */

export const SPLAT_SIZE = 1024

function drawPolylineMask(
  ctx: CanvasRenderingContext2D,
  points: readonly [number, number][],
  widthMeters: number,
  size: number,
  alpha: number,
  color = '255,255,255',
): void {
  const sc = size / (2 * MAP_HALF)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = `rgba(${color},${alpha})`
  ctx.lineWidth = Math.max(1, widthMeters * sc)
  ctx.beginPath()
  for (let i = 0; i < points.length; i++) {
    const x = (points[i][0] + MAP_HALF) * sc
    const y = (points[i][1] + MAP_HALF) * sc
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.restore()
}

export function createSplatTexture(): THREE.DataTexture {
  const size = SPLAT_SIZE
  const chans: HTMLCanvasElement[] = []
  for (let ch = 0; ch < 4; ch++) {
    const c = makeCanvas(size, size)
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, size, size)

    if (ch === 0) {
      // dirt roads (all soft edges; cobble roads get overdrawn stronger in channel 1)
      for (const road of ROADS) {
        const w = road.width
        const pts = road.points
        drawPolylineMask(ctx, pts, w + 6, size, 0.22)
        drawPolylineMask(ctx, pts, w + 3, size, 0.35)
        drawPolylineMask(ctx, pts, w, size, 0.85)
      }
    } else if (ch === 1) {
      for (const road of ROADS) {
        if (road.kind !== 'cobble') continue
        drawPolylineMask(ctx, road.points, road.width + 3, size, 0.3)
        drawPolylineMask(ctx, road.points, road.width, size, 0.9)
      }
    } else if (ch === 2) {
      // riverbank sand
      drawPolylineMask(ctx, RIVER as Array<[number, number]>, 52, size, 0.28)
      drawPolylineMask(ctx, RIVER as Array<[number, number]>, 40, size, 0.38)
      drawPolylineMask(ctx, RIVER as Array<[number, number]>, 27, size, 0.8)
    } else {
      // village trampled mud, radiating from the square centre
      const sc = size / (2 * MAP_HALF)
      const cx = (-305 + MAP_HALF) * sc
      const cy = (-115 + MAP_HALF) * sc
      const grad = ctx.createRadialGradient(cx, cy, 20 * sc, cx, cy, 98 * sc)
      grad.addColorStop(0, 'rgba(255,255,255,0.85)')
      grad.addColorStop(0.55, 'rgba(255,255,255,0.55)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, size, size)
    }
    chans.push(c)
  }

  const datas = chans.map((c) => c.getContext('2d')!.getImageData(0, 0, size, size).data)
  const out = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    out[i * 4] = datas[0][i * 4]
    out[i * 4 + 1] = datas[1][i * 4]
    out[i * 4 + 2] = datas[2][i * 4]
    out[i * 4 + 3] = datas[3][i * 4]
  }
  const tex = new THREE.DataTexture(out, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.colorSpace = THREE.NoColorSpace
  tex.generateMipmaps = false
  tex.needsUpdate = true
  tex.name = 'terrain-splat'
  return tex
}

export const WATER_DEPTH_SIZE = 768
export const WATER_DEPTH_HALF = 600

export function createWaterDepthTexture(): THREE.DataTexture {
  const size = WATER_DEPTH_SIZE
  const data = new Uint8Array(size * size * 4)
  for (let j = 0; j < size; j++) {
    const z = -WATER_DEPTH_HALF + ((j + 0.5) / size) * 2 * WATER_DEPTH_HALF
    for (let i = 0; i < size; i++) {
      const x = -WATER_DEPTH_HALF + ((i + 0.5) / size) * 2 * WATER_DEPTH_HALF
      const k = (j * size + i) * 4
      const h = terrainHeightAt(x, z)
      const depth = Math.max(0, WATER_LEVEL - h)
      data[k] = Math.round(clamp(depth / 4.5, 0, 1) * 255)
      data[k + 1] = Math.round(clamp((h - WATER_LEVEL + 3) / 10, 0, 1) * 255)
      data[k + 2] = 0
      data[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.colorSpace = THREE.NoColorSpace
  tex.generateMipmaps = false
  tex.needsUpdate = true
  tex.name = 'water-depth'
  return tex
}

/* ------------------------------------------------------------------ *
 * Environment equirectangular texture (procedural sky for reflections)
 * ------------------------------------------------------------------ */

function linearToSrgb(c: number): number {
  const v = clamp(c, 0, 1)
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
}

export function createEnvironmentTexture(sunDir: THREE.Vector3): THREE.DataTexture {
  const w = 256
  const h = 128
  const data = new Uint8Array(w * h * 4)
  const sx = sunDir.x
  const sy = sunDir.y
  const sz = sunDir.z
  for (let j = 0; j < h; j++) {
    const lat = ((j + 0.5) / h - 0.5) * Math.PI
    const cy = Math.sin(lat)
    const cr = Math.cos(lat)
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * Math.PI * 2
      const dx = cr * Math.cos(lon)
      const dy = cy
      const dz = cr * Math.sin(lon)
      let r: number
      let g: number
      let b: number
      if (dy >= 0) {
        const t = Math.pow(dy, 0.5)
        const hz: [number, number, number] = [0.95, 0.82, 0.64]
        const zn: [number, number, number] = [0.3, 0.45, 0.68]
        r = lerp(hz[0], zn[0], t)
        g = lerp(hz[1], zn[1], t)
        b = lerp(hz[2], zn[2], t)
        const sd = Math.max(0, dx * sx + dy * sy + dz * sz)
        const glow = Math.pow(sd, 24) * 1.2 + Math.pow(sd, 4) * 0.28
        r += glow * 1.0
        g += glow * 0.8
        b += glow * 0.5
      } else {
        const t = clamp(-dy * 2.2, 0, 1)
        const hz: [number, number, number] = [0.32, 0.28, 0.2]
        const gr: [number, number, number] = [0.12, 0.11, 0.08]
        r = lerp(hz[0], gr[0], t)
        g = lerp(hz[1], gr[1], t)
        b = lerp(hz[2], gr[2], t)
      }
      const k = (j * w + i) * 4
      data[k] = Math.round(linearToSrgb(r) * 255)
      data[k + 1] = Math.round(linearToSrgb(g) * 255)
      data[k + 2] = Math.round(linearToSrgb(b) * 255)
      data[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  tex.name = 'sky-env'
  return tex
}

/* ------------------------------------------------------------------ *
 * Building / structure material textures (repeating canvas textures)
 * ------------------------------------------------------------------ */

export interface BuildingTextures {
  stucco: THREE.CanvasTexture
  logs: THREE.CanvasTexture
  planks: THREE.CanvasTexture
  tiles: THREE.CanvasTexture
  stone: THREE.CanvasTexture
  thatch: THREE.CanvasTexture
  metal: THREE.CanvasTexture
}

function createStuccoTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const n1 = tileFbm2(u, v, 4, 4, 301)
      const n2 = tileFbm2(u, v, 18, 3, 317)
      const sp = hash2i(x, y, 331)
      const stain = clamp((tileFbm2(u, v, 3, 3, 347) - 0.48) * 2.4, 0, 1)
      const damp = clamp((1 - v) * 0.35 + (n1 - 0.5) * 0.4, 0, 1)
      let col: [number, number, number] = [206, 196, 176]
      col = mixRgb(col, [160, 146, 121], stain * 0.45 + damp * 0.35)
      col = mixRgb(col, [224, 216, 198], n2 * 0.25)
      const sh = 0.9 + n2 * 0.14 + (sp - 0.5) * 0.1
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // cracks and plaster loss patches
  const rng = mulberry32(391)
  ctx.strokeStyle = 'rgba(70,60,48,0.35)'
  for (let i = 0; i < 9; i++) {
    ctx.lineWidth = 0.7 + rng() * 1.2
    let x = rng() * size
    let y = rng() * size
    ctx.beginPath()
    ctx.moveTo(x, y)
    const steps = 5 + Math.floor(rng() * 6)
    for (let s = 0; s < steps; s++) {
      x += (rng() - 0.5) * 34
      y += rng() * 26 + 4
      ctx.lineTo(x, y)
    }
    ctx.stroke()
  }
  for (let i = 0; i < 7; i++) {
    const x = rng() * size
    const y = rng() * size
    const r = 8 + rng() * 24
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(120,104,84,0.35)')
    g.addColorStop(1, 'rgba(120,104,84,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return toTexture(c, { srgb: true })
}

function createLogTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const rows = 10
  for (let y = 0; y < size; y++) {
    const v = y / size
    const rowF = v * rows
    const row = Math.floor(rowF)
    const ty = rowF - row
    const groove = Math.min(ty, 1 - ty)
    const grooveShade = clamp(groove / 0.12, 0, 1)
    for (let x = 0; x < size; x++) {
      const u = x / size
      // wood grain stretched along x, offset per log row
      const grain = tileFbm2(u * 1.0, (v * 4 + row * 0.37) % 1, 6, 3, 410 + row * 13)
      const fine = tileFbm2(u, v, 32, 2, 430)
      const n = tileFbm2(u, v, 4, 3, 450)
      let col: [number, number, number] = [104, 82, 58]
      col = mixRgb(col, [136, 110, 78], clamp(grain * 0.9, 0, 1))
      col = mixRgb(col, [68, 52, 37], clamp((1 - grooveShade) * 0.85 + n * 0.25, 0, 1))
      col = mixRgb(col, [158, 132, 98], clamp((fine - 0.62) * 1.4, 0, 0.5))
      const endShade = 0.72 + 0.28 * Math.sin(ty * Math.PI)
      const sh = (0.82 + fine * 0.22) * endShade
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // dark joints between log courses
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * size
    ctx.fillStyle = 'rgba(28,20,14,0.55)'
    ctx.fillRect(0, y - 2, size, 4)
  }
  // log end checks / knots
  const rng = mulberry32(471)
  for (let i = 0; i < 26; i++) {
    const x = rng() * size
    const y = rng() * size
    ctx.fillStyle = 'rgba(42,30,20,0.4)'
    ctx.beginPath()
    ctx.ellipse(x, y, 3 + rng() * 7, 1.5 + rng() * 2.5, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  return toTexture(c, { srgb: true })
}

function createPlanksTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const boards = 7
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const bf = u * boards
      const bi = Math.floor(bf)
      const tx = bf - bi
      const gap = Math.min(tx, 1 - tx)
      const gapShade = clamp(gap / 0.06, 0, 1)
      const boardTone = hash2i(bi, 7, 510)
      const grain = tileFbm2((u * 6 + bi * 0.23) % 1, v, 8, 3, 520 + bi * 11)
      const fine = tileFbm2(u, v, 40, 2, 540)
      let col: [number, number, number] = [118, 100, 78]
      col = mixRgb(col, [148, 128, 100], boardTone * 0.6 + grain * 0.3)
      col = mixRgb(col, [76, 62, 46], clamp((1 - gapShade) * 0.9, 0, 1))
      col = mixRgb(col, [170, 150, 120], clamp((fine - 0.66) * 1.5, 0, 0.4))
      const sh = 0.78 + grain * 0.26 + (fine - 0.5) * 0.12
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  // nails
  const rng = mulberry32(551)
  ctx.fillStyle = 'rgba(36,32,28,0.7)'
  for (let b = 0; b < boards; b++) {
    const x = ((b + 0.25) / boards) * size
    for (let y = 30; y < size; y += 110) {
      ctx.beginPath()
      ctx.arc(x + (rng() - 0.5) * 10, y + (rng() - 0.5) * 10, 2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return toTexture(c, { srgb: true })
}

function createTilesTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const rows = 12
  const cols = 14
  for (let y = 0; y < size; y++) {
    const v = y / size
    const rf = v * rows
    const ri = Math.floor(rf)
    const ty = rf - ri
    for (let x = 0; x < size; x++) {
      const u = x / size
      const shift = (ri % 2) * 0.5
      const cf = u * cols + shift
      const ci = Math.floor(cf)
      const tx = cf - ci
      const tileTone = hash2i(((ci % cols) + cols) % cols, ri, 610)
      const arc = Math.sin(tx * Math.PI)
      const lip = clamp(1 - ty * 1.6, 0, 1)
      const rowOverlap = clamp((1 - ty) * 0.9 + 0.1, 0, 1)
      const edge = Math.min(tx, 1 - tx)
      const seam = clamp(edge / 0.08, 0, 1)
      const grime = tileFbm2(u, v, 6, 3, 630)
      const fine = (hash2i(x, y, 640) - 0.5) * 0.14
      let col: [number, number, number] = [132, 72, 48]
      col = mixRgb(col, [160, 98, 62], tileTone * 0.7)
      col = mixRgb(col, [94, 52, 38], clamp(grime * 0.7, 0, 0.6) + (1 - seam) * 0.5)
      col = mixRgb(col, [174, 130, 92], clamp((tileTone - 0.78) * 2, 0, 0.5))
      const sh = (0.58 + arc * 0.34 + lip * 0.24) * rowOverlap * (0.9 + fine) * (0.8 + seam * 0.2)
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return toTexture(c, { srgb: true })
}

function createStoneTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const voro = voronoiTile(u, v, 5, 710)
      const edge = voro.d2 - voro.d1
      const mortar = 1 - clamp(edge / 0.09, 0, 1)
      const dome = Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, voro.d1 / 0.85), 2)))
      const grain = tileFbm2(u, v, 28, 3, 730)
      const patch = tileFbm2(u, v, 6, 3, 750)
      let col: [number, number, number] = [128, 122, 108]
      col = mixRgb(col, [166, 158, 140], voro.cell * 0.65 + grain * 0.2)
      col = mixRgb(col, [74, 70, 60], clamp(patch * 0.6, 0, 0.55))
      col = mixRgb(col, [60, 56, 48], mortar * 0.9)
      const sh = (0.68 + dome * 0.36) * (0.86 + grain * 0.22) * (1 - mortar * 0.4)
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return toTexture(c, { srgb: true })
}

function createThatchTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#7a6537'
  ctx.fillRect(0, 0, size, size)
  const rng = mulberry32(811)
  for (let i = 0; i < 5200; i++) {
    const x = rng() * size
    const y = rng() * size
    const len = 14 + rng() * 34
    const tone = 90 + Math.floor(rng() * 80)
    ctx.strokeStyle = rgb255(tone + 24, tone, tone * 0.52)
    ctx.globalAlpha = 0.35 + rng() * 0.4
    ctx.lineWidth = 0.8 + rng() * 1.3
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rng() - 0.5) * 6, y + len)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  // darker weathering bands
  for (let i = 0; i < 6; i++) {
    const y = rng() * size
    const g = ctx.createLinearGradient(0, y, 0, y + 50)
    g.addColorStop(0, 'rgba(40,30,14,0.35)')
    g.addColorStop(1, 'rgba(40,30,14,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, size, 50)
  }
  return toTexture(c, { srgb: true })
}

function createMetalTexture(): THREE.CanvasTexture {
  const size = 512
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const d = img.data
  const ridges = 26
  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const ridge = 0.5 + 0.5 * Math.sin(u * ridges * Math.PI * 2)
      const rust = clamp((tileFbm2(u, v, 5, 3, 901) - 0.5) * 2.4, 0, 1)
      const streak = tileFbm2(u * 0.5, v, 12, 2, 920)
      let col: [number, number, number] = [108, 112, 112]
      col = mixRgb(col, [80, 80, 78], (1 - ridge) * 0.45)
      col = mixRgb(col, [134, 100, 74], rust * 0.6 * clamp(streak + 0.3, 0, 1))
      col = mixRgb(col, [58, 46, 36], clamp(rust * 0.6, 0, 0.7) * (1 - ridge) * 0.6)
      const sh = 0.76 + ridge * 0.32
      const k = (y * size + x) * 4
      d[k] = Math.round(clamp(col[0] * sh, 0, 255))
      d[k + 1] = Math.round(clamp(col[1] * sh, 0, 255))
      d[k + 2] = Math.round(clamp(col[2] * sh, 0, 255))
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return toTexture(c, { srgb: true })
}

export function createBuildingTextures(): BuildingTextures {
  return {
    stucco: createStuccoTexture(),
    logs: createLogTexture(),
    planks: createPlanksTexture(),
    tiles: createTilesTexture(),
    stone: createStoneTexture(),
    thatch: createThatchTexture(),
    metal: createMetalTexture(),
  }
}

/* ------------------------------------------------------------------ *
 * Foliage / vegetation alpha textures
 * ------------------------------------------------------------------ */

export interface FoliageTextures {
  needle: THREE.CanvasTexture
  birch: THREE.CanvasTexture
  oak: THREE.CanvasTexture
  poplar: THREE.CanvasTexture
  bush: THREE.CanvasTexture
  reeds: THREE.CanvasTexture
  grass: THREE.CanvasTexture
  wheat: THREE.CanvasTexture
  greenCrop: THREE.CanvasTexture
  flower: THREE.CanvasTexture
}

function drawLeaves(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  opts: {
    count: number
    cx: number
    cy: number
    spreadX: number
    spreadY: number
    size: number
    palette: string[]
    vein?: boolean
    elongated?: number
  },
): void {
  for (let i = 0; i < opts.count; i++) {
    const ang = rng() * Math.PI * 2
    const rad = Math.sqrt(rng())
    const x = opts.cx + Math.cos(ang) * rad * opts.spreadX
    const y = opts.cy + Math.sin(ang) * rad * opts.spreadY
    const rot = rng() * Math.PI * 2
    const s = opts.size * (0.6 + rng() * 0.7)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(rot)
    const color = opts.palette[Math.floor(rng() * opts.palette.length)]
    ctx.fillStyle = color
    ctx.beginPath()
    const ex = opts.elongated ?? 1
    ctx.moveTo(-s * ex, 0)
    ctx.quadraticCurveTo(0, -s * 0.62, s * ex, 0)
    ctx.quadraticCurveTo(0, s * 0.62, -s * ex, 0)
    ctx.fill()
    if (opts.vein) {
      ctx.strokeStyle = 'rgba(20,30,10,0.35)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(-s * ex * 0.85, 0)
      ctx.lineTo(s * ex * 0.85, 0)
      ctx.stroke()
    }
    ctx.restore()
  }
}

function createNeedleTexture(): THREE.CanvasTexture {
  const size = 256
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(1001)
  // branch twigs fanning from bottom centre upward
  for (let i = 0; i < 9; i++) {
    const ang = -Math.PI / 2 + (i - 4) * 0.32 + (rng() - 0.5) * 0.1
    const len = 88 + rng() * 60
    const x0 = size * 0.5 + (rng() - 0.5) * 18
    const y0 = size * 0.94
    const x1 = x0 + Math.cos(ang) * len
    const y1 = y0 + Math.sin(ang) * len
    ctx.strokeStyle = 'rgba(64,48,30,0.95)'
    ctx.lineWidth = 3.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo((x0 + x1) / 2 + (rng() - 0.5) * 14, (y0 + y1) / 2, x1, y1)
    ctx.stroke()
    // needles along twig
    const steps = 46
    for (let s = 6; s < steps; s++) {
      const t = s / steps
      const px = x0 + (x1 - x0) * t
      const py = y0 + (y1 - y0) * t
      for (let side = -1; side <= 1; side += 2) {
        const na = Math.atan2(y1 - y0, x1 - x0) + side * (0.55 + rng() * 0.35)
        const nl = (10 + rng() * 15) * (1 - t * 0.35)
        const tone = 62 + Math.floor(rng() * 66)
        ctx.strokeStyle = rgb255(tone, tone + 22 + rng() * 24, 34 + rng() * 22)
        ctx.lineWidth = 1.5 + rng() * 0.9
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(px + Math.cos(na) * nl, py + Math.sin(na) * nl)
        ctx.stroke()
      }
    }
  }
  return toTexture(c, { srgb: true, wrap: false })
}

function createLeafCluster(palette: string[], seed: number, spreadX: number, spreadY: number, count: number, elongated = 1, vein = true): THREE.CanvasTexture {
  const size = 256
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(seed)
  // dark interior mass behind leaves for fuller crown
  const bg = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size * 0.48)
  bg.addColorStop(0, 'rgba(52,66,28,0.82)')
  bg.addColorStop(0.58, 'rgba(58,72,32,0.55)')
  bg.addColorStop(1, 'rgba(58,72,32,0)')
  ctx.fillStyle = bg
  ctx.beginPath()
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2
    const r = size * (0.34 + 0.1 * Math.sin(i * 2.3 + seed))
    const x = size / 2 + Math.cos(a) * r
    const y = size / 2 + Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.fill()
  drawLeaves(ctx, rng, {
    count: Math.floor(count * 0.85),
    cx: size / 2,
    cy: size / 2,
    spreadX,
    spreadY,
    size: 13,
    palette,
    vein: false,
    elongated,
  })
  drawLeaves(ctx, rng, {
    count: Math.ceil(count * 1.15),
    cx: size / 2,
    cy: size / 2,
    spreadX: spreadX * 1.02,
    spreadY: spreadY * 1.02,
    size: 10,
    palette: palette.slice(1),
    vein,
    elongated,
  })
  return toTexture(c, { srgb: true, wrap: false })
}

function createReedsTexture(): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(1151)
  for (let i = 0; i < 70; i++) {
    const x0 = 10 + rng() * (w - 20)
    const topX = x0 + (rng() - 0.5) * 36
    const topY = 8 + rng() * 60
    const tone = 108 + Math.floor(rng() * 76)
    ctx.strokeStyle = rgb255(tone + 26, tone + 16, tone * 0.52)
    ctx.lineWidth = 1.4 + rng() * 2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, h - 2)
    ctx.quadraticCurveTo(x0 + (topX - x0) * 0.3, h * 0.5, topX, topY)
    ctx.stroke()
    // seed head on some stems
    if (rng() < 0.35) {
      ctx.fillStyle = 'rgba(118,92,58,0.9)'
      ctx.beginPath()
      ctx.ellipse(topX, topY + 8, 2.6, 10, (topX - x0) / 80, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return toTexture(c, { srgb: true, wrap: false })
}

function createGrassTexture(): THREE.CanvasTexture {
  const size = 256
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(1201)
  for (let i = 0; i < 210; i++) {
    const x0 = size * 0.5 + (rng() - 0.5) * size * 0.84
    const lean = (rng() - 0.5) * 70
    const len = size * (0.34 + rng() * 0.58)
    const x1 = x0 + lean
    const y1 = size - len
    const tone = 118 + Math.floor(rng() * 84)
    const dry = rng() < 0.4
    ctx.strokeStyle = dry
      ? rgb255(tone + 34, tone + 18, tone * 0.62)
      : rgb255(tone * 0.82, tone + 14, tone * 0.5)
    ctx.lineWidth = 1.1 + rng() * 1.8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x0, size - 1)
    ctx.quadraticCurveTo(x0 + lean * 0.24, size - len * 0.55, x1, y1)
    ctx.stroke()
  }
  return toTexture(c, { srgb: true, wrap: false })
}

function createCropTexture(kind: 'wheat' | 'green'): THREE.CanvasTexture {
  const w = 128
  const h = 256
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(kind === 'wheat' ? 1301 : 1351)
  const stalks = kind === 'wheat' ? 28 : 34
  for (let i = 0; i < stalks; i++) {
    const x0 = 10 + rng() * (w - 20)
    const topX = x0 + (rng() - 0.5) * 22
    const topY = 18 + rng() * (kind === 'wheat' ? 72 : 86)
    const tone = kind === 'wheat' ? 150 + Math.floor(rng() * 72) : 108 + Math.floor(rng() * 62)
    ctx.strokeStyle =
      kind === 'wheat' ? rgb255(tone + 32, tone + 6, tone * 0.48) : rgb255(tone * 0.78, tone + 26, tone * 0.46)
    ctx.lineWidth = 1.2 + rng() * 1.1
    ctx.beginPath()
    ctx.moveTo(x0, h - 1)
    ctx.quadraticCurveTo(x0, h * 0.5, topX, topY)
    ctx.stroke()
    if (kind === 'wheat') {
      // ear of wheat
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = rgb255(tone + 40, tone + 14, tone * 0.46)
        ctx.beginPath()
        ctx.ellipse(topX + (k % 2 === 0 ? -1.8 : 1.8), topY + k * 5.0, 1.9, 4.6, k % 2 === 0 ? -0.4 : 0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      // broad leaf
      ctx.fillStyle = rgb255(tone * 0.72, tone + 20, tone * 0.4)
      ctx.beginPath()
      ctx.ellipse(topX + (rng() - 0.5) * 8, topY + 30 + rng() * 40, 5, 14, (rng() - 0.5) * 0.8, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return toTexture(c, { srgb: true, wrap: false })
}

function createFlowerTexture(): THREE.CanvasTexture {
  const size = 64
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')!
  const rng = mulberry32(1401)
  for (let i = 0; i < 7; i++) {
    const x = 12 + rng() * 40
    const y = 14 + rng() * 34
    ctx.strokeStyle = 'rgba(80,96,42,0.9)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(32 + (rng() - 0.5) * 10, size - 2)
    ctx.lineTo(x, y)
    ctx.stroke()
    const col = rng() < 0.55 ? [232, 224, 196] : rng() < 0.5 ? [220, 188, 66] : [150, 130, 190]
    ctx.fillStyle = rgb255(col[0], col[1], col[2])
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2
      ctx.beginPath()
      ctx.arc(x + Math.cos(a) * 3, y + Math.sin(a) * 3, 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(180,140,40,0.95)'
    ctx.beginPath()
    ctx.arc(x, y, 1.8, 0, Math.PI * 2)
    ctx.fill()
  }
  return toTexture(c, { srgb: true, wrap: false })
}

export function createFoliageTextures(): FoliageTextures {
  return {
    needle: createNeedleTexture(),
    birch: createLeafCluster(['#6a7f36', '#8b9d45', '#aebc5a', '#c9d078'], 1021, 0.42, 0.42, 250, 0.75, true),
    oak: createLeafCluster(['#40552a', '#586e35', '#728842', '#8b9c52'], 1051, 0.44, 0.44, 320, 0.92, true),
    poplar: createLeafCluster(['#4d632f', '#697f3c', '#86994a', '#a0af5a'], 1081, 0.38, 0.43, 270, 0.82, true),
    bush: createLeafCluster(['#465c2e', '#60763a', '#7b8f4a', '#97a65c'], 1101, 0.44, 0.42, 280, 0.88, false),
    reeds: createReedsTexture(),
    grass: createGrassTexture(),
    wheat: createCropTexture('wheat'),
    greenCrop: createCropTexture('green'),
    flower: createFlowerTexture(),
  }
}

/* ------------------------------------------------------------------ *
 * Flags, base rings, signposts
 * ------------------------------------------------------------------ */

export function createFlagTexture(team: 'ally' | 'enemy'): THREE.CanvasTexture {
  const w = 512
  const h = 320
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  if (team === 'ally') {
    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0, '#56602e')
    grad.addColorStop(1, '#3d4520')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    // subtle cloth weave
    ctx.fillStyle = 'rgba(255,255,255,0.035)'
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h)
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
    // red star with gold rim
    const cx = w * 0.5
    const cy = h * 0.5
    const outer = 78
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : outer * 0.42
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = '#b8281f'
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = '#d6b055'
    ctx.stroke()
    // thin border
    ctx.strokeStyle = 'rgba(214,176,85,0.55)'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, w - 20, h - 20)
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0, '#8f211a')
    grad.addColorStop(1, '#61140f')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = 'rgba(0,0,0,0.05)'
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h)
    const cx = w * 0.5
    const cy = h * 0.5
    // iron-cross style emblem (Balkenkreuz)
    const arm = 118
    const half = 22
    ctx.fillStyle = '#e7e1d2'
    ctx.fillRect(cx - arm, cy - half - 7, arm * 2, (half + 7) * 2)
    ctx.fillRect(cx - half - 7, cy - arm, (half + 7) * 2, arm * 2)
    ctx.fillStyle = '#141210'
    ctx.fillRect(cx - arm + 12, cy - half, (arm - 12) * 2, half * 2)
    ctx.fillRect(cx - half, cy - arm + 12, half * 2, (arm - 12) * 2)
    ctx.strokeStyle = 'rgba(231,225,210,0.5)'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, w - 20, h - 20)
  }
  // dirt and weathering
  const rng = mulberry32(team === 'ally' ? 1501 : 1551)
  for (let i = 0; i < 24; i++) {
    const x = rng() * w
    const y = rng() * h
    const r = 10 + rng() * 40
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(30,24,16,0.16)')
    g.addColorStop(1, 'rgba(30,24,16,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  return toTexture(c, { srgb: true, wrap: false })
}

export function createBaseRingTexture(): THREE.CanvasTexture {
  const w = 1024
  const h = 64
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  // dashed chevrons around the perimeter
  for (let i = 0; i < 32; i++) {
    const x0 = (i / 32) * w
    const seg = w / 32
    const g = ctx.createLinearGradient(x0, 0, x0 + seg, 0)
    g.addColorStop(0, 'rgba(255,255,255,0.0)')
    g.addColorStop(0.2, 'rgba(255,255,255,0.95)')
    g.addColorStop(0.75, 'rgba(255,255,255,0.95)')
    g.addColorStop(1, 'rgba(255,255,255,0.0)')
    ctx.fillStyle = g
    ctx.fillRect(x0 + seg * 0.08, 14, seg * 0.56, 12)
    ctx.beginPath()
    ctx.moveTo(x0 + seg * 0.66, 12)
    ctx.lineTo(x0 + seg * 0.84, 32)
    ctx.lineTo(x0 + seg * 0.66, 52)
    ctx.lineTo(x0 + seg * 0.74, 52)
    ctx.lineTo(x0 + seg * 0.92, 32)
    ctx.lineTo(x0 + seg * 0.74, 12)
    ctx.closePath()
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fill()
    // inner tick
    ctx.fillRect(x0 + seg * 0.28, 38, seg * 0.2, 8)
  }
  return toTexture(c, { srgb: true, wrap: false })
}

export function createSignTexture(label: string, arrow: 'left' | 'right' | 'up'): THREE.CanvasTexture {
  const w = 512
  const h = 192
  const c = makeCanvas(w, h)
  const ctx = c.getContext('2d')!
  // weathered wood board
  ctx.fillStyle = '#6c5637'
  ctx.fillRect(0, 0, w, h)
  const rng = mulberry32(1701 + label.length * 31)
  for (let i = 0; i < 220; i++) {
    ctx.strokeStyle = `rgba(${40 + rng() * 40},${30 + rng() * 30},${18 + rng() * 20},${0.12 + rng() * 0.2})`
    ctx.lineWidth = 1 + rng() * 2
    const y = rng() * h
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(w, y + (rng() - 0.5) * 8)
    ctx.stroke()
  }
  ctx.strokeStyle = '#2f2416'
  ctx.lineWidth = 14
  ctx.strokeRect(7, 7, w - 14, h - 14)
  ctx.fillStyle = 'rgba(232,220,190,0.92)'
  ctx.font = 'bold 84px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, arrow === 'up' ? w * 0.5 : w * 0.54, h * 0.5 + 4)
  ctx.strokeStyle = 'rgba(232,220,190,0.9)'
  ctx.fillStyle = 'rgba(232,220,190,0.9)'
  ctx.lineWidth = 14
  if (arrow === 'left' || arrow === 'right') {
    const dir = arrow === 'left' ? 1 : -1
    const ax = arrow === 'left' ? w * 0.14 : w * 0.86
    ctx.beginPath()
    ctx.moveTo(ax - 42 * dir, h * 0.5 - 46)
    ctx.lineTo(ax, h * 0.5)
    ctx.lineTo(ax - 42 * dir, h * 0.5 + 46)
    ctx.stroke()
  }
  // chipped paint
  for (let i = 0; i < 60; i++) {
    const x = rng() * w
    const y = rng() * h
    ctx.fillStyle = `rgba(92,72,44,${0.5 + rng() * 0.4})`
    ctx.fillRect(x, y, 3 + rng() * 14, 2 + rng() * 5)
  }
  return toTexture(c, { srgb: true, wrap: false })
}

/* ------------------------------------------------------------------ *
 * Aggregate
 * ------------------------------------------------------------------ */

export interface WorldTextures {
  ground: Record<'grass' | 'dirt' | 'cobble' | 'sand' | 'rock', GroundTexSet>
  splat: THREE.DataTexture
  waterDepth: THREE.DataTexture
  env: THREE.DataTexture
  buildings: BuildingTextures
  foliage: FoliageTextures
  flagAlly: THREE.CanvasTexture
  flagEnemy: THREE.CanvasTexture
  baseRing: THREE.CanvasTexture
}

export function createWorldTextures(sunDir: THREE.Vector3): WorldTextures {
  const ground = {
    grass: generateGroundTexture('grass'),
    dirt: generateGroundTexture('dirt'),
    cobble: generateGroundTexture('cobble'),
    sand: generateGroundTexture('sand'),
    rock: generateGroundTexture('rock'),
  }
  return {
    ground,
    splat: createSplatTexture(),
    waterDepth: createWaterDepthTexture(),
    env: createEnvironmentTexture(sunDir),
    buildings: createBuildingTextures(),
    foliage: createFoliageTextures(),
    flagAlly: createFlagTexture('ally'),
    flagEnemy: createFlagTexture('enemy'),
    baseRing: createBaseRingTexture(),
  }
}

export function disposeWorldTextures(tex: WorldTextures): void {
  for (const k of Object.keys(tex.ground) as Array<keyof typeof tex.ground>) {
    tex.ground[k].map.dispose()
    tex.ground[k].normalMap.dispose()
  }
  tex.splat.dispose()
  tex.waterDepth.dispose()
  tex.env.dispose()
  for (const k of Object.keys(tex.buildings) as Array<keyof BuildingTextures>) tex.buildings[k].dispose()
  for (const k of Object.keys(tex.foliage) as Array<keyof FoliageTextures>) tex.foliage[k].dispose()
  tex.flagAlly.dispose()
  tex.flagEnemy.dispose()
  tex.baseRing.dispose()
}

export function fieldUniforms(): {
  xz: THREE.Vector4[]
  wd: THREE.Vector4[]
} {
  const xz: THREE.Vector4[] = []
  const wd: THREE.Vector4[] = []
  for (const f of FIELDS) {
    xz.push(new THREE.Vector4(f.x, f.z, 0, 0))
    wd.push(new THREE.Vector4(f.w, f.d, f.yaw, f.crop))
  }
  return { xz, wd }
}
