import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Mesh, Raycaster, Scene, Vector2 } from 'three'
import type { Actor } from '../src/contract.ts'
import { GEAR } from '../src/contract.ts'
import { createModels } from '../src/models.ts'

function sample() {
  const scene = new Scene()
  const model = createModels(scene)
  const player: Actor = {
    id: 0,
    team: 0,
    name: 'P',
    x: 0,
    y: 0,
    z: 0,
    hp: 100,
    yaw: 0,
    pitch: 0,
    speed: 0,
    slot: 0,
    kills: 0,
    deaths: 0,
    streak: 0,
    respawn: 0,
    shield: 0,
    crouch: false,
    eyeHeight: 1.58,
    flash: 0,
  }
  const enemy: Actor = { ...player, id: 1, team: 1, yaw: Math.PI, z: -5 }
  const team: Actor = { ...player, id: 2, x: 1 }
  let ticks = 0
  function frame(count = 1, aim = 0, progress = -1) {
    for (let k = 0; k < count; k++) model.update([player, enemy, team], 1 / 60, aim, progress, ticks++ / 60)
    model.fpScene.updateMatrixWorld()
    model.fpCamera.updateMatrixWorld()
    scene.updateMatrixWorld()
  }
  frame()
  return { ...model, scene, player, enemy, frame }
}

test('switching equipment keeps one visible model, hides it during scope and death', () => {
  const { player, frame, fpScene } = sample()
  const visible = () => GEAR.filter((g) => fpScene.getObjectByName(g.name)?.visible).map((g) => g.name)
  assert.deepEqual(visible(), ['VX-7'])
  player.slot = 1
  frame(15)
  assert.deepEqual(visible(), ['LANCE'])
  frame(10, 1)
  assert.deepEqual(visible(), [])
  player.slot = 2
  frame()
  assert.deepEqual(visible(), ['K-12'])
  player.hp = 0
  frame()
  assert.deepEqual(visible(), [])
  player.hp = 100
  frame()
  assert.deepEqual(visible(), ['K-12'])
})

test('the center reticle has a clear view while stationary and focused', () => {
  const { player, frame, fpScene, fpCamera } = sample()
  const ray = new Raycaster()
  for (const aspect of [16 / 9, 4 / 3, 19.5 / 9, 9 / 16]) {
    fpCamera.aspect = aspect
    fpCamera.updateProjectionMatrix()
    ray.setFromCamera(new Vector2(0, 0), fpCamera)
    for (const slot of [0, 1, 2] as const) {
      player.slot = slot
      const group = fpScene.getObjectByName(GEAR[slot].name)!
      for (const aim of [0, 1]) {
        frame(16, aim)
        if (!group.visible) continue
        const hits = ray.intersectObject(group).filter((hit) => hit.object.parent?.visible)
        assert.equal(hits.length, 0, GEAR[slot].name + ' ' + aspect + ' ' + aim)
      }
    }
  }
})

test('pulse, support arm and movement respond without allocating another mesh', () => {
  const { player, frame, fpScene } = sample()
  const gear = fpScene.getObjectByName('VX-7')!
  const arm = gear.getObjectByName('glove')!
  const flash = gear.getObjectByName('arc')!.parent!
  const pose = gear.position.clone()
  assert.equal(flash.visible, false)
  player.flash = 1
  frame()
  assert.equal(flash.visible, true)
  assert.ok(gear.position.z > pose.z)
  player.flash = 0
  frame(15, 0, 0.5)
  assert.equal(flash.visible, false)
  assert.ok(arm.position.length() > 0.1)
  player.speed = 5.5
  frame(28)
  assert.equal(arm.position.length(), 0)
  assert.notEqual(gear.position.x, pose.x)
  assert.equal(gear.getObjectByName('glove'), arm)
})

test('third-person poses follow the simulation, settle on deck and reset on respawn', () => {
  const { scene, enemy, frame } = sample()
  assert.equal(scene.children.length, 2)
  const body = scene.getObjectByName('operator-1')!
  const helmet = body.getObjectByName('helmet')!
  const top = () => new Box3().setFromObject(helmet, true).max.y
  assert.ok(top() > 1.7 && top() < 1.86)
  let count = 0
  body.traverseVisible((o) => {
    if (o instanceof Mesh) count++
  })
  assert.ok(count <= 9)
  enemy.x = 7
  enemy.crouch = true
  frame(30)
  assert.equal(body.position.x, 7)
  assert.ok(top() > 1.1 && top() < 1.3)
  enemy.hp = 0
  enemy.respawn = 2
  frame(30)
  assert.ok(top() < 0.68)
  enemy.respawn = 0.5
  frame()
  assert.equal(body.visible, false)
  enemy.hp = 100
  enemy.crouch = false
  frame(30)
  assert.equal(body.visible, true)
  assert.ok(top() > 1.7)
  assert.equal(scene.children.length, 2)
})

test('spawn protection and equipment silhouettes follow each opponent independently', () => {
  const { scene, enemy, frame } = sample()
  const body = scene.getObjectByName('operator-1')!
  const light = body.getObjectByName('light')!
  const shield = body.getObjectByName('shield')!
  const depths = new Set<number>()
  enemy.shield = 1.8
  for (const slot of [0, 1, 2] as const) {
    enemy.slot = slot
    frame()
    assert.equal(shield.visible, true)
    depths.add(light.position.z)
  }
  assert.equal(depths.size, 3)
  enemy.shield = 0
  frame()
  assert.equal(shield.visible, false)
})
