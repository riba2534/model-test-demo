/** 纹样：用画布路径绘出高度图，供浅浮雕、漆绘、铺地与旗面共用 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, UnsignedByteType } from 'three'
import { rng } from './geo.ts'
import { S } from './glsl.ts'

type Ctx = CanvasRenderingContext2D
type P = [number, number]
const grey = (v: number) => { const k = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${k},${k},${k})` }

/** 三次卡特穆尔样条加密 */
function spline(p: P[], n = 10): P[] {
  const o: P[] = []
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(i - 1, 0)], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)]
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t
      o.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3)) as P)
    }
  }
  o.push(p[p.length - 1])
  return o
}
/** 变宽笔画，w 给出沿程半宽 */
function brush(c: Ctx, p: P[], w: (t: number) => number, v: number): void {
  const L: P[] = [], R: P[] = [], n = p.length
  for (let i = 0; i < n; i++) {
    const a = p[Math.max(i - 1, 0)], b = p[Math.min(i + 1, n - 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = w(i / (n - 1))
    L.push([p[i][0] - (dy / l) * h, p[i][1] + (dx / l) * h]); R.push([p[i][0] + (dy / l) * h, p[i][1] - (dx / l) * h])
  }
  c.fillStyle = grey(v); c.beginPath(); c.moveTo(...L[0])
  for (const q of L) c.lineTo(...q)
  for (const q of R.reverse()) c.lineTo(...q)
  c.closePath(); c.fill()
  for (const [q, h] of [[p[0], w(0)], [p[n - 1], w(1)]] as [P, number][]) if (h > 0.5) { c.beginPath(); c.arc(q[0], q[1], h, 0, 7); c.fill() }
}

function texture(w: number, h: number, draw: (c: Ctx) => void, blur = 1): { data: Uint8Array; tex: DataTexture } {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true })!
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.lineJoin = 'round'; c.lineCap = 'round'
  draw(c)
  const src = c.getImageData(0, 0, w, h).data
  let a = new Uint8Array(w * h), b = new Uint8Array(w * h)
  for (let i = 0, j = 0; i < a.length; i++, j += 4) a[i] = src[j]
  // 三点平滑出倒棱，边界循环
  for (let pass = 0; pass < blur; pass++) {
    for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) b[o + x] = (a[o + (x ? x - 1 : w - 1)] + 2 * a[o + x] + a[o + (x < w - 1 ? x + 1 : 0)] + 2) >> 2 }
    for (let y = 0; y < h; y++) { const o = y * w, u = (y ? y - 1 : h - 1) * w, d = (y < h - 1 ? y + 1 : 0) * w; for (let x = 0; x < w; x++) a[o + x] = (b[u + x] + 2 * b[o + x] + b[d + x] + 2) >> 2 }
  }
  // 翻转为自下而上
  for (let y = 0; y < h; y++) b.set(a.subarray((h - 1 - y) * w, (h - y) * w), y * w)
  const tex = new DataTexture(b, w, h, RedFormat, UnsignedByteType)
  tex.wrapS = tex.wrapT = RepeatWrapping; tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.unpackAlignment = 1; tex.needsUpdate = true
  return { data: b, tex }
}

/** 卷云：螺旋云头拖出反曲的云尾 */
function curl(cx: number, cy: number, size: number, a0: number, dir: number, tail: number): P[] {
  const p: P[] = []
  for (let i = 0; i <= 44; i++) { const t = i / 44, r = size * (0.1 + 0.9 * Math.pow(t, 0.85)), a = a0 + dir * t * Math.PI * 3.1; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]) }
  let [x, y] = p[p.length - 1], h = a0 + dir * (Math.PI * 3.1 + Math.PI / 2 - 0.15)
  const n = 40
  for (let i = 1; i <= n; i++) { const t = i / n; h += dir * (0.085 - 0.21 * t); x += (Math.cos(h) * tail) / n; y += (Math.sin(h) * tail) / n; p.push([x, y]) }
  return p
}

function clouds(c: Ctx): void {
  const N = 512, rnd = rng(12)
  const wrap = (f: () => void) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { c.save(); c.translate(i * N, j * N); f(); c.restore() } }
  // 细云丝打底
  for (let k = 0; k < 26; k++) {
    const p = curl(rnd() * N, rnd() * N, 9 + rnd() * 8, rnd() * 7, rnd() < 0.5 ? 1 : -1, 60 + rnd() * 50)
    wrap(() => brush(c, p, t => (t < 0.5 ? 1.2 + t * 4 : (1 - t) * 6.4) + 0.4, 0.42))
  }
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    const s = 23 + rnd() * 9, dir = (i + j) & 1 ? 1 : -1
    const p = curl((i + 0.5 + (j & 1) * 0.5 + (rnd() - 0.5) * 0.3) * 102.4, (j + 0.5 + (rnd() - 0.5) * 0.3) * 102.4, s, rnd() * 7, dir, 105 + rnd() * 40)
    const w = (t: number) => s * (t < 0.52 ? 0.09 + 0.3 * t : 0.246 * Math.pow((1 - t) / 0.48, 0.8)) + 0.6
    wrap(() => { brush(c, p, t => w(t) + 3.2, 0.06); brush(c, p, w, 0.86); brush(c, p, t => w(t) * 0.16, 0.52) })
  }
}

const mirror = (c: Ctx, W: number, f: () => void) => { f(); c.save(); c.translate(W, 0); c.scale(-1, 1); f(); c.restore() }

/** 回纹地 */
function thunder(c: Ctx, x0: number, y0: number, x1: number, y1: number, s: number, v: number): void {
  c.strokeStyle = grey(v); c.lineWidth = s * 0.095; c.lineCap = 'butt'
  let r = 0
  for (let y = y0; y < y1; y += s, r++) for (let x = x0 - (r & 1 ? s / 2 : 0), k = 0; x < x1; x += s, k++) {
    c.save(); c.translate(x + s / 2, y + s / 2); if ((k + r) & 1) c.scale(-1, 1); c.beginPath()
    const q = [[-0.42, 0.42], [-0.42, -0.42], [0.42, -0.42], [0.42, 0.24], [-0.24, 0.24], [-0.24, -0.24], [0.24, -0.24], [0.24, 0.07], [-0.06, 0.07], [-0.06, -0.07]]
    q.forEach(([a, b], i) => (i ? c.lineTo(a * s, b * s) : c.moveTo(a * s, b * s))); c.stroke(); c.restore()
  }
  c.lineCap = 'round'
}

/** 鼎腹纹样，一个单元含一张饕餮面与两侧倒置的夔龙；上缘为涡纹带，下缘为垂叶 */
export const MASK_W = 1024, MASK_H = 512
function taotie(c: Ctx): void {
  const W = MASK_W, H = MASK_H
  c.fillStyle = grey(0.1); c.fillRect(0, 0, W, H)
  thunder(c, 0, 112, W, 372, 21, 0.34)
  // 弦纹
  c.fillStyle = grey(0.8)
  for (const [y, h] of [[8, 9], [92, 10], [372, 10], [496, 9]]) c.fillRect(0, y, W, h)
  // 上带：涡纹与四瓣目纹相间
  thunder(c, 0, 24, W, 88, 16, 0.3)
  for (let i = 0; i < 12; i++) {
    const x = (i + 0.5) * (W / 12), y = 55
    c.fillStyle = grey(0.06); c.beginPath(); c.arc(x, y, 31, 0, 7); c.fill()
    c.fillStyle = grey(0.82); c.beginPath(); c.arc(x, y, 28, 0, 7); c.fill()
    if (i & 1) { for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; brush(c, Array.from({ length: 9 }, (_, j) => { const t = j / 8, r = 10 + 14 * t, b = a + t * 1.5; return [x + Math.cos(b) * r, y + Math.sin(b) * r] as P }), t => 3.1 * (1 - t) + 0.8, 0.4) } c.fillStyle = grey(1); c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill() }
    else { c.fillStyle = grey(0.4); c.beginPath(); c.arc(x, y, 20, 0, 7); c.fill(); c.fillStyle = grey(0.95); c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill() }
  }
  // 下带：垂叶内饰蝉纹
  for (let i = 0; i < 16; i++) {
    const w = W / 16, x = (i + 0.5) * w
    const leaf = (k: number, v: number) => { c.fillStyle = grey(v); c.beginPath(); c.moveTo(x - w * 0.47 * k, 386); c.lineTo(x + w * 0.47 * k, 386); c.quadraticCurveTo(x + w * 0.36 * k, 386 + 62 * k, x, 386 + 104 * k); c.quadraticCurveTo(x - w * 0.36 * k, 386 + 62 * k, x - w * 0.47 * k, 386); c.fill() }
    leaf(1, 0.78); leaf(0.8, 0.3); leaf(0.6, 0.72); leaf(0.36, 0.36)
    for (const s of [-1, 1]) { c.fillStyle = grey(0.95); c.beginPath(); c.arc(x + s * 8, 398, 4.5, 0, 7); c.fill() }
  }
  // 饕餮：先画左半，再镜像
  const X = (t: number) => W / 2 - t * W * 0.5, Y = (t: number) => 368 - t * 254
  const M = (p: P[]): P[] => spline(p.map(([a, b]) => [X(a), Y(b)] as P), 9)
  const band = (p: P[], w: (t: number) => number, v: number, line = true) => { const q = M(p); brush(c, q, t => w(t) + 5, 0.06); brush(c, q, w, v); if (line) { brush(c, q, t => w(t) * 0.52, v - 0.26); brush(c, q, t => w(t) * 0.26, v - 0.04) } }
  mirror(c, W, () => {
    // 躯干与上卷的尾
    band([[0.33, 0.56], [0.46, 0.5], [0.6, 0.56], [0.73, 0.72], [0.86, 0.86], [0.965, 0.74], [0.95, 0.54], [0.86, 0.5], [0.82, 0.62], [0.88, 0.68]], t => 19 - 11 * t, 0.72)
    // 前足与爪
    band([[0.47, 0.44], [0.55, 0.34], [0.555, 0.16], [0.49, 0.07]], t => 15 - 5 * t, 0.7)
    for (const [a, b] of [[0.42, 0.13], [0.46, 0.03], [0.58, 0.03]] as P[]) band([[0.53, 0.12], [(a + 0.53) / 2, (b + 0.16) / 2], [a, b]], t => 6.5 * (1 - t) + 1, 0.74, false)
    // 倒立夔龙
    band([[0.7, 0.06], [0.72, 0.3], [0.8, 0.38], [0.9, 0.3], [0.94, 0.1], [0.86, 0.05], [0.82, 0.16]], t => 12.5 - 6 * t, 0.66)
    c.fillStyle = grey(0.95); c.beginPath(); c.arc(X(0.735), Y(0.31), 7, 0, 7); c.fill()
    // 角
    band([[0.075, 0.7], [0.13, 0.9], [0.27, 0.96], [0.4, 0.9], [0.445, 0.76], [0.37, 0.68], [0.29, 0.74], [0.33, 0.82]], t => 20 - 12 * t, 0.86)
    // 耳
    band([[0.44, 0.64], [0.52, 0.68], [0.545, 0.6], [0.48, 0.56]], t => 9 - 4 * t, 0.74, false)
    // 眉与臣字目
    band([[0.09, 0.62], [0.2, 0.68], [0.33, 0.62]], t => 7 * Math.sin(Math.PI * (0.15 + 0.8 * t)) + 1, 0.7, false)
    const eye = M([[0.075, 0.41], [0.13, 0.5], [0.22, 0.555], [0.31, 0.51], [0.37, 0.47], [0.3, 0.415], [0.21, 0.385], [0.13, 0.4], [0.075, 0.41]])
    c.fillStyle = grey(0.06); c.beginPath(); eye.forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q))); c.fill(); c.strokeStyle = grey(0.74); c.lineWidth = 6; c.stroke()
    for (let r = 33; r > 0; r -= 1.5) { c.fillStyle = grey(0.55 + 0.45 * Math.sqrt(1 - (r / 34) ** 2)); c.beginPath(); c.arc(X(0.212), Y(0.47), r, 0, 7); c.fill() }
    c.fillStyle = grey(0.62); c.beginPath(); c.ellipse(X(0.212), Y(0.47), 13, 4, 0, 0, 7); c.fill()
    // 上颌与獠牙
    band([[0.05, 0.27], [0.15, 0.3], [0.27, 0.27], [0.36, 0.17], [0.315, 0.07], [0.25, 0.12]], t => 14 - 5 * t, 0.84)
    for (const [a, b, h] of [[0.105, 0.2, 0.17], [0.19, 0.2, 0.13]]) { c.fillStyle = grey(0.88); c.beginPath(); c.moveTo(X(a - 0.022), Y(b)); c.lineTo(X(a + 0.022), Y(b)); c.lineTo(X(a), Y(b - h)); c.fill() }
    // 鼻
    band([[0, 0.98], [0.005, 0.7], [0.012, 0.42], [0.022, 0.28]], t => 6 + 13 * t, 0.9, false)
    band([[0.03, 0.27], [0.075, 0.23], [0.06, 0.15], [0.025, 0.19]], () => 7, 0.92, false)
    band([[0.02, 0.88], [0.055, 0.8], [0.02, 0.72]], () => 5, 0.8, false)
  })
}

/** 柿蒂纹方砖 */
function calyx(c: Ctx): void {
  const N = 512, m = N / 2
  c.fillStyle = grey(0.42); c.fillRect(0, 0, N, N)
  c.fillStyle = grey(0.5); c.fillRect(22, 22, N - 44, N - 44)
  // 回纹边
  for (let k = 0; k < 4; k++) { c.save(); c.translate(m, m); c.rotate((k * Math.PI) / 2); c.fillStyle = grey(0.24); c.fillRect(-m + 20, -m + 20, N - 40, 46); thunder(c, -m + 20, -m + 24, m - 20, -m + 24 + 38, 39.2, 0.7); c.restore() }
  c.strokeStyle = grey(0.72); c.lineWidth = 5; c.strokeRect(17, 17, N - 34, N - 34); c.strokeRect(69, 69, N - 138, N - 138)
  c.fillStyle = grey(0.34); c.fillRect(73, 73, N - 146, N - 146)
  c.save(); c.translate(m, m)
  for (let k = 0; k < 4; k++) {
    c.save(); c.rotate((k * Math.PI) / 2)
    // 角隅卷云
    for (const s of [-1, 1]) { c.save(); c.scale(s, 1); const p = curl(118, -150, 17, 2.2, 1, 74); brush(c, p, t => (t < 0.5 ? 2 + 7 * t : 11 * (1 - t)) + 1.2, 0.74); c.restore() }
    // 瓣
    const petal = (q: number, v: number) => { c.fillStyle = grey(v); c.beginPath(); c.moveTo(0, -20); c.bezierCurveTo(-42 * q, -34, -88 * q, -78, -58 * q, -112); c.bezierCurveTo(-42 * q, -132, -16 * q, -126, 0, -76 - 86 * q); c.bezierCurveTo(16 * q, -126, 42 * q, -132, 58 * q, -112); c.bezierCurveTo(88 * q, -78, 42 * q, -34, 0, -20); c.fill() }
    petal(1.06, 0.12); petal(1, 0.86); petal(0.74, 0.46); petal(0.56, 0.8)
    c.strokeStyle = grey(0.36); c.lineWidth = 4; c.beginPath(); c.moveTo(0, -40); c.lineTo(0, -118); c.stroke()
    c.restore()
  }
  for (const [r, v] of [[40, 0.12], [36, 0.9], [27, 0.4], [21, 0.85], [9, 0.4]]) { c.fillStyle = grey(v); c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill() }
  c.restore()
}

/** “秦”字，笔画等粗圆转，取秦篆笔意 */
function seal(c: Ctx): void {
  const N = 256, s = 80
  const line = (p: P[], w = 7.6) => { const q = spline(p.map(([x, y]) => [N / 2 + x * s, N - 18 - y * s] as P), 12); brush(c, q, () => w, 1) }
  line([[-0.52, 2.32], [0.52, 2.32]]); line([[-0.44, 1.98], [0.44, 1.98]]); line([[-0.92, 1.62], [0.92, 1.62]])
  line([[0, 2.68], [0, 2.1], [-0.12, 1.62], [-0.5, 1.2], [-1.12, 0.98]]); line([[0.1, 1.62], [0.5, 1.2], [1.12, 0.98]])
  line([[0.42, 1.26], [0.1, 1.16], [-0.34, 1.12]]); line([[-0.78, 0.76], [0.78, 0.76]]); line([[0, 1.14], [0, -0.06]])
  line([[-0.03, 0.74], [-0.3, 0.38], [-0.82, 0.1]]); line([[0.03, 0.74], [0.3, 0.38], [0.82, 0.1]])
}

let mask: Uint8Array | null = null
/** 纹样高度，坐标为纹理坐标，供几何位移使用 */
export function maskHeight(u: number, v: number): number {
  const x = ((u % 1) + 1) % 1 * MASK_W - 0.5, y = Math.max(0, Math.min(MASK_H - 1.001, v * MASK_H - 0.5)), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, d = mask!
  const a = (i + MASK_W) % MASK_W, b = (i + 1) % MASK_W, o = j * MASK_W, q = Math.min(j + 1, MASK_H - 1) * MASK_W
  return ((d[o + a] * (1 - f) + d[o + b] * f) * (1 - g) + (d[q + a] * (1 - f) + d[q + b] * f) * g) / 255
}

/** 绘制全部纹样并写入共享 uniform，只做一次 */
export function patterns(): void {
  if (mask) return
  S.tCloud.value = texture(512, 512, clouds, 1).tex
  S.tTile.value = texture(512, 512, calyx, 1).tex
  S.tSeal.value = texture(256, 256, seal, 1).tex
  const m = texture(MASK_W, MASK_H, taotie, 2)
  S.tMask.value = m.tex; mask = m.data
}
