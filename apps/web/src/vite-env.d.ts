/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** owner/name of the private data repo, set at build time (plan: Configuration). */
  readonly VITE_DATA_REPO: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** The commit this was built from, e.g. "2026-12-28 (f44787d)" (vite.config.ts). */
declare const __APP_VERSION__: string;

/** Side-effect import with no types: replaces Pixi's generated code so the CSP needs no 'unsafe-eval'. */
declare module 'pixi.js/unsafe-eval';
