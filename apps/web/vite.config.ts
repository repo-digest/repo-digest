import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// R14: Pages can't send headers, so the CSP is a <meta> tag. Build only: Vite's dev server needs inline scripts.
const CSP = [
  "default-src 'self'",
  'connect-src https://api.github.com',
  "script-src 'self'",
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
        theme_color: '#0f172a',
        background_color: '#0f172a',
        icons: [], // T054
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'] },
    }),
  ],
});
