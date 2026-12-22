import type { Layer } from './ambience.ts'
import { recipes, type Clip } from './bank.ts'
import { clamp } from './dsp.ts'
import { Engine } from './engine.ts'
import { chant } from './phonetics.ts'
import type { MusicState, Sound } from './types.ts'

/** 在后台线程算出音色库；没有 Worker 时改在主线程分段计算 */
function renderBank(onClip: (name: string, clip: Clip) => void): Promise<void> {
  const local = async (): Promise<void> => {
    for (const { name, make } of recipes()) { onClip(name, make()); await new Promise(r => setTimeout(r)) }
  }
  return new Promise(resolve => {
    try {
      const w = new Worker(new URL('./bank.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = ({ data }: MessageEvent<{ name: string; clip: Clip } | null>) => {
        if (data) onClip(data.name, data.clip); else { w.terminate(); resolve() }
      }
      w.onerror = () => { w.terminate(); void local().then(resolve) }
    } catch { void local().then(resolve) }
  })
}

/**
 * 声音总入口。
 *
 * chorus 的 size 取 0–1（0 为一人，1 为全军），大于 1 时按人数取对数折算；
 * distance 取 0–1（0 在塔下，1 在阵列尽头），大于 1 时按米折算。
 * rumble 在 0.3 以下为远处震颤，0.3 起夹有地裂，0.7 起有巨石坠落（塔崩）。
 * chorus 返回从开口到余音落定的秒数，不含 delay 与混响。
 */
export function createSound(): Sound {
  const levels: Record<Layer, number> = { wind: 0, flags: 0, hoof: 0, fire: 0, rumble: 0, crowd: 0 }
  const clips = new Map<string, Clip>()
  let ctx: AudioContext | null = null, engine: Engine | null = null, starting: Promise<void> | null = null
  let state: MusicState = 'silent', master = 1, music = 0.8, paused = false

  const bank = renderBank((name, clip) => { if (engine) engine.load(name, clip); else clips.set(name, clip) })

  const open = async (): Promise<void> => {
    try { ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'balanced' }) } catch { ctx = new AudioContext() }
    // 自动播放策略要求 resume 发生在手势的同步调用栈里
    const running = ctx.resume(), created = await Engine.create(ctx)
    created.setVolume(0, music, 0.001)
    for (const [name, clip] of clips) created.load(name, clip)
    clips.clear()
    engine = created
    await bank
    created.setMusic(state); created.levels(levels); created.setVolume(master, music, 0.25)
    if (paused) void ctx.suspend(); else await running
  }

  const level = (k: Layer) => (amount: number): void => { levels[k] = clamp(Number.isFinite(amount) ? amount : 0) }
  /** 挂起时不安排单发声，以免恢复后一齐涌出 */
  const live = (): Engine | null => (engine && ctx?.state === 'running' ? engine : null)

  return {
    start() {
      starting ??= open().catch(e => { void ctx?.close(); ctx = engine = starting = null; console.warn('声音未能启动', e) })
      if (ctx?.state === 'suspended' && !paused) void ctx.resume()
      return starting
    },
    suspend() {
      paused = true
      if (!ctx || !engine) return
      const c = ctx
      engine.setVolume(0, music, 0.015)
      setTimeout(() => { if (paused) void c.suspend() }, 80)
    },
    resume() {
      paused = false
      if (!ctx || !engine) return
      void ctx.resume(); engine.setVolume(master, music, 0.05)
    },
    setVolume(m, mu) { master = clamp(m); music = clamp(mu); if (!paused) engine?.setVolume(master, music) },
    update() { const e = live(); if (e) { e.levels(levels); e.advance() } },
    music(s) { state = s; engine?.setMusic(s) },
    wind: level('wind'), flags: level('flags'), hoof: level('hoof'), fire: level('fire'), rumble: level('rumble'), crowd: level('crowd'),
    drum(strength, delay) { live()?.drum(strength, delay) },
    beat(phase, strength) { live()?.beat(phase, strength) },
    bell(degree, strength, delay) { live()?.bell(degree, strength, delay) },
    horn(kind) { live()?.horn(kind) },
    chorus(syllables, options = {}) {
      const { size = 1, distance = 0, delay = 0 } = options
      const n = size > 1 ? clamp(Math.log10(size) / 6) : clamp(size), d = distance > 1 ? 1 - Math.exp(-distance / 900) : clamp(distance)
      live()?.chorus(syllables, n, d, delay)
      return chant(syllables).duration
    },
    cheer(strength) { live()?.cheer(strength) },
    sword() { live()?.sword() },
    flag(pan) { live()?.flag(pan) },
    scroll() { live()?.scroll() },
    ui(kind) { live()?.ui(kind) },
  }
}
