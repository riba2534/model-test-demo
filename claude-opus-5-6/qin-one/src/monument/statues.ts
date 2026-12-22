/** 雕像：金人、石兽、螭首、龙首、飞鸟；阙楼 */
import type { BufferGeometry } from 'three'
import { Geo, type V3 } from './geo.ts'
import { C } from './kit.ts'
import { ball, blend, cone, mirror, sculpt, slabBox, smax, smin, type Sculpt } from './sdf.ts'

/** 蹲踞的镇兽，面朝 +z，高约 1 */
export function beast(cell = 0.063): Sculpt {
  const half = blend(0.09,
    cone([0, 0.38, -0.12], [0, 0.6, 0.12], 0.2, 0.19), ball([0, 0.3, -0.2], [0.23, 0.27, 0.25]), ball([0, 0.58, 0.2], [0.17, 0.22, 0.15]),
    cone([0.13, 0.5, 0.2], [0.15, 0.06, 0.34], 0.09, 0.062), ball([0.15, 0.05, 0.4], [0.085, 0.06, 0.12]),
    ball([0.19, 0.22, -0.12], [0.11, 0.2, 0.19]), ball([0.21, 0.06, 0.08], [0.085, 0.07, 0.19]),
    cone([0, 0.68, 0.2], [0, 0.82, 0.28], 0.15, 0.14))
  const head = blend(0.05, ball([0, 0.87, 0.3], [0.165, 0.145, 0.17]), ball([0, 0.83, 0.45], [0.11, 0.085, 0.1]), cone([0.05, 0.92, 0.41], [0.13, 0.95, 0.34], 0.036, 0.04), cone([0.1, 0.97, 0.24], [0.17, 1.08, 0.16], 0.04, 0.018), cone([0.0, 1.0, 0.3], [0, 1.06, 0.14], 0.045, 0.03),
    cone([0.13, 0.78, 0.3], [0.19, 0.7, 0.18], 0.06, 0.03), cone([0.08, 0.75, 0.33], [0.12, 0.62, 0.3], 0.05, 0.025))
  const tail = blend(0.05, cone([0, 0.3, -0.42], [0, 0.62, -0.45], 0.06, 0.065), cone([0, 0.62, -0.45], [0, 0.74, -0.33], 0.065, 0.035))
  const mouth = slabBox([0, 0.8, 0.52], [0.13, 0.018, 0.1], 0.01), eye = ball([0.075, 0.905, 0.425], [0.026, 0.024, 0.026])
  const wing = blend(0.03, cone([0.19, 0.6, 0.02], [0.23, 0.72, -0.24], 0.055, 0.02), cone([0.2, 0.52, 0], [0.245, 0.58, -0.3], 0.05, 0.018), cone([0.2, 0.45, 0], [0.24, 0.46, -0.27], 0.045, 0.015))
  const base = slabBox([0, 0, 0], [0.3, 0.035, 0.56], 0.01)
  return sculpt(mirror((x, y, z) => {
    let d = smin(half(x, y, z), head(x, y, z), 0.06)
    d = smin(d, tail(x, y, z), 0.04); d = smax(d, -mouth(x, y, z), 0.02); d = Math.min(d, eye(x, y, z)); d = smin(d, wing(x, y, z), 0.015)
    return Math.min(d, base(x, y, z))
  }), [-0.36, -0.06, -0.62], [0.36, 1.14, 0.62], cell)
}

/** 螭首：台沿的排水兽头，朝 +z 伸出，长约 1 */
export function chi(cell = 0.115): Sculpt {
  const f = blend(0.06, cone([0, 0, -0.35], [0, 0.03, 0.25], 0.23, 0.22), ball([0, 0.08, 0.34], [0.23, 0.2, 0.24]), ball([0, 0.09, 0.62], [0.16, 0.1, 0.2]), cone([0, -0.1, 0.35], [0, -0.13, 0.66], 0.12, 0.075), cone([0.09, 0.22, 0.42], [0.19, 0.2, 0.3], 0.055, 0.05),
    cone([0.12, 0.24, 0.24], [0.2, 0.36, -0.06], 0.05, 0.025), cone([0.2, 0.02, 0.2], [0.29, 0.05, -0.05], 0.06, 0.02), cone([0.18, -0.12, 0.22], [0.26, -0.14, 0], 0.055, 0.02), ball([0.05, 0.19, 0.76], [0.05, 0.045, 0.05]))
  const mouth = slabBox([0, -0.02, 0.66], [0.2, 0.035, 0.24], 0.02), hole = cone([0, -0.02, 0.3], [0, -0.02, 0.9], 0.055), eye = ball([0.115, 0.2, 0.47], [0.042, 0.04, 0.042])
  return sculpt(mirror((x, y, z) => Math.min(smax(smax(f(x, y, z), -mouth(x, y, z), 0.03), -hole(x, y, z), 0.02), eye(x, y, z))), [-0.4, -0.36, -0.5], [0.4, 0.5, 0.95], cell)
}

/** 龙首，朝 +z */
export function dragonHead(cell = 0.035): Sculpt {
  const f = blend(0.05, cone([0, -0.12, -0.4], [0, 0, 0], 0.13, 0.16), ball([0, 0.04, 0.12], [0.15, 0.13, 0.2]), cone([0, 0.03, 0.2], [0, 0.05, 0.56], 0.1, 0.065), cone([0, -0.07, 0.14], [0, -0.14, 0.46], 0.07, 0.035), cone([0.07, 0.13, 0.18], [0.14, 0.13, 0.08], 0.04, 0.04),
    cone([0.08, 0.14, 0.02], [0.15, 0.28, -0.34], 0.036, 0.012), cone([0.13, 0.22, -0.18], [0.24, 0.3, -0.2], 0.02, 0.008), cone([0.12, 0, 0], [0.26, 0.02, -0.18], 0.05, 0.01), cone([0.11, -0.07, 0.02], [0.2, -0.13, -0.16], 0.045, 0.01), ball([0.035, 0.11, 0.56], [0.035, 0.035, 0.04]), cone([0.05, 0.05, 0.54], [0.2, 0.0, 0.66], 0.014, 0.005))
  const eye = ball([0.09, 0.13, 0.2], [0.03, 0.03, 0.03])
  return sculpt(mirror((x, y, z) => Math.min(f(x, y, z), eye(x, y, z))), [-0.32, -0.32, -0.56], [0.32, 0.4, 0.74], cell)
}

/** 展翅的鸟，朝 +z，翼展约 2 */
export function bird(cell = 0.045): Sculpt {
  const f = blend(0.05, ball([0, 0, 0], [0.14, 0.15, 0.34]), cone([0, 0.08, 0.22], [0, 0.34, 0.4], 0.09, 0.055), ball([0, 0.4, 0.45], [0.07, 0.07, 0.09]), cone([0, 0.39, 0.52], [0, 0.35, 0.68], 0.03, 0.008), cone([0, 0.46, 0.4], [0, 0.58, 0.28], 0.022, 0.012), cone([0.02, -0.1, 0], [0.05, -0.34, 0.03], 0.035, 0.022))
  const wing = blend(0.03, cone([0.1, 0.07, 0.1], [0.5, 0.34, 0.12], 0.06, 0.05), cone([0.5, 0.34, 0.12], [0.98, 0.48, -0.12], 0.05, 0.02),
    ...[0, 1, 2, 3, 4].map(i => { const t = i / 4, a: V3 = [0.22 + 0.6 * t, 0.16 + 0.27 * t, 0.06]; return cone(a, [a[0] + 0.1 + 0.1 * t, a[1] + 0.02, -0.42 + 0.06 * t], 0.05, 0.022) }))
  const tail = blend(0.02, ...[0, 1, 2].map(i => cone([0.03 * i, -0.02, -0.26], [0.16 * i, 0.1 - 0.03 * i, -0.86 + 0.09 * i], 0.05, 0.028)))
  return sculpt(mirror((x, y, z) => smin(f(x, y, z), Math.min(wing(x, y, z), tail(x, y, z)), 0.04)), [-1.06, -0.4, -0.95], [1.06, 0.64, 0.74], cell)
}

/** 金人：收天下之兵所铸，拱手持笏，身高取 1 */
function colossus(cell = 0.0235): Sculpt {
  const robe = blend(0.03, cone([0, 0.06, 0], [0, 0.42, 0], 0.15, 0.115), cone([0, 0.42, 0], [0, 0.6, -0.005], 0.112, 0.105), ball([0, 0.68, 0], [0.128, 0.12, 0.092]), cone([0.05, 0.775, 0], [0.135, 0.745, 0], 0.05, 0.05), cone([0.14, 0.745, 0], [0.18, 0.585, 0.02], 0.052, 0.05), cone([0.18, 0.585, 0.02], [0.045, 0.6, 0.135], 0.052, 0.05), cone([0.135, 0.55, 0.075], [0.15, 0.32, 0.075], 0.052, 0.034), cone([0.075, 0.55, 0.12], [0.085, 0.36, 0.115], 0.04, 0.026))
  const head = blend(0.018, cone([0, 0.79, 0], [0, 0.85, 0.005], 0.042, 0.04), ball([0, 0.895, 0.008], [0.05, 0.062, 0.054]), cone([0, 0.905, 0.06], [0, 0.885, 0.068], 0.009, 0.012), cone([0, 0.862, 0.052], [0, 0.765, 0.078], 0.022, 0.007), cone([0.05, 0.9, 0], [0.056, 0.87, 0], 0.012, 0.01), cone([0.012, 0.913, 0.052], [0.036, 0.911, 0.043], 0.009, 0.008))
  const crown = blend(0.008, slabBox([0, 0.95, 0], [0.05, 0.016, 0.05], 0.012), slabBox([0, 0.985, -0.006], [0.03, 0.03, 0.045], 0.01), slabBox([0, 1.018, 0.004], [0.052, 0.006, 0.085], 0.004))
  const belt = slabBox([0, 0.545, 0], [0.12, 0.014, 0.118], 0.012), foot = ball([0.055, 0.012, 0.13], [0.05, 0.035, 0.075]), hu = slabBox([0, 0.7, 0.175], [0.018, 0.1, 0.006], 0.005)
  return sculpt(mirror((x, y, z) => {
    const a = Math.atan2(z, x), low = Math.max(0, Math.min(1, (0.52 - y) * 4)), fold = Math.sin(a * 17 + Math.sin(y * 9) * 0.8) * 0.0065 * low - 0.004 * Math.max(0, Math.sin(y * 95 + x * 22)) * (y > 0.55 && y < 0.78 ? 1 : 0)
    const zz = z * 1.12
    let d = robe(x, y, zz) + fold
    d = Math.min(d, belt(x, y, zz), foot(x, y, z)); d = smin(d, head(x, y, z), 0.012); d = Math.min(d, crown(x, y, z), hu(x, y, z))
    return d
  }), [-0.25, -0.03, -0.19], [0.25, 1.04, 0.24], cell)
}

export function colossusGeometry(): BufferGeometry {
  const g = new Geo(12000)
  // 石座三层，金人立其上；整体以 1 为身高
  g.mat = C.STONE; g.seed = 0.4
  g.box(0, 0.03, 0, 0.66, 0.06, 0.6, 0.006); g.box(0, 0.09, 0, 0.56, 0.07, 0.5, 0.006); g.box(0, 0.145, 0, 0.6, 0.045, 0.54, 0.006)
  g.push().move(0, 0.165, 0); g.mat = C.BRONZE; g.seed = 0.6; g.add(colossus()); g.pop()
  return g.build()
}

/** 石兽连座 */
export function beastGeometry(s: Sculpt): BufferGeometry {
  const g = new Geo(6000)
  g.mat = C.STONE; g.seed = 0.7
  g.box(0, 0.2, 0, 1.0, 0.4, 1.5, 0.03); g.box(0, 0.44, 0, 0.86, 0.12, 1.32, 0.03)
  g.push().move(0, 0.52, 0).scale(1.25); g.add(s); g.pop()
  return g.build()
}

export function chiGeometry(): BufferGeometry {
  const g = new Geo(3000)
  g.mat = C.STONE; g.seed = 0.5; g.add(chi())
  return g.build()
}

/** 四阿顶：带反宇的庑殿屋面 */
function roof(g: Geo, w: number, d: number, y: number, h: number, over: number, ridge: number, n: number, seg: number): void {
  const W = w / 2 + over, D = d / 2 + over, up = 0.42 * over
  const prof = (t: number) => y + h * (0.62 * t + 0.38 * t * t)
  const at = (t: number, x: number, z: number): V3 => { const e = 1 - t, c = Math.pow(Math.min(Math.abs(x) / W, 1), 6) * Math.pow(Math.min(Math.abs(z) / D, 1), 6); return [x, prof(t) + up * c * e * e, z] }
  for (const [side, L, M] of [[0, W, D], [1, D, W]] as const) for (const s of [-1, 1]) {
    // 长边收到正脊，短边收到脊端
    const top = side === 0 ? ridge / 2 : 0
    g.mat = C.TILE
    const P = (i: number, j: number): V3 => {
      const t = j / n, half = L + (top - L) * t, m = side === 0 ? M * (1 - t) : M + (ridge / 2 - M) * t, u = ((i / seg) * 2 - 1) * half
      return side === 0 ? at(t, u * s, m * s) : at(t, m * s, -u * s)
    }
    const slope = Math.hypot(M, h)
    for (let j = 0; j < n; j++) for (let i = 0; i < seg; i++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), e = P(i, j + 1), q = (p: V3) => (side === 0 ? p[0] : p[2])
      g.face([...a, ...b, ...c, ...e], [q(a), -slope * (j / n), q(b), -slope * (j / n), q(c), -slope * ((j + 1) / n), q(e), -slope * ((j + 1) / n)])
      if (j === 0) {
        g.mat = C.WOOD
        const y2 = 0.16 * over + 0.05
        g.face([a[0], a[1] - y2, a[2], b[0], b[1] - y2, b[2], ...b, ...a], [0, 0, 0, 1, 0.2, 1, 0.2, 0])
        const ia = P(i, 2), ib = P(i + 1, 2), k = 0.97
        g.face([ia[0], a[1] - y2 * 0.4 + 0.12 * h, ia[2], ib[0], b[1] - y2 * 0.4 + 0.12 * h, ib[2], b[0] * k, b[1] - y2, b[2] * k, a[0] * k, a[1] - y2, a[2] * k], [0, 0, 1, 0, 1, 1, 0, 1], 0.3)
        g.mat = C.TILE
      }
    }
  }
  // 脊
  g.mat = C.TILE
  const yt = prof(1)
  g.box(0, yt + 0.13, 0, ridge + 0.5, 0.34, 0.26, 0.04)
  for (const s of [-1, 1]) {
    g.rock([s * (ridge / 2 + 0.05) - 0.14, yt, -0.12, s * (ridge / 2 + 0.05) + 0.14, yt, -0.12, s * (ridge / 2 + 0.32) - 0.12, yt + 0.85, -0.08, s * (ridge / 2 + 0.32) + 0.12, yt + 0.85, -0.08, s * (ridge / 2 + 0.05) - 0.14, yt, 0.12, s * (ridge / 2 + 0.05) + 0.14, yt, 0.12, s * (ridge / 2 + 0.32) - 0.12, yt + 0.85, 0.08, s * (ridge / 2 + 0.32) + 0.12, yt + 0.85, 0.08], 0.03)
    for (const q of [-1, 1]) {
      const path: V3[] = []
      for (let j = 0; j <= 4; j++) { const t = j / 4, m = (W + (ridge / 2 - W) * t) * s, z = D * (1 - t) * q, p = at(t, m, z); path.push([p[0], p[1] + 0.07, p[2]]) }
      g.tube(path, 0.13, 4)
    }
  }
}

/** 阙楼：夯土台基、层叠枋栱、开敞的阙身与四阿瓦顶，旁附子阙。总高约 13.5。lite 只留体块，用在背面与高处 */
export function towerGeometry(lite = false): BufferGeometry {
  const g = new Geo(14000)
  const one = (x: number, s: number) => {
    g.push().move(x, 0, 0).scale(s)
    g.mat = C.STONE; g.seed = 0.4; g.box(0, 0.35, 0, 6.6, 0.7, 6.6, 0.08)
    g.mat = C.PLASTER; g.seed = 0.2; g.frustum(0, 0.7, 0, 5.8, 5.8, 6.4, 4.5, 4.5, 0.1, 0b1100)
    g.mat = C.WOOD
    if (!lite) for (const a of [-1, 1]) for (const b of [-1, 1]) g.beam([a * 2.86, 0.7, b * 2.86], [a * 2.24, 6.4, b * 2.24], 0.34)
    if (!lite) for (const [y, w] of [[2.6, 5.46], [4.5, 5.04]]) for (let k = 0; k < 4; k++) { g.push().rotY(k * Math.PI / 2); g.box(0, y, w / 2, w, 0.24, 0.16); g.pop() }
    // 挑出的枋与斗栱
    for (let j = 0; j < 3; j++) { const w = 4.9 + j * 0.62, y = 6.52 + j * 0.44; for (let k = 0; k < 4; k++) { g.push().rotY(k * Math.PI / 2); g.mat = C.WOOD; g.box(0, y, w / 2 - 0.15, w + 0.5, 0.2, 0.26, 0, 0b010000); g.mat = C.VERMILION; if (!lite) for (let i = -2; i <= 2; i += j & 1 ? 1 : 2) g.box(i * w * 0.22, y + 0.22, w / 2 - 0.02, 0.4, 0.24, 0.42, 0, 0b011000); g.pop() } }
    g.mat = C.WOOD; g.box(0, 7.9, 0, 6.3, 0.16, 6.3)
    // 阙身：朱柱、直棂窗、栏杆
    g.mat = C.PLASTER; g.box(0, 9.05, 0, 4.7, 2.3, 4.7, 0, 0b1100)
    for (let k = 0; k < 4; k++) {
      g.push().rotY(k * Math.PI / 2); g.mat = C.VERMILION
      if (!lite) for (let i = 0; i < 4; i++) g.rod([-2.42 + i * 1.613, 7.95, 2.42], [-2.42 + i * 1.613, 10.2, 2.42], 0.13, 0.12, 5, false)
      g.mat = C.WOOD
      if (!lite) for (let i = -4; i <= 4; i += 2) g.box(i * 0.17, 9.15, 2.4, 0.09, 1.2, 0.08, 0, 0b011100)
      if (!lite) { g.box(0, 9.78, 2.41, 1.7, 0.1, 0.12); g.box(0, 8.52, 2.41, 1.7, 0.1, 0.12) } g.box(0, 10.15, 2.44, 5.2, 0.24, 0.2)
      g.mat = C.VERMILION; g.box(0, 8.62, 3.02, 6.1, 0.09, 0.09); g.box(0, 8.3, 3.02, 6.1, 0.07, 0.07)
      if (!lite) for (let i = 0; i < 6; i++) g.box(-3.02 + i * 1.208, 8.3, 3.02, 0.09, 0.66, 0.09, 0, 0b1100)
      g.mat = C.WOOD; if (!lite) for (let i = -1; i <= 1; i++) g.box(i * 1.9, 10.4, 2.75, 0.3, 0.28, 1.0)
      g.pop()
    }
    roof(g, 4.9, 4.9, 10.45, 2.3, 1.75, 1.9, 4, lite ? 3 : 6)
    g.pop()
  }
  one(0, 1)
  one(5.0, 0.68)
  return g.build()
}
