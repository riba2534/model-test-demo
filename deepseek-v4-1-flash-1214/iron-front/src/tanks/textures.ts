import * as THREE from 'three'
import { mulberry32 } from '../config.ts'
import type { Livery, TankSpec } from '../data/tanks.ts'

/** True in a real browser where a 2D canvas context is available. */
export function hasCanvas2D(): boolean {
  return makeCtx(2, 2) !== null
}

interface Ctx {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
}

function makeCtx(w: number, h: number): Ctx | null {
  if (typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    return { canvas, ctx }
  } catch {
    return null
  }
}

function canvasTexture(canvas: HTMLCanvasElement, srgb: boolean, wrap: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
  }
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

function wrapped(ctx: CanvasRenderingContext2D, S: number, fn: (ox: number, oy: number) => void): void {
  for (let dx = -S; dx <= S; dx += S) {
    for (let dy = -S; dy <= S; dy += S) {
      ctx.save()
      ctx.translate(dx, dy)
      fn(dx, dy)
      ctx.restore()
    }
  }
}

/** Visible dirt-grime and chipped-paint blobs. Layer order is deterministic. */
function drawWeathering(ctx: CanvasRenderingContext2D, S: number, rng: () => number, heavy: boolean): void {
  const k = S / 1024
  // large soft grime / dust clouds
  for (let i = 0; i < (heavy ? 38 : 22); i++) {
    const x = rng() * S
    const y = rng() * S
    const r = (30 + rng() * 110) * k
    const dark = rng() < 0.55
    wrapped(ctx, S, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, dark ? 'rgba(22,20,15,0.20)' : 'rgba(196,180,146,0.15)')
      g.addColorStop(1, dark ? 'rgba(22,20,15,0)' : 'rgba(196,180,146,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  // vertical streaks (rain / oil)
  for (let i = 0; i < 46; i++) {
    const x = rng() * S
    const y = rng() * S
    const len = (24 + rng() * 150) * k
    const w = (0.8 + rng() * 2.2) * k
    const a = 0.06 + rng() * 0.10
    const drift = (rng() - 0.5) * 4 * k
    wrapped(ctx, S, () => {
      const g = ctx.createLinearGradient(x, y, x, y + len)
      g.addColorStop(0, `rgba(20,18,14,${a})`)
      g.addColorStop(1, 'rgba(20,18,14,0)')
      ctx.strokeStyle = g
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + drift, y + len)
      ctx.stroke()
    })
  }
  // chipped paint clusters + rust
  const clusters = heavy ? 72 : 44
  for (let c = 0; c < clusters; c++) {
    const cx = rng() * S
    const cy = rng() * S
    const n = 2 + Math.floor(rng() * 6)
    for (let i = 0; i < n; i++) {
      const x = cx + (rng() - 0.5) * 26 * k
      const y = cy + (rng() - 0.5) * 20 * k
      const w = (1.2 + rng() * 5.5) * k
      const h = (1.0 + rng() * 3.2) * k
      const rust = rng() < 0.55
      const rot = rng() * Math.PI
      wrapped(ctx, S, () => {
        ctx.fillStyle = rust ? 'rgba(112,68,36,0.72)' : 'rgba(160,158,146,0.5)'
        ctx.beginPath()
        ctx.ellipse(x, y, w, h, rot, 0, Math.PI * 2)
        ctx.fill()
      })
    }
  }
  // larger paint chips with rust halo
  for (let i = 0; i < (heavy ? 26 : 14); i++) {
    const x = rng() * S
    const y = rng() * S
    const w = (2.2 + rng() * 5.5) * k
    const h = (1.6 + rng() * 4.0) * k
    const rot = rng() * Math.PI
    wrapped(ctx, S, () => {
      ctx.fillStyle = 'rgba(96,58,32,0.72)'
      ctx.beginPath()
      ctx.ellipse(x + 0.8 * k, y + 0.6 * k, w * 1.18, h * 1.18, rot, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(168,162,146,0.55)'
      ctx.beginPath()
      ctx.ellipse(x, y, w, h, rot, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  // fine scratches
  for (let i = 0; i < 36; i++) {
    const x = rng() * S
    const y = rng() * S
    const ang = rng() * Math.PI
    const len = (8 + rng() * 46) * k
    const style = rng() < 0.5 ? 'rgba(168,164,148,0.22)' : 'rgba(18,16,12,0.26)'
    const lw = (0.6 + rng() * 0.9) * k
    wrapped(ctx, S, () => {
      ctx.strokeStyle = style
      ctx.lineWidth = lw
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
      ctx.stroke()
    })
  }
  // fine specks
  for (let i = 0; i < 420; i++) {
    const x = rng() * S
    const y = rng() * S
    const s = (0.6 + rng() * 1.6) * k
    ctx.fillStyle = rng() < 0.5 ? 'rgba(16,14,10,0.22)' : 'rgba(190,178,150,0.16)'
    ctx.fillRect(x, y, s, s)
  }
}

function blobPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lobes: number, rng: () => number): void {
  ctx.beginPath()
  const pts: Array<[number, number]> = []
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2
    const rr = r * (0.62 + rng() * 0.55)
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr])
  }
  for (let i = 0; i < lobes; i++) {
    const p0 = pts[i]
    const p1 = pts[(i + 1) % lobes]
    const mx = (p0[0] + p1[0]) / 2
    const my = (p0[1] + p1[1]) / 2
    if (i === 0) ctx.moveTo(mx, my)
    else ctx.quadraticCurveTo(p0[0], p0[1], mx, my)
  }
  const first = pts[0]
  const last = pts[lobes - 1]
  ctx.quadraticCurveTo(last[0], last[1], (last[0] + first[0]) / 2, (last[1] + first[1]) / 2)
  ctx.closePath()
}

/** Tileable camouflage paint colour map + shared roughness/metalness/bump surface map. */
export function makePaintTextures(
  livery: Livery,
  variantId: string,
  quality: number,
): { map: THREE.CanvasTexture | null; surface: THREE.CanvasTexture | null } {
  const size = quality >= 2 ? 1024 : quality === 1 ? 512 : 256
  const c = makeCtx(size, size)
  let map: THREE.CanvasTexture | null = null
  const seed = hashString(variantId) + 17
  const rng = mulberry32(seed)
  if (c) {
    const { ctx } = c
    ctx.fillStyle = livery.base
    ctx.fillRect(0, 0, size, size)
    const german = livery.marking === 'cross'
    // camouflage
    if (german) {
      const colors = [livery.secondary, livery.accent]
      const isTiger = livery.base.toLowerCase() === '#8a7c54'
      // broad soft-edged tonal washes
      for (let i = 0; i < 12; i++) {
        const color = colors[i % 2]
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.08 + rng() * 0.12)
        const lobes = 8 + Math.floor(rng() * 5)
        const seedR = Math.floor(rng() * 1e9)
        ctx.fillStyle = color
        ctx.globalAlpha = isTiger ? 0.28 : 0.36
        wrapped(ctx, size, () => {
          const r2 = mulberry32(seedR)
          blobPath(ctx, x, y, r, lobes, r2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
      // sharper irregular camo patches
      const patchCount = isTiger ? 16 : 24
      for (let i = 0; i < patchCount; i++) {
        const color = colors[(i + (i >> 1)) % 2]
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.035 + rng() * 0.075)
        const lobes = 4 + Math.floor(rng() * 5)
        const seedR = Math.floor(rng() * 1e9)
        ctx.fillStyle = color
        ctx.globalAlpha = isTiger ? 0.42 : 0.62
        wrapped(ctx, size, () => {
          const r2 = mulberry32(seedR)
          blobPath(ctx, x, y, r, lobes, r2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
      // faint light overspray mottling
      for (let i = 0; i < 20; i++) {
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.02 + rng() * 0.05)
        const color = i % 2 === 0 ? livery.secondary : livery.base
        const lobes = 5 + Math.floor(rng() * 4)
        const seedR = Math.floor(rng() * 1e9)
        ctx.fillStyle = color
        ctx.globalAlpha = 0.28
        wrapped(ctx, size, () => {
          const r2 = mulberry32(seedR)
          blobPath(ctx, x, y, r, lobes, r2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
      // soft dark green / brown wash variation
      for (let i = 0; i < 18; i++) {
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.04 + rng() * 0.09)
        wrapped(ctx, size, () => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r)
          g.addColorStop(0, i % 2 === 0 ? 'rgba(38,42,32,0.20)' : 'rgba(122,108,76,0.16)')
          g.addColorStop(1, 'rgba(38,42,32,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fill()
        })
      }
    } else {
      // Soviet: deep green with darker / lighter mottled patches
      for (let i = 0; i < 18; i++) {
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.07 + rng() * 0.12)
        const color = i % 3 === 0 ? livery.secondary : i % 3 === 1 ? livery.accent : livery.base
        const lobes = 6 + Math.floor(rng() * 5)
        const seedR = Math.floor(rng() * 1e9)
        ctx.fillStyle = color
        ctx.globalAlpha = i % 3 === 2 ? 0.3 : 0.45
        wrapped(ctx, size, () => {
          const r2 = mulberry32(seedR)
          blobPath(ctx, x, y, r, lobes, r2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
      // smaller mottles
      for (let i = 0; i < 26; i++) {
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.025 + rng() * 0.055)
        const color = i % 2 === 0 ? livery.secondary : livery.accent
        const lobes = 4 + Math.floor(rng() * 4)
        const seedR = Math.floor(rng() * 1e9)
        ctx.fillStyle = color
        ctx.globalAlpha = 0.34
        wrapped(ctx, size, () => {
          const r2 = mulberry32(seedR)
          blobPath(ctx, x, y, r, lobes, r2)
          ctx.fill()
        })
        ctx.globalAlpha = 1
      }
      // sun-bleached highlights and dusty wash
      for (let i = 0; i < 16; i++) {
        const x = rng() * size
        const y = rng() * size
        const r = size * (0.05 + rng() * 0.1)
        wrapped(ctx, size, () => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r)
          g.addColorStop(0, i % 3 === 0 ? 'rgba(154,160,112,0.16)' : 'rgba(160,146,110,0.13)')
          g.addColorStop(1, 'rgba(150,160,112,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.fill()
        })
      }
    }
    drawWeathering(ctx, size, rng, quality >= 2)
    map = canvasTexture(c.canvas, true, true)
  }

  // Shared ORM-ish surface map: R bump, G roughness, B metalness.
  const ss = 256
  const sc = makeCtx(ss, ss)
  let surface: THREE.CanvasTexture | null = null
  if (sc) {
    const { ctx } = sc
    const img = ctx.createImageData(ss, ss)
    const data = img.data
    const sRng = mulberry32(seed + 91)
    const grid = 8
    const lattice = new Float32Array(grid * grid)
    for (let i = 0; i < lattice.length; i++) lattice[i] = sRng()
    const sample = (x: number, y: number): number => {
      const fx = (x / ss) * grid
      const fy = (y / ss) * grid
      const x0 = Math.floor(fx) % grid
      const y0 = Math.floor(fy) % grid
      const x1 = (x0 + 1) % grid
      const y1 = (y0 + 1) % grid
      const tx = fx - Math.floor(fx)
      const ty = fy - Math.floor(fy)
      const sx = tx * tx * (3 - 2 * tx)
      const sy = ty * ty * (3 - 2 * ty)
      const a = lattice[y0 * grid + x0]
      const b = lattice[y0 * grid + x1]
      const c2 = lattice[y1 * grid + x0]
      const d = lattice[y1 * grid + x1]
      return (a + (b - a) * sx) * (1 - sy) + (c2 + (d - c2) * sx) * sy
    }
    for (let y = 0; y < ss; y++) {
      for (let x = 0; x < ss; x++) {
        const n1 = sample(x * 2, y * 2) * 0.65 + sample(x * 4 + 31, y * 4 + 17) * 0.35
        const n2 = sample(x + 70, y + 13)
        const n3 = sample(x * 3 + 5, y * 3 + 91)
        const i = (y * ss + x) * 4
        data[i] = Math.max(0, Math.min(255, 128 + (n1 - 0.5) * 120))
        data[i + 1] = Math.max(70, Math.min(245, 158 + (n2 - 0.5) * 95 + (n3 - 0.5) * 30))
        data[i + 2] = Math.max(14, Math.min(110, 34 + (n3 - 0.5) * 44))
        data[i + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
    // metal scratches: low roughness, higher metalness (encoded G low, B high)
    for (let i = 0; i < 28; i++) {
      const x = sRng() * ss
      const y = sRng() * ss
      const ang = sRng() * Math.PI
      const len = 8 + sRng() * 30
      ctx.strokeStyle = `rgba(${180 + Math.floor(sRng() * 60)}, ${70 + Math.floor(sRng() * 40)}, ${170 + Math.floor(sRng() * 60)}, 0.85)`
      ctx.lineWidth = 0.8 + sRng() * 1.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
      ctx.stroke()
    }
    surface = canvasTexture(sc.canvas, false, true)
  }
  return { map, surface }
}

/** Wheel face + tread strip texture laid out to match the unit wheel geometry UVs. */
export function makeWheelTexture(livery: Livery, variantId: string): THREE.CanvasTexture | null {
  const S = 256
  const c = makeCtx(S, S)
  if (!c) return null
  const { ctx } = c
  const rng = mulberry32(hashString(variantId) + 301)
  ctx.fillStyle = livery.base
  ctx.fillRect(0, 0, S, S)
  // ambient camo on background
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? livery.secondary : livery.accent
    ctx.globalAlpha = 0.35
    blobPath(ctx, rng() * S, rng() * S, 30 + rng() * 60, 7, rng)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // tread strip: u in [0.54, 0.96] -> x [138, 246], v in [0.12,0.88] -> y [31,225] (flipY: v=0 bottom maps y=256)
  // With flipY=true, canvas y = S * (1 - v). v 0.12..0.88 -> y 30.7..225.3 (symmetric so ok)
  const tx0 = 0.54 * S
  const tx1 = 0.96 * S
  const ty0 = 0.12 * S
  const ty1 = 0.88 * S
  ctx.fillStyle = '#1c1b19'
  ctx.fillRect(tx0, ty0, tx1 - tx0, ty1 - ty0)
  // tread lugs: alternating blocks across the strip
  const cols = 8
  const rows = 6
  const cw = (tx1 - tx0) / cols
  const rh = (ty1 - ty0) / rows
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const dark = (r + k) % 2 === 0
      ctx.fillStyle = dark ? '#161513' : '#272521'
      ctx.fillRect(tx0 + k * cw + 1, ty0 + r * rh + 1.5, cw - 2, rh - 3)
    }
  }
  // center guide groove
  ctx.fillStyle = 'rgba(8,8,7,0.8)'
  ctx.fillRect(tx0, S * 0.5 - 3, tx1 - tx0, 6)
  // mud/dust on tread
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(126,104,72,0.35)' : 'rgba(18,16,12,0.35)'
    const x = tx0 + rng() * (tx1 - tx0)
    const y = ty0 + rng() * (ty1 - ty0)
    ctx.beginPath()
    ctx.ellipse(x, y, 1 + rng() * 4, 1 + rng() * 3, rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }

  // planar wheel face centered at (0.27, 0.5) radius 0.23 in UV -> canvas center (0.27*S, S*(1-0.5)) = (69,128)
  // v = 0.5 + z*0.23 -> canvas y = S*(1 - v) = 128 - z*0.23*S; symmetric circle so simple center (69,128)
  const cx = 0.27 * S
  const cy = S * 0.5
  const R = 0.23 * S
  // rubber tire ring
  ctx.fillStyle = '#1d1c1a'
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.fill()
  // rubber shoulder highlight
  ctx.strokeStyle = 'rgba(70,66,58,0.55)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2)
  ctx.stroke()
  // painted steel disc
  const rd = R * 0.75
  ctx.fillStyle = livery.base
  ctx.beginPath()
  ctx.arc(cx, cy, rd, 0, Math.PI * 2)
  ctx.fill()
  // camo blotch on disc
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, rd, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = livery.secondary
  ctx.globalAlpha = 0.7
  blobPath(ctx, cx + rd * 0.25, cy - rd * 0.3, rd * 0.7, 8, rng)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.restore()
  // disc rim ring
  ctx.strokeStyle = '#262621'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, rd, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(130,130,116,0.35)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(cx, cy, rd * 0.9, 0, Math.PI * 2)
  ctx.stroke()
  // bolts
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const bx = cx + Math.cos(a) * rd * 0.62
    const by = cy + Math.sin(a) * rd * 0.62
    ctx.fillStyle = '#3c3d38'
    ctx.beginPath()
    ctx.arc(bx, by, R * 0.075, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(190,188,170,0.4)'
    ctx.beginPath()
    ctx.arc(bx - 0.8, by - 0.8, R * 0.035, 0, Math.PI * 2)
    ctx.fill()
  }
  // hub
  ctx.fillStyle = '#2f302c'
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#4a4b44'
  ctx.beginPath()
  ctx.arc(cx, cy, R * 0.09, 0, Math.PI * 2)
  ctx.fill()
  // grime and scratches over the face
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, R, 0, Math.PI * 2)
  ctx.clip()
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(24,20,14,0.25)' : 'rgba(138,118,86,0.22)'
    const a = rng() * Math.PI * 2
    const rr = rng() * R
    ctx.beginPath()
    ctx.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 1 + rng() * 4, 1 + rng() * 3, rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 10; i++) {
    const a = rng() * Math.PI * 2
    const rr = rng() * R
    ctx.strokeStyle = 'rgba(170,164,146,0.35)'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    ctx.lineTo(cx + Math.cos(a) * rr + (rng() - 0.5) * 22, cy + Math.sin(a) * rr + (rng() - 0.5) * 22)
    ctx.stroke()
  }
  ctx.restore()

  const tex = canvasTexture(c.canvas, true, true)
  return tex
}

/** Generic tileable steel / rust / mud texture for track links. */
export function makeTrackTexture(livery: Livery, variantId: string): THREE.CanvasTexture | null {
  const S = 256
  const c = makeCtx(S, S)
  if (!c) return null
  const { ctx } = c
  const rng = mulberry32(hashString(variantId) + 733)
  ctx.fillStyle = livery.track
  ctx.fillRect(0, 0, S, S)
  // worn steel patches
  for (let i = 0; i < 30; i++) {
    const x = rng() * S
    const y = rng() * S
    const r = 10 + rng() * 40
    wrapped(ctx, S, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const rust = rng() < 0.55
      g.addColorStop(0, rust ? 'rgba(128,78,42,0.55)' : 'rgba(132,130,118,0.42)')
      g.addColorStop(1, rust ? 'rgba(128,78,42,0)' : 'rgba(132,130,118,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  // mud
  for (let i = 0; i < 40; i++) {
    const x = rng() * S
    const y = rng() * S
    wrapped(ctx, S, () => {
      ctx.fillStyle = 'rgba(112,96,68,0.28)'
      ctx.beginPath()
      ctx.ellipse(x, y, 2 + rng() * 9, 1 + rng() * 6, rng() * 3, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  // scratches / bare metal
  for (let i = 0; i < 30; i++) {
    const x = rng() * S
    const y = rng() * S
    const ang = rng() * Math.PI
    const len = 6 + rng() * 28
    wrapped(ctx, S, () => {
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(176,172,158,0.4)' : 'rgba(12,11,9,0.45)'
      ctx.lineWidth = 0.7 + rng() * 1.2
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
      ctx.stroke()
    })
  }
  return canvasTexture(c.canvas, true, true)
}

/** Tactical number + national marking strip: left half marking, right half number. */
export function makeDecalTexture(spec: TankSpec, number: string, quality: number): THREE.CanvasTexture | null {
  const W = quality >= 2 ? 1024 : 512
  const H = W / 4
  const c = makeCtx(W, H)
  if (!c) return null
  const { ctx } = c
  const rng = mulberry32(hashString(spec.id) + 997)
  ctx.clearRect(0, 0, W, H)
  const markColor = spec.livery.markingColor
  const cx = W * 0.25
  const cy = H * 0.5
  const R = H * 0.34
  ctx.lineJoin = 'round'
  if (spec.livery.marking === 'star') {
    const pts: Array<[number, number]> = []
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 === 0 ? R : R * 0.4
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr])
    }
    ctx.beginPath()
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])))
    ctx.closePath()
    ctx.fillStyle = markColor
    ctx.fill()
    ctx.strokeStyle = 'rgba(232,226,207,0.92)'
    ctx.lineWidth = Math.max(2, W / 260)
    ctx.stroke()
    // inner subtle border
    ctx.strokeStyle = 'rgba(20,18,14,0.35)'
    ctx.lineWidth = Math.max(1, W / 700)
    ctx.stroke()
  } else {
    // Balkenkreuz: flared light cross outline with black core
    const armL = R * 1.9
    const cw = R * 0.34
    const ew = R * 0.5
    const drawCross = (len: number, w: number, flare: number, color: string): void => {
      ctx.fillStyle = color
      // horizontal bar
      ctx.beginPath()
      ctx.moveTo(cx - len, cy - flare)
      ctx.lineTo(cx - len, cy + flare)
      ctx.lineTo(cx - w, cy + w)
      ctx.lineTo(cx + w, cy + w)
      ctx.lineTo(cx + len, cy + flare)
      ctx.lineTo(cx + len, cy - flare)
      ctx.lineTo(cx + w, cy - w)
      ctx.lineTo(cx - w, cy - w)
      ctx.closePath()
      ctx.fill()
      // vertical bar
      ctx.beginPath()
      ctx.moveTo(cx - flare, cy - len)
      ctx.lineTo(cx + flare, cy - len)
      ctx.lineTo(cx + w, cy - w)
      ctx.lineTo(cx + w, cy + w)
      ctx.lineTo(cx + flare, cy + len)
      ctx.lineTo(cx - flare, cy + len)
      ctx.lineTo(cx - w, cy + w)
      ctx.lineTo(cx - w, cy - w)
      ctx.closePath()
      ctx.fill()
    }
    drawCross(armL, cw + R * 0.12, ew, 'rgba(20,20,18,0.55)')
    drawCross(armL, cw, ew * 0.9, markColor)
    drawCross(armL, cw * 0.52, ew * 0.42, '#161614')
  }
  // tactical number on the right half
  const ncx = W * 0.74
  ctx.font = `bold ${Math.floor(H * 0.7)}px "Arial Narrow", "Impact", "Haettenschweiler", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(16,16,12,0.55)'
  ctx.lineWidth = Math.max(4, H * 0.035)
  ctx.strokeText(number, ncx, H * 0.54)
  ctx.fillStyle = '#efe9d8'
  ctx.fillText(number, ncx, H * 0.54)
  // light paint wear on number
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 90; i++) {
    const x = W * 0.5 + rng() * W * 0.5
    const y = rng() * H
    ctx.fillStyle = `rgba(0,0,0,${0.15 + rng() * 0.35})`
    ctx.beginPath()
    ctx.ellipse(x, y, 0.6 + rng() * 2.4, 0.5 + rng() * 1.6, rng() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  return canvasTexture(c.canvas, true, false)
}

/** Shared charred / burnt wreck texture. */
export function makeCharredTexture(): THREE.CanvasTexture | null {
  const S = 256
  const c = makeCtx(S, S)
  if (!c) return null
  const { ctx } = c
  const rng = mulberry32(4242)
  ctx.fillStyle = '#352f2a'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const x = rng() * S
    const y = rng() * S
    const r = 10 + rng() * 44
    wrapped(ctx, S, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      const kind = rng()
      g.addColorStop(0, kind < 0.4 ? 'rgba(58,48,40,0.6)' : kind < 0.75 ? 'rgba(104,62,36,0.45)' : 'rgba(150,140,124,0.22)')
      g.addColorStop(1, 'rgba(20,18,15,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    })
  }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = rng() < 0.5 ? 'rgba(10,9,8,0.5)' : 'rgba(90,84,72,0.3)'
    ctx.fillRect(rng() * S, rng() * S, 1 + rng() * 2.5, 1 + rng() * 2.5)
  }
  return canvasTexture(c.canvas, true, true)
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
