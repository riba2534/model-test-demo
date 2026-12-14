import type * as THREE from 'three'
import type { Quality } from '../config.ts'
import type { EffectsSystem } from '../contracts.ts'

export function createEffects(_scene: THREE.Scene, _quality: Quality): EffectsSystem {
  return {
    update() {},
    syncProjectiles() {},
    onEvent() {},
    updateTank() {},
    setQuality() {},
    dispose() {},
  }
}
