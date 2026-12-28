import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: the PHP API runs on :8080 (see README). Build output goes into ../public,
// next to public/api and public/uploads, so it is not emptied on build.
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:8080',
      '/uploads': 'http://localhost:8080',
    },
  },
  build: {
    outDir: '../public',
    emptyOutDir: false,
    assetsDir: 'assets',
  },
});
