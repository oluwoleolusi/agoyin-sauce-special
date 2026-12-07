/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Link previews (WhatsApp, Facebook, X) need an absolute og:image URL. Fill it
 * from VITE_APP_BASE_URL; without that variable, drop those tags rather than
 * ship a broken URL.
 */
function socialImageUrl(siteUrl: string | undefined): Plugin {
  return {
    name: 'social-image-url',
    transformIndexHtml(html) {
      const base = siteUrl?.replace(/\/+$/, '')
      return base
        ? html.replaceAll('__SITE_URL__', base)
        : html.replace(/^.*__SITE_URL__.*\r?\n/gm, '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    socialImageUrl(loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_BASE_URL),
  ],
  server: {
    allowedHosts: ['often-arbitrary-virginia-weddings.trycloudflare.com'],
  },
  build: {
    rolldownOptions: {
      output: {
        // Libraries change less often than the app: separate chunks cache
        // across releases and download in parallel.
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/,
            },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Database tests boot an in-memory Postgres (PGlite) per file.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Each worker holds its own PGlite databases; more workers run out of memory.
    maxWorkers: 2,
    include: ['src/**/*.test.{ts,tsx}', 'supabase/**/*.test.ts'],
    // Tests always run in preview mode, never against the project in .env.local.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
  },
}))
