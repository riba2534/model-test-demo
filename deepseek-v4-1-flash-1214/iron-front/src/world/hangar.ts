import type * as THREE from 'three'
import type { Quality } from '../config.ts'
import type { WorldHandle } from '../contracts.ts'

export function buildHangar(_scene: THREE.Scene, _quality: Quality): WorldHandle {
  return {
    update() {},
    setQuality() {},
    dispose() {},
  }
}
