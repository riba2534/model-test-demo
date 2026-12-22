/** 音频线程入口：人声、持续声与末级总线。主线程卡顿时声音不断 */
import { Ambience, LAYERS, type Layer } from './ambience.ts'
import { Choir, type ChoirEvent } from './choir.ts'
import { Master } from './master.ts'

declare const sampleRate: number, currentTime: number
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor() }
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void

export type SynthMessage = { type: 'levels'; levels: Partial<Record<Layer, number>> } | { type: 'ping' } | ChoirEvent

/** 五路立体声输出：人声近、持续声近、远声发送、配乐近、配乐发送 */
class Synth extends AudioWorkletProcessor {
  private readonly choir = new Choir(sampleRate)
  private readonly ambience = new Ambience(sampleRate)
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<SynthMessage>) => {
      if (data.type === 'levels') { for (const k of LAYERS) if (data.levels[k] !== undefined) this.ambience.target[k] = data.levels[k] }
      else if (data.type === 'ping') this.port.postMessage('pong')
      else this.choir.add(data)
    }
  }
  process(_in: Float32Array[][], out: Float32Array[][]): boolean {
    const [voice, bed, far, music, hall] = out, n = voice[0].length
    this.choir.process([voice[0], voice[1], far[0], far[1], music[0], music[1], hall[0], hall[1]], n, currentTime)
    this.ambience.process([bed[0], bed[1], far[0], far[1]], n)
    return true
  }
}

class Output extends AudioWorkletProcessor {
  private readonly master = new Master(sampleRate)
  private readonly silent = new Float32Array(128)
  process(input: Float32Array[][], out: Float32Array[][]): boolean {
    const [l = this.silent, r = l] = input[0]
    this.master.process(l, r, out[0][0], out[0][1])
    return true
  }
}

registerProcessor('qin-synth', Synth)
registerProcessor('qin-output', Output)
