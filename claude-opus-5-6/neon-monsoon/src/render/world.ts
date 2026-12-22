import * as THREE from 'three'
import type { Track } from '../game/track.ts'
import { City } from './city.ts'
import { Fx } from './fx.ts'
import { siteOf, type Landmark } from './landmarks.ts'
import type { Quality } from './pipeline.ts'
import { RoadView } from './road.ts'
import { shared } from './shared.ts'
import type { Sky } from './sky.ts'
import type { Baked } from './textures.ts'

/** 一条赛道的全部景物。切赛道或改画质时整体重建 */
export class World {
  readonly scene = new THREE.Scene()
  readonly track: Track
  readonly city: City
  readonly road: RoadView
  readonly fx: Fx
  readonly landmark: Landmark

  constructor(track: Track, tex: Baked, q: Quality, sky: Sky) {
    this.track = track
    this.applyTheme()
    const site = siteOf(track)
    this.city = new City(track, tex, { density: q.density, atlas: q.atlas, site })
    this.road = new RoadView(track, tex, q.ssr)
    this.fx = new Fx(track, q.rain)
    this.landmark = site.build(this.road)
    this.scene.add(this.city.group, this.road.group, this.landmark.group, this.fx.group, sky.mesh)
  }

  applyTheme() {
    const t = this.track.def.theme
    shared.uFogLow.value.set(t.fogLow); shared.uFogHigh.value.set(t.fogHigh); shared.uSkyGlow.value.set(t.skyGlow)
    shared.uNeonA.value.set(t.neon[0]); shared.uNeonB.value.set(t.neon[1]); shared.uNeonC.value.set(t.neon[2])
    shared.uFogDensity.value = t.fogDensity
    shared.uRain.value = Math.min(1, t.rain)
  }

  dispose() {
    this.city.dispose(); this.road.dispose(); this.fx.dispose(); this.landmark.dispose()
    this.scene.clear()
  }
}
