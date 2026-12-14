import type { Difficulty, Match } from './contract.ts'

export function defaultProfile(touch = false) {
  return {
    touch,
    volume: 60,
    muted: false,
    sensitivity: 50,
    quality: touch ? 0 : 1,
    difficulty: 1 as Difficulty,
    matches: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    best: 0,
    streak: 0,
  }
}
export type Profile = ReturnType<typeof defaultProfile>
export function readProfile(touch: boolean) {
  const p = defaultProfile(touch)
  try {
    const raw = JSON.parse(localStorage.getItem('tidebreak.1') || '{}')
    for (const k of Object.keys(p) as (keyof Profile)[]) {
      if (k === 'muted' || k === 'touch') {
        if (typeof raw[k] === 'boolean') p[k] = raw[k]
      } else if (Number.isSafeInteger(raw[k]) && raw[k] >= 0) p[k] = raw[k]
    }
    if (p.volume > 100) p.volume = 60
    if (p.sensitivity > 100 || p.sensitivity < 1) p.sensitivity = 50
    if (p.quality > 1) p.quality = touch ? 0 : 1
    if (p.difficulty > 2) p.difficulty = 1
  } catch {
    /* Private contexts may disallow local storage. */
  }
  return p
}
export function record(p: Profile, m: Match, best: number) {
  if (!m.over) return
  p.matches++
  if (m.score[0] > m.score[1]) p.wins++
  p.kills += m.player.kills
  p.deaths += m.player.deaths
  p.best = Math.max(p.best, m.player.kills)
  p.streak = Math.max(p.streak, best)
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem('tidebreak.1', JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
