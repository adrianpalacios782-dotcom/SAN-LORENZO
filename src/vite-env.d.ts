/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Clave API opcional para carga remota de Gaussian Splats desde Atlas.
   * Nunca hardcodees claves en el código; configúrala en `.env` (ignorado por git).
   */
  readonly VITE_ATLAS_API_KEY?: string
  /**
   * URL base opcional del backend de la guía conversacional.
   * Vacía = rutas relativas `/api/...` (proxy de Vite en dev/preview).
   */
  readonly VITE_GUIDE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
