import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAP_HALF, WATER_LEVEL } from '../src/config.ts'
import {
  BRIDGES,
  groundHeightAt,
  groundNormalAt,
  isOnBridge,
  isWater,
  terrainHeightAt,
} from '../src/world/heightfield.ts'
import { BASES, BUILDINGS, OBSTACLES, ROCKS, SPAWNS } from '../src/world/mapLayout.ts'
import { BUSHES, HAYSTACKS, TREES, concealmentAt } from '../src/world/cover.ts'
import { circleHitsObstacle, lineOfSight, resolveTankMove, segmentObstacleHit } from '../src/world/collision.ts'
import { SHELL_ORDER, VEHICLES, shellSpec } from '../src/data/tanks.ts'

test('terrain is finite and bounded across the whole map', () => {
  let min = Infinity
  let max = -Infinity
  for (let x = -MAP_HALF; x <= MAP_HALF; x += 25) {
    for (let z = -MAP_HALF; z <= MAP_HALF; z += 25) {
      const h = terrainHeightAt(x, z)
      assert.ok(Number.isFinite(h), `height at ${x},${z}`)
      min = Math.min(min, h)
      max = Math.max(max, h)
    }
  }
  assert.ok(min < WATER_LEVEL - 2, 'riverbed below water level')
  assert.ok(max > 20, 'windmill hill rises')
  // the river is impassable somewhere along its centre line
  assert.ok(isWater(0, 18))
  assert.ok(isWater(-240, 40) === false, 'bridge crosses the river')
})

test('bridges form a drivable deck between both banks', () => {
  for (const b of BRIDGES) {
    assert.ok(isOnBridge(b.x, b.z))
    assert.ok(!isWater(b.x, b.z))
    const north = groundHeightAt(b.x, b.z - b.halfLength)
    const south = groundHeightAt(b.x, b.z + b.halfLength)
    assert.ok(Math.abs(north - terrainHeightAt(b.x, b.z - b.halfLength)) < 0.01)
    assert.ok(Math.abs(south - terrainHeightAt(b.x, b.z + b.halfLength)) < 0.01)
    // walking along the bridge axis stays on the deck
    let x = b.x
    let z = b.z + b.halfLength + 6
    for (let i = 0; i < 90; i++) {
      const r = resolveTankMove(x, z, x, z - 1, 2.4)
      assert.notEqual(r.hit, 'water', `blocked at z=${r.z}`)
      x = r.x
      z = r.z
    }
    assert.ok(z < b.z - b.halfLength, 'crossed the bridge')
  }
})

test('spawns and bases are dry, flat and clear', () => {
  for (const team of ['ally', 'enemy'] as const) {
    for (const s of SPAWNS[team]) {
      assert.ok(!isWater(s.x, s.z))
      assert.ok(!circleHitsObstacle(s.x, s.z, 3))
      assert.ok(groundNormalAt(s.x, s.z).y > 0.95)
    }
    const base = BASES[team]
    assert.ok(!isWater(base.x, base.z))
  }
})

test('buildings, rocks and obstacles stay inside the map and off the water', () => {
  assert.ok(BUILDINGS.length >= 18)
  for (const b of BUILDINGS) {
    assert.ok(!isWater(b.x, b.z), `building ${b.id} in water`)
    assert.ok(Math.hypot(b.x, b.z) < MAP_HALF - 20)
  }
  for (const r of ROCKS) assert.ok(!isWater(r.x, r.z))
  assert.ok(OBSTACLES.length >= BUILDINGS.length + ROCKS.length)
  for (const o of OBSTACLES) {
    assert.ok(o.shape === 'box' || o.shape === 'circle')
    assert.ok(o.height > 0)
  }
})

test('cover generation is deterministic and stays out of water and buildings', () => {
  assert.ok(TREES.length > 350)
  assert.ok(BUSHES.length > 200)
  assert.ok(HAYSTACKS.length >= 10)
  assert.equal(concealmentAt(-305, -115), 0)
  const bush = BUSHES[0]
  assert.ok(concealmentAt(bush.x, bush.z) > 0.3)
  for (const t of TREES) assert.ok(terrainHeightAt(t.x, t.z) > WATER_LEVEL + 0.5)
  for (const b of BUSHES) assert.ok(terrainHeightAt(b.x, b.z) > WATER_LEVEL)
})

test('collision helpers agree on blocking geometry', () => {
  const church = BUILDINGS.find((b) => b.kind === 'church')
  assert.ok(church)
  // cannot walk through a building
  const before = { x: church!.x, z: church!.z - church!.d / 2 - 8 }
  const inside = { x: church!.x, z: church!.z }
  const r = resolveTankMove(before.x, before.z, inside.x, inside.z, 2.4)
  assert.equal(r.hit, 'obstacle')
  assert.ok(Math.hypot(r.x - inside.x, r.z - inside.z) > 1, 'pushed outside the footprint')
  // segment through the church is blocked; a shot over its roof is clear
  const ground = terrainHeightAt(church!.x, church!.z)
  const hit = segmentObstacleHit(before.x, ground + 3, before.z, inside.x, ground + 3, inside.z, true)
  assert.ok(hit)
  const over = segmentObstacleHit(before.x, ground + church!.h + 8, before.z, inside.x, ground + church!.h + 8, inside.z, true)
  assert.equal(over, null)
  // spawn-to-spawn line of sight is broken by terrain / valley
  assert.equal(lineOfSight(0, 2.2, 454, 0, 2.2, -454), false)
})

test('vehicle specs and shell variants are consistent', () => {
  for (const spec of Object.values(VEHICLES)) {
    assert.ok(spec.hp > 500)
    assert.ok(spec.gun.penetration > 80)
    assert.ok(spec.hitbox.hull.sy > 0 && spec.hitbox.turret.sy > 0)
    assert.ok(spec.dimensions.width >= spec.hitbox.hull.sx - 0.01)
    for (const type of SHELL_ORDER) {
      const sh = shellSpec(spec, type)
      assert.equal(sh.type, type)
      assert.ok(sh.damage > 0 && sh.penetration > 0 && sh.velocity > 100)
      assert.ok(spec.ammo[type] > 0)
    }
    const ap = shellSpec(spec, 'AP')
    const apcr = shellSpec(spec, 'APCR')
    const he = shellSpec(spec, 'HE')
    assert.ok(apcr.penetration > ap.penetration)
    assert.ok(he.splash > 0)
  }
})
