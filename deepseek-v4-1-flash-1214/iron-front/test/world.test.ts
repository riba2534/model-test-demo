import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WATER_LEVEL } from '../src/config.ts'
import { BRIDGES, ROADS, bridgeHeightAt, groundHeightAt, nearestRoad, terrainHeightAt } from '../src/world/heightfield.ts'
import { BASES, BUILDINGS } from '../src/world/mapLayout.ts'
import {
  GROUND_MASK_SIZE,
  TERRAIN_OUTER,
  bridgeDeckPoint,
  bridgeEndsGrounded,
  bridgePierPositions,
  buildCropPlacements,
  buildGroundMask,
  buildTerrainGrid,
  farTerrainBonus,
  grassBakeValue,
  renderedTerrainHeightAt,
  sampleBridgeDeck,
  sampleGroundMask,
  sampleRiverRibbon,
  splatWeightsAt,
  terrainCoord,
  worldQuality,
} from '../src/world/worldMath.ts'

test('quality presets scale smoothly from low to ultra', () => {
  const qs = [0, 1, 2, 3].map((q) => worldQuality(q as 0 | 1 | 2 | 3))
  for (let i = 0; i < qs.length; i++) {
    assert.ok([1024, 2048, 4096].includes(qs[i].shadowMapSize))
    assert.ok(qs[i].terrainRes >= 160 && qs[i].terrainRes >= (i > 0 ? qs[i - 1].terrainRes : 0))
    assert.ok(qs[i].grassCount >= 4000)
  }
  assert.ok(qs[3].grassCount > qs[2].grassCount)
  assert.ok(qs[2].grassCount > qs[1].grassCount)
  assert.ok(qs[1].grassCount > qs[0].grassCount)
  assert.equal(qs[2].shadowMapSize, 2048)
  assert.equal(qs[3].shadowMapSize, 4096)
})

test('terrain grid covers the horizon with exact analytic heights', () => {
  assert.equal(terrainCoord(-1), -TERRAIN_OUTER)
  assert.equal(terrainCoord(0), 0)
  assert.equal(terrainCoord(1), TERRAIN_OUTER)
  let prev = -Infinity
  for (let i = -20; i <= 20; i++) {
    const v = terrainCoord(i / 20)
    assert.ok(v > prev)
    prev = v
  }
  const res = 36
  const g = buildTerrainGrid(res)
  const n = res + 1
  assert.equal(g.positions.length, n * n * 3)
  assert.equal(g.indices.length, res * res * 6)
  for (const idx of [0, n * n - 1, (res / 2) * n + res / 2]) {
    const x = g.positions[idx * 3]
    const y = g.positions[idx * 3 + 1]
    const z = g.positions[idx * 3 + 2]
    assert.ok(Math.abs(y - renderedTerrainHeightAt(x, z)) < 1e-4)
    const nl = Math.hypot(g.normals[idx * 3], g.normals[idx * 3 + 1], g.normals[idx * 3 + 2])
    assert.ok(Math.abs(nl - 1) < 1e-3)
  }
})

test('far hills only rise outside the playable map', () => {
  assert.equal(farTerrainBonus(0, 0), 0)
  assert.equal(farTerrainBonus(-350, -350), 0)
  assert.ok(farTerrainBonus(1400, 0) > 5)
  assert.ok(farTerrainBonus(-900, -900) > 5)
  assert.equal(renderedTerrainHeightAt(100, 100), terrainHeightAt(100, 100))
})

test('bridge decks follow bridgeHeightAt exactly and end on the banks', () => {
  for (const b of BRIDGES) {
    assert.ok(bridgeEndsGrounded(b))
    const samples = sampleBridgeDeck(b, 34)
    assert.equal(samples.length, 35)
    for (const s of samples) {
      assert.ok(Math.abs(s.y - bridgeHeightAt(b, s.s)) < 1e-6)
      assert.ok(Math.abs(groundHeightAt(s.x, s.z) - s.y) < 1e-6)
      assert.ok(Math.abs(s.y - groundHeightAt(s.x, s.z)) < 0.11)
    }
    const north = bridgeDeckPoint(b, -b.halfLength, 0)
    const south = bridgeDeckPoint(b, b.halfLength, 0)
    assert.ok(Math.abs(north.y - terrainHeightAt(north.x, north.z)) < 0.01)
    assert.ok(Math.abs(south.y - terrainHeightAt(south.x, south.z)) < 0.01)
    // lateral width: half width is 8 m, railings sit at ±7.8 m
    const left = bridgeDeckPoint(b, 0, 7.8)
    const right = bridgeDeckPoint(b, 0, -7.8)
    assert.ok(Math.abs(Math.hypot(left.x - right.x, left.z - right.z) - 15.6) < 1e-6)
    const piers = bridgePierPositions(b)
    assert.ok(piers.length >= 1)
    for (const s of piers) {
      assert.ok(Math.abs(s) <= b.halfLength)
    }
  }
})

test('river ribbon is smooth and reaches beyond the map', () => {
  const samples = sampleRiverRibbon(20)
  assert.ok(samples.length > 40)
  assert.ok(samples[0].x < -500)
  assert.ok(samples[samples.length - 1].x > 500)
  let prevArc = -1
  for (const s of samples) {
    assert.ok(s.arc > prevArc || s.arc === 0)
    prevArc = s.arc
    assert.ok(Math.abs(Math.hypot(s.nx, s.nz) - 1) < 1e-6)
  }
})

test('splat weights paint roads, riverbanks and village mud', () => {
  const dirt = splatWeightsAt(ROADS[0].points[2][0], ROADS[0].points[2][1])
  assert.ok(dirt[0] > 0.5)
  assert.ok(dirt[1] < 0.05)
  const cobble = splatWeightsAt(ROADS[4].points[1][0], ROADS[4].points[1][1])
  assert.ok(cobble[1] > 0.5)
  const bank = splatWeightsAt(-100, 12)
  assert.ok(bank[2] > 0.4)
  const open = splatWeightsAt(350, 330)
  assert.ok(open.every((w) => w < 0.05))
  const village = splatWeightsAt(-305, -115)
  assert.ok(village[3] > 0.4 || village[0] > 0.4 || village[1] > 0.4)
})

test('ground mask marks only open grass as plantable', () => {
  const mask = buildGroundMask()
  assert.equal(mask.size, GROUND_MASK_SIZE)
  let allowed = 0
  for (let i = 0; i < mask.allow.length; i++) if (mask.allow[i] === 1) allowed++
  assert.ok(allowed > mask.allow.length * 0.35)
  assert.ok(allowed < mask.allow.length * 0.95)
  assert.equal(grassBakeValue(0, 18), 0) // inside river water
  const road = ROADS[0].points[2]
  assert.equal(grassBakeValue(road[0], road[1]), 0)
  const fieldX = 70
  const fieldZ = 190
  assert.equal(grassBakeValue(fieldX, fieldZ), 0)
  // a known meadow point
  let foundGrass = false
  for (let x = -400; x <= 400 && !foundGrass; x += 37) {
    for (let z = -400; z <= 400 && !foundGrass; z += 41) {
      if (grassBakeValue(x, z) === 1) foundGrass = true
    }
  }
  assert.ok(foundGrass)
  const s = sampleGroundMask(mask, 0, 18)
  assert.equal(s.allow, false)
  assert.equal(sampleGroundMask(mask, 900, 900).allow, false)
  const b = BASES.ally
  const ringSample = sampleGroundMask(mask, b.x + 30, b.z)
  assert.equal(ringSample.allow, false)
  const inside = grassBakeValue(b.x + 12, b.z)
  assert.equal(inside, 1)
})

test('crop scattering is deterministic, dense and avoids roads and water', () => {
  const a = buildCropPlacements(1.0)
  const b = buildCropPlacements(1.0)
  assert.equal(a.length, b.length)
  assert.ok(a.length > 2500)
  assert.deepEqual(a[0], b[0])
  const low = buildCropPlacements(0.4)
  assert.ok(low.length < a.length)
  for (let i = 0; i < a.length; i += 97) {
    const c = a[i]
    assert.ok(c.kind === 0 || c.kind === 2)
    assert.ok(terrainHeightAt(c.x, c.z) > WATER_LEVEL)
    const nr = nearestRoad(c.x, c.z)
    assert.ok(nr.d >= nr.road.width / 2 + 0.8 - 1e-6)
  }
})

test('buildings remain within the map with sane heights', () => {
  assert.equal(BUILDINGS.length, 19)
  for (const b of BUILDINGS) {
    assert.ok(b.w > 0 && b.d > 0 && b.h > 0)
    assert.ok(terrainHeightAt(b.x, b.z) > WATER_LEVEL)
  }
})
