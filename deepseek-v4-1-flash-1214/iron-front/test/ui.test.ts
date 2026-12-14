import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS } from '../src/types.ts'
import type { ScoreRow, Settings } from '../src/types.ts'
import {
  MODULE_LABEL,
  MODULE_ORDER,
  PEN_CHANCE_LABEL,
  SETTINGS_STORAGE_KEY,
  armorPartLabel,
  clampMarkerPosition,
  computeDispersionRadiusPx,
  formatClock,
  formatGrouped,
  formatReload,
  formatSpeed,
  hitArcAngle,
  loadSettings,
  mergeSettings,
  minimapFacing,
  normalizeLoadingProgress,
  outcomeLabel,
  resultReasonLabel,
  resultTitle,
  resultTitleEn,
  saveSettings,
  scoreOfTank,
  sortScoreRows,
  summarizeTeams,
  tankClassLabel,
  worldToMinimap,
} from '../src/ui/pure.ts'
import type { StorageLike } from '../src/ui/pure.ts'

function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    },
  }
}

test('formatClock renders mm:ss and clamps invalid values', () => {
  assert.equal(formatClock(0), '00:00')
  assert.equal(formatClock(59.9), '00:59')
  assert.equal(formatClock(60), '01:00')
  assert.equal(formatClock(125.4), '02:05')
  assert.equal(formatClock(600), '10:00')
  assert.equal(formatClock(-12), '00:00')
  assert.equal(formatClock(Number.NaN), '00:00')
  assert.equal(formatClock(Infinity), '00:00')
})

test('formatReload / formatSpeed / formatGrouped', () => {
  assert.equal(formatReload(3.44), '3.4')
  assert.equal(formatReload(0), '0.0')
  assert.equal(formatReload(-3), '0.0')
  assert.equal(formatReload(Number.NaN), '0.0')
  assert.equal(formatSpeed(0), '0')
  assert.equal(formatSpeed(10), '36')
  assert.equal(formatSpeed(-5), '−18')
  assert.equal(formatGrouped(0), '0')
  assert.equal(formatGrouped(999), '999')
  assert.equal(formatGrouped(1000), '1,000')
  assert.equal(formatGrouped(1234567), '1,234,567')
  assert.equal(formatGrouped(Number.NaN), '0')
})

test('normalizeLoadingProgress accepts fraction or percentage input', () => {
  assert.equal(normalizeLoadingProgress(0), 0)
  assert.equal(normalizeLoadingProgress(0.05), 5)
  assert.equal(normalizeLoadingProgress(0.62), 62)
  assert.equal(normalizeLoadingProgress(1), 100)
  assert.equal(normalizeLoadingProgress(42), 42)
  assert.equal(normalizeLoadingProgress(150), 100)
  assert.equal(normalizeLoadingProgress(-1), 0)
  assert.equal(normalizeLoadingProgress(Number.NaN), 0)
})

test('dispersion radius follows the projection formula', () => {
  // tan(0.01) / tan(29deg) * 360 ≈ 0.01 / 0.5543 * 360 ≈ 6.49 px
  const r = computeDispersionRadiusPx(0.01, 58, 720)
  const expected = (Math.tan(0.01) / Math.tan((58 * Math.PI) / 360)) * 360
  assert.ok(Math.abs(r - expected) < 1e-6)
  // double the FOV half-height ⇒ roughly double the radius
  const r2 = computeDispersionRadiusPx(0.01, 38, 720)
  assert.ok(r2 > r * 1.4)
  // wider dispersion ⇒ wider circle; zero dispersion ⇒ zero radius
  assert.equal(computeDispersionRadiusPx(0, 58, 720), 0)
  assert.ok(computeDispersionRadiusPx(0.02, 58, 720) > r)
  // invalid inputs are safe
  assert.equal(computeDispersionRadiusPx(0.01, 0, 720), 0)
  assert.equal(computeDispersionRadiusPx(0.01, 58, 0), 0)
  assert.equal(computeDispersionRadiusPx(Number.NaN, 58, 720), 0)
})

test('mergeSettings validates and clamps every field against fallback', () => {
  const fallback: Settings = { ...DEFAULT_SETTINGS }
  assert.deepEqual(mergeSettings(null, fallback), fallback)
  assert.deepEqual(mergeSettings('nonsense', fallback), fallback)
  assert.deepEqual(mergeSettings({}, fallback), fallback)

  const merged = mergeSettings(
    {
      quality: 9,
      master: 2.4,
      music: -0.5,
      sfx: 'loud',
      sensitivity: 0.05,
      invertY: true,
      showFps: 1,
    },
    fallback,
  )
  assert.equal(merged.quality, 3)
  assert.equal(merged.master, 1)
  assert.equal(merged.music, 0)
  assert.equal(merged.sfx, fallback.sfx) // wrong type → fallback
  assert.equal(merged.sensitivity, 0.3)
  assert.equal(merged.invertY, true)
  assert.equal(merged.showFps, false)

  const merged2 = mergeSettings(
    { quality: -3, master: 0.25, music: 0.5, sfx: 0.75, sensitivity: 9, invertY: false, showFps: true },
    fallback,
  )
  assert.equal(merged2.quality, 0)
  assert.equal(merged2.master, 0.25)
  assert.equal(merged2.music, 0.5)
  assert.equal(merged2.sfx, 0.75)
  assert.equal(merged2.sensitivity, 3)
  assert.equal(merged2.showFps, true)
  // quality is rounded to the nearest tier
  assert.equal(mergeSettings({ quality: 2.6 }, fallback).quality, 3)
})

test('loadSettings / saveSettings round-trip and tolerate corrupt storage', () => {
  const store = fakeStorage()
  const initial: Settings = { ...DEFAULT_SETTINGS, quality: 1 }
  assert.deepEqual(loadSettings(initial, store), initial)

  const saved: Settings = {
    quality: 3,
    master: 0.4,
    music: 0.2,
    sfx: 0.9,
    sensitivity: 1.75,
    invertY: true,
    showFps: true,
  }
  saveSettings(saved, store)
  assert.ok(SETTINGS_STORAGE_KEY in store.data)
  assert.deepEqual(loadSettings(initial, store), saved)

  const corrupt = fakeStorage({ [SETTINGS_STORAGE_KEY]: '{not json' })
  assert.deepEqual(loadSettings(initial, corrupt), initial)

  const partial = fakeStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ quality: 2, showFps: true }) })
  const loaded = loadSettings(initial, partial)
  assert.equal(loaded.quality, 2)
  assert.equal(loaded.showFps, true)
  assert.equal(loaded.master, initial.master)
  assert.equal(loaded.invertY, initial.invertY)

  assert.deepEqual(loadSettings(initial, null), initial)
})

test('minimap mapping puts north (enemy spawn) at the top and east on the right', () => {
  const size = 200
  assert.deepEqual(worldToMinimap(0, 0, size), { x: 100, y: 100 })
  const north = worldToMinimap(0, -500, size)
  assert.equal(north.x, 100)
  assert.equal(north.y, 0)
  const south = worldToMinimap(0, 500, size)
  assert.equal(south.y, 200)
  const east = worldToMinimap(500, 0, size)
  assert.equal(east.x, 200)
  // clamped outside the map
  const out = worldToMinimap(9999, -9999, size)
  assert.deepEqual(out, { x: 200, y: 0 })

  // yaw convention: PI faces north (up), 0 faces south (down), PI/2 east (right)
  assert.ok(Math.abs(minimapFacing(Math.PI)) < 1e-9)
  assert.ok(Math.abs(Math.abs(minimapFacing(0)) - Math.PI) < 1e-9)
  assert.ok(Math.abs(minimapFacing(Math.PI / 2) - Math.PI / 2) < 1e-9)
})

test('clampMarkerPosition clamps to the safe rectangle and reports the edge direction', () => {
  const inside = clampMarkerPosition(640, 360, 1280, 720, 40)
  assert.equal(inside.clamped, false)
  assert.equal(inside.x, 640)
  assert.equal(inside.y, 360)

  const right = clampMarkerPosition(2000, 360, 1280, 720, 40)
  assert.equal(right.clamped, true)
  assert.equal(right.x, 1240)
  assert.equal(right.y, 360)
  assert.ok(Math.abs(right.angle) < 1e-9) // pointing right

  const top = clampMarkerPosition(640, -200, 1280, 720, 40)
  assert.equal(top.clamped, true)
  assert.equal(top.y, 40)
  assert.ok(Math.abs(top.angle + Math.PI / 2) < 1e-9) // pointing up

  const nan = clampMarkerPosition(Number.NaN, Number.NaN, 1280, 720, 40)
  assert.equal(nan.x, 640)
  assert.equal(nan.y, 360)
  assert.equal(nan.clamped, true)

  // per-side insets keep markers clear of HUD panels
  const safe = clampMarkerPosition(1200, 700, 1280, 720, 0, { top: 100, bottom: 150, left: 300, right: 300 })
  assert.equal(safe.clamped, true)
  assert.equal(safe.x, 980)
  assert.equal(safe.y, 570)
  const insideSafe = clampMarkerPosition(640, 360, 1280, 720, 0, { top: 100, bottom: 150, left: 300, right: 300 })
  assert.equal(insideSafe.clamped, false)
})

test('hitArcAngle places hits relative to the camera yaw', () => {
  // player at origin facing north (camYaw = PI), attacker due north → arc at top (0)
  const north = hitArcAngle(0, -10, 0, 0, Math.PI)
  assert.ok(Math.abs(north) < 1e-9)
  // attacker to the east while facing north → right side (+PI/2)
  const east = hitArcAngle(10, 0, 0, 0, Math.PI)
  assert.ok(Math.abs(east - Math.PI / 2) < 1e-9)
  // facing south (camYaw = 0): attacker to the east is on the left (-PI/2)
  const eastFacingSouth = hitArcAngle(10, 0, 0, 0, 0)
  assert.ok(Math.abs(eastFacingSouth + Math.PI / 2) < 1e-9)
  // zero distance is safe
  assert.equal(hitArcAngle(3, 3, 3, 3, 1.2), 0)
})

test('summarizeTeams totals hp, max hp, alive and total per team', () => {
  const tally = summarizeTeams([
    { team: 'ally', hp: 300, maxHp: 500, alive: true },
    { team: 'ally', hp: 0, maxHp: 400, alive: false },
    { team: 'enemy', hp: 600, maxHp: 600, alive: true },
    { team: 'enemy', hp: 900, maxHp: 700, alive: true }, // clamps to max
  ])
  assert.deepEqual(tally.ally, { hp: 300, maxHp: 900, alive: 1, total: 2 })
  assert.deepEqual(tally.enemy, { hp: 1300, maxHp: 1300, alive: 2, total: 2 })
})

test('scoreOfTank matches the contract formula and sortScoreRows orders by score', () => {
  assert.equal(scoreOfTank({ damageDealt: 1000, kills: 2, damageBlocked: 500, assisted: 200, alive: true }), 1000 + 300 + 150 + 100 + 100)
  assert.equal(scoreOfTank({ damageDealt: 1000, kills: 2, damageBlocked: 500, assisted: 200, alive: false }), 1000 + 300 + 150 + 100)

  const row = (id: number, score: number, damage = score, kills = 0): ScoreRow => ({
    tankId: id,
    team: id % 2 === 0 ? 'ally' : 'enemy',
    name: `t${id}`,
    vehicle: 't34_85',
    vehicleName: 'T-34-85',
    cls: 'medium',
    isPlayer: false,
    alive: true,
    hp: 100,
    maxHp: 100,
    kills,
    damage,
    blocked: 0,
    score,
  })
  const rows = [row(1, 500), row(2, 900), row(3, 900, 800, 1), row(4, 100)]
  const sorted = sortScoreRows(rows)
  assert.deepEqual(
    sorted.map((r) => r.tankId),
    [2, 3, 1, 4],
  )
  // input array is not mutated
  assert.equal(rows[0].tankId, 1)
})

test('label helpers cover all outcomes, parts and end reasons', () => {
  assert.equal(PEN_CHANCE_LABEL.high, '可击穿')
  assert.equal(PEN_CHANCE_LABEL.medium, '临界')
  assert.equal(PEN_CHANCE_LABEL.low, '难以击穿')
  assert.equal(PEN_CHANCE_LABEL.none, '无法击穿')
  assert.equal(armorPartLabel('turretFront'), '炮塔正面')
  assert.equal(armorPartLabel('track'), '履带')
  assert.equal(armorPartLabel(null), '')
  assert.equal(outcomeLabel('penetrated'), '击穿')
  assert.equal(outcomeLabel('ricochet'), '跳弹')
  assert.equal(resultTitle('victory'), '胜利')
  assert.equal(resultTitleEn('defeat'), 'DEFEAT')
  assert.equal(resultReasonLabel('victory', 'elimination'), '全歼敌军')
  assert.equal(resultReasonLabel('defeat', 'capture'), '基地失守')
  assert.equal(resultReasonLabel('draw', 'timeout'), '时间耗尽 · 势均力敌')
  assert.equal(tankClassLabel('td'), '自行反坦克炮')
  assert.equal(MODULE_ORDER.length, 5)
  for (const id of MODULE_ORDER) assert.ok(MODULE_LABEL[id].length > 0)
})
