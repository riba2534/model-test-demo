import type { Boat } from './bay'

export const paintwork = [0xffbd08, 0x06c8c5, 0xff365c, 0x9866ff]
export const bars = { y: 1.117, z: -0.537, reach: 0.092, span: 0.326 }
export const helmAngle = (b: Boat) => Math.max(-1, Math.min(1, b.steer)) * 0.28
export const visibleRange = 183
