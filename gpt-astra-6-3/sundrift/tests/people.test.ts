import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Euler, InstancedMesh, Matrix4, Scene, Vector3 } from 'three'
import { walks, walkingPose, makeCrowd, step } from '../src/people'
import { Game, newSave } from '../src/game'
import { onRoad } from '../src/world'
import { motion, type Action } from '../src/street'
import { articulation, armPose, legPose } from '../src/peoplePose'

test('pedestrian paths stay on separate stretches of sidewalk, off the sea', () => {
  const paths = walks()
  assert(paths.length > 180)
  for (const t of [0, 5, 73, 202.1, 1710]) {
    const people = paths.map((p) => walkingPose(p, t))
    for (const [i, a] of people.entries()) {
      assert(a.x < 13 && !onRoad(a))
      for (const b of people.slice(i + 1)) assert((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 1)
    }
  }
})

test('each walking stride has a grounded foot and consistent joint lengths', () => {
  for (const [move, run] of [
    [0, 0],
    [0.5, 0],
    [1, 0],
    [1, 1],
  ]) {
    for (let t = 0; t < Math.PI * 2; t += 0.06) {
      const legs = [step(t, move, run, -1), step(t, move, run, 1)]
      assert.equal(legs[0].hip, legs[1].hip)
      assert.equal(Math.min(legs[0].foot, legs[1].foot), 0)
      for (const leg of legs) {
        const { hip, foot, z, kneeY, kneeZ } = leg
        assert(Math.abs(Math.hypot(kneeY - hip, kneeZ) - 0.426) < 1e-6)
        assert(Math.abs(Math.hypot(kneeY - foot - 0.098, kneeZ - z) - 0.426) < 1e-6)
      }
    }
  }
})

test('crowd batches remain bounded and show the jacket only on foot', () => {
  const scene = new Scene(),
    update = makeCrowd(scene)
  const g = new Game(newSave(), [])
  update(g)
  const jacket = scene.getObjectByName('crowd.jacket') as InstancedMesh
  assert.equal(jacket.count, 0)
  g.driver = null
  for (const speed of [0, 4.5, 8.6, -4.5]) {
    g.walker.speed = speed
    g.time += 0.065
    update(g)
    assert.equal(jacket.count, 1)
    for (const batch of scene.children) {
      assert(batch instanceof InstancedMesh)
      assert(batch.count <= batch.instanceMatrix.count)
      assert(batch.instanceMatrix.array.subarray(0, 16 * batch.count).every(Number.isFinite))
    }
  }
})

function sample(action: Action, progress: number, side = 1) {
  const m = { ...motion(), fighting: true, action, progress, side }
  const f = articulation(m, 0, 0)
  const spine = new Matrix4()
    .makeRotationFromEuler(new Euler(f.pitch, f.twist, f.bank, 'YXZ'))
    .setPosition(f.hipX, f.hipY, f.hipZ)
  const head = new Vector3(0, 0.673, -0.049).applyMatrix4(spine)
  const a = new Matrix4(),
    b = new Matrix4(),
    shoe = new Matrix4()
  armPose(m, f, side, spine, a, b)
  const fist = new Vector3(0, -0.31, 0).applyMatrix4(b)
  const hip = new Matrix4()
    .makeRotationFromEuler(new Euler(1.2 * f.floor + 0.26 * f.seat, f.pelvisYaw, f.bank * 0.24, 'YXZ'))
    .setPosition(f.hipX, f.hipY, f.hipZ)
  legPose(m, f, side, hip, a, b, shoe)
  return { fist, head, foot: new Vector3().setFromMatrixPosition(shoe) }
}
test('all attacks extend the correct hand on the impact beat and retract to guard', () => {
  for (const action of ['jab', 'cross', 'hook', 'heavy'] as const)
    for (const side of [-1, 1]) {
      const start = sample(action, 0, side),
        impact = sample(action, 0.48, side),
        end = sample(action, 1, side)
      assert(impact.fist.z < -0.85 && impact.fist.z > -1.04)
      assert(impact.fist.y > 1.37 && impact.fist.y < 1.65)
      assert(start.fist.distanceTo(end.fist) < 0.001)
      assert(start.fist.distanceTo(impact.fist) > 0.42)
      assert(start.head.distanceTo(impact.head) > 0.07)
      for (let j = 0; j <= 40; j++) assert(sample(action, j / 40, side).foot.y > -0.002)
    }
})
test('head moves aside, recoils, settles and follows the rise', () => {
  const dodge = sample('dodge', 0.42),
    guard = sample('guard', 0),
    recoil = sample('hurt', 0.22)
  assert(dodge.head.x > guard.head.x + 0.23)
  assert(dodge.head.y < guard.head.y - 0.17)
  assert(recoil.head.z > guard.head.z + 0.2)
  const fallen = sample('down', 0.36).head
  assert(fallen.y < 0.27 && fallen.y > 0.096)
  assert(fallen.distanceTo(sample('down', 1).head) < 0.001)
  assert(fallen.distanceTo(sample('rise', 0).head) < 0.001)
  assert(guard.head.distanceTo(sample('rise', 1).head) < 0.001)
})
test('costume and accessories stay attached at actual world coordinates', () => {
  const scene = new Scene(),
    update = makeCrowd(scene),
    g = new Game(newSave(), [])
  g.driver = null
  g.fight.crowd.length = 0
  const origin = new Vector3(g.walker.x, 0, g.walker.z)
  for (const action of ['idle', 'guard', 'cross', 'down', 'rise'] as const) {
    Object.assign(g.fight.hero, { action, progress: 0.48 })
    update(g)
    for (const mesh of scene.children) {
      assert(mesh instanceof InstancedMesh)
      if (!mesh.count || mesh.name === 'crowd.shadow') continue
      mesh.computeBoundingBox()
      const box = mesh.boundingBox!
      assert(box.min.y > -0.137 && box.max.y < 2.17, mesh.name)
      assert(box.min.x >= origin.x - 1.3 && box.max.x <= origin.x + 1.3, mesh.name)
      assert(box.min.z >= origin.z - 1.3 && box.max.z <= origin.z + 1.3, mesh.name)
    }
    const details = scene.getObjectByName('crowd.oval') as InstancedMesh
    const matrix = new Matrix4()
    for (let i = 0; i < details.count; i++) {
      details.getMatrixAt(i, matrix)
      assert(matrix.getMaxScaleOnAxis() < 0.19)
    }
  }
})
