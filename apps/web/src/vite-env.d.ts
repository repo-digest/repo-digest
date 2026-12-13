/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** owner/name of the private data repo, set at build time (plan: Configuration). */
  readonly VITE_DATA_REPO: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
