/** 人物：载入构建时雕刻好的网格（scripts/bake.ts），转成几何 */
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three'
import men from '../gen/men.bin?url'
import type { CastId } from './catalog.ts'
import { decode } from './pack.ts'
import type { FigureMesh, Sculpt } from './types.ts'

export type FigureLibrary = Record<CastId, Sculpt>

export async function loadFigures(onProgress?: (k: number) => void): Promise<FigureLibrary> {
  const res = await fetch(men)
  if (!res.ok || !res.body) throw new Error(`人物模型没有取到（${res.status}）`)
  const total = Number(res.headers.get('content-length')) || 4e6
  let got = 0
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({ transform(c, out) { got += c.length; onProgress?.(Math.min(0.95, got / total)); out.enqueue(c) } })
  const raw = await new Response(res.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const lib = decode(new Uint8Array(raw)) as FigureLibrary
  onProgress?.(1)
  return lib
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
/** 特写级在前，其后依次为各级 LOD；没有特写级时用最精细的一级顶替 */
export const geometries = (s: Sculpt): BufferGeometry[] => { const g = s.lods.map(toGeometry); return [s.fine ? toGeometry(s.fine) : g[0]!, ...g] }
