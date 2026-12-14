import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Group, Matrix4, Raycaster, Vector3 } from 'three'
import { buildStreets, plant } from '../src/streets.ts'
import { roads, sites } from '../src/world.ts'

const streets = new Group()
const obstacles = []
buildStreets(streets, (x, z, w, d, h) => obstacles.push({ x, z, w, d, h }))
function clearance(x, z, padding = 0) {
  return Math.min(
    ...obstacles.map((o) =>
      Math.hypot(
        Math.max(0, Math.abs(o.x - x) - o.w / 2 - padding),
        Math.max(0, Math.abs(o.z - z) - o.d / 2 - padding),
      ),
    ),
  )
}

test('all landmarks have a three metre approach radius', () => {
  for (const site of sites) assert.ok(clearance(site.x, site.z, 0.31) >= 3, site.name)
})

test('street centres stay open, including the park and field entrances', () => {
  assert.ok(obstacles.length > 0)
  for (const o of obstacles) assert.ok(o.w > 0 && o.d > 0 && o.h > 0)
  for (const street of roads)
    for (let i = -62; i <= 62; i += 0.5) {
      assert.ok(clearance(street, i) > 1.95)
      assert.ok(clearance(i, street) > 1.95)
    }
  for (const [x, z] of [
    [-15, -15],
    [45, 45],
  ]) {
    for (let i = 0; i <= 15; i += 0.25) assert.ok(clearance(x - i, z) > 0.5)
  }
})

test('static geometry is instanced and fits the street budget', () => {
  assert.ok(streets.children.length > 0 && streets.children.length < 120)
  let triangles = 0
  for (const m of streets.children) {
    assert.ok(m.isInstancedMesh)
    assert.ok(m.instanceMatrix.array.every(Number.isFinite))
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    triangles += (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3
  }
  assert.ok(triangles < 250000)
})

test('same-species trees share mesh data and scale from their trunk', () => {
  for (const pink of [true, false]) {
    const root = new Group()
    plant(root, 0, 0, 1, pink)
    const { min, max } = new Box3().setFromObject(root)
    assert.ok(Math.abs(min.y) < 0.1 && max.y > 5 && max.y < 7)
    const n = root.children.length
    plant(root, 7, 4, 0.85, pink)
    root.children.slice(n).forEach((m, i) => {
      assert.equal(m.geometry, root.children[i].geometry)
      assert.equal(m.material, root.children[i].material)
      assert.equal(m.position.x, 7)
      assert.equal(m.position.z, 4)
    })
  }
})

test('the vacant lot has three open-ended pipes, with the centre and southern approach clear', () => {
  const pipes = streets.children.find((m) => m.geometry.name === 'culvert')
  assert.equal(pipes.count, 3)
  const centers = []
  for (let i = 0; i < 3; i++) {
    const matrix = new Matrix4()
    pipes.getMatrixAt(i, matrix)
    const center = new Vector3().setFromMatrixPosition(matrix)
    const axis = new Vector3(0, 1, 0).transformDirection(matrix)
    centers.push(center)
    assert.ok(clearance(center.x, center.z) === 0)
    const from = center.clone().addScaledVector(axis, -4)
    assert.equal(new Raycaster(from, axis, 0, 8).intersectObject(pipes).length, 0)
    from.y += 0.602
    assert.ok(new Raycaster(from, axis, 0, 8).intersectObject(pipes).length > 0)
  }
  const [lowerA, lowerB, upper] = centers.sort((a, b) => a.y - b.y)
  // The two collars and the two barrels meet at both ends. A 1.09 m barrel raises
  // the third centre by sqrt(3)/2 diameters, with a small correction for the socket.
  assert.ok(lowerA.y > 0.55 && lowerB.y < 0.62)
  assert.ok(upper.y > 1.53 && upper.y < 1.64)
  for (const lower of [lowerA, lowerB])
    assert.ok(Math.abs(lower.distanceTo(upper) - lowerA.distanceTo(lowerB)) < 0.005)
  const geo = pipes.geometry
  geo.computeBoundingBox()
  const size = geo.boundingBox.getSize(new Vector3())
  assert.ok(Math.abs(size.y - 5.7) < 0.001)
  assert.ok(Math.abs(size.x - 1.222) < 0.001)
  for (let i = 0; i < pipes.count; i++) {
    const transform = new Matrix4()
    pipes.getMatrixAt(i, transform)
    const bounds = geo.clone().applyMatrix4(transform)
    bounds.computeBoundingBox()
    const { min, max } = bounds.boundingBox
    if (max.y < 1.5) assert.ok(min.y > 0.001 && min.y < 0.035)
    if (max.y > 1.5) assert.ok(max.y > 2.2 && max.y < 2.4)
    bounds.dispose()
  }
  for (let z = 45; z <= 55; z += 0.25) assert.ok(clearance(45, z, 0.31) >= 3)
})
test('the Nobi gate and the camera looking across its street are clear', () => {
  assert.ok(clearance(-7.03, -30.52, 0.31) >= 3)
  for (let z = -33.5; z <= -27.1; z += 0.1) {
    assert.ok(clearance(-7.03, z, 0.31) > 0.5)
    const halfWidth = 0.56 * (-27.1 - z)
    for (let x = -9.14 - halfWidth; x <= -9.14 + halfWidth; x += 0.2) assert.ok(clearance(x, z) > 0.3)
  }
  const ray = new Raycaster(new Vector3(-9.14, 1.78, -27.1), new Vector3(0, 1.39, -8.9).normalize(), 0, 6.55)
  assert.equal(ray.intersectObjects(streets.children, false).length, 0)
})

test('baseball kit fits inside the clearing with no tufts through the mitt', () => {
  const find = (name) => streets.children.find((m) => m.geometry.name === name)
  const ball = new Box3().setFromObject(find('baseball'))
  const mitt = new Box3().setFromObject(find('mitt'))
  // Project actual barrel vertices. The lower corners of a rotated bounding box extend below the sand.
  const wood = find('bat')
  const pose = new Matrix4()
  wood.getMatrixAt(0, pose)
  const batGeo = wood.geometry.clone().applyMatrix4(pose)
  batGeo.computeBoundingBox()
  const bat = batGeo.boundingBox
  batGeo.dispose()
  assert.ok(mitt.containsPoint(ball.getCenter(new Vector3())))
  assert.ok(!bat.intersectsBox(mitt))
  assert.ok(mitt.min.y >= 0.012 && bat.min.y >= 0.012)
  const verges = find('verge')
  const mat = new Matrix4()
  for (let i = 0; i < verges.count; i++) {
    verges.getMatrixAt(i, mat)
    const root = new Vector3().setFromMatrixPosition(mat)
    assert.ok(mitt.distanceToPoint(root) > 0.085 && bat.distanceToPoint(root) > 0.07)
  }
})
