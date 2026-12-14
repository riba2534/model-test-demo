import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { craft, gateRadius, gates, gridStart, moorings, ramps, waterY } from '../src/bay'
import { Game } from '../src/game'
import { makeSky } from '../src/scenery'
import { makeWater } from '../src/water'

function close(a: number, b: number, tolerance = 0.0002) {
  assert(Math.abs(a - b) < tolerance, `${a} differs from ${b}`)
}
function position(mesh: T.InstancedMesh, i: number) {
  const m = new T.Matrix4()
  mesh.getMatrixAt(i, m)
  return new T.Vector3().setFromMatrixPosition(m)
}

function setup() {
  const scene = new T.Scene(),
    g = new Game(),
    update = makeWater(scene)
  g.startOnFoot()
  Object.assign(g.walker, gridStart)
  Object.assign(g.sea.boat, craft(gridStart.x, gridStart.z))
  g.sea.riding = true
  const tick = (dt: number, dark = false) => {
    g.time += dt
    update(g, dark)
  }
  const foam = (scene.getObjectByName('Foam and ripples') as T.Mesh<T.InstancedBufferGeometry>).geometry
  const spray = scene.getObjectByName('Sea spray') as T.Points
  function count(kind: number) {
    const attr = foam.getAttribute('params')
    let n = 0
    for (let i = 0; i < foam.instanceCount; i++) if (attr.getZ(i) === kind) n++
    return n
  }
  return { scene, g, tick, foam, spray, count }
}

test('all hulls follow the shared mooring and swell data at day and night', () => {
  const scene = new T.Scene(),
    update = makeSky(scene),
    cam = new T.Object3D()
  const water = scene.getObjectByName('Rolling bay') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  assert(water)
  for (const t of [0.017, 1.9]) {
    cam.position.set(120, 2, 113)
    update(t, cam, t > 1)
    assert.equal(water.material.uniforms.night.value, +(t > 1))
    assert.equal(water.material.uniforms.t.value, t)
    const seen = new Set()
    for (const obj of scene.children)
      if (obj.name.startsWith('Sailboats')) {
        const mesh = obj as T.InstancedMesh
        mesh.geometry.computeBoundingBox()
        const box = mesh.geometry.boundingBox!
        assert(box.min.y < -0.5 && box.max.y > 12)
        assert(box.min.z >= -6 && box.max.z <= 6)
        assert(mesh.geometry.getAttribute('normal').array.every(Number.isFinite))
        for (let i = 0; i < mesh.count; i++) {
          const { x, y, z } = position(mesh, i)
          const index = moorings.findIndex((p) => p.x === x && p.z === z)
          assert(index >= 0)
          seen.add(index)
          close(y, waterY(x, z, t))
        }
      }
    assert.equal(seen.size, moorings.length)
  }
})

test('every ramp starts at the moving surface and rises 2.2 m over 11 m along local -Z', () => {
  const { scene, g, tick } = setup()
  for (const [i, r] of ramps.entries()) {
    Object.assign(g.walker, r)
    Object.assign(g.sea.boat, r)
    const mesh = scene.getObjectByName('Launch ramp ' + i) as T.Mesh
    for (const t of [1.2, 0.8]) {
      tick(t)
      const p = mesh.geometry.getAttribute('position')
      const corners = new Set<string>()
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j),
          y = p.getY(j),
          z = p.getZ(j)
        const local = new T.Vector3(x - r.x, y - waterY(x, z, g.time), z - r.z).applyAxisAngle(
          new T.Vector3(0, 1, 0),
          -r.yaw
        )
        if (
          Math.abs(Math.abs(local.x) - 6) < 0.0002 &&
          Math.abs(Math.abs(local.z) - 5.5) < 0.0002 &&
          local.y > -0.01
        ) {
          if (Math.abs(local.y - (local.z < 0 ? 2.2 : 0)) < 0.0002)
            corners.add([Math.sign(local.x), Math.sign(local.z)].join())
        }
      }
      assert.equal(corners.size, 4)
    }
  }
})

test('active buoy pairs stay outside the gate and disappear when racing ends', () => {
  const { scene, g, tick } = setup()
  const current = scene.getObjectByName('Current gate') as T.InstancedMesh
  const finish = scene.getObjectByName('Current finish') as T.InstancedMesh
  tick(0.1)
  assert(!current.visible && !finish.visible)
  g.sea.racing = true
  for (const [i, p] of gates.entries()) {
    g.sea.step = i
    tick(0.3, true)
    const last = i === gates.length - 1
    assert.equal(current.visible, !last)
    assert.equal(finish.visible, last)
    const m = last ? finish : current
    assert.equal(m.count, 2)
    const a = position(m, 0),
      b = position(m, 1)
    close((a.x + b.x) * 0.5, p.x)
    close((a.z + b.z) * 0.5, p.z)
    close(a.y, waterY(a.x, a.z, g.time))
    assert(Math.hypot(a.x - b.x, a.z - b.z) > 2 * gateRadius)
  }
  g.sea.racing = false
  tick(0.12)
  assert(!current.visible && !finish.visible)
})

test('wakes outlast the craft, skip flight, and splash only once on landing', () => {
  const { g, tick, spray, count } = setup()
  const b = g.sea.boat
  tick(0.03)
  assert.equal(count(1), 0)
  b.speed = 32
  for (let i = 0; i < 20; i++) {
    b.z -= 0.8
    tick(0.025)
  }
  assert(count(1) > 10)
  assert(spray.visible)
  b.lift = 2
  const foam = count(1)
  tick(0.3, true)
  assert.equal(count(1), foam)
  tick(2.5)
  assert(!spray.visible)
  assert.equal(count(1), 0)
  b.speed = b.lift = 0
  b.splash = 1
  tick(0.02)
  const drops = spray.geometry.drawRange.count
  assert(drops > 50)
  assert.equal(count(2), 1)
  tick(0.01)
  assert.equal(spray.geometry.drawRange.count, drops)
  assert.equal(count(2), 1)
})

test('nearby rivals leave wakes and swimmers send out rings, with no new effects after leaving', () => {
  const { g, tick, spray, count } = setup()
  g.sea.racing = true
  g.sea.rivals = [craft(68, 182)]
  g.sea.rivals[0].speed = 29
  tick(0.03)
  tick(0.05)
  assert(count(1) > 0 && spray.visible)
  g.sea.racing = false
  g.sea.rivals = []
  g.sea.riding = false
  g.sea.swimming = true
  tick(3)
  assert(count(2) > 0 && spray.visible)
  tick(1.3)
  assert(!spray.visible)
  assert(count(2) > 0)
  g.sea.swimming = false
  tick(3)
  assert.equal(count(2), 0)
})

test('a full racing field remains within the preallocated buffers through turns and simultaneous splashes', () => {
  const { g, tick, spray, foam } = setup()
  g.sea.racing = true
  g.sea.rivals = [craft(61, 182), craft(84, 182), craft(88, 182)]
  const positions = spray.geometry.getAttribute('position')
  const pose = foam.getAttribute('patchPose')
  const boats = [g.sea.boat, ...g.sea.rivals]
  for (let i = 0; i < 123; i++) {
    for (const b of boats) {
      b.yaw += 0.049
      b.x -= Math.sin(b.yaw) * 1.4
      b.z -= Math.cos(b.yaw) * 1.4
      b.speed = 42
      b.boost = true
      b.splash = i % 21 ? 0 : 1
    }
    tick(1 / 30, i > 60)
    assert(foam.instanceCount > 0 && foam.instanceCount <= pose.count)
    assert(spray.geometry.drawRange.count > 0 && spray.geometry.drawRange.count <= positions.count)
  }
  assert.equal(positions, spray.geometry.getAttribute('position'))
  assert.equal(pose, foam.getAttribute('patchPose'))
  assert(positions.array.every(Number.isFinite))
  assert(pose.array.every(Number.isFinite))
})
