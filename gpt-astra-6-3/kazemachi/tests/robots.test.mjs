import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Group, Vector3 } from 'three'
import { createRobot, attachCopter } from '../src/robots.ts'
import { rotorName } from '../src/cast.ts'

function visible(actor) {
  const parts = []
  actor.root.updateMatrixWorld(true)
  actor.root.traverseVisible((o) => {
    if (o.isMesh) parts.push(o)
  })
  return parts
}
function pose(actor, speed, flying) {
  for (let frame = 0; frame < 60; frame++) actor.update(frame / 60, 1 / 60, speed, flying)
  actor.root.updateMatrixWorld(true)
}

for (const [index, name] of [
  [0, 'doraemon'],
  [5, 'dorami'],
]) {
  test(name + ' is upright and has a detailed forward face within the drawing budget', () => {
    const actor = createRobot(index)
    const meshes = visible(actor)
    const bounds = new Box3()
    assert.ok(meshes.length > 5 && meshes.length <= 40)
    assert.ok(meshes.reduce((count, m) => count + m.geometry.index.count / 3, 0) < 50000)
    for (const m of meshes) {
      bounds.expandByObject(m, true)
      const attrs = m.geometry.attributes
      for (const prop of [attrs.position, attrs.normal, attrs.color]) {
        assert.equal(prop.count, attrs.position.count)
        assert.ok(prop.array.every(Number.isFinite))
      }
    }
    assert.ok(bounds.min.y >= 0 && bounds.min.y < 0.002)
    if (index === 0) assert.ok(Math.abs(bounds.max.y - 1.293) < 0.002)
    else assert.ok(bounds.max.y > 1 && bounds.max.y < 1.1, 'bow clears her one-metre crown')
    const extent = (part) => new Box3().setFromObject(actor.root.getObjectByName(part), true)
    assert.ok(extent(name + '-nose').max.z > extent(name + '-eyes').max.z)
    assert.ok(extent(name + '-tail').max.z < -0.18 * actor.root.scale.x)
    assert.ok(extent('bell').min.z > 0.15)
  })

  test(name + ' blinks independently while sharing baked geometry', () => {
    const actor = createRobot(index),
      other = createRobot(index)
    const eyes = actor.root.getObjectByName(name + '-eyes')
    const lids = actor.root.getObjectByName(name + '-lids')
    const otherEyes = other.root.getObjectByName(name + '-eyes')
    assert.equal(eyes.geometry, otherEyes.geometry)
    actor.update(3.62 - 0.379 * index, 0.016, 0, false)
    assert.ok(!eyes.visible && lids.visible && otherEyes.visible)
    actor.update(3.75 - 0.379 * index, 0.016, 0, false)
    assert.ok(eyes.visible && !lids.visible)
  })

  test(name + ' leans forward in flight, keeps the head level and preserves the external transform', () => {
    const actor = createRobot(index),
      { root } = actor
    const rotor = root.getObjectByName(rotorName)
    assert.equal(rotor.visible, false)
    root.position.set(2, 10, -7)
    root.rotation.y = 1.1
    pose(actor, 9, true)
    assert.equal(rotor.visible, true)
    assert.ok(visible(actor).length <= 40)
    assert.ok(root.getObjectByName('torso').getWorldDirection(new Vector3()).y < -0.5)
    assert.ok(Math.abs(rotor.getWorldDirection(new Vector3()).y) < 0.06)
    pose(actor, 0, false)
    assert.equal(rotor.visible, false)
    assert.deepEqual(root.position.toArray(), [2, 10, -7])
    assert.equal(root.rotation.y, 1.1)
  })

  test(name + ' alternates both feet and arms, keeping each sole above the street', () => {
    for (const speed of [1.5, 3.6, 6.4]) {
      const actor = createRobot(index)
      const feet = [-1, 1].map((s) => actor.root.getObjectByName('leg' + s).getObjectByName('shoe'))
      const leftArm = actor.root.getObjectByName('arm-1')
      const strides = [],
        swings = []
      for (let frame = 0; frame < 90; frame++) {
        actor.update(frame / 60, 1 / 60, speed, false)
        actor.root.updateMatrixWorld(true)
        for (const shoe of feet) assert.ok(new Box3().setFromObject(shoe, true).min.y > -0.001)
        strides.push(feet[0].matrixWorld.elements[14] - feet[1].matrixWorld.elements[14])
        swings.push(leftArm.rotation.x)
      }
      for (const sign of [-1, 1]) {
        assert.ok(strides.some((z) => sign * z > 0.085))
        assert.ok(swings.some((x) => sign * x > 0.21))
      }
    }
  })
}

test('shared copter mounts on the specified crown and spins only in flight', () => {
  const head = new Group()
  const update = attachCopter(head, 0.49)
  const base = head.getObjectByName(rotorName)
  const blades = base.getObjectByName('blades')
  assert.equal(base.visible, false)
  assert.deepEqual(base.position.toArray(), [0, 0.49, 0])
  update(0.1, true)
  assert.ok(base.visible)
  const angle = blades.rotation.y
  update(0.11, true)
  assert.notEqual(blades.rotation.y, angle)
  const stop = blades.rotation.y
  update(0.12, false)
  assert.ok(!base.visible)
  assert.equal(blades.rotation.y, stop)
})

test('each pendant swings on a local hinge while the feet stay on the floor', () => {
  for (const i of [0, 5]) {
    const a = createRobot(i)
    const hinge = a.root.getObjectByName('bell-hinge')
    const start = hinge.rotation.z
    pose(a, 3.6, false)
    assert.ok(Math.abs(hinge.rotation.z - start) > 0.03)
    assert.equal(hinge.children[0].name, 'bell')
  }
})
