import { sculptPart } from './catalog.ts'
import { packRaw } from './part.ts'
import type { FigureKind } from './types.ts'

self.onmessage = (e: MessageEvent<{ kind: FigureKind; part: number }>) => {
  const { kind, part } = e.data
  const raws = sculptPart(kind, part).map(r => r && packRaw(r))
  const move = raws.flatMap(r => r ? [r.pos.buffer, r.nor.buffer, r.idx.buffer, r.rig.buffer, r.paint.buffer] : [])
  ;(self as unknown as Worker).postMessage({ kind, part, raws }, move)
}
