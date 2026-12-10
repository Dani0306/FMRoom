/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { securityHeaders } from './vite-plugins/security-headers.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // Must come before react(): it rewrites route files so each page is its own chunk.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      // Our own worker (src/sw.ts): it precaches the shell now and receives pushes in O4.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // A new version waits for the person to press Reload (see UpdatePrompt).
      registerType: 'prompt',
      injectRegister: false,
      // The browser fetches install icons itself; the worker does not need to keep them.
      includeManifestIcons: false,
      // Off in `npm run dev`: a worker there would serve yesterday's files.
      devOptions: { enabled: false },
      // The manifest is read before any code runs, so it cannot use the dictionaries:
      // it is in Spanish, the default language. Forge black: the status bar and the splash
      // screen match the black sidebar and the monogram icon in both themes.
      manifest: {
        name: 'FMRoom',
        short_name: 'FMRoom',
        description: 'El chat privado del equipo de FMR.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#0b0b0d',
        background_color: '#0b0b0d',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,webmanifest}'],
        globIgnores: ['pwa-*.png', 'maskable-*.png', 'apple-touch-icon-*.png'],
      },
    }),
    // P1: dist/_headers for Cloudflare Pages (the content security policy, caching).
    securityHeaders(),
  ],
  resolve: {
    // `@/` resolves to `src/`, from the paths in tsconfig.app.json.
    tsconfigPaths: true,
  },
  server: {
    // Fixed port: Auth's redirect list knows only http://localhost:5173.
    port: 5173,
    strictPort: true,
  },
  build: {
    // dist/.vite/manifest.json lists each chunk's imports; the size check reads it.
    manifest: true,
  },
  preview: {
    // The production build, for speed measurements and the offline test.
    port: 4173,
    strictPort: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'vite-plugins/**/*.test.ts'],
  },
})
