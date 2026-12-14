import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Mesh, MeshStandardMaterial, type BufferGeometry } from 'three'
import { buildCar } from '../src/cars'
import type { Vehicle, CarType } from '../src/world'

const models: CarType[] = ['sport', 'sedan', 'taxi', 'suv', 'police']
const paint = ({ root }: Vehicle) => root.getObjectByName('paint') as Mesh<BufferGeometry, MeshStandardMaterial>

test('five silhouettes have finite geometry, wheels on asphalt and bounded mesh cost', () => {
  for (const type of models)
    for (const hero of [true, false]) {
      const car = buildCar(type, undefined, hero)
      car.root.updateMatrixWorld()
      const bounds = new Box3()
      let triangles = 0,
        calls = 0
      car.root.traverseVisible((o) => {
        if (!(o instanceof Mesh)) return
        calls++
        triangles += o.geometry.index!.count / 3
        for (const attr of ['position', 'normal'])
          assert(o.geometry.attributes[attr].array.every(Number.isFinite))
        if (!o.material.transparent) bounds.union(new Box3().setFromObject(o))
      })
      assert(calls <= (hero ? 20 : 9), type + ' batches')
      assert(triangles <= (hero ? 26000 : 6500), type + ' triangle budget')
      assert(bounds.min.z < -2.25 && bounds.max.z > 2.25)
      assert(bounds.min.x >= -1.2 && bounds.max.x <= 1.2)
      assert(Math.abs(bounds.min.y) < 0.002)
      assert(bounds.max.y > 1.2 && bounds.max.y < 1.8)
    }
})
test('geometry is shared while paint and controls are isolated', () => {
  const a = buildCar('sport', undefined, true),
    b = buildCar('sport', 0x314159, true)
  assert.equal(paint(a).geometry, paint(b).geometry)
  assert.notEqual(paint(a).material, paint(b).material)
  assert.equal(paint(a).material.color.getHex(), 0xff410c)
  assert.equal(paint(b).material.color.getHex(), 0x314159)
  b.update(0.05, 25, 1, false, true, 1)
  assert.equal(b.root.getObjectByName('boost')!.visible, true)
  assert.equal(a.root.getObjectByName('boost')!.visible, false)
  assert.equal(paint(a).parent!.rotation.z, 0)
  assert(paint(b).parent!.rotation.z < 0)
  const front = b.root.children.filter((o) => o.position.z < -1)
  assert.equal(front.length, 2)
  for (const hub of front) {
    assert(hub.rotation.y > 0)
    assert(hub.children[0].rotation.x < 0)
  }
  b.update(0.2, 17, 0, true, false, 1.2)
  assert.equal(b.root.getObjectByName('boost')!.visible, false)
  assert(paint(b).parent!.rotation.x < 0)
})
test('police light phases alternate, brake lamps respond to controls', () => {
  const car = buildCar('police')
  const brightness = () => {
    const values: number[] = []
    car.root.traverseVisible((o) => {
      if (o instanceof Mesh) values.push(o.material.color.r)
    })
    return values
  }
  car.update(0.01, 0, 0, false, false, 0)
  const first = brightness()
  car.update(0.01, 0, 0, false, false, 0.2)
  const second = brightness()
  assert.equal(second.filter((v, i) => v !== first[i]).length, 2)
  car.update(0.01, 0, 0, true, false, 0.2)
  assert.equal(brightness().filter((v, i) => v > second[i]).length, 1)
})
