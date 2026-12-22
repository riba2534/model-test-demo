import { buildPart, finish, join, type FigureDef, type PartShots } from './part.ts'
import { drummer } from './drummer.ts'
import { emperor } from './emperor.ts'
import { neumann } from './neumann.ts'
import { newton } from './newton.ts'
import { officer } from './officer.ts'
import { rider } from './rider.ts'
import { scribe } from './scribe.ts'
import { head } from './heads.ts'
import { cuirassDef, limbs, pauldronDef, robe, underRobe } from './infantry.ts'
import { soldier } from './soldier.ts'
import type { Sculpt } from './types.ts'

/** 造型表。一个人物可以由几个造型拼成（如身与头分开雕），各自独立换用 */
const MAKERS = {
  limbs, tunicA: () => underRobe(3), tunicB: () => underRobe(8), robeA: () => robe(5), robeB: () => robe(17), cuirass: cuirassDef, pauldrons: pauldronDef,
  head0: () => head(0), head1: () => head(1), head2: () => head(2), head3: () => head(3), head4: () => head(4), head5: () => head(5), head6: () => head(6), head7: () => head(7),
  soldier, rider, scribe, emperor, officer, drummer, neumann, newton,
} satisfies Record<string, () => FigureDef>
export type CastId = keyof typeof MAKERS
export const CAST = Object.keys(MAKERS) as CastId[]
const cache = new Map<CastId, FigureDef>()
export function figure(id: CastId): FigureDef {
  let d = cache.get(id)
  if (!d) { d = MAKERS[id](); cache.set(id, d) }
  return d
}

/** 组装：雕刻好的部件加上直接给出的几何 */
export function assemble(def: FigureDef, parts: PartShots[]): Sculpt {
  const lods = Array.from({ length: def.lods }, (_, l) => finish(l === 3 && def.far ? def.far() : join([...parts.map(p => p.lods[l] ?? null), ...def.raws.map(r => r.raw(l))]), def.radius))
  const fine = def.parts.some(p => p.fine || p.raw) ? finish(join([...parts.map((p, i) => p.fine ?? (def.parts[i]!.fine?.tris === 0 ? null : p.lods[0] ?? null)), ...def.raws.map(r => r.raw(-1))]), def.radius) : null
  return { fine, lods }
}

export const sculptPart = (id: CastId, i: number): PartShots => { const d = figure(id); return buildPart(d, d.parts[i]!) }
