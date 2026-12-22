/** 人物：载入构建时雕刻好的网格（scripts/bake.ts），转成几何 */
import { BufferAttribute, BufferGeometry, Sphere, Vector3, type InstancedBufferGeometry } from 'three'
import court from '../gen/court.bin?url'
import detail from '../gen/detail.bin?url'
import men from '../gen/men.bin?url'
import type { CastId } from './catalog.ts'
import { decode, unpack } from './pack.ts'
import type { FigureMesh, Sculpt } from './types.ts'

export type FigureLibrary = Record<CastId, Sculpt>

async function pull(url: string, onProgress?: (k: number) => void): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`人物模型没有取到（${res.status}）`)
  const total = Number(res.headers.get('content-length')) || 2e6
  let got = 0
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(c, out) { got += c.length; onProgress?.(Math.min(0.95, got / total)); out.enqueue(c) } })
  return new Uint8Array(await new Response(res.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
/** 开演所需的各级 */
export async function loadFigures(onProgress?: (k: number) => void): Promise<FigureLibrary> {
  const lib = decode(await pull(men, onProgress)) as FigureLibrary
  onProgress?.(1)
  return lib
}
/** 后到的两批：先是殿上诸人与骑兵的近景，再是特写。调用时就开始取，返回的函数在世界建好后把网格换上：每帧交付一件，不卡画面。取不到就一直用已有的级 */
export function loadRest(): (put: (id: CastId, lod: number, mesh: FigureMesh) => void) => Promise<void> {
  const get = async (url: string) => {
    for (let left = 3; left > 0; left--) try { return await pull(url) } catch (e) { console.warn('人物模型的后到部分没有取到', e); await new Promise(r => setTimeout(r, 4000)) }
    return null
  }
  const first = get(court)
  return async put => {
    for (const batch of [first, first.then(() => get(detail))]) {
      const src = await batch
      if (src) for (const { id, lod, mesh } of unpack(src)) { put(id as CastId, lod, mesh); await new Promise(r => requestAnimationFrame(() => setTimeout(r))) }
    }
  }
}

/** 属性：position、normal、aRig（着色器里声明为 uvec4）、aPaint（归一化 vec4） */
export function toGeometry(mesh: FigureMesh): BufferGeometry {
  const g = new BufferGeometry(), n = mesh.position.length / 3
  g.setAttribute('position', new BufferAttribute(mesh.position, 3))
  g.setAttribute('normal', new BufferAttribute(mesh.normal, 4, true))
  const rig = new BufferAttribute(mesh.rig, 4, false)
  rig.gpuType = 1013 as never // IntType：以整数属性上传
  g.setAttribute('aRig', rig)
  g.setAttribute('aPaint', new BufferAttribute(mesh.paint, 4, true))
  g.setIndex(new BufferAttribute(n < 65536 ? Uint16Array.from(mesh.index) : mesh.index, 1))
  g.boundingSphere = new Sphere(new Vector3(0, 1.2, 0), mesh.radius)
  return g
}
/** 把实例化几何的底模换成另一个网格，逐实例的属性不动 */
export function reshape(g: InstancedBufferGeometry, src: BufferGeometry): void {
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]!)
  g.setIndex(src.index)
}
