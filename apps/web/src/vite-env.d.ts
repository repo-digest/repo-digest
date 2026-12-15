/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** owner/name of the private data repo, set at build time (plan: Configuration). */
  readonly VITE_DATA_REPO: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Side-effect import with no types: replaces Pixi's generated code so the CSP needs no 'unsafe-eval'. */
declare module 'pixi.js/unsafe-eval';
