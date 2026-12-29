# Arquitectura lógica

```text
Visitante
   |
   v
MotoMendezVR.tsx ──monta──> GuideChat.tsx (chat de texto, React)
                              |  askVirtualGuide / fetchGuideHealth
                              v
                    virtualGuideApi.ts
                       fetch('/api/guide/...')   [o VITE_GUIDE_API_URL + '/api/...']
                              |
                Proxy de Vite (dev y preview, vite.config.ts)
                - target http://localhost:8787, changeOrigin: true
                - elimina cabecera Origin en proxyReq (evita CORS en WiFi / túnel)
                              |
                              v
                  Backend Express (backend/)
                  |-- Helmet / CORS (solo llamadas directas)
                  |-- Validación Zod (spaceId de las 7 salas, question 2..1200)
                  |-- Rate-limit por IP solo en POST /chat (15/min)
                  |-- knowledge.json: contexto general + ficha de la sala actual
                  |-- Prompt guía turística + reglas anti-alucinación + texto plano
                  v
             Groq API (GROQ_API_KEY solo en backend/.env)
                  |
                  v
             { answer, spaceId, source, disclaimer } en JSON
```

## Decisiones

- El chat es **independiente** del reproductor de narración (`GuidePlayer` / `useGuideNarration.ts`) y del motor 3D (`engine.ts`). No usa TTS, subtítulos ni avatar 3D.
- La fuente de verdad del contenido es `src/data/motoMendezSpaces.ts` (raíz). `npm run sync-knowledge` (en `backend/`) la convierte en `backend/src/data/knowledge.json` con las 7 salas, recreación 1820 (marcada como interpretativa) y temas generales.
- El contexto enviado a Groq incluye `generalTopics` (biografía, independencia, cultura chapaca), `roomsOverview` (resumen de las 7 salas para orientar al visitante sin inventar detalles de otras salas) y la ficha completa de la sala actual.
- El historial vive solo en memoria de React (`GuideChat`), máximo 8 turnos; el saludo inicial de cada sala no se envía como mensaje de historial. Al cambiar de sala se aborta el `fetch` en curso (`AbortController`) y se reinicia la conversación con el saludo del nuevo ambiente.
- `GuideChat` permanece montado durante toda la visita (una vez iniciado el recorrido); `hiddenByUi` lo oculta con CSS cuando hay mapa abierto, ficha abierta, modo VR/cardboard o controles ocultos, conservando historial y estado de apertura.
- La clave Groq solo vive en `backend/.env` (ignorado por git), nunca en variables `VITE_*`.
