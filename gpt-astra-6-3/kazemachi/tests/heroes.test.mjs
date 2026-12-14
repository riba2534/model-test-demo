import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Group, Vector3 } from 'three'
import { createHuman } from '../src/heroes.ts'
import { cast, rotorName } from '../src/cast.ts'

function createHero(i) {
  return createHuman(i, (parent, y) => {
    const rotor = new Group()
    rotor.name = rotorName
    rotor.position.y = y
    parent.add(rotor)
    return (time, flying) => {
      rotor.visible = flying
      rotor.rotation.y = time * 12
    }
  })
}

function meshes(root) {
  const list = []
  root.traverseVisible((node) => {
    if (node.isMesh) list.push(node)
  })
  return list
}

function animate(hero, speed, fly) {
  for (let i = 0; i < 60; i++) hero.update(i / 60, 1 / 60, speed, fly)
  hero.root.updateMatrixWorld(true)
}

for (const index of [1, 2, 3, 4]) {
  const name = cast[index]
  test(name + ' has a full 3D face, matching proportions and compact drawing budget', () => {
    const { root } = createHero(index)
    const bounds = new Box3().setFromObject(root, true)
    const target = [1.5, 1.5, 1.73, 1.38][index - 1]
    assert.ok(Math.abs(bounds.max.y - target) < 0.03)
    assert.ok(Math.abs(bounds.min.y) < 0.001)
    assert.equal(root.name, name)
    assert.ok(root.getObjectByName('eyes').getWorldPosition(new Vector3()).z > 0.12)
    assert.ok(meshes(root).length > 10 && meshes(root).length < 30)
    for (const { geometry } of meshes(root)) {
      for (const attribute of Object.values(geometry.attributes)) {
        assert.ok(attribute.array.every(Number.isFinite))
        assert.equal(attribute.count, geometry.attributes.position.count)
      }
      assert.ok(geometry.index.array.every((i) => i < geometry.attributes.position.count))
    }
  })
  test(name + ' flies using the head copter, preserving external transforms', () => {
    const hero = createHero(index),
      { root } = hero
    const rotor = root.getObjectByName(rotorName)
    assert.equal(rotor.visible, false)
    assert.equal(rotor.parent, root.getObjectByName('head'))
    assert.ok(rotor.position.y > 0.22)
    root.position.set(4, 10, -8)
    root.rotation.y = 1.8
    animate(hero, 8, true)
    assert.equal(rotor.visible, true)
    assert.ok(rotor.rotation.y > 8)
    assert.ok(root.getObjectByName('arm1').rotation.z > 1)
    assert.ok(root.getObjectByName('arm-1').rotation.z < -1)
    animate(hero, 0, false)
    assert.equal(rotor.visible, false)
    assert.deepEqual(root.position.toArray(), [4, 10, -8])
    assert.equal(root.rotation.y, 1.8)
  })
  test(name + ' blinks, moving both face and brows without rotating the whole model', () => {
    const hero = createHero(index)
    const eyes = hero.root.getObjectByName('eyes')
    const brow = hero.root.getObjectByName('brows')
    const start = brow.position.y
    hero.update(2.56 - index * 0.37, 0.016, 0, false)
    assert.ok(eyes.scale.y < 0.1)
    assert.notEqual(brow.position.y, start)
    hero.update(2.78 - index * 0.37, 0.016, 0, false)
    assert.equal(eyes.scale.y, 1)
    assert.equal(hero.root.rotation.x, 0)
  })
}
test('running poses lift alternate feet, keeping soles above the street', () => {
  for (const index of [1, 2, 3, 4])
    for (const speed of [1.5, 3.6, 6.4]) {
      const hero = createHero(index)
      const left = hero.root.getObjectByName('foot-1')
      const right = hero.root.getObjectByName('foot1')
      const distances = []
      for (let frame = 0; frame < 60; frame++) {
        hero.update(frame / 60, 1 / 60, speed, false)
        hero.root.updateMatrixWorld(true)
        for (const foot of [left, right]) {
          assert.ok(new Box3().setFromObject(foot, true).min.y > -0.002)
        }
        distances.push(left.matrixWorld.elements[14] - right.matrixWorld.elements[14])
      }
      assert.ok(Math.max(...distances) > 0.25 && Math.min(...distances) < -0.25)
    }
})

test('instances share static geometry but animate independently', () => {
  const hero = createHero(2)
  const friend = createHero(2)
  const pose = friend.root.getObjectByName('tail1').rotation.x
  assert.equal(meshes(hero.root)[0].geometry, meshes(friend.root)[0].geometry)
  animate(hero, 10, true)
  assert.notEqual(hero.root.getObjectByName('tail1').rotation.x, pose)
  assert.equal(friend.root.getObjectByName('tail1').rotation.x, pose)
  assert.equal(friend.root.getObjectByName(rotorName).visible, false)
})

test('skirt follows the stride and settles after a stop', () => {
  const hero = createHero(2),
    hem = hero.root.getObjectByName('skirt')
  animate(hero, 6.4, false)
  assert.ok(hem.scale.z > 1.1)
  assert.ok(hem.rotation.x < -0.1)
  animate(hero, 0, false)
  assert.ok(Math.abs(hem.scale.z - 1) < 0.001)
  assert.ok(Math.abs(hem.rotation.x) < 0.001)
})

test('robot indices are reserved for the separate robot factory', () => {
  for (const index of [0, 5]) assert.throws(() => createHero(index), RangeError)
})
test('each friend has a distinct resting gesture that releases during locomotion', () => {
  const hand = (hero, side) => hero.root.getObjectByName('hand' + side).getWorldPosition(new Vector3())
  const nobita = createHero(1)
  const start = hand(nobita, -1)
  nobita.update(1.32, 0.016, 0, false)
  assert.ok(hand(nobita, -1).y > start.y + 0.24)
  animate(nobita, 3.6, false)
  assert.ok(hand(nobita, -1).y < start.y + 0.17)
  const shizuka = createHero(2)
  assert.ok(hand(shizuka, -1).distanceTo(hand(shizuka, 1)) < 0.14)
  assert.ok(hand(shizuka, 1).z > 0.14)
  animate(shizuka, 6.4, false)
  assert.ok(hand(shizuka, -1).distanceTo(hand(shizuka, 1)) > 0.25)
  const gian = createHero(3)
  gian.update(1.32, 0.016, 0, false)
  assert.ok(hand(gian, -1).y > 1.07)
  const suneo = createHero(4)
  assert.ok(hand(suneo, 1).y > hand(suneo, -1).y + 0.2)
})

test('each animated trouser mesh has normalized weights, a stable waist and articulated cuffs', () => {
  for (const i of [1, 3, 4]) {
    const hero = createHero(i)
    const mesh = hero.root.getObjectByName('trousers')
    assert.ok(mesh.isSkinnedMesh)
    const { skinWeight, skinIndex, position } = mesh.geometry.attributes
    assert.equal(mesh.skeleton.bones.length, 5)
    for (let j = 0; j < position.count; j++) {
      const w = skinWeight.array.subarray(4 * j, 4 * j + 4)
      const ids = skinIndex.array.subarray(4 * j, 4 * j + 4)
      assert.ok(w.every((a) => a >= 0 && a <= 1))
      assert.ok(ids.every((a) => a < mesh.skeleton.bones.length))
      assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 0.00001)
      if (position.getY(j) > 0.02) assert.equal(w[0], 1)
    }
    const points = []
    for (let j = 0; j < 30; j++) {
      hero.update(j / 30, 1 / 30, 6.4, false)
      hero.root.updateMatrixWorld(true)
      const a = mesh.getVertexPosition(position.count - 1, new Vector3())
      const b = mesh.getVertexPosition(position.count / 2 - 1, new Vector3())
      points.push(a.z - b.z)
    }
    assert.ok(Math.max(...points) > 0.07 && Math.min(...points) < -0.07)
  }
})

test('blink replaces the open eyeballs with curved lids instead of squashing the glasses', () => {
  const hero = createHero(1)
  const { root } = hero
  const eyes = root.getObjectByName('eyes')
  const lids = root.getObjectByName('lids')
  const face = root.getObjectByName('head')
  const scale = face.scale.toArray()
  hero.update(2.19, 0.016, 0, false)
  assert.ok(eyes.position.z < 0.1 && lids.position.z > -0.01)
  hero.update(2.75, 0.016, 0, false)
  assert.ok(eyes.position.z > 0.2 && lids.position.z < -0.12)
  assert.deepEqual(face.scale.toArray(), scale)
})
