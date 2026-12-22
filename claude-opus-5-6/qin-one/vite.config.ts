import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [{
    // 字体分包只留 woff2，去掉旧格式的回退文件
    name: 'woff2-only', enforce: 'pre',
    transform: (code, id) => id.includes('@fontsource') && id.endsWith('.css') ? code.replace(/,\s*url\([^)]+\.woff\) format\('woff'\)/g, '') : undefined,
  }],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, assetsInlineLimit: 0 },
})
