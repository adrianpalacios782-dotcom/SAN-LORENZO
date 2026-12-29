# Guía de despliegue en Vercel (proyecto + chatbot con IA)

> Documento de referencia para cuando decidamos subir el recorrido 3D/VR de la Casa del Moto Méndez a producción en Vercel **con el chatbot funcionando de verdad**.

---

## 1. Por qué NO funciona el chat si subimos el proyecto tal cual a Vercel

Hoy el chat funciona en local, WiFi y túnel porque **Vite** hace de puente:

- El navegador llama a rutas relativas `/api/guide/chat` y `/api/guide/health` (ver `src/components/moto-mendez/virtualGuideApi.ts`).
- `vite.config.ts` (`server` y `preview`) redirige `/api/*` a `http://localhost:8787`, donde corre nuestro Express (`backend/`).

En Vercel eso **no ocurre por defecto**:

1. `vercel.json` publica únicamente el build estático del frontend (`npm run build` → `dist/`). **Vercel no arranca `backend/src/server.ts`** (Express es un proceso Node permanente, Vercel no lo ejecuta como estático).
2. El rewrite SPA de `vercel.json`:
   ```json
   { "source": "/((?!assets/|images/|models/|audio/|favicon).*)", "destination": "/index.html" }
   ```
   **también atrapa `/api/*`** y devuelve `index.html` (HTML, código `200`) en lugar de JSON. El frontend detecta que `content-type` no es `application/json` y muestra la guía como «No disponible ahora».

Por eso, **poner solo `GROQ_API_KEY` en el panel de Vercel sin tocar código NO basta**. Hay que elegir una de las dos opciones siguientes.

---

## 2. Opción A — Todo en el MISMO proyecto de Vercel (recomendada)

Consiste en exponer el backend como **Serverless Functions** de Vercel dentro de la carpeta `api/` de la raíz, en el mismo dominio que el frontend (`https://tu-proyecto.vercel.app/api/...`).

### Ventajas
- Un solo deploy, un solo dominio, cero problemas de CORS ni de contenido mixto (HTTP/HTTPS).
- El frontend sigue llamando a `/api/...` relativo (`VITE_GUIDE_API_URL` vacía).
- `GROQ_API_KEY` vive solo en el servidor de Vercel y nunca llega al navegador.

### 2.1 Cambios de código necesarios antes del deploy

1. **Separar la lógica del chat de Express para poder reutilizarla.**
   - Hoy la validación Zod, las llamadas a `askGroq` y el mapeo de errores (`400`, `429`, `502`, `503`) están dentro de `backend/src/routes/guide.ts` (acoplado a `req`/`res` de Express).
   - Extraer ese núcleo a una función pura compartida, por ejemplo `handleGuideChat(body: unknown)` que reciba el JSON ya parseado y devuelva `{ status: number; body: Record<string, unknown> }`.
   - Tanto la ruta de Express (local) como la función serverless de Vercel llamarían a esa misma función. Así las reglas, el prompt y los mensajes de error no se duplican ni divergen.

2. **Crear las funciones serverless en la raíz** (Vercel mapea `api/**/*.ts` a rutas URL automáticamente):
   - `api/guide/chat.ts` → atiende `POST /api/guide/chat`. Debe:
     - Rechazar métodos que no sean `POST` con `405` en JSON.
     - Llamar al núcleo compartido y responder con `res.status(status).json(body)` y cabecera `Cache-Control: no-store`.
     - Devolver **siempre JSON** (también en excepciones no previstas: `502` JSON), nunca una página HTML de error.
   - `api/guide/health.ts` → atiende `GET /api/guide/health` y devuelve `{ status: 'ok', service: 'huella-chapaca-guide-api', aiConfigured: Boolean(process.env.GROQ_API_KEY) }` (sin rate-limit).

3. **Cuidar las dependencias en la raíz (`package.json` de la raíz):**
   - `zod` hoy **solo está en `backend/package.json`**, NO en el `package.json` de la raíz. Si `api/guide/chat.ts` importa `zod`, hay que instalarlo también en la raíz (`pnpm add zod`, para mantener `pnpm-lock.yaml` coherente).
   - `groq.ts` usa `fetch` nativo contra `https://api.groq.com/openai/v1/chat/completions` (**no usa el paquete `groq-sdk`**), así que no hace falta instalar SDK extra.
   - `groq.ts` y `knowledge.ts` importan `env` desde `backend/src/config/env.ts`, que hace `import 'dotenv/config'`. En Vercel las variables ya vienen en `process.env` (dotenv no las pisa), pero conviene asegurarse de que el bundler de Vercel resuelva esos imports fuera de `api/` (TypeScript con `rootDir` adecuado o imports relativos directos `../../backend/src/...`).
   - `knowledge.ts` importa `knowledge.json` con `with { type: 'json' }`. Verificar en local con `vercel build` / `vercel dev` que Vercel empaqueta el JSON correctamente (si diera problema con import attributes en el bundler, cambiar a `import knowledge from '../data/knowledge.json'` con `resolveJsonModule` o leerlo con `fs`/`path.join(process.cwd(), ...)` incluyéndolo en `includeFiles`).

4. **Ajustar `vercel.json`:**
   - Excluir `api/` del rewrite hacia `index.html` (cambiar el negative lookahead):
     ```json
     { "source": "/((?!api/|assets/|images/|models/|audio/|favicon).*)", "destination": "/index.html" }
     ```
   - Dar margen de tiempo a la función de chat: Groq tiene timeout de **25 s** (`AbortSignal.timeout(25_000)`), así que la función debe permitir al menos 30 s:
     ```json
     "functions": {
       "api/guide/chat.ts": { "maxDuration": 30 }
     }
     ```
     (O `export const maxDuration = 30` dentro de `api/guide/chat.ts`.) Verificar que el plan de Vercel contratado (Hobby / Pro) permite ese `maxDuration`.

5. **Fijar el gestor de paquetes en Vercel.**
   - En la raíz hay `pnpm-lock.yaml` (gestor oficial del proyecto) y, desde el commit `e26c5ce` en `origin/main`, también apareció un `package-lock.json`.
   - Cuando existen ambos, Vercel puede autodetectar `npm` en vez de `pnpm` (o viceversa). En **Project Settings → Build & Development Settings** fijar explícitamente:
     - **Framework Preset**: `Vite`
     - **Build Command**: `npm run build` (o `vite build` según convenga; `npm run build` ya corre `tsc -b`)
     - **Output Directory**: `dist`
     - **Install Command**: `pnpm install` (o `pnpm install --frozen-lockfile`), acorde con el lockfile que queramos conservar.

6. **Rate limiting en serverless (limitación conocida aceptable para prototipo):**
   - En Express usamos `express-rate-limit` en memoria (15 req/min por IP). En Serverless Functions cada instancia («lambda») tiene su propia memoria y se reinicia al escalar, por lo que el límite es **aproximado por instancia**, no global.
   - Para un prototipo/museo con tráfico moderado es suficiente. Si más adelante se requiere un límite estricto global, conectar Upstash Redis / Vercel KV (p. ej. `@upstash/ratelimit`) usando la IP de `x-forwarded-for`.

### 2.2 Variables de entorno a poner en Vercel (Opción A)

En **Vercel → Project → Settings → Environment Variables** (marcar **Production** y también **Preview** si se quiere probar en URLs de preview):

| Variable | Valor | Marcar como | ¿Por qué? |
|---|---|---|---|
| `GROQ_API_KEY` | `gsk_...` (clave real de https://console.groq.com/keys) | Production, Preview (Sensitive) | La lee el servidor serverless en `process.env.GROQ_API_KEY`. **Jamás con prefijo `VITE_`** |
| `GROQ_MODEL` *(opcional)* | `openai/gpt-oss-20b` | Production, Preview | Ya es el valor por defecto en `backend/src/config/env.ts`; solo hace falta si queremos cambiar de modelo |
| `VITE_GUIDE_API_URL` | *(dejar sin definir o vacía)* | — | Al estar en el mismo dominio, el frontend usa `/api/...` relativo y no hay CORS |

**Reglas de oro:**
- **NUNCA** crear `VITE_GROQ_API_KEY` ni pegar la clave en ningún `.env` que se compile con `VITE_`: todo `VITE_*` queda escrito en texto plano dentro del JavaScript público de `dist/`.
- Después de crear o editar variables en Vercel hay que hacer **Redeploy** (Deployments → ⋯ → Redeploy, sin usar caché si se cambió alguna `VITE_`). Las variables `VITE_*` se incrustan en build time; las de funciones se leen en runtime, pero redeploy evita confusiones.

### 2.3 (Opcional) Probar las funciones serverless en local antes de subir

- Instalar Vercel CLI (`pnpm dlx vercel --version` o `npm i -g vercel`), enlazar con `vercel link` y traer las env vars con `vercel env pull` (cuidado: eso puede escribir `.env.local`; asegurarse de que esté gitignored y que `GROQ_API_KEY` quede en archivo no público).
- Ejecutar `vercel dev` para comprobar que `/api/guide/health` devuelve JSON y `/api/guide/chat` responde desde las funciones `api/` y no desde el rewrite de `index.html`.

---

## 3. Opción B — Frontend en Vercel + backend Express en otro hosting

Sirve si queremos seguir usando `backend/` exactamente como está (Railway, Render, Fly.io, VPS propio, etc.).

### 3.1 En el hosting del backend (Railway / Render / VPS)

- **Root Directory / directorio de trabajo**: `backend/`.
- **Install / Build**: `npm ci && npm run build` (compila a `backend/dist/`). Ojo: `backend` usa npm con su propio `package-lock.json`, no pnpm.
- **Start Command**: `npm start` (equivale a `node dist/server.js`).
- **Variables de entorno allí** (NO en Vercel):
  | Variable | Valor |
  |---|---|
  | `GROQ_API_KEY` | `gsk_...` (secreta) |
  | `GROQ_MODEL` *(opcional)* | `openai/gpt-oss-20b` |
  | `FRONTEND_ORIGIN` | `https://tu-dominio.vercel.app` (y otros dominios exactos separados por coma si se usan dominios propios o previews concretas; el servidor valida `origin` por igualdad exacta o `*`, ver `backend/src/server.ts` y `env.ts`) |
  | `NODE_ENV` | `production` |
  | `PORT` | Normalmente lo inyecta el propio hosting automáticamente (`env.ts` lo lee de `process.env.PORT`) |
- El servidor `backend/src/server.ts` ya usa `cors()` con lista blanca desde `FRONTEND_ORIGIN` y helmet; como el navegador llamará de dominio a dominio distinto, `FRONTEND_ORIGIN` **debe** incluir la URL exacta del frontend de Vercel (`https://...`, sin barra final).
- En planes gratuitos (p. ej. Render Free) el servicio se duerme por inactividad: la primera pregunta tras un rato puede tardar 30–60 s en «despertar» (el fetch del frontend no tiene timeout corto, pero la experiencia se degrada). Se puede mitigar con un ping externo periódico a `/health` o subiendo de plan.

### 3.2 En Vercel (solo frontend)

En **Vercel → Settings → Environment Variables**:

| Variable | Valor | Nota |
|---|---|---|
| `VITE_GUIDE_API_URL` | `https://tu-backend.up.railway.app` | URL pública del backend **sin** `/api` al final (el cliente ya añade `/api/guide/chat` y limpia `/` finales). Lleva `VITE_` porque es solo una URL pública, no un secreto |
| `GROQ_API_KEY` | **NO PONER** | En Opción B el backend corre fuera de Vercel; ponerla en Vercel no sirve de nada y arriesga el secreto |

- **Redeploy obligatorio** del frontend después de configurar `VITE_GUIDE_API_URL` (porque `VITE_*` se reemplaza en el bundle durante `vite build`).
- No hace falta tocar el rewrite de `api/` en `vercel.json` porque el navegador llamará directamente a `https://tu-backend.../api/...` y no a `/api` del dominio de Vercel.

---

## 4. Comparativa rápida: qué clave va en cada sitio

| Escenario | Dónde va `GROQ_API_KEY` | ¿En Vercel qué variables se ponen? | ¿`FRONTEND_ORIGIN` hace falta? |
|---|---|---|---|
| **Local / WiFi / Túnel** (actual) | `backend/.env` (ignorado por git) | N/A (local) | No (Vite quita `Origin` en el proxy `/api`) |
| **Opción A**: Serverless en el mismo Vercel | Vercel → Environment Variables | `GROQ_API_KEY` (sin `VITE_`). `VITE_GUIDE_API_URL` vacía | No (mismo origen) |
| **Opción B**: Backend Express externo + front Vercel | Panel del hosting del backend | Solo `VITE_GUIDE_API_URL=https://...` (pública). **No** `GROQ_API_KEY` | Sí, con el dominio exacto de Vercel |

---

## 5. Puntos adicionales a vigilar al subir (assets, peso y sync)

1. **Sincronizar la base de conocimiento antes de commitear:**
   - Si se editó `src/data/motoMendezSpaces.ts` (salas, hotspots, fichas), regenerar:
     ```bash
     npm --prefix backend run sync-knowledge
     ```
   - El archivo generado `backend/src/data/knowledge.json` **sí está versionado en git** (lo necesitan tanto Express como las funciones serverless). No hace falta ejecutar `sync-knowledge` en el build de Vercel si el JSON ya va commiteado actualizado.

2. **Assets pesados 3D y audio (traídos en `origin/main`, commit `e26c5ce`):**
   - El avatar `public/models/guia_huella_chapaca.glb` pesa **~32,8 MB** y los 7 MP3 de `public/audio/` suman **~11 MB**.
   - Vercel sirve archivos estáticos grandes desde su CDN, pero un GLB de 32,8 MB descargado por cada visitante (y cargado al entrar, según `engine.ts` `ensureGuide()`) puede hacer lenta la primera experiencia en datos móviles y consumir ancho de banda del plan (Hobby tiene límite de ancho de banda mensual).
   - Recomendaciones:
     - Optimizar/comprimir el `.glb` con `@gltf-transform/cli` (meshopt o Draco + compresión de texturas a WebP/KTX2, p. ej. `gltf-transform optimize guia_huella_chapaca.glb guia_huella_chapaca-opt.glb --compress meshopt --texture-compress webp`) antes de producción. Ojo: si se usa Draco/Meshopt hay que configurar sus decodificadores en el `GLTFLoader` de `engine.ts`.
     - Los MP3 ya están servidos desde `public/audio/` con caché de 7 días en `vercel.json` (`/audio/(.*)` y `/models/(.*)`). Si se modifica un MP3 con el mismo nombre, recordar que la caché CDN puede tardar hasta 7 días en refrescarse (mejor versionar nombre de archivo al reemplazarlo).

3. **Typecheck estricto en el build de Vercel:**
   - `npm run build` ejecuta `tsc -b && vite build` con `noUnusedLocals`, `noUnusedParameters` y `verbatimModuleSyntax` (`import type` obligatorio). Asegurarse de que los archivos nuevos de `api/` y cualquier refactor pasen `tsc` antes de pushear.

4. **Verificar que ninguna clave se filtró al bundle:**
   - Tras `npm run build`, comprobar que el prefijo de la clave NO aparece en `dist/`:
     ```bash
     grep -r "gsk_" dist/ || echo "OK: ninguna clave Groq en el bundle"
     ```

---

## 6. Checklist final el día que despleguemos

- [ ] Elegida Opción A (serverless en `api/` + `vercel.json` sin rewrite de `api/`) u Opción B (backend externo + `FRONTEND_ORIGIN` + `VITE_GUIDE_API_URL`).
- [ ] `npm --prefix backend run sync-knowledge` ejecutado y `knowledge.json` actualizado commiteado.
- [ ] `npm run build` en raíz OK y (si se usa backend Express) `npm --prefix backend run typecheck && npm --prefix backend run build` OK.
- [ ] Variables de entorno creadas en el sitio correcto (tabla de la sección 4) y **Redeploy** realizado después de crearlas.
- [ ] `curl -s https://TU-DOMINIO/api/guide/health` (Opción A) devuelve **JSON** con `"status":"ok"` y `"aiConfigured":true` (no HTML de `index.html`).
- [ ] En la web desplegada, abrir «Preguntar a la guía» y probar en 2–3 salas distintas:
  - Respuestas en español, 2–5 frases, texto plano sin markdown.
  - Saludo y sugerencias propios de cada sala.
  - Sin errores CORS en la consola de DevTools (pestaña Network → respuestas con `content-type: application/json`).
- [ ] Verificar en DevTools → Sources (o buscando en los `.js` servidos) que `GROQ_API_KEY` / `gsk_` **no** aparece por ningún lado.
