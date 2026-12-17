# Optimizaciones recomendadas (fluidez / UX)

Análisis basado en el estado actual del repo (Vite + React + TS + Three.js + Spark). No se midió con profiler; son oportunidades concretas priorizadas por impacto/probabilidad.

## Estado de avance

- ✅ **Hecho (primera pasada):** fotos convertidas a WebP y assets muertos eliminados (14 MB → 1.2 MB); motor 3D cargado con `import()` dinámico (chunk inicial 857 KB → 269 KB); overlay de cambio de sala solo si la carga supera 220 ms; audio sin petición `HEAD` cuando `guide.audio` está vacío.
- ✅ **Hecho (segunda pasada):** render bajo demanda con `invalidate()` (en reposo se congelan grano, polvo de 1820 y pulso de anillos; en gafas/XR se mantiene continuo), DPR adaptativo automático (≤1.5 táctil/móvil, 2 escritorio, 1 gafas/XR), `updateLabels()` con tamaño cacheado y omitido en inmersivo, precarga de vecinos omitida con `saveData`/2G, y narración movida a `GuidePlayer` (el padre ya no se re-renderiza cada ~90 ms).
- ✅ **Hecho (tercera pasada):** sondeo de modelos 3D desactivado con `MODELS_ENABLED = false` (0 `HEAD` a `/models/`), texturas con `img.decode()` previo y anisotropía limitada a 4 en táctil, Google Fonts no bloqueantes, favicon 64×64 ligero, logs de diagnóstico solo en `DEV`, `vercel.json` con cache headers y rewrite SPA.
- 🟡 **Parcial:** punto 1 (no se generan variantes por uso; `gallery` no tiene consumidor en la UI).
- ⬜ **Pospuesto o descartado:** progreso real y Draco/Meshopt para modelos (aún no hay `.spz/.ply/.glb`; activar `MODELS_ENABLED`); toggle «Alto/Fluido» y `antialias: false` (descartados); fade de sala anterior en transiciones lentas; self-host de fuentes; PWA/service worker y `manualChunks` extra.

## 1) Imágenes (mayor impacto en carga inicial y saltos) — 🟡 Parcial
- ✅ **Hecho:** PNG/JPG convertidos a WebP (calidad 80, mismas dimensiones) y rutas actualizadas en `src/data/motoMendezSpaces.ts`; eliminados `moto-mendez-generada.jpg` (3 MB) y `public/san-lorenzo/` (2.7 MB).
- ✅ **Hecho (tercera pasada):** `loadTexture()` carga con `new Image()` + `img.decode()` antes de crear/subir la textura; anisotropía 4 en táctil/móvil y 8 en escritorio; favicon reducido a `public/favicon.png` 64×64 (5 KB).
- ↩️ **Descartado por ahora:** variantes `thumb`/`gallery`/`scene` (los WebP ya pesan 26–210 KB y `gallery` no se usa en la UI).

**Evidencia:** `public/images/moto-mendez/` pesa ~14 MB; varias PNG de 633 KB–1.9 MB (`07-jardin-pozo.png` 1.9M, `06c-horno.png` 1.7M, `05-balcon.png` 1.4M, etc.). `engine.loadTexture()` carga la imagen completa con `THREE.TextureLoader` y la usa como textura WebGL (sin resize ni variantes).

- **Convertir fotos grandes a WebP/AVIF (y/o JPEG) con tamaño máximo razonable** (p. ej. 1600–2048 px lado largo para panorama/fondo, 1024–1280 para miniaturas). Mantener PNG solo si se necesita transparencia (aquí son fotos).
- **Generar variantes por uso:**
  - `thumb` (el antiguo `moto-mendez-thumb.jpg` se reemplazó por un favicon 64×64; las escenas usan WebP completos).
  - `gallery` (tarjetas/hotspots) en tamaño chico.
  - `scene` (textura principal) en tamaño limitado.
- **Actualizar `src/data/motoMendezSpaces.ts`** para apuntar a los formatos optimizados (y/o soportar `image` + `imageFallback`).
- **Precarga con criterio:** hoy `preloadNeighbors()` precarga imágenes de salas conectadas en idle (`engine.ts`, `preloadNeighbors`). Está bien, pero con archivos de 1–2 MB puede saturar red móvil; precargar versión reducida o limitar a 1 vecino / solo en Wi‑Fi / tras interacción.
- **Cargar con `decode()`/`createImageBitmap`** antes de subir a GPU para evitar tirones al mostrar una sala (especialmente en móvil). Ej.: cargar `Image`, `await img.decode()`, luego `Texture`.

## 2) Render 3D (FPS en móviles / gafas) — ✅ Resuelto en lo acordado
- ✅ **Hecho:** DPR adaptativo automático (`(pointer: coarse)`/`maxTouchPoints` → tope 1.5, escritorio 2, gafas/XR 1); render bajo demanda vía `invalidate()` (en reposo no se dibuja; en `cardboard`/XR se mantiene continuo por el gaze y el estéreo); `updateLabels()` usa tamaño cacheado en `resize()` y se omite en inmersivo o sin etiquetas; precarga de vecinos omitida con `saveData` o `effectiveType` `2g`/`slow-2g`.
- ↩️ **Comportamiento acordado:** en reposo se congelan el grano del shader (`uTime`), el polvo de 1820 y el pulso de anillos (se reanudan con cualquier interacción). Descartados: toggle «Alto/Fluido» y `antialias: false`.

**Evidencia:** `engine.ts` crea `WebGLRenderer({ antialias: true })`, `setPixelRatio(Math.min(window.devicePixelRatio, 2))` y corre `setAnimationLoop` siempre. La escena de respaldo dibuja esfera backdrop + superficie foto + markers + polvo; en modo pasado suma shader/animación.

- **Pixel ratio adaptativo:** en móvil/VR bajar a `Math.min(devicePixelRatio, 1.5)` o `1` (opción por calidad: “Alto / Fluido”). En `cardboard`/XR preferir DPR bajo.
- **Desactivar/ajustar antialias según dispositivo:** AA cuesta en móviles; considerar `antialias: false` en pantallas HiDPI o con DPR bajo.
- **Pausar/ralentizar render cuando no se necesita:** el loop corre siempre; cuando no hay movimiento, no hay transición `past`, no hay gyro activo y no hay hover/gaze, se puede renderizar on-demand (o a menor tasa) en vez de cada frame.
- **Reducir trabajo por frame:**
  - `updateLabels()` proyecta todas las etiquetas cada frame; saltar cuando no cambió cámara/posición y cuando `immersive !== 'none'` ya se oculta (ya se hace), pero también hacer throttling.
  - `updateDust()` anima 260 partículas y marca `needsUpdate` cada frame solo en modo pasado (bien), pero se puede bajar N o desactivar en “modo fluido”.
  - El pulso de anillos (`navRings.forEach`) corre siempre; barato pero fácil de pausar si no hay movimiento.
- **Geometría/texturas del respaldo:** `PhotoSurface.buildGeometry(96,96)` y backdrop `SphereGeometry(60,48,24)` están OK; si hace falta, bajar segmentos en móvil.
- **Calidad de textura:** `anisotropy = min(8, maxAnisotropy)`; en móvil bajo bajar a 1–4. Considerar `texture.generateMipmaps` solo cuando aporte (sí para minificación).

## 3) Carga de JS / arranque — 🟡 Parcial
- ✅ **Hecho:** `MotoMendezEngine` se importa dinámicamente en `MotoMendezVR.tsx`; `engine` (605 KB) sale del chunk inicial, que bajó de 857 KB a 269 KB (230 → 84.6 KB gz). Spark ya se cargaba diferido en su propio chunk.
- ✅ **Hecho (tercera pasada):** Google Fonts con carga no bloqueante (`media="print"` + `onload`, `<noscript>` de respaldo); `manualChunks` extra descartado.

**Evidencia:** `index.html` carga Google Fonts de forma bloqueante (`link rel=stylesheet`). `main.tsx` importa `MotoMendezVR` estático; `engine.ts` importa Three + StereoEffect + Spark de forma estática (Spark se usa dinámicamente para el modelo, pero `@sparkjsdev/spark` también aparece en bundle). Vite `chunkSizeWarningLimit: 1500` sugiere chunks grandes.

- **Cargar la experiencia 3D bajo demanda (lazy):** `const MotoMendezVR = lazy(() => import('./components/MotoMendezVR'))` en `App.tsx` y mostrar una pantalla de inicio ligera. Reduce JS inicial percibido.
- **Dividir el motor 3D:** importar `engine.ts` (Three/Spark/StereoEffect) solo cuando el usuario entra al tour (dynamic import al iniciar). Esto separa el “peso pesado” del primer render.
- **Fonts no bloqueantes:** usar `display=swap` (ya está) y considerar self-host o preload selectivo; evitar FOIT. Mantener `preconnect` (ya existe).
- **Revisar `manualChunks` solo si hace falta:** Vite/Rollup ya separa; medir antes. El warning limit alto oculta problemas reales.

## 4) UX de carga percibida — 🟡 Parcial
- ✅ **Hecho:** el overlay de cambio de sala solo aparece si la carga supera 220 ms; en transiciones cacheadas se mantiene el frame anterior sin spinner.
- ⬜ Pospuesto: progreso real para modelos 3D (no hay `.spz/.ply/.glb` todavía).

**Evidencia:** al cambiar de sala (`useEffect` en `MotoMendezVR.tsx`) se pone `loading` y se llama `engine.loadSpace()`, que primero espera `loadTexture(space.image)` antes de construir la escena.

- **Mostrar la sala anterior / placeholder mientras carga la nueva textura** (hoy hay overlay “Cargando ambiente…” pero la textura nueva se espera completa). Alternativa: transición con fade y mantener último frame.
- **Prefetch de la primera sala en la pantalla de inicio** (mientras el usuario lee “Iniciar recorrido”).
- **Indicador de progreso real** para modelos 3D grandes (`.spz/.ply/.glb`) usando `Loader`/XHR progress; hoy solo `loading` boolean.
- **Cache de texturas/modelos ya implementado** (`textureCache`, `backdropCache`, `existsCache`) — bien; mantener y considerar límite/evicción si se agregan muchas salas.

## 5) Audio / narración — ✅ Resuelto
- ✅ **Hecho:** `guide.audio` vacío en los 7 ambientes; `useGuideNarration` omite el `HEAD` y el timeout de 3.5 s y pasa directo a TTS. Para futuros MP3, restaurar la ruta en `src/data/motoMendezSpaces.ts`.

**Evidencia:** `useGuideNarration.ts` hace `fetch(url, { method: 'HEAD' })` para detectar MP3 y cachea el resultado; reproduce con `<audio>` y hace fallback a TTS. `public/audio/moto-mendez/` solo tiene README (no mp3).

- **Si no habrá MP3 por ahora, evitar el HEAD por sala** (o marcar en datos `audio: null`/omitir) para ahorrar una request por cambio de sala.
- **Si se agregan MP3:** comprimir (mono, 64–96 kbps), `preload="metadata"` y precargar el de la sala siguiente solo en idle.
- **Liberar/pausar audio al salir de la sala** (ya hay manejo de ended/reset; validar que no queden requests pendientes en navegación rápida).

## 6) React / DOM — ✅ Resuelto
- ✅ **Hecho:** `useGuideNarration` vive dentro de `GuidePlayer` (con `forwardRef` y handle `play()`); el componente queda montado siempre y devuelve `null` cuando está oculto, conservando la narración. `enter()` llama `unlockNarration()` y `guideRef.current?.play()` dentro del gesto. El tick de ~90 ms solo re-renderiza `GuidePlayer`, no el árbol completo.

**Evidencia:** `MotoMendezVR.tsx` re-renderiza por estado (`spaceId`, `loading`, `time` de narración, etc.). `updateLabels()` escribe estilos DOM directo cada frame (fuera de React, bien para performance).

- **Evitar que el tick de narración re-renderice todo el árbol:** `useGuideNarration` actualiza `time` frecuentemente; aislar el componente de barra/progreso para que solo ese se re-renderice (memo/split).
- **Memoizar handlers/listas derivadas** donde aplique (`MAP_LINKS` ya es constante; bien).
- **`console.error/warn` en producción:** dejar warnings útiles pero considerar gate por `import.meta.env.DEV`.

## 7) Modelo 3D / assets (cuando existan) — ⬜ Pospuesto (no hay modelos)
- ✅ **Hecho:** `MODELS_ENABLED = false` en `src/data/motoMendezSpaces.ts` y salida temprana en `tryUpgradeToModel()`: sin `HEAD`/404 a `/models/moto-mendez/*` mientras no haya archivos. Cerrados en `DEV` los avisos de diagnóstico.

**Evidencia:** `models/moto-mendez/` solo tiene README; el código intenta `.spz/.ply/.glb` por sala (y variante `-1820`). `tryUpgradeToModel` prueba existencia con HEAD y luego carga.

- **No hacer probing excesivo:** si se sabe qué modelos existen, declararlos explícitamente en data para evitar 404/HEADs por candidato.
- **Para `.glb`:** usar Draco/Meshopt si aplica; para splats, preferir `.spz` (más compacto) y limitar tamaño.
- **Cancelar carga al cambiar de sala rápido:** `loadToken` ya evita aplicar resultados viejos (bien); además abortar fetch/loader cuando sea posible.

## 8) Build / entrega — 🟡 Parcial (`vercel.json` listo, falta desplegar)

**Evidencia:** `vite.config.ts` simple; Vercel comprime con Brotli/gzip automáticamente.

- ✅ **Hecho:** `vercel.json` con `Cache-Control` inmutable (1 año) para `/assets/*` y caché de 7 días para `/images`, `/models`, `/audio` y `/fonts`, más rewrite SPA excluyendo assets (incluido `/audio/`).
- ⬜ Pendiente al desplegar: comprobar que Vercel sirve `dist/` y que los headers se aplican.

- **Habilitar compresión Brotli/gzip en el servidor/CDN** (no en Vite dev). Para assets estáticos grandes es crítico.
- **Cache headers largos** para `/assets` con hash y para imágenes/modelos versionados.
- **`build.target`/modern output** por defecto de Vite 8 está bien; no tocar sin medir.
- **Considerar PWA/service worker** solo si se quiere uso offline; si no, no agregar complejidad.

## Orden sugerido (quick wins primero)

1. ✅ Comprimir/convertir imágenes de `public/images/moto-mendez/` (mayor reducción de peso real).
2. 🟡 Hacer lazy/dynamic import del tour y del engine 3D (import dinámico del engine hecho; `Intro` ya se muestra antes de cargar el motor).
3. ✅ Evitar HEAD de audio cuando no hay MP3 (o marcar `audio` vacío).
4. ✅ DPR adaptativo automático (sin toggle «modo fluido»).
5. ✅ Render on-demand cuando la escena está quieta.
6. ✅ Separar re-renders de la barra de narración.
7. ✅ Prefetch/UX de transición de salas (overlay con retardo hecho; fade de la sala anterior descartado por ahora).
8. ✅ Desactivar sondeo de modelos inexistentes, `decode()` de texturas, fuentes no bloqueantes y `vercel.json` (tercera pasada).

## Cómo medir (antes/después)

- Chrome DevTools Performance + Network (throttling 4G / CPU x4).
- WebGL FPS overlay / `renderer.info`.
- Lighthouse (Performance) en build de producción (`npm run build && npm run preview -- --host`).
- Probar en celular real (el caso de uso principal por `--host`/VR).
