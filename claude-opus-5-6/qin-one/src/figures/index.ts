/** 人物：雕刻入口与几何转换 */
import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three'
import { assemble, figure } from './catalog.ts'
import type { Packed } from './part.ts'
import type { FigureKind, FigureMesh } from './types.ts'

export * from './types.ts'
export { FIGURE_POSE, FIGURE_SURFACE } from './glsl.ts'
export { FIGURE_KIND, FLAG_APRICOT, FLAG_INDIGO, TINTS, type TintSet } from './tint.ts'

export type FigureLibrary = Record<FigureKind, FigureMesh[]>
export const KINDS: readonly FigureKind[] = ['soldier', 'scribe', 'rider', 'emperor', 'neumann', 'newton', 'officer', 'drummer']

/** 用多个 Worker 并行雕刻指定人物 */
export function sculpt(kinds: readonly FigureKind[], onProgress?: (done: number, total: number) => void): Promise<FigureLibrary> {
  // 面数多、步长细的部件先做，避免收尾时单核拖后
  const jobs = kinds.flatMap(kind => figure(kind).parts.map((p, part) => {
    const b = p.box, s = [b[3] - b[0], b[4] - b[1], b[5] - b[2]] as const
    return { kind, part, cost: (s[0] * s[1] + s[1] * s[2] + s[2] * s[0]) / (p.h * p.h) * (p.name === 'face' ? 4 : 1) }
  })).sort((a, b) => b.cost - a.cost)
  const done = new Map(kinds.map(k => [k, [] as (Packed | null)[][]])), total = jobs.length
  const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1, total))
  return new Promise((resolve, reject) => {
    let next = 0, left = total
    const pool = Array.from({ length: n }, () => new Worker(new URL('./sculpt.worker.ts', import.meta.url), { type: 'module' }))
    const stop = () => pool.forEach(w => w.terminate())
    for (const w of pool) {
      const feed = () => { const j = jobs[next++]; if (j) w.postMessage({ kind: j.kind, part: j.part }) }
      w.onerror = e => { stop(); reject(new Error(`雕刻失败：${e.message}`)) }
      w.onmessage = (e: MessageEvent<{ kind: FigureKind; part: number; raws: (Packed | null)[] }>) => {
        done.get(e.data.kind)![e.data.part] = e.data.raws
        left--
        onProgress?.(total - left, total)
        if (left) { feed(); return }
        stop()
        resolve(Object.fromEntries(kinds.map(k => [k, assemble(figure(k), done.get(k)!)])) as FigureLibrary)
      }
      feed()
    }
  })
}

/** 雕刻全部人物 */
export const sculptAll = (onProgress?: (done: number, total: number) => void): Promise<FigureLibrary> => sculpt(KINDS, onProgress)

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
