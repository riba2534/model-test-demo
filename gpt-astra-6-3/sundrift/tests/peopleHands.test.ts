import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3 } from 'three'
import { Game, newSave } from '../src/game'
import { makeHands, makeCrowd } from '../src/people'
import { articulation, legPose } from '../src/peoplePose'
import { motion } from '../src/street'

function fixture() {
  const scene = new Scene(),
    cam = new PerspectiveCamera(74, 16 / 9, 0.045, 1700)
  const crowd = makeCrowd(scene),
    hands = makeHands(scene, cam)
  const g = new Game(newSave(), [])
  g.fight.crowd.length = 0
  const frame = () => {
    g.time += 0.18
    crowd(g)
    hands(g)
    scene.updateMatrixWorld()
  }
  const batch = (id: string) => scene.getObjectByName('crowd.' + id) as InstancedMesh
  const glove = (side: string) => scene.getObjectByName(side + ' glove') as Mesh
  return { scene, cam, g, frame, batch, glove }
}

test('one view model at a time, in either camera and while driving', () => {
  const { scene, g, frame, batch } = fixture()
  const arms = scene.getObjectByName('First person')!
  g.firstPerson = true
  frame()
  assert(!arms.visible)
  assert.equal(batch('jacket').count, 0)
  g.startOnFoot()
  frame()
  assert(arms.visible)
  assert.equal(batch('jacket').count, 0)
  g.firstPerson = false
  frame()
  assert(!arms.visible)
  assert.equal(batch('jacket').count, 1)
})

test('fists track pitched cameras on both desktop and portrait screens; guard and punch are distinct', () => {
  const { cam, g, frame, glove } = fixture()
  g.startOnFoot()
  g.firstPerson = true
  const hand = glove('Right')
  const tip = new Vector3()
  for (const aspect of [0.53, 16 / 9]) {
    cam.aspect = aspect
    cam.updateProjectionMatrix()
    cam.position.set(-177, 1.7, -321)
    cam.rotation.set(-0.39, 0.89, 0)
    Object.assign(g.fight.hero, motion())
    frame()
    const rest = hand.position.clone()
    for (const side of ['Left', 'Right']) {
      const view = tip.set(0, 0.064, 0).applyMatrix4(glove(side).matrixWorld).project(cam)
      assert(Math.abs(view.x) < 1 && Math.abs(view.y) < 1 && view.z < 1)
      assert.equal(Math.sign(view.x), side === 'Left' ? -1 : 1)
    }
    Object.assign(g.fight.hero, { action: 'guard', fighting: true })
    frame()
    frame()
    assert(hand.position.y > rest.y + 0.096)
    Object.assign(g.fight.hero, { action: 'cross', progress: 0.48, side: 1 })
    frame()
    assert(hand.position.z < rest.z - 0.2)
    assert(Math.abs(hand.position.x) < Math.abs(rest.x) * 0.42)
  }
})

test('recover a single ball in each view after release, while opening the hand', () => {
  const { scene, g, frame, batch, glove } = fixture()
  g.startOnFoot()
  g.paintMode = true
  const ball = scene.getObjectByName('Paint ball')!
  for (const first of [false, true]) {
    g.firstPerson = first
    g.toss = 0
    frame()
    if (first) assert(ball.visible)
    assert.equal(batch('paintBall').count, first ? 0 : 1)
    const open = glove('Right').morphTargetInfluences![0]
    g.toss = 0.75
    frame()
    assert.equal(batch('paintBall').count, 0)
    if (first) {
      assert(!ball.visible)
      assert(glove('Right').morphTargetInfluences![0] > open)
    }
    g.toss = 0
    frame()
    if (first) assert(ball.visible)
    else assert.equal(batch('paintBall').count, 1)
  }
})

test('lateral and reverse movement change foot direction; jump raises the body but not the shadow', () => {
  const m = motion()
  m.phase = Math.PI / 2
  const hips = new Matrix4(),
    shoe = new Matrix4()
  function foot(stride: number, strafe: number) {
    const pose = { ...m, stride, strafe }
    const f = articulation(pose, 0, 0)
    hips.makeTranslation(f.hipX, f.hipY, f.hipZ)
    legPose(pose, f, 1, hips, new Matrix4(), new Matrix4(), shoe)
    return new Vector3().setFromMatrixPosition(shoe)
  }
  assert(foot(1, 0).z < -0.24)
  assert(foot(-1, 0).z > 0.24)
  assert(foot(0, 1).x > foot(0, -1).x + 0.15)
  const { g, frame, batch } = fixture()
  g.startOnFoot()
  const transform = new Matrix4()
  function height(id: string) {
    batch(id).getMatrixAt(0, transform)
    return transform.elements[13]
  }
  frame()
  const h = height('jacket'),
    base = height('shadow')
  Object.assign(g.fight.hero, { air: 0.5, lift: 1 })
  frame()
  assert(height('jacket') > h + 0.81)
  assert(Math.abs(height('shadow') - base) < 0.001)
  Object.assign(g.fight.hero, { air: undefined, lift: 0, landing: 1 })
  frame()
  assert(height('jacket') < h - 0.1)
  Object.assign(g.fight.hero, { landing: 0, crouch: 1 })
  frame()
  assert(height('jacket') < h - 0.26)
})
