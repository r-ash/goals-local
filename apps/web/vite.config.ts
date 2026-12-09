/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import wasm from 'vite-plugin-wasm';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    wasm(),
    // Precache the app shell, the model worker and every WASM file so a cold load works offline.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'lf-local',
        short_name: 'lf-local',
        description: 'Local-first Goals model: explore HIV intervention Scenarios offline.',
        theme_color: '#1d4ed8',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '.',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,svg,webmanifest}'],
        // The Pyodide assets (~20 MB) are not precached: the app caches them in the background
        // (lib/offlineImport.ts) through the routes below.
        globIgnores: ['pyodide/**'],
        runtimeCaching: [
          {
            // Always the deployed manifest when online, so a changed tool set is noticed.
            urlPattern: ({ url }) => url.pathname.endsWith('/pyodide/manifest.json'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'lf-pyodide',
              networkTimeoutSeconds: 3,
              cacheableResponse: { statuses: [200] },
              matchOptions: { ignoreVary: true },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/pyodide/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lf-pyodide',
              cacheableResponse: { statuses: [200] },
              // Module scripts are fetched with an Origin header; the dev/preview server sends
              // `Vary: Origin`, which would otherwise make cached .mjs files miss.
              matchOptions: { ignoreVary: true },
              rangeRequests: true,
            },
          },
        ],
        maximumFileSizeToCacheInBytes: 40 * 1024 * 1024,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  worker: { format: 'es', plugins: () => [wasm()] },
  build: { target: 'esnext' },
  optimizeDeps: { esbuildOptions: { target: 'esnext' }, exclude: ['@automerge/automerge'] },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
});
