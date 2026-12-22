import { buildChip } from './chip.ts'

/** 收到任意消息即开始布阵，把结果连同底层缓冲一并移交主线程 */
const scope = globalThis as unknown as { onmessage: (() => void) | null; postMessage(message: unknown, transfer: ArrayBufferLike[]): void }

scope.onmessage = () => {
  const chip = buildChip()
  const buffers = new Set<ArrayBufferLike>()
  for (const v of [...Object.values(chip), ...Object.values(chip.buses)]) if (ArrayBuffer.isView(v)) buffers.add(v.buffer)
  scope.postMessage(chip, [...buffers])
}
