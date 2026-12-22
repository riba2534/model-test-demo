import { clamp } from './game/math.ts'
import { newControls, type Controls } from './game/vehicle.ts'

// 不用 Ctrl：和油门 W 同按就是浏览器的关闭标签页。漂移不用 Shift：连按五次会触发 Windows 粘滞键
const MAP: Record<string, string> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'drift', KeyK: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyJ: 'boost',
  KeyR: 'reset', KeyC: 'camera', KeyV: 'rear', Escape: 'pause', KeyP: 'pause',
}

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
      if (!a || e.ctrlKey || e.metaKey || e.altKey) return
      if (this.capture) e.preventDefault()
      if (!e.repeat) { this.pressed.add(a); this.held.add(a) }
    })
    addEventListener('keyup', (e) => { const a = MAP[e.code]; if (a) this.held.delete(a) })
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
