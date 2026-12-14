import type { AudioSystem } from '../contracts.ts'

export function createAudio(): AudioSystem {
  return {
    unlock() {},
    isReady() {
      return false
    },
    setVolumes() {},
    setPaused() {},
    setScene() {},
    update() {},
    onEvent() {},
    onUiClick() {},
    dispose() {},
  }
}
