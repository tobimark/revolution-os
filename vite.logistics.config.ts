import { defineConfig, mergeConfig } from 'vite';
import config from './vite.config';
// Compatibility with existing bookmarks and verification scripts.
export default mergeConfig(config, defineConfig({
  server: { port: 5174, strictPort: true }, build: { outDir: 'dist-logistics-model' },
}));
