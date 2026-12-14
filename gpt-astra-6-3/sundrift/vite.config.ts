import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'geometry'
          if (id.includes('/node_modules/three/')) return 'engine'
        },
      },
    },
  },
})
