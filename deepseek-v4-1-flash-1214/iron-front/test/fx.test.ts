import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import type { TankState } from '../src/types.ts'
import { aimDirection, cameraFov, computeCameraPose } from '../src/render/cameraMath.ts'
import { createCameraRig } from '../src/render/camera.ts'
import { effectivePixelRatio } from '../src/render/pixelRatio.ts'
import { computeSpatial, engineFrequency } from '../src/audio/audioMath.ts'
import { createAudio } from '../src/audio/sound.ts'
import { groundHeightAt } from '../src/world/heightfield.ts'

const near = (a: number, b: number, eps = 1e-6): void => {
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ~= ${b}`)
}

test('aim direction matches contract formula and is unit length', () => {
  const yaw = 0.73
  const pitch = -0.21
  const d = aimDirection(yaw, pitch)
  near(d.x, Math.sin(yaw) * Math.cos(pitch))
  near(d.y, Math.sin(pitch))
  near(d.z, Math.cos(yaw) * Math.cos(pitch))
  near(Math.hypot(d.x, d.y, d.z), 1)
  const up = aimDirection(0, Math.PI / 2)
  near(up.y, 1)
})

test('sniper zoom maps to contract fovs', () => {
  assert.equal(cameraFov('third', 1), 58)
  assert.equal(cameraFov('dead', 1), 55)
  assert.equal(cameraFov('hangar', 1), 40)
  for (const [zoom, fov] of [
    [1, 38],
    [2, 19],
    [4, 9.5],
    [8, 4.75],
  ] as const) {
    near(cameraFov('sniper', zoom), fov)
  }
})

test('third person pose orbits pivot and clamps to terrain', () => {
  const target = { x: 10, y: 5, z: -20 }
  const yaw = 1.1
  const pitch = 0.2
  const pose = computeCameraPose('third', 0, target, yaw, pitch, 1, 0)
  const dir = aimDirection(yaw, pitch)
  const rawPy = target.y + 2.2 - dir.y * 10.5
  near(pose.px, target.x - dir.x * 10.5)
  near(pose.py, Math.max(rawPy, groundHeightAt(pose.px, pose.pz) + 0.8))
  near(pose.pz, target.z - dir.z * 10.5)
  near(pose.lx, pose.px + dir.x)
  near(pose.ly, pose.py + dir.y)
  near(pose.lz, pose.pz + dir.z)
  assert.equal(pose.fov, 58)

  // high upward pitch pushes the camera underground; it must clamp to ground + 0.8
  const lowTarget = { x: 0, y: 2, z: 0 }
  const clamped = computeCameraPose('third', 0, lowTarget, 0, 1.0, 1, 0)
  const minY = groundHeightAt(clamped.px, clamped.pz) + 0.8
  assert.ok(lowTarget.y + 2.2 - Math.sin(1.0) * 10.5 < minY)
  assert.ok(Math.abs(clamped.py - minY) < 1e-6)
})

test('sniper, dead and hangar poses follow contract geometry', () => {
  const target = { x: -4, y: 2, z: 7 }
  const yaw = -0.8
  const pitch = 0.05
  const dir = aimDirection(yaw, pitch)
  const sn = computeCameraPose('sniper', 0, target, yaw, pitch, 4, 0)
  near(sn.px, target.x + dir.x * 0.9)
  near(sn.py, target.y + 2.35 + dir.y * 0.9)
  near(sn.pz, target.z + dir.z * 0.9)
  near(sn.lx, sn.px + dir.x)
  near(sn.ly, sn.py + dir.y)
  near(sn.lz, sn.pz + dir.z)
  near(sn.fov, 9.5)

  const dead = computeCameraPose('dead', 0, target, yaw, pitch, 1, 0)
  near(dead.px, target.x + Math.sin(yaw) * 11)
  near(dead.py, target.y + 4.6)
  near(dead.pz, target.z + Math.cos(yaw) * 11)
  near(dead.lx, target.x)
  near(dead.ly, target.y + 1.2)
  near(dead.lz, target.z)
  assert.equal(dead.fov, 55)

  const deadNull = computeCameraPose('dead', 0, null, 0, 0, 1, 0)
  near(deadNull.px, 0)
  near(deadNull.py, 4.6)
  near(deadNull.pz, 11)

  const time = 5
  const orbit = 1.3
  const hg = computeCameraPose('hangar', time, null, 0, 0, 1, orbit)
  near(hg.px, Math.sin(orbit) * 8.6)
  near(hg.pz, Math.cos(orbit) * 8.6)
  near(hg.py, 2.1 + Math.sin(time * 0.2) * 0.12)
  near(hg.lx, 0)
  near(hg.ly, 1.45)
  near(hg.lz, 0)
  assert.equal(hg.fov, 40)
})

test('camera rig orientation strictly matches aim direction', () => {
  const cam = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 2000)
  const rig = createCameraRig(cam, 4 / 3)
  near(cam.aspect, 4 / 3)
  rig.setAspect(2)
  near(cam.aspect, 2)

  const target = { x: 3, y: 1.5, z: -6 } as unknown as TankState
  const yaw = 0.42
  const pitch = 0.11
  rig.update(0.016, 1.2, target, 'third', yaw, pitch, 1, 0)
  assert.equal(cam.fov, 58)
  const dir = aimDirection(yaw, pitch)
  const worldDir = new THREE.Vector3()
  cam.getWorldDirection(worldDir)
  near(worldDir.x, dir.x, 1e-5)
  near(worldDir.y, dir.y, 1e-5)
  near(worldDir.z, dir.z, 1e-5)

  rig.update(0.016, 1.3, target, 'sniper', yaw, pitch, 8, 0)
  near(cam.fov, 4.75)
  near(cam.projectionMatrix.elements[5], 1 / Math.tan((4.75 * Math.PI) / 360), 1e-4)
  cam.getWorldDirection(worldDir)
  near(worldDir.x, dir.x, 1e-5)
  near(worldDir.y, dir.y, 1e-5)
  near(worldDir.z, dir.z, 1e-5)

  rig.update(0.016, 2.0, null, 'hangar', 0, 0, 1, 0.5)
  assert.equal(cam.fov, 40)
  rig.addShake(0.5)
  rig.update(0.016, 2.1, null, 'hangar', 0, 0, 1, 0.5)
  rig.dispose()
})

test('pixel ratio table follows quality contract', () => {
  assert.equal(effectivePixelRatio(0, 2), 0.7)
  assert.equal(effectivePixelRatio(1, 2), 1)
  assert.equal(effectivePixelRatio(2, 2), 1.5)
  assert.equal(effectivePixelRatio(2, 1), 1)
  assert.equal(effectivePixelRatio(3, 3), 2)
  assert.equal(effectivePixelRatio(3, 1), 1)
})

test('spatial audio: attenuation, lowpass and stereo pan', () => {
  const listener = { x: 0, y: 0, z: 0 }
  const nearSrc = computeSpatial(listener, 0, 0, 0, 5)
  const farSrc = computeSpatial(listener, 0, 0, 0, 200)
  assert.equal(computeSpatial(listener, 0, 0, 0, 0).gain, 1)
  assert.ok(nearSrc.gain > 0.9 && nearSrc.gain < 1)
  assert.ok(farSrc.gain < nearSrc.gain && farSrc.gain >= 0)
  assert.ok(farSrc.lowpass < nearSrc.lowpass)
  assert.ok(farSrc.lowpass >= 700)
  assert.ok(nearSrc.lowpass <= 16000)

  // yaw = 0 faces +z; right vector is (-cos 0, 0, sin 0) = (-1, 0, 0)
  const right = computeSpatial(listener, 0, -10, 0, 0)
  const left = computeSpatial(listener, 0, 10, 0, 0)
  const front = computeSpatial(listener, 0, 0, 0, 10)
  assert.ok(right.pan > 0.9)
  assert.ok(left.pan < -0.9)
  near(front.pan, 0, 1e-6)
  // rotating the listener 180 degrees swaps left and right
  const rightTurned = computeSpatial(listener, Math.PI, -10, 0, 0)
  assert.ok(rightTurned.pan < -0.9)
})

test('engine frequency spans the 38-95 Hz band', () => {
  near(engineFrequency(0, 13), 38)
  near(engineFrequency(13, 13), 95)
  near(engineFrequency(-13, 13), 95)
  near(engineFrequency(100, 13), 95)
  const mid = engineFrequency(6.5, 13)
  assert.ok(mid > 38 && mid < 95)
})

test('audio system is safe to use before unlock (no AudioContext / window)', () => {
  const audio = createAudio()
  assert.equal(audio.isReady(), false)
  audio.unlock()
  assert.equal(audio.isReady(), false)
  audio.setVolumes(0.5, 0.4, 0.6)
  audio.setPaused(true)
  audio.setScene('garage')
  audio.setScene('battle')
  audio.update(0.016, 1, null, { x: 0, y: 0, z: 0 }, 0)
  audio.onEvent({ type: 'battleStart' }, { x: 0, y: 0, z: 0 })
  audio.onEvent(
    {
      type: 'shot',
      tankId: 1,
      team: 'ally',
      isPlayer: true,
      name: '指挥官',
      x: 0,
      y: 2,
      z: 0,
      dx: 0,
      dy: 0,
      dz: 1,
      shell: 'AP',
      caliber: 85,
    },
    { x: 0, y: 0, z: 0 },
  )
  audio.onEvent({ type: 'capture', team: 'enemy', progress: 0.4, disputed: false }, { x: 0, y: 0, z: 0 })
  audio.onEvent({ type: 'battleEnd', result: 'victory', reason: 'elimination' }, { x: 0, y: 0, z: 0 })
  audio.onUiClick()
  audio.dispose()
  assert.equal(audio.isReady(), false)
})
