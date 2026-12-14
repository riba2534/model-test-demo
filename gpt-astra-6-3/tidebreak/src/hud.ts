import { Vector3, type PerspectiveCamera } from 'three'
import { GEAR, LIMIT, eye, type Match, type Event } from './contract.ts'
import { boxes } from './layout.ts'
import { scenery } from './sim/space.ts'

const team = ['#60d8ff', '#ff765a']
const white = '#f7fbff',
  orange = '#ff943b',
  dim = '#c0d4df',
  panel = 'rgba(6,17,29,.8)'
const xy = new Vector3()
const pad = (n: number) => String(n).padStart(2, '0')

export function clock(sec: number) {
  const n = Math.ceil(Math.max(0, sec))
  return pad(Math.floor(n / 60)) + ':' + pad(n % 60)
}
type Log = Extract<Event, { type: 'kill' }> & { expires: number }
export class Hud {
  private c: CanvasRenderingContext2D
  private w = 0
  private h = 0
  private feed: Log[] = []
  private pings = Array<number>(8).fill(0)
  private shut = 0
  private damage = 0
  private hit = 0
  private angle = 0
  private points = 0
  private mark = ''
  private attacker = ''
  private kill = 0
  private head = false
  private scale = 1
  private time = 0
  private compact = false
  constructor(canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!
  }
  reset() {
    this.feed.length = 0
    this.pings.fill(0)
    this.hit = this.kill = this.damage = this.shut = this.time = 0
    this.attacker = ''
  }
  resize(width: number, height: number) {
    const dpi = Math.min(2, window.devicePixelRatio || 1)
    this.c.canvas.width = Math.round(width * dpi)
    this.c.canvas.height = Math.round(height * dpi)
    this.scale = Math.max(0.73, Math.min(width / 1170, height / 710, 1.5))
    this.w = width / this.scale
    this.h = height / this.scale
    this.compact = height <= 540 || width < 760
    this.c.setTransform(dpi * this.scale, 0, 0, dpi * this.scale, 0, 0)
  }
  event(e: Event, m: Match) {
    if (e.type === 'kill') {
      this.feed.unshift({ ...e, expires: this.time + 4.4 })
      if (this.feed.length > 4) this.feed.pop()
      if (!e.victim) this.attacker = m.actors[e.id].name
      if (!e.id) {
        this.mark = (e.head ? '精准命中' : '淘汰') + '   ' + m.actors[e.victim].name
        this.kill = 1.55
      }
    } else if (e.type === 'shot') {
      this.pings[e.id] = this.time + 1.1
      if (!e.id) {
        this.shut = 1
        if (e.hit !== null) {
          this.hit = 0.27
          this.head = e.head
          this.points = e.damage
        }
      }
      if (e.hit === 0) {
        this.damage = 0.58
        this.angle = Math.atan2(e.from.x - m.player.x, m.player.z - e.from.z)
      }
    } else if (!e.id && e.type === 'respawn') {
      this.hit = this.damage = this.kill = 0
    }
  }
  private text(
    str: string | number,
    x: number,
    y: number,
    size: number,
    color = white,
    align: CanvasTextAlign = 'center',
    numeric = false,
  ) {
    const c = this.c
    c.font =
      '600 ' + size + 'px ' + (numeric ? 'Teko, sans-serif' : '"PingFang SC","Microsoft Yahei",system-ui,sans-serif')
    c.fillStyle = color
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(String(str), x, y + (numeric ? size * 0.087 : 0))
  }
  private rect(x: number, y: number, w: number, h: number, color = panel) {
    this.c.fillStyle = color
    this.c.fillRect(x, y, w, h)
  }
  private poly(color: string, ...p: number[]) {
    const c = this.c
    c.fillStyle = color
    c.beginPath()
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1])
    c.closePath()
    c.fill()
  }
  private ring(x: number, y: number, r: number, color: string, width = 1, extent = 1) {
    const c = this.c
    c.beginPath()
    c.arc(x, y, r, -Math.PI / 2, Math.PI * (extent * 2 - 0.5))
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  private radar(m: Match) {
    const c = this.c,
      p = m.player,
      w = this.w
    const r = w < 700 ? 50 : this.compact ? 66 : 83
    const pos = r + (this.compact ? 14 : 25)
    c.save()
    c.translate(pos, pos)
    this.ring(0, 0, r + 2, '#dff5ff8c', 1.5)
    this.ring(0, 0, r, '#0005')
    c.clip()
    this.rect(-r, -r, 2 * r, 2 * r, '#071927ce')
    this.ring(0, 0, r * 0.53, '#a9c9db3b')
    this.rect(-r, 0, 2 * r, 1, '#a9c9db28')
    this.rect(0, -r, 1, 2 * r, '#a9c9db28')
    this.poly('#c2edf925', 0, 0, -0.83 * r, -r, 0.83 * r, -r)
    const k = r / 20
    c.rotate(p.yaw)
    c.translate(-p.x * k, -p.z * k)
    c.strokeStyle = '#8aaaba'
    c.lineWidth = 1.4
    c.strokeRect(-15 * k, -27 * k, k * 30, k * 54)
    for (const b of boxes)
      if (!b.y)
        this.rect((b.x - b.w / 2) * k, (b.z - b.d / 2) * k, b.w * k, b.d * k, b.h > 1.3 ? '#87a3b5aa' : '#91a3ad66')
    for (const a of m.actors) {
      if (!a.id || !a.hp || (a.team && this.pings[a.id] < this.time)) continue
      c.save()
      c.translate(a.x * k, a.z * k)
      if (a.team) this.rect(-3.4, -3.4, 6.8, 6.8, team[1])
      else {
        c.rotate(-a.yaw)
        this.poly(team[0], 0, -6, 5, 5, 0, 3, -5, 5)
      }
      c.restore()
    }
    c.restore()
    c.save()
    c.translate(pos, pos)
    this.poly('#0c1620', 0, -11, 9, 9, 0, 6, -9, 9)
    this.poly('#fff', 0, -9, 7, 7, 0, 4, -7, 7)
    c.restore()
  }
  private names(m: Match, camera: PerspectiveCamera) {
    const c = this.c,
      p = m.player,
      from = { x: p.x, y: eye(p), z: p.z }
    c.save()
    c.shadowColor = '#00111e'
    c.shadowBlur = 3
    for (const a of m.actors) {
      if (!a.id || !a.hp) continue
      const h = eye(a)
      const d = { x: a.x - p.x, y: h - from.y, z: a.z - p.z }
      if (scenery(from, d) < 0.99) continue
      xy.set(a.x, h + 0.48, a.z).project(camera)
      if (xy.z >= 1 || xy.z < 0 || Math.abs(xy.x) > 0.99 || Math.abs(xy.y) > 0.97) continue
      const x = ((1 + xy.x) * this.w) / 2,
        y = ((1 - xy.y) * this.h) / 2
      const near = Math.abs(x - this.w / 2) < this.w * 0.11 && Math.abs(y - this.h / 2) < this.h * 0.27
      if (a.team && !near) continue
      this.poly(team[a.team], x, y + 4, x - 5, y - 2, x + 5, y - 2)
      if (a.team || Math.hypot(d.x, d.z) < 19) this.text(a.name, x, y - 14, 13, a.team ? '#ff9b82' : '#96ecff')
      if (a.team) {
        this.rect(x - 19, y - 26, 38, 3)
        this.rect(x - 19, y - 26, (38 * a.hp) / 100, 3, team[1])
      }
    }
    c.restore()
  }
  private top(m: Match, mobile: boolean) {
    const c = this.c,
      mid = this.w / 2,
      small = this.w < 700
    c.save()
    c.translate(mid, this.compact ? 12 : 19)
    if (small) c.scale(0.71, 0.71)
    this.poly('#06101def', -61, 0, 61, 0, 48, 49, -48, 49)
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1
      c.save()
      c.scale(sign, 1)
      this.poly(i ? '#722e28ec' : '#104566ed', 64, 0, 157, 0, 140, 45, 52, 45)
      this.poly(team[i], 64, 0, 157, 0, 155, 4, 63, 4)
      this.rect(52, 46, 88, 3, '#0b1d2cb0')
      this.rect(52, 46, (88 * m.score[i as 0 | 1]) / LIMIT, 3, team[i])
      c.restore()
      this.text(pad(m.score[i as 0 | 1]), sign * 101, 24, 38, white, 'center', true)
    }
    this.text(clock(m.time), 0, 18, 27, m.time <= 30 ? orange : white, 'center', true)
    this.text('目标  ' + LIMIT, 0, 37, 11, dim)
    c.restore()
    const right = this.w - (this.compact ? 12 : 24)
    let y = mobile ? 70 : 22
    if (small) y = 132
    for (const f of this.feed) {
      if (f.expires < this.time) break
      const a = m.actors[f.id],
        b = m.actors[f.victim]
      c.globalAlpha = Math.min(1, (f.expires - this.time) * 3)
      this.rect(right - 204, y, 204, 26, '#051422bd')
      this.text(a.name, right - 149, y + 13, 14, team[a.team], 'right')
      this.text(GEAR[f.slot].name + (f.head ? '  ◆' : ''), right - 101, y + 14, 16, '#e1e8ed', 'center', true)
      this.text(b.name, right - 54, y + 13, 14, team[b.team], 'left')
      if (!a.id || !b.id) this.rect(right - 204, y, 3, 26, orange)
      y += 29
    }
    c.globalAlpha = 1
  }
  private info(m: Match, mobile: boolean) {
    const p = m.player,
      c = this.c,
      low = p.hp <= 30
    const left = this.compact ? 13 : 29,
      y = this.h - (this.compact ? 13 : 26)
    const ratio = this.w < 620 ? 0.84 : 1
    c.save()
    c.translate(left, y)
    c.scale(ratio, ratio)
    this.poly(panel, 0, 0, 189, 0, 206, -54, 0, -54)
    const hp = low ? '#ff6447' : team[0]
    this.rect(14, -35, 21, 7, hp)
    this.rect(21, -42, 7, 21, hp)
    this.text(p.hp, 48, -31, 38, low ? hp : white, 'left', true)
    this.text(p.kills + ' 淘汰', 184, -31, 14, dim, 'right')
    for (let i = 0; i < 10; i++) {
      this.rect(13 + i * 17, -12, 15, 5, '#445261')
      this.rect(13 + i * 17, -12, Math.max(0, Math.min(1, p.hp / 10 - i)) * 15, 5, hp)
    }
    c.restore()
    c.save()
    c.translate(this.w - left, y)
    c.scale(ratio, ratio)
    this.poly(panel, 0, 0, -208, 0, -191, -54, 0, -54)
    const k = p.slot,
      ammo = m.ammo[k],
      gear = GEAR[k]
    this.text(gear.name, -176, -31, 23, white, 'left', true)
    this.text(gear.label, -176, -14, 11, dim, 'left')
    this.text(pad(ammo), -66, -24, 42, ammo <= Math.ceil(gear.mag * 0.2) ? orange : white, 'right', true)
    this.text('/ ' + pad(m.reserve[k]), -13, -23, 22, dim, 'right', true)
    this.rect(-208, -3, (208 * ammo) / gear.mag, 3, orange)
    c.restore()
    if (!mobile && !this.compact) {
      this.rect(this.w / 2 - 129, y - 24, 258, 24, '#04111c96')
      this.text('1 / 2 / 3   切换      Tab   战绩      P   暂停', this.w / 2, y - 12, 12, white)
    }
  }
  private badge(t: number, y: number, streak: number) {
    const c = this.c
    const shade = this.head ? '#ff8c34' : team[0]
    c.save()
    c.translate(0, y)
    const scale = 0.6 + 0.4 * Math.min(1, t * 10) + 0.14 * Math.sin(Math.min(1, t * 4) * Math.PI)
    c.scale(scale, scale)
    for (const direction of [1, -1]) {
      c.save()
      c.scale(direction, 1)
      for (let i = 0; i < 3; i++) {
        const x = 55 - i * 9,
          h = i * 8
        this.poly(i === 0 ? shade : white, 18, h - 11, x, h - 15, x - 7, h - 8, 19, h - 5)
      }
      c.restore()
    }
    this.poly(shade, 0, -29, 25, -15, 25, 10, 0, 30, -25, 10, -25, -15)
    this.poly('#101f2e', 0, -25, 21, -13, 21, 9, 0, 25, -21, 9, -21, -13)
    if (streak > 1) this.text(streak, 0, 0, 34, white, 'center', true)
    else {
      this.ring(0, -1, 11, white, 2)
      for (let i = 0; i < 4; i++) {
        this.rect(-1.5, 7, 3, 9, shade)
        c.rotate(Math.PI * 0.5)
      }
      this.rect(-2, -2, 4, 4, white)
    }
    c.restore()
  }
  private overlay(m: Match, aim: number) {
    const p = m.player,
      c = this.c,
      x = this.w / 2,
      y = this.h / 2
    c.save()
    c.translate(x, y)
    const scope = p.slot === 1 && aim > 0.87 && p.hp > 0
    if (scope) {
      const r = Math.min(x, y) * 0.92
      c.fillStyle = '#020609f7'
      c.beginPath()
      c.rect(-x, -y, this.w, this.h)
      c.arc(0, 0, r, 0, Math.PI * 2)
      c.fill('evenodd')
      this.ring(0, 0, r, '#243543', 5)
      for (let i = 0; i < 4; i++) {
        this.rect(-0.85, 4, 1.7, r - 4, '#000c')
        this.rect(-2.5, r * 0.61, 5, r * 0.39, '#000c')
        for (let j = 1; j <= 5; j++) this.rect(-4, r * j * 0.1, 8, 1.5, '#000c')
        c.rotate(Math.PI / 2)
      }
      this.rect(-2, -2, 4, 4, '#ff6025')
    } else if (p.hp) {
      const gap = 5 + p.speed * 0.65 + this.shut * 7 - aim * 2
      for (let i = 0; i < 4; i++) {
        this.rect(-2, gap - 1, 4, 10, '#062418b5')
        this.rect(-1, gap, 2, 8, '#8affce')
        c.rotate(Math.PI / 2)
      }
      this.rect(-1.3, -1.3, 2.6, 2.6, white)
    }
    if (this.hit > 0) {
      c.save()
      c.rotate(Math.PI * 0.25)
      for (let i = 0; i < 4; i++) {
        this.rect(-1.5, 10, 3, 11, this.head ? orange : white)
        c.rotate(Math.PI * 0.5)
      }
      c.restore()
      this.text(this.points, 32, -21, 22, this.head ? orange : white, 'left', true)
    }
    if (this.damage > 0 || p.hp < 30) {
      const danger = Math.min(0.85, this.damage + (p.hp < 30 ? 0.25 : 0))
      const grad = c.createRadialGradient(0, 0, Math.min(x, y) * 0.43, 0, 0, Math.max(x, y) * 1.05)
      grad.addColorStop(0, 'transparent')
      grad.addColorStop(1, 'rgba(217,21,8,' + danger + ')')
      c.fillStyle = grad
      c.fillRect(-x, -y, this.w, this.h)
      if (this.damage > 0) {
        c.save()
        c.rotate(this.angle + p.yaw)
        c.beginPath()
        c.arc(0, 0, 74, -Math.PI / 2 - 0.53, -Math.PI / 2 + 0.53)
        c.strokeStyle = '#ff4526'
        c.lineWidth = 6
        c.stroke()
        c.restore()
      }
    }
    if (p.hp) {
      const r = y * 0.29
      if (m.reload > 0) {
        this.ring(0, 0, 29, '#122330aa', 3)
        this.ring(0, 0, 29, white, 3, 1 - m.reload / GEAR[p.slot].reload)
        this.text('换弹中', 0, 49, 14)
      } else if (!m.ammo[p.slot] && !m.reserve[p.slot]) this.text('弹药耗尽，切换装备', 0, 55, 14, orange)
      if (p.shield > 0) {
        this.rect(-72, -r - 15, 144, 28)
        this.text('复活保护   ' + p.shield.toFixed(1) + ' 秒', 0, -r, 14, team[0])
      }
      if (this.kill > 0) {
        c.globalAlpha = Math.min(1, this.kill * 3)
        const y = Math.max(108, r * 1.34)
        this.badge(1.55 - this.kill, y - 54, p.streak)
        this.poly(panel, -114, y + 13, -102, y - 23, 114, y - 23, 102, y + 13)
        this.text((p.streak >= 2 ? p.streak + ' 连杀   ' : '') + this.mark, 0, y - 5, 16)
        this.rect(-96, y + 13, (192 * this.kill) / 1.55, 2, orange)
        c.globalAlpha = 1
      }
    } else {
      this.rect(-x, -y, this.w, this.h, '#030c196b')
      this.rect(-162, -44, 324, 88, panel)
      this.text('被  ' + this.attacker + '  淘汰', 0, -15, 21)
      this.text(Math.max(0, p.respawn).toFixed(1) + ' 秒后重返甲板', 0, 17, 16, team[0])
    }
    c.restore()
  }
  private board(m: Match) {
    const c = this.c
    c.save()
    c.translate(this.w / 2, this.h / 2)
    const k = Math.min(1, this.w / 665, this.h / 394)
    c.scale(k, k)
    this.rect(-303, -155, 606, 310, '#06111df5')
    this.text('团队竞技     /     远洋运输船', -274, -123, 18, white, 'left')
    this.text(clock(m.time), 274, -123, 26, white, 'right', true)
    const row = (name: string, k: string | number, d: string | number, y: number, color = white) => {
      this.text(name, -120, y, 16, color, 'left')
      this.text(k, 48, y, 16, color)
      this.text(d, 104, y, 16, color)
    }
    for (const t of [0, 1] as const) {
      c.save()
      c.translate(t ? 146 : -146, 0)
      this.rect(-134, -96, 268, 3, team[t])
      row(t ? '红队   ' + m.score[t] : '蓝队   ' + m.score[t], '淘汰', '阵亡', -65, team[t])
      m.actors
        .filter((a) => a.team === t)
        .sort((a, b) => b.kills - a.kills)
        .forEach((a, i) => {
          this.rect(-134, i * 43 - 42, 268, 40, !a.id ? '#2a566b' : '#ffffff09')
          row(a.name, a.kills, a.deaths, i * 43 - 22, a.hp ? white : dim)
        })
      c.restore()
    }
    c.restore()
  }
  draw(m: Match, camera: PerspectiveCamera, dt: number, aim: number, board: boolean, mobile: boolean) {
    this.time += dt
    this.hit -= dt
    this.kill -= dt
    this.damage = Math.max(0, this.damage - dt)
    this.shut = Math.max(0, this.shut - dt * 6)
    this.c.clearRect(0, 0, this.w, this.h)
    if (m.player.hp) this.names(m, camera)
    this.overlay(m, aim)
    this.radar(m)
    this.top(m, mobile)
    this.info(m, mobile)
    if (board) this.board(m)
  }
}
