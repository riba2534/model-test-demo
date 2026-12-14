import type { Game } from './game'
export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private motor?: GainNode
  private engine: OscillatorNode[] = []
  private hiss?: GainNode
  private surf?: GainNode
  private foam?: BiquadFilterNode
  private step = -1
  private noise?: AudioBuffer
  private siren?: OscillatorNode
  private police?: GainNode
  enabled = true
  radio = false
  private beat = 0
  private next = 0
  private sequence() {
    const a = this.ctx!
    if (this.next < a.currentTime) this.next = a.currentTime
    const note = (midi: number, amplitude: number, length: number, type: OscillatorType, drum = false) => {
      const o = a.createOscillator(),
        gain = a.createGain(),
        at = this.next
      o.type = type
      o.frequency.setValueAtTime(440 * 2 ** ((midi - 69) / 12), at)
      if (drum) o.frequency.exponentialRampToValueAtTime(38, at + 0.1)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(amplitude, at + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
      o.connect(gain)
      gain.connect(this.master!)
      o.start(at)
      o.stop(at + length)
    }
    while (this.next < a.currentTime + 0.12) {
      const j = this.beat % 16,
        bar = Math.floor(this.beat / 16) % 8
      const root = [45, 41, 48, 43, 45, 41, 43, 40][bar],
        third = [3, 4, 4, 4, 3, 4, 4, 3][bar]
      if (j % 4 === 0) note(52, 0.42, 0.37, 'sine', true)
      if (j === 4 || j === 12) note(62, 0.12, 0.17, 'triangle', true)
      if (j % 2 === 0) note(root - 12, 0.24, 0.52, 'triangle')
      if (j % 8 === 0) for (const n of [0, third, 7, 14]) note(root + n + 12, 0.052, 2.3, 'sine')
      if ([2, 5, 7, 10, 13, 14].includes(j)) {
        const tone = [0, third, 7, 12, 14, 7, third, 12][(Math.floor(j / 2) + bar) % 8]
        note(root + tone + 24, 0.065, 0.48, 'triangle')
      }
      this.next += 60 / 104 / 4
      this.beat++
    }
  }
  start() {
    if (!this.enabled || !window.AudioContext) return
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const a = (this.ctx = new AudioContext())
    this.master = a.createGain()
    this.master.gain.value = 0.26
    this.master.connect(a.destination)
    const motor = (this.motor = a.createGain())
    motor.gain.value = 0
    const filter = a.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 345
    motor.connect(filter)
    filter.connect(this.master)
    for (let i = 0; i < 4; i++) {
      const o = a.createOscillator()
      o.type = i === 0 ? 'sine' : i === 1 ? 'triangle' : 'sawtooth'
      o.connect(motor)
      o.start()
      this.engine.push(o)
    }
    const wind = a.createBufferSource(),
      buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate)
    const samples = buf.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    this.noise = buf
    wind.buffer = buf
    wind.loop = true
    const lp = a.createBiquadFilter()
    lp.frequency.value = 1100
    this.hiss = a.createGain()
    this.hiss.gain.value = 0
    wind.connect(lp)
    lp.connect(this.hiss)
    this.hiss.connect(this.master)
    wind.start()
    const foam = (this.foam = a.createBiquadFilter())
    foam.type = 'lowpass'
    foam.Q.value = 0.55
    const surf = (this.surf = a.createGain())
    surf.gain.value = 0
    const roll = a.createBufferSource()
    roll.buffer = buf
    roll.loop = true
    roll.playbackRate.value = 0.69
    roll.connect(foam).connect(surf).connect(this.master)
    roll.start()
    this.siren = a.createOscillator()
    this.police = a.createGain()
    this.police.gain.value = 0
    this.siren.connect(this.police)
    this.police.connect(this.master)
    this.siren.start()
  }
  toggle() {
    this.enabled = !this.enabled
    if (this.enabled) this.start()
  }
  chime: Game['onEvent'] = (event) => {
    const a = this.ctx
    if (!a || !this.master || !this.enabled) return
    if (event === 'swing' || event === 'block' || event === 'punch' || event === 'slam') {
      const at = a.currentTime,
        whoosh = event === 'swing',
        length = whoosh ? 0.2 : 0.115
      const source = a.createBufferSource(),
        filter = a.createBiquadFilter(),
        level = a.createGain()
      source.buffer = this.noise!
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(whoosh ? 540 : event === 'block' ? 3200 : 1800, at)
      filter.frequency.exponentialRampToValueAtTime(whoosh ? 1850 : 180, at + length)
      level.gain.setValueAtTime(0, at)
      level.gain.linearRampToValueAtTime(whoosh ? 0.28 : 1.35, at + (whoosh ? 0.085 : 0.006))
      level.gain.exponentialRampToValueAtTime(0.001, at + length)
      source.connect(filter).connect(level).connect(this.master)
      source.start(at)
      source.stop(at + length)
      if (!whoosh) {
        const body = a.createOscillator(),
          gain = a.createGain()
        body.frequency.setValueAtTime(event === 'block' ? 245 : 138, at)
        body.frequency.exponentialRampToValueAtTime(35, at + 0.135)
        gain.gain.setValueAtTime(event === 'slam' ? 1.6 : event === 'block' ? 0.33 : 1, at)
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.24)
        body.connect(gain).connect(this.master)
        body.start(at)
        body.stop(at + 0.25)
      }
      return
    }
    const tones = {
      start: [440, 880],
      impact: [93, 43],
      coin: [820, 1240],
      win: [440, 554, 660, 880],
      gate: [780],
      alert: [344, 300],
      door: [76],
      jump: [101],
      land: [71],
      horn: [349, 440],
      splash: [690, 354],
    }[event]
    const thud = event === 'impact' || event === 'door' || event === 'jump' || event === 'land'
    tones.forEach((f, i) => {
      const at = a.currentTime + (event === 'horn' ? 0 : 0.095) * i
      const o = a.createOscillator(),
        gain = a.createGain()
      o.type = event === 'horn' ? 'sawtooth' : thud ? 'triangle' : 'sine'
      o.frequency.setValueAtTime(f, at)
      if (thud) o.frequency.exponentialRampToValueAtTime(23, at + 0.12)
      gain.gain.setValueAtTime(event === 'jump' ? 0.42 : thud ? 0.94 : 0.26, at)
      if (event === 'horn') gain.gain.setValueAtTime(0.22, at + 0.23)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.39)
      o.connect(gain)
      gain.connect(this.master!)
      o.start(at)
      o.stop(at + 0.43)
    })
  }
  private footstep(soft: boolean, wet: boolean, strength: number, side: number) {
    const a = this.ctx!,
      t = a.currentTime
    const s = a.createBufferSource(),
      f = a.createBiquadFilter(),
      level = a.createGain(),
      pan = a.createStereoPanner()
    s.buffer = this.noise!
    s.playbackRate.value = 0.9 + Math.random() * 0.16
    const length = wet ? 0.35 : soft ? 0.145 : 0.091
    pan.pan.value = side * 0.22
    f.type = 'lowpass'
    f.frequency.setValueAtTime(wet ? 2300 : soft ? 1050 : 565, t)
    f.frequency.exponentialRampToValueAtTime(wet ? 330 : 100, t + length)
    level.gain.setValueAtTime(0.001, t)
    level.gain.exponentialRampToValueAtTime(strength, t + (wet ? 0.034 : 0.008))
    level.gain.exponentialRampToValueAtTime(0.001, t + length)
    s.connect(f).connect(level).connect(pan).connect(this.master!)
    s.start(t, Math.random())
    s.stop(t + length + 0.01)
  }
  tick(g: Game, paused: boolean) {
    if (!this.ctx || !this.master) return
    const now = this.ctx.currentTime
    if (this.radio && !paused && this.enabled) this.sequence()
    this.master.gain.setTargetAtTime(!paused && this.enabled ? 0.26 : 0, now, 0.03)
    const v = Math.abs(g.player.speed),
      sea = g.sea,
      b = sea.boat,
      base = sea.riding
        ? 62 + v * 2.72 + (b.boost ? 22 : 0) + Math.min(18, b.lift * 6)
        : 34 + (v % 13) * 3.35 + v * 0.81
    const p = g.player
    const swell = Math.sin(g.time * 1.27 + p.z * 0.045)
    const wave = Math.max(0, 1 - Math.abs(p.x - 43) / 53) * (0.17 + 0.07 * swell)
    const wake = sea.riding ? Math.min(0.6, b.splash * 0.5 + v * 0.012) * (b.lift > 0.8 ? 0.24 : 1) : 0
    this.foam!.frequency.setTargetAtTime(650 + swell * 200 + wake * 4700, now, 0.12)
    this.surf!.gain.setTargetAtTime(wave + wake, now, 0.08)
    const hero = g.fight.hero,
      step = Math.floor(hero.phase / Math.PI)
    if (
      !paused &&
      this.enabled &&
      !g.driving &&
      this.step !== step &&
      this.step >= 0 &&
      hero.air === undefined
    ) {
      const power = sea.swimming ? v / 5 : Math.hypot(hero.stride, hero.strafe)
      if (power > 0.2) this.footstep(p.x > 15, sea.swimming, 0.29 + power * 0.33, step % 2 ? 1 : -1)
    }
    this.step = step
    this.engine.forEach((o, i) => o.frequency.setTargetAtTime(base * [1, 0.505, 1.985, 2.98][i], now, 0.065))
    this.motor!.gain.setTargetAtTime(g.driving ? 0.085 + v * 0.002 : 0, now, 0.1)
    this.hiss!.gain.setTargetAtTime(
      v * 0.002 + (g.boosting || (sea.riding && b.boost) ? 0.22 : 0) + Math.abs(g.slip) * 0.72,
      now,
      0.085
    )
    this.siren!.frequency.setTargetAtTime(680 + 165 * Math.sin(g.time * 5), now, 0.02)
    this.police!.gain.setTargetAtTime(g.level ? 0.048 : 0, now, 0.18)
  }
}
