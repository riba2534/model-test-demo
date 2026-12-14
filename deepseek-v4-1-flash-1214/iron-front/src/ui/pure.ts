import { MAP_HALF, clamp } from '../config.ts'
import type { Team } from '../config.ts'
import type {
  ArmorPart,
  BattleEndReason,
  BattleResultKind,
  HitOutcome,
  ModuleId,
  PenChance,
  ScoreRow,
  Settings,
  TankClass,
} from '../types.ts'

export const SETTINGS_STORAGE_KEY = 'iron-front-settings-v1'

/* ------------------------------------------------------------------ *
 * Time / number formatting
 * ------------------------------------------------------------------ */

/** mm:ss for clocks; negative / non-finite values clamp to 00:00. */
export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Reload readout with one decimal. */
export function formatReload(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return s < 0.05 ? '0.0' : s.toFixed(1)
}

/** 0..100 progress for the loading bar; accepts either a 0..1 fraction or a 0..100 percentage. */
export function normalizeLoadingProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0
  const pct = progress <= 1 ? progress * 100 : progress
  return clamp(pct, 0, 100)
}

export function formatSpeed(speedMs: number): string {
  if (!Number.isFinite(speedMs)) return '0'
  const kmh = Math.round(speedMs * 3.6)
  return kmh < 0 ? `−${Math.abs(kmh)}` : `${kmh}`
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return String(Math.round(value))
}

/** Thousands separated integer, e.g. 12345 -> "12,345". */
export function formatGrouped(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const n = Math.round(value)
  const sign = n < 0 ? '−' : ''
  const digits = String(Math.abs(n))
  let out = ''
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += ','
    out += digits[i]
  }
  return sign + out
}

/* ------------------------------------------------------------------ *
 * Reticle dispersion circle
 * ------------------------------------------------------------------ */

/**
 * Screen-space radius (CSS px) of the dispersion cone at the viewport centre.
 * radius = tan(dispersion) / tan(fov / 2) * (height / 2)
 */
export function computeDispersionRadiusPx(
  dispersionRad: number,
  fovDeg: number,
  viewportHeightPx: number,
): number {
  if (!Number.isFinite(dispersionRad) || !Number.isFinite(fovDeg) || !Number.isFinite(viewportHeightPx)) return 0
  if (fovDeg <= 0.5 || fovDeg >= 179 || viewportHeightPx <= 0) return 0
  const halfFov = (fovDeg * Math.PI) / 360
  const r = (Math.tan(Math.max(0, dispersionRad)) / Math.tan(halfFov)) * (viewportHeightPx / 2)
  if (!Number.isFinite(r) || r < 0) return 0
  return Math.min(r, viewportHeightPx * 1.5)
}

/* ------------------------------------------------------------------ *
 * Settings validation / merge / persistence
 * ------------------------------------------------------------------ */

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function clampNum(value: unknown, fallback: number, lo: number, hi: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return clamp(value, lo, hi)
}

function pickBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Validate an arbitrary parsed object against a trusted fallback settings object. */
export function mergeSettings(raw: unknown, fallback: Settings): Settings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rawQuality = src.quality
  const quality: Settings['quality'] =
    typeof rawQuality === 'number' && Number.isFinite(rawQuality)
      ? (clamp(Math.round(rawQuality), 0, 3) as Settings['quality'])
      : (clamp(Math.round(fallback.quality), 0, 3) as Settings['quality'])
  return {
    quality,
    master: clampNum(src.master, fallback.master, 0, 1),
    music: clampNum(src.music, fallback.music, 0, 1),
    sfx: clampNum(src.sfx, fallback.sfx, 0, 1),
    sensitivity: clampNum(src.sensitivity, fallback.sensitivity, 0.3, 3),
    invertY: pickBool(src.invertY, fallback.invertY),
    showFps: pickBool(src.showFps, fallback.showFps),
  }
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* storage blocked */
  }
  return null
}

/** Read settings from localStorage, falling back to `initial` on any failure. */
export function loadSettings(initial: Settings, storage?: StorageLike | null): Settings {
  const store = storage === undefined ? defaultStorage() : storage
  if (!store) return mergeSettings({}, initial)
  try {
    const text = store.getItem(SETTINGS_STORAGE_KEY)
    if (!text) return mergeSettings({}, initial)
    return mergeSettings(JSON.parse(text), initial)
  } catch {
    return mergeSettings({}, initial)
  }
}

export function saveSettings(settings: Settings, storage?: StorageLike | null): void {
  const store = storage === undefined ? defaultStorage() : storage
  if (!store) return
  try {
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(mergeSettings(settings, settings)))
  } catch {
    /* quota / privacy mode — ignore */
  }
}

/* ------------------------------------------------------------------ *
 * Minimap & marker projection helpers
 * ------------------------------------------------------------------ */

export interface MinimapPos {
  x: number
  y: number
}

/** Map world (x east, z south) to a square minimap of `size` CSS px, north (-z) at the top. */
export function worldToMinimap(x: number, z: number, size: number): MinimapPos {
  const span = MAP_HALF * 2
  return {
    x: clamp(((x + MAP_HALF) / span) * size, 0, size),
    y: clamp(((z + MAP_HALF) / span) * size, 0, size),
  }
}

/** Canvas rotation (0 = north/up, clockwise positive) for a tank yaw (forward = (sin yaw, cos yaw)). */
export function minimapFacing(yaw: number): number {
  return Math.atan2(Math.sin(yaw), -Math.cos(yaw))
}

export interface MarkerPosition {
  x: number
  y: number
  /** true when the requested point lay outside the safe viewport rectangle */
  clamped: boolean
  /** direction from viewport centre to the clamped marker, for edge arrows */
  angle: number
}

export interface MarkerInsets {
  top?: number
  right?: number
  bottom?: number
  left?: number
}

export function clampMarkerPosition(
  x: number,
  y: number,
  viewportW: number,
  viewportH: number,
  margin: number,
  insets?: MarkerInsets,
): MarkerPosition {
  const w = Math.max(1, viewportW)
  const h = Math.max(1, viewportH)
  const m = Math.max(0, Math.min(margin, Math.min(w, h) / 2))
  const lim = (value: number | undefined, fallback: number, max: number): number =>
    clamp(typeof value === 'number' && Number.isFinite(value) ? value : fallback, 0, Math.max(0, max))
  const left = lim(insets?.left, m, w / 2)
  const right = lim(insets?.right, m, w / 2)
  const top = lim(insets?.top, m, h / 2)
  const bottom = lim(insets?.bottom, m, h / 2)
  const minX = left
  const maxX = Math.max(minX, w - right)
  const minY = top
  const maxY = Math.max(minY, h - bottom)
  const cx = clamp(Number.isFinite(x) ? x : w / 2, minX, maxX)
  const cy = clamp(Number.isFinite(y) ? y : h / 2, minY, maxY)
  const clamped = cx !== x || cy !== y
  const angle = Math.atan2(cy - h / 2, cx - w / 2)
  return { x: cx, y: cy, clamped, angle }
}

/**
 * Screen-space direction (radians, 0 = top, clockwise) of an attacker relative to the
 * target's camera yaw. Used for the incoming-hit arc.
 */
export function hitArcAngle(
  attackerX: number,
  attackerZ: number,
  targetX: number,
  targetZ: number,
  camYaw: number,
): number {
  const dx = attackerX - targetX
  const dz = attackerZ - targetZ
  if (Math.hypot(dx, dz) < 1e-6) return 0
  const sin = Math.sin(camYaw)
  const cos = Math.cos(camYaw)
  const forward = dx * sin + dz * cos
  const right = dx * -cos + dz * sin
  return Math.atan2(right, forward)
}

/* ------------------------------------------------------------------ *
 * Battle tallies / score ordering / labels
 * ------------------------------------------------------------------ */

export interface TeamTally {
  hp: number
  maxHp: number
  alive: number
  total: number
}

export interface TankTallyInput {
  team: Team
  hp: number
  maxHp: number
  alive: boolean
}

export function summarizeTeams(tanks: readonly TankTallyInput[]): { ally: TeamTally; enemy: TeamTally } {
  const ally: TeamTally = { hp: 0, maxHp: 0, alive: 0, total: 0 }
  const enemy: TeamTally = { hp: 0, maxHp: 0, alive: 0, total: 0 }
  for (const t of tanks) {
    const acc = t.team === 'ally' ? ally : enemy
    const max = Math.max(0, Number.isFinite(t.maxHp) ? t.maxHp : 0)
    const hp = Math.max(0, Math.min(Number.isFinite(t.hp) ? t.hp : 0, max))
    acc.maxHp += max
    acc.hp += hp
    acc.total += 1
    if (t.alive) acc.alive += 1
  }
  return { ally, enemy }
}

export interface LiveScoreInput {
  damageDealt: number
  kills: number
  damageBlocked: number
  assisted: number
  alive: boolean
}

export function scoreOfTank(t: LiveScoreInput): number {
  return (
    (Number.isFinite(t.damageDealt) ? t.damageDealt : 0) +
    (Number.isFinite(t.kills) ? t.kills : 0) * 150 +
    (Number.isFinite(t.damageBlocked) ? t.damageBlocked : 0) * 0.3 +
    (Number.isFinite(t.assisted) ? t.assisted : 0) * 0.5 +
    (t.alive ? 100 : 0)
  )
}

export function sortScoreRows(rows: readonly ScoreRow[]): ScoreRow[] {
  return [...rows].sort(
    (a, b) =>
      b.score - a.score ||
      b.damage - a.damage ||
      b.kills - a.kills ||
      a.tankId - b.tankId,
  )
}

export const PEN_CHANCE_LABEL: Record<PenChance, string> = {
  high: '可击穿',
  medium: '临界',
  low: '难以击穿',
  none: '无法击穿',
}

export const MODULE_LABEL: Record<ModuleId, string> = {
  engine: '发动机',
  track: '履带',
  gun: '火炮',
  ammo: '弹药架',
  optics: '观瞄设备',
}

export const MODULE_ORDER: ModuleId[] = ['engine', 'track', 'gun', 'ammo', 'optics']

const ARMOR_PART_LABEL: Record<ArmorPart, string> = {
  hullFront: '车体正面',
  hullSide: '车体侧面',
  hullRear: '车体尾部',
  hullTop: '车体顶部',
  turretFront: '炮塔正面',
  turretSide: '炮塔侧面',
  turretRear: '炮塔后部',
  turretTop: '炮塔顶部',
  track: '履带',
}

export function armorPartLabel(part: ArmorPart | null | undefined): string {
  if (!part) return ''
  return ARMOR_PART_LABEL[part]
}

const OUTCOME_LABEL: Record<HitOutcome, string> = {
  penetrated: '击穿',
  nonPenetrated: '未击穿',
  ricochet: '跳弹',
  tracked: '履带受损',
  heSplash: '高爆溅射',
}

export function outcomeLabel(outcome: HitOutcome): string {
  return OUTCOME_LABEL[outcome]
}

export function resultTitle(kind: BattleResultKind): string {
  if (kind === 'victory') return '胜利'
  if (kind === 'defeat') return '失败'
  return '平局'
}

export function resultTitleEn(kind: BattleResultKind): string {
  if (kind === 'victory') return 'VICTORY'
  if (kind === 'defeat') return 'DEFEAT'
  return 'DRAW'
}

export function resultReasonLabel(kind: BattleResultKind, reason: BattleEndReason): string {
  if (reason === 'elimination') {
    if (kind === 'victory') return '全歼敌军'
    if (kind === 'defeat') return '我军全员阵亡'
    return '双方同归于尽'
  }
  if (reason === 'capture') {
    if (kind === 'victory') return '占领敌方基地'
    if (kind === 'defeat') return '基地失守'
    return '基地易手'
  }
  if (kind === 'victory') return '时间耗尽 · 血量占优'
  if (kind === 'defeat') return '时间耗尽 · 血量落后'
  return '时间耗尽 · 势均力敌'
}

export function tankClassLabel(cls: TankClass): string {
  if (cls === 'heavy') return '重型坦克'
  if (cls === 'medium') return '中型坦克'
  return '自行反坦克炮'
}

export function nationLabel(nation: 'ussr' | 'germany'): string {
  return nation === 'ussr' ? '苏联' : '德国'
}
