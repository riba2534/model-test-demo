import { el } from './icons.ts'
import type { Controls, Slot } from './contract.ts'
import type { Profile } from './profile.ts'

export function codeFor(e: Pick<KeyboardEvent, 'code' | 'key'>) {
  if (e.code) return e.code
  if (/^[a-z]$/i.test(e.key)) return 'Key' + e.key.toUpperCase()
  if (/^[1-3]$/.test(e.key)) return 'Digit' + e.key
  return e.key === ' ' ? 'Space' : e.key
}

function neutral(): Controls {
  return {
    forward: 0,
    right: 0,
    yaw: 0,
    pitch: 0,
    fire: false,
    aim: false,
    jump: false,
    crouch: false,
    reload: false,
    slot: null,
  }
}

export class Input {
  data = neutral()
  board = false
  tap = false
  active = false
  slot: Slot = 0
  touch: boolean
  private keys = new Set<string>()
  private drag = false
  private crouching = false
  private requesting = false
  private stick = [0, 0]
  private release: (() => void)[] = []
  private lookId = -1
  private moveId = -1
  private profile: Profile
  private pause: () => void
  constructor(profile: Profile, touch: boolean, pause: () => void) {
    this.profile = profile
    this.touch = touch
    this.pause = pause
    const game = el('play')
    const mouse = (e: MouseEvent) => this.active && !this.touch && e.button < 3
    game.addEventListener('contextmenu', (e) => e.preventDefault())
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.active && !this.touch) this.pause()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.active) this.pause()
    })
    window.addEventListener('blur', () => {
      if (this.active) this.pause()
    })
    window.addEventListener('keydown', (e) => {
      if (!this.active || e.metaKey || e.altKey) return
      const code = codeFor(e)
      if (['Escape', 'KeyP'].includes(code)) {
        e.preventDefault()
        if (!e.repeat) this.pause()
        return
      }
      if (!/^(Key[WASDRC]|Digit[123]|Space|ControlLeft|ShiftLeft|Tab|Arrow(Up|Down|Left|Right))$/.test(code)) return
      e.preventDefault()
      this.keys.add(code)
      if (e.repeat) return
      if (code === 'Space') this.data.jump = true
      if (code === 'KeyR') this.data.reload = true
      if (code === 'Tab') this.board = true
      if (code.startsWith('Digit')) this.data.slot = (+code.at(-1)! - 1) as Slot
    })
    window.addEventListener('keyup', (e) => {
      const code = codeFor(e)
      this.keys.delete(code)
      if (code === 'Tab') this.board = false
    })
    window.addEventListener('mousemove', (e) => {
      if (!this.active || this.touch || (!document.pointerLockElement && !this.drag)) return
      this.look(e.movementX, e.movementY)
    })
    game.addEventListener('mousedown', (e) => {
      if (!mouse(e)) return
      if (!document.pointerLockElement) this.lock()
      if (e.button === 0) this.tap = this.data.fire = true
      if (e.button === 2) this.data.aim = true
      this.drag = true
    })
    window.addEventListener('mouseup', (e) => {
      if (!mouse(e)) return
      this.drag = false
      if (e.button === 0) this.data.fire = false
      if (e.button === 2) this.data.aim = false
    })
    game.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || !e.deltaY) return
        e.preventDefault()
        this.data.slot = ((this.slot + (e.deltaY > 0 ? 1 : 2)) % 3) as Slot
      },
      { passive: false },
    )
    this.mobile()
  }
  private look(x: number, y: number) {
    const s =
      (0.00036 + this.profile.sensitivity * 0.000035) *
      (this.touch ? 1.9 : 1) *
      (this.data.aim ? (this.slot === 1 ? 0.28 : 0.66) : 1)
    this.data.yaw -= x * s
    this.data.pitch = Math.max(-1.46, Math.min(1.46, this.data.pitch - y * s))
  }
  private mobile() {
    const panel = el('touch'),
      pad = el('pad'),
      knob = pad.firstElementChild as HTMLElement
    const bind = (id: string, on: () => void, off: () => void = () => {}) => {
      const b = el(id)
      const up = () => {
        b.classList.remove('held')
        off()
      }
      b.onpointerdown = (e) => {
        if (!this.active) return
        e.stopPropagation()
        b.setPointerCapture(e.pointerId)
        b.classList.add('held')
        on()
      }
      b.onlostpointercapture = up
      this.release.push(up)
    }
    bind('halt', () => this.pause())
    bind(
      'standings',
      () => (this.board = true),
      () => (this.board = false),
    )
    let firing = -1,
      fireX = 0,
      fireY = 0
    const trigger = el('shot')
    trigger.onpointerdown = (e) => {
      if (!this.active || firing >= 0) return
      e.stopPropagation()
      trigger.setPointerCapture(e.pointerId)
      trigger.classList.add('held')
      this.tap = this.data.fire = true
      firing = e.pointerId
      fireX = e.clientX
      fireY = e.clientY
    }
    trigger.onpointermove = (e) => {
      if (!this.active || firing !== e.pointerId) return
      this.look(e.clientX - fireX, e.clientY - fireY)
      fireX = e.clientX
      fireY = e.clientY
    }
    const lift = () => {
      firing = -1
      this.data.fire = false
      trigger.classList.remove('held')
    }
    trigger.onlostpointercapture = lift
    this.release.push(lift)
    bind('duck', () => el('duck').classList.toggle('on', (this.crouching = !this.crouching)))
    bind('ads', () => el('ads').classList.toggle('on', (this.data.aim = !this.data.aim)))
    bind('load', () => (this.data.reload = true))
    bind('hop', () => (this.data.jump = true))
    bind('change', () => {
      this.data.slot = ((this.slot + 1) % 3) as Slot
      this.data.aim = false
      el('ads').classList.remove('on')
    })
    let x = 0,
      y = 0
    const move = (e: PointerEvent) => {
      if (!this.active) return
      if (e.pointerId === this.moveId) {
        const r = pad.getBoundingClientRect(),
          dx = e.clientX - r.x - r.width / 2,
          dy = e.clientY - r.y - r.height / 2
        const radius = r.width * 0.39,
          divisor = Math.max(radius, Math.hypot(dx, dy))
        this.stick = [dx / divisor, dy / divisor]
        knob.style.transform = 'translate(' + this.stick[0] * radius + 'px,' + this.stick[1] * radius + 'px)'
      } else if (e.pointerId === this.lookId) {
        this.look(e.clientX - x, e.clientY - y)
        x = e.clientX
        y = e.clientY
      }
    }
    panel.onpointerdown = (e) => {
      if (!this.active) return
      if (pad.contains(e.target as Node) && this.moveId === -1) this.moveId = e.pointerId
      else if (this.lookId === -1) {
        this.lookId = e.pointerId
        x = e.clientX
        y = e.clientY
      } else return
      panel.setPointerCapture(e.pointerId)
      move(e)
    }
    panel.onpointermove = move
    panel.onlostpointercapture = (e) => {
      if (e.pointerId === this.moveId) {
        this.moveId = -1
        knob.style.transform = ''
        this.stick = [0, 0]
      }
      if (e.pointerId === this.lookId) this.lookId = -1
    }
    this.release.push(() => {
      this.crouching = false
      el('duck').classList.remove('on')
      this.moveId = this.lookId = -1
      knob.style.transform = ''
      this.stick = [0, 0]
      el('ads').classList.remove('on')
    })
  }
  poll() {
    const k = (code: string) => Number(this.keys.has(code))
    this.data.forward = k('KeyW') - k('KeyS') + k('ArrowUp') - k('ArrowDown') - this.stick[1]
    this.data.right = k('KeyD') - k('KeyA') + k('ArrowRight') - k('ArrowLeft') + this.stick[0]
    this.data.crouch = this.crouching || !!(k('KeyC') || k('ShiftLeft') || k('ControlLeft'))
    return this.tap ? { ...this.data, fire: true } : this.data
  }
  consumed() {
    this.tap = this.data.jump = this.data.reload = false
    this.data.slot = null
  }
  respawn() {
    this.data.yaw = this.data.pitch = 0
    this.consumed()
  }
  reset(keepView = false) {
    const { yaw, pitch } = this.data
    this.data = neutral()
    if (keepView) Object.assign(this.data, { yaw, pitch })
    this.keys.clear()
    this.drag = this.board = this.tap = false
    this.release.forEach((fn) => fn())
  }
  lock() {
    if (this.touch || document.pointerLockElement || this.requesting) return
    const target = el('play')
    if (!target.requestPointerLock) return
    this.requesting = true
    try {
      const req = target.requestPointerLock()
      if (req) void req.catch(() => {}).finally(() => (this.requesting = false))
      else this.requesting = false
    } catch {
      this.requesting = false
    }
  }
  enter() {
    this.active = true
    el('play').classList.toggle('mobile', this.touch)
    el('play').classList.toggle('hybrid', !this.touch && navigator.maxTouchPoints > 0)
    this.lock()
  }
  leave() {
    this.active = false
    this.reset(true)
    if (document.pointerLockElement) document.exitPointerLock()
  }
}
