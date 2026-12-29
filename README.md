# Huella Chapaca · Casa del Moto Méndez — Recorrido 3D/VR

Experiencia web inmersiva (3D / VR) de la **Casa del Moto Méndez** en San Lorenzo, Tarija (Bolivia), parte del proyecto turístico **«Huella Chapaca · San Lorenzo te conquista»**.

Aplicación **single-page** con Vite 8 + React 19 + TypeScript + Tailwind v4 + Three.js, que incluye:

- Recorrido por **7 ambientes** con fotografías reales, hotspots históricos, mapa de navegación y modo «Viajar al pasado (1820)».
- **Narración guiada** por sala con 7 audios MP3 propios (`public/audio/`) y subtítulos **ES/EN**; si falta el audio, usa la voz del navegador (`speechSynthesis`).
- **Guía/avatar 3D** animado (`public/models/guia_huella_chapaca.glb`) que acompaña la narración.
- **Chat conversacional con IA** (solo texto, independiente de la narración): backend Express + Groq en `backend/`, integrado en el recorrido con saludo y sugerencias propias por cada sala.
- **Modo gafas (cardboard)** con giroscopio en móvil y soporte WebXR cuando el dispositivo lo permite.
- Lanzadores para **Linux y Windows** que arrancan frontend + backend (y opcionalmente un túnel público para compartir con celulares).

> **Contenido preliminar:** los textos históricos provienen del material del recorrido y están marcados como **pendiente de validación patrimonial**. El chat con IA tiene reglas explícitas para no inventar fechas, datos ni horarios y respeta las atribuciones de tradición del contenido.

---

## Arranque rápido

Requisitos: **Node.js ≥ 20.11** (probado con Node 24). El frontend se instala con **pnpm** (`pnpm-lock.yaml`); `backend/` tiene su propio proyecto **npm** (`backend/package-lock.json`).

### Con lanzadores (recomendado)

```bash
./iniciar-dev.sh        # Linux (también doble clic)
iniciar-dev.bat         # Windows
```

Qué hacen estos lanzadores (`iniciar-dev.sh` / `iniciar-dev.bat`):

1. Instalan dependencias si faltan.
2. Arrancan el **backend de la guía** (`backend/`, puerto **8787**) mediante `scripts/chat-backend.mjs`; si no existe `backend/.env`, lo crean a partir de `backend/.env.example`.
3. Arrancan **Vite** en el puerto **5173** (con `--host` para acceso desde el celular).
4. Levantan un **túnel público** temporal con `scripts/tunel.mjs` (Cloudflare Quick Tunnel vía `cloudflared`, o `localtunnel` si falla) e imprimen la URL para compartir.
5. Al cerrar (Ctrl+C) detienen Vite, el túnel y el backend que hayan iniciado.

Otras variables útiles de los lanzadores:

| Variable | Efecto |
|---|---|
| `TUNEL=0` | Desactiva el túnel público (solo local/WiFi). |
| `TUNEL_PORT=5180` | Cambia el puerto de Vite/local del túnel (por defecto `5173`). |
| `CHAT_BACKEND=0` | No arranca el backend del chat. |
| `BROWSER=none` | Evita abrir el navegador automáticamente (`--open`). |

Otros lanzadores Windows:

- **`vista-previa-produccion.bat`**: compila y sirve la vista previa de producción (`dist/`) en el puerto **4173**, con backend y túnel.
- **`compilar-build.bat`**: ejecuta el build de producción (`npm run build`).
- **`instalar-dependencias.bat`**: instala dependencias del frontend.

### Arranque manual (dos terminales)

```bash
# Terminal 1 — backend de la guía
npm --prefix backend install
cp backend/.env.example backend/.env    # Windows: copy backend\.env.example backend\.env
# Edita backend/.env y pon tu GROQ_API_KEY si quieres respuestas reales de IA
npm --prefix backend run dev            # http://localhost:8787

# Terminal 2 — frontend (raíz)
pnpm install
npm run dev                             # http://localhost:5173 (o: npm run dev -- --host)
```

En local, `vite.config.ts` redirige `/api/*` a `http://localhost:8787` tanto en `dev` como en `preview`, y elimina la cabecera `Origin` para que funcione igual en `localhost`, en la IP WiFi del celular y en el túnel HTTPS, sin configurar CORS.

### Obtener la clave de Groq

1. Crea una cuenta en <https://console.groq.com/> y entra en <https://console.groq.com/keys>.
2. Copia la clave en **`backend/.env`** como `GROQ_API_KEY=gsk_...`.
3. **Nunca** uses el prefijo `VITE_` ni la pongas en un `.env` de la raíz: todo `VITE_*` se incrusta en el JavaScript público del navegador. `backend/.env` está ignorado por git.

Sin clave, el backend y el chat funcionan igual pero `/health` indica `aiConfigured: false` y `/api/guide/chat` responde `503` con un mensaje amable; la interfaz muestra «No disponible ahora» y «Reintentar».

---

## Qué incluye el recorrido

### Las 7 salas (`src/data/motoMendezSpaces.ts`)

| `spaceId` | Nombre |
|---|---|
| `exterior-fachada` | Fachada Esquinera y Balcón |
| `zaguan-recepcion` | Zaguán de Ingreso |
| `galeria-reliquias` | Galería Principal · Sala de Armas |
| `dormitorio-historico` | Dormitorio Histórico |
| `balcon-mirador` | Balcón Superior · Mirador |
| `patio-mural` | Patio Central, Horno y Mural |
| `jardin-pozo` | Jardín Posterior y Pozo |

`src/data/motoMendezSpaces.ts` es la **fuente única de contenido**: navegación entre salas, hotspots, panoramas, guiones, audios, subtítulos EN, sugerencias del chat y configuración de modelos. Debe permanecer **sin imports** para que `tsx` pueda cargarlo desde `backend/scripts/sync-knowledge.ts`.

### Motor 3D/VR (`src/components/moto-mendez/engine.ts`)

- Render bajo demanda (solo redibuja con entrada, inercia, transiciones o modo inmersivo) y DPR adaptado a móvil/táctil/cardboard.
- Backdrops panorámicos con fotos reales (`public/images/moto-mendez/`): modo cilíndrico, domo clásico o equirectangular según la sala.
- **Avatar de la guía** (`public/models/guia_huella_chapaca.glb`, ~32,8 MB) con animaciones de saludo/habla sincronizadas con la narración.
- Modelos Gaussian Splat (`.spz` / `.ply`) o `.glb` por sala **opcionales**: ahora `MODELS_ENABLED = false`, por lo que no se piden modelos de sala y se usa el panorama fotográfico.
- «Viajar al pasado»: busca variantes `*-1820.*` o aplica filtro sepia con iluminación de época (recreación interpretativa, no documento histórico).
- Hotspots normalizados sobre la foto y anclaje 3D si existe modelo.
- El stick virtual (`Joystick`) está temporalmente desactivado (`JOYSTICK_ENABLED = false`).

### Narración y subtítulos (`useGuideNarration.ts` + `GuidePlayer`)

- 7 MP3 en `public/audio/` (uno por sala, referenciados en `guide.audio`).
- Subtítulos en español del `guide.cues`, con traducción opcional al inglés (`textEn`) desde el reproductor.
- Si el MP3 no está disponible, recurre a `speechSynthesis` (es-ES). El chat de IA **no** usa TTS ni controla la narración.

### Chat conversacional con IA (`GuideChat.tsx` + `backend/`)

- Botón **«Preguntar a la guía»** en el recorrido; panel de chat en español con saludo y 3 sugerencias por sala.
- Historial de hasta 8 turnos en memoria del navegador; se reinicia al cambiar de sala y aborta la petición en curso (`AbortController`).
- Indicador de estado con `/api/guide/health`, reintento de pregunta fallida y aviso permanente de validación patrimonial.
- Se oculta con CSS (sin perder historial) cuando hay mapa abierto, ficha de hotspot, controles ocultos o modo VR/gafas.
- **Solo texto**: no usa el avatar 3D ni la narración; esas piezas viven en `engine.ts`/`useGuideNarration.ts` y funcionan de forma independiente.

---

## API del backend (`backend/`)

Backend Node.js + Express + TypeScript en `backend/` (proyecto npm propio).

| Método y ruta | Descripción |
|---|---|
| `GET /health` y `GET /api/guide/health` | Estado sin consumir rate-limit: `{ status, service, aiConfigured }`. |
| `POST /api/guide/chat` | Pregunta a la guía. Body: `{ question (2–1200), spaceId, history? (≤8 turnos) }`. Respuesta 200: `{ answer, spaceId, source, disclaimer }`. |

- Validación con **Zod** (`spaceId` limitado a las 7 salas), Helmet, CORS configurable por `FRONTEND_ORIGIN` y rate-limit de **15 preguntas/min por IP** (configurable) solo en `/chat`.
- Errores siempre en JSON: `400` (`INVALID_REQUEST` / `INVALID_JSON`), `403` (`CORS_ORIGIN_NOT_ALLOWED` en llamadas directas), `429` (`RATE_LIMIT` / límite de Groq), `503` (`GROQ_API_KEY_MISSING`), `502` (`AI_UNAVAILABLE`).
- Prompt de guía turística cálida en español, texto plano sin markdown, respuestas de 2–5 frases, reglas anti-alucinación y atribución de tradiciones.
- Integración con Groq mediante `fetch` nativo (`GROQ_MODEL`, por defecto `openai/gpt-oss-20b`, timeout 25 s).
- No guarda historial ni datos en servidor.

Más detalles: [`backend/README.md`](backend/README.md), [`backend/docs/ARQUITECTURA.md`](backend/docs/ARQUITECTURA.md) y [`backend/docs/INTEGRACION-FRONTEND.md`](backend/docs/INTEGRACION-FRONTEND.md).

### Sincronizar la base de conocimiento

`backend/src/data/knowledge.json` se genera desde `src/data/motoMendezSpaces.ts` (7 salas + ficha general/temas). Después de editar textos, hotspots, cues o `guide.chat`:

```bash
npm --prefix backend run sync-knowledge
```

Si renombras hotspots usados por `sync-knowledge.ts`, ajusta los IDs allí.

---

## Variables de entorno

| Archivo | Variable | Uso |
|---|---|---|
| Raíz `.env` *(opcional)* | `VITE_GUIDE_API_URL` | URL base pública del backend si se llama **directo** (sin `/api` final). Vacía por defecto: se usan rutas relativas `/api/...` con el proxy de Vite. |
| Raíz `.env` *(opcional)* | `VITE_ATLAS_API_KEY` | Clave de generación de Gaussian Splats (Atlas). Todo `VITE_*` es público en el bundle; normalmente se deja vacía. |
| `backend/.env` *(ignorado por git)* | `GROQ_API_KEY` | Clave secreta de Groq. **Solo aquí**, nunca con prefijo `VITE_`. |
| `backend/.env` | `PORT` | Puerto del backend, por defecto `8787` (coincide con el proxy de `vite.config.ts`). |
| `backend/.env` | `FRONTEND_ORIGIN` | Orígenes permitidos (separados por coma) solo si el navegador llama directo al backend; con el proxy Vite no interviene. |
| `backend/.env` | `GROQ_MODEL` | Modelo de Groq; por defecto `openai/gpt-oss-20b`. |
| `backend/.env` | `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | Ventana y máximo de preguntas por IP; por defecto `60000` ms y `15`. |
| `backend/.env` | `NODE_ENV` | `development` / `production`. |

Plantillas versionadas: [`.env.example`](.env.example) y [`backend/.env.example`](backend/.env.example). Los `.env` reales están ignorados por git.

---

## Estructura del repositorio

```text
.
├── index.html                 # Entrada Vite (precarga imagen de portada, fuentes no bloqueantes)
├── package.json               # Scripts del frontend: dev, build, preview
├── pnpm-lock.yaml             # Lockfile del frontend (pnpm)
├── vite.config.ts             # React + Tailwind + proxy /api → localhost:8787 (server y preview)
├── vercel.json                # Deploy estático: rewrite SPA, cachés y headers
├── iniciar-dev.sh / .bat      # Lanzadores dev (Vite + túnel + backend)
├── vista-previa-produccion.bat# Lanzador preview producción (puerto 4173 + túnel + backend)
├── compilar-build.bat         # Build de producción en Windows
├── instalar-dependencias.bat  # Instalación de dependencias en Windows
├── docs/
│   └── DESPLIEGUE-VERCEL.md   # Guía de despliegue en Vercel (serverless vs backend externo)
├── scripts/
│   ├── chat-backend.mjs       # Supervisor del backend (reutiliza 8787 si existe, PID por puerto, watchdog)
│   └── tunel.mjs              # Túnel público con cloudflared (fallback localtunnel)
├── src/
│   ├── App.tsx / main.tsx     # Entrada React
│   ├── index.css              # Tailwind v4 + tokens de diseño + clases glass/animaciones
│   ├── data/
│   │   └── motoMendezSpaces.ts# Fuente única de las 7 salas, hotspots, guiones, audio EN/ES y chat
│   └── components/
│       ├── MotoMendezVR.tsx   # Estado global del recorrido, UI, narración, chat, VR/cardboard
│       ├── GuideChat.tsx      # Panel de chat con IA (saludos/sugerencias por sala)
│       └── moto-mendez/
│           ├── engine.ts              # Motor Three.js (escena, panoramas, avatar 3D, render on-demand)
│           ├── useGuideNarration.ts   # Narración MP3 + subtítulos + fallback speechSynthesis
│           ├── virtualGuideApi.ts     # Cliente HTTP del chat / health
│           └── icons.tsx              # Iconos SVG de la UI
├── backend/                   # Proyecto npm propio: API Express + Groq
│   ├── package.json / package-lock.json / tsconfig.json
│   ├── README.md
│   ├── docs/                  # ARQUITECTURA.md e INTEGRACION-FRONTEND.md
│   ├── scripts/sync-knowledge.ts
│   └── src/
│       ├── server.ts          # Express: helmet, CORS, errores JSON, 404
│       ├── config/env.ts      # Lectura de variables de entorno
│       ├── routes/guide.ts    # /health y /chat (Zod, rate-limit, mapeo de errores)
│       ├── services/groq.ts   # Prompt + llamada a Groq
│       ├── services/knowledge.ts # Acceso a knowledge.json
│       └── data/knowledge.json   # Generado desde motoMendezSpaces.ts
└── public/
    ├── audio/                 # 7 MP3 de narración por sala + audio/moto-mendez/README.md
    ├── models/                # guia_huella_chapaca.glb (avatar) + models/moto-mendez/README.md
    ├── images/moto-mendez/    # WebP de panoramas, hotspots y miniaturas del mapa
    └── favicon.png
```

`AGENTS.md` contiene las convenciones internas del proyecto y trampas conocidas (útil para quien siga desarrollando o use asistentes de IA).

---

## Comandos útiles

Desde la **raíz** (frontend):

```bash
pnpm install                     # instalar dependencias del frontend
npm run dev                      # servidor de desarrollo Vite
npm run build                    # tsc -b && vite build → dist/
npm run preview                  # sirve dist/ (proxy /api incluido)
```

Desde **`backend/`** (o con `npm --prefix backend ...`):

```bash
npm run dev                      # tsx watch src/server.ts (puerto 8787)
npm run typecheck                # tsc --noEmit
npm run build                    # compila a backend/dist/
npm start                        # ejecuta backend/dist/server.js
npm run sync-knowledge           # regenera src/data/knowledge.json
```

Notas para colaboradores:

- El frontend usa **pnpm**. En la raíz también existe un `package-lock.json` heredado del último merge; evita ejecutar `npm install` en la raíz para no mezclar lockfiles/árbol de dependencias. `backend/` sí usa **npm** con su propio `package-lock.json`.
- No hay lint/test configurados; la verificación automática es `npm run build` (incluye typecheck estricto con `noUnusedLocals`, `noUnusedParameters` y `verbatimModuleSyntax`).
- El contenido de cada sala (textos, hotspots, subtítulos del chat) se edita en `src/data/motoMendezSpaces.ts` y luego se sincroniza con `npm --prefix backend run sync-knowledge`.

---

## Despliegue en Vercel

El `vercel.json` actual publica el **frontend estático** (`dist/`) y su rewrite SPA también atrapa `/api/*`; **Vercel no ejecuta el Express de `backend/` tal cual**. Para que el chat funcione en producción hay dos caminos documentados en **[`docs/DESPLIEGUE-VERCEL.md`](docs/DESPLIEGUE-VERCEL.md)**:

1. **Opción A (recomendada):** funciones serverless de Vercel en `api/` que reutilicen la lógica de `backend/` + `GROQ_API_KEY` como variable de entorno de Vercel (sin prefijo `VITE_`).
2. **Opción B:** frontend estático en Vercel + `backend/` Express desplegado aparte (Railway/Render/VPS) con `GROQ_API_KEY` y `FRONTEND_ORIGIN`; en Vercel solo `VITE_GUIDE_API_URL`.

Nunca subas `GROQ_API_KEY` al repositorio ni la expongas con prefijo `VITE_`.

---

## Estado actual y pendientes conocidos

- **Chat con IA:** integrado y probado de punta a punta; las respuestas reales de Groq requieren `GROQ_API_KEY` en `backend/.env`.
- **Avatar 3D:** `guia_huella_chapaca.glb` pesa ~32,8 MB (y los MP3 ~11 MB); antes de producción conviene optimizarlo (p. ej. con `gltf-transform`) y revisar el ancho de banda del hosting.
- **Contenido patrimonial:** pendiente de validación documental con fuentes municipales/académicas; las fichas llevan `status` «pendiente de validación patrimonial».
- **Modelos Gaussian Splat por sala:** soportados si se colocan en `public/models/moto-mendez/` y se activa `MODELS_ENABLED`; hoy el recorrido usa panoramas fotográficos.
- **Stick virtual en pantalla:** desactivado temporalmente (`JOYSTICK_ENABLED = false`).
