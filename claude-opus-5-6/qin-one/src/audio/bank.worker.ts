/** 在后台线程里预先算好全部单发声音 */
import { recipes, type Clip } from './bank.ts'

const post = postMessage as (message: { name: string; clip: Clip } | null, transfer?: Transferable[]) => void
for (const { name, make } of recipes()) {
  const clip = make()
  post({ name, clip }, clip.map(c => c.buffer as ArrayBuffer))
}
post(null)
