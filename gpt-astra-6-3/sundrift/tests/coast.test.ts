import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { coastLayout, roadSurfaces } from '../src/coast'
import { hardwareGeometry } from '../src/coastHardware'
import { palm, signal, tower } from '../src/coastShapes'
import { BLOCK, ROAD, START, X, Z, closest } from '../src/world'

test('roads and junctions join at grade across every block', () => {
  const surfaces = roadSurfaces()
  const material = new MeshBasicMaterial({ side: DoubleSide })
  const meshes = Object.values(surfaces).map((g) => new Mesh(g, material))
  function groundAt(x: number, z: number) {
    const ray = new Raycaster(new Vector3(x, 8, z), new Vector3(0, -1, 0))
    const hits = ray.intersectObjects(meshes)
    assert(hits.length, 'missing surface at ' + x + ',' + z)
    return hits[0].point.y
  }
  for (const x of X)
    for (const z of Z) {
      assert.equal(groundAt(x, z), 0)
      if (x < 0) assert.equal(groundAt(x + BLOCK / 2, z - ROAD + 0.01), 0)
      if (z < Z[Z.length - 1]) assert.equal(groundAt(x + ROAD - 0.01, z + BLOCK / 2), 0)
    }
  assert.equal(groundAt(START.x, START.z), 0)
  assert(Math.abs(groundAt(11, 175) - 0.12) < 0.0001)
  assert(Math.abs(groundAt(8.014, 173) - 0.1065) < 0.0001)
  for (const x of [8.05, 8.244, 8.246, 9.5, 14.73]) assert(Math.abs(groundAt(x, 173) - 0.12) < 0.0001)
  assert(Math.abs(groundAt(41, 175) + 0.26) < 0.0001)
})

test('utility plates are a single, flush surface batch and do not place tree grilles on sand', () => {
  const { placements } = coastLayout()
  const hardware = hardwareGeometry(placements)
  const positions = hardware.getAttribute('position')
  const uv = hardware.getAttribute('uv')
  assert.equal(hardware.groups.length, 0)
  assert(positions.count < 13000)
  let trees = 0,
    drains = 0
  for (let i = 0; i < positions.count; i += 4) {
    const y = positions.getY(i)
    for (let j = i; j < i + 4; j++) {
      assert.equal(positions.getY(j), y)
      assert(uv.getX(j) >= 0 && uv.getX(j) <= 1 && uv.getY(j) >= 0 && uv.getY(j) <= 1)
    }
    if (uv.getX(i) === 0 && uv.getY(i) === 0.5) {
      assert(y > 0.13)
      assert(positions.getX(i) < 15)
      trees++
    } else if (y < 0.01 && uv.getX(i) === 0.5) drains++
  }
  assert.equal(trees, placements.filter((p) => p.prop === 'palm' && p.x < 15).length)
  assert(drains > 400)
})

test('colliders keep every road clear and beach furniture stays above water', () => {
  const { obstacles, placements } = coastLayout()
  assert.deepEqual(coastLayout().placements, placements)
  for (const { x, z, hx, hz } of obstacles) {
    assert(hx > 0 && hz > 0)
    if (x > ROAD) assert(x - hx > ROAD)
    else {
      assert(Math.abs(closest(X, x) - x) - hx > ROAD)
      assert(Math.abs(closest(Z, z) - z) - hz > ROAD)
    }
  }
  assert(placements.filter((o) => o.prop === 'tower').length >= 8)
  for (const p of placements) assert(p.y > -0.26)
})

test('near and distant palms retain their height with much lighter distant detail', () => {
  const near = palm(true),
    far = palm(false)
  assert(near.index!.count >= 5 * far.index!.count)
  for (const g of [near, far, signal(true, true), tower()]) {
    const vertices = g.getAttribute('position').count
    for (const idx of g.index!.array) assert(idx >= 0 && idx < vertices)
    for (const attr of Object.values(g.attributes)) {
      assert.equal(attr.count, vertices)
      assert(attr.array.every(Number.isFinite))
    }
    g.computeBoundingBox()
    assert(g.boundingBox!.max.y > 6)
    if (g === near || g === far) assert(g.boundingBox!.max.y > 10)
  }
})
