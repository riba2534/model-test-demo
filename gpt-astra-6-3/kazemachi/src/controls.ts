import { clamp } from './motion.ts'
export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T

export function bindInput(action: (code: string) => void) {
  const stage = el('stage'),
    stick = el('joystick'),
    thumb = stick.firstElementChild as HTMLElement
  const keys = new Set<string>()
  const state = { yaw: 0, pitch: 0.085, zoom: 3.5, stickX: 0, stickY: 0 }
  let drag = -1,
    lastX = 0,
    lastY = 0,
    pad = -1
  const reset = () => {
    keys.clear()
    state.stickX = state.stickY = 0
    thumb.style.transform = ''
    drag = pad = -1
  }
  window.addEventListener('blur', reset)
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || el<HTMLDialogElement>('sheet').open) return
    if (['ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'Space'].includes(e.code)) e.preventDefault()
    keys.add(e.code)
    if (!e.repeat) action(e.code)
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  stage.onpointerdown = (e) => {
    if (drag !== -1) return
    drag = e.pointerId
    lastX = e.clientX
    lastY = e.clientY
    stage.setPointerCapture(drag)
  }
  stage.onpointermove = (e) => {
    if (drag !== e.pointerId) return
    state.yaw -= (e.clientX - lastX) * 0.0055
    state.pitch = clamp(state.pitch - (e.clientY - lastY) * 0.004, -0.22, 1.24)
    lastX = e.clientX
    lastY = e.clientY
  }
  stage.onlostpointercapture = () => {
    drag = -1
  }
  stage.onwheel = (e) => {
    state.zoom = clamp(state.zoom + e.deltaY * 0.004, 2.2, 9)
  }
  const updateStick = (e: PointerEvent) => {
    if (e.pointerId !== pad) return
    const r = stick.getBoundingClientRect(),
      range = r.width * 0.34
    const dx = e.clientX - r.left - r.width / 2,
      dy = e.clientY - r.top - r.height / 2
    const d = Math.max(range, Math.hypot(dx, dy))
    state.stickX = dx / d
    state.stickY = -dy / d
    thumb.style.transform = 'translate(' + (dx * range) / d + 'px,' + (dy * range) / d + 'px)'
  }
  stick.onpointerdown = (e) => {
    pad = e.pointerId
    stick.setPointerCapture(pad)
    updateStick(e)
  }
  stick.onpointermove = updateStick
  stick.onlostpointercapture = () => {
    pad = -1
    state.stickX = state.stickY = 0
    thumb.style.transform = ''
  }
  const key = (...codes: string[]) => (codes.some((c) => keys.has(c)) ? 1 : 0)
  function read() {
    const x = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + state.stickX
    const z = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + state.stickY
    const length = Math.max(1, Math.hypot(x, z))
    const run = key('ShiftLeft', 'ShiftRight') || Math.hypot(state.stickX, state.stickY) > 0.87
    return { x: x / length, z: z / length, run }
  }
  return { read, state, reset }
}
