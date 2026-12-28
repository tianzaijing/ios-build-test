import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
export default defineConfig({
  plugins: [react(), { name: 'build-self-contained-offline-ocr', closeBundle() { execFileSync(process.execPath, ['scripts/postbuild.mjs'], { stdio: 'inherit' }); } }],
  base: './',
  server: { port: 5173, strictPort: true },
  build: { chunkSizeWarningLimit: 1000, rollupOptions: { output: { manualChunks: { charts: ['recharts'] } } } },
});
