import type { CameraMode } from '../contracts.ts'
import { groundHeightAt } from '../world/heightfield.ts'

export interface ViewTarget {
  x: number
  y: number
  z: number
}

export interface CameraPose {
  px: number
  py: number
  pz: number
  lx: number
  ly: number
  lz: number
  fov: number
}

export interface AimVector {
  x: number
  y: number
  z: number
}

/** Look direction for (aimYaw, aimPitch); positive pitch looks up. Unit length. */
export function aimDirection(yaw: number, pitch: number): AimVector {
  const cp = Math.cos(pitch)
  return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp }
}

export function cameraFov(mode: CameraMode, zoom: number): number {
  if (mode === 'third') return 58
  if (mode === 'sniper') {
    const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
    return 38 / z
  }
  if (mode === 'dead') return 55
  return 40
}

/**
 * Camera placement for all four rig modes (contract 7.3).
 * The look point is computed as position + aim direction for third/sniper so the camera
 * orientation is exactly the (aimYaw, aimPitch) direction.
 */
export function computeCameraPose(
  mode: CameraMode,
  time: number,
  target: ViewTarget | null,
  aimYaw: number,
  aimPitch: number,
  zoom: number,
  hangarOrbit: number,
): CameraPose {
  if (mode === 'hangar') {
    const r = 8.6
    const h = 2.1 + Math.sin(time * 0.2) * 0.12
    const px = Math.sin(hangarOrbit) * r
    const pz = Math.cos(hangarOrbit) * r
    return { px, py: h, pz, lx: 0, ly: 1.45, lz: 0, fov: 40 }
  }

  const tx = target ? target.x : 0
  const ty = target ? target.y : 0
  const tz = target ? target.z : 0
  const dir = aimDirection(aimYaw, aimPitch)

  if (mode === 'third') {
    const pivotY = ty + 2.2
    const px = tx - dir.x * 10.5
    let py = pivotY - dir.y * 10.5
    const pz = tz - dir.z * 10.5
    const minY = groundHeightAt(px, pz) + 0.8
    if (py < minY) py = minY
    return { px, py, pz, lx: px + dir.x, ly: py + dir.y, lz: pz + dir.z, fov: 58 }
  }

  if (mode === 'sniper') {
    const px = tx + dir.x * 0.9
    const py = ty + 2.35 + dir.y * 0.9
    const pz = tz + dir.z * 0.9
    return { px, py, pz, lx: px + dir.x, ly: py + dir.y, lz: pz + dir.z, fov: cameraFov('sniper', zoom) }
  }

  // dead: orbit around the observed tank (or origin)
  const px = tx + Math.sin(aimYaw) * 11
  const py = ty + 4.6
  const pz = tz + Math.cos(aimYaw) * 11
  return { px, py, pz, lx: tx, ly: ty + 1.2, lz: tz, fov: 55 }
}
