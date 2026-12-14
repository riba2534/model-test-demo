import type { WorldFactory } from './types'
import { Batch } from './world/mesh'
import { createSky } from './world/sky'
import { createRoad, courseProps } from './world/road'
import { createRoadside } from './world/roadside'
import { createLandscape } from './world/scenery'

export const createWorld: WorldFactory = (scene, track) => {
  const solid = new Batch(),
    accent = new Batch()
  const ocean = createSky(scene, track.theme)
  const props = courseProps(track)
  createRoadside(scene, track, solid, accent, props)
  createRoad(scene, track, solid, accent, props)
  const landmarks = createLandscape(scene, track, solid, accent)
  solid.build(scene, true)
  accent.build(scene)
  return {
    update(t) {
      ocean(t)
      landmarks(t)
    },
  }
}
