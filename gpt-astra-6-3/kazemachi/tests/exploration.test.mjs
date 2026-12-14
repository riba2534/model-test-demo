import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import { buildTown } from '../src/buildings.ts'
import { buildStreets, plant } from '../src/streets.ts'
import { buildOutskirts } from '../src/horizon.ts'
import { sites, approach } from '../src/world.ts'
import { Collision, distance } from '../src/motion.ts'
import { tourFrame, tourLens, landmarkView } from '../src/tour.ts'
import { buildRoom } from '../src/room.ts'
import { bedroom } from '../src/cast.ts'

const room = new Collision()
buildRoom(new Group(), room.add)

const collision = new Collision(),
  root = new Group()
const g = new Proxy(
  {},
  { get: (_, k) => (String(k).includes('Gradient') ? () => ({ addColorStop() {} }) : () => {}) },
)
globalThis.document = { createElement: () => ({ getContext: () => g }) }
try {
  buildStreets(root, collision.add)
  buildTown(root, collision.add)
  buildOutskirts(root, plant, collision.add)
} finally {
  delete globalThis.document
}

test('all seven portals permit a direct walk to a dorayaki', () => {
  for (const site of sites) {
    const { x, z } = approach(site)
    const start = collision.nearest(x, z)
    assert.ok(distance(start, site) > 3)
    collision.move(start, site.x - start.x, site.z - start.z)
    assert.ok(distance(start, site) < 1.6, site.name)
  }
})
test('landing avoids enclosed gardens and tree trunks', () => {
  assert.ok(collision.hit(10.5, 15))
  assert.notDeepEqual(collision.nearest(21.75, 5.25), { x: 21.75, z: 5.25 })
  const garden = new Collision()
  for (const s of [-1, 1]) {
    garden.add(10 + s * 3, 10, 0.2, 6, 3)
    garden.add(10, 10 + s * 3, 6, 0.2, 3)
  }
  assert.ok(distance(garden.nearest(10, 10), { x: 10, z: 10 }) > 3.3)
})
for (const ratio of [16 / 9, 390 / 844, 360 / 900]) {
  test('arriving at the lot or returning to the right-hand gate keeps the player visible at ' + ratio, () => {
    const camera = new PerspectiveCamera(ratio < 0.9 ? 65 : 53, ratio, 0.055, 390)
    for (const visitor of [approach(sites[4]), approach(sites[6]), { x: sites[6].x, z: -32.35 }]) {
      const { eye, focus } = landmarkView(visitor.x, ratio)
      camera.position.fromArray(eye)
      camera.lookAt(new Vector3().fromArray(focus))
      camera.updateMatrixWorld()
      for (const x of [-0.52, 0.52])
        for (const y of [0, 1.8]) {
          const v = new Vector3(visitor.x + x, y, visitor.z).project(camera)
          assert.ok(Math.max(Math.abs(v.x), Math.abs(v.y)) < 0.96, 'clipped pose ' + v.toArray())
        }
    }
  })
  test('camera stays clear and frames the actor at aspect ' + ratio, () => {
    const { aspect, fov } = tourLens(ratio)
    const camera = new PerspectiveCamera(fov, aspect, 0.055, 390)
    const point = new Vector3()
    for (let i = 0; i < 864; i++) {
      const f = tourFrame(i / 24, aspect)
      // The ride has its own camera, verified independently in the browser.
      if (f.kind === 'ride') continue
      camera.position.copy(f.eye)
      camera.lookAt(new Vector3().copy(f.focus))
      camera.updateMatrixWorld()
      for (const friend of f.companions) {
        point
          .set(friend.x, friend.y + [0.91, 1.21, 1.21, 1.38, 1.11, 0.71][friend.id], friend.z)
          .project(camera)
        assert.ok(
          Math.abs(point.x) < 0.94 && Math.abs(point.y) < 0.94,
          'companion at ' + i + ' ' + point.toArray(),
        )
      }
      for (const h of [0, 1.55]) {
        point.copy(f.actor)
        point.y += h
        point.project(camera)
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, 'framing at ' + i + ' ' + point.toArray())
      }
      const end = new Vector3().copy(f.actor)
      end.y += 1
      for (let j = 0; j <= 65; j++) {
        point.lerpVectors(camera.position, end, j / 65)
        if (f.kind === 'bedroom' && point.z > bedroom.halfDepth - 0.2 && f.eye.z > bedroom.halfDepth - 0.2)
          continue
        assert.ok(
          !(f.kind === 'bedroom' ? room : collision).hit(point.x, point.z, point.y, 0.12),
          'occlusion at ' + i + ' ' + point.toArray(),
        )
      }
    }
  })
}

test('vans leave the road centres and all four approaches walkable', () => {
  const vans = root.getObjectByName('deliveries')
  assert.ok(vans.children.length < 18)
  for (const [x, z] of [
    [-19.4, -31.67],
    [-1.71, -8.5],
    [28.32, -9],
    [31.63, 43],
  ]) {
    assert.ok(collision.hit(x, z))
    assert.equal(collision.hit(Math.round(x / 30) * 30, z), false)
  }
})
