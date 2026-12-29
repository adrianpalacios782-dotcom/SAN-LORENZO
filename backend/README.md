# Backend — Guía conversacional de Huella Chapaca

API en Node.js + Express + TypeScript que conecta el chat en pantalla del recorrido 3D de la Casa del Moto Méndez (`src/components/GuideChat.tsx`) con la API de Groq.

Vive en `backend/` dentro del mismo repositorio que el frontend (que está en la raíz). Tiene su propio `package.json` y `package-lock.json` y se instala con **npm** (el frontend de la raíz sigue usando **pnpm**).

## Qué incluye

- `GET /health` y `GET /api/guide/health` → `{ status: "ok", service: "huella-chapaca-guide-api", aiConfigured: boolean }` (sin consumir cupo de rate-limit).
- `POST /api/guide/chat` → respuesta de texto de la guía para `spaceId` + `question` + `history` (máx. 8 mensajes).
- Integración con Groq (`GROQ_MODEL`, por defecto `openai/gpt-oss-20b`) con timeout de 25 s.
- Base de conocimiento `src/data/knowledge.json` sincronizada automáticamente desde `src/data/motoMendezSpaces.ts` (7 salas + temas generales).
- Prompt con reglas anti-alucinación histórica, respuestas en español cálido y texto plano (sin markdown).
- Validación con Zod (`question` 2–1200 caracteres, `spaceId` de las 7 salas), Helmet, CORS configurable y rate-limit (15 preguntas/min por IP por defecto).
- No guarda historial en servidor ni en base de datos.

## Arranque rápido (recomendado: lanzador del proyecto)

Desde la raíz del repositorio:

```bash
./iniciar-dev.sh        # Linux (o doble clic)
iniciar-dev.bat         # Windows (también vista-previa-produccion.bat)
```

Los lanzadores arrancan automáticamente este backend (mediante `scripts/chat-backend.mjs`), crean `backend/.env` si falta, instalan sus dependencias si hace falta, lo cierran al salir de Vite y muestran su log en `node_modules/.cache/huella-tunel/backend-<puerto>.log`.

- `CHAT_BACKEND=0` desactiva el backend en los lanzadores.
- Los lanzadores fijan `CHAT_PID_FILE` por puerto (`node_modules/.cache/huella-tunel/backend-<puerto>.pid`): si un lanzador reutiliza el `8787` ya ocupado, no crea PID y al cerrarse no detiene el backend ajeno.
- El puerto por defecto es **8787** (coincide con el `target` del proxy en `vite.config.ts` y con `PORT=8787` en `backend/.env`). Si cambias `PORT` en `backend/.env`, actualiza también `target` en `vite.config.ts`.

## Arranque manual (solo backend)

```bash
cd backend
npm install
cp .env.example .env    # Windows: copy .env.example .env
# Edita backend/.env y pega tu clave en GROQ_API_KEY=...
npm run dev             # tsx watch en http://localhost:8787
```

Con el frontend arrancado por separado (`npm run dev` en la raíz), Vite redirige `/api/*` al puerto 8787 mediante su proxy (`server.proxy` y `preview.proxy` en `vite.config.ts`).

## Obtener `GROQ_API_KEY`

1. Crea una cuenta en https://console.groq.com/ y entra en https://console.groq.com/keys.
2. Genera una API key y pégala en `backend/.env` como `GROQ_API_KEY=gsk_...`.
3. Nunca uses prefijo `VITE_` ni la pongas en el `.env` de la raíz: todo `VITE_*` se incrusta en el JavaScript público del navegador.
4. `backend/.env` está ignorado por git (`backend/.gitignore`).
5. Sin clave, el backend arranca igual: `/health` devuelve `aiConfigured: false` y `/chat` responde HTTP 503 con un mensaje claro.

Los modelos y límites gratuitos de Groq pueden cambiar; revisa https://console.groq.com/docs/models y https://console.groq.com/docs/rate-limits.

## Sincronizar la base de conocimiento

`src/data/motoMendezSpaces.ts` es la fuente única de textos del recorrido (resúmenes, hotspots, guion y saludos/preguntas del chat en `guide.chat`).

Cada vez que edites descripciones, hotspots o cues allí, regenera `backend/src/data/knowledge.json` con:

```bash
npm --prefix backend run sync-knowledge
```

Luego reinicia el backend si estaba corriendo (con `npm run dev` de `tsx watch`, al ser `knowledge.json` importado con `with { type: 'json' }`, `tsx` recarga el módulo automáticamente al cambiar el JSON).

El script también usa IDs de hotspots documentados para armar `generalTopics` (biografía del Moto Méndez, Independencia / La Tablada, San Lorenzo y cultura chapaca). Si renombras o eliminas alguno de esos hotspots en `motoMendezSpaces.ts`, ajusta `SPECIFIC_PENDING` o los IDs de `hotspotFact()` en `backend/scripts/sync-knowledge.ts`.

Las fichas llevan `status` «pendiente de validación patrimonial» y el chat muestra ese aviso de forma permanente en su pie. Cuando el contenido se valide con fuentes municipales/académicas, ajusta `status` y las reglas editoriales en `scripts/sync-knowledge.ts`.

## Endpoints

### `GET /health` y `GET /api/guide/health`

```json
{ "status": "ok", "service": "huella-chapaca-guide-api", "aiConfigured": false }
```

### `POST /api/guide/chat`

Petición:

```json
{
  "question": "¿Quién fue el Moto Méndez?",
  "spaceId": "exterior-fachada",
  "history": [{ "role": "user", "content": "Hola" }, { "role": "assistant", "content": "¡Bienvenido!" }]
}
```

Respuesta 200:

```json
{
  "answer": "...",
  "spaceId": "exterior-fachada",
  "source": "groq",
  "disclaimer": "Respuesta generada a partir del contenido preliminar del recorrido. Su contenido puede estar pendiente de validación patrimonial."
}
```

Códigos de error (siempre JSON): `400` (petición inválida o JSON malformado), `403` (`CORS_ORIGIN_NOT_ALLOWED` en llamada directa), `429` (`RATE_LIMIT` o límite de Groq), `503` (`GROQ_API_KEY_MISSING`), `502` (`AI_UNAVAILABLE`, error o timeout de Groq).

## CORS y `FRONTEND_ORIGIN`

Por defecto el navegador llama a `/api/...` relativo y pasa por el proxy de Vite (`vite.config.ts`), que elimina la cabecera `Origin` antes de reenviar al backend (`proxyReq.removeHeader('origin')`). Así funciona igual en `localhost`, en la IP WiFi del celular y en el túnel HTTPS de Cloudflare sin configurar CORS.

`FRONTEND_ORIGIN` en `backend/.env` solo se necesita si usas `VITE_GUIDE_API_URL` para llamar al backend **directamente** desde el navegador (por ejemplo `VITE_GUIDE_API_URL=http://192.168.1.50:8787`), en cuyo caso incluye el origen exacto del frontend (separado por comas, p. ej. `http://localhost:5173,http://192.168.1.50:5173`).

## Comandos

Desde `backend/` (o con `npm --prefix backend run ...` desde la raíz):

- `npm run dev` — desarrollo con recarga (`tsx watch src/server.ts`).
- `npm run start` — ejecuta `dist/server.js` (tras compilar).
- `npm run build` — compila a `backend/dist/`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run sync-knowledge` — regenera `src/data/knowledge.json` desde `src/data/motoMendezSpaces.ts`.

## Alcance

Este backend y el chat (`GuideChat.tsx`) son **solo texto**: responden en español y no usan TTS, subtítulos ni avatar 3D. El recorrido tiene por separado su narración con MP3 + subtítulos ES/EN (`useGuideNarration.ts`, `GuidePlayer`) y el avatar 3D (`public/models/guia_huella_chapaca.glb`, animado desde `engine.ts`); están conectados entre sí, no al chat.

Para un despliegue público en producción hay dos caminos documentados en [`docs/DESPLIEGUE-VERCEL.md`](../docs/DESPLIEGUE-VERCEL.md): convertir este backend a funciones serverless en `api/` dentro del mismo proyecto de Vercel, o hospedar este Express aparte y apuntar el frontend con `VITE_GUIDE_API_URL` + `FRONTEND_ORIGIN`. En ambos casos se debe configurar HTTPS, CORS de producción, límites antiabuso y política de privacidad.
