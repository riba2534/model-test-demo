import {defineConfig} from 'vite'
export default defineConfig({publicDir:'art',build:{target:'es2022',rollupOptions:{output:{manualChunks:{engine:['three']}}}}})
