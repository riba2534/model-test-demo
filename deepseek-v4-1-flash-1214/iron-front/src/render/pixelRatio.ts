import type { Quality } from '../config.ts'

/**
 * Effective render pixel ratio per quality level (contract 7.1):
 * 0 -> 0.7, 1 -> 1, 2 -> min(dpr, 1.5), 3 -> min(dpr, 2).
 */
export function effectivePixelRatio(quality: Quality, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  if (quality === 0) return 0.7
  if (quality === 1) return 1
  if (quality === 2) return Math.min(dpr, 1.5)
  return Math.min(dpr, 2)
}
