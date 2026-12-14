import * as THREE from 'three'
import { clamp } from '../config.ts'
import type { CameraMode, CameraRigHandle } from '../contracts.ts'
import type { TankState } from '../types.ts'
import { computeCameraPose } from './cameraMath.ts'

function smoothNoise(t: number): number {
  return (
    Math.sin(t) * 0.55 +
    Math.sin(t * 2.31 + 1.7) * 0.3 +
    Math.sin(t * 4.73 + 3.1) * 0.15
  )
}

export function createCameraRig(camera: THREE.PerspectiveCamera, aspect: number): CameraRigHandle {
  let trauma = 0
  let disposed = false
  const lookTarget = new THREE.Vector3()

  camera.aspect = aspect
  camera.up.set(0, 1, 0)
  if (!Number.isFinite(camera.fov) || camera.fov <= 0) camera.fov = 58
  camera.updateProjectionMatrix()

  function applyShake(time: number, dt: number): void {
    if (trauma <= 0) return
    const step = clamp(dt, 0, 0.1)
    trauma *= Math.exp(-2.5 * step)
    if (trauma < 0.0005) {
      trauma = 0
      return
    }
    const s = trauma * trauma
    const amp = s
    camera.position.x += smoothNoise(time * 37.1 + 1.7) * 0.26 * amp
    camera.position.y += smoothNoise(time * 41.3 + 5.3) * 0.2 * amp
    camera.position.z += smoothNoise(time * 33.7 + 9.1) * 0.26 * amp
    camera.rotateX(smoothNoise(time * 43.3 + 2.2) * 0.018 * amp)
    camera.rotateY(smoothNoise(time * 39.9 + 7.7) * 0.018 * amp)
    camera.rotateZ(smoothNoise(time * 31.1 + 4.4) * 0.014 * amp)
  }

  return {
    camera,
    update(
      dt: number,
      time: number,
      target: TankState | null,
      mode: CameraMode,
      aimYaw: number,
      aimPitch: number,
      zoom: number,
      hangarOrbit: number,
    ) {
      if (disposed) return
      const pose = computeCameraPose(
        mode,
        time,
        target ? { x: target.x, y: target.y, z: target.z } : null,
        aimYaw,
        aimPitch,
        zoom,
        hangarOrbit,
      )
      camera.position.set(pose.px, pose.py, pose.pz)
      camera.up.set(0, 1, 0)
      lookTarget.set(pose.lx, pose.ly, pose.lz)
      camera.lookAt(lookTarget)
      if (camera.fov !== pose.fov) camera.fov = pose.fov
      applyShake(time, dt)
      camera.updateProjectionMatrix()
    },
    addShake(amount: number) {
      if (!Number.isFinite(amount) || amount <= 0) return
      trauma = clamp(trauma + amount, 0, 1)
    },
    setAspect(aspect: number) {
      if (!Number.isFinite(aspect) || aspect <= 0) return
      camera.aspect = aspect
      camera.updateProjectionMatrix()
    },
    dispose() {
      disposed = true
      trauma = 0
    },
  }
}
