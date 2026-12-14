import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Matrix4, Raycaster, Vector3 } from 'three'
import { bedroom } from '../src/cast.ts'
import { Collision } from '../src/motion.ts'
import { buildRoom } from '../src/room.ts'

const room = new Group(),
  collision = new Collision()
const openDrawer = buildRoom(room, collision.add)
test('desk drawer slides clear of the cabinet and stops before the chair', () => {
  const d = room.getObjectByName('desk-drawer')
  assert.ok(d.isGroup)
  openDrawer(0.5)
  assert.ok(Math.abs(d.position.z - 0.218) < 0.001)
  openDrawer(1)
  const p = new Matrix4()
  for (const m of d.children)
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, p)
      assert.ok(p.elements[14] + d.position.z < -1.485)
    }
  openDrawer(0)
  assert.equal(d.position.z, 0)
})

test('walk from the doorway to the desk and across the room without clipping furniture', () => {
  const p = { ...bedroom.entrance }
  assert.ok(!collision.hit(p.x, p.z))
  collision.move(p, 0, -2.92)
  assert.ok(Math.abs(p.z + 0.72) < 0.001)
  for (let x = -2; x <= 2; x += 0.05) assert.ok(!collision.hit(x, 0))
  for (const [x, z] of [
    [0.28, -1.55],
    [1.2, -2.48],
    [2.82, 0.2],
    [-2.97, 1.8],
    [-3, -1.9],
    [1.944, 2.125],
  ]) {
    assert.ok(collision.hit(x, z, 0, 0))
  }
  for (const s of [-1, 1]) {
    assert.ok(collision.hit(bedroom.halfWidth * s, 0.05, 0, 0))
    assert.ok(collision.hit(0.01, bedroom.halfDepth * s, 0, 0))
  }
})

test('the whole south wall, including its door and handle, is independently removable', () => {
  const south = room.getObjectByName('south-wall')
  assert.ok(south.isGroup)
  for (const x of [-2, -0.397, 0, 1.82, 2.85]) {
    const camera = new Raycaster(new Vector3(x, 1.02, 3.9), new Vector3(0, 0, -1), 0, 1.15)
    assert.ok(camera.intersectObject(south, true).length)
    assert.equal(
      camera.intersectObjects(
        room.children.filter((n) => n !== south),
        true,
      ).length,
      0,
    )
  }
})

test('both windows open onto a visible, three-dimensional neighbourhood', () => {
  const vista = room.getObjectByName('through-windows')
  for (const [eye, direction] of [
    [new Vector3(0.723, 1.472, -2.577), new Vector3(0, 0, -1)],
    [new Vector3(-2.632, 1.636, -0.365), new Vector3(-1, 0, 0)],
  ]) {
    const hits = new Raycaster(eye, direction).intersectObject(room, true)
    assert.ok(hits.length > 1)
    assert.equal(hits[0].object.parent, vista)
    assert.ok(hits.at(-1).distance - hits[0].distance > 1)
  }
})

test('the ceiling lets light pass and the room keeps a bounded draw cost', (t) => {
  let draws = 0,
    faces = 0
  const position = new Matrix4()
  room.traverse((m) => {
    if (!m.isMesh) return
    assert.ok(m.isInstancedMesh)
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    assert.ok(m.instanceMatrix.array.every(Number.isFinite))
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, position)
      assert.ok(position.determinant() > 0)
      if (position.elements[13] >= 3.18 && Math.abs(position.elements[14]) < 3) assert.ok(!m.castShadow)
    }
    draws++
    faces += (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3
  })
  assert.ok(draws > 0 && draws < 100, String(draws))
  assert.ok(faces < 130000, String(faces))
  t.diagnostic(draws + ' instance batches, ' + faces + ' triangles')
})
