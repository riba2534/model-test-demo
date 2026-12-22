import assert from 'node:assert/strict'
import { test } from 'node:test'
import { batch, BATCHES } from '../src/figures/catalog.ts'
import { decode, encode, unpack } from '../src/figures/pack.ts'
import type { FigureMesh, Sculpt } from '../src/figures/types.ts'
import { clerk, CLERK_PIECES, outfit, PIECES } from '../src/figures/wardrobe.ts'

/** 一张 n×n 的起伏网格 */
function sheet(n: number, seed: number): FigureMesh {
  const v = (n + 1) ** 2, m: FigureMesh = { position: new Float32Array(v * 3), normal: new Int16Array(v * 4), rig: new Uint8Array(v * 4), paint: new Uint8Array(v * 4), index: new Uint32Array(n * n * 6), radius: 1.5 }
  for (let i = 0; i < v; i++) {
    const x = i % (n + 1) / n - 0.5, y = Math.floor(i / (n + 1)) / n * 1.8, nor = [Math.sin(i + seed), Math.cos(i * 1.7), Math.sin(i * 0.3) - 0.4], l = Math.hypot(...nor)
    m.position.set([x, y, Math.sin(x * 9 + y * 7 + seed) * 0.1], i * 3); m.normal.set(nor.map(q => Math.round(q / l * 32767)), i * 4)
    m.rig.set([i % 24, i * 7 % 24, i * 13 % 256, i % 21], i * 4); m.paint.set([i * 3 % 256, i * 5 % 256, i * 11 % 256, i % 256], i * 4)
  }
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; for (const q of [a, a + 1, a + n + 2, a, a + n + 2, a + n + 1]) m.index[k++] = q }
  return m
}
/** 逐个三角形的角点比较，顶点的次序可以不同 */
function same(a: FigureMesh, b: FigureMesh): void {
  assert.equal(b.index.length, a.index.length); assert.equal(b.radius, a.radius)
  for (let k = 0; k < a.index.length; k++) {
    const p = a.index[k]!, q = b.index[k]!
    for (let c = 0; c < 3; c++) { assert.ok(Math.abs(a.position[p * 3 + c]! - b.position[q * 3 + c]!) < 4e-5); assert.ok(Math.abs(a.normal[p * 4 + c]! - b.normal[q * 4 + c]!) < 160) }
    for (let c = 0; c < 4; c++) { assert.equal(b.rig[q * 4 + c], a.rig[p * 4 + c]); assert.equal(b.paint[q * 4 + c], a.paint[p * 4 + c]) }
  }
}

test('人物包：打包再解开，位置误差不过 0.04 毫米，骨骼与附加通道一字不差', () => {
  const lib: Record<string, Sculpt> = { a: { fine: sheet(20, 1), lods: [sheet(9, 2), sheet(3, 3)] }, b: { fine: null, lods: [sheet(270, 4)] } }, got = decode(encode(lib))
  same(lib.a!.fine!, got.a!.fine!); same(lib.a!.lods[1]!, got.a!.lods[1]!); same(lib.b!.lods[0]!, got.b!.lods[0]!)
  assert.deepEqual(got.a!.late, [])
})

test('人物包：三批互补，缺的级都记在开演那一批的 late 里', () => {
  const lib: Record<string, Sculpt> = { limbs: { fine: sheet(6, 1), lods: [sheet(4, 2), sheet(2, 3)] }, emperor: { fine: null, lods: [sheet(5, 4), sheet(2, 5)] } }
  const [men, court, detail] = BATCHES.map(b => encode(lib, (id, lod) => batch(id, lod) === b)), first = decode(men!), near = [...unpack(court!)], fine = [...unpack(detail!)]
  assert.deepEqual(first.limbs!.late, [-1]); assert.deepEqual(first.emperor!.late, [0])
  assert.equal(first.limbs!.fine, null); assert.equal(first.emperor!.lods[0], undefined); same(lib.emperor!.lods[1]!, first.emperor!.lods[1]!)
  assert.deepEqual([near, fine].map(l => l.map(r => [r.id, r.lod])), [[['emperor', 0]], [['limbs', -1]]]); same(lib.limbs!.fine!, fine[0]!.mesh)
})

test('穿戴：每个随机数都配得出一身一头，各式都有人穿', () => {
  for (const [pick, pieces, heads] of [[outfit, PIECES, 'head'], [clerk, CLERK_PIECES, 'sage']] as const) {
    const seen = new Set<number>()
    for (let i = 0; i <= 200; i++) for (let j = 0; j <= 40; j++) {
      const set = pick(i / 200, j / 40)
      assert.ok(set.every(k => k >= 0 && k < pieces.length)); assert.equal(set.filter(k => pieces[k]!.startsWith(heads)).length, 1)
      for (const k of set) seen.add(k)
    }
    assert.equal(seen.size, pieces.length)
  }
})
