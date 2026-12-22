import * as THREE from 'three'
import { rng } from '../game/math.ts'

/** 图集分区（以 1/16 为单位）：竖招牌 16 个 1×4，横招牌 16 个 4×1，海报 8 个 4×4 */
export interface SignRect { x: number; y: number; w: number; h: number }
export const VERTICAL: SignRect[] = Array.from({ length: 16 }, (_, i) => ({ x: i, y: 0, w: 1, h: 4 }))
export const HORIZONTAL: SignRect[] = Array.from({ length: 16 }, (_, i) => ({ x: (i % 4) * 4, y: 4 + Math.floor(i / 4), w: 4, h: 1 }))
export const POSTER: SignRect[] = Array.from({ length: 8 }, (_, i) => ({ x: (i % 4) * 4, y: 8 + Math.floor(i / 4) * 4, w: 4, h: 4 }))

const V_TEXT = ['深夜面馆', '义体诊所', '不眠书店', '旧梦录像', '鲸落酒吧', '蜂巢胶囊', '雨具出租', '电子祈福', '铁皮修车', '折叠旅社', '银鱼罐头', '零点茶档', '霓虹裁缝', '潜水浴场', '云梯网络', '第九码头']
const H_TEXT = ['雨港电力', 'OVERCAST', '夜鳞义体', 'VOLT NOODLE', '深蓝典当', 'RAINWORKS', '蜃楼影业', 'MOTHLIGHT', '季风航运', 'KITE//NET', '百味合成食', 'LUMEN 7', '回声电台', 'STATIC BAR', '逆光照相馆', 'DRYDOCK 9']
const FONT = '"ZCOOL QingKe HuangYou", "Chakra Petch", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
const TUBES = ['#ff3b86', '#29e4ff', '#ffb03a', '#b46bff', '#5dffb0', '#ff5a3c', '#fff1d6', '#4f8bff']

export function drawAtlas(size: number, seed: number) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const u = size / 16
  const r = rng(seed)
  g.fillStyle = '#000'
  g.fillRect(0, 0, size, size)

  const tube = (text: string, x: number, y: number, px: number, color: string) => {
    g.font = `${px}px ${FONT}`
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.shadowColor = color; g.shadowBlur = px * 0.32
    g.fillStyle = color
    g.fillText(text, x, y)
    g.shadowBlur = px * 0.1
    g.globalAlpha = 0.75; g.fillStyle = '#fff'
    g.lineWidth = px * 0.02
    g.strokeStyle = '#fff'
    g.strokeText(text, x, y)
    g.globalAlpha = 1; g.shadowBlur = 0
  }
  const clip = (q: SignRect, draw: (x: number, y: number, w: number, h: number) => void) => {
    g.save()
    g.beginPath(); g.rect(q.x * u, q.y * u, q.w * u, q.h * u); g.clip()
    draw(q.x * u, q.y * u, q.w * u, q.h * u)
    g.restore()
  }
  const box = (x: number, y: number, w: number, h: number, color: string, lw: number) => {
    g.strokeStyle = color; g.lineWidth = lw; g.shadowColor = color; g.shadowBlur = lw * 3
    g.strokeRect(x, y, w, h); g.shadowBlur = 0
  }

  VERTICAL.forEach((q, i) => clip(q, (x, y, w, h) => {
    const col = TUBES[i % TUBES.length], solid = i % 3 === 1
    g.fillStyle = solid ? col : '#0a0a12'
    g.globalAlpha = solid ? 0.62 : 1
    g.fillRect(x, y, w, h)
    g.globalAlpha = 1
    box(x + w * 0.07, y + w * 0.07, w * 0.86, h - w * 0.14, solid ? '#ffffff' : TUBES[(i + 3) % 8], w * 0.025)
    const chars = [...V_TEXT[i]]
    chars.forEach((ch, k) => {
      const cy = y + h * ((k + 0.5) / chars.length) * 0.94 + h * 0.03
      if (solid) { g.font = `${w * 0.82}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#08060c'; g.fillText(ch, x + w / 2, cy) }
      else tube(ch, x + w / 2, cy, w * 0.8, col)
    })
  }))

  HORIZONTAL.forEach((q, i) => clip(q, (x, y, w, h) => {
    const col = TUBES[(i * 3 + 1) % TUBES.length], solid = i % 4 === 2
    g.fillStyle = solid ? '#e9e4d6' : '#07080f'
    g.fillRect(x, y, w, h)
    if (!solid) box(x + h * 0.06, y + h * 0.06, w - h * 0.12, h * 0.88, TUBES[(i + 5) % 8], h * 0.025)
    const px = h * (H_TEXT[i].length > 9 ? 0.52 : 0.68)
    if (solid) {
      g.font = `${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#c0162f'
      g.fillText(H_TEXT[i], x + w / 2, y + h * 0.53)
    } else tube(H_TEXT[i], x + w / 2, y + h * 0.53, px, col)
  }))

  const posters: ((x: number, y: number, s: number) => void)[] = [
    // 季风：同心雨环与伞
    (x, y, s) => {
      const gr = g.createLinearGradient(x, y, x, y + s); gr.addColorStop(0, '#120428'); gr.addColorStop(1, '#ff2a78')
      g.fillStyle = gr; g.fillRect(x, y, s, s)
      g.strokeStyle = '#ffd9ec'; for (let k = 1; k < 9; k++) { g.globalAlpha = 1 - k * 0.1; g.lineWidth = s * 0.008; g.beginPath(); g.ellipse(x + s * 0.5, y + s * 0.8, s * 0.07 * k, s * 0.022 * k, 0, 0, 7); g.stroke() }
      g.globalAlpha = 1; g.fillStyle = '#18e0ff'; g.beginPath(); g.arc(x + s * 0.5, y + s * 0.52, s * 0.26, Math.PI, 0); g.fill()
      g.fillStyle = '#0b0618'; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + s * (0.305 + k * 0.13), y + s * 0.525, s * 0.066, Math.PI, 0); g.fill() }
      g.fillRect(x + s * 0.494, y + s * 0.5, s * 0.012, s * 0.28)
      tube('季风将至', x + s * 0.5, y + s * 0.14, s * 0.15, '#fff1d6')
    },
    // 面馆
    (x, y, s) => {
      g.fillStyle = '#ffb52e'; g.fillRect(x, y, s, s)
      g.fillStyle = '#b3132c'; g.beginPath(); g.arc(x + s / 2, y + s * 0.6, s * 0.33, 0, Math.PI); g.fill()
      g.fillRect(x + s * 0.13, y + s * 0.56, s * 0.74, s * 0.05)
      g.strokeStyle = '#fff6df'; g.lineWidth = s * 0.02
      for (let k = 0; k < 7; k++) { g.beginPath(); for (let j = 0; j <= 20; j++) g.lineTo(x + s * (0.26 + k * 0.08 + Math.sin(j * 0.7 + k) * 0.012), y + s * (0.56 - j * 0.013)); g.stroke() }
      g.fillStyle = '#2a0610'; g.font = `${s * 0.2}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('趁热吃', x + s / 2, y + s * 0.16)
    },
    // 义体：线框手
    (x, y, s) => {
      g.fillStyle = '#03161c'; g.fillRect(x, y, s, s)
      g.strokeStyle = '#29e4ff'; g.shadowColor = '#29e4ff'; g.shadowBlur = s * 0.02; g.lineWidth = s * 0.009
      for (let f = 0; f < 5; f++) {
        let px = x + s * (0.3 + f * 0.1), py = y + s * (f === 0 ? 0.6 : 0.5), an = -Math.PI / 2 + (f - 2.2) * 0.16
        for (let k = 0; k < 3; k++) {
          const l = s * (0.12 - k * 0.022) * (f === 0 ? 0.8 : 1)
          const nx = px + Math.cos(an) * l, ny = py + Math.sin(an) * l
          g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); g.beginPath(); g.arc(nx, ny, s * 0.016, 0, 7); g.stroke()
          px = nx; py = ny; an += 0.03
        }
      }
      g.strokeRect(x + s * 0.3, y + s * 0.52, s * 0.4, s * 0.24); g.shadowBlur = 0
      tube('换一只手', x + s * 0.5, y + s * 0.88, s * 0.13, '#ff3b86')
    },
    // 电台频谱
    (x, y, s) => {
      g.fillStyle = '#0a0520'; g.fillRect(x, y, s, s)
      for (let k = 0; k < 26; k++) { const h = (0.1 + r() * 0.45) * s; g.fillStyle = `hsl(${280 + k * 5} 100% 62%)`; g.fillRect(x + s * (0.06 + k * 0.034), y + s * 0.78 - h, s * 0.022, h) }
      tube('回声电台', x + s * 0.5, y + s * 0.13, s * 0.14, '#b46bff')
      tube('今夜 02:77', x + s * 0.5, y + s * 0.89, s * 0.09, '#5dffb0')
    },
    // 航运：纸船与月
    (x, y, s) => {
      g.fillStyle = '#031a3a'; g.fillRect(x, y, s, s)
      g.fillStyle = '#ffe7b0'; g.beginPath(); g.arc(x + s * 0.66, y + s * 0.36, s * 0.17, 0, 7); g.fill()
      g.fillStyle = '#ff5a3c'; g.beginPath(); g.moveTo(x + s * 0.18, y + s * 0.62); g.lineTo(x + s * 0.82, y + s * 0.62); g.lineTo(x + s * 0.68, y + s * 0.76); g.lineTo(x + s * 0.32, y + s * 0.76); g.fill()
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + s * 0.48, y + s * 0.3); g.lineTo(x + s * 0.48, y + s * 0.6); g.lineTo(x + s * 0.26, y + s * 0.6); g.fill()
      g.strokeStyle = '#29e4ff'; g.lineWidth = s * 0.012; for (let k = 0; k < 3; k++) { g.beginPath(); for (let j = 0; j <= 40; j++) g.lineTo(x + (s * j) / 40, y + s * (0.8 + k * 0.045 + Math.sin(j * 0.6 + k) * 0.01)); g.stroke() }
      tube('季风航运', x + s * 0.36, y + s * 0.14, s * 0.13, '#fff1d6')
    },
    // 抽象眼
    (x, y, s) => {
      g.fillStyle = '#ff2a4e'; g.fillRect(x, y, s, s)
      g.fillStyle = '#12030a'; g.beginPath(); g.moveTo(x + s * 0.08, y + s * 0.48); g.quadraticCurveTo(x + s * 0.5, y + s * 0.08, x + s * 0.92, y + s * 0.48); g.quadraticCurveTo(x + s * 0.5, y + s * 0.88, x + s * 0.08, y + s * 0.48); g.fill()
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? '#12030a' : '#ffd23e'; g.beginPath(); g.arc(x + s / 2, y + s * 0.48, s * (0.19 - k * 0.03), 0, 7); g.fill() }
      g.fillStyle = '#fff'; g.font = `${s * 0.13}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('别眨眼', x + s / 2, y + s * 0.9)
    },
    // 罐头
    (x, y, s) => {
      g.fillStyle = '#0a4a4a'; g.fillRect(x, y, s, s)
      for (let k = 0; k < 5; k++) { g.save(); g.translate(x + s * (0.28 + (k % 2) * 0.34), y + s * (0.3 + k * 0.1)); g.rotate(-0.2 + k * 0.1); g.fillStyle = k % 2 ? '#d8f4ff' : '#8fd8e8'; g.beginPath(); g.ellipse(0, 0, s * 0.17, s * 0.045, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(-s * 0.15, 0); g.lineTo(-s * 0.23, -s * 0.05); g.lineTo(-s * 0.23, s * 0.05); g.fill(); g.fillStyle = '#021414'; g.beginPath(); g.arc(s * 0.11, -s * 0.008, s * 0.009, 0, 7); g.fill(); g.restore() }
      tube('银鱼罐头', x + s * 0.5, y + s * 0.14, s * 0.14, '#ffb03a'); tube('保质期 99 年', x + s * 0.5, y + s * 0.89, s * 0.085, '#fff1d6')
    },
    // 竞速主视觉：几何弯道
    (x, y, s) => {
      g.fillStyle = '#05060f'; g.fillRect(x, y, s, s)
      const cs = ['#ff2a78', '#ffa22e', '#18e0ff', '#9a5cff']
      cs.forEach((col, k) => { g.strokeStyle = col; g.lineWidth = s * 0.045; g.beginPath(); g.moveTo(x - s * 0.1, y + s * (0.92 - k * 0.06)); g.bezierCurveTo(x + s * 0.9, y + s * (0.95 - k * 0.06), x + s * (0.05 + k * 0.05), y + s * 0.4, x + s * 1.1, y + s * (0.42 - k * 0.055)); g.stroke() })
      tube('霓虹季风', x + s * 0.5, y + s * 0.15, s * 0.17, '#fff1d6')
    },
  ]
  POSTER.forEach((q, i) => clip(q, (x, y, w) => posters[i](x, y, w)))

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

/** 每个图案的主色，用于灯光图；与 drawAtlas 的配色保持一致 */
export const signColor = (kind: 'v' | 'h' | 'p', i: number) =>
  kind === 'v' ? TUBES[i % 8] : kind === 'h' ? (i % 4 === 2 ? '#fff1d6' : TUBES[(i * 3 + 1) % 8])
    : ['#ff5a96', '#ffb52e', '#29c4e0', '#9a5cff', '#3a78c0', '#ff2a4e', '#3ab0a8', '#ff7a5a'][i % 8]
