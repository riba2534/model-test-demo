import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Matrix4, Raycaster, Vector3 } from 'three'
import { buildTown } from '../src/buildings.ts'
import { centers, lot, sites, roads } from '../src/world.ts'

// Exercise the same transforms, collision and batching as the WebGL path in Node.
const drawing = new Proxy(
  {},
  {
    get: (_, key) => (key === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}),
  },
)
const town = new Group(),
  barriers = []
globalThis.document = { createElement: () => ({ getContext: () => drawing }) }
try {
  buildTown(town, (...args) => barriers.push(args))
} finally {
  delete globalThis.document
}
function clearance(x, z, [cx, cz, w, d]) {
  return Math.hypot(Math.max(0, Math.abs(x - cx) - w / 2), Math.max(0, Math.abs(z - cz) - d / 2))
}
test('town leaves streets, courtyards, tree positions and landmark circles unobstructed', () => {
  for (const b of barriers) {
    const [x, z, w, d, h] = b
    assert.ok(w > 0 && d > 0 && h > 0)
    for (const r of roads) {
      assert.ok(Math.abs(x - r) - w / 2 >= 3.49)
      assert.ok(Math.abs(z - r) - d / 2 >= 3.49)
    }
    for (const s of sites) assert.ok(clearance(s.x, s.z, b) >= 3, s.name)
    for (const cx of centers)
      for (const cz of centers) {
        if (lot(cx, cz) !== 'homes') continue
        for (const dx of [-4.5, 0, 4.5]) assert.ok(clearance(cx + dx, cz, b) > 1)
      }
  }
})
test('52 individual houses and the school have solid footprints', () => {
  const large = barriers.filter(([, , w, d, h]) => w > 6 && d > 6 && h > 2)
  assert.equal(large.length, 53)
  assert.ok(large.some(([x, z]) => x === 15 && z < -45))
})

test('the Nobi gate opens onto a clear right-hand path between the garden walls', () => {
  for (let z = -32; z >= -35.41; z -= 0.08) {
    for (let x = -7.42; x <= -6.64; x += 0.08) {
      const gap = Math.min(...barriers.map((b) => clearance(x, z, b)))
      assert.ok(gap > 0.31, 'entrance clearance ' + x + ',' + z)
    }
  }
  for (const x of [-8.09, -5.964]) assert.ok(barriers.some((b) => clearance(x, -34.64, b) < 0.01))
  const ray = new Raycaster(new Vector3(-7.03, 1.21, -32), new Vector3(0, 0, -1), 0, 5.12)
  const first = ray.intersectObject(town, true)[0]
  assert.ok(first && first.point.z < -35.63 && first.point.z > -36.1)
})

test('the street view has two offset ridges, two curtain windows and a nameplate to the right', () => {
  const m = new Matrix4()
  const panes = town.children.find(
    (o) => o.material.map?.image.width === 768 && o.material.map?.image.height === 512,
  )
  assert.equal(panes.count, 2)
  const top = []
  for (let i = 0; i < panes.count; i++) {
    panes.getMatrixAt(i, m)
    assert.ok(m.elements[10] > 0 && m.elements[12] < -9.2)
    top.push(m.elements[13])
  }
  assert.ok(Math.abs(top[1] - top[0]) > 2.95)
  const plaque = town.children.find((o) => o.material.map?.image.height === 152)
  plaque.getMatrixAt(0, m)
  assert.ok(m.elements[12] > -6 && m.elements[14] > -33.76 && m.elements[10] > 0)
  const heights = []
  for (const mesh of town.children.filter((o) => o.geometry.type === 'CylinderGeometry')) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      const e = m.elements
      if (e[12] < -9 && e[12] > -10 && e[14] < -39 && e[14] > -40 && Math.abs(e[6]) > 6) heights.push(e[13])
    }
  }
  assert.equal(heights.length, 2)
  assert.ok(Math.min(...heights) > 3.8 && Math.max(...heights) > 7)
})

test('the vacant lot is framed by two two-storey houses on the far side of its street', () => {
  for (const x of [39.14, 50.86]) {
    const house = barriers.find(([cx, cz, w, d]) => Math.hypot(cx - x, cz - 20.86) < 0.01 && w > 6 && d > 6)
    assert.ok(house && house[4] > 6 && house[4] < 8)
  }
})
test('each shop sign faces inwards along the first street', () => {
  const signs = town.children.filter((mesh) => mesh.material.map?.image.height === 192)
  assert.equal(signs.length, 4)
  const m = new Matrix4()
  for (const mesh of signs) {
    mesh.getMatrixAt(0, m)
    const e = m.elements
    assert.ok(Math.abs(e[12]) < 6 && e[14] > 5 && e[14] < 25)
    assert.ok(e[8] * e[12] < 0)
  }
})
test('four individual entrance curtains hang above each shop threshold', () => {
  const curtains = town.children.filter((o) => o.material.map?.image.height === 228)
  const m = new Matrix4()
  assert.equal(curtains.length, 16)
  for (const pane of curtains) {
    pane.getMatrixAt(0, m)
    const e = m.elements
    assert.ok(e[8] * e[12] < 0)
    assert.ok(e[13] - e[5] / 2 > 1.6)
  }
})
test('building geometry fits the rendering budget and transforms are finite', (t) => {
  const m = new Matrix4()
  let triangles = 0,
    instances = 0
  for (const mesh of town.children) {
    assert.ok(mesh.isInstancedMesh)
    const g = mesh.geometry
    triangles += (mesh.count * (g.index?.count ?? g.attributes.position.count)) / 3
    instances += mesh.count
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      assert.ok(m.determinant() > 0)
    }
  }
  t.diagnostic(JSON.stringify({ triangles, instances, batches: town.children.length }))
  assert.ok(triangles < 250000)
  assert.ok(town.children.length < 120)
})
