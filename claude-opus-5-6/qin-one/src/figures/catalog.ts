import { buildPart, finish, join, type FigureDef, type Packed, type Raw } from './part.ts'
import { drummer } from './drummer.ts'
import { lord } from './lord.ts'
import { officer } from './officer.ts'
import { reckoner } from './reckoner.ts'
import { rider } from './rider.ts'
import { scribe } from './scribe.ts'
import { soldier } from './soldier.ts'
import { warden } from './warden.ts'
import type { FigureKind, FigureMesh } from './types.ts'

/** 槽位名沿用契约：emperor 水正陆衡、neumann 算师阿筹、newton 沧君 */
const MAKERS: Record<FigureKind, () => FigureDef> = { soldier, rider, scribe, officer, drummer, emperor: warden, neumann: reckoner, newton: lord }
const cache = new Map<FigureKind, FigureDef>()
export function figure(kind: FigureKind): FigureDef {
  let d = cache.get(kind)
  if (!d) { d = MAKERS[kind](); cache.set(kind, d) }
  return d
}

/** 主线程组装：雕刻好的部件加上直接给出的几何 */
export function assemble(def: FigureDef, parts: (Raw | Packed | null)[][]): FigureMesh[] {
  const out: FigureMesh[] = []
  for (let l = 0; l < def.lods; l++) {
    if (l === 3 && def.far) { out.push(finish(def.far(), def.radius)); continue }
    out.push(finish(join([...parts.map(p => p[l] ?? null), ...def.raws.map(r => r.raw(l))]), def.radius))
  }
  return out
}

export const sculptPart = (kind: FigureKind, i: number) => { const d = figure(kind); return buildPart(d, d.parts[i]!) }
