import {
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  MeshBasicMaterial,
  type Scene,
} from 'three'
import { HALF_X, HALF_Z, type Arena } from './contract.ts'
import { boxes } from './layout.ts'
import { Batch } from './scenery/mesh.ts'
import { atlas, deckMap, steelMap } from './scenery/paint.ts'
import { cargo } from './scenery/cargo.ts'
import { ship } from './scenery/ship.ts'
import { distance, horizon, horizonColor, radar, sunDirection } from './scenery/horizon.ts'

export function createArena(scene: Scene, high: boolean): Arena {
  const sun = new DirectionalLight(0xffeed5, 2.58)
  sun.position.copy(sunDirection).multiplyScalar(61)
  sun.castShadow = high
  if (high) {
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 109 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = 0.028
    sun.shadow.bias = -0.00012
  }
  const fill = new DirectionalLight(0xd2eaff, 0.59)
  fill.position.set(1, 1, -1)
  scene.add(sun, fill, new HemisphereLight(0xd9ecff, 0xe1cebf, 1.95))
  scene.fog = new FogExp2(horizonColor, 0.0088)
  scene.background = horizonColor

  const deck = new Mesh(
    new PlaneGeometry(2 * HALF_X, 2 * HALF_Z).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ map: deckMap(high) }),
  )
  deck.receiveShadow = high
  deck.name = 'Weather deck'
  const solid = new Batch(true),
    panels = new Batch(),
    bulbs = new Batch(),
    coast = new Batch(true)
  for (const b of boxes) cargo(b, solid, panels)
  ship(solid, panels, bulbs)
  distance(coast)

  const finish = new MeshLambertMaterial({ vertexColors: true, map: steelMap(high) })
  finish.color.setScalar(1.16)
  const hardware = new Mesh(solid.finish(), finish)
  const painted = new Mesh(panels.finish(), new MeshLambertMaterial({ vertexColors: true, map: atlas(high) }))
  for (const m of [hardware, painted]) {
    m.receiveShadow = high
    m.castShadow = high
  }
  const lights = new Mesh(bulbs.finish(), new MeshBasicMaterial({ vertexColors: true }))
  scene.add(deck, hardware, painted, lights, new Mesh(coast.finish(), finish))

  const clock = horizon(scene)
  const scanner = radar(scene)
  return {
    update(_dt, time) {
      clock.value = time
      scanner.rotation.y = time * 0.88
    },
  }
}
