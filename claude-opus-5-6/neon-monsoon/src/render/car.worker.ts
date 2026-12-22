import { buildCarMesh } from './carsdf.ts'

self.onmessage = (e: MessageEvent<{ spec: number; h: number; key: string }>) => {
  const m = buildCarMesh(e.data.spec, e.data.h)
  self.postMessage({ key: e.data.key, mesh: m }, { transfer: [m.position.buffer, m.normal.buffer, m.part.buffer, m.index.buffer] })
}
