import { buildPart, finish, join, type FigureDef, type PartShots } from './part.ts'
import { drummer } from './drummer.ts'
import { emperor } from './emperor.ts'
import { neumann } from './neumann.ts'
import { newton } from './newton.ts'
import { officer } from './officer.ts'
import { rider } from './rider.ts'
import { gown, scribe, scroll } from './scribe.ts'
import { head, HEADS, sage } from './heads.ts'
import { cuirassDef, limbs, pauldronDef, robe, underRobe } from './infantry.ts'
import { soldier } from './soldier.ts'
import type { Sculpt } from './types.ts'

/** 造型表。一个人物可以由几个造型拼成（如身与头分开雕），各自独立换用 */
const MAKERS = {
  limbs, tunicA: () => underRobe(3), tunicB: () => underRobe(8), robeA: () => robe(5), robeB: () => robe(17), cuirass: cuirassDef, pauldrons: pauldronDef,
  head0: () => head(HEADS[0]!), head1: () => head(HEADS[1]!), head2: () => head(HEADS[2]!), head3: () => head(HEADS[3]!), head4: () => head(HEADS[4]!), head5: () => head(HEADS[5]!), head6: () => head(HEADS[6]!), head7: () => head(HEADS[7]!),
  scroll, gownA: () => gown(3), gownB: () => gown(12), sage0: () => sage(0), sage1: () => sage(1), sage2: () => sage(2), sage3: () => sage(3),
  soldier, rider, scribe, emperor, officer, drummer, neumann, newton,
} satisfies Record<string, () => FigureDef>
export type CastId = keyof typeof MAKERS
export const CAST = Object.keys(MAKERS) as CastId[]
/** 分三批送达：开演所需；殿上诸人与骑兵的近景；特写 */
export const BATCHES = ['men', 'court', 'detail'] as const
const COURT: readonly string[] = ['rider', 'emperor', 'officer', 'drummer', 'neumann', 'newton'] satisfies CastId[]
export const batch = (id: string, lod: number): typeof BATCHES[number] => lod < 0 ? 'detail' : lod === 0 && COURT.includes(id) ? 'court' : 'men'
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
