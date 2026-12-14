import type { Box } from './contract.ts'
// Staggered, rotationally symmetric "dry dock" layout, blue spawn at +Z.
export const boxes: Box[] = []
function pair(x: number, z: number, w: number, d: number, kind: Box['kind'], color: number, h = 2.8, y = 0) {
  boxes.push({ x, y, z, w, h, d, kind, color }, { x: -x, y, z: -z, w, h, d, kind, color })
}
pair(-10.6, 18, 2.8, 7.6, 'container', 0xb94a29)
pair(-10.6, 18, 2.8, 7.6, 'container', 0x36536a, 2.8, 2.8)
pair(-3.6, 17.8, 6.6, 2.7, 'container', 0x347389)
pair(5.9, 19.6, 5.6, 2.65, 'container', 0xcc5827)
pair(11.9, 16.2, 2.4, 2.4, 'crate', 0xb79465, 2)
pair(6.4, 14, 2.3, 2.3, 'crate', 0xb78e56, 1.18)
pair(-5.5, 14.2, 1.9, 1.9, 'crate', 0xb68e5f, 1.1)
pair(-6.6, 9.2, 2.75, 6.6, 'container', 0x354c62)
pair(0.2, 10, 3.7, 1.05, 'barrier', 0xe29937, 1.14)
pair(9.2, 7.8, 7.2, 2.7, 'container', 0x297684)
pair(9.2, 7.8, 7.2, 2.7, 'container', 0xbd4d2e, 2.8, 2.8)
pair(-12.9, 8, 2.6, 1.65, 'crate', 0x957855, 1.28)
pair(-10.8, 0.5, 3.6, 2.65, 'crate', 0x907655, 2.2)
pair(-7.7, 0.6, 1.9, 2.1, 'crate', 0xb7a274, 1.15)
pair(3.05, 0.9, 2.7, 6.8, 'container', 0xb94b2d)
pair(2.7, 5.4, 2, 1.8, 'crate', 0xb39061, 1.16)
