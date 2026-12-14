import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2020",
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1500,
    reportCompressedSize: false,
  },
  server: { host: "127.0.0.1", port: 5178, strictPort: true },
});
