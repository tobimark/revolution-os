import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
export default defineConfig({
  plugins: [react()], base: './',
  server: { host: '127.0.0.1', port: 5173 },
  build: { chunkSizeWarningLimit: 1400, rollupOptions: { input: {
    main: resolve(import.meta.dirname, 'index.html'),
    logistics: resolve(import.meta.dirname, 'logistics-model.html'),
  } } },
});
