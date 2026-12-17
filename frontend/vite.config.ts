import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // three.js is only reached through a lazy import; pre-bundle it so the dev server
  // does not reload the page the first time someone opens the 3D cinema.
  optimizeDeps: { include: ['three', '@react-three/fiber', '@react-three/drei'] },
  // The 3D hall (three.js) is a lazy chunk of ~900 kB loaded only when someone opens it.
  build: { chunkSizeWarningLimit: 1000 },
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', ws: true } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
});
