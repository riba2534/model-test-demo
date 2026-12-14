import * as THREE from 'three'
import type { Quality } from '../config.ts'
import type { RendererHandle } from '../contracts.ts'

export function createRenderer(canvas: HTMLCanvasElement, _quality: Quality): RendererHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  return {
    canvas,
    render(scene: THREE.Scene, camera: THREE.Camera) {
      renderer.render(scene, camera)
    },
    setSize(width: number, height: number, pixelRatio: number) {
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(width, height, false)
    },
    setQuality() {},
    dispose() {
      renderer.dispose()
    },
  }
}
