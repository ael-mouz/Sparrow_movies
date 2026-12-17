/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Origin of the API when it differs from the web app's (e.g. Render behind Vercel). Realtime
   * connections and media go there directly; other requests go through the web host's /api rewrite.
   */
  readonly VITE_API_URL?: string;
}
