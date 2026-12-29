import { defineConfig } from 'vite'
import type { ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// tsconfig.node.json tiene types: [] (sin @types/node), así que tipamos solo el método que usamos.
interface ProxyWithEvents {
  on(event: 'proxyReq', listener: (proxyReq: { removeHeader(name: string): void }) => void): void
}

// Proxy de la guía conversacional hacia Express (backend/, puerto 8787).
// Al llamar a /api relativo no hay CORS ni mixed content en localhost, IP WiFi o túnel HTTPS.
// En los POST el navegador envía Origin aunque sea same-origin con Vite: al retirarlo aquí, el
// CORS del backend solo interviene en llamadas directas (VITE_GUIDE_API_URL configurada).
const guideApiProxy: ProxyOptions = {
  target: 'http://localhost:8787',
  changeOrigin: true,
  configure(proxy) {
    ;(proxy as unknown as ProxyWithEvents).on('proxyReq', (proxyReq) => {
      proxyReq.removeHeader('origin')
    })
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Los modelos Gaussian Splat (.spz / .ply) se sirven tal cual desde /public.
  assetsInclude: ['**/*.spz', '**/*.ply', '**/*.glb'],
  server: {
    proxy: { '/api': guideApiProxy },
  },
  preview: {
    proxy: { '/api': guideApiProxy },
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
})
