/** 东方样式的大金字塔：塔身、塔顶平台与全部陈设 */
import { Box3, Frustum, Group, InstancedMesh, Matrix4, Mesh, type Camera, type Object3D } from 'three'
import { G } from '../render/shared.ts'
import { buildBody } from './body.ts'
import { DING_RIM, ding } from './ding.ts'
import { buildFire, fireGlow, fireLights } from './fire.ts'
import { Geo, type V3 } from './geo.ts'
import { S, TOWER_LIGHT } from './glsl.ts'
import { animateInstruments, buildInstruments } from './instruments.ts'
import { kitMaterial } from './kit.ts'
import { TOP, anchors, heightAt } from './layout.ts'
import { buildFloor, buildTop } from './platform.ts'
import { buildScatter } from './scatter.ts'
import { beast, bird, dragonHead } from './statues.ts'
import { patterns } from './tex.ts'
import { PYRAMID, type Monument } from './types.ts'

/** 供塔上人物等其他材质使用：把 TOWER_GLSL 拼进 fragmentHead，uniforms 并入 TOWER_UNIFORMS，再写 `s.emissive+=s.albedo*brazierLight(P,s.N);` */
export const TOWER_GLSL = TOWER_LIGHT
export const TOWER_UNIFORMS = { uBrazier: S.uBrazier, uCrack: S.uCrack }

const H = PYRAMID.height

const frustum = new Frustum(), pv = new Matrix4()
let seen: Camera | null = null, stamp = -1
/** 逐相机按包围盒剔除。台体很大，包围球几乎总与日影的近级联相交，盒子则能挡掉大半重复绘制 */
function cull(m: Mesh, pad = 0): void {
  const box = new Box3(), g = m.geometry, inst = m as InstancedMesh, one = new Matrix4(), b = new Box3()
  g.computeBoundingBox()
  if (inst.isInstancedMesh) for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, one); box.union(b.copy(g.boundingBox!).applyMatrix4(one)) } else box.copy(g.boundingBox!)
  box.expandByScalar(pad)
  m.frustumCulled = false
  m.onBeforeRender = (renderer, _s, camera) => {
    if (camera !== seen || renderer.info.render.frame !== stamp) { seen = camera; stamp = renderer.info.render.frame; frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth) }
    g.setDrawRange(0, S.uCrack.value > 0 || frustum.intersectsBox(box) ? Infinity : 0)
  }
}

export function buildMonument(): Monument {
  patterns()
  const group = new Group(); group.name = 'monument'
  const add = <O extends Object3D>(o: O, name = o.name): O => { o.name = name; group.add(o); return o }
  const shadow = (m: Mesh): Mesh => { m.castShadow = true; return m }

  const body = buildBody()
  add(body.group, 'body')
  const floor = new Geo(30000, true); buildFloor(floor)
  add(shadow(new Mesh(floor.build(), body.material)), 'floor')

  const kit = kitMaterial(), cloth = kitMaterial(true)
  const lion = beast(), head = dragonHead()
  const topGeo = new Geo(150000), { lamps, torches, sconces } = buildTop(topGeo, lion, bird())
  const top = add(shadow(new Mesh(topGeo.build(), kit)), 'top')
  const toolGeo = new Geo(120000); buildInstruments(toolGeo, head)
  const tools = add(shadow(new Mesh(toolGeo.build(), kit)), 'instruments')

  const lots = buildScatter(kit, cloth, lion)
  for (const m of [lots.fine, lots.coarse, lots.towers, lots.backTowers, lots.colossi, lots.beasts, lots.chis, lots.bowls]) add(m)

  // 四鼎按远近切换精细度
  const hi = add(new InstancedMesh(ding(true), kit, 4), 'ding-fine'), lo = add(new InstancedMesh(ding(false), kit, 4), 'ding-coarse')
  const dingAt = TOP.dings.map(([x, z]) => new Matrix4().makeRotationY(Math.atan2(-x, -z)).setPosition(x, H + TOP.dingBase.rise, z))
  for (const m of [hi, lo]) { m.castShadow = true; m.frustumCulled = false }
  let split = -1

  const mouths: V3[] = TOP.dings.map(([x, z]) => [x, H + TOP.dingBase.rise + DING_RIM - 0.45, z])
  const fires = buildFire(mouths, [...[...torches, ...sconces].map(p => [p, 1.5] as [V3, number]), ...lamps.map(p => [p, -0.2] as [V3, number]), ...lots.bowlFire])
  for (const m of fires) add(m)
  const nearOnly = [top, tools, lots.fine, lots.chis]
  body.group.traverse(o => { if ((o as Mesh).isMesh) cull(o as Mesh, 1) })
  for (const m of [top, tools, group.getObjectByName('floor') as Mesh, lots.fine, lots.coarse, lots.towers, lots.backTowers, lots.colossi, lots.beasts, lots.chis, lots.bowls]) cull(m, 3)

  return {
    group, heightAt, anchors: anchors(),
    update(time, _dt, state) {
      S.uCrack.value = state.crack; S.uFire.value = state.fire; S.uBrazier.value = state.torch
      animateInstruments(time)
      fireGlow(state.torch)
      fireLights(time, mouths, torches, state.fire, state.torch)
      const cam = G.uCam.value, d = Math.hypot(cam.x, cam.y - H, cam.z)
      for (const o of nearOnly) o.visible = d < 1500
      lots.bowls.visible = d < 1100
      // 台沿都在同一条斜线上：相机落在某面斜线之下时看不见该面，不画细部，由内核代为遮光
      const k = (PYRAMID.base - PYRAMID.top) / H
      body.faces.forEach((list, f) => { const s = [-cam.z, cam.x, cam.z, -cam.x][f] + cam.y * k; for (const m of list) m.visible = s > PYRAMID.base - 14 || state.crack > 0 })
      let mask = 0
      TOP.dings.forEach(([x, z], i) => { if (Math.hypot(cam.x - x, cam.y - H - 3, cam.z - z) < 26) mask |= 1 << i })
      if (mask !== split) {
        split = mask; hi.count = lo.count = 0
        dingAt.forEach((m, i) => { const o = mask & (1 << i) ? hi : lo; o.setMatrixAt(o.count++, m) })
        for (const o of [hi, lo]) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true }
      }
    },
  }
}
