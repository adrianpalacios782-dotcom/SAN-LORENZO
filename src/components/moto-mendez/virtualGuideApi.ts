import type { SpaceId } from '../../data/motoMendezSpaces'

export interface ChatTurn {
  role: 'user' | 'assistant'
  content: string
}

export interface GuideHealth {
  reachable: boolean
  aiConfigured: boolean
}

export class GuideApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GuideApiError'
    this.status = status
  }
}

/**
 * Vacío por defecto: usa rutas relativas `/api/...` y Vite las redirige a Express.
 * Solo se usa `VITE_GUIDE_API_URL` si se quiere llamar al backend de forma directa.
 */
const API_BASE = (import.meta.env.VITE_GUIDE_API_URL ?? '').trim().replace(/\/+$/, '')

function friendlyHttpMessage(status: number): string {
  if (status === 429) {
    return 'La guía está recibiendo muchas consultas en este momento. Espera un minuto e inténtalo de nuevo.'
  }
  if (status === 503) {
    return 'La guía conversacional aún no está activada. Mientras tanto, puedes escuchar la narración del recorrido o seguir explorando.'
  }
  if (status === 400) {
    return 'No pude entender bien la pregunta. Prueba a escribirla de otra forma, por favor.'
  }
  return 'La guía no pudo responder en este momento. Inténtalo de nuevo en unos instantes.'
}

/** Limpieza mínima por si el modelo devuelve énfasis en markdown pese a la instrucción. */
function cleanAnswerText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .trim()
}

export async function askVirtualGuide(input: {
  question: string
  spaceId: SpaceId
  history: ChatTurn[]
  signal?: AbortSignal
}): Promise<string> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}/api/guide/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: input.question,
        spaceId: input.spaceId,
        history: input.history.slice(-8),
      }),
      signal: input.signal,
    })
  } catch (error) {
    if (input.signal?.aborted) throw error
    throw new GuideApiError(
      'No pudimos conectar con la guía en este momento. Inténtalo de nuevo en unos instantes.',
      0,
    )
  }

  const isJson = response.headers.get('content-type')?.includes('application/json') ?? false
  const data = isJson
    ? ((await response.json().catch(() => null)) as { answer?: unknown } | null)
    : null

  if (!response.ok) {
    throw new GuideApiError(friendlyHttpMessage(response.status), response.status)
  }

  if (!data || typeof data.answer !== 'string' || !data.answer.trim()) {
    throw new GuideApiError('La guía devolvió una respuesta incompleta. Prueba a preguntar de nuevo.', response.status)
  }

  return cleanAnswerText(data.answer)
}

export async function fetchGuideHealth(signal?: AbortSignal): Promise<GuideHealth> {
  try {
    const response = await fetch(`${API_BASE}/api/guide/health`, {
      signal,
      cache: 'no-store',
    })
    const isJson = response.headers.get('content-type')?.includes('application/json') ?? false
    if (!response.ok || !isJson) return { reachable: false, aiConfigured: false }
    const data = (await response.json()) as { aiConfigured?: unknown }
    return { reachable: true, aiConfigured: data.aiConfigured === true }
  } catch {
    return { reachable: false, aiConfigured: false }
  }
}
