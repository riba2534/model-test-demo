import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createTankView } from '../src/tanks/tankView.ts'
import { VEHICLES, ALLY_BOT_LINEUP, ENEMY_LINEUP } from '../src/data/tanks.ts'
import type { Quality } from '../src/config.ts'
import type { TankSpec, VehicleId } from '../src/data/tanks.ts'
import type { TankState } from '../src/types.ts'
import type { TankView } from '../src/contracts.ts'
import { groundHeightAt, groundNormalAt } from '../src/world/heightfield.ts'
import { SPAWNS } from '../src/world/mapLayout.ts'

const FLAT_X = SPAWNS.ally[3].x
const FLAT_Z = SPAWNS.ally[3].z

function makeState(spec: TankSpec, overrides: Partial<TankState> = {}): TankState {
  const x = overrides.x ?? FLAT_X
  const z = overrides.z ?? FLAT_Z
  return {
    id: 0,
    team: 'ally',
    spec,
    name: 'test',
    slot: 0,
    isPlayer: true,
    alive: true,
    deathTime: 0,
    x,
    y: groundHeightAt(x, z),
    z,
    yaw: 0,
    turretYaw: 0,
    gunPitch: 0,
    speed: 0,
    yawRate: 0,
    hp: spec.hp,
    maxHp: spec.hp,
    reload: 0,
    reloadTotal: 1,
    shell: 'AP',
    ammo: { ...spec.ammo },
    dispersion: 0,
    modules: { engine: false, track: false, gun: false, ammo: false, optics: false },
    repairCooldown: 0,
    repairCharges: 2,
    spottedByPlayer: true,
    isSpotted: false,
    inBush: false,
    lastFireTime: 0,
    lastHitTime: 0,
    kills: 0,
    damageDealt: 0,
    damageBlocked: 0,
    assisted: 0,
    shotsFired: 0,
    shotsHit: 0,
    pens: 0,
    ...overrides,
  }
}

function collectMeshes(view: TankView): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  view.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh)
  })
  return meshes
}

function findMesh(view: TankView, name: string): THREE.Mesh {
  let found: THREE.Mesh | null = null
  view.root.traverse((o) => {
    if (o.name === name && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh
  })
  assert.ok(found, `mesh ${name} exists`)
  return found as THREE.Mesh
}

function triangleCount(mesh: THREE.Mesh): number {
  const geo = mesh.geometry
  const base = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3
  if ((mesh as THREE.InstancedMesh).isInstancedMesh) return base * (mesh as THREE.InstancedMesh).count
  return base
}

test('all six vehicles build within draw-call and triangle budgets', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 2)
    const meshes = collectMeshes(view)
    assert.ok(meshes.length <= 12, `${spec.id} draw calls ${meshes.length} <= 12`)
    let tris = 0
    for (const m of meshes) tris += triangleCount(m)
    assert.ok(tris > 5000, `${spec.id} has real geometry (${tris})`)
    assert.ok(tris <= 60000, `${spec.id} triangles ${tris} <= 60000`)
    view.dispose()
  }
})

test('merged geometries are finite, indexed and well-formed', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 1)
    for (const m of collectMeshes(view)) {
      const g = m.geometry
      const pos = g.attributes.position
      const nor = g.attributes.normal
      const uv = g.attributes.uv
      const col = g.attributes.color
      assert.ok(pos && nor && uv && col, `${spec.id} ${m.name} has attributes`)
      assert.ok(g.index, `${spec.id} ${m.name} indexed`)
      for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 73))) {
        assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)))
        assert.ok(Number.isFinite(nor.getX(i)) && Number.isFinite(nor.getY(i)) && Number.isFinite(nor.getZ(i)))
        assert.ok(Number.isFinite(uv.getX(i)) && Number.isFinite(uv.getY(i)))
        assert.ok(Number.isFinite(col.getX(i)))
      }
      const idx = g.index!
      for (let i = 0; i < idx.count; i += Math.max(1, Math.floor(idx.count / 53))) {
        assert.ok(idx.getX(i) >= 0 && idx.getX(i) < pos.count)
      }
    }
    view.dispose()
  }
})

test('hull and turret silhouettes align with TankSpec hitboxes and dimensions', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 2)
    const hull = findMesh(view, 'hull')
    hull.geometry.computeBoundingBox()
    const hb = hull.geometry.boundingBox!
    const halfW = spec.dimensions.width / 2
    const halfL = spec.dimensions.length / 2
    assert.ok(hb.max.x <= halfW + 0.06 && hb.min.x >= -halfW - 0.06, `${spec.id} hull width ${hb.min.x}..${hb.max.x}`)
    assert.ok(hb.max.z <= halfL + 0.18 && hb.min.z >= -halfL - 0.18, `${spec.id} hull length ${hb.min.z}..${hb.max.z}`)
    assert.ok(hb.min.y >= 0.25 && hb.min.y <= 0.45, `${spec.id} hull bottom ${hb.min.y}`)
    assert.ok(hb.max.y <= spec.dimensions.height + 0.12, `${spec.id} hull top ${hb.max.y}`)
    // hull armor spans its hitbox footprint
    const hh = spec.hitbox.hull
    assert.ok(Math.abs(hb.max.x - hb.min.x) >= spec.dimensions.width - 0.25, `${spec.id} fenders/tracks reach full width`)
    assert.ok(hb.max.z >= hh.cz + hh.sz / 2 - 0.3 && hb.min.z <= hh.cz - hh.sz / 2 + 0.3)

    let turret: THREE.Mesh | null = null
    view.root.traverse((o) => {
      if (o.name === 'turret' && (o as THREE.Mesh).isMesh) turret = o as THREE.Mesh
    })
    if (turret) {
      ;(turret as THREE.Mesh).geometry.computeBoundingBox()
      const tb = (turret as THREE.Mesh).geometry.boundingBox!
      const th = spec.hitbox.turret
      const tolX = 0.16
      const tolZ = 0.2
      const tolY = 0.15
      assert.ok(Math.abs(tb.max.x) <= th.sx / 2 + tolX && Math.abs(tb.min.x) <= th.sx / 2 + tolX, `${spec.id} turret width`)
      // turret geometry is stored relative to turretPivotZ; hitbox cz is also measured there
      const relCz = th.cz - spec.hitbox.turretPivotZ
      assert.ok(tb.max.z <= relCz + th.sz / 2 + tolZ && tb.min.z >= relCz - th.sz / 2 - tolZ, `${spec.id} turret length ${tb.min.z}..${tb.max.z}`)
      assert.ok(tb.max.y <= th.cy + th.sy / 2 + tolY, `${spec.id} turret roof ${tb.max.y}`)
      assert.ok(tb.min.y <= th.cy - th.sy / 2 + 0.08, `${spec.id} turret base ${tb.min.y}`)
    }
    view.dispose()
  }
})

test('muzzle anchor matches spec at rest and follows yaw / elevation', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 2)
    const st = makeState(spec)
    view.update(st, 1 / 60, 0)
    const mu = new THREE.Vector3()
    view.getMuzzleWorldPosition(mu)
    assert.ok(Math.abs(mu.x - st.x) < 1e-4, `${spec.id} muzzle x`)
    assert.ok(Math.abs(mu.y - (st.y + spec.hitbox.muzzle.y)) < 1e-4, `${spec.id} muzzle y`)
    assert.ok(Math.abs(mu.z - (st.z + spec.hitbox.muzzle.z)) < 1e-4, `${spec.id} muzzle z`)

    // with hull yaw the anchor stays at the rotated spec position
    const yaw = 0.9
    const stYaw = makeState(spec, { yaw })
    view.update(stYaw, 1 / 60, 0.1)
    view.getMuzzleWorldPosition(mu)
    assert.ok(Math.abs(mu.x - (st.x + Math.sin(yaw) * spec.hitbox.muzzle.z)) < 1e-3)
    assert.ok(Math.abs(mu.z - (st.z + Math.cos(yaw) * spec.hitbox.muzzle.z)) < 1e-3)
    assert.ok(Math.abs(mu.y - (st.y + spec.hitbox.muzzle.y)) < 1e-3)

    // gun elevation raises the muzzle and shortens its forward reach
    const stPitch = makeState(spec, { gunPitch: 0.3 })
    view.update(stPitch, 1 / 60, 0.2)
    view.getMuzzleWorldPosition(mu)
    assert.ok(mu.y > st.y + spec.hitbox.muzzle.y + 0.3, `${spec.id} elevated muzzle rises`)
    assert.ok(mu.z < st.z + spec.hitbox.muzzle.z - 0.1, `${spec.id} elevated muzzle pulls back`)

    // turret traverse swings the muzzle sideways (+X for positive turretYaw)
    const stTrav = makeState(spec, { turretYaw: 0.4 })
    view.update(stTrav, 1 / 60, 0.3)
    view.getMuzzleWorldPosition(mu)
    assert.ok(mu.x > st.x + 0.4, `${spec.id} traversed muzzle moves +X`)
    view.dispose()
  }
})

test('turret rotates around the spec pivot and turret anchor is accurate', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 2)
    const yaw = 0.35
    const st = makeState(spec, { yaw, turretYaw: 1.1 })
    view.update(st, 1 / 60, 0)
    const tu = new THREE.Vector3()
    view.getTurretWorldPosition(tu)
    const pz = spec.hitbox.turretPivotZ
    const ex = st.x + Math.sin(yaw) * pz
    const ez = st.z + Math.cos(yaw) * pz
    assert.ok(Math.abs(tu.x - ex) < 1e-3, `${spec.id} turret anchor x`)
    assert.ok(Math.abs(tu.z - ez) < 1e-3, `${spec.id} turret anchor z`)
    assert.ok(Math.abs(tu.y - (st.y + spec.hitbox.turret.cy)) < 1e-3, `${spec.id} turret anchor y`)
    const pivot = view.root.getObjectByName('turretPivot') as THREE.Object3D
    assert.ok(pivot)
    assert.ok(Math.abs(pivot.rotation.y - 1.1) < 1e-6, `${spec.id} turret rotated to turretYaw`)
    if (spec.hitbox.turretPivotZ === spec.hitbox.turretPivotZ) {
      const gunPivot = view.root.getObjectByName('gunPivot') as THREE.Object3D
      assert.ok(gunPivot)
      assert.ok(Math.abs(gunPivot.rotation.x - -st.gunPitch) < 1e-6)
    }
    view.dispose()
  }
})

test('tracks and wheels animate with speed and lock when tracked', () => {
  for (const id of ['t34_85', 'panther', 'tiger1', 'jagdpanther'] as VehicleId[]) {
    const spec = VEHICLES[id]
    const view = createTankView(spec, 1)
    const tracks = findMesh(view, 'tracks') as THREE.InstancedMesh
    const wheels = findMesh(view, 'roadWheels') as THREE.InstancedMesh
    const st = makeState(spec, { speed: 6 })
    view.update(st, 1 / 60, 0)
    const t0 = Float32Array.from(tracks.instanceMatrix.array as Float32Array)
    const w0 = Float32Array.from(wheels.instanceMatrix.array as Float32Array)
    for (let i = 0; i < 12; i++) view.update(st, 1 / 30, i / 30)
    const t1 = Float32Array.from(tracks.instanceMatrix.array as Float32Array)
    const w1 = Float32Array.from(wheels.instanceMatrix.array as Float32Array)
    let dtMax = 0
    let dwMax = 0
    for (let i = 0; i < t0.length; i++) dtMax = Math.max(dtMax, Math.abs(t1[i] - t0[i]))
    for (let i = 0; i < w0.length; i++) dwMax = Math.max(dwMax, Math.abs(w1[i] - w0[i]))
    assert.ok(dtMax > 1e-3, `${id} track links scroll`)
    assert.ok(dwMax > 1e-3, `${id} wheels spin`)

    // destroyed track module locks the running gear
    const locked = makeState(spec, { speed: 6, modules: { engine: false, track: true, gun: false, ammo: false, optics: false } })
    view.update(locked, 1 / 60, 1)
    const t2 = Float32Array.from(tracks.instanceMatrix.array as Float32Array)
    view.update(locked, 1 / 30, 2)
    const t3 = Float32Array.from(tracks.instanceMatrix.array as Float32Array)
    let diff = 0
    for (let i = 0; i < t2.length; i++) diff = Math.max(diff, Math.abs(t3[i] - t2[i]))
    assert.equal(diff, 0, `${id} tracks stop when module is damaged`)
    view.dispose()
  }
})

test('terrain slope smoothing aligns root up vector and position', () => {
  const spec = VEHICLES.t34_85
  const view = createTankView(spec, 1)
  const x = 305
  const z = -150
  const y = groundHeightAt(x, z)
  const st = makeState(spec, { x, y, z, yaw: 0.6 })
  for (let i = 0; i < 240; i++) view.update(st, 1 / 30, i / 30)
  assert.ok(Math.abs(view.root.position.x - x) < 1e-4)
  assert.ok(Math.abs(view.root.position.y - y) < 1e-4)
  assert.ok(Math.abs(view.root.position.z - z) < 1e-4)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(view.root.quaternion)
  const gn = groundNormalAt(x, z)
  const dot = up.x * gn.x + up.y * gn.y + up.z * gn.z
  assert.ok(dot > 0.995, `root up follows ground normal (${dot})`)
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(view.root.quaternion)
  const flatLen = Math.hypot(fwd.x, fwd.z)
  assert.ok(flatLen > 0.5)
  assert.ok(Math.abs(Math.atan2(fwd.x, fwd.z) - st.yaw) < 0.05, 'yaw preserved on slope')
  view.dispose()
})

test('onFire recoils the barrel and recovers within the contract window', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 1)
    const st = makeState(spec)
    view.update(st, 1 / 60, 0)
    const barrel = findMesh(view, 'barrel')
    assert.equal(barrel.position.z, 0)
    view.onFire('AP')
    let minZ = 0
    let timeToRest = 0
    for (let i = 0; i < 80; i++) {
      view.update(st, 1 / 60, i / 60)
      minZ = Math.min(minZ, barrel.position.z)
      if (timeToRest === 0 && i > 2 && barrel.position.z === 0) timeToRest = (i + 1) / 60
    }
    const f = Math.min(1, Math.max(0, (spec.gun.caliber - 75) / 47))
    const expectDist = 0.25 + f * 0.4
    assert.ok(minZ <= -expectDist * 0.85 && minZ >= -expectDist * 1.05, `${spec.id} recoil ${minZ} vs ${expectDist}`)
    assert.ok(timeToRest >= 0.45 && timeToRest <= 0.95, `${spec.id} recoil returns in ${timeToRest}s`)
    assert.equal(barrel.position.z, 0)
    view.dispose()
  }
})

test('destroyed state swaps charred materials, hides decals/antenna and survives updates', () => {
  for (const spec of Object.values(VEHICLES)) {
    const view = createTankView(spec, 1)
    const st = makeState(spec)
    view.update(st, 1 / 60, 0)
    const hull = findMesh(view, 'hull')
    const before = hull.material
    const antenna = findMesh(view, 'antenna')
    view.setDestroyed(true)
    assert.notEqual(hull.material, before, `${spec.id} hull swapped to burned material`)
    assert.equal(antenna.visible, false)
    const decals = collectMeshes(view).filter((m) => m.name.includes('Decal'))
    for (const d of decals) assert.equal(d.visible, false)
    const stDead = makeState(spec, { alive: false })
    view.update(stDead, 1 / 60, 0.5)
    const pivot = view.root.getObjectByName('turretPivot') as THREE.Object3D
    assert.ok(Math.abs(pivot.rotation.z) > 0.01, 'turret sits askew when destroyed')
    view.setDestroyed(false)
    assert.equal(hull.material, before)
    assert.equal(antenna.visible, true)
    view.setVisible(false)
    assert.equal(view.root.visible, false)
    view.setVisible(true)
    assert.equal(view.root.visible, true)
    view.dispose()
  }
})

test('same-variant instances share geometry and materials; dispose is reference counted', () => {
  const spec = VEHICLES.panther
  const a = createTankView(spec, 2)
  const b = createTankView(spec, 2)
  const ha = findMesh(a, 'hull')
  const hb = findMesh(b, 'hull')
  assert.equal(ha.geometry.uuid, hb.geometry.uuid)
  assert.equal(ha.material.uuid, hb.material.uuid)
  const tu = findMesh(a, 'tracks') as THREE.InstancedMesh
  const tv = findMesh(b, 'tracks') as THREE.InstancedMesh
  assert.notEqual(tu, tv)
  assert.equal(tu.geometry.uuid, tv.geometry.uuid)
  a.dispose()
  a.dispose() // idempotent
  // b still works after a is disposed
  b.update(makeState(spec, { speed: 3 }), 1 / 30, 0.5)
  const mu = new THREE.Vector3()
  b.getMuzzleWorldPosition(mu)
  assert.ok(Number.isFinite(mu.x) && Number.isFinite(mu.y) && Number.isFinite(mu.z))
  b.dispose()
  // cache can be rebuilt afterwards
  const c = createTankView(spec, 2)
  c.update(makeState(spec), 1 / 60, 0)
  c.dispose()
})

test('14 tanks share cached assets and build well under 1.5 seconds', () => {
  const lineup: VehicleId[] = ['t34_85', ...ALLY_BOT_LINEUP, ...ENEMY_LINEUP]
  assert.equal(lineup.length, 14)
  const t0 = performance.now()
  const views = lineup.map((id) => createTankView(VEHICLES[id], 2))
  const ms = performance.now() - t0
  assert.ok(ms < 1500, `built 14 views in ${ms.toFixed(1)}ms`)
  // shared geometry across same variants
  const geos = new Set<string>()
  for (const v of views) geos.add(findMesh(v, 'hull').geometry.uuid)
  assert.ok(geos.size <= 6, 'variants share hull geometries')
  for (const v of views) v.dispose()
})
