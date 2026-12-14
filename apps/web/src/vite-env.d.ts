/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __H4CK_BUILD_ID__: string;

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
