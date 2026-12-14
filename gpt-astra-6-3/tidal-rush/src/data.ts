export const paints = [
  { name: '深海蓝', hex: 0x0549eb },
  { name: '熔岩红', hex: 0xf32134 },
  { name: '柠檬黄', hex: 0xffc413 },
  { name: '极光青', hex: 0x00dbbf },
  { name: '星云紫', hex: 0x9839ff },
  { name: '樱花粉', hex: 0xff448c },
]
export const levels = ['新手', '进阶', '专家']
export const modes = ['竞速赛', '计时赛']
export const laps = 2
export const touchUI =
  matchMedia('(any-pointer:coarse)').matches ||
  navigator.maxTouchPoints > 0 ||
  /iPhone|iPad|Android/i.test(navigator.userAgent)
const initial = {
  course: 0,
  solo: 0,
  difficulty: 0 as 0 | 1 | 2,
  paint: 0,
  muted: false,
  music: true,
  far: false,
  quality: 1,
  auto: touchUI,
  runs: 0,
  wins: 0,
  records: {} as Record<string, number>,
}
const key = 'tidal-rush:1'
const scoreKey = 'tidal-scores:1'
function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') || {}
  } catch {
    return {}
  }
}
export const prefs = { ...initial }
const stored = read(key)
for (const field of ['course', 'solo', 'difficulty', 'paint', 'quality'] as const) {
  const max = { course: 2, solo: 1, difficulty: 2, paint: paints.length - 1, quality: 2 }[field]
  const value = stored[field]
  if (Number.isInteger(value) && value >= 0 && value <= max) prefs[field] = value
}
for (const field of ['muted', 'auto', 'far', 'music'] as const) {
  if (typeof stored[field] === 'boolean') prefs[field] = stored[field]
}
function syncScores() {
  const scores = read(scoreKey)
  for (const field of ['wins', 'runs'] as const) {
    if (Number.isSafeInteger(scores[field])) prefs[field] = Math.max(prefs[field], scores[field])
  }
  for (const [k, v] of Object.entries(scores.records || {})) {
    if (typeof v === 'number' && v > 0 && Number.isFinite(v) && /^[012]-[01]$/.test(k))
      prefs.records[k] = Math.min(prefs.records[k] || Infinity, v)
  }
}
syncScores()
window.addEventListener('storage', (e) => {
  if (e.key === scoreKey) syncScores()
})
export function finishRace(seconds: number, victory: boolean) {
  syncScores()
  const k = recordKey()
  const old = prefs.records[k]
  const record = !old || seconds < old
  if (record) prefs.records[k] = seconds
  prefs.runs++
  if (victory) prefs.wins++
  const { runs, wins, records } = prefs
  try {
    localStorage.setItem(scoreKey, JSON.stringify({ runs, wins, records }))
  } catch {
    /* In-memory scores remain usable. */
  }
  return { old, record }
}
export function save() {
  try {
    const { runs, wins, records, ...settings } = prefs
    localStorage.setItem(key, JSON.stringify(settings))
  } catch {
    /* Private browsing keeps progress in memory. */
  }
}
export function recordKey(course = prefs.course, mode = prefs.solo) {
  return course + '-' + mode
}
export function timeText(seconds: number) {
  if (!seconds) return '--:--.---'
  const ms = Math.floor(seconds * 1000)
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export function level() {
  const xp = prefs.runs * 40 + prefs.wins * 20
  return { num: 1 + Math.floor(xp / 100), progress: xp % 100 }
}
