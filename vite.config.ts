import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Los modelos Gaussian Splat (.spz / .ply) se sirven tal cual desde /public.
  assetsInclude: ['**/*.spz', '**/*.ply', '**/*.glb'],
  build: {
    chunkSizeWarningLimit: 1500,
  },
})
