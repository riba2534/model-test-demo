import type { Driver } from './types.ts'

// Store one sample per tenth of a second. The replay never participates in collisions.
export type Samples = number[]
const stride = 3
export function capture(samples: Samples, driver: Driver, time: number) {
  if (time > 600 || samples.length / stride > time * 10 + 1e-6) return
  samples.push(Math.round(driver.s * 100), Math.round(driver.x * 100), Math.round(driver.yaw * 1000))
}
export function replay(samples: Samples, time: number) {
  const index = Math.floor(time * 10)
  const offset = index * stride
  if (offset + stride * 2 > samples.length) return
  const t = time * 10 - index
  function lerp(field: number) {
    const a = samples[offset + field]
    return a + (samples[offset + stride + field] - a) * t
  }
  return { s: lerp(0) / 100, x: lerp(1) / 100, yaw: lerp(2) / 1000 }
}
export function bestRun(course: number, time: number) {
  const key = 'tidal-ghost:' + course
  let samples: Samples = []
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null')
    if (
      data?.time === time &&
      Array.isArray(data.samples) &&
      data.samples.length <= 18003 &&
      data.samples.every(Number.isFinite)
    )
      samples = data.samples
  } catch {
    /* The time trial also works without storage. */
  }
  const current: Samples = []
  return {
    samples,
    current,
    save(finish: number) {
      if (finish > 600) return
      try {
        localStorage.setItem(key, JSON.stringify({ time: finish, samples: current }))
      } catch {
        /* Best times have priority over replays. */
      }
    },
  }
}
