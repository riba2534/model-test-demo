/**
 * 雕刻全部人物，按送达的批次写成 src/gen/ 下的 men.bin（开演所需）、court.bin（殿上诸人与骑兵的近景）、detail.bin（特写），另有 levels.json 记下每个造型有哪几级。开发与构建前自动执行；源码没有变化时直接跳过。
 * 雕刻只跑一次，因此特写级可以用很细的步长，不占用打开网页的时间。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { gzipSync } from 'node:zlib'
import { assemble, batch, BATCHES, CAST, figure, sculptPart, type CastId } from '../src/figures/catalog.ts'
import { encode } from '../src/figures/pack.ts'
import type { PartShots } from '../src/figures/part.ts'
import type { Sculpt } from '../src/figures/types.ts'

interface Job { id: CastId; part: number }

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => { const t = performance.now(), shots = sculptPart(j.id, j.part); parentPort!.postMessage({ ...j, shots, ms: performance.now() - t }) })
} else {
  const root = new URL('../', import.meta.url), out = BATCHES.map(b => new URL(`src/gen/${b}.bin`, root)), levels = new URL('src/gen/levels.json', root), stamp = new URL('src/gen/men.hash', root), dir = new URL('src/figures/', root)
  const h = createHash('sha256').update(readFileSync(new URL(import.meta.url)))
  for (const f of readdirSync(dir).sort()) if (!['glsl.ts', 'index.ts', 'library.ts', 'tint.ts', 'gait.ts', 'wardrobe.ts'].includes(f)) h.update(f).update(readFileSync(new URL(f, dir)))
  const key = h.digest('hex')
  if ([...out, levels, stamp].every(f => existsSync(f)) && readFileSync(stamp, 'utf8') === key) console.log('人物模型没有变化，沿用上次的结果')
  else {
    const t0 = performance.now(), jobs: Job[] = CAST.flatMap(id => figure(id).parts.map((_, part) => ({ id, part })))
    // 布料模拟最慢，先做；其余步长细、体积大的在前
    const cost = (j: Job) => { const p = figure(j.id).parts[j.part]!, b = p.box, h = p.fine?.h || p.h; return p.shell ? 1e9 : ((b[3] - b[0]) * (b[4] - b[1]) + (b[4] - b[1]) * (b[5] - b[2]) + (b[5] - b[2]) * (b[3] - b[0])) / (h * h) }
    jobs.sort((a, b) => cost(b) - cost(a))
    const done = new Map<CastId, PartShots[]>(CAST.map(id => [id, []])), slow: [number, string][] = []
    await new Promise<void>((ok, no) => {
      let next = 0, left = jobs.length
      const pool = Array.from({ length: Math.max(1, Math.min(12, availableParallelism() - 2, jobs.length)) }, () => new Worker(new URL(import.meta.url)))
      for (const w of pool) {
        const feed = () => { const j = jobs[next++]; if (j) w.postMessage(j) }
        w.on('error', e => { for (const p of pool) void p.terminate(); no(e) })
        w.on('message', (r: Job & { shots: PartShots; ms: number }) => {
          done.get(r.id)![r.part] = r.shots; slow.push([r.ms, `${r.id}/${figure(r.id).parts[r.part]!.name}`])
          if (--left) feed(); else { for (const p of pool) void p.terminate(); ok() }
        })
        feed()
      }
    })
    const lib: Record<string, Sculpt> = {}
    for (const id of CAST) lib[id] = assemble(figure(id), done.get(id)!)
    const bins = BATCHES.map(b => gzipSync(encode(lib, (id, lod) => batch(id, lod) === b), { level: 9 }))
    mkdirSync(new URL('src/gen/', root), { recursive: true }); bins.forEach((b, i) => writeFileSync(out[i]!, b))
    writeFileSync(levels, JSON.stringify(Object.fromEntries(CAST.map(id => [id, [lib[id]!.fine, ...lib[id]!.lods].flatMap((m, k) => m?.index.length ? [k - 1] : [])])))); writeFileSync(stamp, key)
    const tri = (m: { index: ArrayLike<number> } | null) => m ? m.index.length / 3 : '-'
    for (const id of CAST) console.log(id.padEnd(12), '特写', tri(lib[id]!.fine), ' 各级', lib[id]!.lods.map(tri).join(' / '))
    console.log(`开演、殿上、特写 ${bins.map(b => (b.length / 1048576).toFixed(2)).join('、')} MB，用时 ${((performance.now() - t0) / 1000).toFixed(1)} 秒；最慢：${slow.sort((a, b) => b[0] - a[0]).slice(0, 4).map(([ms, n]) => `${n} ${(ms / 1000).toFixed(1)}s`).join('、')}`)
  }
}
