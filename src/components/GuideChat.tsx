import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { SpaceId } from '../data/motoMendezSpaces'
import { Icon } from './moto-mendez/icons'
import { GuideApiError, askVirtualGuide, fetchGuideHealth, type ChatTurn } from './moto-mendez/virtualGuideApi'

interface LocalTurn extends ChatTurn {
  id: number
  error?: boolean
}

type HealthState = 'checking' | 'ok' | 'unavailable'

interface GuideChatProps {
  spaceId: SpaceId
  spaceName: string
  greeting: string
  suggestions: string[]
  /** Oculta el chat (conservando su estado) cuando hay modales, controles ocultos o modo VR. */
  hiddenByUi: boolean
  /** Distancia en px desde el borde inferior, calculada sobre los controles inferiores. */
  bottomOffset: number
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function GuideChat({
  spaceId,
  spaceName,
  greeting,
  suggestions,
  hiddenByUi,
  bottomOffset,
  open,
  onOpenChange,
}: GuideChatProps) {
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [turns, setTurns] = useState<LocalTurn[]>([])
  const [health, setHealth] = useState<HealthState>('checking')

  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const healthAbortRef = useRef<AbortController | null>(null)
  const nextIdRef = useRef(1)
  const prevSpaceRef = useRef(spaceId)
  const spaceIdRef = useRef(spaceId)
  spaceIdRef.current = spaceId

  const runRequest = useCallback(async (text: string, baseHistory: ChatTurn[], requestSpaceId: SpaceId) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)

    try {
      const answer = await askVirtualGuide({
        question: text,
        spaceId: requestSpaceId,
        history: baseHistory.slice(-8),
        signal: controller.signal,
      })
      if (controller.signal.aborted || spaceIdRef.current !== requestSpaceId) return
      setTurns((current) => [...current, { id: nextIdRef.current++, role: 'assistant', content: answer }])
      setHealth('ok')
    } catch (error) {
      if (controller.signal.aborted || spaceIdRef.current !== requestSpaceId) return
      const message =
        error instanceof GuideApiError
          ? error.message
          : 'La guía no pudo responder en este momento. Inténtalo de nuevo en unos instantes.'
      setTurns((current) => [...current, { id: nextIdRef.current++, role: 'assistant', content: message, error: true }])
      if (error instanceof GuideApiError && (error.status === 0 || error.status === 502 || error.status === 503)) {
        setHealth('unavailable')
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
        setLoading(false)
      }
    }
  }, [])

  const submitQuestion = (raw: string) => {
    const text = raw.trim()
    if (loading || text.length < 2) return
    const baseHistory: ChatTurn[] = turns
      .filter((t) => !t.error)
      .map(({ role, content }) => ({ role, content }))
      .slice(-8)
    setTurns((current) => [...current, { id: nextIdRef.current++, role: 'user', content: text }])
    setQuestion('')
    void runRequest(text, baseHistory, spaceId)
  }

  const retryError = (errorId: number) => {
    if (loading) return
    const errorIndex = turns.findIndex((t) => t.id === errorId)
    if (errorIndex < 0) return
    let userIndex = -1
    for (let i = errorIndex - 1; i >= 0; i--) {
      if (turns[i].role === 'user') {
        userIndex = i
        break
      }
    }
    if (userIndex < 0) return

    const kept = turns.slice(0, userIndex + 1)
    const baseHistory: ChatTurn[] = kept
      .slice(0, userIndex)
      .filter((t) => !t.error)
      .map(({ role, content }) => ({ role, content }))
      .slice(-8)
    const questionText = turns[userIndex].content
    setTurns(kept)
    void runRequest(questionText, baseHistory, spaceId)
  }

  const checkHealth = useCallback(() => {
    healthAbortRef.current?.abort()
    const controller = new AbortController()
    healthAbortRef.current = controller
    const timeoutId = window.setTimeout(() => controller.abort(), 5000)
    setHealth('checking')
    void fetchGuideHealth(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setHealth(result.reachable && result.aiConfigured ? 'ok' : 'unavailable')
      })
      .finally(() => window.clearTimeout(timeoutId))
  }, [])

  // Al cambiar de sala: cancelar petición en curso y empezar con el saludo del nuevo ambiente.
  useEffect(() => {
    if (prevSpaceRef.current === spaceId) return
    prevSpaceRef.current = spaceId
    abortRef.current?.abort()
    abortRef.current = null
    setTurns([])
    setQuestion('')
    setLoading(false)
  }, [spaceId])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      healthAbortRef.current?.abort()
    },
    [],
  )

  // Estado real del backend cuando se abre el chat.
  useEffect(() => {
    if (open) checkHealth()
  }, [open, checkHealth])

  // Desplazar al último mensaje dentro del contenedor del chat (sin mover la página).
  useEffect(() => {
    if (!open) return
    const el = scrollRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [turns, loading, open])

  // En pantallas táctiles no auto-enfocamos: el teclado taparía el saludo y las sugerencias.
  useEffect(() => {
    if (!open || hiddenByUi) return
    if (window.matchMedia('(pointer: coarse)').matches) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 200)
    return () => window.clearTimeout(timer)
  }, [open, hiddenByUi])

  // Escape cierra el chat solo si está visible (evita cerrar también mapa/ficha a la vez).
  useEffect(() => {
    if (!open || hiddenByUi) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onOpenChange(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, hiddenByUi, onOpenChange])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submitQuestion(question)
  }

  return (
    <div
      className={`pointer-events-none absolute inset-x-3 z-30 flex flex-col items-end sm:right-4 sm:left-auto ${hiddenByUi ? 'hidden' : ''}`}
      style={{ bottom: `${bottomOffset}px` }}
    >
      {open && (
        <section
          id="guide-chat-panel"
          aria-label="Chat con la guía virtual"
          className="mm-fade-in glass pointer-events-auto mb-2.5 flex w-full max-w-[380px] flex-col overflow-hidden rounded-2xl select-text"
          style={{
            // Nunca sube por encima de la cabecera (~68px + safe-area); las pastillas de estado
            // se ocultan mientras el chat está abierto para dar más aire a los mensajes.
            height: `min(430px, max(210px, calc(100dvh - env(safe-area-inset-top, 0px) - ${bottomOffset + 130}px)))`,
          }}
        >
          {/* Encabezado */}
          <header className="shrink-0 border-b border-oro-400/20 bg-tierra-900/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-oro-400/60 bg-gradient-to-br from-madera-600 to-vino-700 font-serif text-sm font-bold text-oro-300 shadow">
                HC
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-serif text-base leading-tight text-crema-50">Guía conversacional</h2>
                <p className="truncate text-[11px] text-oro-300/85">{spaceName}</p>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      health === 'ok'
                        ? 'bg-emerald-400'
                        : health === 'checking'
                          ? 'animate-pulse bg-oro-300'
                          : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-[10px] text-crema-100/70">
                    {health === 'ok'
                      ? 'Disponible para ayudarte'
                      : health === 'checking'
                        ? 'Comprobando conexión…'
                        : 'No disponible ahora'}
                  </span>
                  {health === 'unavailable' && (
                    <button
                      type="button"
                      onClick={checkHealth}
                      className="ml-1 rounded-full border border-oro-400/30 px-1.5 py-0.5 text-[9px] font-semibold text-oro-300 hover:bg-oro-400/10"
                    >
                      Reintentar
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Cerrar chat"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-crema-100/70 transition hover:bg-crema-100/10 hover:text-crema-50"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
          </header>

          {/* Mensajes */}
          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            aria-label="Mensajes de la conversación"
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain bg-tierra-950/45 p-3 [scrollbar-color:rgba(226,189,115,0.35)_transparent] [scrollbar-width:thin]"
          >
            {/* Saludo del ambiente (no se envía en el historial) */}
            <div className="flex shrink-0 items-end gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-oro-400/35 bg-tierra-800 text-[9px] font-bold text-oro-300">
                HC
              </span>
              <p className="max-w-[85%] rounded-2xl rounded-bl-sm border border-oro-400/15 bg-tierra-800/90 px-3.5 py-2.5 text-[13px] leading-relaxed text-crema-100">
                {greeting}
              </p>
            </div>

            {turns.map((turn) => (
              <div key={turn.id} className={`flex shrink-0 items-end gap-2 ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {turn.role === 'assistant' && !turn.error && (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-oro-400/35 bg-tierra-800 text-[9px] font-bold text-oro-300">
                    HC
                  </span>
                )}
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap shadow ${
                    turn.role === 'user'
                      ? 'rounded-br-sm border border-oro-400/30 bg-vino-700/90 text-crema-50'
                      : turn.error
                        ? 'rounded-bl-sm border border-amber-400/35 bg-tierra-900/95 text-crema-100'
                        : 'rounded-bl-sm border border-oro-400/15 bg-tierra-800/90 text-crema-100'
                  }`}
                  role={turn.error ? 'alert' : undefined}
                >
                  <p>{turn.content}</p>
                  {turn.error && (
                    <button
                      type="button"
                      onClick={() => retryError(turn.id)}
                      disabled={loading}
                      className="mt-2 rounded-lg border border-oro-400/40 px-2.5 py-1 text-[11px] font-semibold text-oro-300 transition hover:bg-oro-400/10 disabled:opacity-40"
                    >
                      Reintentar pregunta
                    </button>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex shrink-0 items-center gap-2" role="status" aria-label="La guía está escribiendo">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-oro-400/35 bg-tierra-800 text-[9px] font-bold text-oro-300">
                  HC
                </span>
                <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-oro-400/15 bg-tierra-800/90 px-3.5 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-oro-300" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-oro-300 [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-oro-300 [animation-delay:300ms]" />
                </div>
              </div>
            )}

            {turns.length === 0 && !loading && suggestions.length > 0 && (
              <div className="mt-0.5 shrink-0">
                <p className="mb-1.5 text-[10px] font-semibold tracking-[0.14em] text-oro-300/85 uppercase">
                  Puedes preguntarme
                </p>
                <div className="flex flex-col gap-1.5">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => submitQuestion(suggestion)}
                      className="rounded-xl border border-oro-400/25 bg-crema-100/[0.04] px-3 py-2 text-left text-xs leading-snug text-crema-100 transition hover:border-oro-400/50 hover:bg-crema-100/10 active:scale-[0.99]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Formulario y aviso editorial */}
          <footer className="shrink-0 border-t border-oro-400/20 bg-tierra-900/85 p-2.5">
            <form onSubmit={handleSubmit} className="flex min-w-0 items-center gap-2">
              <input
                ref={inputRef}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Escribe tu pregunta…"
                aria-label="Escribe tu pregunta"
                maxLength={1200}
                enterKeyHint="send"
                autoComplete="off"
                disabled={loading}
                className="min-w-0 flex-1 rounded-xl border border-crema-100/15 bg-tierra-950/60 px-3 py-2.5 text-base text-crema-50 outline-none transition placeholder:text-xs placeholder:text-crema-100/40 focus:border-oro-400/60 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={loading || question.trim().length < 2}
                aria-label="Enviar pregunta"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-oro-300 to-oro-500 text-tierra-950 shadow transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Icon name="send" size={16} />
              </button>
            </form>
            <p className="mt-1.5 px-0.5 text-[9px] leading-snug text-crema-100/45">
              Respuestas generadas con IA a partir del contenido preliminar del recorrido, pendiente de validación patrimonial.
            </p>
          </footer>
        </section>
      )}

      {/* Botón de acceso */}
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls="guide-chat-panel"
        aria-label={open ? 'Cerrar chat de la guía' : 'Preguntar a la guía'}
        className={`pointer-events-auto flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-crema-50 transition active:scale-95 ${
          open ? 'glass' : 'glass border-oro-400/40'
        }`}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-oro-400/15 text-oro-300">
          <Icon name={open ? 'close' : 'chat'} size={14} />
        </span>
        {open ? 'Cerrar chat' : 'Preguntar a la guía'}
      </button>
    </div>
  )
}
