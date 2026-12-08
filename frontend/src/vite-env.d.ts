/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** API origin; empty means same origin (Django serves the built app). */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
