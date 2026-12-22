import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  build: { cssTarget: ['safari16', 'chrome111'], chunkSizeWarningLimit: 700 },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'icon-180.png'],
      manifest: {
        name: 'Magicandian',
        short_name: 'Magicandian',
        description: 'Prezzi, collezione, aperture simulate e mazzi competitivi per Magic, Pokémon e Yu-Gi-Oh!.',
        lang: 'it',
        display: 'standalone',
        background_color: '#0b4735',
        theme_color: '#0b4735',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['data/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/data/ygo-img/'),
            handler: 'CacheFirst',
            options: { cacheName: 'immagini-ygo', expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 90, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes('/data/'),
            handler: 'NetworkFirst',
            options: { cacheName: 'dati', networkTimeoutSeconds: 8, expiration: { maxEntries: 90 } },
          },
          {
            urlPattern: ({ url }) => ['cards.scryfall.io', 'assets.tcgdex.net', 'images.scrydex.com', 'raw.githubusercontent.com', 'svgs.scryfall.io'].includes(url.hostname),
            handler: 'CacheFirst',
            options: { cacheName: 'immagini', expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 60, purgeOnQuotaError: true }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
})
