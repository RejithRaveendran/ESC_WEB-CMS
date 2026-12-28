import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@shared': path.resolve(import.meta.dirname, '../shared'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      // Live content from a local ESC Content Studio (on the server the CMS writes /content/ itself).
      // If the CMS is not running, the request fails and the bundled shared/*.json is used.
      '/content': {
        target: 'http://localhost:8080',
        rewrite: (p) => p.replace(/^\/content/, '/api/public/export/dvgw'),
      },
    },
    fs: { allow: ['..'] },
  },
});
