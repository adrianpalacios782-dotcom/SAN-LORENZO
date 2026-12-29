# Integración con el frontend (ya implementada)

La integración del chat conversacional ya está conectada en este repositorio. Estos archivos forman parte del flujo:

| Archivo | Rol |
| --- | --- |
| `src/components/GuideChat.tsx` | Componente de chat: botón «Preguntar a la guía», panel `.glass`, saludo y sugerencias por sala, historial de turnos, reintento de preguntas fallidas, estado real de conexión (`/health`) y aviso de validación patrimonial. |
| `src/components/moto-mendez/virtualGuideApi.ts` | Cliente HTTP: `askVirtualGuide()` (`POST /api/guide/chat`) y `fetchGuideHealth()` (`GET /api/guide/health`), abortables con `AbortSignal` y con mensajes amables en español para 400/429/502/503/fallo de red. |
| `src/data/motoMendezSpaces.ts` | `guide.chat.greeting` y `guide.chat.suggestions` en cada una de las 7 salas. |
| `src/components/moto-mendez/icons.tsx` | Iconos `chat` y `send`. |
| `src/components/MotoMendezVR.tsx` | Monta `<GuideChat>` tras pulsar «Entrar al recorrido» (`started`), lo posiciona encima de los controles inferiores medidos con `ResizeObserver` y lo oculta (`hiddenByUi`) cuando no corresponde mostrarlo. |
| `vite.config.ts` | Proxy `/api` → `http://localhost:8787` en `server` y `preview`. |
| `scripts/chat-backend.mjs` y `iniciar-dev.*` | Arranque y parada conjunta del backend local. |

## Identificadores de sala

Los `spaceId` aceptados por el backend coinciden con el union `SpaceId` de `src/data/motoMendezSpaces.ts`:

- `exterior-fachada`
- `zaguan-recepcion`
- `galeria-reliquias`
- `dormitorio-historico`
- `balcon-mirador`
- `patio-mural`
- `jardin-pozo`

## Prueba rápida con curl (sin navegador)

Con el backend corriendo en el puerto 8787:

```bash
curl -s http://localhost:8787/api/guide/health

curl -s -X POST http://localhost:8787/api/guide/chat \
  -H 'Content-Type: application/json' \
  -d '{"question":"¿Quién fue el Moto Méndez?","spaceId":"exterior-fachada","history":[]}'
```

Y a través del proxy de Vite (con `npm run dev` en la raíz, puerto 5173):

```bash
curl -s http://localhost:5173/api/guide/health
```

Si `GROQ_API_KEY` está vacía, `/api/guide/health` devuelve `aiConfigured: false` y `/api/guide/chat` responde `503` en JSON con mensaje de guía no configurada (la interfaz muestra «No disponible ahora» y un botón «Reintentar»).

## Qué NO hace esta integración

- No reemplaza `useGuideNarration.ts` ni `GuidePlayer`: la narración de la sala (MP3 o voz del navegador) sigue igual y el chat no la pisa ni la reproduce en voz.
- No carga el avatar 3D (`guia_huella_chapaca.glb`) ni modifica `engine.ts`.
- En un despliegue estático (p. ej. Vercel con `vercel.json`), `/api` no existe salvo que configures `VITE_GUIDE_API_URL` apuntando a un backend Express alojado públicamente en HTTPS y autorices ese origen en `FRONTEND_ORIGIN` de `backend/.env`.
