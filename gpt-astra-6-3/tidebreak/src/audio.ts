import type { Actor, Event } from './contract.ts'
import type { Profile } from './profile.ts'

// All sounds are synthesized locally, including the two filtered wave layers.
export class Sound {
  ctx?: AudioContext
  main!: GainNode
  private air!: AudioBuffer
  private sea!: GainNode
  private step = 0
  private profile: Profile
  constructor(p: Profile) {
    this.profile = p
  }
  private enable() {
    if (!this.ctx && window.AudioContext) {
      const c = (this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' }))
      this.main = c.createGain()
      const limit = c.createDynamicsCompressor()
      limit.threshold.value = -14
      this.main.connect(limit).connect(c.destination)
      this.air = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
      const data = this.air.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.sea = c.createGain()
      this.sea.gain.value = 0
      this.sea.connect(this.main)
      for (const [freq, gain] of [
        [260, 0.13],
        [1700, 0.014],
      ]) {
        const n = c.createBufferSource(),
          f = c.createBiquadFilter(),
          g = c.createGain()
        n.buffer = this.air
        n.loop = true
        f.type = 'lowpass'
        f.frequency.value = freq
        g.gain.value = gain
        n.connect(f).connect(g).connect(this.sea)
        n.start()
      }
      this.refresh()
    }
    if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(() => {})
  }
  refresh() {
    if (this.ctx)
      this.main.gain.setTargetAtTime(
        this.profile.muted ? 0 : this.profile.volume * 0.009,
        this.ctx.currentTime,
        0.015,
      )
  }
  active(on: boolean) {
    if (!this.ctx) return
    this.sea.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.15)
  }
  private env(t: number, d: number, v: number, pan = 0) {
    const c = this.ctx!,
      g = c.createGain()
    g.gain.setValueAtTime(0.00001, t)
    g.gain.linearRampToValueAtTime(v, t + 0.003)
    g.gain.exponentialRampToValueAtTime(0.00001, t + d)
    if (pan) {
      const p = c.createStereoPanner()
      p.pan.value = Math.max(-1, Math.min(1, pan))
      g.connect(p).connect(this.main)
    } else g.connect(this.main)
    return g
  }
  private note(start: number, end: number, d: number, v: number, delay = 0, pan = 0) {
    const c = this.ctx!,
      t = c.currentTime + delay,
      n = c.createOscillator()
    n.frequency.setValueAtTime(start, t)
    n.frequency.exponentialRampToValueAtTime(end, t + d * 0.72)
    n.connect(this.env(t, d, v, pan))
    n.start(t)
    n.stop(t + d)
  }
  private noise(freq: number, d: number, v: number, delay = 0, pan = 0) {
    const c = this.ctx!,
      t = c.currentTime + delay,
      n = c.createBufferSource(),
      f = c.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = freq
    n.buffer = this.air
    n.connect(f).connect(this.env(t, d, v, pan))
    n.start(t, Math.random())
    n.stop(t + d)
  }
  click() {
    if (this.profile.muted || !this.profile.volume) return
    try {
      this.enable()
    } catch {
      void this.ctx?.close().catch(() => {})
      this.ctx = undefined
      return
    }
    if (this.ctx) {
      this.note(620, 490, 0.105, 0.14)
      this.noise(3000, 0.07, 0.24)
    }
  }
  end(won: boolean) {
    if (!this.ctx) return
    ;(won ? [294, 370, 440, 587] : [294, 247, 220, 165]).forEach((f, i) => this.note(f, f, 0.75, 0.21, i * 0.145))
  }
  ready() {
    if (!this.ctx) return
    this.noise(3400, 0.1, 0.25)
    this.note(340, 570, 0.12, 0.14, 0.035)
  }
  walk(p: Actor, dt: number) {
    if (!this.ctx || !p.hp || p.speed < 1 || p.y > 0.02) return
    this.step -= p.speed * dt
    if (this.step > 0) return
    this.step = 1.88
    this.noise(520, 0.18, 0.35)
    this.note(116, 50, 0.11, 0.095)
    this.noise(2000, 0.08, 0.07, 0.032)
  }
  event(e: Event, p: Actor) {
    if (!this.ctx || this.profile.muted) return
    if (e.type === 'shot') {
      const dx = e.from.x - p.x,
        dz = e.from.z - p.z,
        dist = Math.hypot(dx, dz)
      const vol = e.id === 0 ? 1 : 1 / (2 + dist * 0.29)
      const pan = (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / Math.max(1, dist)
      const k = e.slot,
        d = [0.29, 0.55, 0.22][k]
      this.noise([4500, 3100, 6000][k], d * 0.74, vol * 0.96, 0, pan)
      this.note([205, 122, 270][k], 45, d, vol * 0.56, 0, pan)
      this.noise(770, d * 1.4, vol * 0.7, 0.034, pan)
      this.noise(1900, d * 0.94, vol * 0.18, 0.128, -pan)
      if (!e.id && e.hit !== null) {
        this.note(e.head ? 1930 : 1030, 730, 0.125, 0.2, 0.05)
        this.noise(6000, 0.07, 0.29, 0.05)
      }
      if (e.hit === 0) this.note(105, 46, 0.33, 0.4)
    } else if (!e.id) {
      if (e.type === 'kill') {
        this.note(620, 970, 0.2, 0.28, 0.06)
        this.note(1200, 1150, 0.28, 0.19, 0.15)
      } else if (e.type === 'respawn') {
        this.note(220, 520, 0.45, 0.2)
      } else {
        this.noise(4200, 0.11, 0.39)
        this.note(550, 220, 0.08, 0.16, 0.075)
        if (e.type === 'reload') this.noise(3200, 0.18, 0.34, 0.44)
      }
    } else if (e.type === 'kill' && !e.victim) this.note(168, 39, 0.87, 0.43)
  }
}
