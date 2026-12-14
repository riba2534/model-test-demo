import { clamp } from '../config.ts'
import type { Vec3 } from '../types.ts'

export interface SpatialAudio {
  distance: number
  /** linear distance attenuation 0..1 */
  gain: number
  /** stereo pan -1 (left) .. +1 (right), relative to listener yaw */
  pan: number
  /** low-pass cutoff in Hz used to muffle distant sounds */
  lowpass: number
}

/**
 * Distance attenuation, stereo pan and low-pass cutoff for a world-space sound source.
 * Listener right vector matches the game convention: right = (-cos yaw, 0, sin yaw).
 */
export function computeSpatial(listenerPos: Vec3, listenerYaw: number, x: number, y: number, z: number): SpatialAudio {
  const dx = x - listenerPos.x
  const dy = y - listenerPos.y
  const dz = z - listenerPos.z
  const distance = Math.hypot(dx, dy, dz)
  const gain = clamp(1 / (1 + Math.pow(distance / 35, 1.6)), 0, 1)
  const hLen = Math.hypot(dx, dz)
  let pan = 0
  if (hLen > 0.001) {
    const rx = -Math.cos(listenerYaw)
    const rz = Math.sin(listenerYaw)
    const dot = (dx * rx + dz * rz) / hLen
    pan = clamp(dot * Math.min(1, hLen / 3), -1, 1)
  }
  const lowpass = clamp(16000 / (1 + distance / 60), 700, 16000)
  return { distance, gain, pan, lowpass }
}

/** Player engine fundamental frequency in Hz (38..95 Hz), rising with speed. */
export function engineFrequency(speed: number, maxSpeedMps: number): number {
  const ratio = clamp(Math.abs(speed) / Math.max(0.1, maxSpeedMps), 0, 1)
  return 38 + 57 * ratio
}

/** MIDI note number to frequency in Hz. */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}
