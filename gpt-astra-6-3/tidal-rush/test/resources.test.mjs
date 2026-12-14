import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, MeshBasicMaterial, GridHelper } from 'three'
import { fadeGhost, free } from '../src/resources.ts'

test('ghost keeps wheels sharing the body material and hides light spill', () => {
  const finish = new MeshBasicMaterial()
  const body = new Mesh(undefined, finish)
  const wheel = new Mesh(undefined, finish)
  const light = new Mesh(undefined, new MeshBasicMaterial({ transparent: true }))
  const root = new Group().add(body, wheel, light)
  fadeGhost(root)
  assert(body.visible && wheel.visible)
  assert(!light.visible)
  assert(finish.transparent && finish.opacity < 1)
})
test('leaving the garage releases the grid geometry and material', () => {
  const grid = new GridHelper(10, 10)
  let disposed = 0
  for (const obj of [grid.geometry, grid.material]) obj.addEventListener('dispose', () => disposed++)
  free(grid)
  assert.equal(disposed, 2)
})
