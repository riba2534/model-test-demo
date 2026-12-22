/** 人物：载入构建时雕刻好的网格（scripts/bake.ts） */
import court from '../gen/court.bin?url'
import detail from '../gen/detail.bin?url'
import levels from '../gen/levels.json'
import men from '../gen/men.bin?url'
import type { CastId } from './catalog.ts'
import { FigureLibrary } from './library.ts'
import { unpack } from './pack.ts'

async function pull(url: string, onProgress?: (k: number) => void): Promise<Uint8Array> {
  const res = await fetch(url).catch(() => null)
  if (!res?.ok || !res.body) throw new Error(`人物模型没有取到（${res ? res.status : '网络不通'}），请刷新重试。`)
  const total = Number(res.headers.get('content-length')) || 2e6
  let got = 0
  const parts: Uint8Array<ArrayBuffer>[] = [], from = res.body.getReader()
  for (let r; !(r = await from.read()).done;) { parts.push(r.value); got += r.value.length; onProgress?.(Math.min(0.95, got / total)) }
  const packed = new Blob(parts)
  if (typeof DecompressionStream === 'function') return new Uint8Array(await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  // Safari 16.4 之前没有内置的解压
  const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js')
  return gunzipSync(new Uint8Array(await packed.arrayBuffer()))
}
/**
 * 分三批取人物，每批到了就把网格补进库里：先是开演所需的各级，再是殿上诸人与骑兵的近景，最后是特写。调用时就开始取，库随即可用。
 * men 在第一批到齐时完成。rest 等到开演后再调用，后两批每帧补一件，不卡画面；取不到就一直用已有的级。
 */
export function loadFigures(onProgress: (k: number) => void): { lib: FigureLibrary; men: Promise<void>; rest: () => Promise<void> } {
  const lib = new FigureLibrary(levels), first = pull(men, onProgress).then(src => { for (const { id, lod, mesh } of unpack(src)) lib.put(id as CastId, lod, mesh); onProgress(1) })
  const get = async (url: string) => {
    for (let left = 3; left > 0; left--) try { return await pull(url) } catch (e) { console.warn('人物模型的后到部分没有取到', e); await new Promise(r => setTimeout(r, 4000)) }
    return null
  }
  const near = first.then(() => get(court), () => null)
  return {
    lib, men: first,
    rest: async () => {
      for (const batch of [near, near.then(() => get(detail))]) {
        const src = await batch
        if (src) for (const { id, lod, mesh } of unpack(src)) { lib.put(id as CastId, lod, mesh); await new Promise(r => requestAnimationFrame(() => setTimeout(r))) }
      }
    },
  }
}
