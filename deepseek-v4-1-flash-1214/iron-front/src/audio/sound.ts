import { clamp } from '../config.ts'
import type { AudioScene, AudioSystem } from '../contracts.ts'
import type { BattleEvent, BattleResultKind, TankState, Vec3 } from '../types.ts'
import { computeSpatial, engineFrequency, midiToHz } from './audioMath.ts'

interface Graph {
  ctx: AudioContext
  master: GainNode
  musicBus: GainNode
  sfxBus: GainNode
  engineBus: GainNode
  ambientBus: GainNode
  musicScene: GainNode
  noise: AudioBuffer
  engSaw: OscillatorNode
  engSquare: OscillatorNode
  engSub: OscillatorNode
  engFilter: BiquadFilterNode
  engNoiseGain: GainNode
  engineLevel: GainNode
  servoOsc: OscillatorNode
  servoFilter: BiquadFilterNode
  servoGain: GainNode
  windFilter: BiquadFilterNode
  windGain: GainNode
  droneFilter: BiquadFilterNode
  droneGain: GainNode
  echoSend: GainNode
}

interface ToneOptions {
  type?: OscillatorType
  freq: number
  freqEnd?: number
  duration: number
  gain: number
  attack?: number
  when?: number
  detune?: number
  pan?: number
  dest: AudioNode
}

interface NoiseOptions {
  duration: number
  gain: number
  attack?: number
  when?: number
  filter?: BiquadFilterType
  freq: number
  freqEnd?: number
  q?: number
  pan?: number
  dest: AudioNode
}

const GARAGE_BEAT = 1.05
const GARAGE_CHORDS: number[][] = [
  [38, 50, 53, 57], // Dm
  [34, 46, 50, 53], // Bb
  [43, 50, 55, 58], // Gm
  [45, 52, 57, 60], // Am
]

export function createAudio(): AudioSystem {
  let G: Graph | null = null
  let currentScene: AudioScene = 'none'
  let sceneActive = false
  let paused = false
  let masterVol = 0.8
  let musicVol = 0.55
  let sfxVol = 0.85

  const lastCamPos: Vec3 = { x: 0, y: 0, z: 0 }
  let listenerYaw = 0
  let playerId: number | null = null

  let lastTurretValid = false
  let lastTurretYaw = 0
  let lastGunPitch = 0
  let trackAcc = 0
  let contAcc = 0
  let lowHpTimer = 0.4

  let nextGarageTime = 0
  let garageBeat = 0
  let garageChord = 0
  let nextBattleAmbTime = 0
  let lastBattleResult: BattleResultKind | null = null
  let lastFanfareAt = -100

  let captureAllyProgress = 0
  let captureAllyDisputed = false
  let captureEnemyProgress = 0
  let captureEnemyDisputed = false
  let captureNextSoundAt = 0

  const timers = new Set<number>()

  const arnd = (): number => Math.random()
  const arr = (a: number, b: number): number => a + (b - a) * Math.random()

  function later(fn: () => void, ms: number): void {
    if (typeof window === 'undefined') return
    const id = window.setTimeout(() => {
      timers.delete(id)
      fn()
    }, Math.max(0, ms))
    timers.add(id)
  }

  function smoothParam(param: AudioParam, value: number, tc: number): void {
    if (!G) return
    const t = G.ctx.currentTime
    param.cancelScheduledValues(t)
    param.setTargetAtTime(value, t, tc)
  }

  function applyVolumes(): void {
    if (!G) return
    smoothParam(G.master.gain, masterVol, 0.05)
    smoothParam(G.musicBus.gain, musicVol, 0.05)
    smoothParam(G.sfxBus.gain, sfxVol, 0.05)
    smoothParam(G.engineBus.gain, sfxVol * 0.75, 0.05)
    smoothParam(G.ambientBus.gain, sfxVol * 0.6, 0.05)
  }

  function makeNoise(c: AudioContext): AudioBuffer {
    const len = Math.floor(c.sampleRate * 2)
    const buf = c.createBuffer(1, len, c.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.7
    return buf
  }

  function buildGraph(c: AudioContext): Graph {
    const master = c.createGain()
    master.gain.value = masterVol
    const comp = c.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 22
    comp.ratio.value = 8
    comp.attack.value = 0.004
    comp.release.value = 0.25
    master.connect(comp)
    comp.connect(c.destination)

    const makeBus = (v: number): GainNode => {
      const g = c.createGain()
      g.gain.value = v
      g.connect(master)
      return g
    }
    const musicBus = makeBus(musicVol)
    const sfxBus = makeBus(sfxVol)
    const engineBus = makeBus(sfxVol * 0.75)
    const ambientBus = makeBus(sfxVol * 0.6)
    const musicScene = c.createGain()
    musicScene.gain.value = 1
    musicScene.connect(musicBus)

    const noise = makeNoise(c)

    // ---- engine loop (persistent, level driven in update) ----
    const engSaw = c.createOscillator()
    engSaw.type = 'sawtooth'
    engSaw.frequency.value = 42
    const engSquare = c.createOscillator()
    engSquare.type = 'square'
    engSquare.frequency.value = 21
    const engSub = c.createOscillator()
    engSub.type = 'sine'
    engSub.frequency.value = 21

    const engFilter = c.createBiquadFilter()
    engFilter.type = 'lowpass'
    engFilter.frequency.value = 240
    engFilter.Q.value = 0.6

    const gSaw = c.createGain()
    gSaw.gain.value = 0.34
    const gSquare = c.createGain()
    gSquare.gain.value = 0.17
    const gSub = c.createGain()
    gSub.gain.value = 0.34
    engSaw.connect(gSaw).connect(engFilter)
    engSquare.connect(gSquare).connect(engFilter)
    engSub.connect(gSub).connect(engFilter)

    const engNoiseSrc = c.createBufferSource()
    engNoiseSrc.buffer = noise
    engNoiseSrc.loop = true
    const engNoiseFilter = c.createBiquadFilter()
    engNoiseFilter.type = 'bandpass'
    engNoiseFilter.frequency.value = 370
    engNoiseFilter.Q.value = 0.8
    const engNoiseGain = c.createGain()
    engNoiseGain.gain.value = 0.09
    engNoiseSrc.connect(engNoiseFilter).connect(engNoiseGain).connect(engFilter)

    const engineLevel = c.createGain()
    engineLevel.gain.value = 0
    engFilter.connect(engineLevel).connect(engineBus)

    engSaw.start()
    engSquare.start()
    engSub.start()
    engNoiseSrc.start()

    // ---- turret servo whine ----
    const servoOsc = c.createOscillator()
    servoOsc.type = 'sawtooth'
    servoOsc.frequency.value = 140
    const servoFilter = c.createBiquadFilter()
    servoFilter.type = 'bandpass'
    servoFilter.frequency.value = 330
    servoFilter.Q.value = 2.2
    const servoGain = c.createGain()
    servoGain.gain.value = 0
    servoOsc.connect(servoFilter).connect(servoGain).connect(engineBus)
    servoOsc.start()

    // ---- battle wind ----
    const windSrc = c.createBufferSource()
    windSrc.buffer = noise
    windSrc.loop = true
    const windFilter = c.createBiquadFilter()
    windFilter.type = 'lowpass'
    windFilter.frequency.value = 420
    windFilter.Q.value = 0.5
    const windGain = c.createGain()
    windGain.gain.value = 0
    windSrc.connect(windFilter).connect(windGain).connect(ambientBus)
    windSrc.start()

    // ---- garage drone ----
    const droneFilter = c.createBiquadFilter()
    droneFilter.type = 'lowpass'
    droneFilter.frequency.value = 155
    droneFilter.Q.value = 0.7
    const droneGain = c.createGain()
    droneGain.gain.value = 0
    droneFilter.connect(droneGain).connect(ambientBus)
    const d1 = c.createOscillator()
    d1.type = 'sine'
    d1.frequency.value = 46
    const d1g = c.createGain()
    d1g.gain.value = 0.5
    d1.connect(d1g).connect(droneFilter)
    d1.start()
    const d2 = c.createOscillator()
    d2.type = 'triangle'
    d2.frequency.value = 69.3
    const d2g = c.createGain()
    d2g.gain.value = 0.32
    d2.connect(d2g).connect(droneFilter)
    d2.start()

    // ---- music echo send ----
    const echoSend = c.createGain()
    echoSend.gain.value = 1
    const echoDelay = c.createDelay(1.0)
    echoDelay.delayTime.value = 0.42
    const echoFeedback = c.createGain()
    echoFeedback.gain.value = 0.32
    const echoFilter = c.createBiquadFilter()
    echoFilter.type = 'lowpass'
    echoFilter.frequency.value = 1500
    const echoWet = c.createGain()
    echoWet.gain.value = 0.26
    echoSend.connect(echoDelay)
    echoDelay.connect(echoFeedback)
    echoFeedback.connect(echoDelay)
    echoDelay.connect(echoFilter)
    echoFilter.connect(echoWet)
    echoWet.connect(musicBus)

    return {
      ctx: c,
      master,
      musicBus,
      sfxBus,
      engineBus,
      ambientBus,
      musicScene,
      noise,
      engSaw,
      engSquare,
      engSub,
      engFilter,
      engNoiseGain,
      engineLevel,
      servoOsc,
      servoFilter,
      servoGain,
      windFilter,
      windGain,
      droneFilter,
      droneGain,
      echoSend,
    }
  }

  /* ---------------- low-level synth helpers ---------------- */

  function playTone(o: ToneOptions): void {
    const g = G
    if (!g) return
    const c = g.ctx
    if (c.state !== 'running') return
    const t0 = c.currentTime + (o.when ?? 0)
    const osc = c.createOscillator()
    osc.type = o.type ?? 'sine'
    const f0 = Math.max(10, o.freq)
    osc.frequency.setValueAtTime(f0, t0)
    if (o.freqEnd !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.freqEnd), t0 + o.duration)
    if (o.detune) osc.detune.value = o.detune
    const gain = c.createGain()
    const peak = Math.max(0.0002, o.gain)
    const attack = Math.min(o.attack ?? 0.003, o.duration * 0.5)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.linearRampToValueAtTime(peak, t0 + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.duration)
    osc.connect(gain)
    let tail: AudioNode = gain
    if (o.pan !== undefined && Math.abs(o.pan) > 0.02) {
      const p = c.createStereoPanner()
      p.pan.value = clamp(o.pan, -1, 1)
      gain.connect(p)
      tail = p
    }
    tail.connect(o.dest)
    osc.start(t0)
    osc.stop(t0 + o.duration + 0.05)
  }

  function playNoise(o: NoiseOptions): void {
    const g = G
    if (!g) return
    const c = g.ctx
    if (c.state !== 'running') return
    const t0 = c.currentTime + (o.when ?? 0)
    const src = c.createBufferSource()
    src.buffer = g.noise
    src.loop = true
    const filter = c.createBiquadFilter()
    filter.type = o.filter ?? 'lowpass'
    filter.frequency.setValueAtTime(Math.max(20, o.freq), t0)
    if (o.freqEnd !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + o.duration)
    filter.Q.value = o.q ?? 0.8
    const gain = c.createGain()
    const peak = Math.max(0.0002, o.gain)
    const attack = Math.min(o.attack ?? 0.004, o.duration * 0.5)
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.linearRampToValueAtTime(peak, t0 + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + o.duration)
    src.connect(filter)
    filter.connect(gain)
    let tail: AudioNode = gain
    if (o.pan !== undefined && Math.abs(o.pan) > 0.02) {
      const p = c.createStereoPanner()
      p.pan.value = clamp(o.pan, -1, 1)
      gain.connect(p)
      tail = p
    }
    tail.connect(o.dest)
    src.start(t0, Math.random() * 1.2)
    src.stop(t0 + o.duration + 0.05)
  }

  interface SpatialBus {
    node: GainNode
    done: (life: number) => void
  }

  function spatialChain(x: number, y: number, z: number, baseGain: number, minGain = 0): SpatialBus | null {
    const g = G
    if (!g) return null
    const c = g.ctx
    const sp = computeSpatial(lastCamPos, listenerYaw, x, y, z)
    const gainVal = baseGain * Math.max(sp.gain, minGain)
    if (gainVal < 0.004) return null
    const out = c.createGain()
    out.gain.value = gainVal
    const nodes: AudioNode[] = [out]
    let tail: AudioNode = out
    if (sp.lowpass < 14000) {
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = sp.lowpass
      lp.Q.value = 0.5
      tail.connect(lp)
      tail = lp
      nodes.push(lp)
    }
    if (Math.abs(sp.pan) > 0.02) {
      const p = c.createStereoPanner()
      p.pan.value = sp.pan
      tail.connect(p)
      tail = p
      nodes.push(p)
    }
    tail.connect(g.sfxBus)
    return {
      node: out,
      done(life: number) {
        later(() => {
          for (const n of nodes) {
            try {
              n.disconnect()
            } catch {
              /* already disconnected */
            }
          }
        }, Math.max(0.3, life) * 1000 + 350)
      },
    }
  }

  /* ---------------- combat sounds ---------------- */

  function synthShot(dest: AudioNode, level: number, caliber: number, isPlayer: boolean): void {
    const cs = 100 / clamp(caliber, 60, 130)
    const jit = arr(0.94, 1.06)
    playTone({ type: 'sine', freq: 92 * cs * jit, freqEnd: 30 * cs, duration: 0.46, gain: 0.92 * level, attack: 0.004, dest })
    playNoise({ duration: 0.55, gain: 0.82 * level, attack: 0.002, filter: 'lowpass', freq: 1700 * cs, freqEnd: 230, q: 0.7, dest })
    playNoise({ duration: 0.07, gain: 0.4 * level, attack: 0.001, filter: 'highpass', freq: 2200, q: 0.6, dest })
    playNoise({ duration: 0.22, gain: 0.45 * level, attack: 0.002, filter: 'bandpass', freq: 600 * cs, q: 0.8, dest })
    playNoise({ duration: 0.05, gain: 0.16 * level, attack: 0.002, filter: 'bandpass', freq: 1900, q: 2.5, when: 0.3, dest })
    playTone({ type: 'square', freq: 150, freqEnd: 110, duration: 0.06, gain: 0.06 * level, when: 0.31, dest })
    const echoGain = (isPlayer ? 0.27 : 0.21) * level
    playNoise({ duration: 0.65, gain: echoGain, attack: 0.012, filter: 'lowpass', freq: 700, freqEnd: 180, q: 0.6, when: 0.3, dest })
    playNoise({ duration: 0.8, gain: echoGain * 0.45, attack: 0.02, filter: 'lowpass', freq: 450, freqEnd: 120, q: 0.5, when: 0.62, dest })
    if (isPlayer) {
      playTone({ type: 'sine', freq: 60 * cs, freqEnd: 28 * cs, duration: 0.5, gain: 0.34, when: 0.32, dest })
    }
  }

  function playShot(ev: Extract<BattleEvent, { type: 'shot' }>): void {
    if (!G) return
    if (ev.isPlayer) {
      synthShot(G.sfxBus, 0.92, ev.caliber, true)
      return
    }
    const chain = spatialChain(ev.x, ev.y, ev.z, 0.62)
    if (!chain) return
    synthShot(chain.node, 1, ev.caliber, false)
    chain.done(2.1)
  }

  function playImpact(ev: Extract<BattleEvent, { type: 'projectileHit' }>): void {
    const chain = spatialChain(ev.x, ev.y, ev.z, 0.55)
    if (!chain) return
    const dest = chain.node
    const cs = clamp(ev.caliber / 100, 0.6, 1.4)
    if (ev.kind === 'water') {
      playNoise({ duration: 0.8, gain: 0.5 * cs, attack: 0.012, filter: 'bandpass', freq: 1300, freqEnd: 700, q: 0.6, dest })
      playTone({ type: 'sine', freq: 190, freqEnd: 70, duration: 0.22, gain: 0.22 * cs, dest })
      playNoise({ duration: 0.7, gain: 0.28 * cs, attack: 0.01, filter: 'lowpass', freq: 600, dest })
      chain.done(1.2)
    } else if (ev.kind === 'obstacle') {
      playNoise({ duration: 0.16, gain: 0.52 * cs, filter: 'bandpass', freq: 1500, q: 1.6, dest })
      playTone({ type: 'square', freq: 420, freqEnd: 260, duration: 0.12, gain: 0.12 * cs, dest })
      playNoise({ duration: 0.26, gain: 0.3 * cs, filter: 'lowpass', freq: 500, freqEnd: 150, dest })
      chain.done(0.7)
    } else {
      playTone({ type: 'sine', freq: 78, freqEnd: 36, duration: 0.28, gain: 0.45 * cs, dest })
      playNoise({ duration: 0.34, gain: 0.55 * cs, filter: 'lowpass', freq: 700, freqEnd: 170, dest })
      playNoise({ duration: 0.14, gain: 0.14 * cs, when: 0.04, filter: 'highpass', freq: 1700, dest })
      chain.done(0.8)
    }
  }

  function playExplosionSynth(dest: AudioNode, level: number, scale: number): void {
    playTone({ type: 'sine', freq: 85 * scale, freqEnd: 26 * scale, duration: 0.8, gain: 0.85 * level, attack: 0.004, dest })
    playNoise({ duration: 0.9, gain: 0.78 * level, attack: 0.004, filter: 'lowpass', freq: 1800 * scale, freqEnd: 180, q: 0.7, dest })
    playNoise({ duration: 0.35, gain: 0.35 * level, attack: 0.003, filter: 'bandpass', freq: 320, q: 0.8, dest })
    playNoise({ duration: 0.35, gain: 0.18 * level, when: 0.12, filter: 'highpass', freq: 1900, dest })
  }

  function playArmor(ev: Extract<BattleEvent, { type: 'armor' }>): void {
    if (!G) return
    const chain = spatialChain(ev.x, ev.y, ev.z, 0.72, ev.targetIsPlayer ? 0.45 : 0)
    const dest = chain?.node ?? (ev.targetIsPlayer ? G.sfxBus : null)
    if (dest && chain) {
      if (ev.outcome === 'penetrated') {
        playNoise({ duration: 0.12, gain: 0.75, attack: 0.001, filter: 'bandpass', freq: 2200, q: 1.2, dest })
        playTone({ type: 'sine', freq: 112, freqEnd: 44, duration: 0.3, gain: 0.62, dest })
        playTone({ type: 'triangle', freq: 620, duration: 0.26, gain: 0.11, dest })
        playTone({ type: 'triangle', freq: 940, duration: 0.34, gain: 0.09, when: 0.008, dest })
        playTone({ type: 'triangle', freq: 1470, duration: 0.4, gain: 0.07, when: 0.015, dest })
        playNoise({ duration: 0.28, gain: 0.2, when: 0.02, filter: 'bandpass', freq: 3000, q: 2.2, dest })
        if (ev.shell === 'HE') playExplosionSynth(dest, 0.85, 1)
        chain.done(1.9)
      } else if (ev.outcome === 'nonPenetrated') {
        playNoise({ duration: 0.2, gain: 0.62, attack: 0.002, filter: 'bandpass', freq: 900, q: 1.5, dest })
        playTone({ type: 'sine', freq: 150, freqEnd: 68, duration: 0.25, gain: 0.5, dest })
        playTone({ type: 'triangle', freq: 520, duration: 0.2, gain: 0.09, when: 0.006, dest })
        chain.done(0.9)
      } else if (ev.outcome === 'ricochet') {
        playTone({ type: 'sine', freq: 2300, freqEnd: 1500, duration: 0.13, gain: 0.24, attack: 0.002, dest })
        playTone({ type: 'sine', freq: 1500, freqEnd: 900, duration: 0.3, gain: 0.18, when: 0.11, dest })
        playNoise({ duration: 0.09, gain: 0.26, filter: 'bandpass', freq: 3500, q: 3, dest })
        chain.done(1.0)
      } else if (ev.outcome === 'tracked') {
        playNoise({ duration: 0.13, gain: 0.62, filter: 'bandpass', freq: 650, q: 2, dest })
        playTone({ type: 'triangle', freq: 320, duration: 0.16, gain: 0.12, dest })
        playTone({ type: 'triangle', freq: 470, duration: 0.14, gain: 0.1, when: 0.02, dest })
        playTone({ type: 'sine', freq: 120, freqEnd: 60, duration: 0.2, gain: 0.35, dest })
        chain.done(0.8)
      } else {
        playExplosionSynth(dest, 0.9, 1)
        chain.done(1.9)
      }
    }
    if (ev.targetIsPlayer && G.ctx.state === 'running') {
      const direct = G.sfxBus
      playTone({ type: 'sine', freq: 72, freqEnd: 30, duration: 0.36, gain: 0.5, dest: direct })
      playNoise({ duration: 0.3, gain: 0.35, filter: 'lowpass', freq: 520, freqEnd: 120, dest: direct })
      playNoise({ duration: 0.1, gain: 0.2, when: 0.02, filter: 'bandpass', freq: 2600, q: 2, dest: direct })
    }
  }

  function playDestroyed(ev: Extract<BattleEvent, { type: 'tankDestroyed' }>): void {
    const chain = spatialChain(ev.x, ev.y + 1, ev.z, 0.95, ev.isPlayer ? 0.55 : 0)
    if (!chain) return
    const dest = chain.node
    playTone({ type: 'sine', freq: 88, freqEnd: 22, duration: 1.15, gain: 0.95, attack: 0.005, dest })
    playNoise({ duration: 1.25, gain: 0.85, attack: 0.005, filter: 'lowpass', freq: 2400, freqEnd: 150, q: 0.7, dest })
    playNoise({ duration: 0.5, gain: 0.55, filter: 'bandpass', freq: 380, q: 0.8, dest })
    playNoise({ duration: 0.4, gain: 0.24, when: 0.13, filter: 'bandpass', freq: 1700, q: 1, dest })
    playNoise({ duration: 1.1, gain: 0.07, attack: 0.05, when: 0.25, filter: 'highpass', freq: 2600, dest })
    // secondary detonations
    playTone({ type: 'sine', freq: 70, freqEnd: 25, duration: 0.6, gain: 0.4, when: 0.18, dest })
    playNoise({ duration: 0.6, gain: 0.4, when: 0.18, filter: 'lowpass', freq: 900, freqEnd: 150, dest })
    playNoise({ duration: 0.5, gain: 0.25, when: 0.42, filter: 'lowpass', freq: 600, freqEnd: 120, dest })
    if (ev.byPlayer) playTone({ type: 'triangle', freq: 880, freqEnd: 1320, duration: 0.18, gain: 0.05, when: 0.5, dest })
    chain.done(3.2)
  }

  function playModuleAlarm(): void {
    if (!G) return
    playTone({ type: 'square', freq: 640, duration: 0.08, gain: 0.09, dest: G.sfxBus })
    playTone({ type: 'square', freq: 840, duration: 0.1, gain: 0.09, when: 0.1, dest: G.sfxBus })
  }

  function playSpot(ev: Extract<BattleEvent, { type: 'spot' }>): void {
    if (!G) return
    if (ev.team === 'ally' && ev.spotted) {
      playTone({ type: 'sine', freq: 920, freqEnd: 1180, duration: 0.14, gain: 0.05, dest: G.sfxBus })
      playTone({ type: 'sine', freq: 1320, duration: 0.1, gain: 0.035, when: 0.09, dest: G.sfxBus })
    } else if (ev.team === 'enemy' && ev.spotted && ev.tankId === playerId) {
      playTone({ type: 'square', freq: 520, duration: 0.07, gain: 0.09, dest: G.sfxBus })
      playTone({ type: 'square', freq: 520, duration: 0.07, gain: 0.09, when: 0.1, dest: G.sfxBus })
    }
  }

  function playCaptureAlarm(urgent: boolean): void {
    if (!G) return
    if (urgent) {
      playTone({ type: 'square', freq: 760, duration: 0.12, gain: 0.11, dest: G.sfxBus })
      playTone({ type: 'square', freq: 560, duration: 0.15, gain: 0.11, when: 0.13, dest: G.sfxBus })
    } else {
      playTone({ type: 'sine', freq: 900, duration: 0.1, gain: 0.05, dest: G.sfxBus })
    }
  }

  function tryCaptureAlarm(): void {
    if (!G || G.ctx.state !== 'running') return
    const now = G.ctx.currentTime
    if (now < captureNextSoundAt) return
    if (captureEnemyProgress > 0.02 && !captureEnemyDisputed) {
      captureNextSoundAt = now + 1.15
      playCaptureAlarm(true)
    } else if (captureAllyProgress > 0.02 && !captureAllyDisputed) {
      captureNextSoundAt = now + 1.5
      playCaptureAlarm(false)
    }
  }

  function playLowHpAlarm(): void {
    if (!G) return
    playTone({ type: 'square', freq: 700, duration: 0.09, gain: 0.11, dest: G.sfxBus })
    playTone({ type: 'square', freq: 520, duration: 0.12, gain: 0.11, when: 0.1, dest: G.sfxBus })
  }

  function playBattleStart(): void {
    if (!G) return
    playTone({ type: 'sawtooth', freq: 146.8, duration: 0.32, gain: 0.12, attack: 0.03, dest: G.musicScene })
    playTone({ type: 'sawtooth', freq: 220, duration: 0.42, gain: 0.12, attack: 0.03, when: 0.28, dest: G.musicScene })
  }

  /* ---------------- music & ambience ---------------- */

  function resetMusicSceneNode(): void {
    if (!G) return
    const c = G.ctx
    const old = G.musicScene
    const t = c.currentTime
    old.gain.cancelScheduledValues(t)
    old.gain.setTargetAtTime(0, t, 0.1)
    later(() => {
      try {
        old.disconnect()
      } catch {
        /* ignore */
      }
    }, 900)
    const fresh = c.createGain()
    fresh.gain.value = 1
    fresh.connect(G.musicBus)
    G.musicScene = fresh
  }

  function playPadChord(chord: number[], t0: number, dur: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(1, t0 + 1.6)
    env.gain.setValueAtTime(1, t0 + Math.max(1.7, dur - 0.4))
    env.gain.linearRampToValueAtTime(0.0001, t0 + dur + 2.2)
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 520
    filter.Q.value = 0.6
    filter.connect(env)
    env.connect(g.musicScene)
    for (let ni = 0; ni < chord.length; ni++) {
      const f = midiToHz(chord[ni])
      for (let d = 0; d < 2; d++) {
        const osc = c.createOscillator()
        osc.type = d === 0 ? 'sawtooth' : 'triangle'
        osc.frequency.value = f
        osc.detune.value = d === 0 ? -4 : 5
        const ng = c.createGain()
        ng.gain.value = d === 0 ? 0.042 : 0.06
        osc.connect(ng)
        ng.connect(filter)
        osc.start(t0)
        osc.stop(t0 + dur + 2.4)
      }
    }
    later(() => {
      try {
        env.disconnect()
        filter.disconnect()
      } catch {
        /* ignore */
      }
    }, (dur + 3) * 1000)
  }

  function playBrassStab(chord: number[], t0: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const notes = [chord[1], chord[2], chord[3]]
    for (let i = 0; i < notes.length; i++) {
      const f = midiToHz(notes[i] + 12)
      const osc = c.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = f
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(950, t0)
      lp.frequency.exponentialRampToValueAtTime(420, t0 + 1.4)
      lp.Q.value = 0.7
      const env = c.createGain()
      env.gain.setValueAtTime(0.0001, t0)
      env.gain.linearRampToValueAtTime(0.034, t0 + 0.06)
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5)
      osc.connect(lp)
      lp.connect(env)
      env.connect(g.musicScene)
      env.connect(g.echoSend)
      osc.start(t0)
      osc.stop(t0 + 1.6)
    }
  }

  function playThumpAt(t0: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(72, t0)
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 0.38)
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(0.15, t0 + 0.016)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42)
    osc.connect(env)
    env.connect(g.musicScene)
    osc.start(t0)
    osc.stop(t0 + 0.45)
  }

  function playMetalHit(t0: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const src = c.createBufferSource()
    src.buffer = g.noise
    src.loop = true
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = arr(1300, 2600)
    bp.Q.value = 9
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t0)
    env.gain.linearRampToValueAtTime(0.045, t0 + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2)
    src.connect(bp)
    bp.connect(env)
    env.connect(g.musicScene)
    env.connect(g.echoSend)
    src.start(t0, Math.random() * 1.5)
    src.stop(t0 + 0.24)
  }

  function playSnareRoll(t0: number): void {
    const g = G
    if (!g) return
    for (let k = 0; k < 8; k++) {
      const w = k * 0.065
      const lvl = 0.028 + (k / 7) * 0.03
      playNoise({ duration: 0.055, gain: lvl, attack: 0.002, filter: 'bandpass', freq: 1900, q: 1.2, when: t0 - g.ctx.currentTime + w, dest: g.musicScene })
    }
  }

  function playBirdChirp(t0: number, pan: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const count = 2 + Math.floor(arnd() * 3)
    let cursor = t0
    for (let i = 0; i < count; i++) {
      const dur = arr(0.06, 0.11)
      const f0 = arr(2500, 3400)
      const f1 = arr(3300, 4200)
      const osc = c.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(f0, cursor)
      osc.frequency.exponentialRampToValueAtTime(f1, cursor + dur * 0.45)
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.05, cursor + dur)
      const env = c.createGain()
      env.gain.setValueAtTime(0.0001, cursor)
      env.gain.linearRampToValueAtTime(0.02, cursor + Math.min(0.012, dur * 0.4))
      env.gain.exponentialRampToValueAtTime(0.0001, cursor + dur)
      const p = c.createStereoPanner()
      p.pan.value = clamp(pan, -1, 1)
      osc.connect(env)
      env.connect(p)
      p.connect(g.ambientBus)
      osc.start(cursor)
      osc.stop(cursor + dur + 0.03)
      cursor += dur + arr(0.03, 0.07)
    }
  }

  function playDistantArtillery(t0: number, pan: number): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const p = c.createStereoPanner()
    p.pan.value = clamp(pan, -1, 1)
    p.connect(g.ambientBus)
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(64, t0)
    osc.frequency.exponentialRampToValueAtTime(30, t0 + 0.8)
    const eg = c.createGain()
    eg.gain.setValueAtTime(0.0001, t0)
    eg.gain.linearRampToValueAtTime(0.07, t0 + 0.02)
    eg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9)
    osc.connect(eg)
    eg.connect(p)
    osc.start(t0)
    osc.stop(t0 + 0.95)
    playNoise({ duration: 1.0, gain: 0.05, attack: 0.03, filter: 'lowpass', freq: 210, freqEnd: 70, when: t0 - c.currentTime, pan, dest: g.ambientBus })
    playNoise({ duration: 0.9, gain: 0.022, attack: 0.05, filter: 'lowpass', freq: 150, freqEnd: 60, when: t0 - c.currentTime + 0.75, pan, dest: g.ambientBus })
  }

  function playFanfare(result: BattleResultKind): void {
    const g = G
    if (!g) return
    const c = g.ctx
    if (c.state !== 'running') return
    lastFanfareAt = c.currentTime
    const t0 = c.currentTime + 0.05
    const seq: [number, number, number][] =
      result === 'victory'
        ? [[62, 0, 0.44], [66, 0.38, 0.44], [69, 0.76, 0.44], [74, 1.14, 1.3]]
        : result === 'defeat'
          ? [[57, 0, 0.65], [53, 0.58, 0.65], [52, 1.16, 0.65], [50, 1.74, 1.6]]
          : [[62, 0, 0.6], [65, 0.55, 0.6], [62, 1.1, 1.2]]
    const level = result === 'defeat' ? 0.85 : 1
    for (const [midi, off, dur] of seq) {
      const t = t0 + off
      const f = midiToHz(midi)
      const env = c.createGain()
      env.gain.setValueAtTime(0.0001, t)
      env.gain.linearRampToValueAtTime(0.07 * level, t + 0.035)
      env.gain.setValueAtTime(0.06 * level, t + dur * 0.75)
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25)
      const lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.setValueAtTime(1250, t)
      lp.frequency.exponentialRampToValueAtTime(620, t + dur + 0.25)
      lp.Q.value = 0.6
      lp.connect(env)
      env.connect(g.musicScene)
      env.connect(g.echoSend)
      for (let d = 0; d < 2; d++) {
        const osc = c.createOscillator()
        osc.type = d === 0 ? 'sawtooth' : 'triangle'
        osc.frequency.value = f
        osc.detune.value = d === 0 ? -6 : 400
        osc.connect(lp)
        osc.start(t)
        osc.stop(t + dur + 0.32)
      }
    }
    if (result === 'victory') {
      playThumpAt(t0)
      playThumpAt(t0 + 1.14)
    }
  }

  function scheduleMusic(): void {
    const g = G
    if (!g) return
    const c = g.ctx
    const now = c.currentTime
    if (currentScene === 'garage') {
      if (nextGarageTime < now - 0.3) nextGarageTime = now + 0.05
      let guard = 0
      while (nextGarageTime < now + 0.3 && guard++ < 8) {
        const t = nextGarageTime
        const beat = garageBeat % 8
        if (beat === 0) {
          const chord = GARAGE_CHORDS[garageChord % GARAGE_CHORDS.length]
          playPadChord(chord, t, GARAGE_BEAT * 8)
          playBrassStab(chord, t + 0.05)
          if (garageChord % 4 === 3) playSnareRoll(t + GARAGE_BEAT * 5.5)
          garageChord++
        }
        if (beat % 2 === 0) playThumpAt(t)
        if (beat % 3 === 1 && arnd() < 0.55) playMetalHit(t + arr(0, 0.3))
        nextGarageTime += GARAGE_BEAT
        garageBeat++
      }
    } else if (currentScene === 'battle' && !paused) {
      if (nextBattleAmbTime < now - 0.3) nextBattleAmbTime = now + 0.2
      let guard = 0
      while (nextBattleAmbTime < now + 0.3 && guard++ < 6) {
        const roll = arnd()
        if (roll < 0.42) playBirdChirp(nextBattleAmbTime, arr(-0.8, 0.8))
        else if (roll < 0.54) playDistantArtillery(nextBattleAmbTime, arr(-0.7, 0.7))
        nextBattleAmbTime += arr(1.2, 2.8)
      }
    }
  }

  function startSceneInternal(): void {
    const g = G
    if (!g) return
    resetMusicSceneNode()
    const c = g.ctx
    if (c.state === 'running') {
      const now = c.currentTime
      g.windGain.gain.setTargetAtTime(currentScene === 'battle' ? (paused ? 0.02 : 0.11) : 0, now, 0.2)
      g.droneGain.gain.setTargetAtTime(currentScene === 'garage' ? 0.075 : 0, now, 0.25)
      if (currentScene !== 'battle') {
        g.engineLevel.gain.setTargetAtTime(0, now, 0.08)
        g.servoGain.gain.setTargetAtTime(0, now, 0.08)
      }
    }
    if (currentScene === 'garage') {
      nextGarageTime = c.currentTime + 0.1
      garageBeat = 0
      garageChord = 0
    } else if (currentScene === 'battle') {
      nextBattleAmbTime = c.currentTime + arr(0.4, 1.1)
      lastTurretValid = false
    } else if (currentScene === 'results') {
      if (c.currentTime - lastFanfareAt > 4) playFanfare(lastBattleResult ?? 'victory')
    }
  }

  /* ---------------- public API ---------------- */

  function wrapPi(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2
    while (a < -Math.PI) a += Math.PI * 2
    return a
  }

  return {
    unlock() {
      if (G) {
        if (G.ctx.state === 'suspended') void G.ctx.resume().catch(() => {})
        return
      }
      if (typeof window === 'undefined') return
      const w = window as Window & { webkitAudioContext?: typeof AudioContext }
      const Ctor: typeof AudioContext | undefined = typeof AudioContext !== 'undefined' ? AudioContext : w.webkitAudioContext
      if (!Ctor) return
      let c: AudioContext
      try {
        c = new Ctor({ latencyHint: 'interactive' })
      } catch {
        try {
          c = new Ctor()
        } catch {
          return
        }
      }
      G = buildGraph(c)
      applyVolumes()
      sceneActive = true
      startSceneInternal()
      if (c.state === 'suspended') void c.resume().catch(() => {})
    },
    isReady() {
      return !!G && G.ctx.state === 'running'
    },
    setVolumes(master: number, music: number, sfx: number) {
      masterVol = clamp(master, 0, 1)
      musicVol = clamp(music, 0, 1)
      sfxVol = clamp(sfx, 0, 1)
      applyVolumes()
    },
    setPaused(p: boolean) {
      paused = p
      if (!G || G.ctx.state !== 'running') return
      const now = G.ctx.currentTime
      if (paused) {
        G.engineLevel.gain.setTargetAtTime(0, now, 0.08)
        G.servoGain.gain.setTargetAtTime(0, now, 0.08)
        if (currentScene === 'battle') G.windGain.gain.setTargetAtTime(0.02, now, 0.2)
      }
    },
    setScene(scene: AudioScene) {
      if (scene === currentScene && sceneActive) return
      currentScene = scene
      sceneActive = true
      if (!G) return
      startSceneInternal()
    },
    update(dt: number, time: number, player: TankState | null, cameraPos: Vec3, listenerYawIn: number) {
      lastCamPos.x = cameraPos.x
      lastCamPos.y = cameraPos.y
      lastCamPos.z = cameraPos.z
      listenerYaw = listenerYawIn
      if (player && player.isPlayer) playerId = player.id
      const g = G
      if (!g) return
      const c = g.ctx
      const running = c.state === 'running'
      const battle = currentScene === 'battle'
      const active = battle && !paused && running && player !== null && player.alive

      let engLevel = 0
      let engFreq = 38
      let noiseLvl = 0.08
      let damaged = false
      if (active && player) {
        const maxMs = player.spec.mobility.maxSpeed / 3.6
        const ratio = clamp(Math.abs(player.speed) / Math.max(0.1, maxMs), 0, 1)
        engFreq = engineFrequency(player.speed, maxMs)
        const hpFrac = player.hp / Math.max(1, player.maxHp)
        damaged = player.modules.engine || hpFrac < 0.35
        engLevel = 0.11 + ratio * 0.18 + (damaged ? 0.03 : 0)
        noiseLvl = 0.09 + ratio * 0.06 + (damaged ? 0.3 : 0)
      }

      let turretRate = 0
      if (player) {
        if (!lastTurretValid) {
          lastTurretYaw = player.turretYaw
          lastGunPitch = player.gunPitch
          lastTurretValid = true
        } else {
          const dy = wrapPi(player.turretYaw - lastTurretYaw)
          const dp = player.gunPitch - lastGunPitch
          if (dt > 0.0005) {
            const r = Math.hypot(dy, dp) / dt
            if (r < 25) turretRate = r
          }
          lastTurretYaw = player.turretYaw
          lastGunPitch = player.gunPitch
        }
      }
      const servoGain = active ? clamp(turretRate * 0.025, 0, 0.075) : 0
      const servoFreq = 120 + clamp(turretRate * 14, 0, 230)
      const windTarget = battle ? (paused ? 0.02 : running ? 0.11 : 0) : 0
      const droneTarget = currentScene === 'garage' ? 0.075 : 0

      contAcc += dt
      if (contAcc >= 0.045) {
        contAcc = 0
        if (running) {
          smoothParam(g.engineLevel.gain, engLevel, 0.05)
          smoothParam(g.engSaw.frequency, engFreq, 0.06)
          smoothParam(g.engSquare.frequency, engFreq * 0.5, 0.06)
          smoothParam(g.engSub.frequency, engFreq * 0.5, 0.06)
          smoothParam(g.engFilter.frequency, 190 + engFreq * 1.9 + (damaged ? 90 : 0), 0.08)
          smoothParam(g.engNoiseGain.gain, noiseLvl, 0.08)
          smoothParam(g.servoOsc.frequency, servoFreq, 0.05)
          smoothParam(g.servoGain.gain, servoGain, 0.06)
          smoothParam(g.windGain.gain, windTarget, 0.25)
          const now = c.currentTime
          g.windFilter.frequency.cancelScheduledValues(now)
          g.windFilter.frequency.setTargetAtTime(420 + Math.sin(time * 0.37) * 160 + Math.sin(time * 0.13) * 90, now, 0.4)
          smoothParam(g.droneGain.gain, droneTarget, 0.3)
          smoothParam(g.droneFilter.frequency, 150 + Math.sin(time * 0.21) * 25, 0.5)
        }
      }

      if (active && player) {
        const speedAbs = Math.abs(player.speed)
        if (speedAbs > 0.5) {
          trackAcc += speedAbs * dt
          let clicks = 0
          while (trackAcc >= 0.9 && clicks < 3) {
            trackAcc -= 0.9
            clicks++
            const lvl = 0.035 + clamp(speedAbs / 12, 0, 1) * 0.045
            playNoise({ duration: 0.035, gain: lvl, filter: 'bandpass', freq: 1900 + arr(-250, 250), q: 1.8, dest: g.sfxBus })
            playTone({ type: 'triangle', freq: 170 + arr(-20, 20), duration: 0.05, gain: lvl * 0.45, dest: g.sfxBus })
          }
          if (trackAcc > 2) trackAcc = 0
        } else {
          trackAcc = Math.min(trackAcc, 0.2)
        }
      } else {
        trackAcc = 0
      }

      const hpLow = active && player !== null && player.hp / Math.max(1, player.maxHp) < 0.25
      if (hpLow) {
        lowHpTimer -= dt
        if (lowHpTimer <= 0) {
          lowHpTimer = 1.7
          playLowHpAlarm()
        }
      } else {
        lowHpTimer = Math.min(lowHpTimer, 0.4)
      }

      if (active) tryCaptureAlarm()
      if (running && !paused && currentScene !== 'none') scheduleMusic()
    },
    onEvent(ev: BattleEvent, cameraPos: Vec3) {
      lastCamPos.x = cameraPos.x
      lastCamPos.y = cameraPos.y
      lastCamPos.z = cameraPos.z
      if (ev.type === 'capture') {
        if (ev.team === 'ally') {
          captureAllyProgress = ev.progress
          captureAllyDisputed = ev.disputed
        } else {
          captureEnemyProgress = ev.progress
          captureEnemyDisputed = ev.disputed
        }
      } else if (ev.type === 'battleEnd') {
        lastBattleResult = ev.result
      } else if (ev.type === 'battleStart') {
        captureAllyProgress = 0
        captureEnemyProgress = 0
        captureAllyDisputed = false
        captureEnemyDisputed = false
      }
      if (!G || G.ctx.state !== 'running') return
      switch (ev.type) {
        case 'shot':
          playShot(ev)
          break
        case 'projectileHit':
          playImpact(ev)
          break
        case 'armor':
          playArmor(ev)
          break
        case 'tankDestroyed':
          playDestroyed(ev)
          break
        case 'module':
          if (ev.tankId === playerId && ev.damaged) playModuleAlarm()
          break
        case 'spot':
          playSpot(ev)
          break
        case 'capture':
          tryCaptureAlarm()
          break
        case 'battleStart':
          playBattleStart()
          break
        case 'battleEnd':
          playFanfare(ev.result)
          break
      }
    },
    onUiClick() {
      if (!G || G.ctx.state !== 'running') return
      playNoise({ duration: 0.035, gain: 0.13, filter: 'bandpass', freq: 2600, q: 4, dest: G.sfxBus })
      playTone({ type: 'triangle', freq: 1100, freqEnd: 800, duration: 0.035, gain: 0.06, dest: G.sfxBus })
    },
    dispose() {
      for (const id of timers) window.clearTimeout(id)
      timers.clear()
      const g = G
      G = null
      sceneActive = false
      if (g) {
        try {
          if (g.ctx.state !== 'closed') void g.ctx.close().catch(() => {})
        } catch {
          /* ignore */
        }
      }
    },
  }
}
