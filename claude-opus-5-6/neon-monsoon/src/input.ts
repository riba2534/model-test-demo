import { clamp } from './game/math.ts'
import { newControls, type Controls } from './game/vehicle.ts'

// 键位与 QQ飞车端游默认一致：方向键驾驶、Shift 漂移、Ctrl 释放加速、R 复位、F9 后视、F7 全屏。
// WASD 与空格是备用键：Ctrl+W 会被浏览器当成关闭标签页，用 WASD 时改按空格超频
const MAP: Record<string, string> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'drift', ShiftRight: 'drift', ControlLeft: 'boost', ControlRight: 'boost', Space: 'boost',
  KeyR: 'reset', KeyC: 'camera', F9: 'rear', KeyV: 'rear', Escape: 'pause', KeyP: 'pause',
}

/** 提示里显示的超频键。macOS 用 Ctrl 加方向键切换桌面，所以在 Mac 上改提示空格 */
export const IS_MAC = /Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2
export const BOOST_KEY = IS_MAC ? '空格' : 'Ctrl'

/** 键盘、手柄、触屏统一成一份 Controls */
export class Input {
  private readonly held = new Set<string>()
  private readonly pressed = new Set<string>()
  private readonly touch = new Map<number, string>()
  private readonly out = newControls()
  private steer = 0
  private padBoost = false
  private padPause = false
  /** 触屏自动给油；倒计时期间关掉，改由漂移键给油，才能打出完美起步 */
  autoGas = false
  /** 比赛中才拦截按键默认行为 */
  capture = false
  readonly isTouch = matchMedia('(pointer: coarse)').matches

  constructor() {
    addEventListener('keydown', (e) => {
      const a = MAP[e.code]
      if (!a || e.metaKey || e.altKey) return
      // 比赛中 Ctrl 是超频键，按着它转向、复位都要照常生效；菜单里仍把组合键留给浏览器
      if (this.capture) e.preventDefault()
      else if (e.ctrlKey) return
      if (!e.repeat) { this.pressed.add(a); this.held.add(a) }
    })
    addEventListener('keyup', (e) => { const a = MAP[e.code]; if (a) this.held.delete(a) })
    // 按住 Ctrl 时误触 W 会关掉标签页，网页拦不住，只能让浏览器先问一句
    addEventListener('beforeunload', (e) => { if (this.capture) e.preventDefault() })
    // 不支持键盘锁的浏览器里 Esc 会先退出全屏，这时一并暂停；用 F7 主动退出则不暂停
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && !this.leaving && this.capture) this.onExitFullscreen?.()
      this.leaving = false
    })
    addEventListener('blur', () => { this.held.clear(); this.touch.clear() })
  }

  bindTouch(root: HTMLElement) {
    for (const el of root.querySelectorAll<HTMLElement>('[data-act]')) {
      const act = el.dataset.act!
      const end = (e: PointerEvent) => { this.touch.delete(e.pointerId); el.classList.remove('on') }
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        this.touch.set(e.pointerId, act); this.pressed.add(act); el.classList.add('on')
      })
      el.addEventListener('pointerup', end)
      el.addEventListener('pointercancel', end)
      el.addEventListener('contextmenu', (e) => e.preventDefault())
    }
  }

  onExitFullscreen: (() => void) | null = null
  private leaving = false

  /** 全屏时锁定键盘，Ctrl+W 才会真正交给游戏（仅 Chromium 支持，其他浏览器忽略） */
  async toggleFullscreen() {
    const kb = (navigator as { keyboard?: { lock?: (k: string[]) => Promise<void>; unlock?: () => void } }).keyboard
    if (document.fullscreenElement) { this.leaving = true; kb?.unlock?.(); await document.exitFullscreen(); return }
    await document.documentElement.requestFullscreen()
    await kb?.lock?.(['ControlLeft', 'ControlRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'Space', 'Escape'])
  }

  take(a: string) { const h = this.pressed.has(a); this.pressed.delete(a); return h }
  is(a: string) { return this.held.has(a) || [...this.touch.values()].includes(a) }
  reset() { this.pressed.clear(); this.steer = 0 }

  read(dt: number): Controls {
    const o = this.out
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null
    let dir = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0)
    let analog = false
    if (pad && Math.abs(pad.axes[0]) > 0.14) { dir = clamp(pad.axes[0] * 1.15, -1, 1); analog = true }
    if (pad?.buttons[14]?.pressed) dir = -1
    if (pad?.buttons[15]?.pressed) dir = 1
    // 键盘方向做短促斜坡：回正比打满更快，点按可以小幅修正
    const rate = analog ? 14 : dir === 0 || Math.sign(dir) !== Math.sign(this.steer) ? 11 : 6.5
    const d = dir - this.steer
    this.steer += clamp(d, -rate * dt, rate * dt)
    o.steer = this.steer
    o.brake = this.is('down') || (pad?.buttons[6]?.value ?? 0) > 0.2 ? 1 : 0
    // 触屏默认自动给油
    const auto = this.isTouch && o.brake === 0 && (this.autoGas || this.is('drift'))
    o.throttle = this.is('up') || auto || (pad?.buttons[7]?.value ?? 0) > 0.2 ? 1 : 0
    o.drift = this.is('drift') || !!pad?.buttons[0]?.pressed || !!pad?.buttons[5]?.pressed
    const pb = !!(pad?.buttons[2]?.pressed || pad?.buttons[1]?.pressed)
    o.boost = this.take('boost') || (pb && !this.padBoost)
    this.padBoost = pb
    if (this.padStart()) this.pressed.add('pause')
    return o
  }

  /** 手柄 Start 键的按下沿。菜单和暂停时没有逐帧 read，由主循环单独查询 */
  padStart() {
    const now = !!navigator.getGamepads?.().some((p) => p?.connected && p.mapping === 'standard' && p.buttons[9]?.pressed)
    const hit = now && !this.padPause
    this.padPause = now
    return hit
  }
}
