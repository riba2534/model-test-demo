import { roads, centers, sites, lot } from './world.ts'
import type { Point } from './motion.ts'

export const gadgets = [
  `<g transform="rotate(-16 40 40)" stroke="#9d570a" stroke-width="2.4" fill="#ffca22" stroke-linejoin="round">
  <path d="M37 23H43V56H37Z"/><path d="M20 64Q22 48 40 48Q58 48 60 64Q41 71 20 64Z"/>
  <path d="M36 24C32 11 1 14 3 21Q3 29 36 25ZM44 23C54 32 77 32 77 24Q76 18 44 21Z"/>
  <ellipse cx="40" cy="22" rx="6" ry="7"/><path d="M27 58Q31 53 37 53M10 20L23 20" fill="none" stroke="#fff6a3" stroke-width="3.5" stroke-linecap="round"/></g>`,
  `<g transform="rotate(8 40 40)" stroke="#a13b6e" stroke-width="2.4" fill="#f986b7" stroke-linejoin="round">
  <path d="M19 10L60 6L66 9V71L60 74L19 70Z" fill="#d65898"/>
  <path d="M19 10L60 6V74L19 70Z"/><path d="M24 15L55 12V68L24 65Z" fill="#ff9cc8"/>
  <path d="M16 8L64 4L64 11L16 15Z"/><path d="M25 64V16L54 13" fill="none" stroke="#ffd9e5"/>
  <circle cx="30" cy="41" r="4.5" fill="#ffda55"/><circle cx="29" cy="40" r="1.6" fill="white" stroke="none"/></g>`,
  `<g stroke="#384c80" stroke-width="2.5" stroke-linejoin="round">
  <path d="M4 53L38 27L77 41V49L41 76L4 61Z" fill="#4d89eb"/><path d="M4 53L38 27L77 41L41 68Z" fill="#91dcff"/>
  <path d="M35 45V25Q34 13 48 17L59 21Q65 23 62 39L48 51Z" fill="#da2951"/>
  <path d="M33 37Q52 41 53 45L40 56L19 48Z" fill="#f96775"/>
  <path d="M24 43L46 51V64L24 56Z" fill="#ffed9b"/><path d="M18 43V19Q18 9 39 9" fill="none" stroke-width="5"/><path d="M18 43V19Q18 9 39 9" fill="none" stroke="#ffdf62" stroke-width="2.5"/>
  <path d="M48 55L66 41V48L48 62Z" fill="#ffdd61"/><path d="M57 48V37"/><circle cx="57" cy="35" r="4" fill="#fb4545"/><ellipse cx="40" cy="10" rx="10" ry="4" fill="#ffe047"/></g>`,
]
  .map(
    (a, i) =>
      `<button id="item${i}" title="${['戴上竹蜻蜓，飞越街区', '传送到地标附近', '切换晴天与黄昏'][i]}"><span class="disc"><svg viewBox="0 0 80 80">${a}</svg><kbd>${i + 1}</kbd></span><span class="itemname">${['竹蜻蜓', '任意门', '时光机'][i]}</span></button>`,
  )
  .join('')

export function drawMap(
  canvas: HTMLCanvasElement,
  player: Point,
  yaw: number,
  seen: Set<number>,
  mini = true,
) {
  const ctx = canvas.getContext('2d')!
  const n = canvas.width,
    s = n / (mini ? 87 : 152)
  ctx.save()
  ctx.fillStyle = '#a9e5ed'
  ctx.fillRect(0, 0, n, n)
  ctx.translate(n / 2, n / 2)
  ctx.scale(s, s)
  if (mini) ctx.translate(-player.x, -player.z)
  const rect = (x: number, z: number, w: number, h: number, color: string, r = 0) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x - w / 2, z - h / 2, w, h, r)
    ctx.fill()
  }
  const dot = (x: number, z: number, r: number, col: string) => {
    ctx.beginPath()
    ctx.arc(x, z, r, 0, Math.PI * 2)
    ctx.fillStyle = col
    ctx.fill()
  }
  rect(170, 0, 470, 500, '#a8d68a')
  for (const z of [-43, 53]) rect(-80, z, 40, 4, '#fff9db')
  for (const x of roads) {
    rect(x, 0, 6, 132, '#fff9e8')
    rect(0, x, 132, 6, '#fff9e8')
  }
  for (const x of centers)
    for (const z of centers) {
      const kind = lot(x, z)
      if (kind === 'homes') {
        rect(x, z, 23, 23, '#f1e7c5', 1.5)
        for (const a of [-5, 5])
          for (const b of [-5, 5]) {
            rect(x + a, z + b + 1, 8, 6, '#d7b699', 0.6)
            rect(x + a, z + b, 8, 6, a * b < 0 ? '#e7c29b' : '#f1c29d', 0.6)
          }
      } else if (kind === 'school') {
        rect(x, z, 23, 23, '#efdfb2', 2)
        rect(x, z - 6, 20, 6, '#8cbcca', 1)
      } else if (kind === 'baseball') {
        dot(x, z, 10, '#f7ce8b')
      } else
        for (let a = 0; a < 12; a++) dot(x + 8 * Math.sin(a * 2), z + 9 * Math.cos(a * 2), 2.6, '#f9b7c4')
      dot(x - 9, z + 9, 1.8, '#72bf6e')
      dot(x - 7, z + 9, 1.5, '#8ac266')
    }
  rect(0, -68, 200, 2, '#6d898e')
  for (let x = -96; x < 96; x += 5) rect(x, -68, 2.5, 1, '#e0e6d9')
  sites.forEach(({ x, z }, i) => {
    const done = seen.has(i)
    const r = mini ? 4.3 : 4
    dot(x, z + 0.5, r + 0.6, '#82603547')
    dot(x, z, r + 0.5, 'white')
    dot(x, z, r, done ? '#27bfa0' : '#ffae17')
    ctx.fillStyle = 'white'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '900 ' + (mini ? 6 : 5) + 'px sans-serif'
    ctx.fillText(done ? '✓' : mini ? '★' : String(i + 1), x, z + 0.35)
  })
  ctx.translate(player.x, player.z)
  ctx.rotate(yaw)
  ctx.lineJoin = 'round'
  const a = mini ? 1 : 0.8
  ctx.scale(a, a)
  ctx.beginPath()
  ctx.moveTo(0, -7)
  ctx.lineTo(5.5, 5)
  ctx.lineTo(0, 3.2)
  ctx.lineTo(-5.5, 5)
  ctx.closePath()
  ctx.strokeStyle = '#29446677'
  ctx.lineWidth = 3.1
  ctx.stroke()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1.9
  ctx.stroke()
  ctx.fillStyle = '#287cec'
  ctx.fill()
  ctx.restore()
}
