import type { ShellType } from './data/tanks.ts'

export interface FrameInput {
  throttle: number
  steer: number
  handbrake: boolean
  fire: boolean
  selectShell: ShellType | null
  useRepair: boolean
  toggleSniper: boolean
  escape: boolean
  mouseDX: number
  mouseDY: number
  wheel: number
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

/** Keyboard + pointer-lock mouse input for the battle scene. */
export class Input {
  private keys = new Set<string>()
  private fireQueued = false
  private shellQueued: ShellType | null = null
  private repairQueued = false
  private sniperQueued = false
  private escapeQueued = false
  private dx = 0
  private dy = 0
  private wheelDelta = 0
  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onBlur)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('wheel', this.onWheel, { passive: false })
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return
    if (e.code === 'Escape') {
      if (!e.repeat) this.escapeQueued = true
      return
    }
    const controlled = [
      'KeyW',
      'KeyA',
      'KeyS',
      'KeyD',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Space',
      'Digit1',
      'Digit2',
      'Digit3',
      'KeyR',
      'ShiftLeft',
      'ShiftRight',
    ]
    if (controlled.includes(e.code)) e.preventDefault()
    if (e.repeat) return
    this.keys.add(e.code)
    if (e.code === 'Digit1') this.shellQueued = 'AP'
    else if (e.code === 'Digit2') this.shellQueued = 'APCR'
    else if (e.code === 'Digit3') this.shellQueued = 'HE'
    else if (e.code === 'KeyR') this.repairQueued = true
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sniperQueued = true
  }

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code)
  }

  private onBlur = () => {
    this.keys.clear()
  }

  private onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return
    this.dx += e.movementX || 0
    this.dy += e.movementY || 0
  }

  private onWheel = (e: WheelEvent) => {
    if (document.pointerLockElement !== this.canvas) return
    e.preventDefault()
    this.wheelDelta += e.deltaY
  }

  queueFire(): void {
    this.fireQueued = true
  }

  queueSniperToggle(): void {
    this.sniperQueued = true
  }

  consume(): FrameInput {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp')
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown')
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight')
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft')
    const out: FrameInput = {
      throttle: (up ? 1 : 0) - (down ? 1 : 0),
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake: this.keys.has('Space'),
      fire: this.fireQueued,
      selectShell: this.shellQueued,
      useRepair: this.repairQueued,
      toggleSniper: this.sniperQueued,
      escape: this.escapeQueued,
      mouseDX: Math.max(-160, Math.min(160, this.dx)),
      mouseDY: Math.max(-160, Math.min(160, this.dy)),
      wheel: this.wheelDelta,
    }
    this.fireQueued = false
    this.shellQueued = null
    this.repairQueued = false
    this.sniperQueued = false
    this.escapeQueued = false
    this.dx = 0
    this.dy = 0
    this.wheelDelta = 0
    return out
  }

  reset(): void {
    this.keys.clear()
    this.fireQueued = false
    this.shellQueued = null
    this.repairQueued = false
    this.sniperQueued = false
    this.escapeQueued = false
    this.dx = 0
    this.dy = 0
    this.wheelDelta = 0
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onBlur)
    window.removeEventListener('mousemove', this.onMouseMove)
    window.removeEventListener('wheel', this.onWheel)
  }
}
