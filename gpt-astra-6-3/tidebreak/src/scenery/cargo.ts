import type { Box } from '../contract.ts'
import { Batch, p } from './mesh.ts'
import { tile } from './paint.ts'

const steel = 0x919995
const black = 0x22292b
const signs = [-1, 1]

/** Local x always points along the longer edge, y=0 is the bottom. */
export function cargo(b: Box, solid: Batch, paint: Batch) {
  const { x, y, z, w, h, d, color, kind } = b
  const side = w > d
  const a = Math.max(w, d) * 0.5,
    c = Math.min(w, d) * 0.5
  const local = (u: number, v: number, t: number) => (side ? p(u, v, t) : p(t, v, -u))
  const at = (u: number, v: number, t: number) => local(u, v, t).add(p(x, y, z))
  const block = (u: number, v: number, t: number, W: number, H: number, D: number, tint: number) => {
    solid.block(...at(u, v, t).toArray(), side ? W : D, H, side ? D : W, tint)
  }
  const beam = (s: number, t: number, u: number, v: number, depth: number, width: number, tint: number) => {
    solid.beam(at(s, t, depth), at(u, v, depth), width, tint)
  }

  if (kind === 'container') {
    const style = color === 0x36536a || color === 0x354c62 ? 2 : color >> 16 > 150 ? 1 : 0
    const cap = 0x56595a
    block(0, h / 2, 0, a * 2 - 0.08, h - 0.04, c * 2 - 0.18, color)
    for (const s of signs) {
      // Keep each strip's U continuous so the brand follows the corrugation.
      const [x0, y0, w0, h0] = tile.side(style)
      const edge = (u: number, v: number, offset: number) => at(s * (a - 0.09) * (2 * u - 1), v, s * (c - offset))
      const fold = [
        [0, 0.07],
        [0.4, 0.07],
        [0.51, 0.018],
        [0.9, 0.018],
        [1, 0.07],
      ]
      for (let j = 0; j < 20; j++) {
        for (let k = 0; k < 4; k++) {
          const u = (j + fold[k][0]) / 20,
            v = (j + fold[k + 1][0]) / 20
          const du = fold[k][1],
            dv = fold[k + 1][1]
          paint.quad(edge(u, 0.08, du), edge(v, 0.08, dv), edge(v, h - 0.08, dv), edge(u, h - 0.08, du), 0xffffff, [
            x0 + w0 * u,
            y0,
            w0 * (v - u),
            h0,
          ])
        }
        if (s === 1) block(((j - 9.5) * (a * 2 - 0.25)) / 20, h - 0.006, 0, 0.12, 0.012, c * 2 - 0.22, color)
      }
      paint.face(
        at(s * (a - 0.034), h / 2, 0),
        local(0, 0, -s * (c * 2 - 0.17)),
        p(0, h - 0.15, 0),
        0xffffff,
        tile.door(style),
      )
      for (const v of [0.07, h - 0.07]) {
        block(0, v, s * (c - 0.05), a * 2, 0.14, 0.1, color)
        block(s * (a - 0.05), v, 0, 0.1, 0.14, c * 2, color)
        block(0, v + 0.04, s * (c - 0.008), a * 2 - 0.25, 0.012, 0.022, 0xaaa494)
      }
      for (const t of signs) {
        block(t * (a - 0.059), h / 2, s * (c - 0.055), 0.12, h, 0.11, color)
        for (const v of [0.078, h - 0.078]) {
          block(t * (a - 0.072), v, s * (c - 0.058), 0.16, 0.156, 0.128, cap)
          block(t * (a - 0.065), v, s * (c + 0.008), 0.075, 0.042, 0.006, black)
          block(t * (a + 0.009), v, s * (c - 0.052), 0.006, 0.065, 0.04, black)
        }
        for (let j = 0; j < 4; j++) {
          const v = 0.39 + (j * (h - 0.78)) / 3
          block(t * (a - 0.012), v, s * (c - 0.13), 0.042, 0.074, 0.21, steel)
          block(t * a, v, s * (c - 0.07), 0.042, 0.12, 0.044, cap)
        }
        for (const u of [0.16, c - 0.26]) {
          const o = u * t
          block(s * (a - 0.005), h / 2, o, 0.034, h - 0.24, 0.036, steel)
          block(s * (a + 0.014), h / 2, o + 0.014, 0.007, h - 0.24, 0.011, cap)
          for (const v of [0.21, h - 0.21, 0.95, 1.87]) block(s * a, v, o, 0.054, 0.057, 0.081, cap)
          block(s * (a + 0.014), 0.95, o + t * 0.1, 0.048, 0.046, 0.29, steel)
        }
      }
    }
    return
  }

  if (kind === 'crate') {
    const bracing = 0xc39968
    for (const s of signs) {
      paint.face(at(0, h / 2, s * (c - 0.061)), local(2 * a * s, 0, 0), p(0, h, 0), 0xffffff, tile.crate)
      paint.face(at(s * (a - 0.061), h / 2, 0), local(0, 0, -2 * c * s), p(0, h, 0), 0xffffff, tile.crate)
      paint.face(
        at(0, h / 2 + s * (h / 2 - 0.042), 0),
        local(2 * a, 0, 0),
        local(0, 0, -2 * c * s),
        0xffffff,
        tile.crate,
      )
      for (const v of [0.076, h - 0.076]) {
        block(0, v, s * (c - 0.046), 2 * a, 0.155, 0.092, bracing)
        block(s * (a - 0.046), v, 0, 0.092, 0.155, 2 * c, bracing)
      }
      beam(-a + 0.11, 0.11, a - 0.11, h - 0.11, s * (c - 0.035), 0.086, bracing)
      solid.beam(at(s * (a - 0.035), 0.11, -c + 0.11), at(s * (a - 0.035), h - 0.11, c - 0.11), 0.086, bracing)
      for (const t of signs) {
        const u = s * (a - 0.073),
          v = t * (c - 0.073)
        block(u, h / 2, v, 0.146, h, 0.146, bracing)
        block(u, h / 2, t * (c + 0.004), 0.061, h, 0.014, 0x524f40)
        block(s * (a + 0.004), h / 2, v, 0.014, h, 0.061, 0x524f40)
        for (const j of [0.085, h - 0.085]) {
          block(u, j, v, 0.17, 0.17, 0.17, 0x5c5b4c)
          block(u, j, t * (c + 0.013), 0.036, 0.036, 0.01, steel)
          block(s * (a + 0.013), j, v, 0.01, 0.036, 0.036, steel)
        }
      }
    }
    return
  }

  block(0, h / 2, 0, a * 2, h, c * 2 - 0.17, color)
  for (const s of signs) {
    paint.face(at(0, h / 2, s * (c - 0.08)), local(2 * a * s, 0, 0), p(0, h, 0), 0xffffff, tile.barrier)
    block(0, 0.085, s * (c - 0.059), 2 * a, 0.17, 0.12, 0x57514b)
    for (const v of signs) {
      block(s * (a - 0.055), h / 2, v * (c - 0.06), 0.11, h, 0.12, 0x3b3e3c)
      block(s * (a - 0.055), h - 0.14, v * c, 0.08, 0.1, 0.01, 0xff6b30)
    }
  }
}
