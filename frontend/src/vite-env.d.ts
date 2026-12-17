/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin of the API for realtime connections when it differs from the web app's. */
  readonly VITE_SOCKET_URL?: string;
}
