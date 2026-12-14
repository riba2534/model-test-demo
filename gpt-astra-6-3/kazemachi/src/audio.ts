import { compose } from './score.ts'
export class Music {
  context?: AudioContext
  playing = false
  private pcm?: Float32Array<ArrayBuffer>
  constructor() {
    const worker = new Worker(new URL('./score.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => {
      this.pcm = e.data
      worker.terminate()
    }
  }
  toggle() {
    if (!this.context) {
      const ctx = (this.context = new AudioContext())
      const pcm = this.pcm ?? compose(),
        buf = ctx.createBuffer(1, pcm.length, 24000)
      buf.copyToChannel(pcm, 0)
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      src.connect(ctx.destination)
      src.start()
    }
    this.playing = !this.playing
    if (this.playing) void this.context.resume()
    else void this.context.suspend()
    return this.playing
  }
  chime() {
    const ctx = this.context
    if (!ctx || !this.playing) return
    for (const [i, hz] of [587, 740, 880, 1174].entries()) {
      const o = ctx.createOscillator(),
        g = ctx.createGain(),
        t = ctx.currentTime + i * 0.085
      o.frequency.value = hz
      g.gain.setValueAtTime(0.092, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.53)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.55)
    }
  }
}
