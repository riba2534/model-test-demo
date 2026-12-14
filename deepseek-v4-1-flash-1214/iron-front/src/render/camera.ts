import type * as THREE from 'three'
import type { CameraRigHandle } from '../contracts.ts'

export function createCameraRig(camera: THREE.PerspectiveCamera, _aspect: number): CameraRigHandle {
  return {
    camera,
    update() {},
    addShake() {},
    setAspect(aspect: number) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    },
    dispose() {},
  }
}
