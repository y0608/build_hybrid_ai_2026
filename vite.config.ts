import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: { rollupOptions: { input: { main: 'index.html', spike: 'spike.html' } } },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Receipt Scanner',
        short_name: 'Receipts',
        description: 'Scan Bulgarian fiscal receipts with on-device AI, cloud fallback when needed.',
        lang: 'en',
        start_url: '/',
        display: 'standalone',
        theme_color: '#1a73e8',
        background_color: '#f6f7f9',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Firebase Auth's popup handler lives under /__/ on the Hosting domain; never serve the app shell there.
        navigateFallbackDenylist: [/^\/__\//, /^\/spike/],
      },
    }),
  ],
});
