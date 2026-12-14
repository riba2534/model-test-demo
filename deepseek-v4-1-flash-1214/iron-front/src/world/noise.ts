/** Deterministic CPU noise helpers for procedural textures and scattering. */

export function hash2i(ix: number, iy: number, seed = 0): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export function valueNoise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2i(ix, iy, seed)
  const b = hash2i(ix + 1, iy, seed)
  const c = hash2i(ix, iy + 1, seed)
  const d = hash2i(ix + 1, iy + 1, seed)
  const top = a + (b - a) * ux
  const bot = c + (d - c) * ux
  return top + (bot - top) * uy
}

export function fbm2(x: number, y: number, octaves = 4, seed = 0): number {
  let amp = 0.5
  let freq = 1
  let sum = 0
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2(x * freq, y * freq, seed + i * 17) * amp
    norm += amp
    amp *= 0.5
    freq *= 2.03
  }
  return sum / norm
}

/** Periodic value noise: repeats seamlessly every `period` units. */
export function tileNoise2(x: number, y: number, period: number, seed = 0): number {
  const p = Math.max(1, Math.round(period))
  const fx = x - Math.floor(x / p) * p
  const fy = y - Math.floor(y / p) * p
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const tx = fx - ix
  const ty = fy - iy
  const ux = tx * tx * (3 - 2 * tx)
  const uy = ty * ty * (3 - 2 * ty)
  const x0 = ((ix % p) + p) % p
  const y0 = ((iy % p) + p) % p
  const x1 = (x0 + 1) % p
  const y1 = (y0 + 1) % p
  const a = hash2i(x0, y0, seed)
  const b = hash2i(x1, y0, seed)
  const c = hash2i(x0, y1, seed)
  const d = hash2i(x1, y1, seed)
  const top = a + (b - a) * ux
  const bot = c + (d - c) * ux
  return top + (bot - top) * uy
}

/** Seamless fbm over unit square [0,1)² (u,v multiplied by basePeriod at octave 0). */
export function tileFbm2(u: number, v: number, basePeriod: number, octaves = 4, seed = 0): number {
  let amp = 0.5
  let period = basePeriod
  let sum = 0
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise2(u * period, v * period, period, seed + i * 31) * amp
    norm += amp
    amp *= 0.5
    period *= 2
  }
  return sum / norm
}

export function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
