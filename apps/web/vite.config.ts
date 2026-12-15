import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// R14: Pages can't send headers, so the CSP is a <meta> tag. Build only: Vite's dev server needs inline scripts.
const CSP = [
  "default-src 'self'",
  // 'self': the Live2D receptionist's model files are fetched from the app's own origin.
  "connect-src 'self' https://api.github.com",
  // 'wasm-unsafe-eval': the Live2D Cubism Core runtime is WebAssembly. It allows compiling Wasm only, not eval().
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ');

const cspMeta = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head-prepend',
    },
  ],
});

export default defineConfig({
  root: import.meta.dirname,
  base: process.env['VITE_BASE'] ?? '/',
  resolve: { conditions: ['@repo-digest/source', ...defaultClientConditions] },
  build: { outDir: 'dist', emptyOutDir: true },
  plugins: [
    react(),
    cspMeta(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script', // external script, allowed by script-src 'self'
      manifest: {
        name: 'Repo Digest',
        short_name: 'Digest',
        description: 'Interesting GitHub repos, every day.',
        display: 'standalone',
        start_url: '.',
        theme_color: '#1b110a',
        background_color: '#1b110a',
        icons: [], // T054
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        // Take over the page on first install, so its first fetches (e.g. the receptionist's files,
        // see live2d-assets.ts) already go through the cache.
        clientsClaim: true,
        // The Live2D receptionist (local-only, ~4 MB) is cached on first use instead of precached.
        globIgnores: ['**/*-vietnamese-*', 'live2d/**'],
        runtimeCaching: [
          {
            urlPattern: /\/live2d\//,
            handler: 'CacheFirst',
            options: { cacheName: 'live2d' },
          },
        ],
      },
    }),
  ],
});
