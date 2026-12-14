import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, DirectionalLight, Mesh, Scene, ShaderMaterial } from 'three'
import { createArena } from '../src/scenery.ts'
import { Batch, p } from '../src/scenery/mesh.ts'
import { boxes } from '../src/layout.ts'
import { cargo } from '../src/scenery/cargo.ts'
import { HALF_X, HALF_Z } from '../src/contract.ts'

test('weathering stays continuous on split panels with contact darkening at deck level', () => {
  const m = new Batch(true)
  m.face(p(0, 1, 3), p(6, 0, 0), p(0, 2, 0))
  m.face(p(4, 1, 3), p(2, 0, 0), p(0, 2, 0))
  assert.deepEqual(m.uv.slice(2, 4), m.uv.slice(8, 10))
  assert.deepEqual(m.uv.slice(4, 6), m.uv.slice(14, 16))
  assert.ok(m.colors[0] < m.colors[6])
})

test('cargo panels and trim stay within 4 cm of the collision boxes on every axis', () => {
  for (const b of boxes) {
    const body = new Batch(),
      paint = new Batch()
    cargo(b, body, paint)
    const bounds = new Box3()
    for (const geom of [body.finish(), paint.finish()]) {
      geom.computeBoundingBox()
      bounds.union(geom.boundingBox)
    }
    assert.ok(bounds.min.distanceTo(p(b.x - b.w / 2, b.y, b.z - b.d / 2)) < 0.04)
    assert.ok(bounds.max.distanceTo(p(b.x + b.w / 2, b.y + b.h, b.z + b.d / 2)) < 0.04)
    assert.ok(paint.uv.length > 0)
    assert.ok(paint.uv.every((n) => n >= 0 && n <= 1))
  }
})

test('static geometry stays batched and valid on both graphics settings', (t) => {
  // The drawing shim exercises scene assembly without requiring a DOM or GL context.
  const noop = () => {}
  const doc = {
    createElement: () => {
      const canvas = { width: 0, height: 0 }
      const context = new Proxy(
        {
          canvas,
          createImageData: (w: number, h: number) => ({ data: new Uint8Array(w * h * 4) }),
          createPattern: () => ({}),
          createLinearGradient: () => ({ addColorStop: noop }),
        },
        { get: (ctx, key) => Reflect.get(ctx, key) ?? noop },
      )
      return Object.assign(canvas, { getContext: () => context })
    },
  }
  const previous = globalThis.document
  globalThis.document = doc
  t.after(() => {
    if (previous) globalThis.document = previous
    else delete globalThis.document
  })
  for (const high of [true, false]) {
    const scene = new Scene()
    const arena = createArena(scene, high)
    arena.update(0.016, 2)
    const meshes = scene.children.filter((node) => node instanceof Mesh)
    const sun = scene.children.find((node) => node instanceof DirectionalLight)
    assert.equal(sun.castShadow, high)
    const deck = scene.getObjectByName('Weather deck')
    const size = new Box3().setFromObject(deck).getSize(p(0, 0, 0))
    assert.ok(size.distanceTo(p(2 * HALF_X, 0, 2 * HALF_Z)) < 0.01)
    assert.equal(deck.receiveShadow, high)
    assert.ok(meshes.length <= 10)
    let triangles = 0,
      cycles = 0
    const sharedNoise = new Set()
    for (const mesh of meshes) {
      const geom = mesh.geometry
      const normals = geom.attributes.normal
      triangles += geom.index.count / 3
      for (let i = 0; i < normals.count; i++)
        assert.ok(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) > 0.99)
      if (mesh.material instanceof ShaderMaterial) {
        assert.equal(mesh.material.uniforms.clock.value, 2)
        sharedNoise.add(mesh.material.uniforms.noiseMap.value)
        cycles++
      }
    }
    assert.equal(cycles, 3)
    assert.equal(sharedNoise.size, 1)
    assert.ok(triangles < 60000)
  }
})
