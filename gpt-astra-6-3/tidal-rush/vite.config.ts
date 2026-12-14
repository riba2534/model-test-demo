import { defineConfig } from 'vite'
import { execFileSync } from 'node:child_process'

export default defineConfig({
  cacheDir: 'node_modules/.vite-tidal',
  define: {
    __REVISION__: JSON.stringify(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim()),
  },
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
    chunkSizeWarningLimit: 650,
  },
})
