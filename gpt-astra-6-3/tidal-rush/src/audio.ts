import { prefs } from './data'
import type { Driver } from './types'

// Synthesized motor, filtered road noise and an original step-sequenced score.
// The audio context is created on the first gesture and remains silent outside a race.
class AudioBus {
  private ac?: AudioContext
  private out!: GainNode
  private motor!: GainNode
  private engine: OscillatorNode[] = []
  private wind!: GainNode
  private road!: BiquadFilterNode
  private next = 0
  private beat = 0
  private boosting = false
  private collision = false
  unlock() {
    if (!window.AudioContext) return
    if (!this.ac) {
      const a = (this.ac = new AudioContext())
      this.out = a.createGain()
      this.out.connect(a.destination)
      this.motor = a.createGain()
      this.motor.gain.value = 0
      const low = a.createBiquadFilter()
      low.frequency.value = 500
      low.Q.value = 1.4
      this.motor.connect(low).connect(this.out)
      for (const type of ['sawtooth', 'triangle', 'sine'] as const) {
        const o = a.createOscillator()
        o.type = type
        o.connect(this.motor)
        o.start()
        this.engine.push(o)
      }
      const buffer = a.createBuffer(1, a.sampleRate * 2, a.sampleRate)
      const channel = buffer.getChannelData(0)
      for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1
      const noise = a.createBufferSource()
      noise.buffer = buffer
      noise.loop = true
      this.wind = a.createGain()
      this.wind.gain.value = 0
      this.road = a.createBiquadFilter()
      this.road.type = 'bandpass'
      noise.connect(this.road).connect(this.wind).connect(this.out)
      noise.start()
    }
    if (this.ac.state === 'suspended') void this.ac.resume()
    this.volume()
  }
  volume() {
    if (this.ac) this.out.gain.setTargetAtTime(prefs.muted ? 0 : 0.65, this.ac.currentTime, 0.01)
  }
  tone(hz: number, duration = 0.095, volume = 0.09, kind: OscillatorType = 'sine', offset = 0, end = hz) {
    const a = this.ac
    if (!a || prefs.muted) return
    const osc = a.createOscillator(),
      gain = a.createGain()
    const t = a.currentTime + offset
    osc.type = kind
    osc.frequency.setValueAtTime(hz, t)
    osc.frequency.exponentialRampToValueAtTime(end, t + duration)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.007)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain).connect(this.out)
    osc.start(t)
    osc.stop(t + duration + 0.01)
  }
  stop() {
    if (!this.ac) return
    this.motor.gain.setTargetAtTime(0, this.ac.currentTime, 0.035)
    this.wind.gain.setTargetAtTime(0, this.ac.currentTime, 0.02)
    this.boosting = this.collision = false
    this.next = this.beat = 0
  }
  update(d: Driver, hit: number, gas: boolean) {
    const a = this.ac
    if (!a) return
    const now = a.currentTime,
      speed = d.speed,
      slip = Math.abs(d.drift)
    const gear = Math.min(5, Math.floor(speed / 13))
    const rpm = 40 + speed * 1.72 + (speed - gear * 13) * 4.1 + d.boost * 28
    this.engine.forEach((osc, i) => osc.frequency.setTargetAtTime(rpm * [1, 0.502, 2.02][i], now, 0.06))
    this.motor.gain.setTargetAtTime(0.023 + (gas ? 0.027 : 0) + speed * 0.0006, now, 0.04)
    this.road.frequency.setTargetAtTime(440 + speed * 4 + slip * 1800, now, 0.06)
    this.road.Q.value = slip * 5 + 1.3
    this.wind.gain.setTargetAtTime(0.0014 * speed + 0.26 * slip + hit * 0.31 + d.boost * 0.1, now, 0.04)
    if (d.boost > 0.42 && !this.boosting) this.tone(180, 0.52, 0.16, 'triangle', 0, 1150)
    this.boosting = d.boost > 0.42
    if (hit > 0.14 && !this.collision) this.tone(108, 0.24, 0.16, 'sawtooth', 0, 21)
    this.collision = hit > 0.14
    if (!prefs.music || prefs.muted) return
    const period = 60 / 138 / 2
    if (this.next < now) this.next = now
    while (this.next < now + 0.095) {
      const t = this.next - now,
        beat = this.beat % 32
      const root = [110, 87.31, 130.81, 98][Math.floor(beat / 8)]
      const note = [2, 3, 4, 6, 4, 3, 4, 3, 2, 3, 5, 6, 4, 3, 5, 6][beat % 16]
      if (beat % 2 === 0) this.tone(142, 0.19, 0.29, 'sine', t, 36)
      if (beat % 4 === 2) this.tone(172, 0.11, 0.065, 'triangle', t, 85)
      if (beat % 2 === 1) this.tone(root, 0.21, 0.2, 'triangle', t)
      this.tone(root * note, 0.23, beat % 4 === 0 ? 0.075 : 0.045, 'triangle', t)
      if (beat % 8 === 0) this.tone(root * 1.5, 0.83, 0.065, 'sine', t)
      this.next += period
      this.beat++
    }
  }
  finish() {
    this.stop()
    ;[392, 523, 659, 784, 1047].forEach((n, i) => this.tone(n, 0.54, 0.16, 'triangle', 0.105 * i))
  }
}
export const audio = new AudioBus()
