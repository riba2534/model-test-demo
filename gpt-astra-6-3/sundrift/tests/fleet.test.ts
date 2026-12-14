import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scene, InstancedMesh, Matrix4, Mesh, Vector3, PerspectiveCamera, Raycaster } from 'three'
import { craft, waterY } from '../src/bay'
import { Game, newSave } from '../src/game'
import { makeFleet } from '../src/fleet'
import { bars } from '../src/fleetRig'
import { makeHands, makeCrowd } from '../src/people'

function rig() {
  const scene = new Scene(),
    cam = new PerspectiveCamera(74, 16 / 9, 0.045, 800)
  const fleet = makeFleet(scene),
    people = makeCrowd(scene),
    hands = makeHands(scene, cam)
  const g = new Game(newSave(), [])
  g.startOnFoot()
  g.fight.crowd.length = 0
  const sea = g.sea,
    boat = sea.boat
  Object.assign(boat, craft(104, 12))
  Object.assign(g.walker, { x: 105, z: 12 })
  const frame = (night = false) => {
    g.time += 0.05
    fleet(g, night)
    people(g)
    hands(g)
    scene.updateMatrixWorld()
  }
  const mesh = (name: string) => scene.getObjectByName(name) as Mesh
  const batch = (part: string) => mesh('crowd.' + part) as InstancedMesh
  function bone(name: string, id = 0) {
    const m = new Matrix4()
    batch(name).getMatrixAt(id, m)
    return m
  }
  return { g, boat, sea, frame, bone, batch, mesh, cam }
}

test('the moored craft follows local swells, then reuses the same hull after culling', () => {
  const { g, boat, mesh, frame } = rig()
  g.walker.x = -303
  frame()
  assert(!mesh('Jet 0'))
  g.walker.x = 96
  frame()
  const jet = mesh('Jet 0')
  assert.equal(jet.position.y, waterY(boat.x, boat.z, g.time))
  assert.equal(jet.children.length, 5)
  for (const part of jet.children as Mesh[]) {
    const geo = part.geometry
    assert(geo.getAttribute('position').array.every(Number.isFinite))
    assert(geo.getAttribute('normal').array.every(Number.isFinite))
    assert(geo.getAttribute('color').array.every(Number.isFinite))
  }
  g.walker.x = -303
  frame()
  assert(!jet.visible)
  g.walker.x = 93
  frame()
  assert(jet.visible)
  assert.equal(jet, mesh('Jet 0'))
})

test('banked turns and landings keep both hands on the grips and shoes in the footwells', () => {
  const { sea, boat, frame, bone, mesh, batch, g } = rig()
  sea.riding = true
  for (const steer of [-1, 0, 1])
    for (const speed of [0, 24, 36])
      for (const lift of [0, 1.8]) {
        Object.assign(boat, {
          steer,
          speed,
          lift,
          bank: steer * 0.42,
          pitch: 0.34,
          yaw: -2.23,
          splash: Number(lift === 0 && speed === 36),
        })
        frame()
        assert.equal(batch('shadow').count, 0)
        assert.equal(batch('windbreaker').count, 1)
        assert.equal(batch('cuff').count, 2)
        const hull = mesh('Jet 0'),
          helm = mesh('Helm')
        assert.equal(hull.position.y, waterY(boat.x, boat.z, g.time) + lift)
        assert.equal(Math.sign(helm.rotation.y), steer)
        for (let i = 0; i < 2; i++) {
          const s = i * 2 - 1
          const wrist = new Vector3(0, -0.063, 0).applyMatrix4(bone('cuff', i))
          const grip = new Vector3(s * bars.span, 0, bars.reach).applyMatrix4(helm.matrixWorld)
          assert(wrist.distanceTo(grip) < 0.001)
          const sole = hull.worldToLocal(new Vector3().setFromMatrixPosition(bone('shoe', 2 * i)))
          assert(sole.distanceTo(new Vector3(s * 0.38, 0.219, 0.255)) < 0.001)
        }
      }
})

test('first person uses the actual handlebars, has a clear speed display and no duplicate fists', () => {
  const { g, cam, boat, batch, mesh, frame } = rig()
  g.sea.riding = g.firstPerson = true
  frame()
  assert.equal(batch('windbreaker').count, 0)
  assert.equal(batch('lens').count, 0)
  assert.equal(batch('cuff').count, 2)
  assert(!mesh('First person').visible)
  const jet = mesh('Jet 0'),
    panel = mesh('Instruments')
  cam.position.set(0, 1.43, -0.075).add(jet.position)
  cam.rotation.x = -0.15
  cam.updateMatrixWorld()
  const target = new Vector3(0, 0.043, 0).applyMatrix4(panel.matrixWorld)
  for (const aspect of [16 / 9, 0.55]) {
    cam.aspect = aspect
    cam.updateProjectionMatrix()
    const view = target.clone().project(cam)
    assert(view.y < -0.25 && view.y > -0.99 && Math.abs(view.x) < 0.6)
  }
  const ray = new Raycaster(cam.position, target.sub(cam.position).normalize())
  assert.equal(ray.intersectObject(jet, true)[0]?.object, panel)
  const leds = panel.geometry.getAttribute('color').array
  const rest = leds.slice()
  boat.speed = 31
  frame()
  assert.notDeepEqual(leds, rest)
  const moving = leds.slice()
  g.sea.energy = 0.1
  frame(true)
  assert.notDeepEqual(leds, moving)
})

test('each race entry gets one rider, and cancelled and distant rivals disappear', () => {
  const { sea, frame, batch, mesh } = rig()
  sea.riding = true
  sea.rivals = [craft(105, 33), craft(108, -4), craft(112, 18)]
  frame()
  assert.equal(batch('lens').count, 4)
  assert(mesh('Jet 3').visible)
  sea.rivals[2].x = 411
  frame()
  assert.equal(batch('lens').count, 3)
  assert(!mesh('Jet 3').visible)
  sea.rivals = []
  frame()
  assert.equal(batch('lens').count, 1)
  assert(!mesh('Jet 2').visible)
  assert(!mesh('Jet 1').visible)
})

test('the swimmer keeps eyes over the wave, alternates strokes and follows travel yaw', () => {
  const { g, sea, frame, bone, batch, mesh } = rig()
  sea.swimming = true
  Object.assign(sea, { swimYaw: Math.PI / 2 })
  g.walker.yaw = 0
  let reach = -1
  for (const speed of [0, 1, 2, 5])
    for (let i = 0; i <= 24; i++) {
      g.walker.speed = speed
      g.fight.hero.phase = (i * Math.PI) / 12
      frame()
      assert.equal(batch('shadow').count, 0)
      const wave = waterY(g.walker.x, g.walker.z, g.time)
      const eyes = new Vector3(0, 0.116, -0.11).applyMatrix4(bone('face'))
      assert(eyes.y > wave + 0.018 && eyes.y < wave + 0.222)
      const hip = new Vector3().setFromMatrixPosition(bone('waist'))
      if (!speed) assert(hip.y < wave - 0.43)
      if (speed === 5) {
        assert(eyes.x < hip.x - 0.42)
        const a = new Vector3().setFromMatrixPosition(bone('cuff', 0))
        const b = new Vector3().setFromMatrixPosition(bone('cuff', 1))
        if (!i) reach = a.x - b.x
        if (i === 12) assert(reach * (a.x - b.x) < -0.7)
      }
    }
  g.firstPerson = true
  frame()
  const glove = mesh('Right glove')
  assert(mesh('First person').visible)
  assert.equal(batch('windbreaker').count, 0)
  assert(glove.morphTargetInfluences![0] > 0.85)
  const entry = glove.position.clone()
  g.fight.hero.phase = Math.PI
  frame()
  assert(glove.position.z > entry.z + 0.32)
  sea.swimming = false
  frame()
  assert(glove.morphTargetInfluences![0] < 0.2)
})
