import { BufferAttribute, BufferGeometry, InstancedBufferGeometry, Sphere, Vector3 } from 'three'
import type { CastId } from './catalog.ts'
import type { FigureMesh } from './types.ts'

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

/** 一个网格都没到时垫着的几何。属性要齐全：three 编译着色器时会看几何有没有法线，缺了到货后就得重编一遍 */
const BLANK = toGeometry({ position: new Float32Array(9), normal: new Int16Array(12), rig: new Uint8Array(12), paint: new Uint8Array(12), index: new Uint32Array(3), radius: 1 })

/** 全部人物的几何，各处共用同一份。级号从 0（近）到 3（远），-1 为特写级。建库时还是空的，网格到一件补一件 */
export class FigureLibrary {
  private readonly shapes = new Map<string, BufferGeometry>()
  /** 还没到货的级，与等着它的几何：at 为眼下顶替着的级，一级都没有时为无穷大 */
  private readonly waiting = new Map<string, { g: InstancedBufferGeometry; at: number }[]>()

  /** levels 为每个造型有哪几级 */
  constructor(levels: Record<string, readonly number[]>) { for (const [id, ls] of Object.entries(levels)) for (const l of ls) this.waiting.set(id + l, []) }
  /** 有没有这一级，没到货的也算 */
  has(id: CastId, lod: number): boolean { return this.shapes.has(id + lod) || this.waiting.has(id + lod) }
  /** 这些造型的这一级是否都已到货 */
  ready(ids: readonly CastId[], lod: number): boolean { return ids.every(id => !this.waiting.has(id + lod)) }
  /** 供逐实例绘制的几何。没到货时先用远一级的顶替，到货后自动换上 */
  instance(id: CastId, lod: number): InstancedBufferGeometry {
    if (!this.has(id, lod)) throw new Error(`没有造型 ${id} 的第 ${lod} 级`)
    const g = new InstancedBufferGeometry()
    let at = lod
    while (at <= 3 && !this.shapes.has(id + at)) at++
    reshape(g, this.shapes.get(id + at) ?? BLANK); if (at > 3) at = Infinity
    g.instanceCount = 0
    this.waiting.get(id + lod)?.push({ g, at })
    return g
  }
  put(id: CastId, lod: number, mesh: FigureMesh): void {
    const src = toGeometry(mesh)
    this.shapes.set(id + lod, src)
    for (let l = -1; l <= lod; l++) for (const w of this.waiting.get(id + l) ?? []) if (w.at > lod) { reshape(w.g, src); w.at = lod }
    this.waiting.delete(id + lod)
  }
}
