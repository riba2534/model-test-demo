import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Frustum, LOD, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three'
import { buildArchitecture } from '../src/city'
import { display, poster, vents, SIZE } from '../src/cityAtlas'
import { EDGE, START, X, Z, closest } from '../src/world'

const scene = new Scene()
const { obstacles } = buildArchitecture(scene, new MeshBasicMaterial())
scene.updateMatrixWorld(true)

test('all store displays use distinct regions between vents and printed cards', () => {
  const keys = Array.from({ length: 16 }, (_, index) => display(index))
  for (const [i, [x, y, w, h]] of keys.entries()) {
    assert(x >= vents[0] + vents[2] && y >= vents[1])
    assert(x + w <= poster(0)[0] && y + h <= vents[1] + vents[3])
    for (const [a, b, c, d] of keys.slice(i + 1)) assert(x + w <= a || y + h <= b || a + c <= x || b + d <= y)
  }
  const used = new Set<number>()
  scene.traverse((mesh) => {
    if (!(mesh instanceof Mesh) || mesh.name !== 'Storefronts') return
    const { position, uv } = mesh.geometry.attributes
    for (let i = 0; i < uv.count; i++) {
      const x = uv.getX(i) * SIZE,
        y = (1 - uv.getY(i)) * SIZE
      if (x <= vents[0] + vents[2] || x >= poster(0)[0] || y < 256 || y > 512) continue
      const key = keys.findIndex(([a, b, c, d]) => x > a && x < a + c && y > b && y < b + d)
      assert(key >= 0)
      used.add(key)
      assert(position.getY(i) < 4.5)
    }
  })
  assert.equal(used.size, keys.length)
})

test('four buildings per block, footprints do not overlap or close the sidewalks', () => {
  assert.equal(obstacles.length, (X.length - 1) * (Z.length - 1) * 4)
  for (const [i, a] of obstacles.entries()) {
    assert(Math.abs(a.x - closest(X, a.x)) - a.hx >= EDGE)
    assert(Math.abs(a.z - closest(Z, a.z)) - a.hz >= EDGE)
    for (const b of obstacles.slice(i + 1)) {
      assert(Math.abs(a.x - b.x) > a.hx + b.hx || Math.abs(a.z - b.z) > a.hz + b.hz)
    }
  }
})

test('architecture has nondegenerate normals and coordinates inside the atlas', () => {
  scene.traverse((m) => {
    if (!(m instanceof Mesh)) return
    const { position, normal, uv } = m.geometry.attributes
    assert.equal(position.count, uv.count)
    assert.equal(position.count, normal.count)
    assert(Number.isFinite(m.geometry.boundingSphere?.radius))
    for (let i = 0; i < normal.count; i++) {
      const n = normal.getX(i) ** 2 + normal.getY(i) ** 2 + normal.getZ(i) ** 2
      assert(Math.abs(n - 1) < 1e-5)
      assert(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)
    }
  })
})

test('opening camera renders nearby shop details and batches distant facades', () => {
  const cam = new PerspectiveCamera(62, 16 / 9, 0.1, 900)
  cam.position.set(START.x, 3, START.z + 7)
  cam.lookAt(START.x, 1, START.z - 2)
  cam.updateMatrixWorld(true)
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  )
  let calls = 0,
    faces = 0,
    shops = 0
  scene.traverse((m) => {
    if (m instanceof LOD) m.update(cam)
    if (m instanceof Mesh && m.visible && frustum.intersectsObject(m)) {
      calls++
      faces += m.geometry.index.count / 3
      if (m.name === 'Storefronts') shops++
    }
  })
  assert(shops > 0 && shops < 16)
  assert(calls <= 40 && faces < 100000)
})
