import { BRIDGES, FIELDS, RIVER, RIVER_HALF_WIDTH, ROADS } from '../world/heightfield.ts'
import { BASES, BUILDINGS, ROCKS } from '../world/mapLayout.ts'
import { MAP_HALF } from '../config.ts'
import type { HudFrame } from '../types.ts'
import { minimapFacing, worldToMinimap } from './pure.ts'

export interface MinimapHandle {
  readonly element: HTMLElement
  update(frame: HudFrame, seenEnemies: Set<number>): void
  dispose(): void
}

const MAP_SPAN = MAP_HALF * 2

export function createMinimap(size: number): MinimapHandle {
  const dpr = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1
  const wrap = document.createElement('div')
  wrap.className = 'minimap'
  wrap.innerHTML =
    '<div class="minimap-head"><span class="minimap-title">马利诺夫卡</span><span class="minimap-north">N</span></div>' +
    '<div class="minimap-frame"><canvas class="minimap-canvas"></canvas></div>' +
    '<div class="minimap-legend">' +
    '<span class="mm-lg ally"><i></i>我方</span>' +
    '<span class="mm-lg enemy"><i></i>敌方</span>' +
    '<span class="mm-lg base"><i></i>基地</span>' +
    '</div>'

  const canvas = wrap.querySelector('canvas')
  if (!canvas) throw new Error('IRON FRONT UI: minimap canvas missing')
  const ctx0 = canvas.getContext('2d')
  if (!ctx0) throw new Error('IRON FRONT UI: minimap 2d context unavailable')
  const canvasEl: HTMLCanvasElement = canvas
  const ctx: CanvasRenderingContext2D = ctx0
  canvasEl.width = Math.round(size * dpr)
  canvasEl.height = Math.round(size * dpr)

  const offscreen = document.createElement('canvas')
  offscreen.width = Math.round(size * dpr)
  offscreen.height = Math.round(size * dpr)
  const sctx = offscreen.getContext('2d')

  const scale = size / MAP_SPAN

  if (sctx) {
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawStaticMap(sctx, size, scale)
  }

  function update(frame: HudFrame, seenEnemies: Set<number>): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height)
    ctx.drawImage(offscreen, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const allyBase = worldToMinimap(BASES.ally.x, BASES.ally.z, size)
    const enemyBase = worldToMinimap(BASES.enemy.x, BASES.enemy.z, size)
    const baseR = (BASES.ally.radius / MAP_SPAN) * size
    drawProgressRing(ctx, enemyBase.x, enemyBase.y, baseR + 2.2, frame.capture.ally, '#aeb97a')
    drawProgressRing(ctx, allyBase.x, allyBase.y, baseR + 2.2, frame.capture.enemy, '#e6584a')

    const player = frame.player
    for (const t of frame.tanks) {
      if (t.team === 'enemy' && t.spottedByPlayer) seenEnemies.add(t.id)
      if (t.isPlayer) continue
      const p = worldToMinimap(t.x, t.z, size)
      const heading = minimapFacing(t.yaw)
      if (t.team === 'ally') {
        if (t.alive) drawArrow(ctx, p.x, p.y, heading, 4.4, '#b6c27f')
        else drawCross(ctx, p.x, p.y, 2.4, 'rgba(143,154,91,.45)')
      } else {
        if (t.alive && t.spottedByPlayer) drawArrow(ctx, p.x, p.y, heading, 4.6, '#ef6153')
        else if (!t.alive && seenEnemies.has(t.id)) drawCross(ctx, p.x, p.y, 2.4, 'rgba(230,88,74,.4)')
      }
    }

    // player marker + camera view cone
    const pp = worldToMinimap(player.x, player.z, size)
    if (player.alive) {
      const heading = minimapFacing(frame.camYaw)
      const fovDeg = frame.sniper ? frame.fov : 58
      const half = ((Math.min(120, Math.max(6, fovDeg)) * Math.PI) / 180) / 2
      const cone = size * 0.145
      ctx.beginPath()
      ctx.moveTo(pp.x, pp.y)
      ctx.arc(pp.x, pp.y, cone, heading - Math.PI / 2 - half, heading - Math.PI / 2 + half)
      ctx.closePath()
      ctx.fillStyle = 'rgba(217,164,65,.16)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(217,164,65,.32)'
      ctx.lineWidth = 0.7
      ctx.stroke()
      drawArrow(ctx, pp.x, pp.y, minimapFacing(player.yaw), 5.6, '#f3c76b', true)
    } else {
      drawCross(ctx, pp.x, pp.y, 3.4, 'rgba(240,195,104,.8)')
    }
  }

  function dispose(): void {
    wrap.remove()
  }

  return { element: wrap, update, dispose }
}

function drawStaticMap(ctx: CanvasRenderingContext2D, size: number, scale: number): void {
  ctx.fillStyle = '#11140d'
  ctx.fillRect(0, 0, size, size)

  // fields
  for (const f of FIELDS) {
    const c = worldToMinimap(f.x, f.z, size)
    ctx.save()
    ctx.translate(c.x, c.y)
    ctx.rotate(-f.yaw)
    ctx.fillStyle =
      f.crop === 0 ? 'rgba(186,150,68,.17)' : f.crop === 1 ? 'rgba(126,96,58,.2)' : 'rgba(100,126,68,.16)'
    ctx.fillRect((-f.w / 2) * scale, (-f.d / 2) * scale, f.w * scale, f.d * scale)
    ctx.restore()
  }

  // faint 100 m grid
  ctx.strokeStyle = 'rgba(232,226,207,.055)'
  ctx.lineWidth = 0.6
  for (let g = -MAP_HALF + 100; g < MAP_HALF; g += 100) {
    const p = worldToMinimap(g, 0, size)
    const q = worldToMinimap(0, g, size)
    ctx.beginPath()
    ctx.moveTo(p.x + 0.5, 0)
    ctx.lineTo(p.x + 0.5, size)
    ctx.moveTo(0, q.y + 0.5)
    ctx.lineTo(size, q.y + 0.5)
    ctx.stroke()
  }

  // river (banks + water)
  const riverPts = RIVER.map(([x, z]) => worldToMinimap(x, z, size))
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i < riverPts.length; i++) {
    const p = riverPts[i]
    if (i === 0) ctx.moveTo(p.x, p.y)
    else ctx.lineTo(p.x, p.y)
  }
  const waterW = Math.max(2.4, RIVER_HALF_WIDTH * 2 * scale)
  ctx.strokeStyle = '#25352f'
  ctx.lineWidth = waterW + 2.2
  ctx.stroke()
  ctx.strokeStyle = '#3b6170'
  ctx.lineWidth = waterW
  ctx.stroke()

  // bridges
  for (const b of BRIDGES) {
    const p = worldToMinimap(b.x, b.z, size)
    const bw = Math.max(2.4, b.halfWidth * 2 * scale)
    const bl = Math.max(4, b.halfLength * 2 * scale)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(-b.yaw)
    ctx.fillStyle = '#b6a37a'
    ctx.fillRect(-bw / 2, -bl / 2, bw, bl)
    ctx.restore()
  }

  // roads
  ctx.strokeStyle = 'rgba(203,180,126,.42)'
  ctx.lineWidth = 1.1
  for (const road of ROADS) {
    ctx.beginPath()
    for (let i = 0; i < road.points.length; i++) {
      const p = worldToMinimap(road.points[i][0], road.points[i][1], size)
      if (i === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    }
    ctx.stroke()
  }

  // buildings
  for (const b of BUILDINGS) {
    const p = worldToMinimap(b.x, b.z, size)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(-b.yaw)
    const w = Math.max(1.4, b.w * scale)
    const d = Math.max(1.4, b.d * scale)
    ctx.fillStyle = b.kind === 'church' || b.kind === 'windmill' ? '#9a8657' : '#4f5140'
    ctx.fillRect(-w / 2, -d / 2, w, d)
    if (b.kind === 'church' || b.kind === 'windmill') {
      ctx.strokeStyle = 'rgba(232,226,207,.55)'
      ctx.lineWidth = 0.6
      ctx.strokeRect(-w / 2, -d / 2, w, d)
    }
    ctx.restore()
  }

  // rocks
  ctx.fillStyle = '#666352'
  for (const r of ROCKS) {
    const p = worldToMinimap(r.x, r.z, size)
    const rad = Math.max(0.9, r.r * scale)
    ctx.beginPath()
    ctx.arc(p.x, p.y, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  // bases
  const r = (BASES.ally.radius / MAP_SPAN) * size
  drawBase(ctx, worldToMinimap(BASES.ally.x, BASES.ally.z, size), r, '#8f9a5b', 'rgba(143,154,91,.14)')
  drawBase(ctx, worldToMinimap(BASES.enemy.x, BASES.enemy.z, size), r, '#c23a2e', 'rgba(194,58,46,.15)')

  // map border
  ctx.strokeStyle = 'rgba(232,226,207,.18)'
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1)
}

function drawBase(
  ctx: CanvasRenderingContext2D,
  p: { x: number; y: number },
  r: number,
  stroke: string,
  fill: string,
): void {
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.1
  ctx.setLineDash([2.2, 2])
  ctx.stroke()
  ctx.setLineDash([])
}

function drawProgressRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  progress: number,
  color: string,
): void {
  if (!(progress > 0.002)) return
  const clamped = Math.min(1, progress)
  ctx.beginPath()
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + clamped * Math.PI * 2)
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.stroke()
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  len: number,
  color: string,
  outline = false,
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(heading)
  ctx.beginPath()
  ctx.moveTo(0, -len)
  ctx.lineTo(len * 0.66, len * 0.72)
  ctx.lineTo(0, len * 0.34)
  ctx.lineTo(-len * 0.66, len * 0.72)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  if (outline) {
    ctx.lineWidth = 0.9
    ctx.strokeStyle = 'rgba(13,15,12,.9)'
    ctx.stroke()
  }
  ctx.restore()
}

function drawCross(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(x - s, y - s)
  ctx.lineTo(x + s, y + s)
  ctx.moveTo(x + s, y - s)
  ctx.lineTo(x - s, y + s)
  ctx.stroke()
}
