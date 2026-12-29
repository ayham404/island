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
          background_color: '#071116',
          theme_color: '#071116',
          icons: [
            { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2,ttf,otf}'],
          // The stable terminal entry must get a new cache revision on every code change.
          dontCacheBustURLsMatching: /-[\w-]{8}\.(?:js|css)$/,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api(?:\/|$)/],
        },
      }),
    ],
    build: {
      rollupOptions: {
        input: { main: 'index.html', terminal: 'src/services/terminal.ts', islandExperience: 'src/services/islandExperience.ts' },
        preserveEntrySignatures: 'exports-only',
        output: {
          entryFileNames: chunk => chunk.name === 'terminal' || chunk.name === 'islandExperience'
            ? 'assets/[name].js' : 'assets/[name]-[hash].js',
        },
      },
    },
    server: { proxy, host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { proxy, host: '127.0.0.1', port: 4173, strictPort: true },
    test: { include: ['src/**/*.test.ts'] },
  }
})
