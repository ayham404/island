import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', 'ISLAND_')
  const proxy = { '/api': env.ISLAND_API_ORIGIN || 'http://127.0.0.1:8000' }

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        manifest: {
          name: 'ISLAND',
          short_name: 'ISLAND',
          description: 'Business Never Stops.',
          start_url: '/',
          display: 'standalone',
          background_color: '#080e12',
          theme_color: '#080e12',
          icons: [
            { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // Fonts and icons join the shell, so an offline reload looks the same.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        },
      }),
    ],
    server: { proxy, host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { proxy, host: '127.0.0.1', port: 4173, strictPort: true },
    test: { include: ['src/**/*.test.ts'] },
  }
})
