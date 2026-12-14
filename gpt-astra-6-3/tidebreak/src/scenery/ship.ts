import { Batch, p } from './mesh.ts'
import { tile } from './paint.ts'

const cream = 0xe2e0cf,
  hull = 0x59696b,
  amber = 0xe19426,
  dark = 0x263338,
  glass = 0x204451
const signs = [-1, 1]

/** The bridge, aft gantry, lifebuoys and deck hardware sit outside the play volume. */
export function ship(m: Batch, labels: Batch, lit: Batch) {
  const box = m.block.bind(m)
  box(0, -2.8, 0, 30.7, 5.59, 56, hull)
  for (const s of signs) {
    const band = s === 1 ? 0x136682 : 0xb5441f
    // Raised gunwale + rails along both sides
    box(15.22 * s, 0.055, 0, 0.44, 0.16, 55, 0x465457)
    for (const y of [0.45, 0.91]) box(15.17 * s, y, 0, 0.046, 0.046, 54, y > 0.5 ? amber : cream)
    for (let i = -26; i <= 26; i += 2) {
      box(15.17 * s, 0.52, i, 0.068, 0.85, 0.068, cream)
      box(15.17 * s, 0.18, i, 0.16, 0.18, 0.16, dark)
      if (i % 6 === 0) {
        box(15.17 * s, 0.85, i, 0.11, 0.32, 0.11, dark)
        lit.block(15.17 * s, 1.04, i, 0.09, 0.12, 0.09, 0xffedb0)
      }
    }
    for (const j of signs) {
      const z = 20 * j
      // Orange lifebuoy on a steel post
      box(15.28 * s, 1, z, 0.1, 2, 0.1, hull)
      const rim = (a: number) => p(15.09 * s, 1.18 + 0.36 * Math.sin(a), z + 0.36 * Math.cos(a))
      for (let i = 0; i < 16; i++)
        m.beam(rim((i * Math.PI) / 8), rim(((i + 1) * Math.PI) / 8), 0.122, i % 4 === 0 ? cream : 0xff5016)
      box(15.3 * s, 1.85, z, 0.17, 0.35, 0.51, cream)
      box(15.2 * s, 1.85, z, 0.04, 0.26, 0.42, 0x147052)
      box(15.17 * s, 1.85, z, 0.025, 0.17, 0.047, cream)
      box(15.17 * s, 1.85, z, 0.025, 0.047, 0.17, cream)
    }

    // Port and starboard access to the superstructure
    const aft = s === 1
    box(0, 1.79, 30 * s, 30.7, 3.69, 5.9, cream)
    box(0, 0.44, 27.05 * s, 30.72, 0.88, 0.12, hull)
    box(0, 2.76, 27.06 * s, 30.74, 0.23, 0.14, band)
    box(0, 3.7, 30 * s, 31, 0.16, 6.12, hull)
    for (let i = -15; i <= 15; i += 1.5) box(i, 4.2, 27.11 * s, 0.04, 0.86, 0.04, cream)
    for (const y of [4.18, 4.63]) box(0, y, 27.11 * s, 30.1, 0.042, 0.042, cream)
    for (let i = -14; i <= 14; i += 2) {
      box(i, 1.74, 27.03 * s, 0.12, 3.46, 0.14, 0xb7b9ad)
      box(i, 2.71, 26.97 * s, 0.23, 0.17, 0.12, dark)
      lit.block(i, 2.68, 26.9 * s, 0.162, 0.097, 0.04, 0xffecbd)
    }
    for (const u of signs) {
      const x = 8.9 * u
      box(x, 1.24, 27 * s, 1.44, 2.5, 0.18, hull)
      box(x, 1.19, 26.91 * s, 1.26, 2.32, 0.08, 0xa0acaa)
      box(x, 1.82, 26.86 * s, 0.5, 0.54, 0.06, dark)
      box(x, 1.82, 26.82 * s, 0.38, 0.42, 0.04, glass)
      box(x + 0.37, 1.15, 26.79 * s, 0.32, 0.08, 0.13, hull)
      for (const y of [0.32, 1.19, 2.09]) box(x - 0.59, y, 26.82 * s, 0.12, 0.23, 0.11, dark)
      box(u * 4.8, 1.45, 27 * s, 4.2, 1.9, 0.21, hull)
      for (let j = 0; j < 11; j++) box(u * 4.8, 0.65 + j * 0.16, 26.86 * s, 3.94, 0.058, 0.17, dark)
      for (const t of [-1, 1]) box(u * 4.8 + t * 1.22, 1.45, 26.79 * s, 0.034, 1.78, 0.04, cream)
      box(u * 11.9, 3.65, 28.13 * s, 2.45, 0.11, 2.16, dark)
      box(u * 11.9, 4.72, 28.13 * s, 2.25, 2.04, 1.89, cream)
      box(u * 11.9, 5.65, 28.13 * s, 2.41, 0.33, 2.06, band)
      box(u * 11.9, 4.8, 27.16 * s, 1.88, 0.82, 0.1, hull)
      for (let j = -4; j <= 4; j++) box(u * 11.9 + j * 0.2, 4.8, 27.08 * s, 0.063, 0.82, 0.09, dark)
    }
    labels.face(p(0, 1.62, 26.915 * s), p(-3.82 * s, 0, 0), p(0, 1.91, 0), 0xffffff, tile.sign(aft ? 0 : 1))

    // Different silhouettes at the bow and stern
    const width = aft ? 11 : 16
    const top = aft ? 7.5 : 9.5
    box(0, (top + 1.9) * 0.5, 30.72 * s, width - 3, top - 5.6, 5.2, cream)
    box(0, 4.34, 30.7 * s, width - 2.95, 0.45, 5.25, band)
    for (let j = 0; j < (aft ? 1 : 2); j++)
      for (let i = -3; i <= 3; i++) {
        box(i * 1.09, 5.16 + j * 1.76, 28.11 * s, 0.7, 0.68, 0.11, hull)
        box(i * 1.09, 5.16 + j * 1.76, 28.06 * s, 0.58, 0.55, 0.08, glass)
        box(i * 1.09, 5.28 + j * 1.76, 28 * s, 0.57, 0.15, 0.05, 0x527784)
        box(i * 1.09, 4.8 + j * 1.76, 28 * s, 0.81, 0.07, 0.19, hull)
      }
    for (const u of signs) {
      // Glazed wings overhanging the access ladders and engine vents.
      const X = (width / 2 - 1.68) * u
      box(X, top - 2.87, 28.01 * s, 0.16, 1.72, 0.28, hull)
      m.beam(p(X, top - 3.13, 28 * s), p(X + 1.45 * u, top - 2, 28 * s), 0.19, hull)
      box(X + u * 0.76, top - 2.12, 29.1 * s, 0.14, 0.23, 3.08, amber)
      box(X, top - 0.56, 27.36 * s, 0.074, 1.02, 0.084, cream)
      if (!aft) {
        const vent = 4.97 * u
        box(vent, 5.92, 28.1 * s, 1.36, 1.66, 0.24, hull)
        for (let j = 0; j < 7; j++) box(vent, 5.28 + j * 0.21, 27.94 * s, 1.23, 0.082, 0.17, 0x25323a)
      }
      const ladder = u * (width / 2 - 0.91)
      for (const side of signs) box(ladder + side * 0.27, top - 3.03, 28.22 * s, 0.051, 3.68, 0.061, amber)
      for (let i = 0; i < 11; i++) box(ladder, top - 1.29 - i * 0.34, 28.23 * s, 0.58, 0.057, 0.064, hull)
      box(u * (width * 0.5 - 0.69), top + 0.28, 27.63 * s, 0.83, 0.48, 0.32, dark)
      lit.block(u * (width * 0.5 - 0.69), top + 0.3, 27.45 * s, 0.66, 0.28, 0.065, 0xffe9bb)
    }
    for (const y of [top - 1.07, top - 0.64]) {
      box(0, y, 27.31 * s, width + 0.32, 0.053, 0.048, hull)
    }
    for (let j = 0; j <= 10; j++) box(width * (j / 10 - 0.5), top - 1.26, 27.31 * s, 0.058, 1.32, 0.056, hull)
    box(0, top - 1.81, 27.52 * s, width + 0.78, 0.09, 0.74, 0x343f43)
    box(0, top - 1.96, 30.72 * s, width + 0.85, 0.3, 6.41, hull)
    box(0, top - 1.61, 30.72 * s, width, 0.63, 6, cream)
    box(0, top - 1.2, 30.7 * s, width + 0.02, 0.17, 6.02, band)
    box(0, top - 0.65, 30.72 * s, width, 1.1, 6, glass)
    for (let j = 0; j <= 12; j++) {
      const x = width * (j / 12 - 0.5)
      box(x, top - 0.65, 27.71 * s, 0.101, 1.14, 0.2, cream)
      if (j < 12) {
        box(x + width / 24, top - 0.34, 27.697 * s, width / 12 - 0.13, 0.21, 0.045, 0x496879)
        box(x + width / 24, top - 0.85, 27.679 * s, width / 12 - 0.13, 0.058, 0.03, 0x132d36)
      }
    }
    for (const u of signs)
      for (let j = 0; j < 6; j++) box((width / 2) * u, top - 0.65, (28 + j) * s, 0.2, 1.1, 0.08, cream)
    box(0, top, 30.72 * s, width + 0.41, 0.21, 6.5, cream)
    box(0, top + 0.11, 30.72 * s, width + 0.51, 0.06, 6.63, hull)
    box(0, top + 0.55, 30.72 * s, 2.2, 0.86, 2.2, cream)
    for (const u of signs) {
      box(u * 3.3, top + 0.57, 29.3 * s, 0.85, 0.91, 0.85, hull)
      m.ellipsoid(3.3 * u, top + 1.42, 29.3 * s, 0.85, 0.85, 0.85, cream)
      box(u * (width * 0.5 - 0.55), top + 1.33, 29 * s, 0.053, 2.5, 0.053, dark)
      box(u * (width * 0.5 - 0.55), top + 1.5, 29 * s, 0.067, 0.06, 1.7, cream)
      box(u * (width * 0.5 - 0.55), top + 1.97, 29 * s, 0.067, 0.06, 1.17, cream)
      m.beam(p(u * 2.9, top, 30 * s), p(0, top + 4.5, 30 * s), 0.044, dark)
      m.beam(p(u * 7.3, top, 30.5 * s), p(u * 15.4, 5, 19 * s), 0.022, dark)
      box(u * 15.4, 2.45, 19 * s, 0.09, 5.2, 0.09, hull)
    }
    box(0, top + 3, 30 * s, 0.32, 5.8, 0.32, cream)
    box(0, top + 6, 30 * s, 0.071, 4.2, 0.071, dark)
    box(0, top + 3, 30 * s, 5.4, 0.17, 0.17, cream)
    box(0, top + 4.51, 30 * s, 3.4, 0.17, 0.17, cream)
    box(0, top + 5.91, 30 * s, 0.36, 0.3, 0.36, dark)
    lit.block(0, top + 6.11, 30 * s, 0.18, 0.22, 0.18, 0xff5730)
    for (const u of signs) {
      box(2.42 * u, top + 3.47, 30 * s, 0.078, 0.96, 0.078, dark)
      box(2.42 * u, top + 4.23, 30 * s, 0.18, 0.52, 0.18, cream)
    }
    crane(m, lit, labels, s)
  }
}

function crane(m: Batch, lit: Batch, labels: Batch, s: number) {
  const x = 16.82 * s,
    z = 7 * s
  const box = (u: number, y: number, w: number, h: number, d: number, color: number, t = 0) =>
    m.block(x - u * s, y, z + t, w, h, d, color)
  const beam = (u: number, v: number, r: number, t: number, width: number, color: number, offset = 0) =>
    m.beam(p(x - u * s, v, z + offset), p(x - r * s, t, z + offset), width, color)
  box(0, 3.25, 2.18, 7.23, 2.2, amber)
  for (const y of [1, 4.3, 5]) box(0, y, 2.25, 0.23, 2.25, dark)
  for (const side of signs) {
    box(0.98, 3.41, 0.16, 6.76, 0.17, 0x986033, side * 1.08)
    box(0.97, 3.41, 0.15, 6.76, 0.072, 0xe6a440, side * 0.88)
    box(1.23, 3.78, 0.068, 6.58, 0.064, hull, side * 0.32)
    for (const y of [0.5, 2.15, 3.61, 5.66, 6.54]) box(1.16, y, 0.28, 0.08, 0.076, dark, side * 0.32)
    for (const t of [-1, 0, 1]) box(1.68, 10.34, 0.064, 1.08, 0.077, hull, side * (t * 0.36 + 0.7))
    box(1.67, 10.6, 0.091, 0.17, 1.16, 0x4b6b71, side * 0.61)
    for (const v of [-1, 1]) box(1.01 + v * 0.43, 10.34, 0.098, 1.12, 0.081, hull, side * 1.228)
    box(1.02, 10.67, 1, 0.093, 0.085, 0x67858c, side * 1.224)
    box(0, 9.667, 2.93, 0.11, 0.17, 0x694829, side * 1.15)
    // A narrow service catwalk carries piping alongside the hoist beam.
    box(3, 11.22, 18, 0.09, 0.52, 0x87543a, side * 0.91)
    box(3, 11.03, 18, 0.085, 0.074, hull, side * 0.73)
    box(3, 11.89, 18, 0.05, 0.062, cream, side * 1.12)
    for (let j = -6; j <= 12; j += 2) box(j, 11.54, 0.043, 0.78, 0.052, 0x79513a, side * 1.12)
    for (const j of [6, 10]) box(j, 11.3, 0.17, 0.35, 0.095, dark, side * 0.804)
    labels.face(p(x + 4.49 * s, 10.77, z + side * 0.97), p(side * 2.59, 0, 0), p(0, 0.91, 0), 0xffffff, tile.crane)
    labels.face(p(x - 0.13 * s, 5.88, z + side * 1.118), p(side * 1.53, 0, 0), p(0, 0.78, 0), 0xffffff, tile.capacity)
  }
  for (let j = 0; j < 21; j++) box(1.23, 0.53 + j * 0.316, 0.083, 0.047, 0.71, hull)
  box(0, 6.52, 2.49, 0.24, 2.49, 0x684729)
  box(0, 6.79, 2.75, 0.18, 2.75, 0xa57638)
  box(0, 7, 3, 0.54, 3.27, hull)
  box(0, 7.88, 2.68, 1.53, 2.72, amber)
  box(0, 8.8, 3, 0.52, 3.14, dark)
  box(0, 10, 3, 2.25, 2.4, amber)
  box(1.05, 10.36, 1.19, 1.07, 2.43, glass)
  box(1.05, 11, 1.31, 0.21, 2.69, cream)
  box(3, 11.4, 18, 0.55, 1.6, amber)
  for (const u of [-5.3, -4.55, -3.8]) box(u, 10.87, 0.185, 1.21, 1.92, 0x3c4347)
  box(-4.5, 10.83, 2.89, 1.17, 1.87, hull)
  box(3, 12.73, 18, 0.22, 1.62, amber)
  for (const u of signs) {
    for (let i = 0; i < 18; i++) {
      const y = i % 2 ? 11.64 : 12.73
      beam(i - 6, y, i - 5, 24.37 - y, 0.153, amber, u * 0.66)
    }
    beam(-1.4, 12.68, -0.48, 17, 0.26, amber, u * 0.65)
    beam(1.4, 12.68, 0.48, 17, 0.26, amber, u * 0.65)
    for (const end of [-6, 6, 11.93]) beam(0, 17, end, 12.78, 0.049, dark, u * 0.61)
    beam(10 + u * 0.4, 11.23, 10 + u * 0.16, 8.8, 0.038, dark)
  }
  box(0, 17, 1.48, 0.28, 1.57, dark)
  box(0, 17.3, 0.25, 0.52, 0.25, cream)
  lit.block(x, 17.61, z, 0.23, 0.22, 0.23, 0xff5222)
  box(10, 11.16, 1.6, 0.55, 1.42, dark)
  box(10, 10.88, 1.49, 0.14, 1.26, hull)
  for (const u of signs) {
    box(10 + u * 0.42, 10.78, 0.43, 0.22, 0.87, amber)
    box(10, 8.63, 0.69, 0.24, 0.12, dark, u * 0.32)
  }
  box(10, 8.6, 0.67, 0.6, 0.63, amber)
  box(10, 8.7, 0.68, 0.14, 0.65, dark)
  beam(10, 8.5, 10.16, 8, 0.11, dark)
  beam(10.16, 8, 9.89, 7.91, 0.11, dark)
  beam(9.89, 7.91, 9.8, 8.1, 0.11, dark)
}
