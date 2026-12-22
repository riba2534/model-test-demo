/** 人物：载入构建时雕刻好的网格（scripts/bake.ts），转成几何 */
import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, Sphere, Vector3 } from 'three'
import court from '../gen/court.bin?url'
import detail from '../gen/detail.bin?url'
import men from '../gen/men.bin?url'
import type { CastId } from './catalog.ts'
import { decode, unpack } from './pack.ts'
import type { FigureMesh, Sculpt } from './types.ts'

async function pull(url: string, onProgress?: (k: number) => void): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`人物模型没有取到（${res.status}）`)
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
/** 开演所需的各级 */
export async function loadFigures(onProgress?: (k: number) => void): Promise<FigureLibrary> {
  const lib = new FigureLibrary(decode(await pull(men, onProgress)) as Record<CastId, Sculpt>)
  onProgress?.(1)
  return lib
}
/** 后到的两批：先是殿上诸人与骑兵的近景，再是特写。调用时就开始取，返回的函数在世界建好后把网格补进库里：每帧一件，不卡画面。取不到就一直用已有的级 */
export function loadRest(): (lib: FigureLibrary) => Promise<void> {
  const get = async (url: string) => {
    for (let left = 3; left > 0; left--) try { return await pull(url) } catch (e) { console.warn('人物模型的后到部分没有取到', e); await new Promise(r => setTimeout(r, 4000)) }
    return null
  }
  const first = get(court)
  return async lib => {
    for (const batch of [first, first.then(() => get(detail))]) {
      const src = await batch
      if (src) for (const { id, lod, mesh } of unpack(src)) { lib.put(id as CastId, lod, mesh); await new Promise(r => requestAnimationFrame(() => setTimeout(r))) }
    }
  }
}

/** 属性：position、normal、aRig（着色器里声明为 uvec4）、aPaint（归一化 vec4） */
function toGeometry(mesh: FigureMesh): BufferGeometry {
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
function reshape(g: InstancedBufferGeometry, src: BufferGeometry): void {
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]!)
  g.setIndex(src.index)
}

/** 全部人物的几何，各处共用同一份。级号从 0（近）到 3（远），-1 为特写级 */
export class FigureLibrary {
  private readonly shapes = new Map<string, BufferGeometry>()
  /** 还没到货的级，与正拿别的级顶替着的几何 */
  private readonly waiting = new Map<string, InstancedBufferGeometry[]>()

  constructor(sculpts: Record<CastId, Sculpt>) {
    for (const [id, s] of Object.entries(sculpts)) {
      [s.fine, ...s.lods].forEach((m, k) => { if (m) this.shapes.set(id + (k - 1), toGeometry(m)) })
      for (const l of s.late ?? []) this.waiting.set(id + l, [])
    }
  }
  /** 有没有这一级，没到货的也算 */
  has(id: CastId, lod: number): boolean { return this.shapes.has(id + lod) || this.waiting.has(id + lod) }
  /** 这些造型的这一级是否都已到货 */
  ready(ids: readonly CastId[], lod: number): boolean { return ids.every(id => !this.waiting.has(id + lod)) }
  /** 供逐实例绘制的几何。没到货时先用远一级的顶替，到货后自动换上 */
  instance(id: CastId, lod: number): InstancedBufferGeometry {
    const g = new InstancedBufferGeometry()
    let l = lod
    while (!this.shapes.has(id + l)) if (++l > 3) throw new Error(`没有造型 ${id} 的第 ${lod} 级`)
    reshape(g, this.shapes.get(id + l)!); g.instanceCount = 0
    this.waiting.get(id + lod)?.push(g)
    return g
  }
  put(id: CastId, lod: number, mesh: FigureMesh): void {
    const src = toGeometry(mesh)
    this.shapes.set(id + lod, src)
    for (const g of this.waiting.get(id + lod) ?? []) reshape(g, src)
    this.waiting.delete(id + lod)
  }
}
