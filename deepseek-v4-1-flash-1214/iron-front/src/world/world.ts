import * as THREE from 'three'
import type { Quality } from '../config.ts'
import type { WorldHandle } from '../contracts.ts'
import { buildBuildings } from './buildings.ts'
import { buildBridges } from './bridge.ts'
import { buildProps } from './props.ts'
import { buildSky, SUN_DIRECTION } from './sky.ts'
import { buildTerrain } from './terrain.ts'
import { createWorldTextures, disposeWorldTextures } from './textures.ts'
import { buildVegetation } from './vegetation.ts'
import { buildWater } from './water.ts'

export function buildWorld(scene: THREE.Scene, quality: Quality): WorldHandle {
  const tex = createWorldTextures(SUN_DIRECTION)
  const sky = buildSky(scene, quality, tex.env)
  const terrain = buildTerrain(tex, quality)
  const water = buildWater(tex)
  const vegetation = buildVegetation(tex, quality)
  const buildings = buildBuildings(tex)
  const bridges = buildBridges(tex)
  const props = buildProps(tex)

  const world = new THREE.Group()
  world.name = 'iron-front-world'
  world.add(terrain.mesh)
  world.add(water.mesh)
  world.add(vegetation.group)
  world.add(buildings.group)
  world.add(bridges.group)
  world.add(props.group)
  scene.add(world)

  let currentQuality: Quality = quality
  let disposed = false

  return {
    update(_dt, time, camera) {
      if (disposed) return
      sky.update(_dt, time, camera)
      water.update(time)
      vegetation.update(time, camera)
      buildings.update(time)
      props.update(time)
    },
    setQuality(q) {
      if (disposed || q === currentQuality) return
      currentQuality = q
      sky.setQuality(q)
      terrain.setQuality(q)
      vegetation.setQuality(q)
    },
    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(world)
      props.dispose()
      bridges.dispose()
      buildings.dispose()
      vegetation.dispose()
      water.dispose()
      terrain.dispose()
      sky.dispose()
      disposeWorldTextures(tex)
    },
  }
}
